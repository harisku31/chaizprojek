import React, { useEffect, useMemo, useState } from 'react';
import { WITHDRAWAL_METHODS, getWithdrawalMethodInfo } from '../utils/sellerStores';
import { formatRupiah, formatRupiahInput, parseRupiahDigits, resolveProductImageSrc } from '../utils/format';
import {
  getAllCombinedRatingEntries,
  getProductRatingSummary,
  listenToProductRatings,
  syncProductRatingsFromCloud
} from '../utils/sellerRatings';
import {
  DEFAULT_GDRIVE_BRIDGE_SECRET,
  DEFAULT_GDRIVE_TARGET_EMAIL,
  buildAppsScriptBridgeCode
} from '../utils/gdriveBridgeTemplate';
import {
  fetchAdminGdriveSettingsInSql,
  saveAdminGdriveSettingsInSql,
  testAdminGdriveConnectionInSql
} from '../utils/sqlApi';

import { DEFAULT_ADMIN_TEMP_PASSWORD } from '../utils/passwordReset';
import ProductThumbnailImg from './ProductThumbnailImg';

const SALARY_PRESETS = [25000, 50000, 100000, 250000, 500000];
const DEDUCT_REASON_PRESETS = [
  'Penalti pelanggaran garansi pembeli',
  'Koreksi / penyesuaian saldo manual',
  'Potongan komplain pembeli'
];

function isValidPhotoUrl(url) {
  if (typeof url !== 'string') return false;
  const clean = url.trim();
  if (!clean || clean === 'data:,') return false;
  return clean.startsWith('data:image/') || /^https?:\/\//i.test(clean) || clean.startsWith('/');
}

function findUserForStore(store, usersList) {
  if (!store || !Array.isArray(usersList)) return null;
  const stEmail = String(store.ownerEmail || '').toLowerCase().trim();
  return (
    usersList.find(
      (u) =>
        (store.id && (u.id === store.id || u.userId === store.id)) ||
        (stEmail && u.email && String(u.email).toLowerCase().trim() === stEmail)
    ) || null
  );
}

/**
 * Tab Khusus Admin: Seller Toko (Pending ACC Anti-Penipuan, Daftar Seller, Bayar Gaji, Kurangi Saldo, Pencairan Uang)
 */
export default function AdminSellerTokoTab({
  allStores = [],
  allSellerProducts = [],
  registeredUsers = [],
  depositsList = [],
  withdrawalsList = [],
  passwordResetRequests = [],
  adminToken = '',
  onReviewStore,
  onModerateProduct,
  onDeleteProduct,
  onPaySalary,
  onDeductWallet,
  onSubmitWithdrawal,
  onProcessWithdrawal,
  onExecutePasswordReset,
  onRejectPasswordReset,
  onRefreshAll,
  formatFullDateTime,
  formatTimeAgo
}) {
  const [subTab, setSubTab] = useState('pending'); // 'pending' | 'registered' | 'withdrawals' | 'account_reset' | 'rejected'
  const [searchQuery, setSearchQuery] = useState('');
  const [processingResetId, setProcessingResetId] = useState('');
  const [latestResetBanner, setLatestResetBanner] = useState(null);

  // Modal Baca & Verifikasi Data Seller Pending
  const [selectedStoreForReview, setSelectedStoreForReview] = useState(null);
  const [zoomedReviewPhoto, setZoomedReviewPhoto] = useState(null);
  const [rejectStoreReason, setRejectStoreReason] = useState(
    'Data pengelola, detail toko, atau rekening tujuan pencairan belum sesuai. Silakan perbaiki dan ajukan ulang.'
  );
  const [isRejectingMode, setIsRejectingMode] = useState(false);
  const [isWorkingStore, setIsWorkingStore] = useState(false);

  // Modal Detail Akun Seller Terdaftar -> Daftar Produk Jualan & Moderasi Admin
  const [selectedRegisteredStoreId, setSelectedRegisteredStoreId] = useState(null);
  const [inspectedProductDetailId, setInspectedProductDetailId] = useState(null);
  const [moderationReasonInput, setModerationReasonInput] = useState('');
  const [workingProductId, setWorkingProductId] = useState('');
  const [storeModBusy, setStoreModBusy] = useState(false);
  const [ratingsTick, setRatingsTick] = useState(0);

  useEffect(() => {
    const bump = () => setRatingsTick((t) => t + 1);
    syncProductRatingsFromCloud().then(bump).catch(() => {});
    const unsub = listenToProductRatings(bump);
    return () => unsub?.();
  }, []);

  const combinedRatings = useMemo(() => {
    void ratingsTick;
    return getAllCombinedRatingEntries();
  }, [ratingsTick]);

  // Modal Bayar Gaji
  const [salaryTarget, setSalaryTarget] = useState(null);
  const [salaryAmountInput, setSalaryAmountInput] = useState('50.000');
  const [salaryNoteInput, setSalaryNoteInput] = useState('Gaji Seller Toko ChaizStore');
  const [isPayingSalary, setIsPayingSalary] = useState(false);

  // Modal Kurangi Saldo
  const [deductTarget, setDeductTarget] = useState(null);
  const [deductAmountInput, setDeductAmountInput] = useState('');
  const [deductReasonInput, setDeductReasonInput] = useState('Penyesuaian / pengurangan saldo oleh Admin');
  const [isDeducting, setIsDeducting] = useState(false);

  // Modal Ajukan Pencairan Uang (Admin bisa bantu ajukan untuk Seller terdaftar)
  const [isCreateWdOpen, setIsCreateWdOpen] = useState(false);
  const [wdStoreId, setWdStoreId] = useState('');
  const [wdMethodId, setWdMethodId] = useState('ewallet_dana');
  const [wdDestNumber, setWdDestNumber] = useState('');
  const [wdDestName, setWdDestName] = useState('');
  const [wdAmountInput, setWdAmountInput] = useState('');
  const [wdNoteInput, setWdNoteInput] = useState('');
  const [isSubmittingWd, setIsSubmittingWd] = useState(false);

  // Modal Tolak Pencairan
  const [wdToReject, setWdToReject] = useState(null);
  const [wdRejectReason, setWdRejectReason] = useState('Nomor rekening / E-Wallet tujuan tidak valid.');
  const [isProcessingWdId, setIsProcessingWdId] = useState(null);

  // Google Drive 5TB Image Storage Bridge (Apps Script)
  const [isGdriveModalOpen, setIsGdriveModalOpen] = useState(false);
  const [gdriveWebAppUrl, setGdriveWebAppUrl] = useState('');
  const [gdriveSecret, setGdriveSecret] = useState(DEFAULT_GDRIVE_BRIDGE_SECRET);
  const [gdriveTargetEmail, setGdriveTargetEmail] = useState(DEFAULT_GDRIVE_TARGET_EMAIL);
  const [gdriveMeta, setGdriveMeta] = useState({
    configured: false,
    lastStatus: 'unconfigured',
    lastFolderName: '',
    lastOwnerEmail: '',
    lastTestedAt: '',
    lastError: ''
  });
  const [isLoadingGdrive, setIsLoadingGdrive] = useState(false);
  const [isTestingGdrive, setIsTestingGdrive] = useState(false);
  const [gdriveFeedback, setGdriveFeedback] = useState(null);
  const [copiedScriptFlag, setCopiedScriptFlag] = useState(false);

  const loadGdriveSettings = async () => {
    if (!adminToken) return;
    setIsLoadingGdrive(true);
    try {
      const res = await fetchAdminGdriveSettingsInSql(adminToken);
      if (res?.success && res?.data) {
        setGdriveWebAppUrl(res.data.webAppUrl || '');
        setGdriveSecret(res.data.secret || DEFAULT_GDRIVE_BRIDGE_SECRET);
        setGdriveTargetEmail(res.data.targetEmail || DEFAULT_GDRIVE_TARGET_EMAIL);
        setGdriveMeta({
          configured: Boolean(res.data.configured),
          lastStatus: res.data.lastStatus || 'unconfigured',
          lastFolderName: res.data.lastFolderName || '',
          lastOwnerEmail: res.data.lastOwnerEmail || '',
          lastTestedAt: res.data.lastTestedAt || '',
          lastError: res.data.lastError || ''
        });
      }
    } finally {
      setIsLoadingGdrive(false);
    }
  };

  useEffect(() => {
    loadGdriveSettings();
  }, [adminToken]);

  const handleOpenGdriveModal = () => {
    setGdriveFeedback(null);
    setCopiedScriptFlag(false);
    setIsGdriveModalOpen(true);
    loadGdriveSettings();
  };

  const handleCopyBridgeScript = async () => {
    const code = buildAppsScriptBridgeCode(
      gdriveSecret || DEFAULT_GDRIVE_BRIDGE_SECRET,
      gdriveTargetEmail || DEFAULT_GDRIVE_TARGET_EMAIL
    );
    try {
      await navigator.clipboard.writeText(code);
      setCopiedScriptFlag(true);
      setTimeout(() => setCopiedScriptFlag(false), 3000);
    } catch {
      setGdriveFeedback({
        type: 'error',
        text: 'Browser memblokir salin otomatis. Silakan salin manual dari kotak kode.'
      });
    }
  };

  const handleSaveAndTestGdrive = async (testConnection = true) => {
    setGdriveFeedback(null);
    setIsTestingGdrive(true);
    try {
      if (testConnection) {
        const res = await testAdminGdriveConnectionInSql(adminToken, {
          webAppUrl: gdriveWebAppUrl.trim(),
          secret: gdriveSecret.trim() || DEFAULT_GDRIVE_BRIDGE_SECRET,
          targetEmail: gdriveTargetEmail.trim() || DEFAULT_GDRIVE_TARGET_EMAIL
        });
        if (!res?.success) {
          setGdriveFeedback({
            type: 'error',
            text: res?.error || 'Gagal terhubung ke Google Apps Script Web App.'
          });
          return;
        }
        const d = res.data || {};
        setGdriveMeta({
          configured: Boolean(d.configured),
          lastStatus: d.lastStatus || 'connected',
          lastFolderName: d.lastFolderName || res.ping?.folderName || 'ChaizStore_Produk',
          lastOwnerEmail: d.lastOwnerEmail || res.ping?.ownerEmail || '',
          lastTestedAt: d.lastTestedAt || new Date().toISOString(),
          lastError: ''
        });
        setGdriveFeedback({
          type: 'success',
          text: `Terhubung ke Google Drive! Folder target: "${d.lastFolderName || 'ChaizStore_Produk'}" (${d.lastOwnerEmail || 'Aktif'}).`
        });
      } else {
        const res = await saveAdminGdriveSettingsInSql(adminToken, {
          webAppUrl: gdriveWebAppUrl.trim(),
          secret: gdriveSecret.trim() || DEFAULT_GDRIVE_BRIDGE_SECRET,
          targetEmail: gdriveTargetEmail.trim() || DEFAULT_GDRIVE_TARGET_EMAIL
        });
        if (!res?.success) {
          setGdriveFeedback({ type: 'error', text: res?.error || 'Gagal menyimpan pengaturan.' });
          return;
        }
        setGdriveMeta((prev) => ({
          ...prev,
          configured: Boolean(res.data?.configured),
          lastStatus: res.data?.lastStatus || 'configured'
        }));
        setGdriveFeedback({
          type: 'success',
          text: 'Pengaturan URL Google Drive Bridge berhasil disimpan.'
        });
      }
    } finally {
      setIsTestingGdrive(false);
    }
  };

  const enrichedStores = useMemo(() => {
    const safeStores = Array.isArray(allStores) ? allStores.filter(Boolean) : [];
    const safeWd = Array.isArray(withdrawalsList) ? withdrawalsList.filter(Boolean) : [];
    const safeDeps = Array.isArray(depositsList) ? depositsList.filter(Boolean) : [];

    return safeStores.map((store) => {
      const matchedUser = findUserForStore(store, registeredUsers);
      const currentBalance =
        matchedUser && matchedUser.chaizMoney != null ? Number(matchedUser.chaizMoney) || 0 : 0;
      const storeWdPending = safeWd
        .filter((w) => w.sellerStoreId === store.id && w.status === 'pending')
        .reduce((s, w) => s + (Number(w.amount) || 0), 0);
      const storeSalarySum = safeDeps
        .filter(
          (d) =>
            d.status === 'approved' &&
            (d.depositType === 'seller_salary' || d.paymentMethod === 'Gaji Seller Toko') &&
            (d.sellerStoreId === store.id ||
              d.userId === store.id ||
              (store.ownerEmail &&
                d.userEmail &&
                d.userEmail.toLowerCase() === store.ownerEmail.toLowerCase()))
        )
        .reduce((s, d) => s + (Number(d.creditedAmount || d.amount) || 0), 0);

      const storeEmailClean = String(store.ownerEmail || '').toLowerCase().trim();
      const matchedUid = matchedUser?.id || matchedUser?.userId || '';
      const storeProducts = (Array.isArray(allSellerProducts) ? allSellerProducts : []).filter((p) => {
        if (!p) return false;
        if (p.sellerId === store.id || (matchedUid && p.sellerId === matchedUid)) return true;
        if (storeEmailClean && p.sellerEmail && String(p.sellerEmail).toLowerCase().trim() === storeEmailClean) {
          return true;
        }
        return false;
      });

      return {
        store,
        matchedUser,
        currentBalance,
        pendingWdAmount: storeWdPending,
        availableWithdraw: Math.max(0, currentBalance - storeWdPending),
        totalSalaryReceived: storeSalarySum,
        storeProducts
      };
    });
  }, [allStores, allSellerProducts, registeredUsers, withdrawalsList, depositsList]);

  const categorized = useMemo(() => {
    const pending = enrichedStores.filter((x) => x.store.status === 'pending');
    const registered = enrichedStores.filter(
      (x) => x.store.status === 'open' || x.store.status === 'closed'
    );
    const rejected = enrichedStores.filter((x) => x.store.status === 'rejected');
    const pendingWithdrawals = (withdrawalsList || []).filter((w) => w && w.status === 'pending');
    const pendingResets = (passwordResetRequests || []).filter((r) => r && r.status === 'pending');
    const zeroBalanceCount = registered.filter((x) => x.currentBalance === 0).length;
    return { pending, registered, rejected, pendingWithdrawals, pendingResets, zeroBalanceCount };
  }, [enrichedStores, withdrawalsList, passwordResetRequests]);

  const filteredResetRequests = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    const list = Array.isArray(passwordResetRequests) ? passwordResetRequests.filter(Boolean) : [];
    if (!q) return list;
    return list.filter((r) =>
      [r.accountName, r.username, r.userEmail, r.storeName, r.lastRememberedPassword, r.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [passwordResetRequests, searchQuery]);

  const filteredAccountResetTargets = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    const users = Array.isArray(registeredUsers) ? registeredUsers.filter(Boolean) : [];
    const list = users.map((u) => {
      const store = allStores.find(
        (s) =>
          s &&
          ((u.id && s.id === u.id) ||
            (u.email && s.ownerEmail && s.ownerEmail.toLowerCase() === u.email.toLowerCase()))
      );
      return { user: u, store };
    });
    if (!q) return list;
    return list.filter(({ user, store }) =>
      [user.name, user.username, user.email, store?.storeName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [registeredUsers, allStores, searchQuery]);

  const handleTriggerResetPassword = async ({ request = null, user = null, targetKey = '' }) => {
    const busyKey = targetKey || request?.id || user?.id || 'reset';
    if (processingResetId) return;
    setProcessingResetId(busyKey);
    try {
      const res = await onExecutePasswordReset?.({
        request,
        user,
        tempPassword: DEFAULT_ADMIN_TEMP_PASSWORD
      });
      if (res?.success) {
        setLatestResetBanner({
          username: res.request?.username || request?.username || user?.username || '-',
          accountName: res.request?.accountName || request?.accountName || user?.name || 'Akun Seller',
          tempPassword: res.tempPassword || DEFAULT_ADMIN_TEMP_PASSWORD,
          resetAt: new Date().toISOString()
        });
      }
    } finally {
      setProcessingResetId('');
    }
  };

  const filteredList = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    if (subTab === 'withdrawals') {
      return (withdrawalsList || []).filter((w) => {
        if (!w) return false;
        if (!q) return true;
        return [w.id, w.sellerStoreName, w.userName, w.userEmail, w.methodLabel, w.destinationNumber, w.destinationName]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      });
    }

    const base =
      subTab === 'pending'
        ? categorized.pending
        : subTab === 'rejected'
        ? categorized.rejected
        : categorized.registered;

    if (!q) return base;
    return base.filter(({ store, matchedUser }) =>
      [
        store.storeName,
        store.ownerName,
        store.fullNameLegal,
        store.ownerEmail,
        store.phone,
        store.payoutMethodLabel,
        store.payoutAccountNumber,
        matchedUser?.name,
        matchedUser?.email
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [subTab, searchQuery, categorized, withdrawalsList]);

  const handleOpenCreateWithdrawal = (preselectedItem = null) => {
    const targetItem = preselectedItem || categorized.registered[0] || null;
    if (!targetItem) return;
    setWdStoreId(targetItem.store.id);
    setWdMethodId(targetItem.store.payoutMethodId || 'ewallet_dana');
    setWdDestNumber(targetItem.store.payoutAccountNumber || targetItem.store.phone || '');
    setWdDestName(targetItem.store.payoutAccountName || targetItem.store.fullNameLegal || targetItem.store.ownerName || '');
    setWdAmountInput('');
    setWdNoteInput('');
    setIsCreateWdOpen(true);
  };

  const handleSelectWithdrawalStoreChange = (nextStoreId) => {
    setWdStoreId(nextStoreId);
    const found = categorized.registered.find((x) => x.store.id === nextStoreId);
    if (found) {
      setWdMethodId(found.store.payoutMethodId || 'ewallet_dana');
      setWdDestNumber(found.store.payoutAccountNumber || found.store.phone || '');
      setWdDestName(found.store.payoutAccountName || found.store.fullNameLegal || found.store.ownerName || '');
    }
  };

  const selectedCreateWdSeller = useMemo(
    () => categorized.registered.find((x) => x.store.id === wdStoreId) || null,
    [categorized.registered, wdStoreId]
  );

  const handleApproveOrRejectStore = async (store, action, reason = '') => {
    if (!store || isWorkingStore) return;
    setIsWorkingStore(true);
    try {
      const ok = await onReviewStore?.(store.id, action, reason);
      if (ok) {
        setSelectedStoreForReview(null);
        setIsRejectingMode(false);
      }
    } finally {
      setIsWorkingStore(false);
    }
  };

  const handleSubmitSalary = async (e) => {
    e.preventDefault();
    if (!salaryTarget || isPayingSalary) return;
    const amt = parseRupiahDigits(salaryAmountInput);
    if (isNaN(amt) || amt < 1) return;
    setIsPayingSalary(true);
    try {
      const ok = await onPaySalary?.({
        sellerStore: salaryTarget.store,
        userRecord: salaryTarget.matchedUser,
        amount: amt,
        salaryNote: salaryNoteInput.trim() || 'Gaji Seller Toko ChaizStore'
      });
      if (ok) setSalaryTarget(null);
    } finally {
      setIsPayingSalary(false);
    }
  };

  const handleSubmitDeduct = async (e) => {
    e.preventDefault();
    if (!deductTarget || isDeducting) return;
    const amt = parseRupiahDigits(deductAmountInput);
    if (isNaN(amt) || amt < 1) return;
    setIsDeducting(true);
    try {
      const ok = await onDeductWallet?.({
        sellerStore: deductTarget.store,
        userRecord: deductTarget.matchedUser,
        amount: amt,
        reason: deductReasonInput.trim() || 'Penyesuaian saldo oleh Admin'
      });
      if (ok) setDeductTarget(null);
    } finally {
      setIsDeducting(false);
    }
  };

  const handleSubmitNewWithdrawal = async (e) => {
    e.preventDefault();
    if (!selectedCreateWdSeller || isSubmittingWd) return;
    const amt = parseRupiahDigits(wdAmountInput);
    if (isNaN(amt) || amt < 1000) return;

    setIsSubmittingWd(true);
    try {
      const ok = await onSubmitWithdrawal?.({
        sellerStore: selectedCreateWdSeller.store,
        userRecord: selectedCreateWdSeller.matchedUser,
        amount: amt,
        methodId: wdMethodId,
        destinationNumber: wdDestNumber,
        destinationName: wdDestName,
        note: wdNoteInput
      });
      if (ok) {
        setIsCreateWdOpen(false);
        setSubTab('withdrawals');
      }
    } finally {
      setIsSubmittingWd(false);
    }
  };

  const handleWithdrawalDecision = async (wdId, action, reason = '') => {
    if (!wdId || isProcessingWdId) return;
    setIsProcessingWdId(wdId);
    try {
      const ok = await onProcessWithdrawal?.({ withdrawalId: wdId, action, reason });
      if (ok) setWdToReject(null);
    } finally {
      setIsProcessingWdId(null);
    }
  };

  return (
    <div className="tab-pane-content">
      {/* Header Welcome Bar */}
      <section className="admin-welcome-bar">
        <div className="welcome-text">
          <h2>🏪 Seller Toko, Verifikasi Pendaftar &amp; Pencairan Dana</h2>
          <p>
            Baca detail data pendaftar <strong>Seller Toko (Pending)</strong> sebelum menyetujui, kelola{' '}
            <strong>Seller Terdaftar</strong>, bayar <strong>Gaji Seller</strong>, <strong>Kurangi Saldo</strong> Dompet, serta proses pengajuan <strong>Pencairan Uang</strong> sesuai method website.
          </p>
        </div>

        <div className="admin-quick-actions orders-quick-actions-bar">
          <button
            type="button"
            className={`admin-action-btn action-gdrive-bridge ${gdriveMeta.configured ? 'is-connected' : 'is-pending'}`}
            onClick={handleOpenGdriveModal}
            title="Hubungkan penyimpanan foto produk ke Google Drive 5TB via Google Apps Script"
          >
            <i className="fa-brands fa-google-drive"></i>
            <span>
              {gdriveMeta.lastStatus === 'connected'
                ? 'Google Drive 5TB Aktif'
                : gdriveMeta.configured
                ? 'Google Drive Disetel'
                : 'Atur Google Drive 5TB'}
            </span>
          </button>
          {categorized.registered.length > 0 && (
            <button
              type="button"
              className="admin-action-btn action-seller-feature"
              onClick={() => handleOpenCreateWithdrawal()}
              title="Ajukan pencairan uang Seller ke metode DANA, GoPay, OVO, QRIS, atau Bank"
            >
              <i className="fa-solid fa-money-bill-transfer"></i>
              <span>Ajukan Pencairan Uang</span>
            </button>
          )}
          <button
            type="button"
            className="admin-action-btn action-refresh-orders"
            onClick={onRefreshAll}
            title="Muat ulang semua data Seller Toko & Pencairan"
          >
            <i className="fa-solid fa-arrows-rotate"></i>
            <span>Refresh Seller</span>
          </button>
        </div>
      </section>

      {/* Stat Cards */}
      <section className="admin-stats-grid orders-stats-grid">
        <div
          className={`admin-stat-card ${subTab === 'pending' ? 'active-filter' : ''}`}
          onClick={() => setSubTab('pending')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(245, 158, 11, 0.16)', color: '#fbbf24' }}>
            <i className="fa-solid fa-user-clock"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Pending Dibaca Admin</span>
            <strong className="stat-value text-warning">{categorized.pending.length}</strong>
          </div>
        </div>

        <div
          className={`admin-stat-card ${subTab === 'registered' ? 'active-filter' : ''}`}
          onClick={() => setSubTab('registered')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#34d399' }}>
            <i className="fa-solid fa-store"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Seller Sudah Terdaftar</span>
            <strong className="stat-value text-success">{categorized.registered.length}</strong>
          </div>
        </div>

        <div
          className={`admin-stat-card ${subTab === 'withdrawals' ? 'active-filter' : ''}`}
          onClick={() => setSubTab('withdrawals')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(6, 182, 212, 0.16)', color: '#22d3ee' }}>
            <i className="fa-solid fa-money-bill-transfer"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Ajuan Pencairan Pending</span>
            <strong className="stat-value text-cyan">{categorized.pendingWithdrawals.length}</strong>
          </div>
        </div>

        <div
          className="admin-stat-card"
          onClick={() => setSubTab('registered')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(251, 146, 60, 0.16)', color: '#fb923c' }}>
            <i className="fa-solid fa-wallet"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Seller Saldo Rp 0</span>
            <strong className="stat-value">{categorized.zeroBalanceCount}</strong>
          </div>
        </div>

        <div
          className={`admin-stat-card ${subTab === 'account_reset' ? 'active-filter' : ''}`}
          onClick={() => setSubTab('account_reset')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(14, 165, 233, 0.16)', color: '#38bdf8' }}>
            <i className="fa-solid fa-key"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Reset Password Akun</span>
            <strong className="stat-value text-cyan">{categorized.pendingResets.length}</strong>
          </div>
        </div>

        <div
          className={`admin-stat-card ${subTab === 'rejected' ? 'active-filter' : ''}`}
          onClick={() => setSubTab('rejected')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap" style={{ background: 'rgba(239, 68, 68, 0.16)', color: '#f87171' }}>
            <i className="fa-solid fa-circle-xmark"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Pendaftar Ditolak</span>
            <strong className="stat-value text-danger">{categorized.rejected.length}</strong>
          </div>
        </div>
      </section>

      {/* Filter Sub-Tabs & Search */}
      <section className="admin-filter-bar">
        <div className="filter-pill-group">
          <button
            type="button"
            className={`filter-pill ${subTab === 'pending' ? 'active' : ''}`}
            onClick={() => setSubTab('pending')}
          >
            <span className="pill-dot warning"></span>
            Pending Verifikasi ({categorized.pending.length})
          </button>
          <button
            type="button"
            className={`filter-pill ${subTab === 'registered' ? 'active' : ''}`}
            onClick={() => setSubTab('registered')}
          >
            <span className="pill-dot success"></span>
            Sudah Terdaftar ({categorized.registered.length})
          </button>
          <button
            type="button"
            className={`filter-pill ${subTab === 'withdrawals' ? 'active' : ''}`}
            onClick={() => setSubTab('withdrawals')}
          >
            <span className="pill-dot" style={{ background: '#22d3ee' }}></span>
            Pencairan Uang ({withdrawalsList.length})
          </button>
          <button
            type="button"
            className={`filter-pill ${subTab === 'account_reset' ? 'active' : ''}`}
            onClick={() => setSubTab('account_reset')}
          >
            <span className="pill-dot" style={{ background: '#38bdf8' }}></span>
            Fitur Akun: Reset Password ({categorized.pendingResets.length > 0 ? `${categorized.pendingResets.length} Baru` : passwordResetRequests.length})
          </button>
          <button
            type="button"
            className={`filter-pill ${subTab === 'rejected' ? 'active' : ''}`}
            onClick={() => setSubTab('rejected')}
          >
            <span className="pill-dot danger"></span>
            Ditolak ({categorized.rejected.length})
          </button>
        </div>

        <div className="search-input-wrap">
          <i className="fa-solid fa-magnifying-glass search-icon"></i>
          <input
            type="text"
            placeholder={
              subTab === 'withdrawals'
                ? 'Cari toko, method pencairan, rekening tujuan...'
                : subTab === 'account_reset'
                ? 'Cari nama akun, @username, atau toko seller...'
                : 'Cari nama toko, pengelola, email, WhatsApp...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="admin-search-input"
          />
          {searchQuery && (
            <button type="button" className="clear-search-btn" onClick={() => setSearchQuery('')}>
              <i className="fa-solid fa-xmark"></i>
            </button>
          )}
        </div>
      </section>

      {/* TAB CONTENT: PENDING / REGISTERED / WITHDRAWALS / ACCOUNT_RESET / REJECTED */}
      <section className="admin-orders-list-section">
        {subTab === 'account_reset' ? (
          <div className="admin-pw-reset-panel">
            <div className="admin-pw-reset-hero">
              <div className="admin-pw-reset-hero-icon">
                <i className="fa-solid fa-shield-halved"></i>
              </div>
              <div className="admin-pw-reset-hero-text">
                <h3>🔐 Fitur Khusus Akun: Reset Password Seller &amp; Pengguna</h3>
                <p>
                  Setiap klik <strong>Reset Password</strong> akan otomatis menyetel password sementara menjadi{' '}
                  <code>{DEFAULT_ADMIN_TEMP_PASSWORD}</code> dan mengirimkannya langsung ke jendela pemberitahuan Seller agar dapat mengetik{' '}
                  <code>{DEFAULT_ADMIN_TEMP_PASSWORD}</code> lalu mengganti ke password baru yang aman.
                </p>
              </div>
            </div>

            {latestResetBanner && (
              <div className="admin-pw-reset-success-banner">
                <div>
                  <strong>
                    <i className="fa-solid fa-circle-check text-success"></i> Password Berhasil Di-Reset &amp; Terkirim ke Seller!
                  </strong>
                  <p>
                    Akun <strong>{latestResetBanner.accountName}</strong> (<code>@{latestResetBanner.username}</code>) kini memakai password sementara:{' '}
                    <code className="admin-temp-pw-code">{latestResetBanner.tempPassword}</code>
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn-pay-seller-salary"
                    onClick={() => navigator?.clipboard?.writeText(latestResetBanner.tempPassword)}
                  >
                    <i className="fa-regular fa-copy"></i>
                    <span>Salin {latestResetBanner.tempPassword}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-modal-close"
                    onClick={() => setLatestResetBanner(null)}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
              </div>
            )}

            <h4 className="admin-pw-reset-section-title">
              <i className="fa-solid fa-inbox text-warning"></i> Antrean Pengajuan Lupa Password ({filteredResetRequests.length})
            </h4>

            {filteredResetRequests.length === 0 ? (
              <div className="admin-empty-state" style={{ marginBottom: '22px' }}>
                <i className="fa-solid fa-key"></i>
                <h3>Belum Ada Ajuan Lupa Password</h3>
                <p>
                  Jika seller atau pengguna menekan tombol "Lupa Password?" pada form login/pesanan, pengajuan nama, username, dan password terakhir mereka otomatis muncul di sini.
                </p>
              </div>
            ) : (
              <div className="admin-orders-table-wrapper" style={{ marginBottom: '24px' }}>
                <table className="admin-orders-table">
                  <thead>
                    <tr>
                      <th>Waktu Ajuan</th>
                      <th>Nama Akun &amp; Username</th>
                      <th>Password Terakhir Diingat</th>
                      <th>Password Reset &amp; Status</th>
                      <th style={{ textAlign: 'center' }}>Aksi Reset Password</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredResetRequests.map((reqItem) => {
                      const dt = formatFullDateTime ? formatFullDateTime(reqItem.createdAt) : null;
                      const isPending = reqItem.status === 'pending';
                      const isResetDone = reqItem.status === 'reset_done';
                      const isCompleted = reqItem.status === 'completed';
                      const isRejected = reqItem.status === 'rejected';
                      return (
                        <tr key={reqItem.id} className={isPending ? 'order-row-urgent' : ''}>
                          <td>
                            <div className="depo-time-cell">
                              <span className="order-id-chip">#{String(reqItem.id).slice(-6)}</span>
                              <small>{dt ? dt.full : (formatTimeAgo?.(reqItem.createdAt) || '-')}</small>
                            </div>
                          </td>
                          <td>
                            <div className="depo-user-info">
                              <strong>{reqItem.accountName || '-'}</strong>
                              <span style={{ color: '#38bdf8', fontWeight: 700 }}>@{reqItem.username || '-'}</span>
                              {reqItem.storeName && (
                                <span className="depo-seller-inline-badge">
                                  <i className="fa-solid fa-store"></i> {reqItem.storeName}
                                </span>
                              )}
                              {reqItem.userEmail && <small>{reqItem.userEmail}</small>}
                            </div>
                          </td>
                          <td>
                            <code className="admin-last-pw-chip">{reqItem.lastRememberedPassword || '-'}</code>
                          </td>
                          <td>
                            {isPending && (
                              <span className="deposit-badge pending">Menunggu Reset Admin</span>
                            )}
                            {isResetDone && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <span className="deposit-badge approved">
                                  Aktif: <strong>{reqItem.tempPassword || DEFAULT_ADMIN_TEMP_PASSWORD}</strong>
                                </span>
                                <small style={{ color: '#94a3b8' }}>Terkirim ke jendela akun Seller</small>
                              </div>
                            )}
                            {isCompleted && (
                              <span className="deposit-badge approved">
                                ✅ Seller Sudah Buat Password Baru
                              </span>
                            )}
                            {isRejected && (
                              <span className="deposit-badge rejected">Ditolak</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <div className="seller-toko-actions-wrap">
                              <button
                                type="button"
                                className="btn-pay-seller-salary"
                                disabled={processingResetId === reqItem.id}
                                onClick={() => handleTriggerResetPassword({ request: reqItem, targetKey: reqItem.id })}
                              >
                                <i className={`fa-solid ${processingResetId === reqItem.id ? 'fa-spinner fa-spin' : 'fa-key'}`}></i>
                                <span>
                                  {isResetDone ? `Reset Ulang (${DEFAULT_ADMIN_TEMP_PASSWORD})` : `Reset Password (${DEFAULT_ADMIN_TEMP_PASSWORD})`}
                                </span>
                              </button>
                              {isPending && (
                                <button
                                  type="button"
                                  className="btn-deduct-seller-wallet"
                                  onClick={() => onRejectPasswordReset?.(reqItem.id)}
                                >
                                  <i className="fa-solid fa-xmark"></i>
                                  <span>Tolak</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <h4 className="admin-pw-reset-section-title">
              <i className="fa-solid fa-users-gear text-cyan"></i> Reset Langsung Akun Seller &amp; Pengguna ({filteredAccountResetTargets.length})
            </h4>

            <div className="admin-orders-table-wrapper">
              <table className="admin-orders-table">
                <thead>
                  <tr>
                    <th>Akun &amp; Toko Seller</th>
                    <th>Username &amp; Status Keamanan</th>
                    <th style={{ textAlign: 'center' }}>Reset Langsung</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAccountResetTargets.map(({ user, store }) => {
                    const busyKey = `direct_${user.id}`;
                    return (
                      <tr key={user.id}>
                        <td>
                          <div className="depo-user-info">
                            <strong>{user.name || 'Pengguna'}</strong>
                            <small>{user.email || '-'}</small>
                            {store && (
                              <span className="depo-seller-inline-badge">
                                <i className="fa-solid fa-store"></i> Seller: {store.storeName}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="depo-user-info">
                            <span style={{ color: '#38bdf8', fontWeight: 700 }}>
                              {user.username ? `@${user.username}` : '(Belum daftar username)'}
                            </span>
                            {user.mustChangePassword && (
                              <span className="deposit-badge pending" style={{ alignSelf: 'flex-start' }}>
                                Memakai Password Reset (Wajib Ganti Baru)
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="btn-withdraw-seller-admin"
                            disabled={processingResetId === busyKey}
                            onClick={() => handleTriggerResetPassword({ user, targetKey: busyKey })}
                          >
                            <i className={`fa-solid ${processingResetId === busyKey ? 'fa-spinner fa-spin' : 'fa-rotate'}`}></i>
                            <span>Reset ke {DEFAULT_ADMIN_TEMP_PASSWORD}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : subTab === 'withdrawals' ? (
          filteredList.length === 0 ? (
            <div className="admin-empty-state">
              <i className="fa-solid fa-money-bill-transfer"></i>
              <h3>Belum Ada Pengajuan Pencairan Uang</h3>
              <p>
                Pengajuan pencairan uang dari Seller (atau yang diajukan Admin untuk Seller terdaftar) akan tampil lengkap beserta method pencairannya di sini.
              </p>
              {categorized.registered.length > 0 && (
                <button
                  type="button"
                  className="btn-pay-seller-salary"
                  style={{ marginTop: '10px' }}
                  onClick={() => handleOpenCreateWithdrawal()}
                >
                  <i className="fa-solid fa-plus"></i>
                  <span>Buat Ajuan Pencairan Uang Seller</span>
                </button>
              )}
            </div>
          ) : (
            <div className="admin-orders-table-wrapper">
              <table className="admin-orders-table">
                <thead>
                  <tr>
                    <th>ID &amp; Waktu Ajuan</th>
                    <th>Seller Toko &amp; Pemilik</th>
                    <th>Method Pencairan &amp; Rekening</th>
                    <th>Nominal Cair</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'center' }}>Aksi Admin</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredList.map((wd) => {
                    const isPending = wd.status === 'pending';
                    const isApproved = wd.status === 'approved';
                    const dt = formatFullDateTime ? formatFullDateTime(wd.createdAt) : null;
                    return (
                      <tr key={wd.id} className={isPending ? 'order-row-urgent' : ''}>
                        <td>
                          <div className="depo-time-cell">
                            <span className="depo-id-badge">#{String(wd.id).slice(-8)}</span>
                            <div className="depo-date-text">{dt ? dt.full : wd.createdAt}</div>
                            <span className="depo-relative-text">{formatTimeAgo?.(wd.createdAt)}</span>
                          </div>
                        </td>
                        <td>
                          <div className="seller-store-cell">
                            <strong className="seller-store-title">
                              <i className="fa-solid fa-store"></i> {wd.sellerStoreName}
                            </strong>
                            <span className="depo-user-name" style={{ fontSize: '0.82rem' }}>{wd.userName}</span>
                            <span className="depo-user-email">{wd.userEmail}</span>
                          </div>
                        </td>
                        <td>
                          <div className="seller-wd-method-cell">
                            <span className="depo-gateway-pill gateway-salary">
                              <i className="fa-solid fa-building-columns"></i> {wd.methodLabel}
                            </span>
                            <strong style={{ color: '#e2e8f0', fontSize: '0.85rem' }}>
                              {wd.destinationNumber}
                            </strong>
                            <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                              a.n {wd.destinationName || wd.userName}
                            </span>
                            {wd.note && (
                              <span style={{ fontSize: '0.72rem', color: '#38bdf8' }}>
                                Ket: {wd.note}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <strong style={{ fontSize: '1.05rem', color: '#34d399', fontWeight: 800 }}>
                            Rp {Number(wd.amount || 0).toLocaleString('id-ID')}
                          </strong>
                        </td>
                        <td>
                          <span className={`deposit-badge ${wd.status}`}>
                            {isPending ? 'Menunggu Cair' : isApproved ? 'Sudah Dicairkan' : 'Ditolak'}
                          </span>
                          {wd.status === 'rejected' && wd.rejectReason && (
                            <div style={{ fontSize: '0.7rem', color: '#f87171', marginTop: '3px' }}>
                              Alasan: {wd.rejectReason}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {isPending ? (
                            <div className="deposit-action-btns" style={{ justifyContent: 'center' }}>
                              <button
                                type="button"
                                className="btn-pay-seller-salary"
                                disabled={isProcessingWdId === wd.id}
                                onClick={() => handleWithdrawalDecision(wd.id, 'approve')}
                              >
                                <i className="fa-solid fa-check"></i>
                                <span>Setujui &amp; Cairkan</span>
                              </button>
                              <button
                                type="button"
                                className="btn-action-reject"
                                disabled={isProcessingWdId === wd.id}
                                onClick={() => {
                                  setWdToReject(wd);
                                  setWdRejectReason('Nomor rekening / E-Wallet tujuan tidak valid.');
                                }}
                              >
                                <i className="fa-solid fa-xmark"></i>
                                <span>Tolak</span>
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                              {isApproved ? `Dicairkan (${wd.processedBy || 'Admin'})` : `Ditolak (${wd.processedBy || 'Admin'})`}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredList.length === 0 ? (
          <div className="admin-empty-state">
            <i className="fa-solid fa-store"></i>
            <h3>
              {subTab === 'pending'
                ? 'Tidak Ada Pendaftar Seller Pending'
                : subTab === 'rejected'
                ? 'Tidak Ada Pendaftar Ditolak'
                : 'Belum Ada Seller Terdaftar'}
            </h3>
            <p>
              {subTab === 'pending'
                ? 'Saat pelanggan mendaftar toko di halaman Toko Saya, ajuan mereka akan muncul di sini untuk Anda baca & setujui.'
                : 'Seller yang sudah disetujui Admin akan muncul di daftar ini lengkap dengan tombol Bayar Gaji, Kurangi Saldo, & Pencairan.'}
            </p>
          </div>
        ) : (
          <div className="admin-orders-table-wrapper">
            <table className="admin-orders-table">
              <thead>
                <tr>
                  <th>Toko Seller &amp; Kategori</th>
                  <th>Pengelola &amp; Kontak Seller</th>
                  <th>Rekening / Method Pencairan</th>
                  <th>Saldo Dompet</th>
                  <th style={{ textAlign: 'center' }}>Aksi Admin</th>
                </tr>
              </thead>
              <tbody>
                {filteredList.map((item) => {
                  const { store, matchedUser, currentBalance, totalSalaryReceived, pendingWdAmount, storeProducts = [] } = item;
                  const avatar = [matchedUser?.picture, matchedUser?.photoURL, store.avatar].find(isValidPhotoUrl) || null;
                  const isPending = store.status === 'pending';
                  const isRejected = store.status === 'rejected';
                  const isRegisteredClickable = !isPending && !isRejected;
                  const isStoreReviewHold = isRegisteredClickable && store.status !== 'open' && /tinjau/i.test(store.rejectionReason || '');
                  const underReviewProdsCount = storeProducts.filter((p) => p.status === 'under_review').length;
                  const blockedProdsCount = storeProducts.filter((p) => p.status === 'blocked').length;

                  return (
                    <tr
                      key={store.id}
                      className={`${isPending ? 'order-row-urgent' : ''} ${isRegisteredClickable ? 'seller-registered-clickable-row' : ''} ${isStoreReviewHold || underReviewProdsCount > 0 ? 'seller-row-has-review' : ''}`}
                      onClick={() => {
                        if (isRegisteredClickable) {
                          setSelectedRegisteredStoreId(store.id);
                          setModerationReasonInput('');
                        }
                      }}
                    >
                      <td>
                        <div className="seller-store-cell">
                          <div className="seller-store-badge-row">
                            <strong className="seller-store-title">
                              <i className="fa-solid fa-store"></i> {store.storeName}
                            </strong>
                            <span
                              className={`deposit-badge ${
                                isPending
                                  ? 'pending'
                                  : isRejected
                                  ? 'rejected'
                                  : isStoreReviewHold
                                  ? 'review-yellow'
                                  : store.status === 'open'
                                  ? 'approved'
                                  : 'rejected'
                              }`}
                              style={{ fontSize: '0.68rem', padding: '2px 8px' }}
                            >
                              {isPending
                                ? 'Pending ACC'
                                : isRejected
                                ? 'Ditolak'
                                : isStoreReviewHold
                                ? 'Ditinjau Admin'
                                : store.status === 'open'
                                ? 'Aktif'
                                : 'Diblokir / Tutup'}
                            </span>
                          </div>
                          <div className="seller-store-sub">
                            <span>{store.salesType || store.categoryLabel || 'Produk Digital'}</span>
                            {store.city && <span>&bull; {store.city}</span>}
                          </div>
                          {isRegisteredClickable && (
                            <div className="seller-row-prod-summary">
                              <span>
                                <i className="fa-solid fa-cubes"></i> {storeProducts.length} Produk dijual
                              </span>
                              {underReviewProdsCount > 0 && (
                                <span className="prod-mod-count-pill is-review-yellow">
                                  <i className="fa-solid fa-magnifying-glass"></i> {underReviewProdsCount} Ditinjau
                                </span>
                              )}
                              {blockedProdsCount > 0 && (
                                <span className="prod-mod-count-pill is-blocked-red">
                                  <i className="fa-solid fa-ban"></i> {blockedProdsCount} Diblokir
                                </span>
                              )}
                            </div>
                          )}
                          <span className="depo-relative-text">
                            Daftar {formatTimeAgo?.(store.createdAt)}
                          </span>
                        </div>
                      </td>

                      <td>
                        <div className="depo-user-cell">
                          <div className="depo-user-avatar-wrap">
                            {avatar ? (
                              <img
                                src={avatar}
                                alt={store.ownerName || store.storeName}
                                className="depo-user-avatar"
                                referrerPolicy="no-referrer"
                                onError={(e) => { e.target.style.display = 'none'; }}
                              />
                            ) : (
                              <div className="depo-user-initial">
                                {(store.fullNameLegal || store.ownerName || store.storeName || 'S').charAt(0).toUpperCase()}
                              </div>
                            )}
                          </div>
                          <div className="depo-user-details">
                            <strong className="depo-user-name">
                              {store.fullNameLegal || matchedUser?.name || store.ownerName}
                            </strong>
                            <span className="depo-user-email">{store.ownerEmail || matchedUser?.email || '-'}</span>
                            {store.phone && (
                              <a
                                href={`https://wa.me/${String(store.phone).replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noreferrer"
                                className="depo-user-phone"
                              >
                                <i className="fa-brands fa-whatsapp"></i> {store.phone}
                              </a>
                            )}
                            {store.identityLastDigits && (
                              <span style={{ fontSize: '0.7rem', color: '#38bdf8' }}>
                                <i className="fa-solid fa-id-card"></i> {store.identityType || 'KTP'}: ****{store.identityLastDigits}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td>
                        <div className="seller-wd-method-cell">
                          <span className="depo-gateway-pill gateway-salary">
                            <i className="fa-solid fa-wallet"></i> {store.payoutMethodLabel || 'Belum diisi'}
                          </span>
                          <strong style={{ color: '#e2e8f0', fontSize: '0.82rem' }}>
                            {store.payoutAccountNumber || '-'}
                          </strong>
                          <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                            a.n {store.payoutAccountName || store.fullNameLegal || '-'}
                          </span>
                        </div>
                      </td>

                      <td>
                        <div className="seller-wallet-box">
                          <div className={`user-current-chaizmoney-badge ${currentBalance === 0 ? 'is-zero' : ''}`}>
                            <i className="fa-solid fa-wallet text-cyan"></i>
                            <span className="badge-label">Dompet:</span>
                            <strong>Rp {currentBalance.toLocaleString('id-ID')}</strong>
                          </div>
                          {totalSalaryReceived > 0 && (
                            <span style={{ fontSize: '0.7rem', color: '#34d399' }}>
                              Total Gaji: Rp {totalSalaryReceived.toLocaleString('id-ID')}
                            </span>
                          )}
                          {pendingWdAmount > 0 && (
                            <span style={{ fontSize: '0.7rem', color: '#fbbf24' }}>
                              Antri Cair: Rp {pendingWdAmount.toLocaleString('id-ID')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        {isPending || isRejected ? (
                          <div className="seller-toko-actions-wrap">
                            <button
                              type="button"
                              className="btn-seller-read-review"
                              onClick={() => {
                                setSelectedStoreForReview(item);
                                setIsRejectingMode(false);
                              }}
                            >
                              <i className="fa-solid fa-file-shield"></i>
                              <span>{isPending ? 'Baca & ACC' : 'Baca / ACC Ulang'}</span>
                            </button>
                          </div>
                        ) : (
                          <div className="seller-toko-actions-wrap" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn-inspect-seller-products"
                              onClick={() => {
                                setSelectedRegisteredStoreId(store.id);
                                setModerationReasonInput('');
                              }}
                              title="Lihat akun & seluruh produk yang dijual seller ini"
                            >
                              <i className="fa-solid fa-boxes-stacked"></i>
                              <span>Produk ({storeProducts.length})</span>
                            </button>

                            <button
                              type="button"
                              className="btn-pay-seller-salary"
                              onClick={() => {
                                setSalaryTarget(item);
                                setSalaryAmountInput('50.000');
                                setSalaryNoteInput(`Gaji Seller Toko • ${store.storeName}`);
                              }}
                            >
                              <i className="fa-solid fa-hand-holding-dollar"></i>
                              <span>Bayar Gaji</span>
                            </button>

                            <button
                              type="button"
                              className="btn-deduct-seller-wallet"
                              onClick={() => {
                                setDeductTarget(item);
                                setDeductAmountInput('');
                                setDeductReasonInput(DEDUCT_REASON_PRESETS[0]);
                              }}
                              title="Kurangi saldo Dompet seller"
                            >
                              <i className="fa-solid fa-minus-circle"></i>
                              <span>Kurangi Saldo</span>
                            </button>

                            <button
                              type="button"
                              className="btn-withdraw-seller-admin"
                              onClick={() => handleOpenCreateWithdrawal(item)}
                              title="Ajukan pencairan uang untuk seller ini"
                            >
                              <i className="fa-solid fa-money-bill-transfer"></i>
                              <span>Cairkan Uang</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MODAL 1: BACA DATA PENDAFTARAN ANTI-PENIPUAN & ACC / TOLAK SELLER */}
      {selectedStoreForReview && (() => {
        const liveSelected =
          enrichedStores.find((x) => x.store.id === selectedStoreForReview.store?.id) ||
          selectedStoreForReview;
        const { store, matchedUser } = liveSelected;
        const validIdentityPhoto = isValidPhotoUrl(store.identityPhotoUrl) ? store.identityPhotoUrl : null;
        const validStoreLogo = isValidPhotoUrl(store.avatar) ? store.avatar : null;
        const validAccountPhoto = [matchedUser?.picture, matchedUser?.photoURL].find(isValidPhotoUrl) || null;
        const validProfilePhoto = validStoreLogo || validAccountPhoto || null;
        const cleanWaDigits = String(store.phone || '').replace(/\D/g, '');
        const dtSubmitted = formatFullDateTime ? formatFullDateTime(store.createdAt) : null;
        return (
          <div className="admin-modal-backdrop" onClick={() => !isWorkingStore && setSelectedStoreForReview(null)}>
            <div className="modal-box-credit-deposit seller-review-reader-modal" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header seller-reader-header">
                <div className="modal-title-wrap">
                  <div className="seller-reader-header-icon">
                    <i className="fa-solid fa-file-shield"></i>
                  </div>
                  <div>
                    <h3>Tinjau Formulir Pendaftaran Seller</h3>
                    <span className="seller-reader-subtitle">
                      Periksa data pengelola, detail toko, metode pencairan &amp; foto toko sebelum ACC
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-modal-close"
                  onClick={() => setSelectedStoreForReview(null)}
                  disabled={isWorkingStore}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="seller-reader-body">
                {/* Ringkasan Pendaftar */}
                <div className="seller-reader-summary-bar">
                  <div className="reader-summary-store">
                    <div className="reader-summary-avatar">
                      {validProfilePhoto ? (
                        <img src={validProfilePhoto} alt={store.storeName} referrerPolicy="no-referrer" />
                      ) : (
                        <span>{(store.storeName || 'S').charAt(0).toUpperCase()}</span>
                      )}
                    </div>
                    <div>
                      <div className="reader-summary-title-row">
                        <h4>{store.storeName}</h4>
                        <span className={`deposit-badge ${store.status === 'rejected' ? 'rejected' : 'pending'}`}>
                          {store.status === 'rejected' ? 'Ditolak' : 'Menunggu ACC'}
                        </span>
                      </div>
                      <p className="reader-summary-meta">
                        Diajukan {dtSubmitted ? dtSubmitted.full : (formatTimeAgo?.(store.createdAt) || '-')}
                      </p>
                    </div>
                  </div>
                  <div className="reader-compliance-badge">
                    <i className="fa-solid fa-shield-check"></i>
                    <span>
                      {Number(store.policiesReadCount) >= 7
                        ? '7/7 Pasal Kebijakan Dibaca'
                        : `${store.policiesReadCount || 5}/5 Bagian Aturan Disetujui`}
                    </span>
                  </div>
                </div>

                {/* Seksi 1: Profil Toko & Operasional */}
                <section className="reader-section-card">
                  <div className="reader-section-title">
                    <i className="fa-solid fa-store"></i>
                    <span>1. Profil Toko &amp; Jenis Penjualan</span>
                  </div>
                  <div className="seller-reader-grid">
                    <div className="reader-field">
                      <span className="reader-label">Nama Toko</span>
                      <strong className="reader-value">{store.storeName || '-'}</strong>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">Jam Operasional</span>
                      <strong className="reader-value">{store.operatingHours || '-'}</strong>
                    </div>
                    <div className="reader-field is-wide is-highlight-cyan">
                      <span className="reader-label">Jenis Penjualan (Ditulis Sendiri Oleh Pendaftar)</span>
                      <strong className="reader-value">{store.salesType || store.categoryLabel || '-'}</strong>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">Asal / Keterangan Stok</span>
                      <strong className="reader-value">{store.stockSource || '-'}</strong>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">Pengalaman Berjualan</span>
                      <strong className="reader-value">{store.experienceDesc || 'Baru mulai'}</strong>
                    </div>
                    <div className="reader-field is-wide">
                      <span className="reader-label">Kota / Area Domisili</span>
                      <strong className="reader-value">{store.city || '-'}</strong>
                    </div>
                    <div className="reader-field is-wide">
                      <span className="reader-label">Komitmen Garansi &amp; Slogan Toko</span>
                      <strong className="reader-value">{store.warrantyPolicy || store.slogan || '-'}</strong>
                    </div>
                  </div>
                </section>

                {/* Seksi 2: Data Pengelola & Kontak */}
                <section className="reader-section-card">
                  <div className="reader-section-title">
                    <i className="fa-solid fa-user-check"></i>
                    <span>2. Data Pengelola &amp; Kontak Seller</span>
                  </div>
                  <div className="seller-reader-grid">
                    <div className="reader-field">
                      <span className="reader-label">Nama Lengkap Pengelola</span>
                      <strong className="reader-value">{store.fullNameLegal || store.ownerName || '-'}</strong>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">Nama Panggilan / Sapaan</span>
                      <strong className="reader-value">{store.displayName || store.ownerName || '-'}</strong>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">WhatsApp Utama</span>
                      <div className="reader-value-row">
                        <strong className="reader-value">{store.phone || '-'}</strong>
                        {cleanWaDigits && (
                          <a
                            href={`https://wa.me/${cleanWaDigits}`}
                            target="_blank"
                            rel="noreferrer"
                            className="reader-wa-chip"
                          >
                            <i className="fa-brands fa-whatsapp"></i> Chat WA
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">Kontak Cadangan</span>
                      <strong className="reader-value">{store.backupContact || '-'}</strong>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">Email Akun Terdaftar</span>
                      <strong className="reader-value">{store.ownerEmail || '-'}</strong>
                    </div>
                    {store.identityLastDigits && (
                      <div className="reader-field">
                        <span className="reader-label">Catatan Identitas Lama ({store.identityType || 'KTP'})</span>
                        <strong className="reader-value reader-mono">****{store.identityLastDigits}</strong>
                      </div>
                    )}
                    <div className="reader-field is-wide">
                      <span className="reader-label">Akun Sosial Media Pendaftar</span>
                      <strong className="reader-value">{store.socialLink || 'Tidak dicantumkan (opsional)'}</strong>
                    </div>
                  </div>
                </section>

                {/* Seksi 3: Rekening Pencairan & Konfirmasi */}
                <section className="reader-section-card">
                  <div className="reader-section-title">
                    <i className="fa-solid fa-building-columns"></i>
                    <span>3. Metode Pencairan &amp; Persetujuan</span>
                  </div>
                  <div className="seller-reader-grid">
                    <div className="reader-field is-highlight-emerald">
                      <span className="reader-label">Metode Pencairan</span>
                      <strong className="reader-value">{store.payoutMethodLabel || '-'}</strong>
                    </div>
                    <div className="reader-field is-highlight-emerald">
                      <span className="reader-label">Nomor Rekening / E-Wallet</span>
                      <strong className="reader-value reader-mono">{store.payoutAccountNumber || '-'}</strong>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">Atas Nama Pemilik Rekening</span>
                      <strong className="reader-value">{store.payoutAccountName || '-'}</strong>
                    </div>
                    <div className="reader-field">
                      <span className="reader-label">Bank / Cabang / Catatan</span>
                      <strong className="reader-value">{store.payoutBankBranch || '-'}</strong>
                    </div>
                    <div className="reader-field is-wide">
                      <span className="reader-label">Nama Konfirmasi Persetujuan Aturan</span>
                      <strong className="reader-value" style={{ color: '#34d399' }}>
                        <i className="fa-solid fa-signature" style={{ marginRight: '6px' }}></i>
                        {store.digitalSignatureName || store.fullNameLegal || '-'}
                      </strong>
                    </div>
                  </div>
                </section>

                {/* Seksi 4: Logo Toko & Foto Profil */}
                <section className="reader-section-card">
                  <div className="reader-section-title">
                    <i className="fa-solid fa-images"></i>
                    <span>4. Logo Toko &amp; Foto Profil Pendaftar</span>
                  </div>
                  <div className="reader-photo-grid">
                    <div className="reader-photo-box">
                      <div className="reader-photo-box-head">
                        <span>Logo Toko ({store.storeName})</span>
                        {validStoreLogo && (
                          <button
                            type="button"
                            className="reader-photo-zoom-btn"
                            onClick={() => setZoomedReviewPhoto({ src: validStoreLogo, title: `Logo Toko • ${store.storeName}` })}
                          >
                            <i className="fa-solid fa-magnifying-glass-plus"></i>
                            <span>Perbesar Foto</span>
                          </button>
                        )}
                      </div>
                      {validStoreLogo ? (
                        <div
                          className="reader-photo-frame"
                          onClick={() => setZoomedReviewPhoto({ src: validStoreLogo, title: `Logo Toko • ${store.storeName}` })}
                          title="Klik untuk memperbesar logo"
                        >
                          <img src={validStoreLogo} alt={`Logo ${store.storeName}`} referrerPolicy="no-referrer" />
                        </div>
                      ) : (
                        <div className="reader-photo-missing">
                          <i className="fa-solid fa-store" style={{ marginTop: '2px' }}></i>
                          <span>Pendaftar belum mengunggah logo khusus (opsional, pakai inisial toko).</span>
                        </div>
                      )}
                    </div>

                    <div className="reader-photo-box">
                      <div className="reader-photo-box-head">
                        <span>Foto Profil Akun Pendaftar</span>
                        {validAccountPhoto && (
                          <button
                            type="button"
                            className="reader-photo-zoom-btn"
                            onClick={() => setZoomedReviewPhoto({ src: validAccountPhoto, title: `Foto Profil • ${store.fullNameLegal || store.ownerName}` })}
                          >
                            <i className="fa-solid fa-magnifying-glass-plus"></i>
                            <span>Perbesar Foto</span>
                          </button>
                        )}
                      </div>
                      {validAccountPhoto ? (
                        <div
                          className="reader-photo-frame"
                          onClick={() => setZoomedReviewPhoto({ src: validAccountPhoto, title: `Foto Profil • ${store.fullNameLegal || store.ownerName}` })}
                          title="Klik untuk memperbesar foto"
                        >
                          <img
                            src={validAccountPhoto}
                            alt={store.ownerName || store.storeName}
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      ) : (
                        <div className="reader-photo-missing">
                          <i className="fa-solid fa-user-slash" style={{ marginTop: '2px' }}></i>
                          <span>Akun ini belum memiliki foto profil.</span>
                        </div>
                      )}
                    </div>

                    {validIdentityPhoto && (
                      <div className="reader-photo-box">
                        <div className="reader-photo-box-head">
                          <span>Lampiran Verifikasi Lama</span>
                          <button
                            type="button"
                            className="reader-photo-zoom-btn"
                            onClick={() => setZoomedReviewPhoto({ src: validIdentityPhoto, title: `Lampiran • ${store.storeName}` })}
                          >
                            <i className="fa-solid fa-magnifying-glass-plus"></i>
                            <span>Perbesar Foto</span>
                          </button>
                        </div>
                        <div
                          className="reader-photo-frame"
                          onClick={() => setZoomedReviewPhoto({ src: validIdentityPhoto, title: `Lampiran • ${store.storeName}` })}
                          title="Klik untuk memperbesar foto"
                        >
                          <img src={validIdentityPhoto} alt="Lampiran Seller" />
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              <div className="seller-reader-footer">
                {isRejectingMode && (
                  <div className="seller-input-group" style={{ flex: '1 0 100%', width: '100%' }}>
                    <label htmlFor="rejectStoreReasonInput">Alasan Penolakan (dibaca oleh pendaftar):</label>
                    <input
                      id="rejectStoreReasonInput"
                      type="text"
                      autoFocus
                      className="seller-note-input"
                      value={rejectStoreReason}
                      onChange={(e) => setRejectStoreReason(e.target.value)}
                    />
                  </div>
                )}
                {!isRejectingMode ? (
                  <>
                    <button
                      type="button"
                      className="admin-modal-btn btn-reject-seller"
                      onClick={() => setIsRejectingMode(true)}
                      disabled={isWorkingStore}
                    >
                      <i className="fa-solid fa-xmark"></i>
                      <span>Tolak Pengajuan</span>
                    </button>
                    <button
                      type="button"
                      className="admin-modal-btn btn-confirm-salary"
                      disabled={isWorkingStore}
                      onClick={() => handleApproveOrRejectStore(store, 'approve')}
                    >
                      <i className="fa-solid fa-circle-check"></i>
                      <span>{isWorkingStore ? 'Menyimpan...' : 'Setujui & Aktifkan Seller Toko'}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="admin-modal-btn btn-cancel"
                      onClick={() => setIsRejectingMode(false)}
                      disabled={isWorkingStore}
                    >
                      <i className="fa-solid fa-arrow-left"></i>
                      <span>Kembali</span>
                    </button>
                    <button
                      type="button"
                      className="admin-modal-btn btn-danger-solid"
                      disabled={isWorkingStore}
                      onClick={() => handleApproveOrRejectStore(store, 'reject', rejectStoreReason)}
                    >
                      <i className="fa-solid fa-ban"></i>
                      <span>Konfirmasi Tolak</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL 1B: DETAIL AKUN SELLER TERDAFTAR & DAFTAR PRODUK JUALAN (BLOKIR / TINJAU / HAPUS) */}
      {selectedRegisteredStoreId && (() => {
        const liveSeller =
          enrichedStores.find((x) => x.store.id === selectedRegisteredStoreId) || null;
        if (!liveSeller) return null;
        const { store, matchedUser, currentBalance, storeProducts = [] } = liveSeller;
        const validProfilePhoto =
          [matchedUser?.picture, matchedUser?.photoURL, store.avatar].find(isValidPhotoUrl) || null;
        const sellerUsername = matchedUser?.username || store.ownerUsername || '';
        const cleanWaDigits = String(store.phone || '').replace(/\D/g, '');
        const isStoreClosed = store.status !== 'open';
        const isStoreUnderReview = isStoreClosed && /tinjau/i.test(store.rejectionReason || '');
        const reviewProdsList = storeProducts.filter((p) => p && p.status === 'under_review');
        const inspectedProd = inspectedProductDetailId
          ? storeProducts.find((p) => p && p.id === inspectedProductDetailId) || null
          : null;

        const handleStoreToggle = async (action) => {
          if (storeModBusy) return;
          setStoreModBusy(true);
          try {
            let reasonText = '';
            if (action === 'suspend') {
              reasonText = moderationReasonInput.trim() || 'Penjualan toko diblokir sementara oleh Admin.';
            } else if (action === 'review_hold') {
              const typed = moderationReasonInput.trim();
              reasonText = typed
                ? (/tinjau/i.test(typed) ? typed : `Ditinjau Admin: ${typed}`)
                : 'Toko & daftar produk sedang ditinjau sementara oleh Admin.';
            }
            await onReviewStore?.(store.id, action, reasonText);
          } finally {
            setStoreModBusy(false);
          }
        };

        const handleActivateAllReviewProducts = async () => {
          if (storeModBusy || workingProductId || reviewProdsList.length === 0) return;
          setStoreModBusy(true);
          try {
            for (const p of reviewProdsList) {
              await onModerateProduct?.(p.id, 'activate', '');
            }
          } finally {
            setStoreModBusy(false);
          }
        };

        const handleProdAction = async (prod, action) => {
          if (!prod?.id || workingProductId) return;
          if (action === 'delete') {
            if (
              !window.confirm(
                `Hapus permanen produk "${prod.name}" milik toko "${store.storeName}"? Tindakan ini tidak dapat dibatalkan.`
              )
            ) {
              return;
            }
          }
          setWorkingProductId(prod.id);
          try {
            if (action === 'delete') {
              const deletedOk = await onDeleteProduct?.(prod);
              if (deletedOk && inspectedProductDetailId === prod.id) {
                setInspectedProductDetailId(null);
              }
            } else {
              await onModerateProduct?.(prod.id, action, action === 'activate' ? '' : moderationReasonInput.trim());
            }
          } finally {
            setWorkingProductId('');
          }
        };

        return (
          <div
            className="admin-modal-backdrop"
            onClick={() => !workingProductId && !storeModBusy && setSelectedRegisteredStoreId(null)}
          >
            <div
              className="modal-box-credit-deposit seller-review-reader-modal seller-products-inspector-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="admin-modal-header seller-reader-header">
                <div className="modal-title-wrap">
                  <div className="seller-reader-header-icon">
                    <i className="fa-solid fa-store"></i>
                  </div>
                  <div>
                    <h3>{store.storeName} &bull; Kelola Akun &amp; Produk Seller</h3>
                    <span className="seller-reader-subtitle">
                      Lihat semua produk yang dijual seller, blokir sementara penjualan, tandai tinjau, atau hapus produk.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-modal-close"
                  onClick={() => setSelectedRegisteredStoreId(null)}
                  disabled={Boolean(workingProductId) || storeModBusy}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="seller-reader-body">
                {/* Ringkasan Akun & Kontrol Toko */}
                <div className={`seller-reader-summary-bar seller-inspector-top-card ${isStoreUnderReview ? 'is-store-review-yellow' : isStoreClosed ? 'is-store-blocked-red' : ''}`}>
                  <div className="reader-summary-store">
                    <div className="reader-summary-avatar">
                      {validProfilePhoto ? (
                        <img src={validProfilePhoto} alt={store.storeName} referrerPolicy="no-referrer" />
                      ) : (
                        <span>{(store.storeName || 'S').charAt(0).toUpperCase()}</span>
                      )}
                    </div>
                    <div>
                      <div className="reader-summary-title-row">
                        <h4>{store.fullNameLegal || matchedUser?.name || store.ownerName}</h4>
                        <span
                          className={`deposit-badge ${
                            isStoreUnderReview ? 'review-yellow' : isStoreClosed ? 'rejected' : 'approved'
                          }`}
                        >
                          {isStoreUnderReview
                            ? 'Toko Ditinjau Admin'
                            : isStoreClosed
                            ? 'Penjualan Toko Diblokir'
                            : 'Toko Aktif'}
                        </span>
                      </div>
                      <p className="reader-summary-meta">
                        {sellerUsername ? `@${sellerUsername} • ` : ''}
                        {store.ownerEmail || matchedUser?.email || '-'}
                        {cleanWaDigits ? ` • WA ${store.phone}` : ''}
                      </p>
                      <p className="reader-summary-meta" style={{ marginTop: '3px', color: '#38bdf8', fontWeight: 700 }}>
                        Dompet: Rp {currentBalance.toLocaleString('id-ID')} &bull; Total Produk: {storeProducts.length} &bull; {store.salesType || store.categoryLabel || 'Produk Digital'}
                      </p>
                    </div>
                  </div>

                  <div className="seller-inspector-store-actions">
                    {!isStoreUnderReview && (
                      <button
                        type="button"
                        className="btn-admin-mod is-review"
                        disabled={storeModBusy}
                        onClick={() => handleStoreToggle('review_hold')}
                        title="Tandai toko sedang ditinjau Admin (kuning)"
                      >
                        <i className="fa-solid fa-magnifying-glass"></i>
                        <span>Tinjau Toko</span>
                      </button>
                    )}
                    {!isStoreClosed && (
                      <button
                        type="button"
                        className="btn-admin-mod is-block"
                        disabled={storeModBusy}
                        onClick={() => handleStoreToggle('suspend')}
                        title="Blokir sementara penjualan toko ini"
                      >
                        <i className="fa-solid fa-ban"></i>
                        <span>Blokir Sementara</span>
                      </button>
                    )}
                    {isStoreClosed && (
                      <button
                        type="button"
                        className="btn-admin-mod is-activate"
                        disabled={storeModBusy}
                        onClick={() => handleStoreToggle('reopen')}
                      >
                        <i className="fa-solid fa-circle-check"></i>
                        <span>Aktifkan Lagi</span>
                      </button>
                    )}
                  </div>
                </div>

                {store.rejectionReason && isStoreClosed && (
                  <div className={`seller-inspector-alert-bar ${isStoreUnderReview ? 'is-review-yellow' : ''}`}>
                    <i className={`fa-solid ${isStoreUnderReview ? 'fa-magnifying-glass' : 'fa-triangle-exclamation'}`}></i>
                    <span>Status Penjualan Toko: {store.rejectionReason}</span>
                  </div>
                )}

                {/* Catatan / Alasan Moderasi Opsional */}
                <div className="seller-inspector-note-bar">
                  <label htmlFor="adminModReasonInput">
                    <i className="fa-solid fa-pen-clip"></i> Catatan Moderasi untuk Seller (Opsional sebelum klik Blokir / Tinjau):
                  </label>
                  <input
                    id="adminModReasonInput"
                    type="text"
                    className="seller-note-input"
                    placeholder="Contoh: Harga/judul perlu pengecekan, atau penjualan diblokir sementara untuk verifikasi stok..."
                    value={moderationReasonInput}
                    onChange={(e) => setModerationReasonInput(e.target.value)}
                  />
                </div>

                {/* Daftar Produk Jualan Seller */}
                <section className="reader-section-card">
                  <div className="reader-section-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <i className="fa-solid fa-boxes-stacked"></i>
                      <span>Daftar Produk yang Dijual ({storeProducts.length})</span>
                    </div>
                    {reviewProdsList.length > 0 && (
                      <button
                        type="button"
                        className="btn-admin-mod is-activate"
                        disabled={storeModBusy || Boolean(workingProductId)}
                        onClick={handleActivateAllReviewProducts}
                      >
                        <i className="fa-solid fa-check-double"></i>
                        <span>Aktifkan Semua Ditinjau ({reviewProdsList.length})</span>
                      </button>
                    )}
                  </div>

                  {storeProducts.length === 0 ? (
                    <div className="seller-inspector-empty">
                      <i className="fa-solid fa-box-open"></i>
                      <p>Seller ini belum mengunggah produk dagangan apa pun.</p>
                    </div>
                  ) : (
                    <div className="seller-inspector-products-list">
                      {storeProducts.map((prod) => {
                        const isBlocked = prod.status === 'blocked';
                        const isUnderReview = prod.status === 'under_review';
                        const isInactive = prod.status === 'inactive';
                        const isBusy = workingProductId === prod.id;
                        const statusLabel = isBlocked
                          ? 'Diblokir Sementara'
                          : isUnderReview
                          ? 'Sedang Ditinjau Admin'
                          : isInactive
                          ? 'Nonaktif (Seller)'
                          : 'Aktif Dijual';
                        const statusClass = isBlocked
                          ? 'is-blocked'
                          : isUnderReview
                          ? 'is-review'
                          : isInactive
                          ? 'is-inactive'
                          : 'is-active';

                        return (
                          <div key={prod.id} className={`seller-inspector-prod-card ${statusClass}`}>
                            <div
                              className="inspector-prod-thumb is-clickable"
                              onClick={() => setInspectedProductDetailId(prod.id)}
                              title="Klik untuk lihat detail lengkap produk"
                            >
                              <ProductThumbnailImg
                                image={prod.imageUrl}
                                driveFileId={prod.driveFileId}
                                alt={prod.name}
                                className="inspector-prod-img"
                                fallback={
                                  <div className="inspector-prod-fallback">
                                    <i className="fa-solid fa-cube"></i>
                                  </div>
                                }
                              />
                            </div>

                            <div className="inspector-prod-main">
                              <div className="inspector-prod-top">
                                <strong
                                  className="inspector-prod-name-btn"
                                  onClick={() => setInspectedProductDetailId(prod.id)}
                                  title="Klik untuk lihat detail produk"
                                >
                                  {prod.name}
                                </strong>
                                <span className={`inspector-status-pill ${statusClass}`}>{statusLabel}</span>
                              </div>
                              <div className="inspector-prod-meta">
                                <span className="inspector-price">{formatRupiah(prod.price)}</span>
                                <span>&bull; Stok: {Number(prod.stock) || 0}</span>
                                <span>&bull; Terjual: {Number(prod.salesCount) || 0}</span>
                                <span>
                                  &bull; {prod.categoryLabel || 'Produk Digital'} ({prod.deliveryMode === 'instant' ? 'Instant ⚡' : prod.deliveryMode === 'joki_chat' ? 'Joki Chat' : 'Manual'})
                                </span>
                              </div>
                              {prod.description && (
                                <p className="inspector-prod-desc">{prod.description}</p>
                              )}
                              {prod.moderationNote && (isBlocked || isUnderReview) && (
                                <div className={`inspector-prod-mod-note ${isBlocked ? 'is-blocked' : 'is-review'}`}>
                                  <i className={`fa-solid ${isBlocked ? 'fa-ban' : 'fa-magnifying-glass'}`}></i> {prod.moderationNote}
                                </div>
                              )}

                              <div className="inspector-prod-actions">
                                <button
                                  type="button"
                                  className="btn-admin-mod is-view"
                                  onClick={() => setInspectedProductDetailId(prod.id)}
                                  title="Lihat detail lengkap nama produk, deskripsi, stok/akun & ulasan"
                                >
                                  <i className="fa-solid fa-eye"></i>
                                  <span>Lihat Produk</span>
                                </button>
                                {!isUnderReview && (
                                  <button
                                    type="button"
                                    className="btn-admin-mod is-review"
                                    disabled={isBusy}
                                    onClick={() => handleProdAction(prod, 'review')}
                                  >
                                    <i className="fa-solid fa-magnifying-glass"></i>
                                    <span>Tinjau</span>
                                  </button>
                                )}
                                {!isBlocked && (
                                  <button
                                    type="button"
                                    className="btn-admin-mod is-block"
                                    disabled={isBusy}
                                    onClick={() => handleProdAction(prod, 'block')}
                                  >
                                    <i className="fa-solid fa-ban"></i>
                                    <span>Blokir Sementara</span>
                                  </button>
                                )}
                                {(isBlocked || isUnderReview || isInactive) && (
                                  <button
                                    type="button"
                                    className="btn-admin-mod is-activate"
                                    disabled={isBusy}
                                    onClick={() => handleProdAction(prod, 'activate')}
                                  >
                                    <i className="fa-solid fa-check"></i>
                                    <span>Aktifkan Lagi</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn-admin-mod is-delete"
                                  disabled={isBusy}
                                  onClick={() => handleProdAction(prod, 'delete')}
                                >
                                  <i className="fa-solid fa-trash"></i>
                                  <span>{isBusy ? 'Memproses...' : 'Hapus'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>

              <div className="seller-reader-footer">
                <button
                  type="button"
                  className="btn-pay-seller-salary"
                  onClick={() => {
                    setSalaryTarget(liveSeller);
                    setSalaryAmountInput('50.000');
                    setSalaryNoteInput(`Gaji Seller Toko • ${store.storeName}`);
                  }}
                >
                  <i className="fa-solid fa-hand-holding-dollar"></i>
                  <span>Bayar Gaji</span>
                </button>
                <button
                  type="button"
                  className="btn-deduct-seller-wallet"
                  onClick={() => {
                    setDeductTarget(liveSeller);
                    setDeductAmountInput('');
                    setDeductReasonInput(DEDUCT_REASON_PRESETS[0]);
                  }}
                >
                  <i className="fa-solid fa-minus-circle"></i>
                  <span>Kurangi Saldo</span>
                </button>
                <button
                  type="button"
                  className="admin-modal-btn btn-cancel"
                  onClick={() => {
                    setInspectedProductDetailId(null);
                    setSelectedRegisteredStoreId(null);
                  }}
                  disabled={Boolean(workingProductId) || storeModBusy}
                >
                  Tutup
                </button>
              </div>
            </div>

            {/* MODAL 1C: DETAIL LENGKAP PRODUK SELLER (LIHAT NAMA PRODUK, DESKRIPSI, FOTO, STOK & LAINNYA) */}
            {inspectedProd && (() => {
              const pBlocked = inspectedProd.status === 'blocked';
              const pReview = inspectedProd.status === 'under_review';
              const pInactive = inspectedProd.status === 'inactive';
              const pBusy = workingProductId === inspectedProd.id;
              const pStatusLabel = pBlocked
                ? 'Diblokir Sementara'
                : pReview
                ? 'Sedang Ditinjau Admin'
                : pInactive
                ? 'Nonaktif (Seller)'
                : 'Aktif Dijual';
              const pStatusClass = pBlocked
                ? 'is-blocked'
                : pReview
                ? 'is-review'
                : pInactive
                ? 'is-inactive'
                : 'is-active';
              const pRating = getProductRatingSummary(inspectedProd.id, combinedRatings);
              const pPosterSrc = resolveProductImageSrc(inspectedProd.imageUrl, inspectedProd.driveFileId);
              const stockItems = Array.isArray(inspectedProd.stockItems) ? inspectedProd.stockItems : [];
              const creds = inspectedProd.credentials || {};
              const createdDt = formatFullDateTime ? formatFullDateTime(inspectedProd.createdAt) : null;
              const updatedDt = formatFullDateTime ? formatFullDateTime(inspectedProd.updatedAt) : null;

              return (
                <div
                  className="admin-modal-backdrop"
                  style={{ zIndex: 1090 }}
                  onClick={() => !pBusy && setInspectedProductDetailId(null)}
                >
                  <div
                    className={`modal-box-credit-deposit seller-review-reader-modal product-detail-inspector-modal ${pStatusClass}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="admin-modal-header seller-reader-header">
                      <div className="modal-title-wrap">
                        <div className="seller-reader-header-icon">
                          <i className="fa-solid fa-box-open"></i>
                        </div>
                        <div>
                          <h3>Detail Produk Seller &bull; {store.storeName}</h3>
                          <span className="seller-reader-subtitle">
                            ID Produk: {inspectedProd.id}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="admin-modal-close"
                        onClick={() => setInspectedProductDetailId(null)}
                        disabled={pBusy}
                      >
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    </div>

                    <div className="seller-reader-body">
                      {/* Header Poster + Nama Produk + Status */}
                      <div className={`prod-detail-hero-box ${pStatusClass}`}>
                        <div
                          className="prod-detail-poster-wrap"
                          onClick={() =>
                            pPosterSrc &&
                            setZoomedReviewPhoto({
                              src: pPosterSrc,
                              title: `Poster Produk • ${inspectedProd.name}`
                            })
                          }
                          title={pPosterSrc ? 'Klik untuk perbesar foto produk' : 'Belum ada poster'}
                        >
                          <ProductThumbnailImg
                            image={inspectedProd.imageUrl}
                            driveFileId={inspectedProd.driveFileId}
                            alt={inspectedProd.name}
                            className="prod-detail-poster-img"
                            fallback={
                              <div className="prod-detail-poster-fallback">
                                <i className="fa-solid fa-image"></i>
                                <span>Tanpa Poster</span>
                              </div>
                            }
                          />
                          {pPosterSrc && (
                            <span className="prod-detail-zoom-tag">
                              <i className="fa-solid fa-magnifying-glass-plus"></i> Perbesar
                            </span>
                          )}
                        </div>

                        <div className="prod-detail-hero-meta">
                          <div className="prod-detail-title-row">
                            <h4>{inspectedProd.name}</h4>
                            <span className={`inspector-status-pill ${pStatusClass}`}>{pStatusLabel}</span>
                          </div>
                          <div className="prod-detail-price-big">
                            {formatRupiah(inspectedProd.price)}
                          </div>
                          <div className="prod-detail-chips">
                            <span className="prod-detail-chip">
                              <i className="fa-solid fa-tag"></i> {inspectedProd.categoryLabel || 'Produk Digital'}
                            </span>
                            <span className="prod-detail-chip">
                              <i className="fa-solid fa-bolt"></i>{' '}
                              {inspectedProd.deliveryMode === 'instant'
                                ? 'Pengiriman Instant'
                                : inspectedProd.deliveryMode === 'joki_chat'
                                ? 'Layanan Joki (Chat)'
                                : 'Proses Manual'}
                            </span>
                            <span className="prod-detail-chip">
                              <i className="fa-solid fa-cubes"></i> Stok: {Number(inspectedProd.stock) || 0}
                            </span>
                            <span className="prod-detail-chip">
                              <i className="fa-solid fa-bag-shopping"></i> Terjual: {Number(inspectedProd.salesCount) || 0}
                            </span>
                            <span className="prod-detail-chip">
                              <i className="fa-solid fa-star text-warning"></i>{' '}
                              {pRating.totalReviews > 0 ? `${pRating.average.toFixed(1)} (${pRating.totalReviews} ulasan)` : 'Belum ada rating'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {inspectedProd.moderationNote && (pBlocked || pReview) && (
                        <div className={`inspector-prod-mod-note ${pBlocked ? 'is-blocked' : 'is-review'}`}>
                          <i className={`fa-solid ${pBlocked ? 'fa-ban' : 'fa-magnifying-glass'}`}></i>{' '}
                          Catatan Moderasi ({inspectedProd.moderatedBy || 'Admin'}): {inspectedProd.moderationNote}
                        </div>
                      )}

                      {/* Seksi 1: Nama Produk, Deskripsi Lengkap & Meta */}
                      <section className="reader-section-card">
                        <div className="reader-section-title">
                          <i className="fa-solid fa-align-left"></i>
                          <span>Informasi &amp; Deskripsi Produk</span>
                        </div>
                        <div className="seller-reader-grid">
                          <div className="reader-field is-wide">
                            <span className="reader-label">Nama Produk Lengkap</span>
                            <strong className="reader-value">{inspectedProd.name || '-'}</strong>
                          </div>
                          <div className="reader-field is-wide">
                            <span className="reader-label">Deskripsi Produk</span>
                            <div className="prod-detail-full-desc">
                              {inspectedProd.description || 'Penjual tidak menuliskan deskripsi tambahan.'}
                            </div>
                          </div>
                          <div className="reader-field">
                            <span className="reader-label">Garansi / Badge</span>
                            <strong className="reader-value">{inspectedProd.badge || 'Garansi Toko'}</strong>
                          </div>
                          <div className="reader-field">
                            <span className="reader-label">Waktu Dibuat / Diperbarui</span>
                            <strong className="reader-value" style={{ fontSize: '0.82rem' }}>
                              {createdDt ? createdDt.full : inspectedProd.createdAt || '-'}
                              {updatedDt ? ` • Update: ${updatedDt.full}` : ''}
                            </strong>
                          </div>
                          {inspectedProd.jokiNote && (
                            <div className="reader-field is-wide is-highlight-cyan">
                              <span className="reader-label">Catatan Khusus Joki</span>
                              <strong className="reader-value">{inspectedProd.jokiNote}</strong>
                            </div>
                          )}
                        </div>
                      </section>

                      {/* Seksi 2: Rincian Stok / Kredensial / Restock Seller */}
                      <section className="reader-section-card">
                        <div className="reader-section-title">
                          <i className="fa-solid fa-key"></i>
                          <span>Data Stok / Kredensial Restock ({stockItems.length} entri)</span>
                        </div>
                        {stockItems.length === 0 && !creds.accountUser && !creds.accountPass && !creds.accountNote ? (
                          <p style={{ margin: 0, fontSize: '0.84rem', color: '#94a3b8' }}>
                            Belum ada data akun/kode restock yang disimpan (produk manual/joki atau stok kosong).
                          </p>
                        ) : (
                          <div className="prod-detail-stock-list">
                            {(creds.accountUser || creds.accountPass || creds.accountNote) && (
                              <div className="prod-detail-stock-item">
                                <span className="reader-label">Kredensial Default</span>
                                <div className="prod-detail-stock-kv">
                                  {creds.accountUser && <span>Akun/Email: <code>{creds.accountUser}</code></span>}
                                  {creds.accountPass && <span>Pass: <code>{creds.accountPass}</code></span>}
                                  {creds.accountNote && <span>Catatan: {creds.accountNote}</span>}
                                </div>
                              </div>
                            )}
                            {stockItems.map((it, idx) => (
                              <div key={it.id || idx} className="prod-detail-stock-item">
                                <span className="reader-label">Stok #{idx + 1}</span>
                                <div className="prod-detail-stock-kv">
                                  {(it.account || it.email || it.accountUser) && (
                                    <span>Akun/Email: <code>{it.account || it.email || it.accountUser}</code></span>
                                  )}
                                  {it.password && <span>Pass: <code>{it.password}</code></span>}
                                  {it.profile && <span>Profil: <code>{it.profile}</code></span>}
                                  {it.pin && <span>PIN: <code>{it.pin}</code></span>}
                                  {it.redeemCode && <span>Kode Redeem: <code>{it.redeemCode}</code></span>}
                                  {(it.note || it.keterangan) && <span>Ket: {it.note || it.keterangan}</span>}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>

                      {/* Seksi 3: Ulasan Pembeli Produk Ini */}
                      {pRating.reviews?.length > 0 && (
                        <section className="reader-section-card">
                          <div className="reader-section-title">
                            <i className="fa-solid fa-star text-warning"></i>
                            <span>Ulasan &amp; Komentar Pembeli ({pRating.reviews.length})</span>
                          </div>
                          <div className="prod-detail-reviews-list">
                            {pRating.reviews.slice(0, 6).map((rev, rIdx) => (
                              <div key={rev.id || rIdx} className="prod-detail-review-row">
                                <div className="prod-detail-review-head">
                                  <strong>{rev.userName || 'Pembeli'}</strong>
                                  <span style={{ color: '#fbbf24', fontWeight: 700 }}>
                                    {'★'.repeat(rev.stars || 5)} ({rev.stars || 5}/5)
                                  </span>
                                </div>
                                {rev.comment && <p>{rev.comment}</p>}
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                    </div>

                    <div className="seller-reader-footer">
                      {!pReview && (
                        <button
                          type="button"
                          className="btn-admin-mod is-review"
                          disabled={pBusy}
                          onClick={() => handleProdAction(inspectedProd, 'review')}
                        >
                          <i className="fa-solid fa-magnifying-glass"></i>
                          <span>Tinjau (Kuning)</span>
                        </button>
                      )}
                      {!pBlocked && (
                        <button
                          type="button"
                          className="btn-admin-mod is-block"
                          disabled={pBusy}
                          onClick={() => handleProdAction(inspectedProd, 'block')}
                        >
                          <i className="fa-solid fa-ban"></i>
                          <span>Blokir Sementara</span>
                        </button>
                      )}
                      {(pBlocked || pReview || pInactive) && (
                        <button
                          type="button"
                          className="btn-admin-mod is-activate"
                          disabled={pBusy}
                          onClick={() => handleProdAction(inspectedProd, 'activate')}
                        >
                          <i className="fa-solid fa-check"></i>
                          <span>Aktifkan Lagi</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-admin-mod is-delete"
                        disabled={pBusy}
                        onClick={() => handleProdAction(inspectedProd, 'delete')}
                      >
                        <i className="fa-solid fa-trash"></i>
                        <span>Hapus</span>
                      </button>
                      <button
                        type="button"
                        className="admin-modal-btn btn-cancel"
                        onClick={() => setInspectedProductDetailId(null)}
                        disabled={pBusy}
                      >
                        Kembali
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        );
      })()}

      {/* MODAL 2: BAYAR GAJI SELLER */}
      {salaryTarget && (() => {
        const { store, currentBalance } = salaryTarget;
        const inputAmt = parseRupiahDigits(salaryAmountInput);
        return (
          <div className="admin-modal-backdrop" onClick={() => !isPayingSalary && setSalaryTarget(null)}>
            <div className="modal-box-credit-deposit seller-salary-modal" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header" style={{ borderBottomColor: 'rgba(16, 185, 129, 0.3)', paddingBottom: '12px' }}>
                <div className="modal-title-wrap">
                  <i className="fa-solid fa-hand-holding-dollar" style={{ color: '#34d399', fontSize: '1.35rem' }}></i>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Bayar Gaji Seller Toko</h3>
                    <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                      {store.storeName} &bull; Masuk langsung ke Dompet Seller
                    </span>
                  </div>
                </div>
                <button type="button" className="admin-modal-close" onClick={() => setSalaryTarget(null)}>
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <form onSubmit={handleSubmitSalary}>
                <div className="seller-salary-modal-body">
                  <div className="seller-balance-preview-grid">
                    <div>
                      <span>Saldo Saat Ini</span>
                      <strong>Rp {currentBalance.toLocaleString('id-ID')}</strong>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span>Estimasi Saldo Baru</span>
                      <strong className="text-success">Rp {(currentBalance + inputAmt).toLocaleString('id-ID')}</strong>
                    </div>
                  </div>

                  <div className="seller-preset-grid">
                    {SALARY_PRESETS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`seller-preset-chip ${parseRupiahDigits(salaryAmountInput) === p ? 'active' : ''}`}
                        onClick={() => setSalaryAmountInput(formatRupiahInput(p))}
                      >
                        Rp {p.toLocaleString('id-ID')}
                      </button>
                    ))}
                  </div>

                  <div className="seller-input-group">
                    <label>Nominal Gaji (Rp)</label>
                    <div className="seller-rp-input-wrap">
                      <span>Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={salaryAmountInput}
                        onChange={(e) => setSalaryAmountInput(formatRupiahInput(e.target.value))}
                        placeholder="3.000"
                      />
                    </div>
                  </div>

                  <div className="seller-input-group">
                    <label>Keterangan Gaji</label>
                    <input
                      type="text"
                      className="seller-note-input"
                      value={salaryNoteInput}
                      onChange={(e) => setSalaryNoteInput(e.target.value)}
                    />
                  </div>

                  <div className="seller-salary-modal-actions">
                    <button type="button" className="admin-modal-btn btn-cancel" onClick={() => setSalaryTarget(null)}>Batal</button>
                    <button type="submit" className="admin-modal-btn btn-confirm-salary" disabled={isPayingSalary || inputAmt < 1}>
                      {isPayingSalary ? 'Mengirim...' : `Bayar Gaji Rp ${inputAmt.toLocaleString('id-ID')}`}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL 3: KURANGI SALDO DOMPET SELLER */}
      {deductTarget && (() => {
        const { store, currentBalance } = deductTarget;
        const inputAmt = parseRupiahDigits(deductAmountInput);
        const nextBal = Math.max(0, currentBalance - inputAmt);
        return (
          <div className="admin-modal-backdrop" onClick={() => !isDeducting && setDeductTarget(null)}>
            <div className="modal-box-credit-deposit seller-salary-modal" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header" style={{ borderBottomColor: 'rgba(239, 68, 68, 0.3)', paddingBottom: '12px' }}>
                <div className="modal-title-wrap">
                  <i className="fa-solid fa-minus-circle" style={{ color: '#f87171', fontSize: '1.35rem' }}></i>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Kurangi Saldo Dompet Seller</h3>
                    <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                      {store.storeName} ({store.ownerEmail})
                    </span>
                  </div>
                </div>
                <button type="button" className="admin-modal-close" onClick={() => setDeductTarget(null)}>
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <form onSubmit={handleSubmitDeduct}>
                <div className="seller-salary-modal-body">
                  <div className="seller-balance-preview-grid">
                    <div>
                      <span>Saldo Dompet Saat Ini</span>
                      <strong>Rp {currentBalance.toLocaleString('id-ID')}</strong>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span>Saldo Setelah Dikurangi</span>
                      <strong className="text-danger">Rp {nextBal.toLocaleString('id-ID')}</strong>
                    </div>
                  </div>

                  <div className="seller-input-group">
                    <label>Nominal Pengurangan Saldo (Maks. Rp {currentBalance.toLocaleString('id-ID')})</label>
                    <div className="seller-rp-input-wrap">
                      <span style={{ color: '#f87171' }}>Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={deductAmountInput}
                        onChange={(e) => setDeductAmountInput(formatRupiahInput(e.target.value))}
                        placeholder="Contoh: 3.000"
                      />
                    </div>
                  </div>

                  <div className="seller-preset-grid">
                    {DEDUCT_REASON_PRESETS.map((rsn) => (
                      <button
                        key={rsn}
                        type="button"
                        className={`seller-preset-chip ${deductReasonInput === rsn ? 'active' : ''}`}
                        onClick={() => setDeductReasonInput(rsn)}
                      >
                        {rsn}
                      </button>
                    ))}
                  </div>

                  <div className="seller-input-group">
                    <label>Alasan Pengurangan Saldo *</label>
                    <input
                      type="text"
                      required
                      className="seller-note-input"
                      value={deductReasonInput}
                      onChange={(e) => setDeductReasonInput(e.target.value)}
                    />
                  </div>

                  <div className="seller-salary-modal-actions">
                    <button type="button" className="admin-modal-btn btn-cancel" onClick={() => setDeductTarget(null)}>Batal</button>
                    <button
                      type="submit"
                      className="admin-modal-btn"
                      style={{ background: 'linear-gradient(135deg, #ef4444, #dc2626)', color: '#fff', border: 'none' }}
                      disabled={isDeducting || inputAmt < 1 || inputAmt > currentBalance}
                    >
                      {isDeducting ? 'Memproses...' : `Kurangi Rp ${inputAmt.toLocaleString('id-ID')}`}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL 4: AJUKAN PENCAIRAN UANG SELLER (SESUAI METHOD WEBSITE) */}
      {isCreateWdOpen && (
        <div className="admin-modal-backdrop" onClick={() => !isSubmittingWd && setIsCreateWdOpen(false)}>
          <div className="modal-box-credit-deposit seller-salary-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header" style={{ borderBottomColor: 'rgba(6, 182, 212, 0.3)', paddingBottom: '12px' }}>
              <div className="modal-title-wrap">
                <i className="fa-solid fa-money-bill-transfer" style={{ color: '#22d3ee', fontSize: '1.35rem' }}></i>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Ajukan Pencairan Uang Seller</h3>
                  <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                    Pilih method pencairan sesuai yang tersedia di web ChaizStore
                  </span>
                </div>
              </div>
              <button type="button" className="admin-modal-close" onClick={() => setIsCreateWdOpen(false)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={handleSubmitNewWithdrawal}>
              <div className="seller-salary-modal-body">
                <div className="seller-input-group">
                  <label>Pilih Toko Seller Terdaftar *</label>
                  <select
                    className="seller-note-input"
                    value={wdStoreId}
                    onChange={(e) => handleSelectWithdrawalStoreChange(e.target.value)}
                  >
                    {categorized.registered.map((x) => (
                      <option key={x.store.id} value={x.store.id}>
                        {x.store.storeName} (Tersedia: Rp {x.availableWithdraw.toLocaleString('id-ID')})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedCreateWdSeller && (
                  <div className="seller-balance-preview-grid">
                    <div>
                      <span>Saldo Dompet</span>
                      <strong>Rp {selectedCreateWdSeller.currentBalance.toLocaleString('id-ID')}</strong>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span>Bisa Dicairkan</span>
                      <strong className="text-success">Rp {selectedCreateWdSeller.availableWithdraw.toLocaleString('id-ID')}</strong>
                    </div>
                  </div>
                )}

                <div className="seller-input-group">
                  <label>Method Pencairan Uang (Sesuai Method Web) *</label>
                  <select
                    className="seller-note-input"
                    value={wdMethodId}
                    onChange={(e) => setWdMethodId(e.target.value)}
                  >
                    {WITHDRAWAL_METHODS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="seller-input-group">
                  <label>Nomor Rekening / E-Wallet Tujuan *</label>
                  <input
                    type="text"
                    required
                    className="seller-note-input"
                    value={wdDestNumber}
                    onChange={(e) => setWdDestNumber(e.target.value)}
                    placeholder={getWithdrawalMethodInfo(wdMethodId).placeholder}
                  />
                </div>

                <div className="seller-input-group">
                  <label>Nama Pemilik Rekening / Akun *</label>
                  <input
                    type="text"
                    required
                    className="seller-note-input"
                    value={wdDestName}
                    onChange={(e) => setWdDestName(e.target.value)}
                  />
                </div>

                <div className="seller-input-group">
                  <label>Nominal Pencairan (Min. Rp 1.000) *</label>
                  <div className="seller-preset-grid" style={{ marginBottom: '6px' }}>
                    {[3000, 10000, 50000, 100000].map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`seller-preset-chip ${parseRupiahDigits(wdAmountInput) === p ? 'active' : ''}`}
                        onClick={() => setWdAmountInput(formatRupiahInput(p))}
                      >
                        {formatRupiah(p)}
                      </button>
                    ))}
                  </div>
                  <div className="seller-rp-input-wrap">
                    <span>Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={wdAmountInput}
                      onChange={(e) => setWdAmountInput(formatRupiahInput(e.target.value))}
                      placeholder="Contoh: 3.000"
                    />
                  </div>
                  <small style={{ color: '#94a3b8', fontSize: '0.74rem', marginTop: '4px', display: 'block' }}>
                    Nominal cair: <strong>{formatRupiah(parseRupiahDigits(wdAmountInput))}</strong>
                  </small>
                </div>

                <div className="seller-input-group">
                  <label>Catatan Pencairan (Opsional)</label>
                  <input
                    type="text"
                    className="seller-note-input"
                    value={wdNoteInput}
                    onChange={(e) => setWdNoteInput(e.target.value)}
                    placeholder="Contoh: Pencairan gaji seller via DANA"
                  />
                </div>

                <div className="seller-salary-modal-actions">
                  <button type="button" className="admin-modal-btn btn-cancel" onClick={() => setIsCreateWdOpen(false)}>Batal</button>
                  <button
                    type="submit"
                    className="admin-modal-btn btn-confirm-salary"
                    disabled={isSubmittingWd || (selectedCreateWdSeller?.availableWithdraw || 0) < 1000}
                  >
                    {isSubmittingWd ? 'Mengajukan...' : 'Simpan Ajuan Pencairan'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: TOLAK PENCAIRAN */}
      {wdToReject && (
        <div className="admin-modal-backdrop" onClick={() => setWdToReject(null)}>
          <div className="modal-box-credit-deposit seller-salary-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header" style={{ paddingBottom: '12px' }}>
              <div className="modal-title-wrap">
                <i className="fa-solid fa-circle-xmark text-danger" style={{ fontSize: '1.35rem' }}></i>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Tolak Pengajuan Pencairan</h3>
                  <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                    {wdToReject.sellerStoreName} &bull; Rp {Number(wdToReject.amount || 0).toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            </div>
            <div className="seller-salary-modal-body">
              <div className="seller-input-group">
                <label>Alasan Penolakan</label>
                <input
                  type="text"
                  className="seller-note-input"
                  value={wdRejectReason}
                  onChange={(e) => setWdRejectReason(e.target.value)}
                />
              </div>
              <div className="seller-salary-modal-actions">
                <button type="button" className="admin-modal-btn btn-cancel" onClick={() => setWdToReject(null)}>Batal</button>
                <button
                  type="button"
                  className="admin-modal-btn"
                  style={{ background: '#ef4444', color: '#fff', border: 'none' }}
                  onClick={() => handleWithdrawalDecision(wdToReject.id, 'reject', wdRejectReason)}
                >
                  Konfirmasi Tolak
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL LIGHTBOX PERBESAR FOTO SELLER */}
      {zoomedReviewPhoto && (
        <div
          className="admin-modal-backdrop"
          style={{ zIndex: 1200 }}
          onClick={() => setZoomedReviewPhoto(null)}
        >
          <div
            className="modal-box-proof-view"
            style={{ maxWidth: '760px', width: '94vw', maxHeight: '92dvh', margin: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header" style={{ padding: '0 0 10px' }}>
              <div className="modal-title-wrap">
                <i className="fa-solid fa-image" style={{ color: '#38bdf8' }}></i>
                <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{zoomedReviewPhoto.title}</h3>
              </div>
              <button type="button" className="admin-modal-close" onClick={() => setZoomedReviewPhoto(null)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <div style={{ overflow: 'auto', textAlign: 'center', maxHeight: '75dvh' }}>
              <img
                src={zoomedReviewPhoto.src}
                alt={zoomedReviewPhoto.title}
                style={{ maxWidth: '100%', maxHeight: '72dvh', borderRadius: '10px', objectFit: 'contain' }}
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL PENGATURAN KONEKSI GOOGLE DRIVE 5TB (APPS SCRIPT BRIDGE) */}
      {isGdriveModalOpen && (
        <div className="admin-modal-backdrop" onClick={() => !isTestingGdrive && setIsGdriveModalOpen(false)}>
          <div
            className="modal-box-credit-deposit seller-review-reader-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-header">
              <div className="modal-title-wrap">
                <i className="fa-brands fa-google-drive" style={{ fontSize: '1.5rem', color: '#38bdf8' }}></i>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.12rem' }}>Koneksi Google Drive 5TB (Foto Produk)</h3>
                  <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                    Foto dagangan seller langsung tersimpan ke Google Drive Anda (0 KB di perangkat/laptop)
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => !isTestingGdrive && setIsGdriveModalOpen(false)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="seller-reader-body">
              <div className={`gdrive-status-banner ${gdriveMeta.lastStatus === 'connected' ? 'is-connected' : 'is-pending'}`}>
                <i className={`fa-solid ${gdriveMeta.lastStatus === 'connected' ? 'fa-circle-check' : 'fa-cloud-arrow-up'}`}></i>
                <div>
                  <strong>
                    {gdriveMeta.lastStatus === 'connected'
                      ? `Terhubung ke Folder "${gdriveMeta.lastFolderName || 'ChaizStore_Produk'}"`
                      : gdriveMeta.configured
                      ? 'URL Tersimpan (Klik "Tes & Simpan" untuk memverifikasi)'
                      : 'Belum Dihubungkan ke Google Drive'}
                  </strong>
                  <small>
                    {gdriveMeta.lastOwnerEmail
                      ? `Akun Drive aktif: ${gdriveMeta.lastOwnerEmail}`
                      : `Target terkunci ke akun: ${gdriveTargetEmail} (otomatis menolak akun lain jika salah deploy).`}
                  </small>
                </div>
              </div>

              <div className="gdrive-steps-box">
                <div className="gdrive-steps-head">
                  <strong>Langkah Cepat Deploy di script.google.com ({gdriveTargetEmail})</strong>
                  <button
                    type="button"
                    className="btn-copy-gs-code"
                    onClick={handleCopyBridgeScript}
                  >
                    <i className={`fa-solid ${copiedScriptFlag ? 'fa-check' : 'fa-copy'}`}></i>
                    <span>{copiedScriptFlag ? 'Kode Tersalin!' : 'Salin Kode Apps Script'}</span>
                  </button>
                </div>
                <ol className="gdrive-steps-list">
                  <li>
                    Pastikan foto profil pojok kanan atas adalah <strong>{gdriveTargetEmail}</strong>, lalu buka <code>https://script.google.com</code> &rarr; klik <strong>Project baru</strong> (<em>New project</em>).
                  </li>
                  <li>
                    Hapus kode bawaan, tempel semua kode di bawah, lalu tekan ikon <strong>Simpan project</strong> (atau <code>Ctrl + S</code>).
                  </li>
                  <li>
                    Klik tombol biru <strong>Terapkan</strong> (<em>Deploy</em>) &rarr; <strong>Deployment baru</strong> (<em>New deployment</em>) &rarr; klik ikon roda gigi &rarr; pilih <strong>Aplikasi web</strong> (<em>Web app</em>).
                  </li>
                  <li>
                    Isi <strong>Jalankan sebagai: Saya</strong> (<code>{gdriveTargetEmail}</code>) dan <strong>Yang memiliki akses: Siapa saja</strong> &rarr; klik <strong>Terapkan</strong>. Jika muncul <em>Google belum memverifikasi</em>, klik <strong>Beri akses</strong> &rarr; pilih <code>{gdriveTargetEmail}</code> &rarr; <strong>Lanjutan</strong> &rarr; <strong>Buka ... (tidak aman)</strong> &rarr; <strong>Izinkan</strong>.
                  </li>
                  <li>
                    Salin <strong>URL aplikasi web</strong> (akhiran <code>/exec</code>) ke kolom di bawah lalu klik <strong>Tes &amp; Simpan Koneksi Drive</strong>.
                  </li>
                </ol>
                <pre className="gdrive-code-preview">{buildAppsScriptBridgeCode(gdriveSecret || DEFAULT_GDRIVE_BRIDGE_SECRET, gdriveTargetEmail || DEFAULT_GDRIVE_TARGET_EMAIL)}</pre>
              </div>

              <div className="seller-input-group">
                <label>Akun Gmail Target Google Drive 5TB (Pengaman Anti-Salah Akun)</label>
                <input
                  type="email"
                  className="seller-note-input"
                  value={gdriveTargetEmail}
                  onChange={(e) => setGdriveTargetEmail(e.target.value)}
                  placeholder="chaizstore51@gmail.com"
                  disabled={isLoadingGdrive || isTestingGdrive}
                />
              </div>

              <div className="seller-input-group">
                <label>Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec)</label>
                <input
                  type="url"
                  className="seller-note-input"
                  value={gdriveWebAppUrl}
                  onChange={(e) => setGdriveWebAppUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  disabled={isLoadingGdrive || isTestingGdrive}
                />
              </div>

              <div className="seller-input-group">
                <label>Secret Token Pengaman (Harus Sama dengan SECRET_TOKEN di Script)</label>
                <input
                  type="text"
                  className="seller-note-input"
                  value={gdriveSecret}
                  onChange={(e) => setGdriveSecret(e.target.value)}
                  disabled={isLoadingGdrive || isTestingGdrive}
                />
              </div>

              {gdriveFeedback && (
                <div className={`gdrive-feedback-box ${gdriveFeedback.type === 'success' ? 'is-success' : 'is-error'}`}>
                  <i className={`fa-solid ${gdriveFeedback.type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation'}`}></i>
                  <span>{gdriveFeedback.text}</span>
                </div>
              )}
            </div>

            <div className="seller-reader-footer">
              <button
                type="button"
                className="admin-modal-btn btn-cancel"
                onClick={() => setIsGdriveModalOpen(false)}
                disabled={isTestingGdrive}
              >
                Tutup
              </button>
              <button
                type="button"
                className="admin-modal-btn"
                style={{ background: '#334155', color: '#f8fafc', border: '1px solid rgba(148,163,184,0.35)' }}
                onClick={() => handleSaveAndTestGdrive(false)}
                disabled={isTestingGdrive || isLoadingGdrive}
              >
                Simpan Saja
              </button>
              <button
                type="button"
                className="admin-modal-btn btn-confirm-salary"
                onClick={() => handleSaveAndTestGdrive(true)}
                disabled={isTestingGdrive || isLoadingGdrive || !gdriveWebAppUrl.trim()}
              >
                <i className={`fa-solid ${isTestingGdrive ? 'fa-spinner fa-spin' : 'fa-plug-circle-check'}`}></i>
                <span>{isTestingGdrive ? 'Menguji Drive...' : 'Tes & Simpan Koneksi Drive'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
