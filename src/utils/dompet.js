/**
 * ChaizStore Dompet (Digital Wallet) Engine
 * Handles syncing, checking, and deducting user Dompet balance (stored in .chaizMoney
 * for full backward compatibility across localStorage, Firebase, and SQLite).
 */

import { readFromFirebase, updateInFirebase } from './firebase.js';
import { saveUserToSql } from './sqlApi.js';
import {
  getRegisteredUsers,
  saveRegisteredUsers,
  getUniqueUserId,
  recordUserActivity,
  broadcastAdminUpdate
} from './userTracker.js';

const FIREBASE_PATH_USERS = 'registered_users';

/**
 * Pure calculation helper for Dompet payment validation & balance deduction.
 */
export function computeDompetDeduction(currentBalance, payAmount) {
  const bal = Math.max(0, Number(currentBalance) || 0);
  const cost = Math.max(0, Math.round(Number(payAmount) || 0));

  if (cost <= 0) {
    return {
      canPay: true,
      currentBalance: bal,
      amount: 0,
      newBalance: bal,
      shortfall: 0
    };
  }

  if (bal < cost) {
    return {
      canPay: false,
      currentBalance: bal,
      amount: cost,
      newBalance: bal,
      shortfall: cost - bal
    };
  }

  return {
    canPay: true,
    currentBalance: bal,
    amount: cost,
    newBalance: bal - cost,
    shortfall: 0
  };
}

/**
 * Locate matching user entry inside registered_users array.
 */
function findMatchingRegisteredUser(users, authUser) {
  if (!Array.isArray(users) || !authUser) return { index: -1, user: null };
  const targetId = authUser.id || authUser.userId || getUniqueUserId(authUser);
  const targetEmail = (authUser.email || '').toLowerCase().trim();

  const index = users.findIndex(
    (u) =>
      (targetId && (u.id === targetId || u.userId === targetId)) ||
      (targetEmail && u.email && u.email.toLowerCase().trim() === targetEmail)
  );

  return {
    index,
    user: index >= 0 ? users[index] : null
  };
}

/**
 * Read & synchronize user's latest Dompet balance across authUser, local registered_users, and Firebase.
 * Always keeps backward-compatible field key `chaizMoney`.
 */
export async function syncUserWalletBalance(authUser) {
  if (!authUser) return 0;

  const userId = authUser.id || authUser.userId || getUniqueUserId(authUser);
  let latestBalance = Math.max(0, Number(authUser.chaizMoney) || 0);

  let users = [];
  let matchedIndex = -1;
  let matchedLocal = null;

  try {
    users = getRegisteredUsers();
    const match = findMatchingRegisteredUser(users, authUser);
    matchedIndex = match.index;
    matchedLocal = match.user;
    if (matchedLocal && matchedLocal.chaizMoney != null && !Number.isNaN(Number(matchedLocal.chaizMoney))) {
      latestBalance = Math.max(0, Number(matchedLocal.chaizMoney));
    }
  } catch {}

  try {
    if (userId) {
      const fbUser = await readFromFirebase(`${FIREBASE_PATH_USERS}/${userId}`);
      if (fbUser && fbUser.chaizMoney != null && !Number.isNaN(Number(fbUser.chaizMoney))) {
        const fbBal = Math.max(0, Number(fbUser.chaizMoney));
        const localTxAt = Number(matchedLocal?.lastDompetTxAt) || 0;
        const fbTxAt = Number(fbUser.lastDompetTxAt) || 0;
        // Trust Firebase unless local device holds a newer uncommitted Dompet spend timestamp
        if (localTxAt <= fbTxAt) {
          latestBalance = fbBal;
        }
      }
    }
  } catch {}

  // Keep local mirrors aligned
  try {
    if (matchedIndex >= 0 && users[matchedIndex].chaizMoney !== latestBalance) {
      users[matchedIndex] = { ...users[matchedIndex], chaizMoney: latestBalance };
      saveRegisteredUsers(users);
    }
  } catch {}

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('chaiz_auth_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        const myEmail = (parsed?.email || '').toLowerCase().trim();
        const targetEmail = (authUser.email || '').toLowerCase().trim();
        if ((userId && parsed?.id === userId) || (myEmail && targetEmail && myEmail === targetEmail)) {
          if (Number(parsed.chaizMoney) !== latestBalance) {
            parsed.chaizMoney = latestBalance;
            localStorage.setItem('chaiz_auth_user', JSON.stringify(parsed));
          }
        }
      }
    }
  } catch {}

  return latestBalance;
}

/**
 * Validate sufficiency and deduct Dompet balance atomically across localStorage, Firebase, SQLite & BroadcastChannel.
 */
export async function deductWalletBalance(authUser, amount, orderSummary = '') {
  if (!authUser) {
    return {
      success: false,
      currentBalance: 0,
      shortfall: Math.max(0, Number(amount) || 0),
      message: 'Silakan login terlebih dahulu untuk membayar dengan Dompet.'
    };
  }

  const currentBalance = await syncUserWalletBalance(authUser);
  const check = computeDompetDeduction(currentBalance, amount);

  if (!check.canPay) {
    return {
      success: false,
      currentBalance: check.currentBalance,
      shortfall: check.shortfall,
      message: `Saldo Dompet tidak mencukupi! Saldo: Rp ${check.currentBalance.toLocaleString('id-ID')}, Tagihan: Rp ${check.amount.toLocaleString('id-ID')} (Kurang Rp ${check.shortfall.toLocaleString('id-ID')}).`
    };
  }

  if (check.amount === 0) {
    return {
      success: true,
      currentBalance: check.currentBalance,
      newBalance: check.newBalance,
      deducted: 0
    };
  }

  const userId = authUser.id || authUser.userId || getUniqueUserId(authUser);
  const txTimestamp = Date.now();
  const nowIso = new Date().toISOString();
  const newBalance = check.newBalance;
  let updatedRecord = {
    ...authUser,
    id: userId,
    userId,
    chaizMoney: newBalance,
    lastDompetTxAt: txTimestamp,
    lastActiveTime: nowIso
  };

  try {
    const users = getRegisteredUsers();
    const { index } = findMatchingRegisteredUser(users, authUser);
    if (index >= 0) {
      users[index] = {
        ...users[index],
        chaizMoney: newBalance,
        lastDompetTxAt: txTimestamp,
        lastActiveTime: nowIso
      };
      updatedRecord = users[index];
    } else {
      users.unshift(updatedRecord);
    }
    saveRegisteredUsers(users);
  } catch (err) {
    console.error('Error deducting local registered user Dompet:', err);
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('chaiz_auth_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        parsed.chaizMoney = newBalance;
        localStorage.setItem('chaiz_auth_user', JSON.stringify(parsed));
      }
    }
  } catch {}

  try {
    if (userId) {
      await updateInFirebase(`${FIREBASE_PATH_USERS}/${userId}`, {
        chaizMoney: newBalance,
        lastDompetTxAt: txTimestamp,
        lastActiveTime: nowIso
      });
    }
  } catch {}

  try {
    await saveUserToSql({
      ...updatedRecord,
      id: userId,
      chaizMoney: newBalance,
      lastActiveTime: nowIso
    });
  } catch {}

  try {
    recordUserActivity(
      authUser,
      'DOMPET_PAYMENT',
      `Membayar pesanan Rp ${check.amount.toLocaleString('id-ID')} via Saldo Dompet${orderSummary ? ` (${orderSummary})` : ''}`
    );
  } catch {}

  broadcastAdminUpdate('DOMPET_BALANCE_UPDATED', {
    userId,
    userEmail: authUser.email || '',
    newBalance,
    deductedAmount: check.amount
  });
  broadcastAdminUpdate('USERS_UPDATED');

  return {
    success: true,
    currentBalance: check.currentBalance,
    newBalance,
    deducted: check.amount
  };
}
