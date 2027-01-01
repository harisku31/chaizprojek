/**
 * ChaizStore Dompet Deposits Engine
 * Handles user deposit requests, QRIS proof uploads, admin verification,
 * and crediting Dompet digital balances in realtime across clients.
 */

import {
  writeToFirebase,
  updateInFirebase,
  readFromFirebase,
  listenToFirebase
} from './firebase.js';
import {
  getRegisteredUsers,
  saveRegisteredUsers,
  recordUserActivity
} from './userTracker.js';
import {
  createDepositInSql,
  fetchAllDepositsFromSql,
  updateDepositInSql,
  saveUserToSql,
  paySellerSalaryInSql
} from './sqlApi.js';
import { getUserStore } from './sellerStores.js';

const STORAGE_KEY_DEPOSITS = 'chaiz_admin_deposits';
const FIREBASE_PATH_DEPOSITS = 'deposits';
const BROADCAST_CHANNEL_NAME = 'chaiz_admin_sync';

/**
 * Get all deposits from local storage
 */
export function getDeposits() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DEPOSITS);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Failed to get deposits from localStorage:', err);
    return [];
  }
}

/**
 * Save deposits list to local storage and broadcast to other tabs
 */
export function saveDeposits(deposits) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_DEPOSITS, JSON.stringify(deposits));
  } catch (err) {
    console.warn('LocalStorage saveDeposits quota warning, attempting cleanup:', err);
    try {
      // Fallback: simpan 25 item terbaru, buang base64 foto dari riwayat yang sudah selesai
      const lightweight = deposits.slice(0, 25).map((d, index) => {
        if (index > 2 && (d.status === 'approved' || d.status === 'rejected')) {
          return { ...d, proofImage: null, proofUrl: null };
        }
        return d;
      });
      localStorage.setItem(STORAGE_KEY_DEPOSITS, JSON.stringify(lightweight));
    } catch (e2) {
      console.error('Final fallback saveDeposits failed:', e2);
    }
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.postMessage({ type: 'DEPOSITS_UPDATED', count: deposits.length });
      bc.close();
    }
  } catch (e) {}

  try {
  window.dispatchEvent(new CustomEvent('chaiz_admin_deposits_updated'));
  } catch (e) {}
}

/**
 * Helper internal: sinkronisasi / tambah saldo Dompet (atau set saldo exact) di localStorage, Firebase & SQLite
 */
function syncWalletInLocalAndCloud({
  userId,
  userEmail,
  userName,
  userPhone,
  userPicture,
  deltaAmount = 0,
  exactNewBalance = null,
  fallbackUser = null,
  activitySummary = null,
  syncSqlUser = true
}) {
  const nowIso = new Date().toISOString();
  const targetEmail = (userEmail || '').toLowerCase().trim();
  const targetId = userId || '';

  let previousBalance = 0;
  let userNewBalance = exactNewBalance !== null ? Number(exactNewBalance) || 0 : Number(deltaAmount) || 0;
  let matchedRecord = null;

  try {
    const users = getRegisteredUsers();
    const userIdx = users.findIndex((u) => {
      if (targetEmail && u.email && u.email.toLowerCase().trim() === targetEmail) return true;
      if (targetId && (u.id === targetId || u.userId === targetId)) return true;
      return false;
    });

    if (userIdx !== -1) {
      previousBalance = Number(users[userIdx].chaizMoney) || 0;
      userNewBalance =
        exactNewBalance !== null
          ? Number(exactNewBalance) || 0
          : previousBalance + (Number(deltaAmount) || 0);
      users[userIdx] = {
        ...users[userIdx],
        chaizMoney: userNewBalance,
        lastActiveTime: nowIso,
        ...(activitySummary ? { lastActivitySummary: activitySummary } : {})
      };
      matchedRecord = users[userIdx];
      saveRegisteredUsers(users);
    } else if (fallbackUser || targetId || targetEmail) {
      userNewBalance = exactNewBalance !== null ? Number(exactNewBalance) || 0 : Number(deltaAmount) || 0;
      matchedRecord = {
        ...(fallbackUser || {}),
        id: targetId || `usr_${targetEmail.replace(/[^a-z0-9]/g, '_') || Date.now()}`,
        name: userName || fallbackUser?.name || 'Pengguna ChaizStore',
        email: targetEmail || fallbackUser?.email || null,
        whatsapp: userPhone || fallbackUser?.whatsapp || '',
        picture: userPicture || fallbackUser?.picture || null,
        chaizMoney: userNewBalance,
        lastActiveTime: nowIso,
        sessionStatus: fallbackUser?.sessionStatus || 'logged_in',
        ...(activitySummary ? { lastActivitySummary: activitySummary } : {})
      };
      saveRegisteredUsers([matchedRecord, ...users]);
    }

    const uId = matchedRecord?.id || targetId;
    if (uId) {
      updateInFirebase(`registered_users/${uId}`, {
        chaizMoney: userNewBalance,
        lastActiveTime: nowIso
      }).catch(() => {});
    }

    if (syncSqlUser && matchedRecord) {
      saveUserToSql(matchedRecord).catch(() => {});
    }
  } catch (e) {
    console.error('Error syncing user Dompet balance:', e);
  }

  try {
    const rawAuth = localStorage.getItem('chaiz_auth_user');
    if (rawAuth) {
      const authUser = JSON.parse(rawAuth);
      const authEmail = (authUser.email || '').toLowerCase().trim();
      const authId = authUser.id || authUser.userId || '';
      if ((targetEmail && authEmail === targetEmail) || (targetId && authId === targetId)) {
        const curBal = Number(authUser.chaizMoney) || 0;
        const resolvedAuthBal =
          exactNewBalance !== null ? Number(exactNewBalance) || 0 : curBal + (Number(deltaAmount) || 0);
        authUser.chaizMoney = resolvedAuthBal;
        userNewBalance = resolvedAuthBal;
        localStorage.setItem('chaiz_auth_user', JSON.stringify(authUser));
      }
    }
  } catch (e) {}

  return { previousBalance, newBalance: userNewBalance, user: matchedRecord };
}

function broadcastDepositUpdate({
  type = 'DEPOSIT_APPROVED',
  deposit,
  creditedAmount = 0,
  newBalance = 0,
  includeNewDeposit = false
}) {
  if (!deposit) return;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      if (includeNewDeposit) {
        bc.postMessage({ type: 'NEW_DEPOSIT', data: deposit, deposit });
      }
      bc.postMessage({
        type,
        depositId: deposit.id,
        userId: deposit.userId,
        userEmail: deposit.userEmail,
        userName: deposit.userName,
        creditedAmount,
        newBalance,
        deposit
      });
      bc.close();
    } catch (e) {}
  }

  try {
    window.dispatchEvent(new CustomEvent('chaiz_admin_deposits_updated', { detail: deposit }));
    window.dispatchEvent(new CustomEvent('chaiz_trx_updated', { detail: { type, data: deposit, newBalance } }));
  } catch (e) {}
}

/**
 * Filter deposits belonging to a specific user
 */
export function getUserDeposits(user) {
  if (!user) return [];
  const myEmail = (user.email || '').toLowerCase().trim();
  const myId = user.id || user.userId || '';
  const list = getDeposits();

  return list.filter((d) => {
    if (!d) return false;
    const dEmail = (d.userEmail || '').toLowerCase().trim();
    if (myEmail && dEmail && myEmail === dEmail) return true;
    if (myId && (d.userId === myId || d.userKey === myId)) return true;
    return false;
  });
}

/**
 * Create a new deposit request from customer
 */
export async function createDeposit(depositData) {
  const now = new Date();
  const id = `DEP-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`;

  // Pastikan saldo Rp 0 user juga tercatat/terjaga di daftar pengguna agar langsung terlihat saat depo masuk
  const existingUsers = getRegisteredUsers();
  const targetEmail = (depositData.userEmail || '').toLowerCase().trim();
  const targetId = depositData.userId || depositData.userKey || '';
  const matchedUser = existingUsers.find(
    (u) =>
      (targetId && (u.id === targetId || u.userId === targetId)) ||
      (targetEmail && u.email && u.email.toLowerCase().trim() === targetEmail)
  );
  const currentBalanceSnapshot =
    matchedUser && matchedUser.chaizMoney != null
      ? Number(matchedUser.chaizMoney) || 0
      : Number(depositData.currentBalance) || 0;

  if (!matchedUser && (targetId || targetEmail)) {
    syncWalletInLocalAndCloud({
      userId: targetId || targetEmail,
      userEmail: targetEmail,
      userName: depositData.userName || 'Pengguna',
      userPhone: depositData.userPhone || '',
      userPicture: depositData.userPicture || null,
      exactNewBalance: currentBalanceSnapshot,
      syncSqlUser: true
    });
  }

  const cleanDeposit = {
    id,
    userId: depositData.userId || depositData.userEmail || `usr_${Date.now()}`,
    userKey: depositData.userKey || depositData.userId || depositData.userEmail || `usr_${Date.now()}`,
    userName: depositData.userName || 'Pengguna',
    userEmail: targetEmail,
    userPhone: depositData.userPhone || '',
    userPicture: depositData.userPicture || null,
    amount: Number(depositData.amount) || 0,
    balanceSnapshot: currentBalanceSnapshot,
    paymentMethod: depositData.paymentMethod || 'QRIS Instant',
    gateway: depositData.gateway || 'manual',
    depositType: 'topup',
    proofImage: depositData.proofImage || depositData.proofUrl || null,
    proofUrl: depositData.proofUrl || depositData.proofImage || null,
    customerNote: depositData.customerNote || '',
    status: 'pending', // 'pending' | 'approved' | 'rejected'
    adminNote: '',
    creditedAmount: null,
    approvedAt: null,
    rejectedAt: null,
    rejectReason: '',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString()
  };

  // 1. Save locally with quota-safe protection
  const currentList = getDeposits();
  const updatedList = [cleanDeposit, ...currentList.filter((d) => d.id !== id)];
  saveDeposits(updatedList);

  // 2. Sync to Firebase Cloud (non-blocking)
  try {
    await writeToFirebase(`${FIREBASE_PATH_DEPOSITS}/${cleanDeposit.id}`, cleanDeposit);
  } catch (e) {
    console.warn('Sync deposit to Firebase failed (saved locally):', e);
  }

  // 3. Broadcast to Admin in real-time
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.postMessage({ type: 'NEW_DEPOSIT', data: cleanDeposit, deposit: cleanDeposit });
      bc.postMessage({ type: 'DEPOSIT_CREATED', deposit: cleanDeposit });
      bc.close();
    }
  } catch (e) {}

  try {
    window.dispatchEvent(new CustomEvent('chaiz_admin_deposits_updated', { detail: cleanDeposit }));
    window.dispatchEvent(new CustomEvent('chaiz_trx_updated', { detail: { type: 'NEW_DEPOSIT', data: cleanDeposit } }));
  } catch (e) {}

  // 4. Log User Activity
  try {
    recordUserActivity(
      { id: cleanDeposit.userId, email: cleanDeposit.userEmail, name: cleanDeposit.userName },
      'SUBMIT_DEPOSIT',
      `Mengajukan deposit Dompet Rp ${(cleanDeposit.amount || 0).toLocaleString('id-ID')} via QRIS`
    );
  } catch (e) {}

  // 5. Simpan ke database SQLite Dedicated Server
  createDepositInSql(cleanDeposit).catch(() => {});

  return cleanDeposit;
}

/**
 * Approve deposit by Admin and credit Dompet to user's wallet
 */
export async function approveDeposit(depositId, creditedAmount, adminName = 'Admin ChaizStore') {
  const list = getDeposits();
  const deposit = list.find((d) => d.id === depositId);
  if (!deposit) return { success: false, message: 'Deposit tidak ditemukan' };

  const finalAmount = Number(creditedAmount) > 0 ? Number(creditedAmount) : Number(deposit.amount);
  const nowIso = new Date().toISOString();

  // 1. Update deposit object
  deposit.status = 'approved';
  deposit.creditedAmount = finalAmount;
  deposit.approvedAt = nowIso;
  deposit.approvedBy = adminName;
  deposit.updatedAt = nowIso;
  saveDeposits(list);

  // 2. Credit Dompet to registered users (localStorage + Firebase + SQLite)
  const walletRes = syncWalletInLocalAndCloud({
    userId: deposit.userId,
    userEmail: deposit.userEmail,
    userName: deposit.userName,
    userPhone: deposit.userPhone,
    userPicture: deposit.userPicture,
    deltaAmount: finalAmount,
    activitySummary: `Deposit Dompet Rp ${finalAmount.toLocaleString('id-ID')} disetujui`,
    syncSqlUser: true
  });
  const userNewBalance = walletRes.newBalance;

  // 3. Update in Firebase Deposits Node & SQLite Dedicated Server
  try {
    await updateInFirebase(`${FIREBASE_PATH_DEPOSITS}/${deposit.id}`, {
      status: 'approved',
      creditedAmount: finalAmount,
      approvedAt: nowIso,
      approvedBy: adminName,
      updatedAt: nowIso
    });
  } catch (e) {}

  updateDepositInSql(deposit.id, {
    status: 'approved',
    creditedAmount: finalAmount,
    approvedAt: nowIso,
    approvedBy: adminName,
    updatedAt: nowIso
  }).catch(() => {});

  // 4. Broadcast to cross-tabs / client app
  broadcastDepositUpdate({
    type: 'DEPOSIT_APPROVED',
    deposit,
    creditedAmount: finalAmount,
    newBalance: userNewBalance
  });

  // 5. Record in Activity Log
  try {
    recordUserActivity(
      { id: deposit.userId, email: deposit.userEmail, name: deposit.userName },
      'DEPOSIT_APPROVED',
      `Admin menyetujui deposit Dompet Rp ${finalAmount.toLocaleString('id-ID')} (Saldo masuk)`
    );
  } catch (e) {}

  return { success: true, deposit, newBalance: userNewBalance };
}

/**
 * Create and automatically approve a deposit completed via Payment Gateway (ChaizPay Self-QRIS / JansPayment)
 */
export async function createApprovedGatewayDeposit({
  userId,
  userKey,
  userName,
  userEmail,
  userPhone,
  userPicture,
  amount,       // Saldo yang masuk ke akun pengguna (misal Rp 10.000)
  totalPaid,    // Total bayar (+ pajak / kode unik)
  paymentId,
  gatewayMode = 'self_qris',
  gateway = ''
}) {
  const currentList = getDeposits();
  // Idempotency guard: cegah kredit saldo ganda untuk paymentId yang sama
  if (paymentId) {
    const existing = currentList.find((d) => d && d.paymentId === paymentId && d.status === 'approved');
    if (existing) {
      const existingWallet = syncWalletInLocalAndCloud({
        userId: existing.userId,
        userEmail: existing.userEmail,
        deltaAmount: 0,
        syncSqlUser: false
      });
      return { success: true, alreadyExists: true, deposit: existing, newBalance: existingWallet.newBalance };
    }
  }

  const isSelfQris = gatewayMode === 'self_qris' || String(paymentId || '').startsWith('CHZGW-');
  const resolvedGatewayLabel =
    gateway || (isSelfQris ? 'ChaizPay QRIS Otomatis (SeaBank / GoPay)' : 'JansPayment Gateway (Realtime QRIS)');
  const resolvedGatewayKey = isSelfQris ? 'chaizpay_qris' : 'janspayment';
  const now = new Date();
  const nowIso = now.toISOString();
  const id = isSelfQris
    ? `DEP-CHZPAY-${Date.now().toString().slice(-6)}`
    : `DEP-JANSPAY-${Date.now().toString().slice(-6)}`;

  const cleanDeposit = {
    id,
    userId: userId || userEmail || `usr_${Date.now()}`,
    userKey: userKey || userId || userEmail || `usr_${Date.now()}`,
    userName: userName || 'Pengguna',
    userEmail: (userEmail || '').toLowerCase().trim(),
    userPhone: userPhone || '',
    userPicture: userPicture || null,
    amount: Number(amount) || 0,
    creditedAmount: Number(amount) || 0,
    totalPaid: Number(totalPaid) || Number(amount) || 0,
    taxAmount: Math.max(0, (Number(totalPaid) || Number(amount) || 0) - (Number(amount) || 0)),
    paymentMethod: resolvedGatewayLabel,
    gateway: resolvedGatewayKey,
    depositType: 'topup',
    isGatewayPaid: true,
    paymentId: paymentId || '',
    proofImage: null,
    proofUrl: isSelfQris ? 'CHAIZPAY_SETTLED' : 'JANSPAYMENT_SETTLED',
    customerNote: isSelfQris
      ? 'Top Up Dompet via ChaizPay Self-QRIS Gateway (Lunas Otomatis)'
      : 'Top Up Dompet via JansPayment Gateway (Lunas Otomatis)',
    status: 'approved',
    createdAt: nowIso,
    updatedAt: nowIso,
    approvedAt: nowIso,
    approvedBy: isSelfQris ? 'ChaizPay Self-QRIS Gateway' : 'JansPayment Gateway Server'
  };

  // 1. Simpan ke local deposits
  const updatedList = [cleanDeposit, ...currentList.filter((d) => d.id !== cleanDeposit.id)];
  saveDeposits(updatedList);

  // 2. Tambah saldo ke registered_users (localStorage + Firebase + SQLite)
  const walletRes = syncWalletInLocalAndCloud({
    userId: cleanDeposit.userId,
    userEmail: cleanDeposit.userEmail,
    userName: cleanDeposit.userName,
    userPhone: cleanDeposit.userPhone,
    userPicture: cleanDeposit.userPicture,
    deltaAmount: Number(amount) || 0,
    activitySummary: `Top up Dompet Rp ${(Number(amount) || 0).toLocaleString('id-ID')} via ${isSelfQris ? 'ChaizPay QRIS' : 'JansPayment'}`,
    syncSqlUser: true
  });
  const userNewBalance = walletRes.newBalance;

  // 3. Simpan ke Firebase & SQLite
  try {
    await writeToFirebase(`${FIREBASE_PATH_DEPOSITS}/${cleanDeposit.id}`, cleanDeposit);
  } catch (e) {}

  createDepositInSql(cleanDeposit).catch(() => {});

  // 4. Broadcast Channel sync & Realtime Admin Event
  broadcastDepositUpdate({
    type: 'DEPOSIT_APPROVED',
    deposit: cleanDeposit,
    creditedAmount: Number(amount) || 0,
    newBalance: userNewBalance,
    includeNewDeposit: true
  });

  // 5. Record activity
  try {
    recordUserActivity(
      { id: cleanDeposit.userId, email: cleanDeposit.userEmail, name: cleanDeposit.userName },
      'DEPOSIT_GATEWAY_SUCCESS',
      `Top up saldo Dompet Rp ${Number(amount).toLocaleString('id-ID')} via ${isSelfQris ? 'ChaizPay QRIS' : 'JansPayment'} (Lunas Otomatis)`
    );
  } catch (e) {}

  return { success: true, deposit: cleanDeposit, newBalance: userNewBalance };
}

/**
 * Bayar Gaji Khusus Akun Seller Toko Terdaftar -> Kredit Langsung ke Saldo Dompet Seller
 */
export async function paySellerSalary({
  sellerStore,
  userRecord = null,
  amount,
  salaryNote = 'Pembayaran Gaji Seller Toko',
  adminName = 'Admin ChaizStore'
}) {
  const verifiedStore =
    sellerStore && sellerStore.storeName
      ? sellerStore
      : getUserStore(userRecord?.id || userRecord?.userId, userRecord?.email);

  if (!verifiedStore || !verifiedStore.storeName || verifiedStore.status === 'suspended') {
    return {
      success: false,
      message: 'Akun ini belum terdaftar sebagai Seller Toko aktif. Fitur bayar gaji hanya khusus untuk Seller Toko terdaftar.'
    };
  }

  const numAmount = Math.floor(Number(amount) || 0);
  if (numAmount < 1) {
    return { success: false, message: 'Masukkan nominal gaji Seller yang valid (minimal Rp 1).' };
  }

  const targetUserId = userRecord?.id || userRecord?.userId || verifiedStore.id;
  const targetEmail = (userRecord?.email || verifiedStore.ownerEmail || '').toLowerCase().trim();
  const targetName = userRecord?.name || verifiedStore.ownerName || verifiedStore.storeName;
  const targetPhone = userRecord?.whatsapp || userRecord?.phone || verifiedStore.phone || '';
  const targetPicture = userRecord?.picture || userRecord?.photoURL || verifiedStore.avatar || null;
  const nowIso = new Date().toISOString();
  const depositId = `DEP-GAJI-${Date.now().toString().slice(-6)}`;

  // 1. Prioritaskan endpoint atomic SQLite jika server lokal aktif
  let serverResult = null;
  try {
    const sqlRes = await paySellerSalaryInSql({
      sellerId: verifiedStore.id,
      ownerEmail: targetEmail,
      storeData: verifiedStore,
      amount: numAmount,
      salaryNote,
      adminName,
      depositId
    });
    if (sqlRes && sqlRes.success && sqlRes.data) {
      serverResult = sqlRes.data;
    } else if (sqlRes && sqlRes.success === false && sqlRes.error) {
      return { success: false, message: sqlRes.error };
    }
  } catch (e) {}

  let finalDeposit = serverResult?.deposit;
  let userNewBalance = serverResult?.newBalance;

  if (!finalDeposit) {
    const walletRes = syncWalletInLocalAndCloud({
      userId: targetUserId,
      userEmail: targetEmail,
      userName: targetName,
      userPhone: targetPhone,
      userPicture: targetPicture,
      deltaAmount: numAmount,
      fallbackUser: userRecord,
      activitySummary: `Menerima Gaji Seller Toko (${verifiedStore.storeName}) Rp ${numAmount.toLocaleString('id-ID')}`,
      syncSqlUser: true
    });
    userNewBalance = walletRes.newBalance;

    finalDeposit = {
      id: depositId,
      userId: targetUserId,
      userKey: targetUserId,
      userName: targetName,
      userEmail: targetEmail,
      userPhone: targetPhone,
      userPicture: targetPicture,
      amount: numAmount,
      creditedAmount: numAmount,
      totalPaid: numAmount,
      taxAmount: 0,
      paymentMethod: 'Gaji Seller Toko',
      gateway: 'seller_salary',
      depositType: 'seller_salary',
      sellerStoreId: verifiedStore.id,
      sellerStoreName: verifiedStore.storeName,
      isGatewayPaid: true,
      paymentId: `GAJI-${verifiedStore.id}`,
      proofImage: null,
      proofUrl: 'SELLER_SALARY_PAYOUT',
      customerNote: `${salaryNote || 'Gaji Seller Toko'} • Toko: ${verifiedStore.storeName}`,
      adminNote: `Pembayaran gaji khusus Seller Toko "${verifiedStore.storeName}" oleh ${adminName}`,
      status: 'approved',
      approvedAt: nowIso,
      approvedBy: adminName,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  } else {
    // Sinkronkan exact balance hasil atomic server ke localStorage & Firebase tanpa menambah ganda
    syncWalletInLocalAndCloud({
      userId: serverResult.user?.id || targetUserId,
      userEmail: serverResult.user?.email || targetEmail,
      userName: serverResult.user?.name || targetName,
      userPhone: targetPhone,
      userPicture: targetPicture,
      exactNewBalance: serverResult.newBalance,
      fallbackUser: serverResult.user || userRecord,
      activitySummary: `Menerima Gaji Seller Toko (${verifiedStore.storeName}) Rp ${numAmount.toLocaleString('id-ID')}`,
      syncSqlUser: false
    });
  }

  // Simpan riwayat gaji deposit ke localStorage & Firebase
  const currentList = getDeposits();
  saveDeposits([finalDeposit, ...currentList.filter((d) => d.id !== finalDeposit.id)]);

  try {
    await writeToFirebase(`${FIREBASE_PATH_DEPOSITS}/${finalDeposit.id}`, finalDeposit);
  } catch (e) {}

  broadcastDepositUpdate({
    type: 'DEPOSIT_APPROVED',
    deposit: finalDeposit,
    creditedAmount: numAmount,
    newBalance: userNewBalance,
    includeNewDeposit: true
  });

  try {
    recordUserActivity(
      { id: targetUserId, email: targetEmail, name: targetName },
      'SELLER_SALARY_PAID',
      `Admin membayarkan gaji Seller Toko "${verifiedStore.storeName}" sebesar Rp ${numAmount.toLocaleString('id-ID')} ke Dompet`
    );
  } catch (e) {}

  return {
    success: true,
    deposit: finalDeposit,
    store: verifiedStore,
    newBalance: userNewBalance
  };
}

/**
 * Reject deposit by Admin
 */
export async function rejectDeposit(depositId, reason = 'Bukti pembayaran tidak valid / belum masuk ke mutasi', adminName = 'Admin ChaizStore') {
  const list = getDeposits();
  const deposit = list.find((d) => d.id === depositId);
  if (!deposit) return { success: false, message: 'Deposit tidak ditemukan' };

  const nowIso = new Date().toISOString();
  deposit.status = 'rejected';
  deposit.rejectReason = reason;
  deposit.rejectedAt = nowIso;
  deposit.rejectedBy = adminName;
  deposit.updatedAt = nowIso;
  saveDeposits(list);

  // Update in Firebase
  try {
    await updateInFirebase(`${FIREBASE_PATH_DEPOSITS}/${deposit.id}`, {
      status: 'rejected',
      rejectReason: reason,
      rejectedAt: nowIso,
      rejectedBy: adminName,
      updatedAt: nowIso
    });
  } catch (e) {}

  // Update in SQLite Dedicated Server
  updateDepositInSql(deposit.id, {
    status: 'rejected',
    rejectionReason: reason,
    rejectedAt: nowIso,
    rejectedBy: adminName,
    updatedAt: nowIso
  }).catch(() => {});

  // Broadcast
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.postMessage({
        type: 'DEPOSIT_REJECTED',
        depositId: deposit.id,
        userId: deposit.userId,
        userEmail: deposit.userEmail,
        reason
      });
      bc.close();
    } catch (e) {}
  }

  // Record Activity
  try {
    recordUserActivity(
      { id: deposit.userId, email: deposit.userEmail, name: deposit.userName },
      'DEPOSIT_REJECTED',
      `Deposit Dompet Rp ${(deposit.amount || 0).toLocaleString('id-ID')} ditolak admin: "${reason}"`
    );
  } catch (e) {}

  return { success: true, deposit };
}

/**
 * Sync all deposits from Cloud Firebase Realtime Database
 */
export async function syncDepositsFromCloud() {
  if (typeof window === 'undefined') return getDeposits();

  // 1. Tarik dari database SQLite Dedicated Server jika aktif
  try {
    const sqlDeposits = await fetchAllDepositsFromSql();
    if (Array.isArray(sqlDeposits) && sqlDeposits.length > 0) {
      sqlDeposits.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      saveDeposits(sqlDeposits);
      return sqlDeposits;
    }
  } catch (_) {}

  // 2. Fallback ke Firebase
  try {
    const cloudData = await readFromFirebase(FIREBASE_PATH_DEPOSITS);
    if (cloudData) {
      const cloudList = Array.isArray(cloudData)
        ? cloudData.filter(Boolean)
        : Object.values(cloudData).filter(Boolean);

      const localList = getDeposits();
      const map = new Map();

      // Local first
      localList.forEach((d) => {
        if (d && d.id) map.set(d.id, d);
      });

      // Merge Cloud (cloud takes precedence if newer)
      cloudList.forEach((cd) => {
        if (!cd || !cd.id) return;
        const existing = map.get(cd.id);
        if (!existing) {
          map.set(cd.id, cd);
        } else {
          const cloudTime = new Date(cd.updatedAt || cd.createdAt || 0).getTime();
          const localTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
          map.set(cd.id, cloudTime >= localTime ? cd : existing);
        }
      });

      const merged = Array.from(map.values());
      merged.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      localStorage.setItem(STORAGE_KEY_DEPOSITS, JSON.stringify(merged));
      return merged;
    }
  } catch (err) {
    console.warn('Failed to sync deposits from cloud:', err);
  }
  return getDeposits();
}

/**
 * Listen to real-time deposits updates via Firebase EventSource (SSE)
 */
export function listenToDeposits(callback) {
  if (typeof window === 'undefined') return () => {};

  return listenToFirebase(FIREBASE_PATH_DEPOSITS, (cloudData) => {
    if (!cloudData) return;
    try {
      const cloudList = Array.isArray(cloudData)
        ? cloudData.filter(Boolean)
        : Object.values(cloudData).filter(Boolean);

      if (cloudList.length > 0) {
        const localList = getDeposits();
        const map = new Map();
        localList.forEach((d) => { if (d && d.id) map.set(d.id, d); });

        cloudList.forEach((cd) => {
          if (!cd || !cd.id) return;
          map.set(cd.id, cd);
        });

        const merged = Array.from(map.values());
        merged.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        localStorage.setItem(STORAGE_KEY_DEPOSITS, JSON.stringify(merged));
        callback(merged);
      }
    } catch (e) {
      console.warn('Error in listenToDeposits:', e);
    }
  });
}
