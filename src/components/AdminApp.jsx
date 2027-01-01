import React, { useState, useEffect, useMemo } from 'react';
import { listenToFirebase } from '../utils/firebase';
import {
  getRegisteredUsers,
  saveRegisteredUsers,
  syncRegisteredUsersFromCloud,
  listenToRegisteredUsers,
  getActivityLogs,
  saveActivityLogs,
  syncActivityLogsFromCloud,
  listenToActivityLogs,
  getUserLogs,
  isUserOnline,
  getPermanentVisits,
  syncPermanentVisitsFromCloud,
  listenToPermanentVisits,
  isVisitOnline,
  deleteUserFromDirectory,
  clearAllUsersDirectory,
  deleteActivityLog,
  clearAllActivityLogs,
  banUser,
  unbanUser,
  setUserOfficialVerified,
  isUserBanned,
  sendNoticeToUser,
  respondToUserNotice,
  getAdminSession,
  saveAdminSession,
  clearAdminSession,
  seedDemoUsersAndActivities,
  recordUserLogin,
  recordUserActivity
} from '../utils/userTracker';
import {
  getDatabaseProducts,
  getDatabaseProductById,
  addAccountToProduct,
  updateAccountInProduct,
  deleteAccountFromProduct,
  updateStockManuality,
  updateProductDeliveryMode,
  deleteCustomProductFromDatabase,
  deductProductStock,
  parseDurationSpec,
  subscribeToProductChanges,
  syncProductsFromCloud,
  getPendingProductSyncCount
} from '../utils/productDatabase';
import {
  formatBadgeCount,
  requestAppNotificationPermission,
  syncAppIconBadge,
  sendDeviceNotification
} from '../utils/mobileBadge';
import {
  getTransactions,
  fulfillTransaction,
  rejectTransaction,
  refundOrderTransaction,
  deleteTransactionProof,
  getProofTimeRemaining,
  clearAllTransactions,
  clearAdminOnlyTransactions,
  syncTransactionsFromCloud,
  checkOrdersPulseAndSync,
  listenToAllTransactions,
  isSellerOrder
} from '../utils/transactions';
import {
  getDeposits,
  saveDeposits,
  approveDeposit,
  rejectDeposit,
  paySellerSalary,
  syncDepositsFromCloud,
  listenToDeposits
} from '../utils/deposits';
import {
  getAllRegisteredStoresList,
  getAllStoresForAdminList,
  getAllSellerProductsLocal,
  syncSellerStoresFromCloud,
  upsertStoreLocal,
  listenToSellerUpdates,
  reviewUserStore,
  adminModerateSellerProduct,
  adminDeleteSellerProduct,
  deductSellerWallet,
  getSellerWithdrawalsLocal,
  syncSellerWithdrawalsFromCloud,
  listenToSellerWithdrawals,
  submitSellerWithdrawal,
  processSellerWithdrawal
} from '../utils/sellerStores';
import {
  getLocalPasswordResetRequests,
  syncPasswordResetRequestsFromCloud,
  executeAdminPasswordReset,
  rejectAdminPasswordReset,
  listenToPasswordResetUpdates
} from '../utils/passwordReset';
import { compressImageFile, formatRupiah, resolveProductImageSrc, formatWhatsAppFulfillMessage, formatWhatsAppWebNotaCaption, formatWhatsAppAccountOnlyMessage, normalizeIndonesianWaPhone } from '../utils/format';
import { buildInvoiceReceiptMeta, buildInvoiceReceiptSvgDataUrl } from '../utils/invoiceReceipt';
import { playAdminOrderSound, playUserSuccessSound, isSoundEnabled, setSoundEnabled, unlockAudio, isAudioContextUnlocked } from '../utils/audioNotification';
import { subscribeAdminSocket, isSocketConnected } from '../utils/socketClient';
import {
  checkSqlBackendHealth,
  adminLoginViaSql,
  verifyAdminPinViaSql,
  verifyAdminSessionViaSql,
  changeAdminPasswordViaSql,
  changeAdminPinViaSql,
  adminLogoutViaSql,
  fetchAdminChatThreads,
  fetchWaBotStatusViaSql,
  activateWaBotViaSql,
  disconnectWaBotViaSql,
  sendWaBotReceiptViaSql,
  saveWaBotPaymentConfigViaSql,
  sendWaBotPaymentTestViaSql,
  testWaBotAiReplyViaSql,
  fetchGatewayConfigViaSql,
  saveGatewayConfigViaSql,
  fetchGatewaySessionsViaSql,
  confirmGatewaySessionViaSql,
  testGatewayWebhookViaSql
} from '../utils/sqlApi';
import { DEFAULT_SELF_GATEWAY_CONFIG } from '../utils/selfGatewayCore';
import { DEFAULT_PAYMENT_CONFIG } from '../utils/waPaymentConfig';
import { DEFAULT_WA_AI_CONFIG } from '../utils/waAiConfig';
import {
  getStoredVouchers,
  saveStoredVouchers,
  addStoredVoucher,
  markVoucherAsUsed,
  deleteStoredVoucher,
  toggleStoredVoucherActive,
  clearUsedVouchers,
  syncVouchersFromCloud,
  listenToVouchers
} from '../data/vouchers';
import {
  getLocalBackups,
  createAndSaveBackupSnapshot,
  syncBackupsFromCloud,
  resolveFullBackupSnapshot,
  restoreFromBackupPayload,
  deleteBackupSnapshot,
  downloadBackupJson,
  downloadBackupExcelCsv,
  downloadBackupSql,
  openPrintablePdfReport,
  parseUploadedBackupJson
} from '../utils/backupManager';
import AdminAnalyticsTab from './AdminAnalyticsTab';
import AdminBackupTab from './AdminBackupTab';
import AdminChatTab from './AdminChatTab';
import AdminDepositSellerPanel from './AdminDepositSellerPanel';
import AdminSellerTokoTab from './AdminSellerTokoTab';
import InstallAdminAppModal from './InstallAdminAppModal';
import AdminProductFormModal from './AdminProductFormModal';
import AdminWhatsAppBotTab from './AdminWhatsAppBotTab';
import AdminGatewayTab from './AdminGatewayTab';
import { getAccountVerificationBadgeInfo } from '../utils/userAuth';

// Helper: Bersihkan nomor HP untuk format WhatsApp internasional (62xxxx)
const cleanPhoneNumber = (phone) => {
  if (!phone) return '';
  let cleaned = String(phone).replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1);
  } else if (cleaned.startsWith('8')) {
    cleaned = '62' + cleaned;
  }
  return cleaned;
};

// Safe String Trim Helper: Mencegah TypeError jika data bertipe number/null/undefined
const sTrim = (val) => {
  if (val === null || val === undefined) return '';
  return String(val).trim();
};

/** Render preview teks WhatsApp agar *bold* & garis pemisah tampil rapi tanpa bintang mentah */
const renderFormattedWaPreview = (rawText) => {
  if (!rawText) return null;
  const renderBoldSegments = (str) =>
    str.split(/(\*[^*\n]+\*)/g).map((seg, i) => {
      if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
        return <strong key={i} className="wa-preview-bold">{seg.slice(1, -1)}</strong>;
      }
      return <React.Fragment key={i}>{seg}</React.Fragment>;
    });

  return String(rawText)
    .split('\n')
    .map((line, idx) => {
      const trimmed = line.trim();
      if (/^━+$/.test(trimmed)) {
        return <hr key={idx} className="wa-preview-divider" />;
      }
      if (!trimmed) {
        return <div key={idx} className="wa-preview-spacer" />;
      }
      const isBullet = trimmed.startsWith('• ');
      return (
        <div key={idx} className={`wa-preview-line ${isBullet ? 'is-bullet' : ''}`}>
          {renderBoldSegments(line)}
        </div>
      );
    });
};

const ADMIN_VALID_TABS = new Set([
  'dashboard',
  'users',
  'activity',
  'gudang',
  'orders',
  'chat',
  'deposits',
  'sellers',
  'vouchers',
  'wa_bot',
  'analytics',
  'backup'
]);
const ADMIN_INSTALL_BANNER_DISMISS_KEY = 'chaiz_admin_install_dismissed_until';

const resolveInitialAdminTab = () => {
  try {
    if (typeof window === 'undefined') return 'dashboard';
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    const normalized = String(tabParam || '').trim().toLowerCase();
    return ADMIN_VALID_TABS.has(normalized) ? normalized : 'dashboard';
  } catch {
    return 'dashboard';
  }
};

const sendAdminDeviceNotification = async (title, body, targetTab = 'orders') => {
  try {
    const liveBadge =
      typeof window !== 'undefined' && typeof window.__chaizAdminBadgeCount === 'number'
        ? Math.max(1, window.__chaizAdminBadgeCount)
        : 1;
    await sendDeviceNotification({
      title,
      body,
      icon: '/admin-icon-192.png',
      badge: '/admin-icon-192.png',
      tag: `chaizadmin-${targetTab}`,
      url: `/admin?tab=${encodeURIComponent(targetTab)}`,
      swScope: '/admin',
      badgeCount: liveBadge,
      nativeTarget: targetTab
    });
  } catch {}
};

export default function AdminApp() {
  // Admin Auth State
  const [adminSession, setAdminSession] = useState(() => getAdminSession());
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [pinChallenge, setPinChallenge] = useState(null); // { challengeToken, username, adminName }
  const [loginPin, setLoginPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Active Main Admin Tab: 'dashboard' | 'users' | 'activity' | 'gudang' | 'orders' | 'chat' | 'deposits' | 'sellers' | 'vouchers' | 'analytics' | 'backup'
  const [activeAdminTab, setActiveAdminTab] = useState(() => resolveInitialAdminTab());
  const [hoveredDashDay, setHoveredDashDay] = useState(null);
  const [adminTheme, setAdminTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('chaiz_admin_theme');
      return saved === 'daylight' ? 'daylight' : 'obsidian';
    } catch {
      return 'obsidian';
    }
  });
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isAdminInstallModalOpen, setIsAdminInstallModalOpen] = useState(false);
  const [adminDeferredPrompt, setAdminDeferredPrompt] = useState(() =>
    typeof window !== 'undefined' ? window.deferredAdminPwaPrompt || null : null
  );
  const [isAdminApkReady, setIsAdminApkReady] = useState(false);
  const [isAdminPwaInstalled, setIsAdminPwaInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  });
  const [isAdminInstallBannerDismissed, setIsAdminInstallBannerDismissed] = useState(() => {
    try {
      const until = Number(localStorage.getItem(ADMIN_INSTALL_BANNER_DISMISS_KEY) || 0);
      return until > Date.now();
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    fetch('/ChaizAdmin.apk', { method: 'HEAD', cache: 'no-store' })
      .then((res) => {
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && !ct.includes('text/html')) {
          setIsAdminApkReady(true);
        }
      })
      .catch(() => {});
    const onBeforeInstall = (e) => {
      e.preventDefault();
      window.deferredAdminPwaPrompt = e;
      setAdminDeferredPrompt(e);
    };
    const onAppInstalled = () => {
      window.deferredAdminPwaPrompt = null;
      setAdminDeferredPrompt(null);
      setIsAdminPwaInstalled(true);
      showToast('Aplikasi ChaizAdmin berhasil dipasang di perangkat Anda!', 'fa-circle-check', 'success');
    };
    const syncCustomPrompt = (ev) => {
      const candidate = ev?.detail || window.deferredAdminPwaPrompt || null;
      if (candidate) setAdminDeferredPrompt(candidate);
    };
    const handleCustomInstalled = () => {
      window.deferredAdminPwaPrompt = null;
      setAdminDeferredPrompt(null);
      setIsAdminPwaInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('chaiz-admin-bip', syncCustomPrompt);
    window.addEventListener('chaiz-admin-installed', handleCustomInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('chaiz-admin-bip', syncCustomPrompt);
      window.removeEventListener('chaiz-admin-installed', handleCustomInstalled);
    };
  }, []);

  const handleBannerOrNavInstallClick = async () => {
    const readyPrompt = adminDeferredPrompt || (typeof window !== 'undefined' ? window.deferredAdminPwaPrompt : null);
    if (readyPrompt) {
      try {
        await readyPrompt.prompt();
        const choice = await readyPrompt.userChoice;
        window.deferredAdminPwaPrompt = null;
        setAdminDeferredPrompt(null);
        if (choice?.outcome === 'accepted') {
          showToast('Mengunduh & memasang aplikasi ChaizAdmin ke HP...', 'fa-arrow-down', 'success');
          return;
        }
      } catch {}
    }
    setIsAdminInstallModalOpen(true);
  };

  const handleDismissAdminInstallBanner = () => {
    setIsAdminInstallBannerDismissed(true);
    try {
      localStorage.setItem(
        ADMIN_INSTALL_BANNER_DISMISS_KEY,
        String(Date.now() + 7 * 24 * 60 * 60 * 1000)
      );
    } catch {}
  };

  useEffect(() => {
    try {
      localStorage.setItem('chaiz_admin_theme', adminTheme);
    } catch {}
    if (typeof document !== 'undefined') {
      document.body.setAttribute('data-admin-theme', adminTheme);
    }
  }, [adminTheme]);

  const toggleAdminTheme = () => {
    setAdminTheme((prev) => (prev === 'obsidian' ? 'daylight' : 'obsidian'));
  };

  // Dashboard Data State
  const [registeredUsers, setRegisteredUsers] = useState(() => getRegisteredUsers());
  const [activityLogs, setActivityLogs] = useState(() => getActivityLogs());

  // Gudang & Database Restock State
  const [productsList, setProductsList] = useState(() => getDatabaseProducts());
  const [gudangSearch, setGudangSearch] = useState('');
  const [gudangCategory, setGudangCategory] = useState('all');
  const [selectedProductForRestock, setSelectedProductForRestock] = useState(null);
  const [selectedProductForViewRestock, setSelectedProductForViewRestock] = useState(null);
  const [productFormModalState, setProductFormModalState] = useState({ isOpen: false, product: null });
  const [openCardMenuProductId, setOpenCardMenuProductId] = useState(null);
  const [openVaultRowMenuId, setOpenVaultRowMenuId] = useState(null);
  const [viewRestockDurationFilter, setViewRestockDurationFilter] = useState('all');
  const [editingVaultAccount, setEditingVaultAccount] = useState(null);
  const [showEditAccPassword, setShowEditAccPassword] = useState(false);
  const [restockMode, setRestockMode] = useState('account'); // 'account' | 'manuality'
  const [newAccEmail, setNewAccEmail] = useState('');
  const [newAccPassword, setNewAccPassword] = useState('');
  const [newAccUsername, setNewAccUsername] = useState('');
  const [newAccPin, setNewAccPin] = useState('');
  const [newAccNote, setNewAccNote] = useState('');
  const [newAccDurationVal, setNewAccDurationVal] = useState('1');
  const [newAccDurationUnit, setNewAccDurationUnit] = useState('bulan');
  const [showNewAccPassword, setShowNewAccPassword] = useState(false);
  const [manualStockInput, setManualStockInput] = useState('10');
  const [visibleVaultPasswords, setVisibleVaultPasswords] = useState({});
  const [copiedAccId, setCopiedAccId] = useState(null);
 
  // Orders / Transaksi Masuk State (Menu 4)
  const [ordersList, setOrdersList] = useState(() => getTransactions());
  // Pesanan khusus halaman Admin (eksklusif non-seller; pesanan Seller hanya masuk ke halaman Seller)
  const adminOrdersList = useMemo(
    () => (Array.isArray(ordersList) ? ordersList.filter((o) => o && !isSellerOrder(o)) : []),
    [ordersList]
  );
  const [isServerOnline, setIsServerOnline] = useState(false);
  const [orderFilter, setOrderFilter] = useState('all'); // 'all' | 'processing' | 'completed' | 'rejected'
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrderForFulfill, setSelectedOrderForFulfill] = useState(null);
  const [fulfillMode, setFulfillMode] = useState('premium_account'); // 'note_only' | 'premium_account' | 'voucher' | 'topup'
  const [fulfillAccount, setFulfillAccount] = useState('');
  const [fulfillPassword, setFulfillPassword] = useState('');
  const [fulfillUsername, setFulfillUsername] = useState('');
  const [fulfillPin, setFulfillPin] = useState('');
  const [fulfillProfile, setFulfillProfile] = useState('');
  const [fulfillDuration, setFulfillDuration] = useState('1 Bulan');
  const [fulfillWarranty, setFulfillWarranty] = useState('30 Hari');
  const [fulfillCode, setFulfillCode] = useState('');
  const [fulfillAdminNote, setFulfillAdminNote] = useState('');
  const [fulfillCustomerPhone, setFulfillCustomerPhone] = useState('');
  const [copyWaSuccess, setCopyWaSuccess] = useState(false);
  const [showFulfillPassword, setShowFulfillPassword] = useState(false);
  const [showExtraFields, setShowExtraFields] = useState(false);
  const [fulfillProofPhoto, setFulfillProofPhoto] = useState(null); // Foto Bukti Kirim dari Admin (Opsional)
  const fulfillFileInputRef = React.useRef(null);
  const [adminSoundOn, setAdminSoundOn] = useState(() => isSoundEnabled());
  const knownOrderIdsRef = React.useRef(new Set());
  const isInitialLoadRef = React.useRef(true);
  const knownDepositIdsRef = React.useRef(new Set());
  const isInitialDepositsLoadRef = React.useRef(true);
  const [selectedOrderProof, setSelectedOrderProof] = useState(null); // Modal Bukti Kiriman Foto Pembeli
  const [selectedOrderVoucher, setSelectedOrderVoucher] = useState(null); // Modal Rincian Voucher Terpakai
  const [proofImgError, setProofImgError] = useState(false);
  const [isFulfilling, setIsFulfilling] = useState(false);
  const [isRefreshingOrders, setIsRefreshingOrders] = useState(false);
  const [orderMoreMenu, setOrderMoreMenu] = useState(null); // { order, top, left }
  const [refundTargetOrder, setRefundTargetOrder] = useState(null); // { order, matchedUser, defaultTotal, hasLinkedAccount }
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [refundMethodChoice, setRefundMethodChoice] = useState('dompet');
  const [refundNoteInput, setRefundNoteInput] = useState('');
  const [isProcessingRefund, setIsProcessingRefund] = useState(false);
  const [inspectedCustomerAccount, setInspectedCustomerAccount] = useState(null);

  // Live Chat Transaksi State (WhatsApp-Style)
  const [chatThreads, setChatThreads] = useState([]);
  const [totalChatUnread, setTotalChatUnread] = useState(0);
  const [expiredChatMessagesCount, setExpiredChatMessagesCount] = useState(0);
  const [chatSettings, setChatSettings] = useState({
    autoCleanEnabled: true,
    retentionDays: 3,
    lastCleanedAt: null,
    lastCleanedCount: 0
  });
  const [selectedChatOrderId, setSelectedChatOrderId] = useState(null);

  // WhatsApp Bot 24 Jam (Login WhatsApp & Struk Otomatis)
  const [waBotState, setWaBotState] = useState({
    status: 'offline',
    botName: 'ChaizStore Official Bot',
    botPhone: '',
    connectedJid: '',
    connectedNumber: '',
    qrDataUrl: '',
    active24h: false,
    sentCount: 0,
    isWorkerOnline: false,
    errorMessage: ''
  });
  const [waBotOutbox, setWaBotOutbox] = useState([]);
  const [waPaymentConfig, setWaPaymentConfig] = useState(DEFAULT_PAYMENT_CONFIG);
  const [waAiConfig, setWaAiConfig] = useState(DEFAULT_WA_AI_CONFIG);
  const [isWaBotActivating, setIsWaBotActivating] = useState(false);
  const [isWaBotDisconnecting, setIsWaBotDisconnecting] = useState(false);
  const [isSavingWaPayment, setIsSavingWaPayment] = useState(false);
  const [gatewayConfig, setGatewayConfig] = useState(DEFAULT_SELF_GATEWAY_CONFIG);
  const [gatewaySessions, setGatewaySessions] = useState([]);
  const [gatewayLogs, setGatewayLogs] = useState([]);
  const [isLoadingGateway, setIsLoadingGateway] = useState(false);
  const [isSavingGateway, setIsSavingGateway] = useState(false);
  const prevWaBotStatusRef = React.useRef('offline');
  const [invoiceLogoDataUrl, setInvoiceLogoDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/chaizz.png')
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob || !active) return;
        const reader = new FileReader();
        reader.onloadend = () => {
          if (active && typeof reader.result === 'string') {
            setInvoiceLogoDataUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const activeAdminTabRef = React.useRef(activeAdminTab);
  const selectedChatOrderIdRef = React.useRef(selectedChatOrderId);

  useEffect(() => {
    activeAdminTabRef.current = activeAdminTab;
  }, [activeAdminTab]);

  useEffect(() => {
    selectedChatOrderIdRef.current = selectedChatOrderId;
  }, [selectedChatOrderId]);

  useEffect(() => {
    if (!orderMoreMenu) return undefined;
    const closeMenu = () => setOrderMoreMenu(null);
    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') setOrderMoreMenu(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [Boolean(orderMoreMenu)]);

  const refreshChatThreads = async () => {
    const res = await fetchAdminChatThreads();
    if (res && res.success) {
      setChatThreads(Array.isArray(res.threads) ? res.threads : []);
      setTotalChatUnread(Number(res.totalUnread) || 0);
      setExpiredChatMessagesCount(Number(res.expiredMessagesCount) || 0);
      if (res.settings) {
        setChatSettings(res.settings);
      }
    }
  };

  // Deposito Dompet & Seller Toko State (Menu 5 & Menu Seller Toko)
  const [depositsList, setDepositsList] = useState(() => getDeposits());
  const [depositSubView, setDepositSubView] = useState('deposits'); // 'deposits' | 'seller'
  const [sellerStoresList, setSellerStoresList] = useState(() => getAllRegisteredStoresList());
  const [allSellerStoresList, setAllSellerStoresList] = useState(() => getAllStoresForAdminList());
  const [allSellerProductsList, setAllSellerProductsList] = useState(() => getAllSellerProductsLocal());
  const [sellerWithdrawalsList, setSellerWithdrawalsList] = useState(() => getSellerWithdrawalsLocal());
  const [passwordResetRequests, setPasswordResetRequests] = useState(() => getLocalPasswordResetRequests());
  const [depositFilter, setDepositFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [depositSearch, setDepositSearch] = useState('');
  const [selectedDepositForCredit, setSelectedDepositForCredit] = useState(null);
  const [creditNominalInput, setCreditNominalInput] = useState('');
  const [selectedDepositProof, setSelectedDepositProof] = useState(null);
  const [selectedDepositForReject, setSelectedDepositForReject] = useState(null);
  const [depositRejectReason, setDepositRejectReason] = useState('Bukti pembayaran tidak valid / dana belum masuk ke mutasi');
  const [isProcessingDeposit, setIsProcessingDeposit] = useState(false);

  // Gudang Voucher State (Menu 6)
  const [vouchersList, setVouchersList] = useState(() => getStoredVouchers());
  const knownUsedVoucherIdsRef = React.useRef(
    new Set((getStoredVouchers() || []).filter((v) => v && v.isUsed).map((v) => v.id))
  );
  const [voucherFilter, setVoucherFilter] = useState('all'); // 'all' | 'active' | 'used'
  const [voucherSearch, setVoucherSearch] = useState('');
  const [voucherNameInput, setVoucherNameInput] = useState('');
  const [voucherCodeInput, setVoucherCodeInput] = useState('');
  const [voucherDiscountInput, setVoucherDiscountInput] = useState('');
  const [hasMinPurchase, setHasMinPurchase] = useState(true);
  const [minPurchaseInput, setMinPurchaseInput] = useState('20000');
  const [voucherDescInput, setVoucherDescInput] = useState('');

  // Backup Data State (Menu 8)
  const [backupsList, setBackupsList] = useState(() => getLocalBackups());
  const [isSyncingBackups, setIsSyncingBackups] = useState(false);
  const [isWorkingBackup, setIsWorkingBackup] = useState(false);

  // Filter & Search State
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userFilter, setUserFilter] = useState('all'); // 'all' | 'online' | 'offline' | 'logged_in' | 'logged_out' | 'banned' | 'visits'
  const [permanentVisits, setPermanentVisits] = useState(() => getPermanentVisits());
  const [selectedVisitForModal, setSelectedVisitForModal] = useState(null);
  const [noticeTargetVisitor, setNoticeTargetVisitor] = useState(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [noticeType, setNoticeType] = useState('info');

  const [activitySearchQuery, setActivitySearchQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState('all'); // 'all' | 'auth' | 'banned' | 'cart' | 'topup' | 'today'

  const dashboard7Days = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const days = [];
    const map = new Map();

    for (let i = 6; i >= 0; i--) {
      const dt = new Date(todayStart - i * 86400000);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${d}`;
      const entry = {
        key,
        label: dt.toLocaleDateString('id-ID', { weekday: 'short' }),
        fullDate: dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }),
        revenue: 0,
        orders: 0
      };
      days.push(entry);
      map.set(key, entry);
    }

    (Array.isArray(adminOrdersList) ? adminOrdersList : []).forEach((o) => {
      if (!o || o.status === 'rejected') return;
      const dt = new Date(o.createdAt || 0);
      if (isNaN(dt.getTime())) return;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) {
        const val = Number(o.total !== undefined && o.total !== null ? o.total : o.price) || 0;
        bucket.revenue += val;
        bucket.orders += 1;
      }
    });

    (Array.isArray(depositsList) ? depositsList : []).forEach((dep) => {
      if (!dep || dep.status !== 'approved') return;
      const dt = new Date(dep.createdAt || 0);
      if (isNaN(dt.getTime())) return;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) {
        bucket.revenue += Number(dep.creditedAmount ?? dep.amount) || 0;
      }
    });

    const maxRev = Math.max(...days.map((x) => x.revenue), 1);
    const total7Rev = days.reduce((s, x) => s + x.revenue, 0);
    const total7Orders = days.reduce((s, x) => s + x.orders, 0);

    return { days, maxRev, total7Rev, total7Orders };
  }, [adminOrdersList, depositsList]);

  // Modals State
  const [selectedUserForHistory, setSelectedUserForHistory] = useState(null);
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [isChangeCredsOpen, setIsChangeCredsOpen] = useState(false);

  // Banned Modal State
  const [userToBan, setUserToBan] = useState(null);
  const [banType, setBanType] = useState('temporary'); // 'temporary' | 'permanent'
  const [banDurationPreset, setBanDurationPreset] = useState('60'); // minutes: '15', '60', '360', '1440', '4320', '10080', 'custom'
  const [customBanMinutes, setCustomBanMinutes] = useState('120');
  const [banReason, setBanReason] = useState('Pelanggaran aturan toko');

  // Change Password & PIN Form State
  const [credsModalTab, setCredsModalTab] = useState('password'); // 'password' | 'pin'
  const [oldPass, setOldPass] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [oldPinInput, setOldPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [showChangePinDigits, setShowChangePinDigits] = useState(false);
  const [credsError, setCredsError] = useState('');
  const [credsSuccess, setCredsSuccess] = useState('');

  // Toast Notifications
  const [toasts, setToasts] = useState([]);

  // Live timer tick for countdown and realtime updates
  const [tick, setTick] = useState(0);

  const showToast = (message, icon = 'fa-circle-check', type = 'success') => {
    const safeMsg =
      typeof message === 'string'
        ? message
        : message?.message || message?.error?.message || message?.code || 'Notifikasi Admin';
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message: safeMsg, icon, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  // Reload all tracker & orders data from local storage and Cloud
  const handleForceCloudSync = async () => {
    setIsRefreshingOrders(true);
    try {
      const [freshOrders, freshUsers, freshVisits, freshActs, freshVouchers, freshBackups, prodSync] = await Promise.all([
        syncTransactionsFromCloud(),
        syncRegisteredUsersFromCloud(),
        syncPermanentVisitsFromCloud(),
        syncActivityLogsFromCloud(),
        syncVouchersFromCloud(),
        syncBackupsFromCloud(),
        syncProductsFromCloud({ force: true })
      ]);
      if (freshOrders && freshOrders.length > 0) setOrdersList(freshOrders);
      if (freshUsers && freshUsers.length > 0) setRegisteredUsers(freshUsers);
      if (freshVisits && freshVisits.length > 0) setPermanentVisits(freshVisits);
      if (freshActs && freshActs.length > 0) setActivityLogs(freshActs);
      if (Array.isArray(freshVouchers)) setVouchersList(freshVouchers);
      if (Array.isArray(freshBackups)) setBackupsList(freshBackups);
      if (prodSync?.products) setProductsList(prodSync.products);
      showToast('Seluruh data berhasil disinkronkan dari Cloud Database!', 'fa-cloud-arrow-down text-success', 'success');
    } catch {
      showToast('Gagal menyinkronkan data dari cloud', 'fa-circle-xmark', 'error');
    } finally {
      setIsRefreshingOrders(false);
    }
  };

  const reloadAllData = () => {
    setRegisteredUsers(getRegisteredUsers());
    setActivityLogs(getActivityLogs());
    setPermanentVisits(getPermanentVisits());
    setOrdersList(getTransactions());
    setVouchersList(getStoredVouchers());
    handleForceCloudSync();
  };

  // Sync auth verification on mount; load heavy store DBs only after Admin logs in
  useEffect(() => {
    unlockAudio();

    if (adminSession && adminSession.token) {
      verifyAdminSessionViaSql(adminSession.token).then((res) => {
        if (!res.valid) {
          clearAdminSession();
          setAdminSession(null);
        }
      });
    }
  }, []);

  const isAdminLoggedIn = Boolean(adminSession);

  // Initial Cloud Sync ONLY when Admin is authenticated (prevents quota drain on login screen)
  useEffect(() => {
    if (!isAdminLoggedIn) return;

    // 1. Ambil data pesanan transaksi terbaru dari Cloud (SSE juga berjalan paralel)
    syncTransactionsFromCloud().then((fresh) => {
      if (fresh && fresh.length > 0) {
        setOrdersList(fresh);
      }
    });

    // 2. Ambil data pengguna terdaftar dari Cloud (tanpa unduh ulang permanent_visits 2x)
    syncRegisteredUsersFromCloud({ includeVisits: false }).then((cloudUsers) => {
      if (cloudUsers && cloudUsers.length > 0) {
        setRegisteredUsers(cloudUsers);
      } else {
        const currentUsers = getRegisteredUsers();
        if (currentUsers.length === 0) {
          const seeded = seedDemoUsersAndActivities();
          setRegisteredUsers(seeded.users);
          setActivityLogs(seeded.activities);
        }
      }
    });

    // 3. Muat aktivitas & kunjungan hanya saat berada di tab yang membutuhkannya (dashboard/users/activity/analytics)
    // Muat daftar chat transaksi & backup ringan 1x
    refreshChatThreads();
    syncProductsFromCloud({ force: true })
      .then((res) => {
        if (Array.isArray(res?.products)) setProductsList(res.products);
      })
      .catch(() => {});
    syncBackupsFromCloud()
      .then((fresh) => {
        if (Array.isArray(fresh)) setBackupsList(fresh);
      })
      .catch(() => {});
  }, [isAdminLoggedIn]);

  // Real-time synchronization (Storage & BroadcastChannel & Hemat-Kuota SSE/Polling)
  useEffect(() => {
    if (!isAdminLoggedIn) return undefined;
    // Inisialisasi daftar deposit yang sudah diketahui agar tidak double alert
    try {
      const initDeps = getDeposits();
      if (Array.isArray(initDeps)) {
        initDeps.forEach((d) => d && d.id && knownDepositIdsRef.current.add(d.id));
      }
    } catch {}

    // Handler Notifikasi Bel Chime & Toast Depo Baru Masuk
    const handleNewDepositNotification = (dep) => {
      if (!dep || !dep.id) return;
      const isNew = !knownDepositIdsRef.current.has(dep.id);
      knownDepositIdsRef.current.add(dep.id);
      if (isNew) {
        playAdminOrderSound();
        const amtFormatted = formatRupiah(dep.amount || 0);
        const userDisplay = dep.userName || dep.userEmail || 'Pelanggan';
        if (dep.status === 'approved') {
          showToast(
            `💰 [DEPO LUNAS OTOMATIS] Top Up ${amtFormatted} dari ${userDisplay} berhasil masuk dompet!`,
            'fa-wallet text-success',
            'success'
          );
          sendAdminDeviceNotification(
            'Deposit Lunas — ChaizAdmin',
            `Top Up ${amtFormatted} dari ${userDisplay} sudah masuk dompet.`,
            'deposits'
          );
        } else {
          showToast(
            `🔔 [DEPO BARU] Permintaan Top Up ${amtFormatted} dari ${userDisplay} masuk!`,
            'fa-bell text-warning',
            'warning'
          );
          sendAdminDeviceNotification(
            'Deposit Baru Masuk — ChaizAdmin',
            `Top Up ${amtFormatted} dari ${userDisplay} menunggu verifikasi.`,
            'deposits'
          );
        }
      }
    };

    // Handler update Gudang Voucher realtime + notifikasi saat ada voucher hangus dipakai
    const handleLiveVouchersUpdate = (freshVouchers, { notifyNewlyUsed = true } = {}) => {
      if (!Array.isArray(freshVouchers)) return;
      setVouchersList(freshVouchers);
      freshVouchers.forEach((v) => {
        if (v && v.isUsed && !knownUsedVoucherIdsRef.current.has(v.id)) {
          knownUsedVoucherIdsRef.current.add(v.id);
          if (notifyNewlyUsed) {
            showToast(
              `🔥 Voucher "${v.code}" baru saja dipakai oleh ${v.usedBy || 'Pelanggan'} — Status: Telah Hangus Dipakai!`,
              'fa-fire text-danger',
              'warning'
            );
          }
        }
      });
    };

    const handleStorageChange = (e) => {
      if (!e) return;
      if (e.key === 'chaiz_transactions') {
        const fresh = getTransactions();
        setOrdersList(fresh);
        try {
          const hasNew = fresh.some(
            (o) =>
              o &&
              !isSellerOrder(o) &&
              !knownOrderIdsRef.current.has(o.id) &&
              (o.status === 'processing' || o.status === 'pending')
          );
          if (hasNew) {
            playAdminOrderSound();
            showToast('🔔 Pesanan baru masuk dari pelanggan!', 'fa-bell text-warning', 'success');
          }
          fresh.forEach((o) => knownOrderIdsRef.current.add(o.id));
        } catch {}
      } else if (e.key === 'chaiz_store_vouchers') {
        handleLiveVouchersUpdate(getStoredVouchers());
      } else if (e.key === 'chaiz_admin_registered_users') {
        setRegisteredUsers(getRegisteredUsers());
      } else if (e.key === 'chaiz_permanent_visit_history') {
        setPermanentVisits(getPermanentVisits());
      } else if (e.key === 'chaiz_admin_activity_logs') {
        setActivityLogs(getActivityLogs());
      } else if (e.key === 'chaiz_admin_deposits') {
        const freshDeps = getDeposits();
        setDepositsList(freshDeps);
        try {
          freshDeps.forEach((dep) => {
            if (dep && dep.id && !knownDepositIdsRef.current.has(dep.id)) {
              handleNewDepositNotification(dep);
            }
          });
        } catch {}
      }
    };

    window.addEventListener('storage', handleStorageChange);

    let bc = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('chaiz_admin_sync');
        bc.onmessage = (ev) => {
          const type = ev.data?.type;
          if (type === 'USERS_UPDATED') {
            setRegisteredUsers(getRegisteredUsers());
            showToast('Daftar status pengguna diperbarui realtime!', 'fa-bolt', 'info');
          } else if (type === 'ACTIVITIES_UPDATED') {
            setActivityLogs(getActivityLogs());
            showToast('Aktivitas baru pengguna baru saja tercatat!', 'fa-clock-rotate-left', 'info');
          } else if (type === 'VISITS_UPDATED') {
            setPermanentVisits(getPermanentVisits());
          } else if (type === 'USER_NOTICE_RESPONDED') {
            setPermanentVisits(getPermanentVisits());
            showToast('🟢 Pengguna telah merespon catatan Admin! (Tanda Hijau Aktif)', 'fa-circle-check text-success', 'success');
          } else if (type === 'USER_NOTICE_SENT') {
            setPermanentVisits(getPermanentVisits());
          } else if (type === 'USER_BANNED') {
            setRegisteredUsers(getRegisteredUsers());
            setPermanentVisits(getPermanentVisits());
            showToast('Sanksi Banned berhasil diterapkan!', 'fa-ban', 'warning');
          } else if (type === 'USER_UNBANNED') {
            setRegisteredUsers(getRegisteredUsers());
            setPermanentVisits(getPermanentVisits());
            showToast('Sanksi Banned pengguna telah dicabut!', 'fa-circle-check', 'success');
          } else if (type === 'NEW_TRANSACTION') {
            const newTrx = ev.data?.data?.newTrx || ev.data?.newTrx;
            if (newTrx && newTrx.id) {
              knownOrderIdsRef.current.add(newTrx.id);
              setOrdersList((prev) => {
                if (prev.some((o) => o.id === newTrx.id)) return prev;
                return [newTrx, ...prev];
              });
            } else {
              setOrdersList(getTransactions());
            }
            if (!newTrx || !isSellerOrder(newTrx)) {
              playAdminOrderSound();
              showToast('🔔 Pesanan baru masuk dari pelanggan!', 'fa-bell text-warning', 'success');
            }
          } else if (type === 'TRANSACTION_FULFILLED') {
            const updated = ev.data?.data?.updatedTrx || ev.data?.updatedTrx;
            if (updated && updated.id) {
              setOrdersList((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            } else {
              setOrdersList(getTransactions());
            }
            if (!updated || !isSellerOrder(updated)) {
              showToast('Pesanan berhasil diproses & akun terkirim!', 'fa-circle-check', 'success');
            }
          } else if (type === 'TRANSACTION_REJECTED') {
            const updated = ev.data?.data?.updatedTrx || ev.data?.updatedTrx;
            if (updated && updated.id) {
              setOrdersList((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            }
          } else if (type === 'TRANSACTION_RATED') {
            setOrdersList(getTransactions());
            showToast('Pelanggan telah memberikan rating bintang!', 'fa-star', 'info');
          } else if (type === 'NEW_DEPOSIT' || type === 'DEPOSIT_CREATED') {
            const dep = ev.data?.data?.deposit || ev.data?.data || ev.data?.deposit;
            const freshDeps = getDeposits();
            setDepositsList(freshDeps);
            setRegisteredUsers(getRegisteredUsers());
            if (dep && dep.id) {
              handleNewDepositNotification(dep);
            }
          } else if (type === 'DEPOSIT_APPROVED') {
            const depId = ev.data?.depositId;
            setDepositsList(getDeposits());
            setRegisteredUsers(getRegisteredUsers());
            showToast(`Deposit #${String(depId || '').slice(-6)} disetujui & saldo berhasil dikirim!`, 'fa-circle-check', 'success');
          } else if (type === 'DEPOSITS_UPDATED') {
            setDepositsList(getDeposits());
            setRegisteredUsers(getRegisteredUsers());
          } else if (type === 'VOUCHERS_UPDATED') {
            handleLiveVouchersUpdate(ev.data?.vouchers || getStoredVouchers());
          }
        };
      } catch (e) {
        // ignore
      }
    }

    // Cloud Event Listeners (Firebase Cloud Realtime Updates)
    const handleCustomTrx = (e) => {
      const type = e.detail?.type;
      if (type === 'NEW_DEPOSIT' || type === 'DEPOSIT_CREATED') {
        const dep = e.detail?.data?.deposit || e.detail?.data || e.detail?.deposit;
        const freshDeps = getDeposits();
        setDepositsList(freshDeps);
        setRegisteredUsers(getRegisteredUsers());
        if (dep && dep.id) {
          handleNewDepositNotification(dep);
        }
        return;
      }
      if (type === 'USER_TRANSACTIONS_UPDATED' || type === 'NOTIFICATIONS_READ') {
        return;
      }
      if (type === 'TRANSACTION_FULFILLED') {
        const updated = e.detail?.data?.updatedTrx || e.detail?.updatedTrx;
        if (updated && updated.id) {
          setOrdersList((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
        }
        return;
      }
      if (type === 'NEW_TRANSACTION') {
        const newTrx = e.detail?.data?.newTrx || e.detail?.newTrx;
        if (newTrx && newTrx.id) {
          knownOrderIdsRef.current.add(newTrx.id);
          setOrdersList((prev) => {
            if (prev.some((o) => o.id === newTrx.id)) return prev;
            return [newTrx, ...prev];
          });
        } else {
          setOrdersList(getTransactions());
        }
        if (!newTrx || !isSellerOrder(newTrx)) {
          playAdminOrderSound();
          showToast('🔔 Pesanan baru masuk dari pelanggan!', 'fa-bell text-warning', 'success');
          if (!newTrx || newTrx.status !== 'completed') {
            sendAdminDeviceNotification(
              'Pesanan Baru — ChaizAdmin',
              `${newTrx?.productName || 'Pesanan'} dari ${newTrx?.customerName || 'Pelanggan'}`,
              'orders'
            );
          }
        }
      }
    };

    window.addEventListener('chaiz_trx_updated', handleCustomTrx);

    const handleDepositUpdatedEvent = (ev) => {
      const dep = ev.detail?.deposit || ev.detail;
      const freshDeps = getDeposits();
      setDepositsList(freshDeps);
      setRegisteredUsers(getRegisteredUsers());
      if (dep && dep.id) {
        handleNewDepositNotification(dep);
      }
    };
    window.addEventListener('chaiz_admin_deposits_updated', handleDepositUpdatedEvent);

    // Native Firebase SSE streaming untuk seluruh pesanan (sub-50ms instant delta)
    const unsubscribeAllTrx = listenToAllTransactions((liveOrders) => {
      if (Array.isArray(liveOrders)) {
        if (isInitialLoadRef.current) {
          const pendingCount = liveOrders.filter(
            (o) => o && !isSellerOrder(o) && o.status === 'processing'
          ).length;
          if (pendingCount > 0) {
            playAdminOrderSound();
            showToast(`🔔 Ada ${pendingCount} pesanan masuk yang sedang menunggu diproses!`, 'fa-bell text-warning', 'info');
          }
          liveOrders.forEach((o) => knownOrderIdsRef.current.add(o.id));
          isInitialLoadRef.current = false;
        } else {
          const hasNewOrder = liveOrders.some(
            (o) =>
              o &&
              !isSellerOrder(o) &&
              !knownOrderIdsRef.current.has(o.id) &&
              (o.status === 'processing' || o.status === 'pending')
          );
          if (hasNewOrder) {
            playAdminOrderSound();
            showToast('🔔 Pesanan baru masuk dari pelanggan!', 'fa-bell text-warning', 'success');
            sendAdminDeviceNotification(
              'Pesanan Baru Masuk — ChaizAdmin',
              'Ada pesanan baru pelanggan yang menunggu diproses.',
              'orders'
            );
          }
          liveOrders.forEach((o) => knownOrderIdsRef.current.add(o.id));
        }
        setOrdersList(liveOrders);
      }
    });

    // Auto poll gentle heartbeat countdown timer
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);

    // Sinkronisasi pulse ringan tiap 30 detik (70 byte) agar Laptop & HP selalu sama tanpa delay 7 menit
    const cloudPollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkOrdersPulseAndSync()
        .then((res) => {
          if (res?.changed && Array.isArray(res.list) && res.list.length > 0) {
            const hasNew = res.list.some(
              (o) =>
                o &&
                !isSellerOrder(o) &&
                !knownOrderIdsRef.current.has(o.id) &&
                (o.status === 'processing' || o.status === 'pending')
            );
            if (hasNew) {
              playAdminOrderSound();
              showToast('🔔 Pesanan baru masuk dari pelanggan!', 'fa-bell text-warning', 'success');
              sendAdminDeviceNotification(
                'Pesanan Baru Masuk — ChaizAdmin',
                'Ada pesanan baru pelanggan yang menunggu diproses.',
                'orders'
              );
            }
            res.list.forEach((o) => knownOrderIdsRef.current.add(o.id));
            setOrdersList(res.list);
          }
        })
        .catch(() => {});
      syncRegisteredUsersFromCloud({ includeVisits: false }).then((fresh) => {
        if (fresh && fresh.length > 0) {
          setRegisteredUsers(fresh);
        }
      });
    }, 30000);

    // Realtime streaming Gudang Voucher dari Firebase + BroadcastChannel + CustomEvent
    const unsubscribeVouchers = listenToVouchers((liveVouchers) => {
      handleLiveVouchersUpdate(liveVouchers);
    });

    // Realtime streaming pesanan deposit dari Firebase RTDB
    const unsubscribeDeposits = listenToDeposits((liveDeps) => {
      if (Array.isArray(liveDeps)) {
        if (isInitialDepositsLoadRef.current) {
          const pendingCount = liveDeps.filter((d) => d && d.status === 'pending').length;
          if (pendingCount > 0) {
            playAdminOrderSound();
            showToast(`🔔 Ada ${pendingCount} pesanan deposit baru yang menunggu verifikasi!`, 'fa-wallet text-warning', 'info');
          }
          liveDeps.forEach((d) => d && d.id && knownDepositIdsRef.current.add(d.id));
          isInitialDepositsLoadRef.current = false;
        } else {
          liveDeps.forEach((d) => {
            if (d && d.id && !knownDepositIdsRef.current.has(d.id)) {
              handleNewDepositNotification(d);
            }
          });
        }
        setDepositsList(liveDeps);
      }
    });

    // Realtime streaming daftar pengguna dari Firebase RTDB (Semua, Online, Offline, Masih Login)
    const unsubscribeUsers = listenToRegisteredUsers((liveUsers) => {
      if (Array.isArray(liveUsers) && liveUsers.length > 0) {
        setRegisteredUsers(liveUsers);
      }
    });

    // Realtime streaming daftar Toko Seller Terdaftar & Pengajuan Pencairan
    const syncSellerAndWithdrawals = () => {
      syncSellerStoresFromCloud()
        .then(() => {
          setSellerStoresList(getAllRegisteredStoresList());
          setAllSellerStoresList(getAllStoresForAdminList());
          setAllSellerProductsList(getAllSellerProductsLocal());
        })
        .catch(() => {});
      syncSellerWithdrawalsFromCloud()
        .then((wds) => {
          if (Array.isArray(wds)) setSellerWithdrawalsList(wds);
        })
        .catch(() => {});
    };

    syncSellerAndWithdrawals();
    const unsubscribeSellers = listenToSellerUpdates(() => {
      setSellerStoresList(getAllRegisteredStoresList());
      setAllSellerStoresList(getAllStoresForAdminList());
      setAllSellerProductsList(getAllSellerProductsLocal());
    });
    const unsubscribeSellerWithdrawals = listenToSellerWithdrawals((list) => {
      if (Array.isArray(list)) setSellerWithdrawalsList(list);
    });
    // Realtime streaming password reset requests (hemat polling)
    const unsubscribePasswordResets = listenToPasswordResetUpdates(() => {
      setPasswordResetRequests(getLocalPasswordResetRequests());
    });

    // Realtime streaming WhatsApp Bot state & outbox dari Firebase Cloud Relay
    const unsubscribeWaBotFirebase = listenToFirebase(
      'chaiz_wa_bot',
      (cloudSnap) => {
        if (!cloudSnap || typeof cloudSnap !== 'object') return;
        const rawSt = cloudSnap.state;
        if (rawSt && typeof rawSt === 'object') {
          const hbMs = Date.parse(rawSt.lastHeartbeatAt || '');
          const isOnline =
            Boolean(rawSt.isWorkerOnline) && (!isNaN(hbMs) ? Date.now() - hbMs <= 120000 : true);
          const nextStatus = isOnline ? (rawSt.status || 'offline') : 'offline';
          const normalized = {
            ...rawSt,
            status: nextStatus,
            active24h: isOnline && nextStatus === 'connected' && Boolean(rawSt.active24h),
            qrDataUrl: isOnline && nextStatus === 'waiting_qr' ? (rawSt.qrDataUrl || '') : '',
            isWorkerOnline: isOnline
          };
          if (prevWaBotStatusRef.current !== 'connected' && normalized.status === 'connected') {
            playUserSuccessSound();
            showToast(
              '✅ Bot WhatsApp tersambung! Status: Aktif 24 Jam (Struk Otomatis menyala).',
              'fa-circle-check text-success',
              'success'
            );
          }
          prevWaBotStatusRef.current = normalized.status;
          setWaBotState(normalized);
        }
        if (cloudSnap.outbox && typeof cloudSnap.outbox === 'object') {
          const outList = Object.values(cloudSnap.outbox)
            .filter(Boolean)
            .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
            .slice(0, 25);
          setWaBotOutbox(outList);
        }
      },
      { ttlMs: 1500, pollIntervalMs: 18000 }
    );

    // Check initial dedicated server health
    checkSqlBackendHealth().then((healthy) => {
      setIsServerOnline(healthy);
    });

    const handleServerStatus = (e) => {
      if (e.detail && typeof e.detail.online === 'boolean') {
        setIsServerOnline(e.detail.online);
      }
    };
    window.addEventListener('chaiz_server_status', handleServerStatus);

    // ⚡ Socket.io Realtime WebSocket Engine (Sub-10ms Bel Chime & Sinyal Instan)
    const unsubscribeSocket = subscribeAdminSocket({
      onIncomingOrder: ({ newTrx }) => {
        if (!newTrx || !newTrx.id) return;
        knownOrderIdsRef.current.add(newTrx.id);
        setOrdersList((prev) => {
          if (prev.some((o) => o.id === newTrx.id)) return prev;
          return [newTrx, ...prev];
        });
        if (!isSellerOrder(newTrx)) {
          playAdminOrderSound();
          showToast(`🔔 [INSTAN] Pesanan masuk: ${newTrx.productName} dari ${newTrx.customerName || 'Pelanggan'}!`, 'fa-bell text-warning', 'success');
          sendAdminDeviceNotification(
            'Pesanan Baru — ChaizAdmin',
            `${newTrx.productName || 'Produk'} dari ${newTrx.customerName || 'Pelanggan'}`,
            'orders'
          );
        }
      },
      onOrderUpdated: (updatedTrx) => {
        if (!updatedTrx || !updatedTrx.id) return;
        setOrdersList((prev) => prev.map((o) => (o.id === updatedTrx.id ? { ...o, ...updatedTrx } : o)));
      },
      onOrdersCleared: () => {
        setOrdersList([]);
      },
      onPresenceUpdated: (user) => {
        if (!user || (!user.id && !user.userId)) return;
        const uid = user.id || user.userId;
        setRegisteredUsers((prev) => {
          const idx = prev.findIndex((u) => (u.id || u.userId) === uid);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = { ...copy[idx], ...user };
            return copy;
          }
          return [user, ...prev];
        });
      },
      onIncomingDeposit: (payload) => {
        const dep = payload?.deposit || payload;
        if (!dep || !dep.id) return;
        setDepositsList((prev) => {
          if (prev.some((d) => d.id === dep.id)) return prev;
          return [dep, ...prev];
        });
        handleNewDepositNotification(dep);
      },
      onDepositUpdated: (updatedDep) => {
        if (!updatedDep || !updatedDep.id) return;
        setDepositsList((prev) => prev.map((d) => (d.id === updatedDep.id ? { ...d, ...updatedDep } : d)));
      },
      onVoucherUsed: (usedVoucher) => {
        if (!usedVoucher) return;
        syncVouchersFromCloud().then((freshVouchers) => {
          if (Array.isArray(freshVouchers)) {
            handleLiveVouchersUpdate(freshVouchers);
          }
        });
      },
      onVoucherUpdated: () => {
        syncVouchersFromCloud().then((freshVouchers) => {
          if (Array.isArray(freshVouchers)) {
            handleLiveVouchersUpdate(freshVouchers);
          }
        });
      },
      onVouchersSynced: (list) => {
        if (Array.isArray(list)) {
          saveStoredVouchers(list, { broadcast: false });
          handleLiveVouchersUpdate(list);
        }
      },
      onChatMessage: (payload) => {
        refreshChatThreads();
        const msg = payload?.message;
        const oid = payload?.orderId;
        if (msg && msg.senderRole === 'customer') {
          const isViewingSameThread =
            activeAdminTabRef.current === 'chat' && selectedChatOrderIdRef.current === oid;
          if (!isViewingSameThread) {
            playAdminOrderSound();
            showToast(
              `💬 Pesan baru dari ${msg.senderName || 'Pelanggan'} (#${oid}): "${String(msg.message || '').slice(0, 55)}"`,
              'fa-comments text-success',
              'success'
            );
            sendAdminDeviceNotification(
              `Pesan Baru dari ${msg.senderName || 'Pelanggan'}`,
              String(msg.message || '').slice(0, 90),
              'chat'
            );
          }
        }
      },
      onChatRead: () => {
        refreshChatThreads();
      },
      onChatCleaned: () => {
        refreshChatThreads();
      },
      onChatSettingsUpdated: (settings) => {
        if (settings) setChatSettings(settings);
      },
      onSellerStoreUpdated: (store) => {
        if (store && typeof store === 'object') {
          upsertStoreLocal(store);
          setSellerStoresList(getAllRegisteredStoresList());
          setAllSellerStoresList(getAllStoresForAdminList());
          setAllSellerProductsList(getAllSellerProductsLocal());
        } else {
          syncSellerStoresFromCloud()
            .then(() => {
              setSellerStoresList(getAllRegisteredStoresList());
              setAllSellerStoresList(getAllStoresForAdminList());
              setAllSellerProductsList(getAllSellerProductsLocal());
            })
            .catch(() => {});
        }
        if (store && store.status === 'pending') {
          playAdminOrderSound();
          showToast(`🏪 Pendaftaran Seller Baru: "${store.storeName}" menunggu dibaca & di-ACC!`, 'fa-store text-warning', 'info');
          sendAdminDeviceNotification(
            'Pendaftaran Seller Baru — ChaizAdmin',
            `Toko "${store.storeName}" menunggu review & ACC Admin.`,
            'sellers'
          );
        }
      },
      onSellerWithdrawalUpdated: (wd) => {
        syncSellerWithdrawalsFromCloud()
          .then((list) => {
            if (Array.isArray(list)) setSellerWithdrawalsList(list);
          })
          .catch(() => {
            setSellerWithdrawalsList(getSellerWithdrawalsLocal());
          });
        if (wd && wd.status === 'pending') {
          playAdminOrderSound();
          showToast(`🏦 Ajuan Pencairan Uang Seller: ${wd.sellerStoreName} (Rp ${Number(wd.amount || 0).toLocaleString('id-ID')} via ${wd.methodLabel})!`, 'fa-money-bill-transfer text-cyan', 'info');
          sendAdminDeviceNotification(
            'Pencairan Dana Seller — ChaizAdmin',
            `${wd.sellerStoreName} mengajukan penarikan Rp ${Number(wd.amount || 0).toLocaleString('id-ID')}.`,
            'sellers'
          );
        }
      },
      onSellerWalletUpdated: () => {
        syncRegisteredUsersFromCloud()
          .then((fresh) => {
            if (Array.isArray(fresh)) setRegisteredUsers(fresh);
          })
          .catch(() => {});
      },
      onPasswordResetIncoming: (reqObj) => {
        if (!reqObj?.id) return;
        setPasswordResetRequests((prev) => {
          const filtered = prev.filter((r) => r && r.id !== reqObj.id);
          return [reqObj, ...filtered];
        });
        playAdminOrderSound();
        showToast(
          `🔑 Ajuan Lupa Password masuk: @${reqObj.username} (${reqObj.accountName})! Cek Seller Toko -> Reset Password.`,
          'fa-key text-warning',
          'info'
        );
        sendAdminDeviceNotification(
          'Permintaan Reset Password — ChaizAdmin',
          `@${reqObj.username} (${reqObj.accountName}) mengajukan bantuan reset password.`,
          'sellers'
        );
      },
      onPasswordResetUpdated: () => {
        syncPasswordResetRequestsFromCloud(adminSession?.token || '')
          .then((list) => {
            if (Array.isArray(list)) setPasswordResetRequests(list);
          })
          .catch(() => setPasswordResetRequests(getLocalPasswordResetRequests()));
      },
      onWaBotStatus: (payload) => {
        if (!payload) return;
        const st = payload.state;
        if (st && typeof st === 'object') {
          if (prevWaBotStatusRef.current !== 'connected' && st.status === 'connected') {
            playUserSuccessSound();
            showToast(
              '✅ Bot WhatsApp tersambung! Status: Aktif 24 Jam (Struk Otomatis menyala).',
              'fa-circle-check text-success',
              'success'
            );
          }
          prevWaBotStatusRef.current = st.status || 'offline';
          setWaBotState(st);
        }
        if (Array.isArray(payload.outbox)) {
          setWaBotOutbox(payload.outbox);
        }
      },
      onProductsUpdated: (cloudProducts) => {
        if (Array.isArray(cloudProducts) && cloudProducts.length > 0) {
          syncProductsFromCloud({ force: false })
            .then((res) => {
              if (Array.isArray(res?.products)) setProductsList(res.products);
            })
            .catch(() => {});
        }
      }
    });

    return () => {
      if (unsubscribeSocket) unsubscribeSocket();
      window.removeEventListener('chaiz_server_status', handleServerStatus);
      if (unsubscribeAllTrx) unsubscribeAllTrx();
      if (unsubscribeUsers) unsubscribeUsers();
      if (unsubscribeSellers) unsubscribeSellers();
      if (unsubscribeSellerWithdrawals) unsubscribeSellerWithdrawals();
      if (unsubscribePasswordResets) unsubscribePasswordResets();
      if (unsubscribeWaBotFirebase) unsubscribeWaBotFirebase();
      if (unsubscribeVouchers) unsubscribeVouchers();
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('chaiz_trx_updated', handleCustomTrx);
      window.removeEventListener('chaiz_admin_deposits_updated', handleDepositUpdatedEvent);
      if (unsubscribeDeposits) unsubscribeDeposits();
      if (bc) bc.close();
      clearInterval(interval);
      clearInterval(cloudPollInterval);
    };
  }, [isAdminLoggedIn]);

  // Auto-reconcile: jika ada pesanan masuk yang memakai voucher tetapi voucher di gudang belum bertanda hangus, otomatis hanguskan
  useEffect(() => {
    if (!Array.isArray(ordersList) || ordersList.length === 0) return;
    const currentVouchers = getStoredVouchers();
    if (!currentVouchers.length) return;

    const toBurn = [];
    for (const order of ordersList) {
      if (!order || order.status === 'rejected') continue;
      const vInfo = parseOrderVoucherInfo(order);
      if (!vInfo.hasVoucher || !vInfo.code) continue;

      const match = currentVouchers.find((v) => v.code === vInfo.code && !v.isUsed);
      if (!match) continue;

      const orderTs = new Date(order.createdAt || 0).getTime();
      const voucherTs = new Date(match.createdAt || 0).getTime();
      if (!orderTs || !voucherTs || orderTs >= voucherTs - 5000) {
        toBurn.push({
          code: match.code,
          usedBy: order.customerEmail && order.customerEmail !== '-' ? order.customerEmail : (order.customerName || 'Pelanggan'),
          usedOrder: order.id || ''
        });
      }
    }

    if (toBurn.length > 0) {
      Promise.all(toBurn.map((b) => markVoucherAsUsed(b.code, b.usedBy, b.usedOrder)))
        .then(() => {
          setVouchersList(getStoredVouchers());
        })
        .catch(() => {});
    }
  }, [ordersList]);

  // Sinkronkan data berat (aktivitas/kunjungan/backup/voucher) hanya saat tab terkait dibuka
  useEffect(() => {
    if (!isAdminLoggedIn) return;
    if (activeAdminTab === 'dashboard') {
      syncPermanentVisitsFromCloud()
        .then((visits) => {
          if (Array.isArray(visits) && visits.length > 0) setPermanentVisits(visits);
        })
        .catch(() => {});
    } else if (activeAdminTab === 'activity') {
      syncActivityLogsFromCloud(40)
        .then((acts) => {
          if (Array.isArray(acts) && acts.length > 0) setActivityLogs(acts);
        })
        .catch(() => {});
      syncPermanentVisitsFromCloud()
        .then((visits) => {
          if (Array.isArray(visits) && visits.length > 0) setPermanentVisits(visits);
        })
        .catch(() => {});
    } else if (activeAdminTab === 'users' || activeAdminTab === 'analytics') {
      syncPermanentVisitsFromCloud()
        .then((visits) => {
          if (Array.isArray(visits) && visits.length > 0) setPermanentVisits(visits);
        })
        .catch(() => {});
    } else if (activeAdminTab === 'vouchers') {
      syncVouchersFromCloud()
        .then((fresh) => {
          if (Array.isArray(fresh)) setVouchersList(fresh);
        })
        .catch(() => {});
    } else if (activeAdminTab === 'backup') {
      syncBackupsFromCloud()
        .then((fresh) => {
          if (Array.isArray(fresh)) setBackupsList(fresh);
        })
        .catch(() => {});
    } else if (activeAdminTab === 'wa_bot') {
      if (adminSession?.token) {
        fetchWaBotStatusViaSql(adminSession.token).then((res) => {
          if (res?.success && res?.data?.state) {
            prevWaBotStatusRef.current = res.data.state.status || 'offline';
            setWaBotState(res.data.state);
            if (Array.isArray(res.data.outbox)) setWaBotOutbox(res.data.outbox);
            if (res.data.paymentConfig) setWaPaymentConfig(res.data.paymentConfig);
            if (res.data.aiConfig) setWaAiConfig(res.data.aiConfig);
          }
        });
      }
    } else if (activeAdminTab === 'gateway') {
      if (adminSession?.token) {
        setIsLoadingGateway(true);
        fetchGatewaySessionsViaSql(adminSession.token, 50)
          .then((res) => {
            if (res?.success && res?.data) {
              if (res.data.config) setGatewayConfig(res.data.config);
              if (Array.isArray(res.data.sessions)) setGatewaySessions(res.data.sessions);
              if (Array.isArray(res.data.logs)) setGatewayLogs(res.data.logs);
            }
          })
          .finally(() => setIsLoadingGateway(false));
      }
    } else if (activeAdminTab === 'orders') {
      syncTransactionsFromCloud()
        .then((fresh) => {
          if (Array.isArray(fresh)) {
            fresh.forEach((o) => o && knownOrderIdsRef.current.add(o.id));
            setOrdersList(fresh);
          }
        })
        .catch(() => {});
    } else if (activeAdminTab === 'gudang') {
      syncProductsFromCloud({ force: true })
        .then((res) => {
          if (Array.isArray(res?.products)) setProductsList(res.products);
        })
        .catch(() => {});
    } else if (activeAdminTab === 'chat') {
      refreshChatThreads();
    } else if (activeAdminTab === 'deposits' || activeAdminTab === 'sellers') {
      syncDepositsFromCloud()
        .then((fresh) => {
          if (Array.isArray(fresh)) setDepositsList(fresh);
        })
        .catch(() => {});
      syncRegisteredUsersFromCloud({ includeVisits: false })
        .then((fresh) => {
          if (Array.isArray(fresh)) setRegisteredUsers(fresh);
        })
        .catch(() => {});
      syncSellerStoresFromCloud()
        .then(() => {
          setSellerStoresList(getAllRegisteredStoresList());
          setAllSellerStoresList(getAllStoresForAdminList());
          setAllSellerProductsList(getAllSellerProductsLocal());
        })
        .catch(() => {});
      syncSellerWithdrawalsFromCloud()
        .then((wds) => {
          if (Array.isArray(wds)) setSellerWithdrawalsList(wds);
        })
        .catch(() => {});
    }
  }, [activeAdminTab, isAdminLoggedIn]);

  // Polling cepat 2 detik saat menunggu QR / pairing, dan 5 detik saat tab Login WhatsApp terbuka
  useEffect(() => {
    if (!isAdminLoggedIn || !adminSession?.token) return undefined;
    if (activeAdminTab !== 'wa_bot') return undefined;
    const pollMs =
      waBotState.status === 'connecting' || waBotState.status === 'waiting_qr' ? 2000 : 5000;

    const timer = setInterval(() => {
      fetchWaBotStatusViaSql(adminSession.token)
        .then((res) => {
          if (!res?.success || !res?.data?.state) return;
          const nextSt = res.data.state;
          if (prevWaBotStatusRef.current !== 'connected' && nextSt.status === 'connected') {
            playUserSuccessSound();
            showToast(
              '✅ Bot WhatsApp tersambung! Status: Aktif 24 Jam (Struk Otomatis menyala).',
              'fa-circle-check text-success',
              'success'
            );
          }
          prevWaBotStatusRef.current = nextSt.status || 'offline';
          setWaBotState(nextSt);
          if (Array.isArray(res.data.outbox)) setWaBotOutbox(res.data.outbox);
          if (res.data.paymentConfig) setWaPaymentConfig(res.data.paymentConfig);
          if (res.data.aiConfig) setWaAiConfig(res.data.aiConfig);
        })
        .catch(() => {});
    }, pollMs);

    return () => clearInterval(timer);
  }, [activeAdminTab, isAdminLoggedIn, adminSession?.token, waBotState.status]);

  // Sinkronkan pulse pesanan tiap 4 detik (70 byte) saat melihat Pesanan Masuk / Dashboard + saat app dibuka ulang
  useEffect(() => {
    if (!isAdminLoggedIn) return undefined;
    if (activeAdminTab !== 'orders' && activeAdminTab !== 'dashboard') return undefined;

    const runOrderPulseCheck = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkOrdersPulseAndSync()
        .then((res) => {
          if (res?.changed && Array.isArray(res.list)) {
            res.list.forEach((o) => o && knownOrderIdsRef.current.add(o.id));
            setOrdersList(res.list);
          }
        })
        .catch(() => {});
    };

    const timer = setInterval(runOrderPulseCheck, 4000);
    window.addEventListener('focus', runOrderPulseCheck);
    document.addEventListener('visibilitychange', runOrderPulseCheck);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', runOrderPulseCheck);
      document.removeEventListener('visibilitychange', runOrderPulseCheck);
    };
  }, [activeAdminTab, isAdminLoggedIn]);

  // Sinkronkan stok Gudang setiap 6 detik selagi Admin melihat tab Gudang Akun (agar Laptop & HP selalu serempak)
  useEffect(() => {
    if (!isAdminLoggedIn || activeAdminTab !== 'gudang') return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      syncProductsFromCloud({ force: true })
        .then((res) => {
          if (Array.isArray(res?.products)) setProductsList(res.products);
        })
        .catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
  }, [activeAdminTab, isAdminLoggedIn]);

  // Sinkronkan toko seller & status Bot WA segera setelah admin masuk/terautentikasi
  useEffect(() => {
    if (!adminSession) return;
    if (adminSession.token) {
      fetchWaBotStatusViaSql(adminSession.token)
        .then((res) => {
          if (res?.success && res?.data?.state) {
            prevWaBotStatusRef.current = res.data.state.status || 'offline';
            setWaBotState(res.data.state);
            if (Array.isArray(res.data.outbox)) setWaBotOutbox(res.data.outbox);
            if (res.data.paymentConfig) setWaPaymentConfig(res.data.paymentConfig);
            if (res.data.aiConfig) setWaAiConfig(res.data.aiConfig);
          }
        })
        .catch(() => {});
    }
    syncSellerStoresFromCloud()
      .then(() => {
        setSellerStoresList(getAllRegisteredStoresList());
        setAllSellerStoresList(getAllStoresForAdminList());
        setAllSellerProductsList(getAllSellerProductsLocal());
      })
      .catch(() => {});
    syncSellerWithdrawalsFromCloud()
      .then((wds) => {
        if (Array.isArray(wds)) setSellerWithdrawalsList(wds);
      })
      .catch(() => {});
  }, [adminSession]);

  // Subscribe to real-time product database & stock changes
  useEffect(() => {
    const unsub = subscribeToProductChanges((updatedProducts) => {
      setProductsList(updatedProducts);
      setSelectedProductForRestock((prev) => {
        if (!prev) return null;
        return updatedProducts.find((p) => p.id === prev.id) || prev;
      });
      setSelectedProductForViewRestock((prev) => {
        if (!prev) return null;
        return updatedProducts.find((p) => p.id === prev.id) || prev;
      });
    });
    return unsub;
  }, []);

  // Gudang Stats Summary
  const gudangStats = useMemo(() => {
    let totalStock = 0;
    let totalAccounts = 0;
    let lowStockCount = 0;
    const safeProducts = Array.isArray(productsList) ? productsList.filter(Boolean) : [];
    safeProducts.forEach((p) => {
      if (!p) return;
      const s = typeof p.stock === 'number' ? p.stock : 0;
      totalStock += s;
      totalAccounts += Array.isArray(p.accounts) ? p.accounts.length : 0;
      if (s <= 3) lowStockCount++;
    });
    return {
      totalProducts: safeProducts.length,
      totalStock,
      totalAccounts,
      lowStockCount
    };
  }, [productsList]);

  // Filtered Gudang Products List (Top Up tampil saat filter 'topup' / Restock Top Up / atau saat mencari nama item Top Up)
  const filteredGudangProducts = useMemo(() => {
    const safeProducts = Array.isArray(productsList) ? productsList.filter(Boolean) : [];
    const q = (gudangSearch || '').trim().toLowerCase();
    return safeProducts.filter((prod) => {
      if (!prod) return false;
      const isTopUpItem = Boolean(prod.isTopUpService || String(prod.category || '').toLowerCase() === 'topup');
      let matchCat = true;
      if (gudangCategory === 'topup') {
        matchCat = isTopUpItem;
      } else if (gudangCategory === 'low') {
        matchCat = (prod.stock || 0) <= 5;
      } else if (gudangCategory === 'all') {
        matchCat = q ? true : !isTopUpItem;
      } else {
        matchCat = prod.category === gudangCategory;
      }

      const pName = String(prod.name || '').toLowerCase();
      const pCat = String(prod.categoryLabel || prod.category || '').toLowerCase();
      const pBadge = String(prod.badge || '').toLowerCase();
      const matchSearch =
        !q ||
        pName.includes(q) ||
        pCat.includes(q) ||
        pBadge.includes(q);

      return matchCat && matchSearch;
    });
  }, [productsList, gudangCategory, gudangSearch]);

  const handleDeleteCustomProduct = (product) => {
    if (!product?.id || !product.isCustomProduct) return;
    if (!window.confirm(`Hapus produk "${product.name}" dari Gudang dan Storefront?`)) return;
    try {
      deleteCustomProductFromDatabase(product.id);
      setOpenCardMenuProductId(null);
      showToast(`🗑️ Produk "${product.name}" dihapus dari Gudang & Katalog.`, 'fa-trash-can', 'info');
    } catch (err) {
      showToast(err?.message || 'Gagal menghapus produk.', 'fa-circle-xmark', 'error');
    }
  };

  // Helper menentukan durasi awal berdasarkan paket produk (mis. CapCut 7 Hari / 1 Bulan)
  const resolveDefaultDurationForProduct = (product) => {
    const firstDur = Array.isArray(product?.durations) && product.durations[0]?.name ? product.durations[0].name : '';
    const parsed = parseDurationSpec(firstDur);
    if (parsed) {
      return { value: String(parsed.durationValue), unit: parsed.durationUnit };
    }
    return { value: '1', unit: 'bulan' };
  };

  // Gudang Actions Handlers
  const handleOpenRestockModal = (product) => {
    const defDur = resolveDefaultDurationForProduct(product);
    setSelectedProductForRestock(product);
    setOpenCardMenuProductId(null);
    setRestockMode('account');
    setNewAccEmail('');
    setNewAccPassword('');
    setNewAccUsername('');
    setNewAccPin('');
    setNewAccNote('');
    setNewAccDurationVal(defDur.value);
    setNewAccDurationUnit(defDur.unit);
    setShowNewAccPassword(false);
    setManualStockInput(String(product.stock || 0));
  };

  const handleOpenViewRestockModal = (product) => {
    setSelectedProductForViewRestock(product);
    setViewRestockDurationFilter('all');
    setOpenCardMenuProductId(null);
    setOpenVaultRowMenuId(null);
    setEditingVaultAccount(null);
    setShowEditAccPassword(false);
  };

  const handleToggleVaultPassword = (accId) => {
    setVisibleVaultPasswords((prev) => ({
      ...prev,
      [accId]: !prev[accId]
    }));
  };

  const handleCopyCredential = (acc) => {
    const parts = [];
    if (acc.email) parts.push(`Email: ${acc.email}`);
    if (acc.username) parts.push(`User: ${acc.username}`);
    if (acc.password) parts.push(`Password: ${acc.password}`);
    if (acc.pin) parts.push(`PIN: ${acc.pin}`);
    if (acc.durationLabel) parts.push(`Durasi: ${acc.durationLabel}`);
    if (acc.note) parts.push(`Catatan: ${acc.note}`);
    const text = parts.join('\n');
    navigator.clipboard?.writeText(text);
    setCopiedAccId(acc.id);
    showToast('Kredensial akun berhasil disalin ke clipboard!', 'fa-copy', 'info');
    setTimeout(() => setCopiedAccId(null), 2000);
  };

  const notifyCloudSyncOutcome = async (cloudSyncPromise, successMsg, offlineMsg) => {
    try {
      const syncRes = await cloudSyncPromise;
      if (syncRes && syncRes.ok === false) {
        showToast(offlineMsg, 'fa-triangle-exclamation text-warning', 'warning');
      } else {
        showToast(successMsg, 'fa-circle-check', 'success');
      }
    } catch {
      showToast(offlineMsg, 'fa-triangle-exclamation text-warning', 'warning');
    }
  };

  const handleAddAccountSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProductForRestock) return;
    if ((!newAccEmail.trim() && !newAccUsername.trim()) || (!newAccPassword.trim() && !newAccPin.trim())) {
      showToast('Isi minimal Email/User dan Password/PIN akun!', 'fa-triangle-exclamation', 'warning');
      return;
    }

    const durNum = parseInt(newAccDurationVal, 10);
    if (isNaN(durNum) || durNum <= 0) {
      showToast('Masukkan angka durasi yang valid (minimal 1)!', 'fa-triangle-exclamation', 'warning');
      return;
    }

    try {
      const targetProd = selectedProductForRestock;
      const res = addAccountToProduct(targetProd.id, {
        email: newAccEmail.trim(),
        password: newAccPassword.trim(),
        username: newAccUsername.trim(),
        pin: newAccPin.trim(),
        note: newAccNote.trim(),
        durationValue: durNum,
        durationUnit: newAccDurationUnit
      });

      const ident = newAccEmail.trim() || newAccUsername.trim();
      const durText = res.addedAccount?.durationLabel || `${durNum} ${newAccDurationUnit}`;

      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'RESTOCK_ACCOUNT',
        `Menambahkan 1 akun (${durText}) ke Gudang ${targetProd.name}: ${ident} (Stok jadi ${res.newStock})`
      );

      setNewAccEmail('');
      setNewAccPassword('');
      setNewAccUsername('');
      setNewAccPin('');
      setNewAccNote('');
      setManualStockInput(String(res.newStock));
      setSelectedProductForRestock(null);

      await notifyCloudSyncOutcome(
        res.cloudSyncPromise,
        `✅ Restock ${targetProd.name} (${durText}) berhasil & tersinkron ke Cloud (Laptop & HP)! Stok: ${res.newStock} Akun.`,
        `⚠️ Restock ${targetProd.name} tersimpan di perangkat ini (Stok: ${res.newStock}), tapi gagal upload ke Cloud. Klik Sync Gudang saat online!`
      );
    } catch (err) {
      showToast(err.message || 'Gagal menambahkan akun', 'fa-circle-xmark', 'error');
    }
  };

  const handleOpenEditVaultAccount = (acc) => {
    const parsed =
      acc?.durationValue && acc?.durationUnit
        ? { durationValue: acc.durationValue, durationUnit: acc.durationUnit }
        : parseDurationSpec(acc?.durationLabel || '');
    setEditingVaultAccount({
      id: acc.id,
      email: acc.email || '',
      password: acc.password || '',
      username: acc.username || '',
      pin: acc.pin || '',
      note: acc.note || '',
      durationValue: parsed ? String(parsed.durationValue) : '1',
      durationUnit: parsed ? parsed.durationUnit : 'bulan'
    });
    setOpenVaultRowMenuId(null);
    setShowEditAccPassword(false);
  };

  const handleSaveEditVaultAccount = (e) => {
    e.preventDefault();
    const targetProduct = selectedProductForViewRestock || selectedProductForRestock;
    if (!targetProduct || !editingVaultAccount) return;

    const durNum = parseInt(editingVaultAccount.durationValue, 10);
    if (isNaN(durNum) || durNum <= 0) {
      showToast('Masukkan angka durasi yang valid (minimal 1)!', 'fa-triangle-exclamation', 'warning');
      return;
    }

    try {
      const res = updateAccountInProduct(targetProduct.id, editingVaultAccount.id, {
        email: editingVaultAccount.email,
        password: editingVaultAccount.password,
        username: editingVaultAccount.username,
        pin: editingVaultAccount.pin,
        note: editingVaultAccount.note,
        durationValue: durNum,
        durationUnit: editingVaultAccount.durationUnit
      });

      if (selectedProductForViewRestock?.id === targetProduct.id) {
        setSelectedProductForViewRestock(res.product);
      }
      if (selectedProductForRestock?.id === targetProduct.id) {
        setSelectedProductForRestock(res.product);
      }

      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'RESTOCK_ACCOUNT',
        `Mengubah data restock ${targetProduct.name} (${res.updatedAccount?.durationLabel || ''})`
      );
      setEditingVaultAccount(null);
      notifyCloudSyncOutcome(
        res.cloudSyncPromise,
        '✅ Data restock berhasil diperbarui & tersinkron ke Cloud!',
        '⚠️ Perubahan tersimpan lokal, gagal sinkron ke Cloud. Klik Sync Gudang saat online!'
      );
    } catch (err) {
      showToast(err.message || 'Gagal memperbarui akun restock', 'fa-circle-xmark', 'error');
    }
  };

  const handleDeleteAccount = (accId, accLabel, explicitProduct = null) => {
    const targetProduct = explicitProduct || selectedProductForViewRestock || selectedProductForRestock;
    if (!targetProduct) return;
    if (!window.confirm(`Yakin ingin menghapus akun "${accLabel || 'ini'}" dari vault gudang? Stok produk akan otomatis berkurang 1.`)) {
      return;
    }

    try {
      const res = deleteAccountFromProduct(targetProduct.id, accId);
      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'RESTOCK_ACCOUNT',
        `Menghapus akun ${accLabel || accId} dari Gudang ${targetProduct.name} (Sisa stok ${res.newStock})`
      );
      if (selectedProductForViewRestock?.id === targetProduct.id) {
        setSelectedProductForViewRestock(res.product);
      }
      setManualStockInput(String(res.newStock));
      notifyCloudSyncOutcome(
        res.cloudSyncPromise,
        `Akun dihapus dari vault & tersinkron ke Cloud. Sisa stok: ${res.newStock}`,
        `⚠️ Akun dihapus lokal (Sisa stok: ${res.newStock}), gagal sync Cloud!`
      );
    } catch (err) {
      showToast(err.message || 'Gagal menghapus akun', 'fa-circle-xmark', 'error');
    }
  };

  /**
   * Shared form fields helper for both Tambah Restock & Edit Restock
   * (Email, Password, User, PIN, Durasi [number + Hari/Bulan/Tahun], Catatan)
   */
  const renderVaultCredentialFields = ({
    idPrefix,
    values,
    onChangeField,
    showPassword,
    onTogglePassword,
    durPresets = []
  }) => (
    <>
      {durPresets.length > 0 && (
        <div className="restock-dur-presets-row">
          <span className="restock-presets-lbl">Kategori Paket Produk:</span>
          <div className="restock-presets-pills">
            {durPresets.map((p, i) => {
              const isActivePreset =
                String(values.durationValue) === p.value && values.durationUnit === p.unit;
              return (
                <button
                  key={`${p.label}-${i}`}
                  type="button"
                  className={`restock-preset-chip ${isActivePreset ? 'active' : ''}`}
                  onClick={() => {
                    onChangeField('durationValue', p.value);
                    onChangeField('durationUnit', p.unit);
                  }}
                >
                  <i className="fa-regular fa-clock"></i> {p.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="add-acc-grid">
        <div className="admin-form-group">
          <label htmlFor={`${idPrefix}Email`}>
            <i className="fa-solid fa-envelope text-cyan"></i> Email Akun
          </label>
          <input
            id={`${idPrefix}Email`}
            type="text"
            className="admin-text-input"
            placeholder="contoh: capcut.vip@gmail.com"
            value={values.email}
            onChange={(e) => onChangeField('email', e.target.value)}
            autoFocus={idPrefix === 'newAcc'}
          />
        </div>

        <div className="admin-form-group">
          <label htmlFor={`${idPrefix}Password`}>
            <i className="fa-solid fa-lock text-warning"></i> Password Akun
          </label>
          <div className="password-input-wrapper">
            <input
              id={`${idPrefix}Password`}
              type={showPassword ? 'text' : 'password'}
              className="admin-text-input"
              placeholder="Ketik password akun..."
              value={values.password}
              onChange={(e) => onChangeField('password', e.target.value)}
            />
            <button
              type="button"
              className="btn-toggle-eye"
              onClick={onTogglePassword}
              title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
            >
              <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
            </button>
          </div>
        </div>

        <div className="admin-form-group">
          <label htmlFor={`${idPrefix}Username`}>
            <i className="fa-solid fa-user text-emerald"></i> User / Profil
          </label>
          <input
            id={`${idPrefix}Username`}
            type="text"
            className="admin-text-input"
            placeholder="contoh: Profil 1 / @username"
            value={values.username}
            onChange={(e) => onChangeField('username', e.target.value)}
          />
        </div>

        <div className="admin-form-group">
          <label htmlFor={`${idPrefix}Pin`}>
            <i className="fa-solid fa-key text-cyan"></i> PIN Profil / Kode
          </label>
          <input
            id={`${idPrefix}Pin`}
            type="text"
            className="admin-text-input"
            placeholder="contoh: 1234"
            value={values.pin}
            onChange={(e) => onChangeField('pin', e.target.value)}
          />
        </div>
      </div>

      <div className="admin-form-group restock-duration-group" style={{ marginTop: '12px' }}>
        <label htmlFor={`${idPrefix}DurationVal`}>
          <i className="fa-solid fa-clock text-warning"></i> Durasi Akun <span className="text-danger">*</span>
        </label>
        <div className="restock-duration-builder">
          <input
            id={`${idPrefix}DurationVal`}
            type="number"
            min="1"
            max="999"
            className="admin-text-input restock-duration-number"
            placeholder="1"
            value={values.durationValue}
            onChange={(e) => onChangeField('durationValue', e.target.value)}
            required
          />
          <div className="restock-duration-units" role="group" aria-label="Pilih satuan durasi">
            {[
              { id: 'hari', label: 'Hari' },
              { id: 'bulan', label: 'Bulan' },
              { id: 'tahun', label: 'Tahun' }
            ].map((u) => (
              <button
                key={u.id}
                type="button"
                className={`restock-unit-btn ${values.durationUnit === u.id ? 'active' : ''}`}
                onClick={() => onChangeField('durationUnit', u.id)}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>
        <small className="form-hint">
          Preview durasi terpilih:{' '}
          <strong>
            {Math.max(1, parseInt(values.durationValue, 10) || 1)}{' '}
            {values.durationUnit === 'hari' ? 'Hari' : values.durationUnit === 'tahun' ? 'Tahun' : 'Bulan'}
          </strong>
        </small>
      </div>

      <div className="admin-form-group" style={{ marginTop: '10px' }}>
        <label htmlFor={`${idPrefix}Note`}>
          <i className="fa-solid fa-note-sticky text-muted"></i> Catatan Tambahan (Opsional)
        </label>
        <input
          id={`${idPrefix}Note`}
          type="text"
          className="admin-text-input"
          placeholder="contoh: Akun Privat / Login via Browser"
          value={values.note}
          onChange={(e) => onChangeField('note', e.target.value)}
        />
      </div>
    </>
  );

  const handleConfirmManuality = async (e) => {
    e.preventDefault();
    if (!selectedProductForRestock) return;
    const val = parseInt(manualStockInput, 10);
    if (isNaN(val) || val < 0) {
      showToast('Masukkan jumlah stok yang valid (angka minimal 0)!', 'fa-triangle-exclamation', 'warning');
      return;
    }

    try {
      const targetProd = selectedProductForRestock;
      const res = updateStockManuality(targetProd.id, val);
      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'RESTOCK_MANUAL',
        `Restock Manual: Stok ${targetProd.name} diubah menjadi ${val} akun (User pembeli langsung melihat stok baru)`
      );
      setSelectedProductForRestock(res.product);
      await notifyCloudSyncOutcome(
        res.cloudSyncPromise,
        `Stok ${targetProd.name} berhasil diubah jadi ${val} akun & tersinkron ke Cloud!`,
        `⚠️ Stok ${targetProd.name} diubah ke ${val} di perangkat ini, tapi gagal sync ke Cloud!`
      );
    } catch (err) {
      showToast(err.message || 'Gagal mengubah stok manual', 'fa-circle-xmark', 'error');
    }
  };

  const handleSetProductDeliveryMode = (product, mode, e) => {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    if (!product || !product.id) return;
    const nextMode = mode === 'instant' ? 'instant' : 'manual';
    try {
      const res = updateProductDeliveryMode(product.id, nextMode);
      setSelectedProductForRestock((prev) =>
        prev && prev.id === product.id ? res.product : prev
      );
      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'DELIVERY_MODE',
        `Mode pengiriman ${product.name} diubah ke ${nextMode === 'instant' ? 'INSTANT (Otomatis)' : 'MANUAL'}`
      );
      const vaultCount = Array.isArray(res.product?.accounts) ? res.product.accounts.length : 0;
      if (nextMode === 'instant' && vaultCount === 0) {
        showToast(
          `⚡ ${product.name} diatur ke INSTANT! Catatan: Isi Akun Vault dulu agar bisa terkirim otomatis saat dibeli.`,
          'fa-bolt text-warning',
          'info'
        );
      } else {
        showToast(
          nextMode === 'instant'
            ? `⚡ ${product.name} diset ke INSTANT (${vaultCount} akun Vault siap kirim otomatis!)`
            : `🛠️ ${product.name} diset ke MANUAL (pesanan dikirim manual oleh Admin).`,
          nextMode === 'instant' ? 'fa-bolt text-success' : 'fa-hand',
          'success'
        );
      }
    } catch (err) {
      showToast(err.message || 'Gagal mengubah mode pengiriman produk', 'fa-circle-xmark', 'error');
    }
  };

  const handleEnableAdminDeviceNotifications = async () => {
    const res = await requestAppNotificationPermission();
    if (res === 'granted') {
      await sendAdminDeviceNotification(
        'Notifikasi & Badge ChaizAdmin Aktif!',
        'Pesanan masuk, deposit & chat akan tampil dengan lencana angka di ikon aplikasi HP Anda.',
        'orders'
      );
      showToast('🔔 Izin Notifikasi HP & Badge Lencana Ikon Aplikasi aktif!', 'fa-bell text-success', 'success');
    } else if (res === 'denied') {
      showToast('Izin notifikasi diblokir browser. Aktifkan di Pengaturan Situs HP/Chrome.', 'fa-triangle-exclamation', 'warning');
    } else {
      showToast('Browser tidak mendukung Notifikasi OS.', 'fa-circle-info', 'info');
    }
  };

  // Orders (Menu 4) Stats Summary & Filtered List (hanya pesanan resmi Admin, bukan Seller)
  const pendingOrdersCount = useMemo(() => {
    const safeOrders = Array.isArray(adminOrdersList) ? adminOrdersList.filter(Boolean) : [];
    return safeOrders.filter((o) => o && o.status === 'processing').length;
  }, [adminOrdersList]);

  const ordersStats = useMemo(() => {
    let totalRevenue = 0;
    let completedCount = 0;
    let processingCount = 0;
    let rejectedCount = 0;

    const safeOrders = Array.isArray(adminOrdersList) ? adminOrdersList.filter(Boolean) : [];
    safeOrders.forEach((o) => {
      if (!o) return;
      totalRevenue += Number(o.total) || 0;
      if (o.status === 'completed') completedCount++;
      if (o.status === 'processing') processingCount++;
      if (o.status === 'rejected') rejectedCount++;
    });

    return {
      total: safeOrders.length,
      processing: processingCount,
      completed: completedCount,
      rejected: rejectedCount,
      totalRevenue
    };
  }, [adminOrdersList]);

  const filteredOrders = useMemo(() => {
    const safeOrders = Array.isArray(adminOrdersList) ? adminOrdersList.filter(Boolean) : [];
    return safeOrders.filter((order) => {
      if (!order) return false;
      if (orderFilter === 'processing' && order.status !== 'processing') return false;
      if (orderFilter === 'completed' && order.status !== 'completed') return false;
      if (orderFilter === 'rejected' && order.status !== 'rejected') return false;

      const q = (orderSearch || '').trim().toLowerCase();
      if (!q) return true;

      const oId = String(order.id || '').toLowerCase();
      const cName = String(order.customerName || '').toLowerCase();
      const cMail = String(order.customerEmail || order.userEmail || order.email || '').toLowerCase();
      const cPhone = String(order.customerPhone || order.phone || order.wa || '').toLowerCase();
      const pName = String(order.productName || '').toLowerCase();

      return (
        oId.includes(q) ||
        cName.includes(q) ||
        cMail.includes(q) ||
        cPhone.includes(q) ||
        pName.includes(q)
      );
    });
  }, [adminOrdersList, orderFilter, orderSearch]);

  // Deposito (Menu 5) Stats Summary & Filtered List
  const pendingDepositsCount = useMemo(() => {
    const safeDeps = Array.isArray(depositsList) ? depositsList.filter(Boolean) : [];
    return safeDeps.filter((d) => d && d.status === 'pending').length;
  }, [depositsList]);

  const pendingSellersCount = useMemo(
    () => (allSellerStoresList || []).filter((s) => s && s.status === 'pending').length,
    [allSellerStoresList]
  );
  const pendingWithdrawalsCount = useMemo(
    () => (sellerWithdrawalsList || []).filter((w) => w && w.status === 'pending').length,
    [sellerWithdrawalsList]
  );
  const pendingPasswordResetsCount = useMemo(
    () => (passwordResetRequests || []).filter((r) => r && r.status === 'pending').length,
    [passwordResetRequests]
  );
  const pendingSellerAlertsTotal =
    pendingSellersCount + pendingWithdrawalsCount + pendingPasswordResetsCount;

  useEffect(() => {
    const totalBadge =
      (pendingOrdersCount || 0) +
      (pendingDepositsCount || 0) +
      (totalChatUnread || 0) +
      (pendingSellerAlertsTotal || 0);
    if (typeof window !== 'undefined') {
      window.__chaizAdminBadgeCount = totalBadge;
    }
    syncAppIconBadge(totalBadge, { baseTitle: 'ChaizAdmin Studio' });
  }, [pendingOrdersCount, pendingDepositsCount, totalChatUnread, pendingSellerAlertsTotal]);

  const depositsStats = useMemo(() => {
    let totalApprovedAmount = 0;
    let pendingCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;

    const safeDeps = Array.isArray(depositsList) ? depositsList.filter(Boolean) : [];
    safeDeps.forEach((d) => {
      if (!d) return;
      if (d.status === 'approved') {
        approvedCount++;
        totalApprovedAmount += Number(d.creditedAmount || d.amount) || 0;
      } else if (d.status === 'pending') {
        pendingCount++;
      } else if (d.status === 'rejected') {
        rejectedCount++;
      }
    });

    return {
      total: safeDeps.length,
      pendingCount,
      approvedCount,
      rejectedCount,
      totalApprovedAmount
    };
  }, [depositsList]);

  const filteredDepositsList = useMemo(() => {
    const safeDeps = Array.isArray(depositsList) ? depositsList.filter(Boolean) : [];
    return safeDeps.filter((dep) => {
      if (!dep) return false;
      if (depositFilter === 'pending' && dep.status !== 'pending') return false;
      if (depositFilter === 'approved' && dep.status !== 'approved') return false;
      if (depositFilter === 'rejected' && dep.status !== 'rejected') return false;

      const q = (depositSearch || '').trim().toLowerCase();
      if (!q) return true;

      const dId = String(dep.id || '').toLowerCase();
      const uName = String(dep.userName || '').toLowerCase();
      const uMail = String(dep.userEmail || '').toLowerCase();
      const uPhone = String(dep.userPhone || '').toLowerCase();

      return (
        dId.includes(q) ||
        uName.includes(q) ||
        uMail.includes(q) ||
        uPhone.includes(q)
      );
    });
  }, [depositsList, depositFilter, depositSearch]);

  const handleOpenCreditModal = (deposit) => {
    if (!deposit) return;
    setSelectedDepositForCredit(deposit);
    setCreditNominalInput(String(deposit.amount || ''));
  };

  const handleExecuteApproveDeposit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedDepositForCredit) return;

    const nominal = parseInt(creditNominalInput, 10);
    if (isNaN(nominal) || nominal < 1) {
      showToast('Masukkan jumlah nominal Dompet yang valid!', 'fa-triangle-exclamation', 'warning');
      return;
    }

    setIsProcessingDeposit(true);
    try {
      const res = await approveDeposit(
        selectedDepositForCredit.id,
        nominal,
        adminSession?.adminName || adminSession?.username || 'Admin ChaizStore'
      );

      if (res.success) {
        setDepositsList(getDeposits());
        setRegisteredUsers(getRegisteredUsers());
        playAdminOrderSound();
        showToast(
          `🎉 Berhasil! Saldo Dompet Rp ${nominal.toLocaleString('id-ID')} telah dikirim ke ${selectedDepositForCredit.userName}!`,
          'fa-circle-check text-success',
          'success'
        );
        setSelectedDepositForCredit(null);
      } else {
        showToast(res.message || 'Gagal memproses deposit', 'fa-circle-xmark', 'error');
      }
    } catch (err) {
      showToast(err.message || 'Terjadi kesalahan saat memproses deposit', 'fa-circle-xmark', 'error');
    } finally {
      setIsProcessingDeposit(false);
    }
  };

  const handleOpenRejectDepositModal = (deposit) => {
    if (!deposit) return;
    setSelectedDepositForReject(deposit);
    setDepositRejectReason('Bukti pembayaran tidak valid / dana belum masuk ke mutasi');
  };

  const handleExecuteRejectDeposit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedDepositForReject) return;

    setIsProcessingDeposit(true);
    try {
      const res = await rejectDeposit(
        selectedDepositForReject.id,
        depositRejectReason,
        adminSession?.adminName || adminSession?.username || 'Admin ChaizStore'
      );

      if (res.success) {
        setDepositsList(getDeposits());
        showToast(`Pengajuan deposit #${selectedDepositForReject.id.slice(-8)} berhasil ditolak.`, 'fa-circle-xmark', 'warning');
        setSelectedDepositForReject(null);
      } else {
        showToast(res.message || 'Gagal menolak deposit', 'fa-circle-xmark', 'error');
      }
    } catch (err) {
      showToast(err.message || 'Terjadi kesalahan saat menolak deposit', 'fa-circle-xmark', 'error');
    } finally {
      setIsProcessingDeposit(false);
    }
  };

  // Helper lookup toko seller berdasarkan userId atau email
  const sellerStoreByAccountMap = useMemo(() => {
    const byId = new Map();
    const byEmail = new Map();
    (Array.isArray(sellerStoresList) ? sellerStoresList : []).forEach((st) => {
      if (!st || !st.storeName) return;
      if (st.id) byId.set(String(st.id), st);
      if (st.ownerEmail) byEmail.set(String(st.ownerEmail).toLowerCase().trim(), st);
    });
    return { byId, byEmail };
  }, [sellerStoresList]);

  const findSellerStoreForDeposit = (dep) => {
    if (!dep) return null;
    if (dep.sellerStoreId && sellerStoreByAccountMap.byId.has(String(dep.sellerStoreId))) {
      return sellerStoreByAccountMap.byId.get(String(dep.sellerStoreId));
    }
    if (dep.userId && sellerStoreByAccountMap.byId.has(String(dep.userId))) {
      return sellerStoreByAccountMap.byId.get(String(dep.userId));
    }
    const email = String(dep.userEmail || '').toLowerCase().trim();
    if (email && sellerStoreByAccountMap.byEmail.has(email)) {
      return sellerStoreByAccountMap.byEmail.get(email);
    }
    return null;
  };

  const zeroBalanceSellersCount = useMemo(() => {
    return (Array.isArray(sellerStoresList) ? sellerStoresList : []).filter((st) => {
      if (!st) return false;
      const stEmail = String(st.ownerEmail || '').toLowerCase().trim();
      const matched = (registeredUsers || []).find(
        (u) =>
          (st.id && (u.id === st.id || u.userId === st.id)) ||
          (stEmail && u.email && String(u.email).toLowerCase().trim() === stEmail)
      );
      return (matched?.chaizMoney != null ? Number(matched.chaizMoney) || 0 : 0) === 0;
    }).length;
  }, [sellerStoresList, registeredUsers]);

  const handleExecutePaySellerSalary = async ({ sellerStore, userRecord, amount, salaryNote }) => {
    try {
      const res = await paySellerSalary({
        sellerStore,
        userRecord,
        amount,
        salaryNote,
        adminName: adminSession?.adminName || adminSession?.username || 'Admin ChaizStore'
      });

      if (res.success) {
        setDepositsList(getDeposits());
        setRegisteredUsers(getRegisteredUsers());
        setSellerStoresList(getAllRegisteredStoresList());
        setAllSellerStoresList(getAllStoresForAdminList());
        playAdminOrderSound();
        showToast(
          `💸 Gaji Seller Toko "${res.store?.storeName || 'Seller'}" Rp ${Number(amount).toLocaleString('id-ID')} berhasil masuk ke Dompet (Saldo baru: Rp ${Number(res.newBalance || 0).toLocaleString('id-ID')})!`,
          'fa-circle-check text-success',
          'success'
        );
        return true;
      }
      showToast(res.message || 'Gagal membayarkan gaji Seller Toko.', 'fa-triangle-exclamation', 'warning');
      return false;
    } catch (err) {
      showToast(err.message || 'Terjadi kesalahan saat membayar gaji Seller.', 'fa-circle-xmark', 'error');
      return false;
    }
  };

  useEffect(() => {
    if (!adminSession?.token) return;
    syncPasswordResetRequestsFromCloud(adminSession.token)
      .then((list) => {
        if (Array.isArray(list)) setPasswordResetRequests(list);
      })
      .catch(() => {});
  }, [adminSession?.token]);

  const handleExecuteAdminPasswordReset = async ({ request = null, user = null, tempPassword = '123456' }) => {
    const res = await executeAdminPasswordReset({
      adminToken: adminSession?.token || '',
      request,
      user,
      adminName: adminSession?.username || 'Admin ChaizStore',
      tempPassword
    });
    if (res?.success) {
      setPasswordResetRequests(getLocalPasswordResetRequests());
      setRegisteredUsers(getRegisteredUsers());
      playUserSuccessSound();
      showToast(
        `🔐 Password @${res.request?.username || request?.username || user?.username} di-reset ke ${res.tempPassword} & terkirim ke Seller!`,
        'fa-key text-success',
        'success'
      );
    } else {
      showToast(res?.message || 'Gagal mereset password akun.', 'fa-triangle-exclamation', 'warning');
    }
    return res;
  };

  const handleRejectAdminPasswordReset = async (requestId) => {
    const res = await rejectAdminPasswordReset({
      adminToken: adminSession?.token || '',
      requestId,
      reason: 'Pengajuan reset password ditolak Admin.'
    });
    if (res?.success) {
      setPasswordResetRequests(getLocalPasswordResetRequests());
      showToast('Pengajuan reset password ditolak.', 'fa-circle-xmark', 'warning');
    }
  };

  const handleReviewSellerStore = async (storeId, action, reason = '') => {
    const res = await reviewUserStore(
      storeId,
      action,
      reason,
      adminSession?.adminName || adminSession?.username || 'Admin ChaizStore'
    );
    if (res.success) {
      setSellerStoresList(getAllRegisteredStoresList());
      setAllSellerStoresList(getAllStoresForAdminList());
      setAllSellerProductsList(getAllSellerProductsLocal());
      playAdminOrderSound();
      const labelMap = {
        approve: `✅ Toko Seller "${res.store?.storeName}" disetujui & resmi aktif!`,
        reopen: `✅ Toko Seller "${res.store?.storeName}" dibuka kembali untuk berjualan!`,
        suspend: `⛔ Penjualan Toko "${res.store?.storeName}" diblokir sementara oleh Admin.`,
        review_hold: `🔎 Toko "${res.store?.storeName}" ditangguhkan sementara untuk ditinjau Admin.`,
        reject: `⚠️ Pendaftaran Toko "${res.store?.storeName}" ditolak.`
      };
      const isOkAction = action === 'approve' || action === 'reopen';
      showToast(
        labelMap[action] || labelMap.reject,
        isOkAction ? 'fa-circle-check text-success' : 'fa-shield-halved text-warning',
        isOkAction ? 'success' : 'warning'
      );
      return true;
    }
    showToast(res.message || 'Gagal memproses review toko seller.', 'fa-triangle-exclamation', 'error');
    return false;
  };

  const handleModerateSellerProduct = async (productId, action, note = '') => {
    const res = await adminModerateSellerProduct(productId, {
      action,
      note,
      adminToken: adminSession?.token || '',
      adminName: adminSession?.adminName || adminSession?.username || 'Admin ChaizStore'
    });
    if (res?.success) {
      setAllSellerProductsList(getAllSellerProductsLocal());
      const prodTitle = res.product?.name || 'Produk Seller';
      const toastMap = {
        block: `⛔ Produk "${prodTitle}" diblokir sementara oleh Admin.`,
        review: `🔎 Produk "${prodTitle}" ditandai Sedang Ditinjau Admin.`,
        activate: `✅ Produk "${prodTitle}" diaktifkan kembali untuk berjualan.`
      };
      showToast(
        toastMap[action] || `Status "${prodTitle}" diperbarui.`,
        action === 'activate' ? 'fa-circle-check text-success' : 'fa-shield-halved text-warning',
        action === 'activate' ? 'success' : 'warning'
      );
      return true;
    }
    showToast(res?.message || 'Gagal memoderasi produk seller.', 'fa-triangle-exclamation', 'error');
    return false;
  };

  const handleAdminDeleteSellerProduct = async (product) => {
    if (!product?.id) return false;
    const res = await adminDeleteSellerProduct(product.id, {
      adminToken: adminSession?.token || ''
    });
    if (res?.success) {
      setAllSellerProductsList(getAllSellerProductsLocal());
      showToast(`🗑️ Produk "${product.name}" berhasil dihapus permanen oleh Admin.`, 'fa-trash text-warning', 'warning');
      return true;
    }
    showToast(res?.message || 'Gagal menghapus produk seller.', 'fa-triangle-exclamation', 'error');
    return false;
  };

  const handleDeductSellerWallet = async ({ sellerStore, userRecord, amount, reason }) => {
    const res = await deductSellerWallet({
      sellerStore,
      userRecord,
      amount,
      reason,
      adminName: adminSession?.adminName || adminSession?.username || 'Admin ChaizStore'
    });
    if (res.success) {
      setRegisteredUsers(getRegisteredUsers());
      setSellerStoresList(getAllRegisteredStoresList());
      setAllSellerStoresList(getAllStoresForAdminList());
      showToast(
        `📉 Saldo Dompet "${res.store?.storeName}" dikurangi Rp ${Number(amount).toLocaleString('id-ID')} (Sisa saldo: Rp ${Number(res.newBalance || 0).toLocaleString('id-ID')}).`,
        'fa-wallet text-warning',
        'warning'
      );
      return true;
    }
    showToast(res.message || 'Gagal mengurangi saldo seller.', 'fa-triangle-exclamation', 'error');
    return false;
  };

  const handleAdminSubmitWithdrawal = async ({
    sellerStore,
    userRecord,
    amount,
    methodId,
    destinationNumber,
    destinationName,
    note
  }) => {
    const res = await submitSellerWithdrawal({
      sellerStore,
      userRecord,
      amount,
      methodId,
      destinationNumber,
      destinationName,
      note
    });
    if (res.success) {
      setSellerWithdrawalsList(getSellerWithdrawalsLocal());
      showToast(
        `🏦 Ajuan pencairan Rp ${Number(amount).toLocaleString('id-ID')} via ${res.withdrawal?.methodLabel} berhasil dibuat.`,
        'fa-money-bill-transfer text-cyan',
        'success'
      );
      return true;
    }
    showToast(res.message || 'Gagal mengajukan pencairan uang.', 'fa-triangle-exclamation', 'warning');
    return false;
  };

  const handleProcessSellerWithdrawal = async ({ withdrawalId, action, reason }) => {
    const res = await processSellerWithdrawal({
      withdrawalId,
      action,
      reason,
      adminName: adminSession?.adminName || adminSession?.username || 'Admin ChaizStore'
    });
    if (res.success) {
      setSellerWithdrawalsList(getSellerWithdrawalsLocal());
      setRegisteredUsers(getRegisteredUsers());
      setSellerStoresList(getAllRegisteredStoresList());
      setAllSellerStoresList(getAllStoresForAdminList());
      playAdminOrderSound();
      showToast(
        action === 'approve'
          ? `💸 Pencairan dana Rp ${Number(res.withdrawal?.amount || 0).toLocaleString('id-ID')} via ${res.withdrawal?.methodLabel} telah disetujui & saldo dipotong!`
          : `⚠️ Ajuan pencairan #${String(withdrawalId).slice(-8)} ditolak.`,
        action === 'approve' ? 'fa-circle-check text-success' : 'fa-circle-xmark text-warning',
        action === 'approve' ? 'success' : 'warning'
      );
      return true;
    }
    showToast(res.message || 'Gagal memproses pencairan uang.', 'fa-triangle-exclamation', 'error');
    return false;
  };

  const handleOpenFulfillModal = (order) => {
    if (!order) return;
    setSelectedOrderForFulfill(order);

    const prodName = String(order.productName || '').toLowerCase();
    const catName = String(order.productCategory || '').toLowerCase();

    // Auto-detect initial fulfillment mode based on product
    let initialMode = 'premium_account';
    if (
      prodName.includes('top up') ||
      prodName.includes('topup') ||
      catName.includes('top up') ||
      catName.includes('topup') ||
      catName.includes('game')
    ) {
      initialMode = 'topup';
    } else if (
      prodName.includes('key') ||
      prodName.includes('voucher') ||
      prodName.includes('voucer') ||
      prodName.includes('steam') ||
      catName.includes('key') ||
      catName.includes('voucher')
    ) {
      initialMode = 'voucher';
    } else {
      initialMode = 'premium_account';
    }
    setFulfillMode(initialMode);

    const customerMail =
      order.customerEmail && order.customerEmail !== '-'
        ? order.customerEmail
        : (order.userEmail && order.userEmail !== '-' ? order.userEmail : (order.email && order.email !== '-' ? order.email : ''));
    const customerPhone =
      order.customerPhone && order.customerPhone !== '-'
        ? order.customerPhone
        : (order.phone && order.phone !== '-' ? order.phone : (order.wa && order.wa !== '-' ? order.wa : ''));

    const initialAccount =
      order.credentials?.account || customerMail || order.customerUsername || '';

    setFulfillAccount(String(initialAccount || ''));
    setFulfillPassword(String(order.credentials?.password || ''));
    setFulfillUsername(String(order.credentials?.username || order.customerUsername || ''));
    setFulfillPin(String(order.credentials?.pin || ''));
    setFulfillProfile(String(order.credentials?.profile || ''));
    setFulfillDuration(String(order.productDuration || '1 Bulan'));
    setFulfillWarranty(String(order.warrantyPeriod || '30 Hari'));
    setFulfillCode(String(order.credentials?.code || ''));
    setFulfillCustomerPhone(String(customerPhone || ''));
    setCopyWaSuccess(false);

    setFulfillAdminNote(
      order.adminNote ||
        (initialMode === 'voucher'
          ? 'Kode Voucher / Key Original aktif & bergaransi resmi. Silakan segera aktivasi di akun Anda. Selamat menikmati!'
          : initialMode === 'topup'
          ? `Layanan Top Up untuk pesanan ${order.productName || 'Produk'} telah berhasil diproses ke akun Anda. Selamat bermain!`
          : `Layanan Akun ${order.productName || 'Premium'} sudah berhasil diproses dan diaktifkan. Garansi penuh ChaizStore aktif!`)
    );
    setShowFulfillPassword(false);
    setFulfillProofPhoto(null);
  };

  const handleAdminProofChange = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Harap pilih file foto bukti pengiriman (JPG / PNG / WEBP)', 'fa-triangle-exclamation', 'warning');
      e.target.value = '';
      return;
    }

    try {
      const compressedDataUrl = await compressImageFile(file, 900, 1200, 0.72);
      const sizeKb = ((compressedDataUrl?.length || file.size) * 0.75 / 1024).toFixed(1);
      setFulfillProofPhoto({
        file,
        name: file.name,
        size: `${sizeKb} KB`,
        dataUrl: compressedDataUrl
      });
      showToast('Foto bukti pengiriman admin berhasil diunggah!', 'fa-camera text-success', 'success');
    } catch {
      showToast('Gagal memproses foto bukti pengiriman', 'fa-triangle-exclamation', 'error');
    }
  };

  // Ceklis Hijau: Selesaikan pesanan langsung & kirim konfirmasi WhatsApp ke pelanggan
  const handleQuickCompleteOrder = async (order) => {
    if (!order) return;
    const cleanPhone = cleanPhoneNumber(order.customerPhone);
    const hasPhone = cleanPhone && cleanPhone.length >= 7;

    const confirmed = window.confirm(
      `Selesaikan Pesanan #${order.id} (${order.productName}) untuk ${order.customerName}?\n\n` +
      (hasPhone
        ? `WhatsApp konfirmasi selesai akan otomatis dibuka ke nomor pelanggan (${order.customerPhone}).`
        : `Pesanan akan ditandai selesai di sistem.`)
    );
    if (!confirmed) return;

    let waUrl = '';
    let waWindow = null;
    if (hasPhone) {
      const waMsg = [
        `Halo kak *${order.customerName || 'Pelanggan'}*! Salam dari *ChaizStore* ✨`,
        `Pesanan Anda dengan ID *#${order.id}* (*${order.productName}*) telah selesai diproses oleh Admin.`,
        ``,
        `📦 *STATUS PESANAN:* Telah Dikirim / Selesai ✅`,
        ``,
        `Terima kasih telah berbelanja di ChaizStore! Selamat menikmati layanannya 🙏✨`
      ].join('\n');
      waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(waMsg)}`;
      try {
        waWindow = window.open(waUrl, '_blank');
      } catch (e) {}
    }

    try {
      const fulfilled = await fulfillTransaction(
        order.id,
        order.credentials || {},
        order.adminNote || 'Pesanan Anda telah selesai diproses oleh Admin ChaizStore.',
        order
      );

      if (fulfilled?.alreadyProcessedOnOtherDevice) {
        setOrdersList((prev) =>
          prev.map((o) => (o.id === order.id ? { ...o, ...fulfilled, status: 'completed' } : o))
        );
        showToast(
          `ℹ️ Pesanan #${order.id} sudah selesai diproses di perangkat lain — status langsung disinkronkan!`,
          'fa-circle-info text-info',
          'info'
        );
        return;
      }

      try {
        const prodIdentifier = order.productId || order.productName;
        deductProductStock(prodIdentifier, order.qty || 1, order.customerEmail || null, order.id);
      } catch (e) {}

      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'ORDER_FULFILLED',
        `Menyelesaikan pesanan #${order.id} (${order.productName}) untuk ${order.customerName} (Ceklis cepat)`
      );

      setOrdersList((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, ...(fulfilled || {}), status: 'completed' } : o))
      );
      setProductsList(getDatabaseProducts());
      playUserSuccessSound();

      if (hasPhone) {
        if (!waWindow || waWindow.closed || typeof waWindow.closed === 'undefined') {
          window.open(waUrl, '_blank');
        }
        showToast(`Pesanan #${order.id} selesai & WhatsApp pelanggan dibuka!`, 'fa-circle-check text-success', 'success');
      } else {
        showToast(`Pesanan #${order.id} berhasil ditandai selesai di sistem!`, 'fa-circle-check', 'success');
      }
    } catch (err) {
      if (waWindow && !waWindow.closed) waWindow.close();
      showToast('Gagal memproses pesanan: ' + err.message, 'fa-circle-xmark', 'error');
    }
  };

  // X Merah: Proses ditolak
  const handleQuickRejectOrder = async (order) => {
    if (!order) return;
    const reasonInput = window.prompt(
      `Tolak Pesanan #${order.id} untuk ${order.customerName}?\n\nMasukkan alasan penolakan (akan ditampilkan kepada pembeli):`,
      'Bukti transfer tidak valid atau stok produk sedang habis'
    );
    if (reasonInput === null) return;

    try {
      const rejected = await rejectTransaction(order.id, reasonInput.trim() || 'Pesanan ditolak oleh admin', order);

      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'ORDER_REJECTED',
        `Menolak pesanan #${order.id} (${order.productName}) untuk ${order.customerName}. Alasan: ${reasonInput}`
      );

      setOrdersList((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, ...(rejected || {}), status: 'rejected' } : o))
      );

      showToast(`Pesanan #${order.id} berhasil ditolak. Pembeli dapat menghubungi admin via WA 0818-0973-0331.`, 'fa-circle-xmark', 'warning');
    } catch (err) {
      showToast('Gagal menolak pesanan: ' + err.message, 'fa-circle-xmark', 'error');
    }
  };

  const buildCurrentFulfillPayloadData = (order) => ({
    account: fulfillAccount,
    password: fulfillPassword,
    username: fulfillUsername,
    profile: fulfillProfile,
    pin: fulfillPin,
    duration: fulfillDuration,
    warranty: fulfillWarranty,
    code: fulfillCode,
    email:
      (order?.customerEmail && order.customerEmail !== '-' ? order.customerEmail : '') ||
      (order?.userEmail && order.userEmail !== '-' ? order.userEmail : '') ||
      (order?.email && order.email !== '-' ? order.email : ''),
    phone: fulfillCustomerPhone || order?.customerPhone || order?.phone || order?.wa,
    adminProofUrl: fulfillProofPhoto?.dataUrl || null
  });

  const buildCurrentWebNotaCaption = (order) =>
    formatWhatsAppWebNotaCaption(order, buildCurrentFulfillPayloadData(order));

  const buildCurrentAccountOnlyWaMessage = (order) =>
    formatWhatsAppAccountOnlyMessage(order, fulfillMode, buildCurrentFulfillPayloadData(order), fulfillAdminNote);

  const buildCurrentReceiptMeta = (order) =>
    buildInvoiceReceiptMeta(order, buildCurrentFulfillPayloadData(order));

  const handleDownloadInvoicePng = async (meta) => {
    if (!meta) return;
    try {
      const svgUrl = buildInvoiceReceiptSvgDataUrl(meta, invoiceLogoDataUrl);
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = svgUrl;
      });
      const outWidth = 1200;
      const ratio = img.naturalHeight && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1.05;
      const outHeight = Math.round(outWidth * ratio);
      const canvas = document.createElement('canvas');
      canvas.width = outWidth;
      canvas.height = outHeight;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, outWidth, outHeight);
      ctx.drawImage(img, 0, 0, outWidth, outHeight);
      const pngUrl = canvas.toDataURL('image/png');
      const safeOrderId = String(meta.orderId || 'ChaizStore').replace(/[^a-zA-Z0-9_-]/g, '');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `Surat_Nota_${safeOrderId || 'ChaizStore'}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast('Foto Surat Nota UMKM JB Chaizstore (PNG) berhasil diunduh!', 'fa-file-image', 'success');
    } catch (_) {
      showToast('Gagal mengonversi foto Surat Nota PNG.', 'fa-triangle-exclamation', 'warning');
    }
  };

  const handleFulfillSubmit = async (e, sendViaWhatsApp = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedOrderForFulfill || isFulfilling) return;

    // Validation based on mode
    if (fulfillMode === 'voucher') {
      if (!fulfillCode.trim()) {
        showToast('Harap masukkan Code Voucer yang akan dikirim!', 'fa-triangle-exclamation', 'warning');
        return;
      }
    } else if (fulfillMode === 'note_only') {
      if (!fulfillAdminNote.trim()) {
        showToast('Harap masukkan catatan yang akan dikirim!', 'fa-triangle-exclamation', 'warning');
        return;
      }
    } else if (fulfillMode === 'topup') {
      if (!fulfillAccount.trim() && !selectedOrderForFulfill.customerEmail) {
        showToast('Harap isi Nama Akun / Game ID!', 'fa-triangle-exclamation', 'warning');
        return;
      }
    } else {
      // premium_account
      if (!fulfillAccount.trim() && !fulfillPassword.trim() && !fulfillCode.trim()) {
        showToast('Harap isi Nama Akun atau Password!', 'fa-triangle-exclamation', 'warning');
        return;
      }
    }

    let cleanPhone = '';
    let waUrl = '';
    const canAutoBotTwoStepWa = sendViaWhatsApp && waBotState?.status === 'connected';

    if (sendViaWhatsApp) {
      let targetPhone = fulfillCustomerPhone || selectedOrderForFulfill.customerPhone;
      cleanPhone = cleanPhoneNumber(targetPhone);

      if (!cleanPhone || cleanPhone.length < 7) {
        const manualPhone = window.prompt(
          `Nomor WhatsApp untuk ${selectedOrderForFulfill.customerName || 'Pelanggan'} belum terisi atau kurang lengkap.\n\nSilakan masukkan nomor WhatsApp pelanggan (contoh: 08123456789):`,
          ''
        );
        if (!manualPhone) {
          showToast('Pengiriman WhatsApp dibatalkan karena nomor HP tidak diisi.', 'fa-triangle-exclamation', 'warning');
          return;
        }
        cleanPhone = cleanPhoneNumber(manualPhone);
        if (!cleanPhone || cleanPhone.length < 7) {
          showToast('Nomor WhatsApp tidak valid. Pengiriman dibatalkan.', 'fa-circle-xmark', 'error');
          return;
        }
        setFulfillCustomerPhone(manualPhone);
      }

      const waAccountFirstMsg = buildCurrentAccountOnlyWaMessage(selectedOrderForFulfill);
      waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(waAccountFirstMsg)}`;

      // Jika Bot WA belum aktif/online, langsung buka tab wa.me berisi Akun saja terlebih dahulu
      if (!canAutoBotTwoStepWa) {
        try {
          const waLink = document.createElement('a');
          waLink.href = waUrl;
          waLink.target = '_blank';
          waLink.rel = 'noopener noreferrer';
          document.body.appendChild(waLink);
          waLink.click();
          document.body.removeChild(waLink);
        } catch (eWa) {
          window.open(waUrl, '_blank');
        }
      }
    }

    setIsFulfilling(true);
    try {
      const fulfilled = await fulfillTransaction(
        selectedOrderForFulfill.id,
        {
          account: sTrim(fulfillAccount),
          password: sTrim(fulfillPassword),
          username: sTrim(fulfillUsername),
          pin: sTrim(fulfillPin),
          profile: sTrim(fulfillProfile),
          code: sTrim(fulfillCode)
        },
        sTrim(fulfillAdminNote),
        selectedOrderForFulfill,
        {
          duration: sTrim(fulfillDuration),
          warranty: sTrim(fulfillWarranty),
          deliveryMethod: sendViaWhatsApp ? 'whatsapp' : 'web',
          sendViaWhatsApp,
          adminProofUrl: fulfillProofPhoto?.dataUrl || null,
          adminProofFileName: fulfillProofPhoto?.name || null,
          adminProofSize: fulfillProofPhoto?.size || null
        }
      );

      if (fulfilled?.alreadyProcessedOnOtherDevice) {
        setOrdersList((prev) =>
          prev.map((o) => (o.id === selectedOrderForFulfill.id ? { ...o, ...fulfilled, status: 'completed' } : o))
        );
        setSelectedOrderForFulfill(null);
        showToast(
          `ℹ️ Pesanan #${selectedOrderForFulfill.id} barusan selesai diproses di perangkat lain — status langsung disinkronkan!`,
          'fa-circle-info text-info',
          'info'
        );
        return;
      }

      // Kurangi stok produk secara realtime
      let stockResult = null;
      try {
        const prodIdentifier =
          selectedOrderForFulfill.productId ||
          selectedOrderForFulfill.productName;
        const qtyToDeduct = selectedOrderForFulfill.qty || 1;
        const sentEmail = fulfillAccount.trim() || null;
        stockResult = deductProductStock(prodIdentifier, qtyToDeduct, sentEmail, selectedOrderForFulfill.id);
      } catch (errStock) {
        console.warn('Gagal memotong stok saat fulfillment:', errStock);
      }

      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'ORDER_FULFILLED',
        `Memproses pesanan #${selectedOrderForFulfill.id} (${selectedOrderForFulfill.productName}) untuk ${selectedOrderForFulfill.customerName} - Mode: ${fulfillMode} (${sendViaWhatsApp ? 'WhatsApp' : 'Web Saja'})`
      );

      setOrdersList((prev) =>
        prev.map((o) =>
          o.id === selectedOrderForFulfill.id
            ? {
                ...o,
                ...(fulfilled || {}),
                status: 'completed',
                adminProofUrl: fulfillProofPhoto?.dataUrl || null,
                adminProofFileName: fulfillProofPhoto?.name || null,
                adminProofSize: fulfillProofPhoto?.size || null
              }
            : o
        )
      );
      setProductsList(getDatabaseProducts());
      playUserSuccessSound();

      const stockNote = stockResult
        ? ` • Sisa stok ${stockResult.product?.name || 'produk'}: ${stockResult.newStock} akun`
        : '';

      if (sendViaWhatsApp) {
        const targetPhoneRaw = fulfillCustomerPhone || selectedOrderForFulfill.customerPhone || cleanPhone;
        const normTargetWa = normalizeIndonesianWaPhone(targetPhoneRaw);
        const autoNotaMeta = buildCurrentReceiptMeta(selectedOrderForFulfill);
        const autoNotaCaption = buildCurrentWebNotaCaption(selectedOrderForFulfill);
        const accountFirstMsg = buildCurrentAccountOnlyWaMessage(selectedOrderForFulfill);
        const targetId = selectedOrderForFulfill.id;
        const targetName = selectedOrderForFulfill.customerName || 'Pelanggan';

        if (canAutoBotTwoStepWa && normTargetWa.isValid) {
          try {
            // Langkah 1: Kirim Data Akun/Password ke WhatsApp terlebih dahulu
            const accBotRes = await sendWaBotReceiptViaSql(
              {
                orderId: targetId,
                customerName: targetName,
                phone: normTargetWa.display08,
                message: accountFirstMsg,
                triggerSource: 'wa_fulfill_account'
              },
              adminSession?.token || ''
            );
            if (accBotRes?.data) {
              setWaBotOutbox((prev) => [accBotRes.data, ...prev.filter((x) => x && x.id !== accBotRes.data.id)].slice(0, 25));
            }
            if (!accBotRes?.success && waUrl) {
              window.open(waUrl, '_blank');
            }
            // Langkah 2 (belakangan): Kirim Foto Surat Nota (hanya Gmail & No. HP pelanggan, tanpa akun)
            setTimeout(() => {
              sendWaBotReceiptViaSql(
                {
                  orderId: targetId,
                  customerName: targetName,
                  phone: normTargetWa.display08,
                  message: autoNotaCaption,
                  receiptMeta: autoNotaMeta,
                  fallbackMessage: autoNotaCaption,
                  triggerSource: 'wa_fulfill_nota'
                },
                adminSession?.token || ''
              )
                .then((notaRes) => {
                  if (notaRes?.data) {
                    setWaBotOutbox((prev) => [notaRes.data, ...prev.filter((x) => x && x.id !== notaRes.data.id)].slice(0, 25));
                  }
                })
                .catch(() => {});
            }, 1200);
          } catch (_) {
            if (waUrl) window.open(waUrl, '_blank');
          }
          showToast(
            `Pesanan #${targetId}: Akun dikirim ke WhatsApp dulu, lalu disusul Foto Nota (tanpa akun)!${stockNote}`,
            'fa-brands fa-whatsapp text-success',
            'success'
          );
        } else {
          showToast(
            `Pesanan #${targetId} diproses! Chat WhatsApp dibuka berisi Akun dulu (gunakan Unduh Foto Nota untuk Nota terpisah).${stockNote}`,
            'fa-brands fa-whatsapp text-success',
            'success'
          );
        }
      } else {
        const targetPhone = fulfillCustomerPhone || selectedOrderForFulfill.customerPhone || '';
        const normTarget = normalizeIndonesianWaPhone(targetPhone);
        if (normTarget.isValid) {
          const autoReceiptMeta = buildCurrentReceiptMeta(selectedOrderForFulfill);
          // Proses di Web Saja: akun sudah dikirim di Web -> WA hanya kirim Foto Nota (Gmail & No. HP pelanggan saja, tanpa akun!)
          const autoNotaCaption = buildCurrentWebNotaCaption(selectedOrderForFulfill);
          const targetId = selectedOrderForFulfill.id;
          const targetName = selectedOrderForFulfill.customerName || 'Pelanggan';
          sendWaBotReceiptViaSql(
            {
              orderId: targetId,
              customerName: targetName,
              phone: normTarget.display08,
              message: autoNotaCaption,
              receiptMeta: autoReceiptMeta,
              fallbackMessage: autoNotaCaption,
              triggerSource: 'web_fulfill'
            },
            adminSession?.token || ''
          )
            .then((botRes) => {
              if (botRes?.success && botRes?.data) {
                setWaBotOutbox((prev) => [botRes.data, ...prev.filter((x) => x && x.id !== botRes.data.id)].slice(0, 25));
                if (botRes.data.status === 'sent') {
                  showToast(
                    `Pesanan #${targetId} diproses di Web & Foto Nota saja terkirim ke WhatsApp ${normTarget.display08} (tanpa akun)!${stockNote}`,
                    'fa-brands fa-whatsapp text-success',
                    'success'
                  );
                } else {
                  showToast(
                    `Pesanan #${targetId} diproses di Web! Foto Nota saja masuk antrean Bot WA.${stockNote}`,
                    'fa-circle-check text-success',
                    'success'
                  );
                }
              } else {
                showToast(
                  `Pesanan #${targetId} berhasil diproses & disimpan di Web! Kredensial aktif.${stockNote}`,
                  'fa-circle-check text-success',
                  'success'
                );
              }
            })
            .catch(() => {
              showToast(
                `Pesanan #${targetId} berhasil diproses & disimpan di Web! Kredensial aktif.${stockNote}`,
                'fa-circle-check text-success',
                'success'
              );
            });
        } else {
          showToast(
            `Pesanan #${selectedOrderForFulfill.id} berhasil diproses & disimpan di Web! Kredensial aktif.${stockNote}`,
            'fa-circle-check text-success',
            'success'
          );
        }
      }
      setSelectedOrderForFulfill(null);
    } catch (err) {
      showToast('Gagal memproses pesanan: ' + err.message, 'fa-circle-xmark', 'error');
    } finally {
      setIsFulfilling(false);
    }
  };

  // Helper mencocokkan akun pembeli & toko seller dari suatu pesanan
  const findCustomerAndStoreForOrder = (order) => {
    if (!order) return { matchedUser: null, sellerStore: null };
    const cleanEmail = String(
      order.userEmail || (order.customerEmail && order.customerEmail !== '-' ? order.customerEmail : '') || ''
    )
      .toLowerCase()
      .trim();
    const cleanUsername = String(order.customerUsername || '').trim().replace(/^@+/, '').toLowerCase();
    const uid = String(order.userId || order.userKey || '').trim();

    const matchedUser =
      (Array.isArray(registeredUsers) ? registeredUsers : []).find((u) => {
        if (!u) return false;
        if (uid && (String(u.id || '') === uid || String(u.userId || '') === uid || String(u.userKey || '') === uid)) {
          return true;
        }
        if (cleanEmail && String(u.email || '').toLowerCase().trim() === cleanEmail) return true;
        if (cleanUsername && String(u.username || '').trim().replace(/^@+/, '').toLowerCase() === cleanUsername) {
          return true;
        }
        return false;
      }) || null;

    const sellerStore =
      (Array.isArray(allSellerStoresList) ? allSellerStoresList : []).find((st) => {
        if (!st) return false;
        const targetUid = matchedUser?.id || uid;
        if (targetUid && String(st.id || '') === String(targetUid)) return true;
        const targetEmail = (matchedUser?.email || cleanEmail || '').toLowerCase().trim();
        if (targetEmail && String(st.ownerEmail || '').toLowerCase().trim() === targetEmail) return true;
        return false;
      }) || null;

    return { matchedUser, sellerStore };
  };

  const handleToggleOrderMoreMenu = (e, order) => {
    e.stopPropagation();
    if (!order) return;
    if (orderMoreMenu && orderMoreMenu.order?.id === order.id) {
      setOrderMoreMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 246;
    const menuHeight = 270;
    const left = Math.min(Math.max(12, rect.right - menuWidth), Math.max(12, window.innerWidth - menuWidth - 12));
    const top =
      rect.bottom + menuHeight > window.innerHeight
        ? Math.max(12, rect.top - menuHeight)
        : rect.bottom + 6;
    setOrderMoreMenu({ order, top, left });
  };

  const handleOpenRefundModal = (order) => {
    if (!order) return;
    setOrderMoreMenu(null);
    const { matchedUser } = findCustomerAndStoreForOrder(order);
    const defaultTotal = Math.max(0, Math.floor(Number(order.total ?? order.price ?? 0) || 0));
    const cleanEmail = String(
      order.userEmail || (order.customerEmail && order.customerEmail !== '-' ? order.customerEmail : '') || ''
    ).trim();
    const hasLinkedAccount = Boolean(
      matchedUser || order.userId || order.userKey || (cleanEmail && cleanEmail.includes('@'))
    );

    setRefundMethodChoice(hasLinkedAccount ? 'dompet' : 'manual');
    setRefundAmountInput(defaultTotal > 0 ? String(defaultTotal) : '');
    setRefundNoteInput(
      order.refundNote ||
        (order.rejectReason
          ? `Refund pesanan ditolak: ${order.rejectReason}`
          : 'Dana pesanan dikembalikan karena pesanan dibatalkan / ditolak.')
    );
    setRefundTargetOrder({
      order,
      matchedUser,
      defaultTotal,
      hasLinkedAccount
    });
  };

  const handleSubmitOrderRefund = async (e) => {
    e.preventDefault();
    if (!refundTargetOrder?.order || isProcessingRefund) return;
    const order = refundTargetOrder.order;
    const cleanNum = Math.max(0, Math.floor(Number(String(refundAmountInput || '').replace(/[^0-9]/g, '')) || 0));
    if (cleanNum <= 0) {
      showToast('Nominal refund harus lebih dari Rp 0!', 'fa-triangle-exclamation', 'error');
      return;
    }

    setIsProcessingRefund(true);
    try {
      const res = await refundOrderTransaction(order, {
        amount: cleanNum,
        refundMethod: refundMethodChoice,
        note: refundNoteInput.trim(),
        adminName: adminSession?.name || 'Admin ChaizStore'
      });

      if (!res?.success) {
        showToast(res?.error || 'Gagal memproses refund pesanan.', 'fa-circle-xmark', 'error');
        return;
      }

      const updatedTrx = res.transaction || {};
      setOrdersList((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                ...updatedTrx,
                status: 'rejected',
                refunded: true,
                refundAmount: cleanNum,
                refundMethod: refundMethodChoice,
                refundNote: refundNoteInput.trim(),
                refundedAt: updatedTrx.refundedAt || new Date().toISOString()
              }
            : o
        )
      );

      if (res.updatedUser && res.updatedUser.id) {
        setRegisteredUsers((prev) => {
          const exists = prev.some((u) => u && u.id === res.updatedUser.id);
          const next = exists
            ? prev.map((u) => (u && u.id === res.updatedUser.id ? { ...u, ...res.updatedUser } : u))
            : [res.updatedUser, ...prev];
          try {
            saveRegisteredUsers(next);
          } catch {}
          return next;
        });
      } else {
        syncRegisteredUsersFromCloud()
          .then((fresh) => {
            if (Array.isArray(fresh) && fresh.length > 0) setRegisteredUsers(fresh);
          })
          .catch(() => {});
      }

      syncDepositsFromCloud()
        .then((freshDeps) => {
          if (Array.isArray(freshDeps)) setDepositsList(freshDeps);
        })
        .catch(() => {});

      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'ORDER_REFUNDED',
        `Memproses refund #${order.id} sebesar Rp ${cleanNum.toLocaleString('id-ID')} (${refundMethodChoice === 'dompet' ? 'Dompet Akun' : 'Manual Transfer'}) untuk ${order.customerName || 'Pembeli'}`
      );

      playUserSuccessSound();
      showToast(
        `💸 Refund Rp ${cleanNum.toLocaleString('id-ID')} untuk #${order.id} (${refundMethodChoice === 'dompet' ? 'Masuk ke Dompet Pembeli' : 'Manual Transfer'}) berhasil!`,
        'fa-rotate-left text-success',
        'success'
      );
      setRefundTargetOrder(null);
    } catch (err) {
      showToast(`Gagal memproses refund: ${err.message}`, 'fa-circle-xmark', 'error');
    } finally {
      setIsProcessingRefund(false);
    }
  };

  const handleOpenInspectCustomerAccount = (order) => {
    if (!order) return;
    setOrderMoreMenu(null);
    const { matchedUser, sellerStore } = findCustomerAndStoreForOrder(order);
    const targetEmail = String(
      matchedUser?.email ||
        order.userEmail ||
        (order.customerEmail && order.customerEmail !== '-' ? order.customerEmail : '') ||
        ''
    )
      .toLowerCase()
      .trim();
    const targetUid = String(matchedUser?.id || order.userId || order.userKey || '').trim();
    const targetUname = String(matchedUser?.username || order.customerUsername || '')
      .trim()
      .replace(/^@+/, '')
      .toLowerCase();

    const customerOrders = (Array.isArray(ordersList) ? ordersList : [])
      .filter((o) => {
        if (!o) return false;
        const oUid = String(o.userId || o.userKey || '').trim();
        const oEmail = String(o.userEmail || (o.customerEmail && o.customerEmail !== '-' ? o.customerEmail : '') || '')
          .toLowerCase()
          .trim();
        const oUname = String(o.customerUsername || '').trim().replace(/^@+/, '').toLowerCase();
        if (targetUid && oUid && oUid === targetUid) return true;
        if (targetEmail && oEmail && oEmail === targetEmail) return true;
        if (targetUname && oUname && oUname === targetUname) return true;
        return o.id === order.id;
      })
      .slice(0, 8);

    const allCustomerOrders = (Array.isArray(ordersList) ? ordersList : []).filter((o) => {
      if (!o) return false;
      const oUid = String(o.userId || o.userKey || '').trim();
      const oEmail = String(o.userEmail || (o.customerEmail && o.customerEmail !== '-' ? o.customerEmail : '') || '')
        .toLowerCase()
        .trim();
      const oUname = String(o.customerUsername || '').trim().replace(/^@+/, '').toLowerCase();
      if (targetUid && oUid && oUid === targetUid) return true;
      if (targetEmail && oEmail && oEmail === targetEmail) return true;
      if (targetUname && oUname && oUname === targetUname) return true;
      return o.id === order.id;
    });

    const stats = {
      totalOrders: allCustomerOrders.length,
      completedOrders: allCustomerOrders.filter((o) => o.status === 'completed').length,
      rejectedOrders: allCustomerOrders.filter((o) => o.status === 'rejected').length,
      refundedOrders: allCustomerOrders.filter((o) => Boolean(o.refunded || Number(o.refundAmount) > 0)).length,
      totalSpent: allCustomerOrders
        .filter((o) => o.status !== 'rejected')
        .reduce((acc, o) => acc + (Number(o.total ?? o.price ?? 0) || 0), 0)
    };

    setInspectedCustomerAccount({
      order,
      matchedUser,
      sellerStore,
      customerOrders,
      stats
    });
  };

  const handleCopyWaText = () => {
    if (!selectedOrderForFulfill) return;
    const msg = buildCurrentAccountOnlyWaMessage(selectedOrderForFulfill);
    navigator.clipboard.writeText(msg);
    setCopyWaSuccess(true);
    showToast('Teks pesan akun WhatsApp berhasil disalin ke clipboard!', 'fa-copy', 'success');
    setTimeout(() => setCopyWaSuccess(false), 2500);
  };

  // Segarkan Data Pesanan Langsung dari Cloud
  const handleRefreshOrders = async () => {
    setIsRefreshingOrders(true);
    try {
      const fresh = await syncTransactionsFromCloud();
      if (fresh) {
        setOrdersList(fresh);
      } else {
        setOrdersList(getTransactions());
      }
      showToast('Daftar pesanan berhasil disegarkan langsung dari Cloud Database!', 'fa-arrows-rotate text-cyan');
    } catch (err) {
      showToast('Gagal menyegarkan pesanan: ' + err.message, 'fa-triangle-exclamation', 'warning');
    } finally {
      setTimeout(() => setIsRefreshingOrders(false), 450);
    }
  };

  // =========================================================================
  // HANDLERS: FITUR BACKUP DATA & PEMULIHAN (ANTI-HILANG SAAT RESET)
  // =========================================================================
  const getCurrentSnapshotPayload = () => ({
    registered_users: registeredUsers,
    activity_logs: activityLogs,
    permanent_visits: permanentVisits,
    transactions: ordersList,
    deposits: depositsList,
    vouchers: vouchersList,
    products: productsList
  });

  const handleRefreshBackups = async () => {
    setIsSyncingBackups(true);
    try {
      const fresh = await syncBackupsFromCloud();
      setBackupsList(Array.isArray(fresh) ? fresh : getLocalBackups());
      showToast('Daftar backup snapshot berhasil dimuat ulang!', 'fa-arrows-rotate', 'info');
    } catch {
      showToast('Gagal memuat ulang snapshot backup', 'fa-triangle-exclamation', 'warning');
    } finally {
      setIsSyncingBackups(false);
    }
  };

  const handleCreateBackupSnapshot = async (
    label = 'Backup Manual Lengkap',
    reason = 'manual',
    silent = false
  ) => {
    setIsWorkingBackup(true);
    try {
      const snap = await createAndSaveBackupSnapshot({
        label,
        reason,
        createdBy: adminSession?.adminName || adminSession?.username || 'Admin ChaizStore',
        overrideData: getCurrentSnapshotPayload()
      });
      setBackupsList(getLocalBackups());
      if (!silent) {
        showToast(`🛡️ Backup snapshot "${snap.label}" berhasil disimpan!`, 'fa-shield-halved', 'success');
      }
      return snap;
    } catch (err) {
      if (!silent) {
        showToast('Gagal menyimpan backup snapshot: ' + err.message, 'fa-circle-xmark', 'error');
      }
      return null;
    } finally {
      setIsWorkingBackup(false);
    }
  };

  const applyRestoredState = (counts) => {
    setRegisteredUsers(getRegisteredUsers());
    setActivityLogs(getActivityLogs());
    setPermanentVisits(getPermanentVisits());
    setOrdersList(getTransactions());
    setDepositsList(getDeposits());
    setVouchersList(getStoredVouchers());
    setProductsList(getDatabaseProducts());
    showToast(
      `✅ Data dipulihkan! (${counts.users} user, ${counts.transactions} pesanan, ${counts.activities} aktivitas, ${counts.vouchers} voucher)`,
      'fa-rotate-left',
      'success'
    );
  };

  const handleRestoreBackupSnapshot = async (snapshot) => {
    if (!snapshot) return;
    if (
      !window.confirm(
        `Pulihkan data dari snapshot "${snapshot.label}"?\n\nData pengguna, aktivitas, pesanan, deposit, dan voucher pada snapshot ini akan dikembalikan ke dashboard admin & cloud.`
      )
    ) {
      return;
    }
    setIsWorkingBackup(true);
    try {
      const full = await resolveFullBackupSnapshot(snapshot);
      if (!full?.data) {
        showToast('Isi data snapshot tidak ditemukan.', 'fa-circle-xmark', 'error');
        return;
      }
      const counts = await restoreFromBackupPayload(full.data);
      applyRestoredState(counts);
    } catch (err) {
      showToast('Gagal memulihkan snapshot: ' + err.message, 'fa-circle-xmark', 'error');
    } finally {
      setIsWorkingBackup(false);
    }
  };

  const handleRestoreFromFile = async (file) => {
    setIsWorkingBackup(true);
    try {
      const parsedData = await parseUploadedBackupJson(file);
      if (
        !window.confirm(
          `Pulihkan data dari file "${file.name}"?\n\nSeluruh data di file backup akan dikembalikan ke database toko.`
        )
      ) {
        return;
      }
      const counts = await restoreFromBackupPayload(parsedData);
      await handleCreateBackupSnapshot(`Restore dari File: ${file.name}`, 'manual_import', true);
      applyRestoredState(counts);
    } catch (err) {
      showToast(err.message || 'Gagal membaca file backup', 'fa-circle-xmark', 'error');
    } finally {
      setIsWorkingBackup(false);
    }
  };

  const handleDeleteBackupSnapshot = async (id, label) => {
    if (!window.confirm(`Hapus snapshot backup "${label || id}"?`)) return;
    setIsWorkingBackup(true);
    try {
      await deleteBackupSnapshot(id);
      setBackupsList(getLocalBackups());
      showToast('Snapshot backup dihapus.', 'fa-trash-can', 'info');
    } finally {
      setIsWorkingBackup(false);
    }
  };

  // Bersihkan Seluruh Riwayat Pesanan Admin & Foto Bukti (Auto-Backup Sebelum Reset; pesanan Seller aman)
  const handleClearOrdersHistory = async () => {
    if (adminOrdersList.length === 0) {
      showToast('Riwayat pesanan Admin sudah dalam keadaan bersih kosong.', 'fa-circle-info', 'info');
      return;
    }

    const confirmed = window.confirm(
      '⚠️ PERINGATAN BERSIHKAN RIWAYAT PESANAN ADMIN:\n\nSistem akan OTOMATIS membuat Backup Snapshot terlebih dahulu sebelum membersihkan riwayat pesanan Admin & foto bukti (pesanan Seller tetap terlindungi).\n\nLanjutkan reset riwayat pesanan?'
    );

    if (!confirmed) return;

    try {
      await handleCreateBackupSnapshot(
        `Auto-Backup Sebelum Reset Pesanan (${adminOrdersList.length} order)`,
        'auto_reset_orders',
        true
      );
      const remaining = clearAdminOnlyTransactions(ordersList);
      setOrdersList(Array.isArray(remaining) ? remaining : []);
      setSelectedOrderForFulfill(null);
      setSelectedOrderProof(null);

      recordUserActivity(
        adminSession || { name: 'Admin ChaizStore', email: 'admin@chaizstore.local' },
        'CLEAR_ORDERS_HISTORY',
        'Admin membersihkan seluruh riwayat pesanan (auto-backup tersimpan di Fitur Backup Data).'
      );

      showToast('Riwayat pesanan di-reset! Cadangan aman tersimpan di Fitur Backup Data.', 'fa-shield-halved', 'success');
    } catch (err) {
      showToast('Gagal membersihkan riwayat pesanan: ' + err.message, 'fa-circle-xmark', 'error');
    }
  };

  // Hapus Foto Bukti Pembayaran oleh Admin
  const handleDeleteProof = (orderId) => {
    if (window.confirm('Apakah Anda yakin ingin menghapus foto bukti pembayaran ini dari sistem?')) {
      deleteTransactionProof(orderId, adminSession?.adminName || 'Admin');
      setOrdersList(getTransactions());
      if (selectedOrderProof && selectedOrderProof.id === orderId) {
        setSelectedOrderProof((prev) => (prev ? { ...prev, proofUrl: null, proofExpired: true, proofDeletedReason: 'Foto bukti dihapus langsung oleh Admin' } : null));
      }
      if (selectedOrderForFulfill && selectedOrderForFulfill.id === orderId) {
        setSelectedOrderForFulfill((prev) => (prev ? { ...prev, proofUrl: null, proofExpired: true, proofDeletedReason: 'Foto bukti dihapus langsung oleh Admin' } : null));
      }
      showToast('Foto bukti pembayaran berhasil dihapus dari sistem!', 'fa-trash-can', 'info');
    }
  };

  // Helper sanitizer untuk input PIN angka 6-8 digit
  const handleNumericPinInput = (setter) => (e) => {
    const clean = String(e.target.value || '').replace(/\D/g, '').slice(0, 8);
    setter(clean);
  };

  // Handle Admin Login Tahap 1: Username & Password -> Verifikasi PIN (6-8 digit)
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);

    try {
      const res = await adminLoginViaSql(loginUser, loginPass);
      if (res.success && res.requiresPin) {
        setPinChallenge({
          challengeToken: res.challengeToken || '',
          username: res.admin?.username || loginUser.trim(),
          adminName: res.admin?.adminName || 'Owner ChaizStore'
        });
        setLoginPin('');
        setShowPin(false);
        setIsLoggingIn(false);
        return;
      }

      if (res.success && res.token) {
        const sessionInfo = {
          token: res.token,
          username: res.admin?.username || loginUser.trim(),
          adminName: res.admin?.adminName || 'Owner ChaizStore'
        };
        saveAdminSession(sessionInfo, rememberMe);
        setAdminSession(sessionInfo);
        setIsLoggingIn(false);
        showToast(`Selamat datang, ${sessionInfo.adminName}! Portal Admin terproteksi SQL Database siap digunakan.`, 'fa-shield-halved');
      } else {
        setIsLoggingIn(false);
        setLoginError(res.error || 'Nama akun atau password admin salah!');
      }
    } catch (err) {
      setIsLoggingIn(false);
      setLoginError('Gagal terhubung ke database server: ' + (err.message || 'Error'));
    }
  };

  // Handle Admin Login Tahap 2: Verifikasi PIN Keamanan (Minimal 6, Maksimal 8 digit)
  const handlePinSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    const cleanPin = String(loginPin || '').replace(/\D/g, '');
    if (!/^\d{6,8}$/.test(cleanPin)) {
      setLoginError('PIN Keamanan wajib minimal 6 digit dan maksimal 8 digit angka!');
      return;
    }

    setIsLoggingIn(true);
    try {
      const res = await verifyAdminPinViaSql({
        challengeToken: pinChallenge?.challengeToken || '',
        username: loginUser,
        password: loginPass,
        pin: cleanPin
      });
      if (res.success && res.token) {
        const sessionInfo = {
          token: res.token,
          username: res.admin?.username || pinChallenge?.username || loginUser.trim(),
          adminName: res.admin?.adminName || pinChallenge?.adminName || 'Owner ChaizStore'
        };
        saveAdminSession(sessionInfo, rememberMe);
        setAdminSession(sessionInfo);
        setPinChallenge(null);
        setLoginPin('');
        setLoginPass('');
        setIsLoggingIn(false);
        showToast(`Selamat datang, ${sessionInfo.adminName}! Verifikasi Username, Password & PIN berhasil.`, 'fa-shield-halved');
      } else {
        setIsLoggingIn(false);
        setLoginError(res.error || 'PIN Keamanan salah!');
      }
    } catch (err) {
      setIsLoggingIn(false);
      setLoginError('Gagal memverifikasi PIN ke server: ' + (err.message || 'Error'));
    }
  };

  // Handle Logout
  const handleLogout = () => {
    if (adminSession?.token) {
      adminLogoutViaSql(adminSession.token).catch(() => {});
    }
    clearAdminSession();
    setAdminSession(null);
    setPinChallenge(null);
    setLoginPass('');
    setLoginPin('');
    showToast('Anda telah keluar dari Portal Admin.', 'fa-right-from-bracket', 'info');
  };

  // Handle Change Credentials (Stored securely hashed in SQLite/Vault on backend)
  const handleChangeCredsSubmit = async (e) => {
    e.preventDefault();
    setCredsError('');
    setCredsSuccess('');

    if (newPass.length < 6) {
      setCredsError('Password baru minimal harus 6 karakter!');
      return;
    }

    if (newPass !== confirmPass) {
      setCredsError('Konfirmasi password baru tidak cocok!');
      return;
    }

    try {
      const res = await changeAdminPasswordViaSql(
        adminSession?.token,
        oldPass,
        newUsername.trim() || adminSession?.username,
        newPass
      );

      if (res.success) {
        const updatedSession = {
          ...adminSession,
          token: res.token || adminSession.token,
          username: res.admin?.username || newUsername.trim() || adminSession.username
        };
        saveAdminSession(updatedSession, rememberMe);
        setAdminSession(updatedSession);
        setCredsSuccess('Kredensial Admin berhasil diperbarui dan disimpan terenkripsi!');
        showToast('Nama akun & password admin berhasil diubah!', 'fa-key');
        setOldPass('');
        setNewPass('');
        setConfirmPass('');
        setTimeout(() => {
          setIsChangeCredsOpen(false);
          setCredsSuccess('');
        }, 1500);
      } else {
        setCredsError(res.error || 'Password lama tidak sesuai atau sesi kedaluwarsa!');
      }
    } catch (err) {
      setCredsError('Koneksi ke database server gagal: ' + err.message);
    }
  };

  // Handle Change Security PIN (6-8 digit angka)
  const handleChangePinSubmit = async (e) => {
    e.preventDefault();
    setCredsError('');
    setCredsSuccess('');

    const cleanOld = String(oldPinInput || '').replace(/\D/g, '');
    const cleanNew = String(newPinInput || '').replace(/\D/g, '');
    const cleanConfirm = String(confirmPinInput || '').replace(/\D/g, '');

    if (!/^\d{6,8}$/.test(cleanOld)) {
      setCredsError('Masukkan PIN saat ini (6–8 digit angka)!');
      return;
    }
    if (!/^\d{6,8}$/.test(cleanNew)) {
      setCredsError('PIN baru wajib minimal 6 digit dan maksimal 8 digit angka!');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setCredsError('Konfirmasi PIN baru tidak cocok!');
      return;
    }

    try {
      const res = await changeAdminPinViaSql(adminSession?.token, cleanOld, cleanNew);
      if (res.success) {
        const updatedSession = {
          ...adminSession,
          token: res.token || adminSession.token,
          username: res.admin?.username || adminSession.username
        };
        saveAdminSession(updatedSession, rememberMe);
        setAdminSession(updatedSession);
        setCredsSuccess('PIN Keamanan Admin berhasil diubah & dienkripsi!');
        showToast('🔐 PIN Keamanan Admin berhasil diperbarui!', 'fa-shield-halved', 'success');
        setOldPinInput('');
        setNewPinInput('');
        setConfirmPinInput('');
        setTimeout(() => {
          setIsChangeCredsOpen(false);
          setCredsSuccess('');
        }, 1500);
      } else {
        setCredsError(res.error || 'PIN saat ini tidak sesuai atau sesi kedaluwarsa!');
      }
    } catch (err) {
      setCredsError('Koneksi ke server keamanan gagal: ' + err.message);
    }
  };

  // Format Tanggal & Waktu Lengkap Bahasa Indonesia untuk Depo
  const formatDepositFullDateTime = (isoString) => {
    if (!isoString) return { dateFormatted: '-', timeFormatted: '-', full: '-' };
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return { dateFormatted: '-', timeFormatted: '-', full: '-' };
      const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const monthNames = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
      ];
      const day = dayNames[d.getDay()];
      const date = d.getDate();
      const month = monthNames[d.getMonth()];
      const year = d.getFullYear();
      const pad = (n) => String(n).padStart(2, '0');
      const hours = pad(d.getHours());
      const minutes = pad(d.getMinutes());
      const seconds = pad(d.getSeconds());
      return {
        dateFormatted: `${day}, ${date} ${month} ${year}`,
        timeFormatted: `${hours}:${minutes}:${seconds} WIB`,
        full: `${day}, ${date} ${month} ${year} • ${hours}:${minutes}:${seconds} WIB`
      };
    } catch {
      return { dateFormatted: '-', timeFormatted: '-', full: '-' };
    }
  };

  // Helper: Deteksi & Ekstrak Rincian Voucher dari Pesanan
  const parseOrderVoucherInfo = (order) => {
    if (!order) return { hasVoucher: false };
    const pm = String(order.paymentMethod || '');
    const hasVoucher = Boolean(
      order.voucherCode ||
      pm.toLowerCase().includes('voucher') ||
      pm.toLowerCase().includes('freedem') ||
      pm.toLowerCase().includes('bebas biaya') ||
      pm.toLowerCase().includes('full gratis')
    );

    if (!hasVoucher) return { hasVoucher: false };

    // 1. Kode Voucher
    let code = order.voucherCode;
    if (!code) {
      const match = pm.match(/-\s*([A-Za-z0-9_-]+)\s*\)/);
      if (match) code = match[1];
      else if (pm.toLowerCase().includes('freedem')) code = 'FREEDEM321';
      else code = 'PROMO';
    }

    // 2. Potongan Diskon
    let discount = order.voucherDiscount;
    if (!discount || Number(discount) === 0) {
      if (pm.toLowerCase().includes('freedem') || pm.toLowerCase().includes('bebas biaya') || pm.toLowerCase().includes('full gratis')) {
        discount = 30000;
      } else {
        discount = 30000;
      }
    }

    // 3. Nama & Keterangan Voucher
    const name = order.voucherName || 'Voucher Promo Bebas Biaya';
    const description = order.voucherDescription || (pm.includes('(') ? pm : 'Voucher Promo Bebas Biaya (100% Full Gratis)');

    return {
      hasVoucher: true,
      code: String(code).toUpperCase().trim(),
      name,
      discountAmount: Number(discount) || 30000,
      description
    };
  };

  // Handlers Gudang Voucher (Menu 6)
  const handleAddVoucherSubmit = (e) => {
    e.preventDefault();
    const cleanCode = voucherCodeInput.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) {
      showToast('Kode voucher wajib diisi!', 'fa-triangle-exclamation', 'warning');
      return;
    }
    const discount = Number(voucherDiscountInput);
    if (!discount || discount <= 0) {
      showToast('Jumlah potongan harga harus lebih dari Rp 0!', 'fa-triangle-exclamation', 'warning');
      return;
    }
    if (hasMinPurchase && (Number(minPurchaseInput) <= 0 || isNaN(Number(minPurchaseInput)))) {
      showToast('Nominal minimal belanja harus valid!', 'fa-triangle-exclamation', 'warning');
      return;
    }

    const minAmount = hasMinPurchase ? (Number(minPurchaseInput) || 20000) : 0;

    addStoredVoucher({
      code: cleanCode,
      name: voucherNameInput.trim() || `Potongan Diskon Rp ${discount.toLocaleString('id-ID')}`,
      description: voucherDescInput.trim() || (hasMinPurchase ? `Diskon Rp ${discount.toLocaleString('id-ID')} dengan minimal belanja Rp ${minAmount.toLocaleString('id-ID')}` : `Diskon Rp ${discount.toLocaleString('id-ID')} tanpa minimal belanja`),
      discountAmount: discount,
      hasMinPurchase,
      minPurchaseAmount: minAmount,
      type: 'discount',
      isSingleUse: true,
      isUsed: false,
      isActive: true
    });

    setVouchersList(getStoredVouchers());
    setVoucherNameInput('');
    setVoucherCodeInput('');
    setVoucherDiscountInput('');
    setMinPurchaseInput('20000');
    setVoucherDescInput('');
    showToast(`🎉 Kode voucher "${cleanCode}" berhasil diterbitkan ke Gudang Voucher!`, 'fa-circle-check', 'success');
  };

  const generateRandomVoucherCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'CHAIZ-';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setVoucherCodeInput(code);
    showToast(`Kode kupon acak dibuat: ${code}`, 'fa-dice', 'info');
  };

  const handleCopyVoucherCode = (code) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(code);
      showToast(`Kode "${code}" berhasil disalin!`, 'fa-copy', 'success');
    } else {
      showToast(`Kode voucher: ${code}`, 'fa-ticket', 'info');
    }
  };

  const handleDeleteVoucher = (vchId, vchCode) => {
    if (window.confirm(`Yakin ingin menghapus kode voucher "${vchCode}" dari Gudang Voucher?`)) {
      deleteStoredVoucher(vchId);
      setVouchersList(getStoredVouchers());
      showToast(`Voucher "${vchCode}" telah dihapus!`, 'fa-trash-can', 'info');
    }
  };

  const handleClearUsedVouchers = async () => {
    const usedCount = vouchersList.filter((v) => v.isUsed).length;
    if (usedCount === 0) {
      showToast('Tidak ada voucher yang sudah digunakan (hangus) saat ini.', 'fa-circle-info', 'info');
      return;
    }
    if (window.confirm(`Hapus semua ${usedCount} voucher yang sudah digunakan (hangus)?\n\nSistem akan membuat Auto-Backup Snapshot terlebih dahulu sebelum membersihkan.`)) {
      await handleCreateBackupSnapshot(
        `Auto-Backup Sebelum Hapus Voucher Hangus (${usedCount} voucher)`,
        'auto_reset_vouchers',
        true
      );
      clearUsedVouchers();
      setVouchersList(getStoredVouchers());
      showToast(`Seluruh ${usedCount} voucher hangus dibersihkan (Auto-Backup tersimpan)!`, 'fa-trash-can', 'success');
    }
  };

  const handleToggleVoucher = (vchId, vchCode, currentStatus) => {
    toggleStoredVoucherActive(vchId);
    setVouchersList(getStoredVouchers());
    showToast(`Voucher "${vchCode}" sekarang ${currentStatus ? 'Dinonaktifkan' : 'Diaktifkan'}`, 'fa-toggle-on', 'info');
  };

  // Format Relative Time
  const formatTimeAgo = (isoString) => {
    if (!isoString) return '-';
    try {
      const now = Date.now();
      const past = new Date(isoString).getTime();
      const diffSec = Math.floor((now - past) / 1000);

      if (diffSec < 10) return 'Baru saja';
      if (diffSec < 60) return `${diffSec} dtk lalu`;
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin} mnt lalu`;
      const diffHour = Math.floor(diffMin / 60);
      if (diffHour < 24) return `${diffHour} jam lalu`;
      const diffDay = Math.floor(diffHour / 24);
      return `${diffDay} hr lalu`;
    } catch {
      return '-';
    }
  };

  // Format Ban Remaining Time
  const formatBanRemaining = (untilIso) => {
    if (!untilIso) return '-';
    try {
      const diffMs = new Date(untilIso).getTime() - Date.now();
      if (diffMs <= 0) return 'Kadaluarsa';
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      if (hours > 24) {
        const days = Math.floor(hours / 24);
        return `Sisa ${days} hr ${hours % 24} jam`;
      }
      if (hours > 0) return `Sisa ${hours} jam ${minutes} mnt`;
      return `Sisa ${minutes} menit`;
    } catch {
      return '-';
    }
  };

  // Statistics for Users Directory
  const userStats = useMemo(() => {
    const safeUsers = Array.isArray(registeredUsers) ? registeredUsers.filter(Boolean) : [];
    const total = safeUsers.length;
    const onlineCount = safeUsers.filter((u) => isUserOnline(u)).length;
    const offlineCount = total - onlineCount;
    const loggedInCount = safeUsers.filter((u) => u && u.sessionStatus !== 'logged_out' && !u.banStatus?.isBanned).length;
    const loggedOutCount = safeUsers.filter((u) => u && u.sessionStatus === 'logged_out').length;
    const bannedCount = safeUsers.filter((u) => u && u.banStatus?.isBanned).length;

    return {
      total,
      onlineCount,
      offlineCount,
      loggedInCount,
      loggedOutCount,
      bannedCount
    };
  }, [registeredUsers, tick]);

  // Statistics for Activity Logs
  const activityStats = useMemo(() => {
    const safeActs = Array.isArray(activityLogs) ? activityLogs.filter(Boolean) : [];
    const total = safeActs.length;
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const todayCount = safeActs.filter((a) => a && new Date(a.timestamp || 0).getTime() > oneDayAgo).length;
    const bannedCount = safeActs.filter((a) => a && (a.actionType === 'BANNED' || a.actionType === 'UNBANNED')).length;
    const cartCount = safeActs.filter((a) => a && (a.actionType === 'ADD_TO_CART' || a.actionType === 'OPEN_CHECKOUT' || a.actionType === 'SUBMIT_ORDER')).length;

    return {
      total,
      todayCount,
      bannedCount,
      cartCount
    };
  }, [activityLogs]);

  // Filtered Registered Users
  const filteredUsers = useMemo(() => {
    const safeUsers = Array.isArray(registeredUsers) ? registeredUsers.filter(Boolean) : [];
    return safeUsers.filter((u) => {
      if (!u) return false;
      const online = isUserOnline(u);
      const isLoggedOut = u.sessionStatus === 'logged_out';
      const isBanned = Boolean(u.banStatus?.isBanned);

      if (userFilter === 'online' && !online) return false;
      if (userFilter === 'offline' && online) return false;
      if (userFilter === 'logged_in' && (isLoggedOut || isBanned)) return false;
      if (userFilter === 'logged_out' && !isLoggedOut) return false;
      if (userFilter === 'banned' && !isBanned) return false;

      if (userSearchQuery && userSearchQuery.trim()) {
        const q = userSearchQuery.toLowerCase().trim();
        const nameMatch = String(u.name || '').toLowerCase().includes(q);
        const emailMatch = String(u.email || '').toLowerCase().includes(q);
        const browserMatch = String(u.browser || '').toLowerCase().includes(q);
        const osMatch = String(u.os || '').toLowerCase().includes(q);
        const reasonMatch = String(u.banStatus?.reason || '').toLowerCase().includes(q);
        return nameMatch || emailMatch || browserMatch || osMatch || reasonMatch;
      }

      return true;
    });
  }, [registeredUsers, userFilter, userSearchQuery, tick]);

  // Filtered Permanent Visits (Riwayat Kunjungan Pengunjung Toko)
  const filteredVisits = useMemo(() => {
    const safeVisits = Array.isArray(permanentVisits) ? permanentVisits.filter(Boolean) : [];
    return safeVisits.filter((v) => {
      if (!v) return false;
      if (userSearchQuery && userSearchQuery.trim()) {
        const q = userSearchQuery.toLowerCase().trim();
        const nameMatch = String(v.name || '').toLowerCase().includes(q);
        const emailMatch = String(v.email || '').toLowerCase().includes(q);
        const actMatch = String(v.currentActivity || '').toLowerCase().includes(q);
        const devMatch = String(v.device || '').toLowerCase().includes(q);
        return nameMatch || emailMatch || actMatch || devMatch;
      }
      return true;
    });
  }, [permanentVisits, userSearchQuery, tick]);

  // Filtered Activity Logs
  const filteredActivities = useMemo(() => {
    const safeActs = Array.isArray(activityLogs) ? activityLogs.filter(Boolean) : [];
    return safeActs.filter((a) => {
      if (!a) return false;
      const isAuth = a.actionType === 'LOGIN' || a.actionType === 'LOGOUT';
      const isBanned = a.actionType === 'BANNED' || a.actionType === 'UNBANNED';
      const isCart = a.actionType === 'ADD_TO_CART' || a.actionType === 'REMOVE_CART' || a.actionType === 'OPEN_CHECKOUT' || a.actionType === 'SUBMIT_ORDER';
      const isTopup = a.actionType === 'VIEW_TOPUP';

      if (activityFilter === 'auth' && !isAuth) return false;
      if (activityFilter === 'banned' && !isBanned) return false;
      if (activityFilter === 'cart' && !isCart) return false;
      if (activityFilter === 'topup' && !isTopup) return false;
      if (activityFilter === 'today') {
        const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
        if (new Date(a.timestamp || 0).getTime() <= oneDayAgo) return false;
      }

      if (activitySearchQuery && activitySearchQuery.trim()) {
        const q = activitySearchQuery.toLowerCase().trim();
        const nameMatch = String(a.userName || '').toLowerCase().includes(q);
        const emailMatch = String(a.userEmail || '').toLowerCase().includes(q);
        const descMatch = String(a.description || '').toLowerCase().includes(q);
        const actionMatch = String(a.actionType || '').toLowerCase().includes(q);
        return nameMatch || emailMatch || descMatch || actionMatch;
      }

      return true;
    });
  }, [activityLogs, activityFilter, activitySearchQuery]);

  // User-specific activities for history modal
  const userSpecificActivities = useMemo(() => {
    if (!selectedUserForHistory) return [];
    const safeActs = Array.isArray(activityLogs) ? activityLogs.filter(Boolean) : [];
    return safeActs.filter(
      (a) => a && (a.userId === selectedUserForHistory.id || a.userEmail === selectedUserForHistory.email)
    );
  }, [selectedUserForHistory, activityLogs]);

  // Open Ban Modal
  const handleOpenBanModal = (user) => {
    setUserToBan(user);
    setBanType('temporary');
    setBanDurationPreset('60');
    setBanReason('Pelanggaran aturan toko / aktivitas mencurigakan');
  };

  // Submit Ban Form
  const handleExecuteBan = (e) => {
    e.preventDefault();
    if (!userToBan) return;

    let finalMinutes = 60;
    if (banType === 'temporary') {
      if (banDurationPreset === 'custom') {
        finalMinutes = parseInt(customBanMinutes, 10) || 60;
      } else {
        finalMinutes = parseInt(banDurationPreset, 10) || 60;
      }
    }

    banUser(userToBan, banType, finalMinutes, banReason);
    reloadAllData();

    const durationText = banType === 'permanent' ? 'secara Permanen' : `selama ${finalMinutes} menit`;
    showToast(`Akun ${userToBan.name || userToBan.email} berhasil di-banned ${durationText}!`, 'fa-ban', 'warning');
    setUserToBan(null);
  };

  // Unban Action
  const handleExecuteUnban = (user) => {
    if (window.confirm(`Apakah Anda yakin ingin memulihkan (Unban) akun ${user.name || user.email}? Pengguna akan dapat login kembali.`)) {
      unbanUser(user);
      reloadAllData();
      showToast(`Sanksi banned akun ${user.name || user.email} berhasil dicabut!`, 'fa-circle-check', 'success');
      if (selectedUserDetail && (selectedUserDetail.id === user.id || selectedUserDetail.userId === user.userId)) {
        setSelectedUserDetail(null);
      }
    }
  };

  // Toggle Centang Biru Resmi (Admin Special Verified) vs Centang Hijau Standar
  const handleToggleOfficialVerify = async (user) => {
    if (!user) return;
    const currentlyBlue = Boolean(user.isOfficialVerified || user.verifiedBadge === 'blue');
    const nextBlue = !currentlyBlue;
    const updated = await setUserOfficialVerified(user, nextBlue);
    reloadAllData();
    if (selectedUserDetail && (selectedUserDetail.id === user.id || selectedUserDetail.userId === user.userId)) {
      setSelectedUserDetail((prev) =>
        prev
          ? {
              ...prev,
              isOfficialVerified: nextBlue,
              verifiedBadge: nextBlue ? 'blue' : 'green',
              ...(updated || {})
            }
          : null
      );
    }
    showToast(
      nextBlue
        ? `💙 Akun ${user.name || user.email} kini memiliki Lencana Centang Biru Resmi!`
        : `💚 Lencana akun ${user.name || user.email} dikembalikan ke Centang Hijau standar.`,
      nextBlue ? 'fa-circle-check text-cyan' : 'fa-circle-check text-success'
    );
  };

  // Open Notice Modal for Visitor or User
  const handleOpenNoticeModal = (visitor) => {
    setNoticeTargetVisitor(visitor);
    setNoticeTitle(visitor.adminNotice?.title || `Catatan Khusus untuk ${visitor.name || 'Pengguna'}`);
    setNoticeMessage(visitor.adminNotice?.message || '');
    setNoticeType(visitor.adminNotice?.type || 'info');
  };

  // Submit Notice Form
  const handleSendNoticeSubmit = (e) => {
    e.preventDefault();
    if (!noticeTargetVisitor || !noticeMessage.trim()) return;

    sendNoticeToUser(
      noticeTargetVisitor.userId || noticeTargetVisitor.id,
      noticeTargetVisitor.email,
      noticeTargetVisitor.name,
      {
        title: noticeTitle.trim() || 'Pemberitahuan dari Admin ChaizStore',
        message: noticeMessage.trim(),
        type: noticeType
      }
    );

    reloadAllData();
    showToast(
      `Catatan resmi berhasil dikirim ke ${noticeTargetVisitor.name || noticeTargetVisitor.email}! Menunggu respon pengguna.`,
      'fa-paper-plane text-success'
    );
    setNoticeTargetVisitor(null);
  };

  // Quick Action: Simulate a live user
  const handleSimulateActiveUser = () => {
    const randomNum = Math.floor(100 + Math.random() * 900);
    const demoUser = {
      name: `Pengguna Aktif ${randomNum}`,
      email: `user.aktif${randomNum}@gmail.com`,
      picture: 'https://lh3.googleusercontent.com/a/default-user=s96-c'
    };
    recordUserLogin(demoUser);
    recordUserActivity(demoUser, 'VIEW_TOPUP', 'Membuka menu Top Up Game & E-Wallet');
    recordUserActivity(demoUser, 'ADD_TO_CART', 'Menambahkan Spotify Premium 3 Bulan ke keranjang');
    reloadAllData();
    showToast(`Simulasi pengguna aktif (${demoUser.email}) berhasil dibuat!`, 'fa-user-plus');
  };

  // Export Users to CSV
  const handleExportUsersCSV = () => {
    if (registeredUsers.length === 0) {
      showToast('Belum ada data pengguna untuk diekspor.', 'fa-circle-exclamation', 'warning');
      return;
    }

    const headers = ['ID', 'Nama', 'Email', 'Presensi', 'Status Sesi', 'Status Akun / Banned', 'Alasan Banned', 'Berlaku Hingga', 'Terakhir Aktif'];
    const rows = registeredUsers.map((u) => {
      const ban = u.banStatus?.isBanned;
      const banText = !ban ? 'Normal' : u.banStatus.banType === 'permanent' ? 'Banned Permanen' : 'Banned Sementara';
      return [
        `"${u.id}"`,
        `"${u.name || '-'}"`,
        `"${u.email || '-'}"`,
        `"${isUserOnline(u) ? 'Sedang Online' : 'Offline'}"`,
        `"${u.sessionStatus === 'logged_out' ? 'Sudah Logout' : 'Masih Login'}"`,
        `"${banText}"`,
        `"${u.banStatus?.reason || '-'}"`,
        `"${u.banStatus?.bannedUntil ? new Date(u.banStatus.bannedUntil).toLocaleString('id-ID') : '-'}"`,
        `"${new Date(u.lastActiveTime || u.firstLoginTime).toLocaleString('id-ID')}"`
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csvContent);
    link.download = `chaizstore_daftar_pengguna_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('File CSV data pengguna berhasil diunduh!', 'fa-file-csv');
  };

  // Delete User
  const handleDeleteUser = (userId) => {
    if (window.confirm('Yakin ingin menghapus pengguna ini dari daftar pemantauan?')) {
      const updated = deleteUserFromDirectory(userId);
      setRegisteredUsers(updated);
      showToast('Pengguna berhasil dihapus.', 'fa-trash-can');
      if (selectedUserDetail && selectedUserDetail.id === userId) {
        setSelectedUserDetail(null);
      }
    }
  };

  // Reset Users (Auto-Backup Sebelum Reset)
  const handleResetUsers = async () => {
    if (window.confirm('PERINGATAN: Apakah Anda yakin ingin mengosongkan SEMUA data pengguna?\n\nSistem akan OTOMATIS membuat Backup Snapshot terlebih dahulu agar data tetap dapat dipulihkan di Fitur Backup Data.')) {
      await handleCreateBackupSnapshot(
        `Auto-Backup Sebelum Reset Pengguna (${registeredUsers.length} user)`,
        'auto_reset_users',
        true
      );
      clearAllUsersDirectory();
      setRegisteredUsers([]);
      showToast('Daftar pengguna di-reset! Cadangan aman tersimpan di Fitur Backup Data.', 'fa-shield-halved', 'success');
    }
  };

  // Reset Activities (Auto-Backup Sebelum Reset)
  const handleResetActivities = async () => {
    if (window.confirm('PERINGATAN: Apakah Anda yakin ingin menghapus SEMUA riwayat aktivitas?\n\nSistem akan OTOMATIS membuat Backup Snapshot terlebih dahulu agar data tetap dapat dipulihkan di Fitur Backup Data.')) {
      await handleCreateBackupSnapshot(
        `Auto-Backup Sebelum Reset Aktivitas (${activityLogs.length} log)`,
        'auto_reset_activities',
        true
      );
      clearAllActivityLogs();
      setActivityLogs([]);
      showToast('Riwayat aktivitas di-reset! Cadangan aman tersimpan di Fitur Backup Data.', 'fa-shield-halved', 'success');
    }
  };

  // Action badge mapping
  const getActionBadge = (actionType) => {
    switch (actionType) {
      case 'LOGIN':
        return { label: 'Login Masuk', icon: 'fa-right-to-bracket', className: 'act-badge-login' };
      case 'LOGOUT':
        return { label: 'Log Out', icon: 'fa-right-from-bracket', className: 'act-badge-logout' };
      case 'BANNED':
        return { label: 'Sanksi Banned', icon: 'fa-ban', className: 'act-badge-banned' };
      case 'UNBANNED':
        return { label: 'Akun Dipulihkan', icon: 'fa-circle-check', className: 'act-badge-unban' };
      case 'ADD_TO_CART':
        return { label: '+ Keranjang', icon: 'fa-cart-plus', className: 'act-badge-cart' };
      case 'REMOVE_CART':
        return { label: 'Hapus Keranjang', icon: 'fa-trash-can', className: 'act-badge-del' };
      case 'VIEW_TOPUP':
        return { label: 'Menu Top Up', icon: 'fa-gamepad', className: 'act-badge-topup' };
      case 'VIEW_PRODUCTS':
        return { label: 'Katalog Akun', icon: 'fa-store', className: 'act-badge-store' };
      case 'OPEN_CHECKOUT':
        return { label: 'Buka Checkout', icon: 'fa-money-bill-wave', className: 'act-badge-checkout' };
      case 'SUBMIT_ORDER':
        return { label: 'Pesanan Selesai', icon: 'fa-circle-check', className: 'act-badge-success' };
      case 'RESTOCK_ACCOUNT':
        return { label: 'Restock Akun Vault', icon: 'fa-vault', className: 'act-badge-cart' };
      case 'RESTOCK_MANUAL':
        return { label: 'Restock Manual', icon: 'fa-boxes-stacked', className: 'act-badge-store' };
      case 'ORDER_FULFILLED':
        return { label: 'Kirim Akun Pesanan', icon: 'fa-paper-plane', className: 'act-badge-success' };
      default:
        return { label: actionType || 'Aktivitas', icon: 'fa-circle-info', className: 'act-badge-default' };
    }
  };

  // =========================================================================
  // VIEW 1: GERBANG LOGIN ADMIN (EDITORIAL SPLIT LOGIN VAULT v3.0)
  // =========================================================================
  if (!adminSession) {
    return (
      <div className="admin-login-wrapper" data-admin-theme={adminTheme}>
        <div className="admin-login-aurora-1" aria-hidden="true"></div>
        <div className="admin-login-aurora-2" aria-hidden="true"></div>

        <header className="admin-login-top-bar">
          <a href="/" className="login-top-link">
            <i className="fa-solid fa-arrow-left"></i>
            <span>Kembali ke Toko</span>
          </a>

          <div className="admin-login-top-actions">
            {!isAdminPwaInstalled && (
              <button
                type="button"
                className="admin-login-app-btn"
                onClick={handleBannerOrNavInstallClick}
                title="Pasang Aplikasi Khusus ChaizAdmin di HP"
              >
                <i className="fa-solid fa-mobile-screen-button"></i>
                <span>Download App HP</span>
              </button>
            )}

            <button
              type="button"
              className="admin-nav-btn btn-theme-switch"
              onClick={toggleAdminTheme}
              title={adminTheme === 'obsidian' ? 'Ganti ke Tema Terang (Daylight)' : 'Ganti ke Tema Gelap (Obsidian)'}
            >
              <i className={`fa-solid ${adminTheme === 'obsidian' ? 'fa-sun' : 'fa-moon'}`}></i>
              <span>{adminTheme === 'obsidian' ? 'Mode Terang' : 'Mode Gelap'}</span>
            </button>
          </div>
        </header>

        <div className="admin-login-studio">
          {/* Kolom Kiri: Visual Showcase & Keunggulan Studio */}
          <aside className="login-showcase-panel">
            <div>
              <div className="login-showcase-orb">
                <i className="fa-solid fa-shield-halved"></i>
              </div>
              <span className="login-showcase-tag">
                <i className="fa-solid fa-bolt"></i> CHAIZSTUDIO PRISM v3.0
              </span>
              <h1 className="login-showcase-title">
                Kendali Penuh <span>ChaizStore</span> dalam Satu Ruang
              </h1>
              <p className="login-showcase-sub">
                Kelola pesanan masuk, verifikasi deposit dompet, stok gudang akun, voucher diskon, serta analitik pendapatan realtime dari laptop maupun HP.
              </p>
            </div>

            <div className="login-feature-stack">
              <div className="login-feature-pill">
                <i className="fa-solid fa-satellite-dish"></i>
                <div>
                  <strong>Sinkronisasi Cloud & Server Live</strong>
                  <small>Notifikasi pesanan & deposit instan dengan suara bel otomatis</small>
                </div>
              </div>
              <div className="login-feature-pill">
                <i className="fa-solid fa-mobile-screen-button"></i>
                <div>
                  <strong>Presisi di Laptop & Nyaman di HP</strong>
                  <small>Sidebar glass penuh di layar lebar + Bottom App Dock di HP</small>
                </div>
              </div>
              <div className="login-feature-pill">
                <i className="fa-solid fa-database"></i>
                <div>
                  <strong>Keamanan & Backup Terintegrasi</strong>
                  <small>Snapshot data otomatis, ekspor .SQL, dan laporan PDF siap cetak</small>
                </div>
              </div>
            </div>
          </aside>

          {/* Kolom Kanan: Panel Formulir Login Admin (2-Step: Akun/PW -> PIN 6-8 Digit) */}
          <section className="login-form-panel">
            <div className="admin-login-header">
              <div className="admin-shield-icon">
                <i className={`fa-solid ${pinChallenge ? 'fa-shield-halved' : 'fa-lock'}`}></i>
              </div>
              <span className="admin-portal-badge">
                {pinChallenge ? 'TAHAP 2/2 • VERIFIKASI PIN KEAMANAN' : 'TAHAP 1/2 • SECURE GATEKEEPER'}
              </span>
              <h2 className="admin-login-title">
                {pinChallenge ? 'Masukkan PIN Keamanan' : 'Masuk ke Portal Admin'}
              </h2>
              <p className="admin-login-desc">
                {pinChallenge
                  ? `Akun @${pinChallenge.username} terverifikasi. Masukkan PIN 6 sampai 8 digit angka untuk masuk.`
                  : 'Masukkan username & password admin, lalu lanjutkan dengan verifikasi PIN keamanan.'}
              </p>
            </div>

            {loginError && (
              <div className="admin-login-alert">
                <i className="fa-solid fa-triangle-exclamation"></i>
                <span>{loginError}</span>
              </div>
            )}

            {pinChallenge ? (
              <form className="admin-login-form" onSubmit={handlePinSubmit}>
                <div className="admin-pin-verified-pill">
                  <span>
                    <i className="fa-solid fa-circle-check text-emerald"></i> Username &amp; Password Terverifikasi (<strong>@{pinChallenge.username}</strong>)
                  </span>
                  <button
                    type="button"
                    className="btn-pin-back-account"
                    onClick={() => {
                      setPinChallenge(null);
                      setLoginPin('');
                      setLoginError('');
                    }}
                  >
                    Ubah Akun
                  </button>
                </div>

                <div className="admin-form-group">
                  <label htmlFor="adminPinInput">
                    <i className="fa-solid fa-hashtag text-warning"></i> PIN Keamanan Admin (6–8 Digit)
                  </label>
                  <div className="admin-input-wrap">
                    <input
                      id="adminPinInput"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="one-time-code"
                      maxLength={8}
                      className="admin-pin-code-input"
                      placeholder="Masukkan 6–8 digit PIN..."
                      value={loginPin}
                      onChange={handleNumericPinInput(setLoginPin)}
                      required
                      autoFocus
                    />
                    <button
                      type="button"
                      className="admin-pass-toggle"
                      onClick={() => setShowPin(!showPin)}
                      title={showPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                    >
                      <i className={`fa-solid ${showPin ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                    </button>
                  </div>

                  <div className="admin-pin-dots-bar" aria-live="polite">
                    <div className="pin-dots-row">
                      {[...Array(8)].map((_, i) => (
                        <span
                          key={i}
                          className={`pin-dot-pip ${i < loginPin.length ? 'filled' : ''} ${i >= 6 ? 'optional-slot' : ''}`}
                        ></span>
                      ))}
                    </div>
                    <small className={loginPin.length >= 6 ? 'text-emerald' : 'text-muted'}>
                      {loginPin.length} digit terisi (Min. 6 – Maks. 8 digit)
                    </small>
                  </div>
                </div>

                <button
                  type="submit"
                  className="admin-login-btn"
                  disabled={isLoggingIn}
                >
                  {isLoggingIn ? (
                    <>
                      <i className="fa-solid fa-circle-notch fa-spin"></i>
                      <span>Memverifikasi PIN...</span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-shield-check"></i>
                      <span>Verifikasi PIN &amp; Buka Command Center</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
            <form className="admin-login-form" onSubmit={handleLoginSubmit}>
              <div className="admin-form-group">
                <label htmlFor="adminUser">
                  <i className="fa-solid fa-user-shield text-cyan"></i> Nama Akun / Username Admin
                </label>
                <div className="admin-input-wrap">
                  <input
                    id="adminUser"
                    type="text"
                    placeholder="Ketik username admin..."
                    value={loginUser}
                    onChange={(e) => setLoginUser(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              </div>

              <div className="admin-form-group">
                <label htmlFor="adminPass">
                  <i className="fa-solid fa-key text-warning"></i> Password Admin
                </label>
                <div className="admin-input-wrap">
                  <input
                    id="adminPass"
                    type={showPass ? 'text' : 'password'}
                    placeholder="Ketik password admin..."
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="admin-pass-toggle"
                    onClick={() => setShowPass(!showPass)}
                    title={showPass ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    <i className={`fa-solid ${showPass ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                  </button>
                </div>
              </div>

              <div className="admin-form-options">
                <label className="admin-checkbox-label">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Ingat sesi saya di perangkat ini</span>
                </label>
              </div>

              <button
                type="submit"
                className="admin-login-btn"
                disabled={isLoggingIn}
              >
                {isLoggingIn ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin"></i>
                    <span>Memverifikasi Akun...</span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-arrow-right"></i>
                    <span>Lanjutkan ke PIN Keamanan</span>
                  </>
                )}
              </button>
            </form>
            )}

            <div className="login-security-note">
              <i className="fa-solid fa-shield-halved"></i>
              <span>
                Akses dibatasi hanya untuk administrator resmi ChaizStore. Semua aktivitas login tercatat di log keamanan.
              </span>
            </div>
          </section>
        </div>

        <InstallAdminAppModal
          isOpen={isAdminInstallModalOpen}
          onClose={() => setIsAdminInstallModalOpen(false)}
          onShowToast={showToast}
          deferredPrompt={adminDeferredPrompt}
          isInstalled={isAdminPwaInstalled}
          onClearDeferredPrompt={() => setAdminDeferredPrompt(null)}
          apkReady={isAdminApkReady}
          onRefreshApkStatus={setIsAdminApkReady}
        />

        {/* Toast Container */}
        <div className="admin-toast-container">
          {toasts.map((t) => (
            <div key={t.id} className={`admin-toast-card toast-${t.type}`}>
              <i className={`fa-solid ${t.icon}`}></i>
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: DASHBOARD UTAMA ADMIN (CLEAN MODERN SaaS BACKOFFICE)
  // =========================================================================
  const activeVouchersCount = vouchersList.filter((v) => !v.isUsed && v.isActive !== false).length;

  const adminNavSections = [
    {
      heading: 'Overview',
      items: [
        {
          id: 'dashboard',
          label: 'Dashboard',
          icon: 'fa-solid fa-house',
          count: null
        }
      ]
    },
    {
      heading: 'Transaksi & Toko',
      items: [
        {
          id: 'orders',
          label: 'Pesanan Masuk',
          icon: 'fa-solid fa-receipt',
          count: adminOrdersList.length,
          alert: pendingOrdersCount > 0
        },
        {
          id: 'chat',
          label: 'Chat Pelanggan',
          icon: 'fa-solid fa-comments',
          count: totalChatUnread > 0 ? totalChatUnread : null,
          alert: totalChatUnread > 0
        },
        {
          id: 'deposits',
          label: 'Deposit Dompet',
          icon: 'fa-solid fa-money-bill-transfer',
          count: pendingDepositsCount > 0 ? `${pendingDepositsCount} Baru` : depositsList.length,
          alert: pendingDepositsCount > 0
        },
        {
          id: 'sellers',
          label: 'Seller Toko',
          icon: 'fa-solid fa-store',
          count: pendingSellerAlertsTotal > 0 ? `${pendingSellerAlertsTotal} Baru` : allSellerStoresList.length,
          alert: pendingSellerAlertsTotal > 0
        },
        {
          id: 'gudang',
          label: 'Gudang Akun',
          icon: 'fa-solid fa-warehouse',
          count: productsList.length
        },
        {
          id: 'vouchers',
          label: 'Voucher Promo',
          icon: 'fa-solid fa-ticket',
          count: activeVouchersCount > 0 ? `${activeVouchersCount}/${vouchersList.length}` : vouchersList.length
        },
        {
          id: 'wa_bot',
          label: 'Login WhatsApp',
          icon: 'fa-brands fa-whatsapp',
          count: waBotState.status === 'connected' ? 'Aktif 24 Jam' : null,
          isSuccessBadge: waBotState.status === 'connected'
        },
        {
          id: 'gateway',
          label: 'Payment Gateway',
          icon: 'fa-solid fa-qrcode',
          count: gatewayConfig?.mode === 'self_qris' ? 'Self-QRIS' : 'JansPay',
          isSuccessBadge: gatewayConfig?.mode === 'self_qris'
        }
      ]
    },
    {
      heading: 'Pengguna & Sistem',
      items: [
        {
          id: 'users',
          label: 'Daftar Pengguna',
          icon: 'fa-solid fa-users-gear',
          count: registeredUsers.length
        },
        {
          id: 'activity',
          label: 'Aktivitas Live',
          icon: 'fa-solid fa-clock-rotate-left',
          count: activityLogs.length
        },
        {
          id: 'analytics',
          label: 'Analitik & Grafik',
          icon: 'fa-solid fa-chart-line',
          count: null
        },
        {
          id: 'backup',
          label: 'Backup & Pulihkan',
          icon: 'fa-solid fa-database',
          count: backupsList.length
        }
      ]
    }
  ];

  const allNavItems = adminNavSections.flatMap((sec) => sec.items);
  const currentNavItem = allNavItems.find((item) => item.id === activeAdminTab) || allNavItems[0];
  const wibTimeLabel = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });

  const selectAdminTab = (tabId) => {
    setActiveAdminTab(tabId);
    setIsMobileDrawerOpen(false);
  };

  const handleToggleNotificationSound = () => {
    const nextState = !adminSoundOn;
    setAdminSoundOn(nextState);
    setSoundEnabled(nextState);
    if (nextState) {
      playAdminOrderSound();
      showToast('Suara notifikasi pesanan AKTIF! (Bel berbunyi)', 'fa-volume-high text-success', 'success');
    } else {
      showToast('Suara notifikasi dibisukan (MUTE)', 'fa-volume-xmark text-muted', 'info');
    }
  };

  const handleTestNotificationChime = () => {
    playAdminOrderSound();
    showToast('🔔 Ting-Ting! Suara notifikasi pesanan berbunyi nyaring.', 'fa-volume-high text-cyan', 'info');
  };

  const adminInitialChar = ((adminSession?.username || 'A').trim().charAt(0) || 'A').toUpperCase();

  const renderSidebarInner = ({ isDrawer = false } = {}) => (
    <>
      <div className="sidebar-brand-lockup">
        <div className="sidebar-brand-left">
          <span className="sidebar-brand-badge">
            <i className="fa-solid fa-store"></i>
          </span>
          <div className="sidebar-brand-meta">
            <strong>ChaizStore</strong>
            <small>Admin Dashboard</small>
          </div>
        </div>
        {isDrawer && (
          <button
            type="button"
            className="mobile-drawer-close-btn"
            onClick={() => setIsMobileDrawerOpen(false)}
            aria-label="Tutup Menu"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        )}
      </div>

      {adminNavSections.map((section) => (
        <div key={section.heading} className="admin-sidebar-group">
          <span className="admin-sidebar-heading">{section.heading}</span>
          <div className="admin-sidebar-list">
            {section.items.map((item) => {
              const isActive = activeAdminTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`admin-sidebar-item ${isActive ? 'active' : ''}`}
                  onClick={() => selectAdminTab(item.id)}
                >
                  <span className="sidebar-item-icon">
                    <i className={item.icon}></i>
                  </span>
                  <span className="sidebar-item-label">{item.label}</span>
                  {item.count !== null && item.count !== undefined && (
                    <span
                      className={`sidebar-item-badge ${
                        item.alert ? 'badge-alert-pulse' : item.isSuccessBadge ? 'badge-success-solid' : ''
                      }`}
                    >
                      {typeof item.count === 'number' ? formatBadgeCount(item.count) : item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="sidebar-footer-dock">
        <div className="sidebar-admin-card">
          <span className="sidebar-admin-avatar">
            <img src="/chaizz.png" alt="Admin ChaizStore" className="admin-logo-avatar-img" />
          </span>
          <div className="sidebar-admin-info">
            <strong>{adminSession?.username || 'Administrator'}</strong>
            <span>Administrator</span>
          </div>
        </div>

        <div className="sidebar-sound-bar">
          <button
            type="button"
            className={adminSoundOn ? 'is-on' : 'is-off'}
            onClick={handleToggleNotificationSound}
            title={adminSoundOn ? 'Suara aktif. Klik untuk bisukan.' : 'Suara nonaktif. Klik untuk aktifkan.'}
          >
            <i className={`fa-solid ${adminSoundOn ? 'fa-bell' : 'fa-bell-slash'}`}></i>
            <span>{adminSoundOn ? 'Notif Suara ON' : 'Muted'}</span>
          </button>
          <button
            type="button"
            className="btn-test-chime"
            onClick={handleEnableAdminDeviceNotifications}
            title="Aktifkan & tes notifikasi tray + badge angka di HP"
            aria-label="Aktifkan notifikasi HP"
          >
            <i className="fa-solid fa-mobile-screen"></i>
          </button>
          <button
            type="button"
            className="btn-test-chime"
            onClick={handleTestNotificationChime}
            title="Tes suara notifikasi pesanan"
            aria-label="Tes suara"
          >
            <i className="fa-solid fa-volume-high"></i>
          </button>
        </div>

        {!isDrawer && (
          <button
            type="button"
            className={`sidebar-install-app-btn ${isAdminPwaInstalled ? 'is-installed' : ''}`}
            onClick={handleBannerOrNavInstallClick}
            title="Pasang Aplikasi ChaizAdmin di HP atau Desktop"
          >
            <i className="fa-solid fa-mobile-screen-button"></i>
            <span>{isAdminPwaInstalled ? 'Mode App Terpasang' : 'Download App HP'}</span>
          </button>
        )}

        {isDrawer && (
          <div className="drawer-mobile-shortcuts">
            <button
              type="button"
              onClick={() => {
                setIsMobileDrawerOpen(false);
                handleBannerOrNavInstallClick();
              }}
            >
              <i className="fa-solid fa-mobile-screen-button text-emerald"></i>
              <span>Download App</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsMobileDrawerOpen(false);
                window.open('/', '_blank');
              }}
            >
              <i className="fa-solid fa-store"></i>
              <span>Buka Toko</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsMobileDrawerOpen(false);
                setNewUsername(adminSession?.username || 'chaiz');
                setIsChangeCredsOpen(true);
              }}
            >
              <i className="fa-solid fa-key"></i>
              <span>Akun &amp; PIN</span>
            </button>
            <button
              type="button"
              onClick={toggleAdminTheme}
            >
              <i className={`fa-solid ${adminTheme === 'obsidian' ? 'fa-sun' : 'fa-moon'}`}></i>
              <span>{adminTheme === 'obsidian' ? 'Mode Terang' : 'Mode Gelap'}</span>
            </button>
            <button
              type="button"
              className="is-danger"
              onClick={() => {
                setIsMobileDrawerOpen(false);
                handleLogout();
              }}
            >
              <i className="fa-solid fa-right-from-bracket"></i>
              <span>Logout</span>
            </button>
          </div>
        )}
      </div>
    </>
  );

  const combinedTotalRevenue = (ordersStats.totalRevenue || 0) + (depositsStats.totalApprovedAmount || 0);
  const activeDashDay = hoveredDashDay !== null ? dashboard7Days.days[hoveredDashDay] : null;

  return (
    <div className="admin-dashboard-wrapper" data-admin-theme={adminTheme}>
      {/* Top Dashboard Header Bar */}
      <header className="admin-navbar admin-command-topbar">
        <div className="admin-nav-container">
          <div className="admin-brand-group">
            <button
              type="button"
              className="admin-hamburger-btn"
              onClick={() => setIsMobileDrawerOpen(true)}
              aria-label="Buka Menu Navigasi Admin"
            >
              <i className="fa-solid fa-bars"></i>
            </button>

            <div className="dash-topbar-crumb">
              <span className="crumb-root">ChaizStore Admin</span>
              <span className="crumb-sep">/</span>
              <h1 className="crumb-current">{currentNavItem?.label || 'Dashboard'}</h1>
            </div>

            <div
              className={`admin-status-chip ${isServerOnline ? 'is-server' : 'is-cloud'}`}
              title={isServerOnline ? 'Node.js Server + Socket.io Online' : 'Mode Firebase Cloud Realtime Aktif'}
            >
              <span className="pulse-dot"></span>
              <span className="btn-label-hide-mobile">{isServerOnline ? 'Node 0ms' : 'Cloud Live'}</span>
            </div>
          </div>

          <div className="admin-nav-actions">
            <div className="admin-clock-chip" title="Waktu Server Lokal">
              <span className="live-dot-mini"></span>
              <span>{wibTimeLabel} WIB</span>
            </div>

            <button
              type="button"
              className="admin-nav-btn mobile-only-inline"
              onClick={handleToggleNotificationSound}
              title={adminSoundOn ? 'Suara Notif Aktif (Ketuk untuk Mute)' : 'Suara Dibisukan (Ketuk untuk Aktifkan)'}
              aria-label="Toggle suara notifikasi"
              style={{
                color: adminSoundOn ? '#34d399' : '#fca5a5',
                borderColor: adminSoundOn ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'
              }}
            >
              <i className={`fa-solid ${adminSoundOn ? 'fa-bell' : 'fa-bell-slash'}`}></i>
            </button>

            <button
              type="button"
              className={`admin-nav-btn btn-install-app ${adminDeferredPrompt ? 'is-ready' : ''} ${isAdminPwaInstalled ? 'is-installed' : ''}`}
              onClick={handleBannerOrNavInstallClick}
              title={isAdminPwaInstalled ? 'Aplikasi ChaizAdmin aktif' : 'Download / Pasang Aplikasi ChaizAdmin ke HP'}
            >
              <i className="fa-solid fa-mobile-screen-button"></i>
              <span className="btn-label-hide-mobile">{isAdminPwaInstalled ? 'App Aktif' : 'App HP'}</span>
            </button>

            <button
              type="button"
              className="admin-nav-btn btn-theme-switch"
              onClick={toggleAdminTheme}
              title={adminTheme === 'obsidian' ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap'}
            >
              <i className={`fa-solid ${adminTheme === 'obsidian' ? 'fa-sun' : 'fa-moon'}`}></i>
              <span className="btn-label-hide-mobile">{adminTheme === 'obsidian' ? 'Terang' : 'Gelap'}</span>
            </button>

            <button
              type="button"
              className="admin-nav-btn btn-sync-cloud"
              onClick={handleForceCloudSync}
              disabled={isRefreshingOrders}
              title="Sinkronkan ulang seluruh data dari Cloud Firebase"
            >
              <i className={`fa-solid fa-cloud-arrow-down ${isRefreshingOrders ? 'fa-spin' : ''}`}></i>
              <span className="btn-label-hide-mobile">{isRefreshingOrders ? 'Sinkron...' : 'Sync'}</span>
            </button>

            <button
              type="button"
              className="admin-nav-btn btn-store admin-mobile-hide"
              onClick={() => window.open('/', '_blank')}
              title="Buka Website Toko Utama di Tab Baru"
            >
              <i className="fa-solid fa-arrow-up-right-from-square"></i>
              <span className="btn-label-hide-mobile">Toko</span>
            </button>

            <button
              type="button"
              className="admin-nav-btn btn-settings admin-mobile-hide"
              onClick={() => {
                setNewUsername(adminSession?.username || 'chaiz');
                setIsChangeCredsOpen(true);
              }}
              title="Keamanan Akun, Password & PIN Admin"
            >
              <i className="fa-solid fa-shield-halved"></i>
              <span className="btn-label-hide-mobile">Akun &amp; PIN</span>
            </button>

            <button
              type="button"
              className="admin-nav-btn btn-logout"
              onClick={handleLogout}
              title="Keluar dari Portal Admin"
            >
              <i className="fa-solid fa-right-from-bracket"></i>
              <span className="btn-label-hide-mobile">Logout</span>
            </button>
          </div>
        </div>

        {/* Tablet Compact Horizontal Pill Strip (769px - 1023px) */}
        <nav className="admin-mobile-tabstrip" aria-label="Menu Admin">
          {allNavItems.map((item) => {
            const isActive = activeAdminTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`admin-mobile-pill ${isActive ? 'active' : ''}`}
                onClick={() => selectAdminTab(item.id)}
              >
                <i className={item.icon}></i>
                <span>{item.label}</span>
                {item.count !== null && item.count !== undefined && (
                  <strong className={`mobile-pill-count ${item.alert ? 'is-alert' : ''}`}>
                    {item.count}
                  </strong>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Slide-Out Tablet Drawer (769px-1023px) & Native Mobile Bottom App Sheet (<= 768px) */}
      {isMobileDrawerOpen && (
        <>
          <div
            className="admin-drawer-backdrop"
            onClick={() => setIsMobileDrawerOpen(false)}
          />
          <aside className="admin-mobile-drawer" aria-label="Menu Sidebar Tablet">
            {renderSidebarInner({ isDrawer: true })}
          </aside>

          <div
            className="mobile-app-sheet-backdrop"
            onClick={() => setIsMobileDrawerOpen(false)}
          />
          <section className="mobile-app-sheet" aria-label="Menu Navigasi HP">
            <div className="sheet-drag-handle" onClick={() => setIsMobileDrawerOpen(false)} />

            <div className="mobile-sheet-header">
              <div className="mobile-sheet-user">
                <span className="mobile-sheet-avatar">
                  <img src="/chaizz.png" alt="Admin ChaizStore" className="admin-logo-avatar-img" />
                </span>
                <div>
                  <strong>{adminSession?.username || 'Administrator'}</strong>
                  <span>ChaizStore Admin &bull; {isServerOnline ? 'Node 0ms' : 'Cloud Live'}</span>
                </div>
              </div>
              <button
                type="button"
                className="mobile-drawer-close-btn"
                onClick={() => setIsMobileDrawerOpen(false)}
                aria-label="Tutup Menu"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <span className="mobile-sheet-section-label">Semua Menu Admin</span>
            <div className="mobile-sheet-grid">
              {allNavItems.map((item) => {
                const isActive = activeAdminTab === item.id;
                return (
                  <button
                    key={`sheet-${item.id}`}
                    type="button"
                    className={`sheet-app-tile ${isActive ? 'is-active' : ''}`}
                    onClick={() => selectAdminTab(item.id)}
                  >
                    {item.count !== null && item.count !== undefined && (
                      <strong className={`sheet-tile-badge ${item.alert ? 'is-alert' : ''}`}>
                        {item.count}
                      </strong>
                    )}
                    <span className="sheet-tile-icon">
                      <i className={item.icon}></i>
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <span className="mobile-sheet-section-label">Kontrol Cepat HP</span>
            <div className="mobile-sheet-controls">
              <button
                type="button"
                className={`mobile-sheet-ctrl-btn ${adminSoundOn ? 'is-sound-on' : 'is-sound-off'}`}
                onClick={handleToggleNotificationSound}
              >
                <i className={`fa-solid ${adminSoundOn ? 'fa-bell' : 'fa-bell-slash'}`}></i>
                <span>{adminSoundOn ? 'Bel: Aktif' : 'Bel: Muted'}</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-ctrl-btn"
                onClick={handleTestNotificationChime}
              >
                <i className="fa-solid fa-volume-high"></i>
                <span>Tes Suara Bel</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-ctrl-btn is-install-app"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  handleBannerOrNavInstallClick();
                }}
              >
                <i className="fa-solid fa-mobile-screen-button"></i>
                <span>{isAdminPwaInstalled ? 'Info App Admin' : 'Download App HP'}</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-ctrl-btn"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  window.open('/', '_blank');
                }}
              >
                <i className="fa-solid fa-store"></i>
                <span>Buka Toko</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-ctrl-btn"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  setNewUsername(adminSession?.username || 'chaiz');
                  setIsChangeCredsOpen(true);
                }}
              >
                <i className="fa-solid fa-key"></i>
                <span>Akun &amp; PIN</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-ctrl-btn"
                onClick={toggleAdminTheme}
              >
                <i className={`fa-solid ${adminTheme === 'obsidian' ? 'fa-sun' : 'fa-moon'}`}></i>
                <span>{adminTheme === 'obsidian' ? 'Mode Terang' : 'Mode Gelap'}</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-ctrl-btn"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  handleForceCloudSync();
                }}
              >
                <i className={`fa-solid fa-cloud-arrow-down ${isRefreshingOrders ? 'fa-spin' : ''}`}></i>
                <span>Sync Cloud</span>
              </button>

              <button
                type="button"
                className="mobile-sheet-ctrl-btn is-logout"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  handleLogout();
                }}
              >
                <i className="fa-solid fa-right-from-bracket"></i>
                <span>Keluar dari Portal Admin (Logout)</span>
              </button>
            </div>
          </section>
        </>
      )}

      {/* Workspace Body: Left Sidebar (Desktop) + Main Dashboard Stage */}
      <div className="admin-workspace-shell">
        <aside className="admin-sidebar" aria-label="Navigasi Sidebar Admin">
          {renderSidebarInner()}
        </aside>

        <main className="admin-main-container">
          {!isAdminPwaInstalled && !isAdminInstallBannerDismissed && activeAdminTab !== 'chat' && (
            <div className="admin-mobile-install-banner" role="region" aria-label="Pasang Aplikasi ChaizAdmin">
              <div className="admin-install-banner-left">
                <img src="/admin-icon-192.png" alt="ChaizAdmin" className="admin-install-banner-icon" />
                <div className="admin-install-banner-text">
                  <strong>
                    <span>ChaizAdmin</span> <span className="admin-install-banner-pill">App HP</span>
                  </strong>
                  <small>Pesanan &amp; chat instan di layar utama</small>
                </div>
              </div>
              <div className="admin-install-banner-actions">
                {!adminDeferredPrompt && isAdminApkReady ? (
                  <a
                    href="/ChaizAdmin.apk"
                    download="ChaizAdmin.apk"
                    className="admin-install-banner-cta"
                    onClick={() => {
                      showToast('Mengunduh ChaizAdmin.apk ke perangkat Anda...', 'fa-download', 'success');
                    }}
                  >
                    <i className="fa-solid fa-download"></i>
                    <span>Download</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    className="admin-install-banner-cta"
                    onClick={handleBannerOrNavInstallClick}
                  >
                    <i className="fa-solid fa-download"></i>
                    <span>Download</span>
                  </button>
                )}
                <button
                  type="button"
                  className="admin-install-banner-close"
                  onClick={handleDismissAdminInstallBanner}
                  aria-label="Tutup banner download app"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            </div>
          )}

          <div className="admin-tab-viewport" key={activeAdminTab}>

        {/* ===================================================================
            MENU 0: OVERVIEW DASHBOARD (HALAMAN UTAMA)
            =================================================================== */}
        {activeAdminTab === 'dashboard' && (
          <div className="dash-overview">
            {/* Top Welcome Row */}
            <section className="dash-page-header">
              <div>
                <h2>Dashboard Overview</h2>
                <p>Ringkasan performa penjualan, antrean pesanan, deposit dompet, dan status pengguna secara realtime.</p>
              </div>
              <div className="dash-header-actions">
                <button
                  type="button"
                  className="dash-btn-ghost"
                  onClick={() => {
                    reloadAllData();
                    showToast('Data dashboard diperbarui!', 'fa-arrows-rotate', 'info');
                  }}
                >
                  <i className="fa-solid fa-arrows-rotate"></i>
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  className="dash-btn-ghost"
                  onClick={() => selectAdminTab('analytics')}
                >
                  <i className="fa-solid fa-chart-line"></i>
                  <span>Analitik</span>
                </button>
                <button
                  type="button"
                  className="dash-btn-primary"
                  onClick={() => selectAdminTab('orders')}
                >
                  <i className="fa-solid fa-receipt"></i>
                  <span>Proses Pesanan</span>
                </button>
              </div>
            </section>

            {/* Row 1: 4 Main Dashboard KPI Cards */}
            <section className="dash-kpi-grid" aria-label="Metrik Utama">
              <button type="button" className="dash-kpi-card" onClick={() => selectAdminTab('analytics')}>
                <div className="dash-kpi-top">
                  <span className="dash-kpi-label">Total Omset Masuk</span>
                  <i className="fa-solid fa-wallet dash-kpi-icon"></i>
                </div>
                <strong className="dash-kpi-value">Rp {combinedTotalRevenue.toLocaleString('id-ID')}</strong>
                <div className="dash-kpi-foot">
                  <span className="dash-pill is-emerald">{ordersStats.completed} selesai</span>
                  <span>Order + Deposit Lunas</span>
                </div>
              </button>

              <button type="button" className="dash-kpi-card" onClick={() => selectAdminTab('orders')}>
                <div className="dash-kpi-top">
                  <span className="dash-kpi-label">Total Pesanan</span>
                  <i className="fa-solid fa-receipt dash-kpi-icon"></i>
                </div>
                <strong className="dash-kpi-value">{ordersStats.total}</strong>
                <div className="dash-kpi-foot">
                  <span className={`dash-pill ${pendingOrdersCount > 0 ? 'is-amber' : 'is-emerald'}`}>
                    {pendingOrdersCount > 0 ? `${pendingOrdersCount} Menunggu` : 'Semua Terproses'}
                  </span>
                  <span>Rp {ordersStats.totalRevenue.toLocaleString('id-ID')}</span>
                </div>
              </button>

              <button type="button" className="dash-kpi-card" onClick={() => selectAdminTab('deposits')}>
                <div className="dash-kpi-top">
                  <span className="dash-kpi-label">Deposit Dompet</span>
                  <i className="fa-solid fa-money-bill-transfer dash-kpi-icon"></i>
                </div>
                <strong className="dash-kpi-value">{depositsStats.total}</strong>
                <div className="dash-kpi-foot">
                  <span className={`dash-pill ${pendingDepositsCount > 0 ? 'is-rose' : 'is-indigo'}`}>
                    {pendingDepositsCount > 0 ? `${pendingDepositsCount} Antre QRIS` : `${depositsStats.approvedCount} Lunas`}
                  </span>
                  <span>Rp {depositsStats.totalApprovedAmount.toLocaleString('id-ID')}</span>
                </div>
              </button>

              <button type="button" className="dash-kpi-card" onClick={() => selectAdminTab('users')}>
                <div className="dash-kpi-top">
                  <span className="dash-kpi-label">Pengguna & Stok</span>
                  <i className="fa-solid fa-users dash-kpi-icon"></i>
                </div>
                <strong className="dash-kpi-value">{userStats.total}</strong>
                <div className="dash-kpi-foot">
                  <span className="dash-pill is-emerald">{userStats.onlineCount} Online</span>
                  <span>{gudangStats.totalStock} stok di {gudangStats.totalProducts} produk</span>
                </div>
              </button>
            </section>

            {/* Row 2: 7-Day Revenue Bar Chart + Priority Queue Panel */}
            <section className="dash-main-grid">
              <div className="dash-card">
                <div className="dash-card-head">
                  <div>
                    <h3>Pendapatan 7 Hari Terakhir</h3>
                    <span>Gabungan pesanan masuk & deposit dompet disetujui</span>
                  </div>
                  <button
                    type="button"
                    className="dash-link-btn"
                    onClick={() => selectAdminTab('analytics')}
                  >
                    <span>Detail Grafik</span>
                    <i className="fa-solid fa-chevron-right"></i>
                  </button>
                </div>

                <div className="dash-chart-summary">
                  <strong className="dash-chart-total">Rp {dashboard7Days.total7Rev.toLocaleString('id-ID')}</strong>
                  <span className="dash-chart-hover-info">
                    {activeDashDay
                      ? `${activeDashDay.fullDate}: Rp ${activeDashDay.revenue.toLocaleString('id-ID')} (${activeDashDay.orders} order)`
                      : `Total ${dashboard7Days.total7Orders} order dalam 7 hari`}
                  </span>
                </div>

                <div className="dash-bar-plot">
                  {dashboard7Days.days.map((day, idx) => {
                    const heightPct = day.revenue > 0 ? Math.max(8, Math.round((day.revenue / dashboard7Days.maxRev) * 100)) : 3;
                    const compactVal =
                      day.revenue >= 1000000
                        ? `${(day.revenue / 1000000).toFixed(1).replace('.0', '')}jt`
                        : day.revenue >= 1000
                          ? `${Math.round(day.revenue / 1000)}rb`
                          : day.revenue > 0
                            ? `${day.revenue}`
                            : '';
                    return (
                      <div
                        key={day.key}
                        className={`dash-bar-col ${hoveredDashDay === idx ? 'is-active' : ''}`}
                        onMouseEnter={() => setHoveredDashDay(idx)}
                        onMouseLeave={() => setHoveredDashDay(null)}
                      >
                        <div className="dash-bar-track">
                          {compactVal && <span className="dash-bar-val">{compactVal}</span>}
                          <div className="dash-bar-fill" style={{ height: `${heightPct}%` }} />
                        </div>
                        <span className="dash-bar-label">{day.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="dash-card">
                <div className="dash-card-head">
                  <div>
                    <h3>Perlu Tindakan</h3>
                    <span>Antrean operasional yang perlu dicek</span>
                  </div>
                </div>

                <div className="dash-queue-list">
                  <button type="button" className="dash-queue-item" onClick={() => selectAdminTab('orders')}>
                    <div className="dash-queue-left">
                      <span className={`dash-queue-dot ${pendingOrdersCount > 0 ? 'is-amber' : 'is-emerald'}`}></span>
                      <span>Pesanan Menunggu Kirim</span>
                    </div>
                    <div className="dash-queue-right">
                      <span>{pendingOrdersCount} order</span>
                      <i className="fa-solid fa-chevron-right"></i>
                    </div>
                  </button>

                  <button type="button" className="dash-queue-item" onClick={() => selectAdminTab('deposits')}>
                    <div className="dash-queue-left">
                      <span className={`dash-queue-dot ${pendingDepositsCount > 0 ? 'is-sky' : 'is-emerald'}`}></span>
                      <span>Verifikasi Deposit QRIS</span>
                    </div>
                    <div className="dash-queue-right">
                      <span>{pendingDepositsCount} baru</span>
                      <i className="fa-solid fa-chevron-right"></i>
                    </div>
                  </button>

                  <button type="button" className="dash-queue-item" onClick={() => selectAdminTab('gudang')}>
                    <div className="dash-queue-left">
                      <span className={`dash-queue-dot ${gudangStats.lowStockCount > 0 ? 'is-rose' : 'is-emerald'}`}></span>
                      <span>Stok Produk Menipis (&le; 3)</span>
                    </div>
                    <div className="dash-queue-right">
                      <span>{gudangStats.lowStockCount} item</span>
                      <i className="fa-solid fa-chevron-right"></i>
                    </div>
                  </button>

                  <button type="button" className="dash-queue-item" onClick={() => selectAdminTab('vouchers')}>
                    <div className="dash-queue-left">
                      <span className="dash-queue-dot is-emerald"></span>
                      <span>Voucher Promo Aktif</span>
                    </div>
                    <div className="dash-queue-right">
                      <span>{activeVouchersCount} aktif</span>
                      <i className="fa-solid fa-chevron-right"></i>
                    </div>
                  </button>
                </div>

                <div className="dash-shortcuts-grid">
                  <button type="button" className="dash-shortcut-btn" onClick={() => selectAdminTab('gudang')}>
                    <i className="fa-solid fa-boxes-stacked"></i>
                    <span>Restock</span>
                  </button>
                  <button type="button" className="dash-shortcut-btn" onClick={() => selectAdminTab('vouchers')}>
                    <i className="fa-solid fa-ticket"></i>
                    <span>Voucher</span>
                  </button>
                  <button type="button" className="dash-shortcut-btn" onClick={() => selectAdminTab('users')}>
                    <i className="fa-solid fa-users"></i>
                    <span>Pengguna</span>
                  </button>
                  <button type="button" className="dash-shortcut-btn" onClick={() => selectAdminTab('backup')}>
                    <i className="fa-solid fa-database"></i>
                    <span>Backup</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Row 3: Recent Orders & Recent Activities Feed */}
            <section className="dash-feeds-grid">
              <div className="dash-card">
                <div className="dash-card-head">
                  <div>
                    <h3>Pesanan Terbaru</h3>
                    <span>5 transaksi masuk paling baru</span>
                  </div>
                  <button type="button" className="dash-link-btn" onClick={() => selectAdminTab('orders')}>
                    <span>Lihat Semua</span>
                    <i className="fa-solid fa-chevron-right"></i>
                  </button>
                </div>

                {adminOrdersList.length === 0 ? (
                  <div className="dash-empty-box">Belum ada pesanan yang masuk.</div>
                ) : (
                  <div className="dash-feed-list">
                    {adminOrdersList.slice(0, 5).map((order, i) => {
                      const oVal = Number(order?.total ?? order?.price) || 0;
                      const st = order?.status || 'processing';
                      const pillClass = st === 'completed' ? 'is-emerald' : st === 'rejected' ? 'is-rose' : 'is-amber';
                      const stLabel = st === 'completed' ? 'Selesai' : st === 'rejected' ? 'Ditolak' : 'Diproses';
                      return (
                        <div key={order?.id || `dash-ord-${i}`} className="dash-feed-row">
                          <div className="dash-feed-left">
                            <span className="dash-feed-avatar">
                              <i className="fa-solid fa-bag-shopping"></i>
                            </span>
                            <div className="dash-feed-meta">
                              <strong>{order?.productName || 'Pesanan Toko'}</strong>
                              <small>{order?.customerName || order?.customerEmail || 'Pembeli'}</small>
                            </div>
                          </div>
                          <div className="dash-feed-right">
                            <strong className="dash-feed-amount">Rp {oVal.toLocaleString('id-ID')}</strong>
                            <span className={`dash-pill ${pillClass}`}>{stLabel}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="dash-card">
                <div className="dash-card-head">
                  <div>
                    <h3>Aktivitas Pengguna Terbaru</h3>
                    <span>Log interaksi terkini di website toko</span>
                  </div>
                  <button type="button" className="dash-link-btn" onClick={() => selectAdminTab('activity')}>
                    <span>Lihat Semua</span>
                    <i className="fa-solid fa-chevron-right"></i>
                  </button>
                </div>

                {activityLogs.length === 0 ? (
                  <div className="dash-empty-box">Belum ada catatan aktivitas terbaru.</div>
                ) : (
                  <div className="dash-feed-list">
                    {activityLogs.slice(0, 5).map((act, i) => {
                      const uName = act?.userName || act?.userEmail || 'Pengguna';
                      const initial = (uName.trim().charAt(0) || 'U').toUpperCase();
                      return (
                        <div key={act?.id || `dash-act-${i}`} className="dash-feed-row">
                          <div className="dash-feed-left">
                            <span className="dash-feed-avatar">{initial}</span>
                            <div className="dash-feed-meta">
                              <strong>{uName}</strong>
                              <small>{act?.description || act?.actionType || 'Aktivitas pengguna'}</small>
                            </div>
                          </div>
                          <div className="dash-feed-right">
                            <span className="dash-feed-time">{formatTimeAgo(act?.timestamp || act?.createdAt)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* ===================================================================
            MENU 1: JUMLAH & DAFTAR PENGGUNA (DENGAN FITUR BANNED PENGGUNA)
            =================================================================== */}
        {activeAdminTab === 'users' && (
          <div className="tab-pane-content">
            {/* Header & Quick Action Bar */}
            <section className="admin-welcome-bar">
              <div className="welcome-text">
                <h2>Jumlah & Daftar Pengguna</h2>
                <p>
                  Pantau seluruh pengguna yang pernah login ke web toko. Admin dapat memantau presensi <strong>🟢 Sedang Online</strong> vs <strong>⚪ Offline</strong>, status <strong>Masih Login</strong> vs <strong>Log Out</strong>, serta melakukan <strong>🚫 Banned Sementara</strong> (durasi dapat diatur) maupun <strong>⛔ Banned Permanen</strong> langsung dari sini.
                </p>
              </div>

              <div className="admin-quick-actions">
                <button
                  type="button"
                  className="admin-action-btn action-refresh"
                  onClick={() => {
                    reloadAllData();
                    showToast('Data pengguna dimuat ulang!', 'fa-arrows-rotate');
                  }}
                  title="Muat ulang data pengguna"
                >
                  <i className="fa-solid fa-arrows-rotate"></i>
                  <span>Refresh</span>
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-export-csv"
                  onClick={handleExportUsersCSV}
                  title="Unduh daftar pengguna format Excel / CSV"
                >
                  <i className="fa-solid fa-file-csv"></i>
                  <span>Export CSV</span>
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-demo"
                  onClick={handleSimulateActiveUser}
                  title="Tambahkan simulasi user sedang aktif"
                >
                  <i className="fa-solid fa-user-plus"></i>
                  <span>Simulasi User Aktif</span>
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-backup-data"
                  onClick={() => setActiveAdminTab('backup')}
                  title="Buka Fitur Backup Data sebelum atau sesudah reset pengguna"
                >
                  <i className="fa-solid fa-database"></i>
                  <span>Fitur Backup Data</span>
                </button>

                {registeredUsers.length > 0 && (
                  <button
                    type="button"
                    className="admin-action-btn action-clear"
                    onClick={handleResetUsers}
                    title="Kosongkan daftar pengguna (otomatis dibuatkan backup terlebih dahulu)"
                  >
                    <i className="fa-solid fa-trash-can"></i>
                    <span>Reset Pengguna</span>
                  </button>
                )}
              </div>
            </section>

            {/* 5 Stats Cards Pengguna */}
            <section className="admin-stats-grid">
              <div className="admin-stat-card card-total">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-users"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Total Pengguna Terdaftar</span>
                  <strong className="stat-value">{userStats.total}</strong>
                  <small className="stat-sub">Akun yang pernah login ke toko</small>
                </div>
              </div>

              <div className="admin-stat-card card-today">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-circle-dot text-success pulse-anim"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Sedang Online Sekarang</span>
                  <strong className="stat-value text-success">{userStats.onlineCount}</strong>
                  <small className="stat-sub">Aktif dalam 40 detik terakhir</small>
                </div>
              </div>

              <div className="admin-stat-card card-total">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-key text-cyan"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Masih Login (Sesi Aktif)</span>
                  <strong className="stat-value text-cyan">{userStats.loggedInCount}</strong>
                  <small className="stat-sub">Sesi login masih tersimpan</small>
                </div>
              </div>

              <div className="admin-stat-card card-local">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-right-from-bracket text-muted"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Sudah Log Out</span>
                  <strong className="stat-value">{userStats.loggedOutCount}</strong>
                  <small className="stat-sub">Telah klik keluar dari akun</small>
                </div>
              </div>

              <div className="admin-stat-card card-banned">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-user-slash text-danger"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Terkena Sanksi Banned</span>
                  <strong className="stat-value text-danger">{userStats.bannedCount}</strong>
                  <small className="stat-sub">Diblokir sementara / permanen</small>
                </div>
              </div>

              <div
                className={`admin-stat-card card-visits ${userFilter === 'visits' ? 'active' : ''}`}
                onClick={() => setUserFilter('visits')}
                style={{ cursor: 'pointer' }}
                title="Klik untuk melihat seluruh riwayat kunjungan Gmail & pengunjung toko"
              >
                <div className="stat-card-icon">
                  <i className="fa-solid fa-shoe-prints text-indigo"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Riwayat Kunjungan</span>
                  <strong className="stat-value text-indigo">{permanentVisits.length}</strong>
                  <small className="stat-sub">Gmail tercatat abadi & permanen</small>
                </div>
              </div>
            </section>

            {/* Filter & Search Bar Pengguna */}
            <section className="admin-table-controls">
              <div className="admin-filter-pills">
                <button
                  type="button"
                  className={`filter-pill ${userFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setUserFilter('all')}
                >
                  <i className="fa-solid fa-list"></i> Semua ({registeredUsers.length})
                </button>

                <button
                  type="button"
                  className={`filter-pill filter-pill-online ${userFilter === 'online' ? 'active' : ''}`}
                  onClick={() => setUserFilter('online')}
                >
                  <span className="online-dot"></span> Sedang Online ({userStats.onlineCount})
                </button>

                <button
                  type="button"
                  className={`filter-pill ${userFilter === 'offline' ? 'active' : ''}`}
                  onClick={() => setUserFilter('offline')}
                >
                  <span className="offline-dot"></span> Offline ({userStats.offlineCount})
                </button>

                <button
                  type="button"
                  className={`filter-pill ${userFilter === 'logged_in' ? 'active' : ''}`}
                  onClick={() => setUserFilter('logged_in')}
                >
                  <i className="fa-solid fa-key text-cyan"></i> Masih Login ({userStats.loggedInCount})
                </button>

                <button
                  type="button"
                  className={`filter-pill ${userFilter === 'logged_out' ? 'active' : ''}`}
                  onClick={() => setUserFilter('logged_out')}
                >
                  <i className="fa-solid fa-right-from-bracket text-muted"></i> Log Out ({userStats.loggedOutCount})
                </button>

                <button
                  type="button"
                  className={`filter-pill filter-pill-banned ${userFilter === 'banned' ? 'active' : ''}`}
                  onClick={() => setUserFilter('banned')}
                >
                  <i className="fa-solid fa-ban text-danger"></i> Terkena Banned ({userStats.bannedCount})
                </button>

                <button
                  type="button"
                  className={`filter-pill filter-pill-visits ${userFilter === 'visits' ? 'active' : ''}`}
                  onClick={() => setUserFilter('visits')}
                  title="Lihat riwayat akun Gmail yang pernah berkunjung & aktivitas yang sedang dilakukan"
                >
                  <i className="fa-solid fa-shoe-prints text-indigo"></i> Kunjungan ({permanentVisits.length})
                </button>
              </div>

              <div className="admin-search-wrapper">
                <i className="fa-solid fa-magnifying-glass search-icon"></i>
                <input
                  type="text"
                  className="admin-search-input"
                  placeholder="Cari nama, email, alasan banned, perangkat..."
                  value={userSearchQuery}
                  onChange={(e) => setUserSearchQuery(e.target.value)}
                />
                {userSearchQuery && (
                  <button
                    type="button"
                    className="clear-search-btn"
                    onClick={() => setUserSearchQuery('')}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            </section>

            {/* Tabel Daftar Pengguna / Tabel Riwayat Kunjungan Pengunjung */}
            {userFilter === 'visits' ? (
              <section className="admin-table-card table-card-visits">
                {/* Header Banner Khusus Riwayat Kunjungan Permanen */}
                <div className="visits-banner-header">
                  <div className="banner-left">
                    <div className="banner-badge-row">
                      <span className="visits-badge-pill">
                        <i className="fa-solid fa-shield-halved text-cyan"></i> RIWAYAT KUNJUNGAN PERMANEN
                      </span>
                      <span className="visits-badge-locked">
                        <i className="fa-solid fa-lock text-warning"></i> Tidak Dapat Dihapus (Permanen)
                      </span>
                    </div>
                    <h3 className="visits-title">
                      Daftar Akun Gmail & Riwayat Pengunjung Toko ({filteredVisits.length} Kunjungan Tercatat)
                    </h3>
                    <p className="visits-subtitle">
                      Mencatat siapa saja akun Gmail yang pernah berkunjung ke toko dan <strong>aktivitas apa yang sedang atau pernah mereka lakukan</strong> secara realtime. Riwayat ini tersimpan abadi sebagai arsip pengunjung toko.
                    </p>
                  </div>
                  <div className="banner-right">
                    <div className="visits-stat-badge">
                      <i className="fa-solid fa-shoe-prints text-indigo"></i>
                      <strong>{filteredVisits.length}</strong>
                      <span>Kunjungan</span>
                    </div>
                  </div>
                </div>

                <div className="table-responsive desktop-table-only">
                  <table className="admin-users-table visits-table">
                    <thead>
                      <tr>
                        <th>No</th>
                        <th>Pengunjung & Gmail</th>
                        <th>Aktivitas Sedang Dilakukan (Lagi Ngapain)</th>
                        <th>Presensi Kunjungan</th>
                        <th>Status Sanksi</th>
                        <th>Status Respon Catatan</th>
                        <th>Waktu Masuk & Terakhir</th>
                        <th>Perangkat</th>
                        <th style={{ textAlign: 'center' }}>Kelola & Tindakan</th>
                        <th style={{ textAlign: 'center' }}>Status Riwayat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVisits.length === 0 ? (
                        <tr>
                          <td colSpan="10" className="empty-table-state">
                            <div className="empty-box">
                              <i className="fa-solid fa-shoe-prints empty-icon text-indigo"></i>
                              <h3>Belum Ada Riwayat Kunjungan</h3>
                              <p>
                                {userSearchQuery
                                  ? `Tidak ada data kunjungan yang cocok dengan pencarian "${userSearchQuery}".`
                                  : 'Setiap kali ada pelanggan atau akun Gmail berkunjung ke toko, data dan aktivitas mereka otomatis dicatat permanen di sini.'}
                              </p>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        filteredVisits.map((v, index) => {
                          const online = isVisitOnline(v);
                          const isGmail = (v.email || '').toLowerCase().includes('@gmail.com');
                          const banInfo = isUserBanned(v);
                          const isBanned = Boolean(banInfo.isBanned);
                          const isPermanentBan = isBanned && banInfo.banType === 'permanent';
                          const notice = v.adminNotice;

                          return (
                            <tr key={v.id || v.userId || index} className={`user-log-row ${online ? 'row-user-online' : ''} ${isBanned ? 'row-user-banned' : ''}`}>
                              <td className="col-num">{index + 1}</td>

                              {/* Pengunjung & Gmail */}
                              <td className="col-user">
                                <div className="user-cell-wrap">
                                  <div className="avatar-with-presence">
                                    {v.picture ? (
                                      <img
                                        src={v.picture}
                                        alt={v.name}
                                        className="user-avatar-small"
                                        referrerPolicy="no-referrer"
                                        onError={(e) => {
                                          e.target.style.display = 'none';
                                        }}
                                      />
                                    ) : (
                                      <div className="user-avatar-initial" style={{ background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)' }}>
                                        {(v.name || 'G').charAt(0).toUpperCase()}
                                      </div>
                                    )}
                                    <span className={`avatar-status-badge ${online ? 'status-online' : 'status-offline'}`}></span>
                                  </div>
                                  <div className="user-name-box">
                                    <div className="user-name-row">
                                      <strong>{v.name || 'Pengunjung Chaiz'}</strong>
                                      {isGmail && (
                                        <span className="gmail-badge" title="Akun Terverifikasi Google Gmail">
                                          <i className="fa-brands fa-google text-danger"></i> Gmail
                                        </span>
                                      )}
                                    </div>
                                    <div className="email-copy-row">
                                      <span className="email-subtext">{v.email || 'tanpa_email@chaizstore.id'}</span>
                                      {v.email && (
                                        <button
                                          type="button"
                                          className="copy-email-mini-btn"
                                          onClick={() => {
                                            navigator.clipboard?.writeText(v.email);
                                            showToast(`Gmail ${v.email} disalin!`, 'fa-copy');
                                          }}
                                          title="Salin Gmail"
                                        >
                                          <i className="fa-regular fa-copy"></i>
                                        </button>
                                      )}
                                    </div>
                                    <span className="user-id-sub">Total Kunjungan: {v.totalVisitsCount || 1}x</span>
                                  </div>
                                </div>
                              </td>

                              {/* Aktivitas Sedang Dilakukan (Lagi Ngapain) */}
                              <td className="col-activity-now">
                                <div className="visit-activity-cell">
                                  <div className={`activity-live-box ${online ? 'active-glow' : 'idle-box'}`}>
                                    <div className="activity-icon-wrap">
                                      <i className={`fa-solid ${online ? 'fa-bolt text-warning pulse-anim' : 'fa-clock-rotate-left text-muted'}`}></i>
                                    </div>
                                    <div className="activity-info">
                                      <div className="activity-header-line">
                                        <span className={`status-pill-small ${online ? 'pill-live' : 'pill-past'}`}>
                                          {online ? 'SEDANG DILAKUKAN' : 'AKTIVITAS TERAKHIR'}
                                        </span>
                                        <small className="activity-ago">{formatTimeAgo(v.lastActiveAt)}</small>
                                      </div>
                                      <strong className="activity-desc-text">
                                        {v.currentActivity || 'Menjelajahi halaman toko ChaizStore'}
                                      </strong>
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Presensi Kunjungan */}
                              <td className="col-presence">
                                {online ? (
                                  <div className="presence-badge presence-online">
                                    <span className="online-dot"></span>
                                    <span>Sedang Online</span>
                                  </div>
                                ) : (
                                  <div className="presence-badge presence-offline">
                                    <span className="offline-dot"></span>
                                    <span>Selesai Kunjungan</span>
                                  </div>
                                )}
                              </td>

                              {/* Status Sanksi & Banned */}
                              <td className="col-banned-status">
                                {isBanned ? (
                                  isPermanentBan ? (
                                    <div className="banned-pill pill-perm-banned" title={`Alasan: ${banInfo.reason}`}>
                                      <i className="fa-solid fa-ban"></i>
                                      <div className="banned-pill-text">
                                        <strong>Banned Permanen</strong>
                                        <small>Akses Toko Diblokir</small>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="banned-pill pill-temp-banned" title={`Alasan: ${banInfo.reason}`}>
                                      <i className="fa-solid fa-user-lock"></i>
                                      <div className="banned-pill-text">
                                        <strong>Banned Sementara</strong>
                                        <small>{formatBanRemaining(banInfo.bannedUntil)}</small>
                                      </div>
                                    </div>
                                  )
                                ) : (
                                  <div className="banned-pill pill-normal">
                                    <i className="fa-solid fa-circle-check text-success"></i>
                                    <span>Normal / Aktif</span>
                                  </div>
                                )}
                              </td>

                              {/* Status Respon Catatan (Tanda Hijau) */}
                              <td className="col-notice-status">
                                {notice ? (
                                  notice.status === 'responded' ? (
                                    <div
                                      className="notice-status-badge badge-notice-responded"
                                      title={`Pengguna telah merespon catatan ini pada ${new Date(notice.respondedAt).toLocaleTimeString('id-ID')} WIB`}
                                    >
                                      <span className="notice-responded-dot"></span>
                                      <div className="notice-status-text">
                                        <strong className="text-green-glow">🟢 Sudah Direspon</strong>
                                        <small>
                                          {notice.respondedAt ? formatTimeAgo(notice.respondedAt) : 'Telah dikonfirmasi'}
                                        </small>
                                      </div>
                                    </div>
                                  ) : (
                                    <div
                                      className="notice-status-badge badge-notice-pending"
                                      title={`Catatan "${notice.title}" telah terkirim. Menunggu pengguna mengklik Continue.`}
                                    >
                                      <span className="notice-pending-dot"></span>
                                      <div className="notice-status-text">
                                        <strong className="text-yellow-glow">🟡 Menunggu Respon</strong>
                                        <small>Menunggu klik Continue</small>
                                      </div>
                                    </div>
                                  )
                                ) : (
                                  <div className="notice-status-badge badge-notice-none" title="Belum pernah dikirimi catatan admin">
                                    <i className="fa-regular fa-comment-dots text-muted"></i>
                                    <span>Belum Ada Catatan</span>
                                  </div>
                                )}
                              </td>

                              {/* Waktu Masuk & Terakhir Aktif */}
                              <td className="col-time">
                                <div className="time-cell-wrap">
                                  <div className="visit-time-item">
                                    <span className="time-label"><i className="fa-regular fa-calendar-check"></i> Masuk:</span>
                                    <strong className="time-val">
                                      {new Date(v.firstVisitedAt || v.lastActiveAt || Date.now()).toLocaleString('id-ID', {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                      })} WIB
                                    </strong>
                                  </div>
                                  <div className="visit-time-item">
                                    <span className="time-label"><i className="fa-regular fa-clock"></i> Terakhir:</span>
                                    <span className="time-relative">{formatTimeAgo(v.lastActiveAt)}</span>
                                  </div>
                                </div>
                              </td>

                              {/* Perangkat & Browser */}
                              <td className="col-device">
                                <div className="device-cell-wrap">
                                  <div className="device-top">
                                    <i className={`fa-solid ${v.isMobile ? 'fa-mobile-screen-button text-cyan' : 'fa-laptop text-warning'}`}></i>
                                    <strong>{v.os || 'OS'}</strong>
                                  </div>
                                  <span className="browser-sub">{v.browser || 'Browser'}</span>
                                </div>
                              </td>

                              {/* Kelola & Tindakan (Tombol Mode Banned + Pemberitahuan + Riwayat Aksi) */}
                              <td className="col-actions">
                                <div className="action-buttons-wrap">
                                  {/* Tombol 1: Mode Banned (Sama persis dengan sistem daftar pengguna) */}
                                  {isBanned ? (
                                    <button
                                      type="button"
                                      className="btn-tbl-action btn-unban"
                                      onClick={() => handleExecuteUnban(v)}
                                      title="Cabut Sanksi Banned Pengunjung Ini (Unban)"
                                    >
                                      <i className="fa-solid fa-user-check"></i>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn-tbl-action btn-ban"
                                      onClick={() => handleOpenBanModal(v)}
                                      title="Banned Pengunjung Ini dari Toko (Sementara / Permanen)"
                                    >
                                      <i className="fa-solid fa-ban"></i>
                                    </button>
                                  )}

                                  {/* Tombol 2: Pemberitahuan (Catatan pengumuman untuk pengguna) */}
                                  <button
                                    type="button"
                                    className={`btn-tbl-action btn-notify ${notice?.status === 'responded' ? 'notify-responded' : notice ? 'notify-pending' : ''}`}
                                    onClick={() => handleOpenNoticeModal(v)}
                                    title="Kirim Catatan / Pengumuman Khusus ke Pengguna Ini"
                                  >
                                    <i className="fa-solid fa-bullhorn"></i>
                                    {notice?.status === 'responded' && (
                                      <span className="mini-green-dot" title="Sudah Direspon (Tanda Hijau)"></span>
                                    )}
                                  </button>

                                  {/* Tombol 3: Rincian Riwayat Aksi */}
                                  <button
                                    type="button"
                                    className="btn-tbl-action btn-history btn-view-visit"
                                    onClick={() => setSelectedVisitForModal(v)}
                                    title="Buka daftar lengkap rincian aksi aktivitas kunjungan ini"
                                  >
                                    <i className="fa-solid fa-list-ul"></i>
                                    <span className="btn-act-count">{v.activityHistory?.length || 1}</span>
                                  </button>
                                </div>
                              </td>

                              {/* Status Riwayat: Permanen Terkunci (Tanpa Tombol Hapus!) */}
                              <td className="col-status-lock" style={{ textAlign: 'center' }}>
                                <div className="lock-tag-box" title="Data kunjungan ini tersimpan permanen dan terlindungi dari penghapusan">
                                  <i className="fa-solid fa-lock text-cyan"></i>
                                  <span>Permanen</span>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Tampilan Kartu Khusus Layar HP (<= 768px) */}
                <div className="mobile-cards-only" style={{ padding: '12px' }}>
                  {filteredVisits.length === 0 ? (
                    <div className="empty-box">
                      <i className="fa-solid fa-shoe-prints empty-icon text-indigo"></i>
                      <h3>Belum Ada Riwayat Kunjungan</h3>
                      <p>
                        {userSearchQuery
                          ? `Tidak ada data kunjungan yang cocok dengan pencarian "${userSearchQuery}".`
                          : 'Data pengunjung & aktivitas toko akan otomatis masuk ke sini.'}
                      </p>
                    </div>
                  ) : (
                    filteredVisits.map((v, index) => {
                      const online = isVisitOnline(v);
                      const isGmail = (v.email || '').toLowerCase().includes('@gmail.com');
                      const banInfo = isUserBanned(v);
                      const isBanned = Boolean(banInfo.isBanned);
                      const isPermanentBan = isBanned && banInfo.banType === 'permanent';
                      const notice = v.adminNotice;

                      return (
                        <article
                          key={`mvisit-${v.id || v.userId || index}`}
                          className={`mobile-record-card ${online ? 'is-online' : ''} ${isBanned ? 'is-banned' : ''}`}
                        >
                          <div className="mcard-head">
                            <div className="mcard-user-row">
                              <div className="mcard-avatar-wrap">
                                {v.picture ? (
                                  <img src={v.picture} alt={v.name} className="mcard-avatar-img" referrerPolicy="no-referrer" />
                                ) : (
                                  <div className="mcard-avatar-init">{(v.name || 'G').charAt(0).toUpperCase()}</div>
                                )}
                                <span className={`avatar-status-badge ${online ? 'status-online' : 'status-offline'}`}></span>
                              </div>
                              <div className="mcard-user-meta">
                                <strong>{v.name || 'Pengunjung Chaiz'}</strong>
                                <span>{v.email || 'tanpa_email@chaizstore.id'}</span>
                              </div>
                            </div>
                            <span className={`dash-pill ${online ? 'is-emerald' : 'is-neutral'}`}>
                              {online ? 'Online' : 'Selesai'}
                            </span>
                          </div>

                          <div className="mcard-box">
                            <div className="mcard-badges-wrap">
                              <span className={`status-pill-small ${online ? 'pill-live' : 'pill-past'}`}>
                                {online ? 'SEDANG DILAKUKAN' : 'AKTIVITAS TERAKHIR'}
                              </span>
                              <small className="mcard-subtime">{formatTimeAgo(v.lastActiveAt)}</small>
                            </div>
                            <strong style={{ fontSize: '12.5px', lineHeight: 1.4 }}>
                              {v.currentActivity || 'Menjelajahi halaman toko ChaizStore'}
                            </strong>
                          </div>

                          <div className="mcard-meta-chips">
                            <span className="mcard-chip">
                              <i className={`fa-solid ${v.isMobile ? 'fa-mobile-screen-button' : 'fa-laptop'}`}></i>
                              {v.os || 'OS'} &bull; {v.browser || 'Browser'}
                            </span>
                            <span className="mcard-chip">
                              <i className="fa-solid fa-repeat"></i> {v.totalVisitsCount || 1}x kunjungan
                            </span>
                            {isGmail && (
                              <span className="mcard-chip">
                                <i className="fa-brands fa-google text-danger"></i> Gmail
                              </span>
                            )}
                            {isBanned && (
                              <span className="dash-pill is-rose">
                                {isPermanentBan ? 'Banned Permanen' : `Ban: ${formatBanRemaining(banInfo.bannedUntil)}`}
                              </span>
                            )}
                          </div>

                          <div className="mcard-actions">
                            {isBanned ? (
                              <button type="button" className="mbtn mbtn-success" onClick={() => handleExecuteUnban(v)}>
                                <i className="fa-solid fa-user-check"></i>
                                <span>Unban</span>
                              </button>
                            ) : (
                              <button type="button" className="mbtn mbtn-danger" onClick={() => handleOpenBanModal(v)}>
                                <i className="fa-solid fa-ban"></i>
                                <span>Ban</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className={`mbtn ${notice?.status === 'responded' ? 'mbtn-success' : notice ? 'mbtn-warning' : ''}`}
                              onClick={() => handleOpenNoticeModal(v)}
                            >
                              <i className="fa-solid fa-bullhorn"></i>
                              <span>Catatan</span>
                            </button>
                            <button
                              type="button"
                              className="mbtn mbtn-primary"
                              onClick={() => setSelectedVisitForModal(v)}
                            >
                              <i className="fa-solid fa-list-ul"></i>
                              <span>Aksi ({v.activityHistory?.length || 1})</span>
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            ) : (
            /* Tabel Daftar Pengguna Normal */
            <section className="admin-table-card">
              <div className="table-responsive desktop-table-only">
                <table className="admin-users-table">
                  <thead>
                    <tr>
                      <th>No</th>
                      <th>Pengguna</th>
                      <th>Email Akun</th>
                      <th>Presensi (Online / Offline)</th>
                      <th>Status Sesi Login</th>
                      <th>Status Akun & Banned</th>
                      <th>Terakhir Aktif</th>
                      <th>Perangkat</th>
                      <th style={{ textAlign: 'center' }}>Kelola & Sanksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan="9" className="empty-table-state">
                          <div className="empty-box">
                            <i className="fa-solid fa-user-slash empty-icon"></i>
                            <h3>Tidak Ada Pengguna Ditemukan</h3>
                            <p>
                              {userSearchQuery
                                ? `Tidak ada pengguna yang cocok dengan pencarian "${userSearchQuery}".`
                                : 'Setiap kali ada pengunjung yang login di toko ChaizStore, datanya akan otomatis masuk ke daftar pengguna ini.'}
                            </p>
                            <button
                              type="button"
                              className="btn-seed-demo"
                              onClick={handleSimulateActiveUser}
                            >
                              <i className="fa-solid fa-user-plus"></i> Tambah Simulasi Pengguna
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u, index) => {
                        const online = isUserOnline(u);
                        const isLoggedOut = u.sessionStatus === 'logged_out';
                        const isBanned = Boolean(u.banStatus?.isBanned);
                        const isPermanentBan = isBanned && u.banStatus.banType === 'permanent';

                        return (
                          <tr key={u.id || u.userId || index} className={`user-log-row ${online ? 'row-user-online' : ''} ${isBanned ? 'row-user-banned' : ''}`}>
                            <td className="col-num">{index + 1}</td>

                            {/* Nama & Avatar */}
                            <td className="col-user">
                              <div className="user-cell-wrap">
                                <div className="avatar-with-presence">
                                  {u.picture ? (
                                    <img
                                      src={u.picture}
                                      alt={u.name}
                                      className="user-avatar-small"
                                      referrerPolicy="no-referrer"
                                      onError={(e) => {
                                        e.target.style.display = 'none';
                                      }}
                                    />
                                  ) : (
                                    <div className="user-avatar-initial">
                                      {(u.name || 'U').charAt(0).toUpperCase()}
                                    </div>
                                  )}
                                  <span className={`avatar-status-badge ${online ? 'status-online' : 'status-offline'}`}></span>
                                </div>
                                <div className="user-name-box">
                                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                    <span>{u.name || 'Pengguna'}</span>
                                    <i
                                      className={`fa-solid fa-circle-check verified-check-icon ${
                                        u.isOfficialVerified || u.verifiedBadge === 'blue' ? 'is-blue' : 'is-green'
                                      }`}
                                      title={
                                        u.isOfficialVerified || u.verifiedBadge === 'blue'
                                          ? 'Centang Biru (Terverifikasi Khusus / Admin)'
                                          : 'Centang Hijau (Profil Standar)'
                                      }
                                    ></i>
                                  </strong>
                                  <span className="user-id-sub">
                                    {u.username ? `@${u.username} • ` : ''}ID: {String(u.id || u.userId || '').slice(-6) || '-'}
                                  </span>
                                </div>
                              </div>
                            </td>

                            {/* Email */}
                            <td className="col-email">
                              <div className="email-cell-wrap">
                                <span className="email-text">{u.email}</span>
                                {u.email && u.email !== '-' && (
                                  <button
                                    type="button"
                                    className="copy-email-btn"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(u.email);
                                      showToast(`Email ${u.email} disalin!`, 'fa-copy');
                                    }}
                                    title="Salin email"
                                  >
                                    <i className="fa-regular fa-copy"></i>
                                  </button>
                                )}
                              </div>
                            </td>

                            {/* Presensi: Sedang Online vs Offline */}
                            <td className="col-presence">
                              {online ? (
                                <div className="presence-badge presence-online">
                                  <span className="online-dot"></span>
                                  <span>Sedang Online</span>
                                </div>
                              ) : (
                                <div className="presence-badge presence-offline">
                                  <span className="offline-dot"></span>
                                  <span>Offline</span>
                                </div>
                              )}
                            </td>

                            {/* Status Sesi: Masih Login vs Log Out */}
                            <td className="col-session">
                              {isLoggedOut ? (
                                <div className="session-badge session-logged-out">
                                  <i className="fa-solid fa-right-from-bracket"></i>
                                  <span>Log Out</span>
                                </div>
                              ) : (
                                <div className="session-badge session-logged-in">
                                  <i className="fa-solid fa-key"></i>
                                  <span>Masih Login</span>
                                </div>
                              )}
                            </td>

                            {/* Status Akun & Banned */}
                            <td className="col-banned-status">
                              {isBanned ? (
                                isPermanentBan ? (
                                  <div className="banned-pill pill-perm-banned" title={`Alasan: ${u.banStatus.reason}`}>
                                    <i className="fa-solid fa-ban"></i>
                                    <div className="banned-pill-text">
                                      <strong>Banned Permanen</strong>
                                      <small>Akses Toko Diblokir</small>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="banned-pill pill-temp-banned" title={`Alasan: ${u.banStatus.reason}`}>
                                    <i className="fa-solid fa-user-lock"></i>
                                    <div className="banned-pill-text">
                                      <strong>Banned Sementara</strong>
                                      <small>{formatBanRemaining(u.banStatus.bannedUntil)}</small>
                                    </div>
                                  </div>
                                )
                              ) : (
                                <div className="banned-pill pill-normal">
                                  <i className="fa-solid fa-circle-check text-success"></i>
                                  <span>Normal / Aktif</span>
                                </div>
                              )}
                            </td>

                            {/* Waktu Terakhir Aktif */}
                            <td className="col-time">
                              <div className="time-cell-wrap">
                                <strong className="time-relative">{formatTimeAgo(u.lastActiveTime || u.firstLoginTime)}</strong>
                                <small className="time-full">
                                  {new Date(u.lastActiveTime || u.firstLoginTime || Date.now()).toLocaleTimeString('id-ID', {
                                    hour: '2-digit',
                                    minute: '2-digit'
                                  })} WIB
                                </small>
                              </div>
                            </td>

                            {/* Perangkat & OS */}
                            <td className="col-device">
                              <div className="device-cell-wrap">
                                <div className="device-top">
                                  <i className={`fa-solid ${u.isMobile ? 'fa-mobile-screen-button text-cyan' : 'fa-laptop text-warning'}`}></i>
                                  <strong>{u.os || 'OS'}</strong>
                                </div>
                                <span className="browser-sub">{u.browser || 'Browser'}</span>
                              </div>
                            </td>

                            {/* Kelola & Sanksi (Banned / Unban, Riwayat, Detail, Hapus) */}
                            <td className="col-actions">
                              <div className="action-buttons-wrap">
                                {/* Tombol Banned / Unban */}
                                {isBanned ? (
                                  <button
                                    type="button"
                                    className="btn-tbl-action btn-unban"
                                    onClick={() => handleExecuteUnban(u)}
                                    title="Cabut Sanksi Banned (Pulihkan Akun Pengguna)"
                                  >
                                    <i className="fa-solid fa-user-check"></i>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn-tbl-action btn-ban"
                                    onClick={() => handleOpenBanModal(u)}
                                    title="Banned Pengguna dari Web (Sementara / Permanen)"
                                  >
                                    <i className="fa-solid fa-ban"></i>
                                  </button>
                                )}

                                {/* Riwayat Aksi Pengguna */}
                                <button
                                  type="button"
                                  className="btn-tbl-action btn-history"
                                  onClick={() => setSelectedUserForHistory(u)}
                                  title="Lihat Riwayat Aktivitas Pengguna Ini"
                                >
                                  <i className="fa-solid fa-clock-rotate-left"></i>
                                  <span className="btn-act-count">{u.activitiesCount || 1}</span>
                                </button>

                                {/* Detail Profil */}
                                <button
                                  type="button"
                                  className="btn-tbl-action btn-view"
                                  onClick={() => setSelectedUserDetail(u)}
                                  title="Lihat Detail Pengguna"
                                >
                                  <i className="fa-solid fa-eye"></i>
                                </button>

                                {/* Toggle Centang Biru Resmi */}
                                <button
                                  type="button"
                                  className={`btn-tbl-action btn-verify-blue ${
                                    u.isOfficialVerified || u.verifiedBadge === 'blue' ? 'is-active' : ''
                                  }`}
                                  onClick={() => handleToggleOfficialVerify(u)}
                                  title={
                                    u.isOfficialVerified || u.verifiedBadge === 'blue'
                                      ? 'Cabut Centang Biru (Kembalikan ke Centang Hijau)'
                                      : 'Beri Centang Biru Khusus (Terverifikasi Admin)'
                                  }
                                >
                                  <i className="fa-solid fa-circle-check"></i>
                                </button>

                                {/* Hapus Data */}
                                <button
                                  type="button"
                                  className="btn-tbl-action btn-del"
                                  onClick={() => handleDeleteUser(u.id)}
                                  title="Hapus dari daftar pengguna"
                                >
                                  <i className="fa-solid fa-trash-can"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Tampilan Kartu Pengguna Khusus Layar HP (<= 768px) */}
              <div className="mobile-cards-only" style={{ padding: '12px' }}>
                {filteredUsers.length === 0 ? (
                  <div className="empty-box">
                    <i className="fa-solid fa-user-slash empty-icon"></i>
                    <h3>Tidak Ada Pengguna Ditemukan</h3>
                    <p>
                      {userSearchQuery
                        ? `Tidak ada pengguna yang cocok dengan pencarian "${userSearchQuery}".`
                        : 'Pengguna yang login ke toko akan otomatis muncul di daftar ini.'}
                    </p>
                    <button type="button" className="btn-seed-demo" onClick={handleSimulateActiveUser}>
                      <i className="fa-solid fa-user-plus"></i> Tambah Simulasi Pengguna
                    </button>
                  </div>
                ) : (
                  filteredUsers.map((u, index) => {
                    const online = isUserOnline(u);
                    const isLoggedOut = u.sessionStatus === 'logged_out';
                    const isBanned = Boolean(u.banStatus?.isBanned);
                    const isPermanentBan = isBanned && u.banStatus.banType === 'permanent';

                    return (
                      <article
                        key={`muser-${u.id || u.userId || index}`}
                        className={`mobile-record-card ${online ? 'is-online' : ''} ${isBanned ? 'is-banned' : ''}`}
                      >
                        <div className="mcard-head">
                          <div className="mcard-user-row">
                            <div className="mcard-avatar-wrap">
                              {u.picture ? (
                                <img src={u.picture} alt={u.name} className="mcard-avatar-img" referrerPolicy="no-referrer" />
                              ) : (
                                <div className="mcard-avatar-init">{(u.name || 'U').charAt(0).toUpperCase()}</div>
                              )}
                              <span className={`avatar-status-badge ${online ? 'status-online' : 'status-offline'}`}></span>
                            </div>
                            <div className="mcard-user-meta">
                              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                <span>{u.name || 'Pengguna'}</span>
                                <i
                                  className={`fa-solid fa-circle-check verified-check-icon ${
                                    u.isOfficialVerified || u.verifiedBadge === 'blue' ? 'is-blue' : 'is-green'
                                  }`}
                                ></i>
                              </strong>
                              <span>{u.email || '-'}</span>
                            </div>
                          </div>
                          <span className={`dash-pill ${online ? 'is-emerald' : 'is-neutral'}`}>
                            {online ? 'Online' : 'Offline'}
                          </span>
                        </div>

                        <div className="mcard-meta-chips">
                          <span className={`dash-pill ${isLoggedOut ? 'is-neutral' : 'is-indigo'}`}>
                            {isLoggedOut ? 'Log Out' : 'Masih Login'}
                          </span>
                          <span className="mcard-chip">
                            <i className={`fa-solid ${u.isMobile ? 'fa-mobile-screen-button' : 'fa-laptop'}`}></i>
                            {u.os || 'OS'} &bull; {u.browser || 'Browser'}
                          </span>
                          <span className="mcard-chip">
                            <i className="fa-regular fa-clock"></i>
                            {formatTimeAgo(u.lastActiveTime || u.firstLoginTime)}
                          </span>
                          {u.email && u.email !== '-' && (
                            <button
                              type="button"
                              className="mcard-chip"
                              style={{ cursor: 'pointer' }}
                              onClick={() => {
                                navigator.clipboard?.writeText(u.email);
                                showToast(`Email ${u.email} disalin!`, 'fa-copy');
                              }}
                            >
                              <i className="fa-regular fa-copy"></i> Salin Email
                            </button>
                          )}
                        </div>

                        {isBanned && (
                          <div className="mcard-box" style={{ borderColor: 'rgba(239, 68, 68, 0.35)' }}>
                            <strong style={{ color: '#f87171', fontSize: '12.5px' }}>
                              <i className="fa-solid fa-ban"></i>{' '}
                              {isPermanentBan ? 'Banned Permanen — Akses Diblokir' : `Banned Sementara (${formatBanRemaining(u.banStatus.bannedUntil)})`}
                            </strong>
                            {u.banStatus?.reason && (
                              <small style={{ color: 'var(--dash-text-muted)' }}>Alasan: {u.banStatus.reason}</small>
                            )}
                          </div>
                        )}

                        <div className="mcard-actions">
                          {isBanned ? (
                            <button type="button" className="mbtn mbtn-success" onClick={() => handleExecuteUnban(u)}>
                              <i className="fa-solid fa-user-check"></i>
                              <span>Unban</span>
                            </button>
                          ) : (
                            <button type="button" className="mbtn mbtn-danger" onClick={() => handleOpenBanModal(u)}>
                              <i className="fa-solid fa-ban"></i>
                              <span>Ban</span>
                            </button>
                          )}

                          <button type="button" className="mbtn" onClick={() => setSelectedUserForHistory(u)}>
                            <i className="fa-solid fa-clock-rotate-left"></i>
                            <span>Log ({u.activitiesCount || 1})</span>
                          </button>

                          <button type="button" className="mbtn mbtn-primary" onClick={() => setSelectedUserDetail(u)}>
                            <i className="fa-solid fa-eye"></i>
                            <span>Detail</span>
                          </button>

                          <button
                            type="button"
                            className={`mbtn mbtn-verify-blue ${
                              u.isOfficialVerified || u.verifiedBadge === 'blue' ? 'is-active' : ''
                            }`}
                            onClick={() => handleToggleOfficialVerify(u)}
                          >
                            <i className="fa-solid fa-circle-check"></i>
                            <span>
                              {u.isOfficialVerified || u.verifiedBadge === 'blue' ? 'Centang Biru' : 'Beri Biru'}
                            </span>
                          </button>

                          <button
                            type="button"
                            className="mbtn mbtn-danger mbtn-compact"
                            onClick={() => handleDeleteUser(u.id)}
                            title="Hapus Pengguna"
                          >
                            <i className="fa-solid fa-trash-can"></i>
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
            )}
          </div>
        )}

        {/* ===================================================================
            MENU 2: AKTIVITAS (HISTORY AKTIF PENGGUNA)
            =================================================================== */}
        {activeAdminTab === 'activity' && (
          <div className="tab-pane-content">
            {/* Header Bar */}
            <section className="admin-welcome-bar">
              <div className="welcome-text">
                <h2>Aktivitas Pengguna</h2>
                <p>
                  Catatan kronologis realtime seluruh interaksi pengguna di toko: proses login/logout, sanksi banned/unban admin, membuka halaman Top Up, memasukkan barang ke keranjang, hingga transaksi belanja.
                </p>
              </div>

              <div className="admin-quick-actions">
                <button
                  type="button"
                  className="admin-action-btn action-refresh"
                  onClick={() => setActiveAdminTab('gudang')}
                  title="Buka Gudang Restock Akun"
                >
                  <i className="fa-solid fa-warehouse"></i>
                  <span>Gudang Restock</span>
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-refresh"
                  onClick={() => {
                    reloadAllData();
                    showToast('History aktivitas dimuat ulang!', 'fa-arrows-rotate');
                  }}
                  title="Muat ulang aktivitas"
                >
                  <i className="fa-solid fa-arrows-rotate"></i>
                  <span>Refresh</span>
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-backup-data"
                  onClick={() => setActiveAdminTab('backup')}
                  title="Buka Fitur Backup Data sebelum atau sesudah reset aktivitas"
                >
                  <i className="fa-solid fa-database"></i>
                  <span>Fitur Backup Data</span>
                </button>

                {activityLogs.length > 0 && (
                  <button
                    type="button"
                    className="admin-action-btn action-clear"
                    onClick={handleResetActivities}
                    title="Kosongkan seluruh riwayat aktivitas (otomatis dibuatkan backup terlebih dahulu)"
                  >
                    <i className="fa-solid fa-trash-can"></i>
                    <span>Reset Aktivitas</span>
                  </button>
                )}
              </div>
            </section>

            {/* Stats Cards Aktivitas */}
            <section className="admin-stats-grid">
              <div className="admin-stat-card card-total">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-clock-rotate-left"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Total Aktivitas Tercatat</span>
                  <strong className="stat-value">{activityStats.total}</strong>
                  <small className="stat-sub">Seluruh log interaksi toko</small>
                </div>
              </div>

              <div className="admin-stat-card card-today">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-bolt text-warning"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Aktivitas 24 Jam Terakhir</span>
                  <strong className="stat-value">{activityStats.todayCount}</strong>
                  <small className="stat-sub">Kunjungan dan aksi hari ini</small>
                </div>
              </div>

              <div className="admin-stat-card card-banned">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-shield-halved text-danger"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Sanksi Banned & Keamanan</span>
                  <strong className="stat-value text-danger">{activityStats.bannedCount}</strong>
                  <small className="stat-sub">Aksi penegakan aturan admin</small>
                </div>
              </div>

              <div className="admin-stat-card card-total">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-cart-shopping text-cyan"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Keranjang & Belanja</span>
                  <strong className="stat-value text-cyan">{activityStats.cartCount}</strong>
                  <small className="stat-sub">Aktivitas minat beli produk</small>
                </div>
              </div>
            </section>

            {/* Filter & Search Bar Aktivitas */}
            <section className="admin-table-controls">
              <div className="admin-filter-pills">
                <button
                  type="button"
                  className={`filter-pill ${activityFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setActivityFilter('all')}
                >
                  <i className="fa-solid fa-list"></i> Semua Aktivitas ({activityLogs.length})
                </button>

                <button
                  type="button"
                  className={`filter-pill ${activityFilter === 'auth' ? 'active' : ''}`}
                  onClick={() => setActivityFilter('auth')}
                >
                  <i className="fa-solid fa-key text-cyan"></i> Login & Logout
                </button>

                <button
                  type="button"
                  className={`filter-pill filter-pill-banned ${activityFilter === 'banned' ? 'active' : ''}`}
                  onClick={() => setActivityFilter('banned')}
                >
                  <i className="fa-solid fa-ban text-danger"></i> Banned & Keamanan ({activityStats.bannedCount})
                </button>

                <button
                  type="button"
                  className={`filter-pill ${activityFilter === 'cart' ? 'active' : ''}`}
                  onClick={() => setActivityFilter('cart')}
                >
                  <i className="fa-solid fa-cart-shopping text-success"></i> Keranjang & Beli ({activityStats.cartCount})
                </button>

                <button
                  type="button"
                  className={`filter-pill ${activityFilter === 'topup' ? 'active' : ''}`}
                  onClick={() => setActivityFilter('topup')}
                >
                  <i className="fa-solid fa-gamepad text-warning"></i> Menu Top Up
                </button>

                <button
                  type="button"
                  className={`filter-pill ${activityFilter === 'today' ? 'active' : ''}`}
                  onClick={() => setActivityFilter('today')}
                >
                  <i className="fa-solid fa-clock text-cyan"></i> Hari Ini ({activityStats.todayCount})
                </button>
              </div>

              <div className="admin-search-wrapper">
                <i className="fa-solid fa-magnifying-glass search-icon"></i>
                <input
                  type="text"
                  className="admin-search-input"
                  placeholder="Cari aktivitas, aksi, nama user, atau email..."
                  value={activitySearchQuery}
                  onChange={(e) => setActivitySearchQuery(e.target.value)}
                />
                {activitySearchQuery && (
                  <button
                    type="button"
                    className="clear-search-btn"
                    onClick={() => setActivitySearchQuery('')}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            </section>

            {/* Tabel History Aktivitas */}
            <section className="admin-table-card">
              <div className="table-responsive desktop-table-only">
                <table className="admin-users-table">
                  <thead>
                    <tr>
                      <th>No</th>
                      <th>Waktu Aktivitas</th>
                      <th>Pengguna</th>
                      <th>Tipe Aksi</th>
                      <th>Rincian Aktivitas Pengguna</th>
                      <th>Perangkat</th>
                      <th style={{ textAlign: 'center' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActivities.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="empty-table-state">
                          <div className="empty-box">
                            <i className="fa-solid fa-clock-rotate-left empty-icon"></i>
                            <h3>Belum Ada Riwayat Aktivitas</h3>
                            <p>
                              {activitySearchQuery
                                ? `Tidak ada aktivitas yang cocok dengan pencarian "${activitySearchQuery}".`
                                : 'Setiap aksi pengguna seperti login, membuka halaman top up, memasukkan barang ke keranjang, atau sanksi banned admin otomatis tercatat di sini.'}
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredActivities.map((act, index) => {
                        const badgeInfo = getActionBadge(act.actionType);

                        return (
                          <tr key={act.id || index} className="user-log-row">
                            <td className="col-num">{index + 1}</td>

                            {/* Waktu */}
                            <td className="col-time">
                              <div className="time-cell-wrap">
                                <strong className="time-relative">{formatTimeAgo(act.timestamp)}</strong>
                                <small className="time-full">
                                  {act.timestamp ? (
                                    <>
                                      {new Date(act.timestamp).toLocaleTimeString('id-ID', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                        second: '2-digit'
                                      })}{' '}
                                      • {new Date(act.timestamp).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                                    </>
                                  ) : '-'}
                                </small>
                              </div>
                            </td>

                            {/* User */}
                            <td className="col-user">
                              <div className="user-cell-wrap">
                                {act.userPicture ? (
                                  <img
                                    src={act.userPicture}
                                    alt={act.userName}
                                    className="user-avatar-small"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <div className="user-avatar-initial">
                                    {(act.userName || 'U').charAt(0).toUpperCase()}
                                  </div>
                                )}
                                <div className="user-name-box">
                                  <strong>{act.userName}</strong>
                                  <span className="user-id-sub">{act.userEmail}</span>
                                </div>
                              </div>
                            </td>

                            {/* Tipe Aksi */}
                            <td className="col-method">
                              <span className={`activity-type-badge ${badgeInfo.className}`}>
                                <i className={`fa-solid ${badgeInfo.icon}`}></i>
                                <span>{badgeInfo.label}</span>
                              </span>
                            </td>

                            {/* Rincian Aktivitas */}
                            <td className="col-desc">
                              <div className="activity-desc-cell">
                                <span className="activity-desc-text">{act.description}</span>
                              </div>
                            </td>

                            {/* Perangkat */}
                            <td className="col-device">
                              <span className="device-simple-text">{act.device || '-'}</span>
                            </td>

                            {/* Aksi */}
                            <td className="col-actions">
                              <button
                                type="button"
                                className="btn-tbl-action btn-del"
                                onClick={() => {
                                  deleteActivityLog(act.id);
                                  setActivityLogs(getActivityLogs());
                                  showToast('Item aktivitas dihapus.', 'fa-trash-can');
                                }}
                                title="Hapus log aktivitas ini"
                              >
                                <i className="fa-solid fa-trash-can"></i>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Tampilan Timeline Kartu Aktivitas Khusus Layar HP (<= 768px) */}
              <div className="mobile-cards-only" style={{ padding: '12px' }}>
                {filteredActivities.length === 0 ? (
                  <div className="empty-box">
                    <i className="fa-solid fa-clock-rotate-left empty-icon"></i>
                    <h3>Belum Ada Riwayat Aktivitas</h3>
                    <p>
                      {activitySearchQuery
                        ? `Tidak ada aktivitas yang cocok dengan pencarian "${activitySearchQuery}".`
                        : 'Setiap interaksi pengguna akan tercatat otomatis di sini.'}
                    </p>
                  </div>
                ) : (
                  filteredActivities.map((act, index) => {
                    const badgeInfo = getActionBadge(act.actionType);
                    return (
                      <article key={`mact-${act.id || index}`} className="mobile-record-card">
                        <div className="mcard-head">
                          <span className={`activity-type-badge ${badgeInfo.className}`}>
                            <i className={`fa-solid ${badgeInfo.icon}`}></i>
                            <span>{badgeInfo.label}</span>
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <small className="mcard-subtime">{formatTimeAgo(act.timestamp)}</small>
                            <button
                              type="button"
                              className="btn-tbl-action btn-del"
                              style={{ width: '32px', height: '32px' }}
                              onClick={() => {
                                deleteActivityLog(act.id);
                                setActivityLogs(getActivityLogs());
                                showToast('Item aktivitas dihapus.', 'fa-trash-can');
                              }}
                              title="Hapus log aktivitas ini"
                            >
                              <i className="fa-solid fa-trash-can"></i>
                            </button>
                          </div>
                        </div>

                        <div className="mcard-box">
                          <span style={{ fontSize: '12.5px', lineHeight: 1.45, color: 'var(--dash-text)' }}>
                            {act.description}
                          </span>
                        </div>

                        <div className="mcard-user-row">
                          {act.userPicture ? (
                            <img src={act.userPicture} alt={act.userName} className="mcard-avatar-img" style={{ width: '32px', height: '32px' }} referrerPolicy="no-referrer" />
                          ) : (
                            <div className="mcard-avatar-init" style={{ width: '32px', height: '32px', fontSize: '12px' }}>
                              {(act.userName || 'U').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="mcard-user-meta">
                            <strong style={{ fontSize: '12.5px' }}>{act.userName}</strong>
                            <span style={{ fontSize: '11px' }}>{act.userEmail} &bull; {act.device || '-'}</span>
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        )}

        {/* ===================================================================
            MENU 3: GUDANG (RESTOCK AKUN & DATABASE INVENTARIS)
            =================================================================== */}
        {activeAdminTab === 'gudang' && (
          <div className="tab-pane-content">
            {/* Header & Quick Action Bar */}
            <section className="admin-welcome-bar">
              <div className="welcome-text">
                <h2>Gudang & Database Restock Akun</h2>
                <p>
                  Pusat kontrol database inventaris seluruh akun premium (Gemini, YouTube, Canva, CapCut, Netflix, dll). Klik salah satu produk untuk <strong>Menambahkan Akun & Password</strong> (otomatis menambah restock) atau gunakan mode <strong>Manuality</strong> untuk mengatur jumlah stok langsung realtime ke pembeli.
                </p>
              </div>

              <div className="admin-quick-actions">
                <button
                  type="button"
                  className="admin-action-btn action-refresh"
                  onClick={() => {
                    setProductsList(getDatabaseProducts());
                    showToast('Data gudang & database restock dimuat ulang!', 'fa-arrows-rotate');
                  }}
                  title="Muat ulang data stok gudang"
                >
                  <i className="fa-solid fa-arrows-rotate"></i>
                  <span>Refresh Gudang</span>
                </button>
              </div>
            </section>

            {/* Stats Cards Gudang */}
            <section className="admin-stats-grid">
              <div className="admin-stat-card card-total">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-layer-group text-cyan"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Total Produk di Database</span>
                  <strong className="stat-value">{gudangStats.totalProducts}</strong>
                  <small className="stat-sub">Item katalog akun premium</small>
                </div>
              </div>

              <div className="admin-stat-card card-today">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-boxes-stacked text-success"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Total Stok Siap Kirim</span>
                  <strong className="stat-value text-success">{gudangStats.totalStock}</strong>
                  <small className="stat-sub">Akun ready di toko</small>
                </div>
              </div>

              <div className="admin-stat-card card-online">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-vault text-warning"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Akun Tersimpan di Vault</span>
                  <strong className="stat-value text-warning">{gudangStats.totalAccounts}</strong>
                  <small className="stat-sub">Kredensial email & pass</small>
                </div>
              </div>

              <div className="admin-stat-card card-banned">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-triangle-exclamation text-danger"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Perlu Restock Segera</span>
                  <strong className="stat-value text-danger">{gudangStats.lowStockCount}</strong>
                  <small className="stat-sub">Stok ≤ 3 atau kosong</small>
                </div>
              </div>
            </section>

            {/* Filter & Search Bar Gudang (Redesigned + Tambah Produk & Restock Top Up) */}
            <section className="gudang-controls-card">
              <div className="gudang-controls-top">
                <div className="gudang-search-box">
                  <div className="search-icon-wrap">
                    <i className="fa-solid fa-magnifying-glass"></i>
                  </div>
                  <input
                    type="text"
                    className="gudang-search-input"
                    placeholder="Cari produk restock (Gemini, CapCut, Netflix, Steam, Robux...)..."
                    value={gudangSearch}
                    onChange={(e) => setGudangSearch(e.target.value)}
                  />
                  {gudangSearch && (
                    <button
                      type="button"
                      className="gudang-clear-btn"
                      onClick={() => setGudangSearch('')}
                      title="Hapus pencarian"
                    >
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  )}
                </div>

                <div className="gudang-quick-actions">
                  <button
                    type="button"
                    className="btn-gudang-add-product"
                    onClick={() => setProductFormModalState({ isOpen: true, product: null })}
                  >
                    <i className="fa-solid fa-plus-circle"></i>
                    <span>Tambahkan Produk</span>
                  </button>

                  <button
                    type="button"
                    className={`btn-gudang-restock-topup ${gudangCategory === 'topup' ? 'active' : ''}`}
                    onClick={() =>
                      setGudangCategory((prev) => (prev === 'topup' ? 'all' : 'topup'))
                    }
                    title="Tampilkan & kelola restock Top Up (Steam, Robux, MLBB, WuWa, Blood Strike)"
                  >
                    <i className="fa-solid fa-gamepad"></i>
                    <span>Restock Top Up</span>
                  </button>

                  <button
                    type="button"
                    className="btn-gudang-sync-cloud"
                    onClick={async () => {
                      const syncRes = await syncProductsFromCloud({ force: true });
                      if (syncRes?.products) setProductsList(syncRes.products);
                      if (syncRes?.ok) {
                        showToast('✅ Gudang berhasil disinkronkan dari Cloud!', 'fa-rotate', 'success');
                      } else {
                        showToast('⚠️ Gagal menyinkronkan Gudang dari Cloud. Cek internet Anda.', 'fa-triangle-exclamation', 'warning');
                      }
                    }}
                    title="Sinkronkan ulang stok & akun Gudang dari Cloud agar sama di Laptop & HP"
                  >
                    <i className="fa-solid fa-rotate"></i>
                    <span>Sync Gudang{getPendingProductSyncCount() > 0 ? ` (${getPendingProductSyncCount()})` : ''}</span>
                  </button>
                </div>

                <div className="gudang-search-meta">
                  <span className="search-result-pill">
                    <i className="fa-solid fa-cubes text-cyan"></i>
                    <span>Menampilkan <strong>{filteredGudangProducts.length}</strong> dari <strong>{productsList.length}</strong> Produk</span>
                  </span>
                </div>
              </div>

              <div className="gudang-filter-scroll">
                <div className="gudang-filter-tabs">
                  {(() => {
                    const safeProducts = Array.isArray(productsList) ? productsList.filter(Boolean) : [];
                    const nonTopUpProducts = safeProducts.filter(
                      (p) => !p.isTopUpService && String(p.category || '').toLowerCase() !== 'topup'
                    );
                    const topUpProducts = safeProducts.filter(
                      (p) => Boolean(p.isTopUpService || String(p.category || '').toLowerCase() === 'topup')
                    );
                    return [
                      { id: 'all', label: 'Akun Premium', icon: 'fa-solid fa-shapes', color: '#38bdf8', count: nonTopUpProducts.length },
                      { id: 'topup', label: 'Top Up (Steam & Robux)', icon: 'fa-solid fa-gamepad', color: '#a855f7', count: topUpProducts.length },
                      { id: 'ai', label: 'AI (Gemini / Grok)', icon: 'fa-solid fa-wand-magic-sparkles', color: '#06b6d4', count: safeProducts.filter(p => p && p.category === 'ai').length },
                      { id: 'streaming', label: 'Streaming & Video', icon: 'fa-solid fa-film', color: '#f43f5e', count: safeProducts.filter(p => p && p.category === 'streaming').length },
                      { id: 'produktivitas', label: 'Produktivitas & Desain', icon: 'fa-solid fa-palette', color: '#10b981', count: safeProducts.filter(p => p && p.category === 'produktivitas').length },
                      { id: 'utility', label: 'VPN & Utilitas', icon: 'fa-solid fa-shield-virus', color: '#38bdf8', count: safeProducts.filter(p => p && p.category === 'utility').length },
                      { id: 'low', label: 'Stok Menipis / Kosong', icon: 'fa-solid fa-triangle-exclamation', color: '#f59e0b', count: gudangStats.lowStockCount, isAlert: true }
                    ];
                  })().map((tab) => {
                    const isActive = gudangCategory === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        className={`gudang-tab-pill ${isActive ? 'active' : ''} ${tab.isAlert ? 'tab-alert' : ''}`}
                        onClick={() => setGudangCategory(tab.id)}
                      >
                        <i className={tab.icon} style={{ color: isActive ? 'inherit' : tab.color }}></i>
                        <span className="tab-label">{tab.label}</span>
                        <span className="tab-counter-badge">{tab.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Products Grid Gudang */}
            <section className="gudang-products-section">
              <div className="gudang-grid">
                {filteredGudangProducts.map((prod, index) => {
                  const s = typeof prod?.stock === 'number' ? prod.stock : 0;
                  const isZero = s === 0;
                  const isLow = s > 0 && s <= 5;
                  const accountsCount = Array.isArray(prod?.accounts) ? prod.accounts.length : 0;

                  return (
                    <div
                      key={prod?.id || index}
                      className={`gudang-card ${isZero ? 'stock-empty' : isLow ? 'stock-low' : 'stock-ok'}`}
                      onClick={() => handleOpenRestockModal(prod)}
                      title={`Klik untuk kelola restock ${prod.name}`}
                    >
                      <div className="gudang-card-header">
                        <div className="gudang-item-avatar">
                          {(() => {
                            const thumbSrc = resolveProductImageSrc(prod.image, prod.driveFileId);
                            return thumbSrc ? (
                              <img
                                src={thumbSrc}
                                alt={prod.name}
                                className="gudang-item-img"
                                style={{ objectFit: prod.imageFit === 'contain' ? 'contain' : 'cover' }}
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              />
                            ) : (
                              <i className={prod.icon || 'fa-solid fa-box'} style={{ color: prod.iconColor || '#38bdf8' }}></i>
                            );
                          })()}
                        </div>
                        <div className="gudang-item-meta">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span className="gudang-cat-badge">{(prod.categoryLabel || prod.category || 'PRODUK').toUpperCase()}</span>
                            {(prod.videoUrl || prod.videoDriveFileId) && (
                              <span className="gudang-video-chip">
                                <i className="fa-solid fa-film"></i> Video
                              </span>
                            )}
                          </div>
                          <h3 className="gudang-item-name">{prod.name}</h3>
                          <span className="gudang-warranty">
                            <i className="fa-solid fa-shield-check text-cyan"></i> Garansi {prod.warranty}
                          </span>
                        </div>
                      </div>

                      <div className="gudang-stock-indicator">
                        <div className="indicator-label-row">
                          <span className="text-muted">Status Stok:</span>
                          <strong className={isZero ? 'text-danger' : isLow ? 'text-warning' : 'text-success'}>
                            {isZero ? '⛔ Stok Kosong' : isLow ? `⚠️ Menipis (${s} Akun)` : `🟢 Ready (${s} Akun)`}
                          </strong>
                        </div>
                        <div className="gudang-stock-bar">
                          <div
                            className={`gudang-stock-fill ${isZero ? 'fill-empty' : isLow ? 'fill-low' : 'fill-ok'}`}
                            style={{ width: `${Math.min(100, Math.max(isZero ? 0 : 8, (s / 30) * 100))}%` }}
                          ></div>
                        </div>
                      </div>

                      {/* Switch Pengiriman: Manual vs Instant Otomatis */}
                      <div
                        className="gudang-delivery-row"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="gudang-delivery-label">
                          <i className={`fa-solid ${prod.deliveryMode === 'instant' ? 'fa-bolt text-emerald' : 'fa-hand text-cyan'}`}></i>
                          <span>Pengiriman:</span>
                        </span>
                        <div className="gudang-delivery-toggle" role="group" aria-label={`Mode pengiriman ${prod.name}`}>
                          <button
                            type="button"
                            className={`gudang-mode-pill ${prod.deliveryMode !== 'instant' ? 'active-manual' : ''}`}
                            onClick={(e) => handleSetProductDeliveryMode(prod, 'manual', e)}
                            title="Kirim akun secara manual lewat menu Pesanan"
                          >
                            <i className="fa-solid fa-hand"></i>
                            <span>Manual</span>
                          </button>
                          <button
                            type="button"
                            className={`gudang-mode-pill ${prod.deliveryMode === 'instant' ? 'active-instant' : ''}`}
                            onClick={(e) => handleSetProductDeliveryMode(prod, 'instant', e)}
                            title="Kirim otomatis dari Vault saat pembayaran lunas"
                          >
                            <i className="fa-solid fa-bolt"></i>
                            <span>Instant</span>
                          </button>
                        </div>
                      </div>
                      {prod.deliveryMode === 'instant' && accountsCount === 0 && (
                        <div className="gudang-instant-warn">
                          <i className="fa-solid fa-triangle-exclamation"></i>
                          <span>Vault kosong! Tambah akun agar mode Instant otomatis mengirim ke pembeli.</span>
                        </div>
                      )}

                      {/* Ringkasan kategori durasi di Vault (mis. 7 Hari, 1 Bulan) */}
                      {(() => {
                        const accs = Array.isArray(prod?.accounts) ? prod.accounts : [];
                        if (accs.length === 0) return null;
                        const countsMap = new Map();
                        accs.forEach((a) => {
                          if (!a) return;
                          const lbl = a.durationLabel || 'Umum';
                          countsMap.set(lbl, (countsMap.get(lbl) || 0) + 1);
                        });
                        const entries = Array.from(countsMap.entries());
                        if (entries.length === 0) return null;
                        return (
                          <div className="gudang-dur-chips" onClick={(e) => e.stopPropagation()}>
                            {entries.map(([lbl, cnt]) => (
                              <span key={lbl} className="gudang-dur-chip">
                                <i className="fa-regular fa-clock"></i> {lbl}: <strong>{cnt}</strong>
                              </span>
                            ))}
                          </div>
                        );
                      })()}

                      <div className="gudang-card-footer">
                        <div className="gudang-vault-pill" title="Jumlah akun tersimpan di database vault">
                          <i className="fa-solid fa-vault text-warning"></i>
                          <span>{accountsCount} Akun Vault</span>
                        </div>

                        <div className="gudang-footer-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn-kelola-restock"
                            onClick={() => handleOpenRestockModal(prod)}
                          >
                            <i className="fa-solid fa-boxes-packing"></i>
                            <span>Restock</span>
                          </button>

                          <div className="gudang-more-wrap">
                            <button
                              type="button"
                              className="btn-gudang-more"
                              aria-label={`Menu opsi restock ${prod.name}`}
                              aria-expanded={openCardMenuProductId === prod.id}
                              onClick={() =>
                                setOpenCardMenuProductId((prev) => (prev === prod.id ? null : prod.id))
                              }
                            >
                              <i className="fa-solid fa-ellipsis-vertical"></i>
                            </button>

                            {openCardMenuProductId === prod.id && (
                              <div className="gudang-more-menu" role="menu">
                                <button
                                  type="button"
                                  className="gudang-more-item"
                                  role="menuitem"
                                  onClick={() => handleOpenViewRestockModal(prod)}
                                >
                                  <i className="fa-solid fa-table-list text-cyan"></i>
                                  <span>Lihat Restock ({accountsCount})</span>
                                </button>
                                <button
                                  type="button"
                                  className="gudang-more-item"
                                  role="menuitem"
                                  onClick={() => handleOpenRestockModal(prod)}
                                >
                                  <i className="fa-solid fa-plus-circle text-emerald"></i>
                                  <span>Tambah Restock</span>
                                </button>
                                <button
                                  type="button"
                                  className="gudang-more-item"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenCardMenuProductId(null);
                                    setProductFormModalState({ isOpen: true, product: prod });
                                  }}
                                >
                                  <i className="fa-solid fa-pen-ruler text-warning"></i>
                                  <span>Edit Produk / Foto &amp; Video</span>
                                </button>
                                {prod.isCustomProduct && (
                                  <button
                                    type="button"
                                    className="gudang-more-item is-danger"
                                    role="menuitem"
                                    onClick={() => handleDeleteCustomProduct(prod)}
                                  >
                                    <i className="fa-solid fa-trash-can"></i>
                                    <span>Hapus Produk</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredGudangProducts.length === 0 && (
                <div className="admin-empty-state">
                  <i className="fa-solid fa-boxes-stacked"></i>
                  <h3>Produk Tidak Ditemukan</h3>
                  <p>Tidak ada produk yang cocok dengan pencarian "{gudangSearch}".</p>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ===================================================================
            MENU 4: PESANAN MASUK (TRANSAKSI & ORDER FULFILLMENT)
            =================================================================== */}
        {activeAdminTab === 'orders' && (
          <div className="tab-pane-content">
            {/* Header & Description */}
            <section className="admin-welcome-bar">
              <div className="welcome-text">
                <h2>Pesanan Masuk & Pengiriman Akun</h2>
                <p>
                  Pantau pesanan pelanggan dari toko online secara realtime. Buka pesanan untuk mengirimkan detail kredensial akun
                  (<strong>Email/Akun, Password, Username, PIN, Profil, Kode Key</strong>) serta <strong>Catatan Khusus Admin</strong>.
                  Data akun yang dikirimkan akan langsung tersinkronisasi ke tab Transaksi pelanggan secara instan.
                </p>
              </div>

              <div className="admin-quick-actions orders-quick-actions-bar">
                <div className="orders-live-status-pill">
                  <span className="live-status-pulse"></span>
                  <span>Cloud Sync Aktif</span>
                </div>

                <button
                  type="button"
                  className="admin-action-btn"
                  onClick={() => {
                    playAdminOrderSound();
                    showToast('🔔 Ting-Ting! Suara notifikasi pesanan masuk berbunyi nyaring.', 'fa-volume-high text-cyan', 'info');
                  }}
                  title="Klik untuk tes suara notifikasi pesanan masuk (Chime Bell)"
                >
                  <i className="fa-solid fa-volume-high text-cyan"></i>
                  <span>Tes Suara Notif</span>
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-refresh-orders"
                  onClick={handleRefreshOrders}
                  disabled={isRefreshingOrders}
                  title="Segarkan daftar pesanan langsung dari Firebase Cloud"
                >
                  <i className={`fa-solid fa-arrows-rotate ${isRefreshingOrders ? 'fa-spin' : ''}`}></i>
                  <span>{isRefreshingOrders ? 'Menyegarkan...' : 'Refresh Pesanan'}</span>
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-backup-data"
                  onClick={() => setActiveAdminTab('backup')}
                  title="Buka Fitur Backup Data (data tetap tersimpan meski riwayat dibersihkan)"
                >
                  <i className="fa-solid fa-database"></i>
                  <span>Fitur Backup Data</span>
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-clear-orders"
                  onClick={handleClearOrdersHistory}
                  disabled={adminOrdersList.length === 0}
                  title={adminOrdersList.length === 0 ? 'Riwayat pesanan sudah kosong' : 'Bersihkan semua riwayat pesanan (otomatis dibuatkan backup terlebih dahulu)'}
                >
                  <i className="fa-solid fa-trash-can"></i>
                  <span>Bersihkan Riwayat</span>
                  {adminOrdersList.length > 0 && (
                    <span className="orders-badge-count">{adminOrdersList.length}</span>
                  )}
                </button>
              </div>
            </section>

            {/* Stats Cards Orders */}
            <section className="admin-stats-grid">
              <div className="admin-stat-card card-total">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-receipt text-cyan"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Total Semua Pesanan</span>
                  <strong className="stat-value">{ordersStats.total}</strong>
                  <small className="stat-sub">Transaksi masuk di sistem</small>
                </div>
              </div>

              <div className="admin-stat-card card-banned">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-clock text-warning"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Menunggu Diproses</span>
                  <strong className="stat-value text-warning">{ordersStats.processing}</strong>
                  <small className="stat-sub">Perlu dikirimkan akun</small>
                </div>
              </div>

              <div className="admin-stat-card card-today">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-circle-check text-success"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Pesanan Selesai</span>
                  <strong className="stat-value text-success">{ordersStats.completed}</strong>
                  <small className="stat-sub">Akun sukses terkirim</small>
                </div>
              </div>

              <div className="admin-stat-card card-online">
                <div className="stat-card-icon">
                  <i className="fa-solid fa-money-bill-wave text-cyan"></i>
                </div>
                <div className="stat-card-info">
                  <span className="stat-label">Total Omset Transaksi</span>
                  <strong className="stat-value text-cyan">
                    Rp {ordersStats.totalRevenue.toLocaleString('id-ID')}
                  </strong>
                  <small className="stat-sub">Akumulasi nilai penjualan</small>
                </div>
              </div>
            </section>

            {/* Controls Filter & Search */}
            <section className="gudang-controls-card">
              <div className="gudang-controls-top">
                <div className="gudang-search-box">
                  <div className="search-icon-wrap">
                    <i className="fa-solid fa-magnifying-glass"></i>
                  </div>
                  <input
                    type="text"
                    className="gudang-search-input"
                    placeholder="Cari pesanan (ID transaksi, nama pelanggan, email, nomor WA, nama produk)..."
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                  />
                  {orderSearch && (
                    <button
                      type="button"
                      className="gudang-clear-btn"
                      onClick={() => setOrderSearch('')}
                      title="Hapus pencarian"
                    >
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  )}
                </div>

                <div className="gudang-search-meta">
                  <span className="search-result-pill">
                    <i className="fa-solid fa-list-check text-cyan"></i>
                    <span>Menampilkan <strong>{filteredOrders.length}</strong> dari <strong>{adminOrdersList.length}</strong> Pesanan</span>
                  </span>
                </div>
              </div>

              <div className="gudang-filter-scroll">
                <div className="gudang-filter-tabs">
                  <button
                    type="button"
                    className={`gudang-tab-pill ${orderFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setOrderFilter('all')}
                  >
                    <i className="fa-solid fa-layer-group" style={{ color: '#38bdf8' }}></i>
                    <span className="tab-label">Semua Pesanan</span>
                    <span className="tab-counter-badge">{adminOrdersList.length}</span>
                  </button>

                  <button
                    type="button"
                    className={`gudang-tab-pill ${orderFilter === 'processing' ? 'active tab-alert' : ''}`}
                    onClick={() => setOrderFilter('processing')}
                  >
                    <i className="fa-solid fa-hourglass-half" style={{ color: '#f59e0b' }}></i>
                    <span className="tab-label">Menunggu Diproses</span>
                    <span className="tab-counter-badge">{ordersStats.processing}</span>
                  </button>

                  <button
                    type="button"
                    className={`gudang-tab-pill ${orderFilter === 'completed' ? 'active' : ''}`}
                    onClick={() => setOrderFilter('completed')}
                  >
                    <i className="fa-brands fa-whatsapp" style={{ color: '#10b981' }}></i>
                    <span className="tab-label">Pesanan Selesai</span>
                    <span className="tab-counter-badge">{ordersStats.completed}</span>
                  </button>

                  <button
                    type="button"
                    className={`gudang-tab-pill ${orderFilter === 'rejected' ? 'active' : ''}`}
                    onClick={() => setOrderFilter('rejected')}
                  >
                    <i className="fa-solid fa-circle-xmark" style={{ color: '#ef4444' }}></i>
                    <span className="tab-label">Ditolak</span>
                    <span className="tab-counter-badge">{ordersStats.rejected}</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Orders Table / Cards List */}
            <section className="admin-orders-list-section">
              {filteredOrders.length === 0 ? (
                <div className="admin-empty-state">
                  <i className="fa-solid fa-receipt"></i>
                  <h3>Belum Ada Pesanan yang Sesuai</h3>
                  <p>Tidak ada data pesanan pada filter ini atau belum ada pesanan masuk dari pembeli.</p>
                </div>
              ) : (
                <>
                <div className="admin-orders-table-wrapper desktop-table-only">
                  <table className="admin-orders-table">
                    <thead>
                      <tr>
                        <th>ID & Waktu Pesanan</th>
                        <th>Pelanggan</th>
                        <th>Produk & Garansi</th>
                        <th>Total & Bayar</th>
                        <th>Bukti Kiriman</th>
                        <th>Status</th>
                        <th>Kredensial Terkirim</th>
                        <th>Aksi Admin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.map((order, index) => {
                        const isProcessing = order.status === 'processing';
                        const isRejected = order.status === 'rejected';
                        const hasCreds =
                          order.credentials &&
                          (order.credentials.account || order.credentials.code || order.credentials.password);
                        const proofTimeInfo = getProofTimeRemaining(order);

                        return (
                          <tr key={order.id || index} className={isProcessing ? 'row-processing' : isRejected ? 'row-rejected' : 'row-completed'}>
                            {/* ID & Date */}
                            <td className="cell-order-id">
                              <strong className="order-id-badge">{order.id || '-'}</strong>
                              <span className="order-date-text">
                                <i className="fa-regular fa-calendar"></i>{' '}
                                {order.createdAt ? new Date(order.createdAt).toLocaleString('id-ID', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit'
                                }) : '-'}
                              </span>
                            </td>

                            {/* Customer */}
                            <td className="cell-customer">
                              <strong className="customer-name-text">
                                <i className="fa-solid fa-user-circle text-cyan"></i> {order.customerName || 'Pelanggan'}
                              </strong>
                              {order.customerUsername && order.customerUsername !== '-' && (
                                <span className="customer-sub-text customer-username-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                  {order.customerRobloxAvatar ? (
                                    <img src={order.customerRobloxAvatar} alt="" style={{ width: '18px', height: '18px', borderRadius: '50%', objectFit: 'cover', border: '1px solid #38bdf8' }} />
                                  ) : (
                                    <i className="fa-solid fa-at text-purple"></i>
                                  )}
                                  {order.customerUsername}
                                </span>
                              )}
                              {(() => {
                                const rowEmail = order.customerEmail && order.customerEmail !== '-'
                                  ? order.customerEmail
                                  : (order.userEmail && order.userEmail !== '-' ? order.userEmail : (order.email && order.email !== '-' ? order.email : ''));
                                const rowPhone = order.customerPhone && order.customerPhone !== '-'
                                  ? order.customerPhone
                                  : (order.phone && order.phone !== '-' ? order.phone : (order.wa && order.wa !== '-' ? order.wa : ''));

                                return (
                                  <>
                                    {rowEmail ? (
                                      <span className="customer-sub-text">
                                        <i className="fa-regular fa-envelope text-warning"></i> {rowEmail}
                                      </span>
                                    ) : null}
                                    {rowPhone ? (
                                      <span className="customer-sub-text">
                                        <i className="fa-brands fa-whatsapp text-success"></i> {rowPhone}
                                      </span>
                                    ) : null}
                                  </>
                                );
                              })()}
                            </td>

                            {/* Product */}
                            <td className="cell-product">
                              <strong className="product-title-text">{order.productName}</strong>
                              <div className="product-badges-row">
                                {order.productDuration && (
                                  <span className="order-pill-duration">{order.productDuration}</span>
                                )}
                                {order.warrantyPeriod && (
                                  <span className="order-pill-warranty">
                                    <i className="fa-solid fa-shield-halved"></i> {order.warrantyPeriod}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Total & Payment */}
                            <td className="cell-payment">
                              {(() => {
                                const vInfo = parseOrderVoucherInfo(order);
                                const displayPrice = (vInfo.hasVoucher && !order.voucherCode && (Number(order.total) === 0 || Number(order.price) === 35000))
                                  ? 30000
                                  : Number(order.total !== undefined && order.total !== null ? order.total : (order.price || 0));

                                return (
                                  <>
                                    <strong className="order-total-price">
                                      Rp {displayPrice.toLocaleString('id-ID')}
                                    </strong>
                                    {(Number(order.adminFee) > 0 || order.sellerId) && (
                                      <div className="order-fee-profit-meta">
                                        {Number(order.adminFee) > 0 && (
                                          <span className="order-profit-mini-chip">
                                            Admin +Rp {Number(order.adminFee).toLocaleString('id-ID')} (Laba Owner ~Rp {Number(order.ownerProfit || 0).toLocaleString('id-ID')})
                                          </span>
                                        )}
                                        {order.sellerId && (
                                          <span className={`order-seller-settle-chip ${order.sellerSettled ? 'is-settled' : 'is-pending'}`}>
                                            <i className={`fa-solid ${order.sellerSettled ? 'fa-circle-check' : 'fa-clock'}`}></i>{' '}
                                            Dompet {order.sellerStoreName || 'Seller'}: Rp{' '}
                                            {Number(order.sellerPayoutAmount || order.price || 0).toLocaleString('id-ID')}{' '}
                                            {order.sellerSettled ? '(Masuk)' : '(Menunggu Lunas)'}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {vInfo.hasVoucher ? (
                                      <div className="order-voucher-tag-wrap">
                                        <button
                                          type="button"
                                          className="btn-order-voucher-pill"
                                          onClick={() => setSelectedOrderVoucher(order)}
                                          title="Klik untuk melihat rincian voucher yang digunakan"
                                        >
                                          <i className="fa-solid fa-ticket"></i>
                                          <span>Voucher</span>
                                        </button>
                                        <span className="order-pay-method-sub" title={order.paymentMethod}>
                                          {order.paymentMethod && order.paymentMethod.length > 20
                                            ? order.paymentMethod.substring(0, 20) + '...'
                                            : (order.paymentMethod || 'Voucher Promo')}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="order-pay-method">
                                        <i className="fa-solid fa-wallet"></i> {order.paymentMethod || 'QRIS Instant'}
                                      </span>
                                    )}
                                  </>
                                );
                              })()}
                              {order.qty > 1 && (
                                <small className="text-muted">Jumlah: {order.qty} pcs</small>
                              )}
                            </td>

                            {/* Bukti Kiriman (Foto Upload Pembeli / Gateway Lunas) */}
                            <td className="cell-proof">
                              {order.isGatewayPaid || order.proofUrl === 'GATEWAY_SUCCESS' || order.proofUrl === 'CHAIZPAY_SETTLED' || order.proofUrl === 'JANSPAYMENT_SETTLED' || order.proofUrl === 'DOMPET_SETTLED' || order.paymentStatus === 'Lunas' || (order.paymentMethod && (order.paymentMethod.includes('Gateway') || order.paymentMethod.includes('Dompet'))) ? (
                                <div className="proof-action-cell">
                                  <button
                                    type="button"
                                    className="btn-admin-view-proof btn-admin-gateway-verified"
                                    onClick={() => {
                                      setProofImgError(false);
                                      setSelectedOrderProof(order);
                                    }}
                                    title={order.proofUrl === 'DOMPET_SETTLED' || String(order.paymentMethod || '').includes('Dompet')
                                      ? 'Pembayaran Lunas Otomatis via Saldo Dompet Akun'
                                      : 'Pembayaran Terverifikasi LUNAS Otomatis oleh QRIS Payment Gateway'}
                                  >
                                    <i className="fa-solid fa-circle-check text-emerald"></i>
                                    <span>Sukses Pembayaran</span>
                                  </button>
                                  <span
                                    className="proof-timer-badge gateway-badge"
                                    title={order.proofUrl === 'DOMPET_SETTLED' || String(order.paymentMethod || '').includes('Dompet')
                                      ? 'Status Pembayaran LUNAS via Saldo Dompet Pengguna'
                                      : 'Status Pembayaran LUNAS Otomatis oleh Payment Gateway'}
                                  >
                                    <i className={order.proofUrl === 'DOMPET_SETTLED' || String(order.paymentMethod || '').includes('Dompet') ? 'fa-solid fa-wallet text-cyan' : 'fa-solid fa-bolt text-warning'}></i>{' '}
                                    {order.proofUrl === 'DOMPET_SETTLED' || String(order.paymentMethod || '').includes('Dompet')
                                      ? 'Saldo Dompet Lunas'
                                      : 'QRIS Gateway Lunas'}
                                  </span>
                                </div>
                              ) : order.proofUrl ? (
                                <div className="proof-action-cell">
                                  <button
                                    type="button"
                                    className="btn-admin-view-proof"
                                    onClick={() => {
                                      setProofImgError(false);
                                      setSelectedOrderProof(order);
                                    }}
                                    title="Klik untuk melihat foto bukti transfer yang dikirim pembeli"
                                  >
                                    <i className="fa-solid fa-image"></i>
                                    <span>Lihat Kiriman</span>
                                  </button>
                                  <span className="proof-timer-badge" title="Masa aktif foto sebelum terhapus otomatis (2 hari)">
                                    <i className="fa-regular fa-clock"></i> {proofTimeInfo.text}
                                  </span>
                                </div>
                              ) : order.proofExpired ? (
                                <div className="proof-expired-cell" title={order.proofDeletedReason || 'Foto bukti sudah kedaluwarsa'}>
                                  <span className="proof-expired-badge">
                                    <i className="fa-solid fa-trash-can"></i> Foto Terhapus
                                  </span>
                                  <small className="text-muted">(Masa 2 Hari)</small>
                                </div>
                              ) : (
                                <span className="text-muted" style={{ fontSize: '12px' }}>
                                  <i className="fa-solid fa-minus"></i> Tanpa Foto
                                </span>
                              )}
                            </td>

                            {/* Status */}
                            <td className="cell-status">
                              {isProcessing ? (
                                <span className="admin-status-badge badge-processing">
                                  <span className="badge-pulse-dot"></span>
                                  <span>Menunggu Diproses</span>
                                </span>
                              ) : isRejected ? (
                                <div className="admin-status-stack">
                                  <span className="admin-status-badge badge-rejected" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', border: '1px solid rgba(239, 68, 68, 0.35)' }}>
                                    <i className="fa-solid fa-circle-xmark"></i>
                                    <span>Ditolak</span>
                                  </span>
                                  {(order.refunded || Number(order.refundAmount) > 0) && (
                                    <span
                                      className="admin-refund-status-pill"
                                      title={order.refundNote || `Refund via ${order.refundMethod === 'manual' ? 'Manual Transfer' : 'Dompet ChaizStore'}`}
                                    >
                                      <i className="fa-solid fa-rotate-left"></i>
                                      <span>Refund Rp {Number(order.refundAmount || 0).toLocaleString('id-ID')}</span>
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span
                                  className="admin-status-badge badge-completed"
                                  style={
                                    order.deliveryMethod === 'web'
                                      ? { background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.35)' }
                                      : undefined
                                  }
                                >
                                  <i className={order.deliveryMethod === 'web' ? 'fa-solid fa-circle-check text-emerald' : 'fa-brands fa-whatsapp'}></i>
                                  <span>{order.deliveryMethod === 'web' ? 'Selesai di Web' : 'Telah Dikirim WA'}</span>
                                </span>
                              )}

                              {order.rating && (
                                <div className="order-rating-pill" title={`Rating dari pembeli: ${order.rating.stars} bintang`}>
                                  {'★'.repeat(order.rating.stars)}{'☆'.repeat(5 - order.rating.stars)}
                                  <small>({order.rating.stars}/5)</small>
                                </div>
                              )}
                            </td>

                            {/* Credentials sent */}
                            <td className="cell-creds">
                              {hasCreds ? (
                                <div className="creds-summary-box">
                                  {order.credentials.account && (
                                    <div className="creds-summary-line">
                                      <i className="fa-solid fa-at text-cyan"></i>
                                      <span>{order.credentials.account}</span>
                                    </div>
                                  )}
                                  {order.credentials.code && (
                                    <div className="creds-summary-line">
                                      <i className="fa-solid fa-key text-warning"></i>
                                      <span>{order.credentials.code}</span>
                                    </div>
                                  )}
                                  {order.credentials.profile && (
                                    <small className="text-muted">{order.credentials.profile}</small>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted italic" style={{ fontSize: '12px' }}>
                                  Belum diisi admin
                                </span>
                              )}
                            </td>

                            {/* Actions: 1. Ceklis (Selesai Kirim WA), 2. X Merah (Tolak), 3. Pesawat Kertas Lipat (Modal 4 Pilihan) */}
                            <td className="cell-action">
                              <div className="order-actions-cell-group">
                                <button
                                  type="button"
                                  className="btn-admin-order-action-check"
                                  onClick={() => handleQuickCompleteOrder(order)}
                                  title="Ceklis: Tandai pesanan selesai & kirim notifikasi WhatsApp"
                                >
                                  <i className="fa-solid fa-check"></i>
                                </button>
                                <button
                                  type="button"
                                  className="btn-admin-order-action-reject"
                                  onClick={() => handleQuickRejectOrder(order)}
                                  title="X Merah: Proses ditolak (Pembeli dapat opsi Hubungi Admin)"
                                >
                                  <i className="fa-solid fa-xmark"></i>
                                </button>
                                <button
                                  type="button"
                                  className="btn-admin-order-action-plane"
                                  onClick={() => handleOpenFulfillModal(order)}
                                  title="Kirim Pesawat: Rombak kirim Catatan, Akun Premium, Voucer, atau Top Up"
                                >
                                  <i className="fa-solid fa-paper-plane"></i>
                                </button>
                                {(() => {
                                  const tChat = chatThreads.find((t) => t && t.orderId === order.id);
                                  const tUnread = Number(tChat?.unreadByAdmin) || 0;
                                  return (
                                    <button
                                      type="button"
                                      className={`btn-admin-order-action-chat ${tUnread > 0 ? 'has-unread' : ''}`}
                                      onClick={() => {
                                        setSelectedChatOrderId(order.id);
                                        selectAdminTab('chat');
                                      }}
                                      title="Buka Chat Pelanggan untuk transaksi ini"
                                    >
                                      <i className="fa-solid fa-comments"></i>
                                      {tUnread > 0 && <span className="order-chat-unread-dot">{tUnread}</span>}
                                    </button>
                                  );
                                })()}
                                {order.adminProofUrl && (
                                  <button
                                    type="button"
                                    className="btn-admin-order-action-plane"
                                    style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', borderColor: 'rgba(16, 185, 129, 0.4)' }}
                                    onClick={() => window.open(order.adminProofUrl, '_blank')}
                                  title="Lihat Foto Bukti Pengiriman yang Dikirim Admin"
                                  >
                                    <i className="fa-solid fa-camera"></i>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className={`btn-admin-order-action-more ${isRejected ? 'is-rejected-accent' : ''} ${orderMoreMenu?.order?.id === order.id ? 'is-open' : ''}`}
                                  onClick={(e) => handleToggleOrderMoreMenu(e, order)}
                                  title="Titik Tiga: Refund Dana, Cek Akun Pembeli & Lainnya"
                                >
                                  <i className="fa-solid fa-ellipsis-vertical"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Tampilan Kartu Pesanan Khusus Layar HP (<= 768px) */}
                <div className="mobile-cards-only">
                  {filteredOrders.map((order, index) => {
                    const isProcessing = order.status === 'processing';
                    const isRejected = order.status === 'rejected';
                    const hasCreds =
                      order.credentials &&
                      (order.credentials.account || order.credentials.code || order.credentials.password);
                    const proofTimeInfo = getProofTimeRemaining(order);
                    const vInfo = parseOrderVoucherInfo(order);
                    const displayPrice =
                      vInfo.hasVoucher && !order.voucherCode && (Number(order.total) === 0 || Number(order.price) === 35000)
                        ? 30000
                        : Number(order.total !== undefined && order.total !== null ? order.total : (order.price || 0));
                    const isAutoPaid =
                      order.isGatewayPaid ||
                      order.proofUrl === 'GATEWAY_SUCCESS' ||
                      order.proofUrl === 'CHAIZPAY_SETTLED' ||
                      order.proofUrl === 'JANSPAYMENT_SETTLED' ||
                      order.proofUrl === 'DOMPET_SETTLED' ||
                      order.paymentStatus === 'Lunas' ||
                      (order.paymentMethod && (order.paymentMethod.includes('Gateway') || order.paymentMethod.includes('Dompet')));
                    const rowEmail =
                      order.customerEmail && order.customerEmail !== '-'
                        ? order.customerEmail
                        : (order.userEmail && order.userEmail !== '-' ? order.userEmail : (order.email && order.email !== '-' ? order.email : ''));
                    const rowPhone =
                      order.customerPhone && order.customerPhone !== '-'
                        ? order.customerPhone
                        : (order.phone && order.phone !== '-' ? order.phone : (order.wa && order.wa !== '-' ? order.wa : ''));

                    return (
                      <article
                        key={`mord-${order.id || index}`}
                        className={`mobile-record-card ${isProcessing ? 'is-urgent' : isRejected ? 'is-banned' : 'is-online'}`}
                      >
                        <div className="mcard-head">
                          <div className="mcard-id-group">
                            <span className="mcard-id-code">{order.id || '-'}</span>
                            <span className="mcard-subtime">
                              {order.createdAt
                                ? new Date(order.createdAt).toLocaleString('id-ID', {
                                    day: 'numeric',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                  })
                                : '-'}
                            </span>
                          </div>
                          {isProcessing ? (
                            <span className="dash-pill is-amber">Menunggu Proses</span>
                          ) : isRejected ? (
                            <div className="admin-status-stack is-right">
                              <span className="dash-pill is-rose">Ditolak</span>
                              {(order.refunded || Number(order.refundAmount) > 0) && (
                                <span className="admin-refund-status-pill">
                                  <i className="fa-solid fa-rotate-left"></i>
                                  <span>Refund Rp {Number(order.refundAmount || 0).toLocaleString('id-ID')}</span>
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="dash-pill is-emerald">
                              {order.deliveryMethod === 'web' ? 'Selesai di Web' : 'Dikirim WA'}
                            </span>
                          )}
                        </div>

                        <div className="mcard-box">
                          <strong style={{ fontSize: '14px', color: 'var(--dash-text)' }}>
                            {order.productName} {order.qty > 1 ? `(${order.qty}x)` : ''}
                          </strong>
                          <div className="mcard-badges-wrap">
                            {order.productDuration && <span className="order-pill-duration">{order.productDuration}</span>}
                            {order.warrantyPeriod && (
                              <span className="order-pill-warranty">
                                <i className="fa-solid fa-shield-halved"></i> {order.warrantyPeriod}
                              </span>
                            )}
                          </div>
                          <div className="mcard-price-row">
                            <span className="mcard-price-val">Rp {displayPrice.toLocaleString('id-ID')}</span>
                            <span className="mcard-chip">
                              <i className="fa-solid fa-wallet"></i> {order.paymentMethod || 'QRIS Instant'}
                            </span>
                          </div>
                          {(Number(order.adminFee) > 0 || order.sellerId) && (
                            <div className="order-fee-profit-meta" style={{ marginTop: '6px' }}>
                              {Number(order.adminFee) > 0 && (
                                <span className="order-profit-mini-chip">
                                  Laba Owner ~Rp {Number(order.ownerProfit || 0).toLocaleString('id-ID')} (Admin +Rp {Number(order.adminFee).toLocaleString('id-ID')})
                                </span>
                              )}
                              {order.sellerId && (
                                <span className={`order-seller-settle-chip ${order.sellerSettled ? 'is-settled' : 'is-pending'}`}>
                                  Dompet Seller Rp {Number(order.sellerPayoutAmount || order.price || 0).toLocaleString('id-ID')}{' '}
                                  {order.sellerSettled ? '✓' : '(Menunggu Lunas)'}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="mcard-meta-chips">
                          <span className="mcard-chip">
                            <i className="fa-solid fa-user"></i> {order.customerName || 'Pelanggan'}
                          </span>
                          {order.customerUsername && order.customerUsername !== '-' && (
                            <span className="mcard-chip">@{order.customerUsername}</span>
                          )}
                          {rowPhone && (
                            <span className="mcard-chip">
                              <i className="fa-brands fa-whatsapp text-success"></i> {rowPhone}
                            </span>
                          )}
                          {rowEmail && (
                            <span className="mcard-chip">
                              <i className="fa-regular fa-envelope"></i> {rowEmail}
                            </span>
                          )}
                        </div>

                        <div className="mcard-actions">
                          {(isAutoPaid || order.proofUrl) && (
                            <button
                              type="button"
                              className="mbtn"
                              onClick={() => {
                                setProofImgError(false);
                                setSelectedOrderProof(order);
                              }}
                            >
                              <i className={`fa-solid ${isAutoPaid ? 'fa-circle-check text-emerald' : 'fa-image'}`}></i>
                              <span>{isAutoPaid ? 'Lunas Otomatis' : `Bukti (${proofTimeInfo.text})`}</span>
                            </button>
                          )}
                          {vInfo.hasVoucher && (
                            <button
                              type="button"
                              className="mbtn mbtn-warning"
                              onClick={() => setSelectedOrderVoucher(order)}
                            >
                              <i className="fa-solid fa-ticket"></i>
                              <span>Voucher</span>
                            </button>
                          )}
                        </div>

                        {hasCreds && (
                          <div className="mcard-box" style={{ gap: '3px', fontSize: '12px' }}>
                            <strong style={{ color: 'var(--dash-text-muted)', fontSize: '11px' }}>Kredensial Terkirim:</strong>
                            {order.credentials.account && <span>Akun: {order.credentials.account}</span>}
                            {order.credentials.code && <span>Kode: {order.credentials.code}</span>}
                          </div>
                        )}

                        <div className="mcard-actions">
                          <button
                            type="button"
                            className="mbtn mbtn-success mbtn-compact"
                            onClick={() => handleQuickCompleteOrder(order)}
                            title="Tandai Selesai"
                          >
                            <i className="fa-solid fa-check"></i>
                          </button>
                          <button
                            type="button"
                            className="mbtn mbtn-danger mbtn-compact"
                            onClick={() => handleQuickRejectOrder(order)}
                            title="Tolak Pesanan"
                          >
                            <i className="fa-solid fa-xmark"></i>
                          </button>
                          <button
                            type="button"
                            className="mbtn mbtn-primary mbtn-grow"
                            onClick={() => handleOpenFulfillModal(order)}
                          >
                            <i className="fa-solid fa-paper-plane"></i>
                            <span>Kirim / Proses Akun</span>
                          </button>
                          {(() => {
                            const tChat = chatThreads.find((t) => t && t.orderId === order.id);
                            const tUnread = Number(tChat?.unreadByAdmin) || 0;
                            return (
                              <button
                                type="button"
                                className="mbtn mbtn-success mbtn-compact"
                                onClick={() => {
                                  setSelectedChatOrderId(order.id);
                                  selectAdminTab('chat');
                                }}
                                title="Chat Pelanggan"
                                style={{ position: 'relative' }}
                              >
                                <i className="fa-solid fa-comments"></i>
                                {tUnread > 0 && <span className="order-chat-unread-dot">{tUnread}</span>}
                              </button>
                            );
                          })()}
                          {order.adminProofUrl && (
                            <button
                              type="button"
                              className="mbtn mbtn-success mbtn-compact"
                              onClick={() => window.open(order.adminProofUrl, '_blank')}
                              title="Lihat Foto Bukti Pengiriman"
                            >
                              <i className="fa-solid fa-camera"></i>
                            </button>
                          )}
                          <button
                            type="button"
                            className={`mbtn mbtn-compact mbtn-more ${isRejected ? 'is-rejected-accent' : ''} ${orderMoreMenu?.order?.id === order.id ? 'is-open' : ''}`}
                            onClick={(e) => handleToggleOrderMoreMenu(e, order)}
                            title="Titik Tiga: Refund Dana & Cek Akun"
                          >
                            <i className="fa-solid fa-ellipsis-vertical"></i>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
                </>
              )}
            </section>
          </div>
        )}

        {/* ===================================================================
            MENU 4B: CHAT TRANSAKSI PELANGGAN (WHATSAPP WEB + AUTO-BERSIH 3 HARI)
            =================================================================== */}
        {activeAdminTab === 'chat' && (
          <AdminChatTab
            ordersList={adminOrdersList}
            registeredUsers={registeredUsers}
            adminSession={adminSession}
            chatThreads={chatThreads}
            chatSettings={chatSettings}
            expiredMessagesCount={expiredChatMessagesCount}
            selectedOrderId={selectedChatOrderId}
            onSelectOrderId={setSelectedChatOrderId}
            onRefreshThreads={refreshChatThreads}
            onOpenOrderFulfill={(order) => handleOpenFulfillModal(order)}
            onShowToast={showToast}
            isServerOnline={isServerOnline}
          />
        )}

        {/* ===================================================================
            MENU 5: PESANAN DEPOSIT DOMPET (VERIFIKASI QRIS & TOP UP INSTAN)
            =================================================================== */}
        {activeAdminTab === 'deposits' && (
          <div className="tab-pane-content">
            {/* Header & Description */}
            <section className="admin-welcome-bar">
              <div className="welcome-text">
                <h2>🔔 Notifikasi Depo & Pesanan Saldo Dompet</h2>
                <p>
                  Pantau notifikasi deposit masuk dari akun yang sedang login, cek <strong>saldo Dompet pengguna saat ini</strong>, tanggal & waktu lengkap (WIB), serta verifikasi QRIS secara instan.
                  Cukup <strong>sekali klik & ketik nominal</strong> untuk mengirimkan saldo Dompet ke dompet pengguna secara realtime!
                </p>
              </div>

              <div className="admin-quick-actions orders-quick-actions-bar">
                <button
                  type="button"
                  className={`admin-action-btn action-seller-feature ${depositSubView === 'seller' ? 'is-active' : ''}`}
                  onClick={() => setDepositSubView((prev) => (prev === 'seller' ? 'deposits' : 'seller'))}
                  title="Buka fitur khusus Seller Toko, pantau saldo Rp 0, dan bayar gaji Seller"
                >
                  <i className="fa-solid fa-store"></i>
                  <span>Fitur Seller ({sellerStoresList.length})</span>
                  {zeroBalanceSellersCount > 0 && (
                    <span className="seller-btn-zero-pill" title={`${zeroBalanceSellersCount} seller masih bersaldo Rp 0`}>
                      {zeroBalanceSellersCount} Rp 0
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  className="admin-action-btn action-refresh-orders"
                  onClick={() => {
                    syncDepositsFromCloud().then((fresh) => {
                      if (fresh) setDepositsList(fresh);
                    });
                    syncRegisteredUsersFromCloud().then((fresh) => {
                      if (fresh) setRegisteredUsers(fresh);
                    });
                    syncSellerStoresFromCloud()
                      .then(() => {
                        setSellerStoresList(getAllRegisteredStoresList());
                        setAllSellerStoresList(getAllStoresForAdminList());
                      })
                      .catch(() => {});
                    syncSellerWithdrawalsFromCloud()
                      .then((wds) => {
                        if (Array.isArray(wds)) setSellerWithdrawalsList(wds);
                      })
                      .catch(() => {});
                    setDepositsList(getDeposits());
                    setSellerStoresList(getAllRegisteredStoresList());
                    setAllSellerStoresList(getAllStoresForAdminList());
                    showToast('Data deposit, saldo Rp 0 & daftar seller dimuat ulang!', 'fa-arrows-rotate', 'info');
                  }}
                  title="Muat ulang data pengajuan deposit & seller"
                >
                  <i className="fa-solid fa-arrows-rotate"></i>
                  <span>Refresh Depo</span>
                </button>
              </div>
            </section>

            {depositSubView === 'seller' ? (
              <AdminDepositSellerPanel
                sellerStores={sellerStoresList}
                pendingSellersCount={pendingSellersCount}
                totalAdminStoresCount={allSellerStoresList.length}
                onOpenSellerTokoTab={() => setActiveAdminTab('sellers')}
                registeredUsers={registeredUsers}
                depositsList={depositsList}
                onPaySellerSalary={handleExecutePaySellerSalary}
                onBackToDeposits={() => setDepositSubView('deposits')}
                onJumpToDepositSearch={(query) => {
                  setDepositSearch(query || '');
                  setDepositFilter('all');
                  setDepositSubView('deposits');
                }}
                formatFullDateTime={formatDepositFullDateTime}
                formatTimeAgo={formatTimeAgo}
              />
            ) : (
              <>

            {/* Live Depo Alert Box (Menampilkan Notifikasi Depo Terkini) */}
            {depositsList.length > 0 && (
              <section className="depo-live-alert-box">
                <div className="depo-live-alert-header">
                  <h4 className="depo-live-alert-title">
                    <i className="fa-solid fa-bell text-warning"></i>
                    <span>Notifikasi Depo Masuk Terkini</span>
                  </h4>
                  <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                    Menampilkan 3 deposit terbaru dari akun pengguna
                  </span>
                </div>
                <div className="depo-live-alert-grid">
                  {depositsList.slice(0, 3).map((dep) => {
                    const matchedUser = (registeredUsers || []).find(
                      (u) =>
                        (dep.userId && (u.id === dep.userId || u.userId === dep.userId)) ||
                        (dep.userEmail && u.email && u.email.toLowerCase() === dep.userEmail.toLowerCase())
                    );
                    const userBal =
                      matchedUser?.chaizMoney != null
                        ? Number(matchedUser.chaizMoney) || 0
                        : dep.balanceSnapshot != null
                        ? Number(dep.balanceSnapshot) || 0
                        : 0;
                    const matchedSellerStore = findSellerStoreForDeposit(dep);
                    const avatar = matchedUser?.picture || matchedUser?.photoURL || dep.userAvatar;
                    const dt = formatDepositFullDateTime(dep.createdAt);
                    const isUrgent = dep.status === 'pending';

                    return (
                      <div key={`live-card-${dep.id}`} className={`depo-live-card ${isUrgent ? 'urgent' : dep.status === 'approved' ? 'approved' : ''}`}>
                        <div className="depo-card-top">
                          <div className="depo-card-user">
                            {avatar ? (
                              <img
                                src={avatar}
                                alt={dep.userName || 'User'}
                                className="depo-card-avatar"
                                referrerPolicy="no-referrer"
                                onError={(e) => { e.target.style.display = 'none'; }}
                              />
                            ) : (
                              <div className="depo-card-initial">
                                {((dep.userName || matchedUser?.name || 'U').charAt(0)).toUpperCase()}
                              </div>
                            )}
                            <div className="depo-card-info">
                              <strong className="depo-card-name">{dep.userName || matchedUser?.name || 'Pengguna'}</strong>
                              <span className="depo-card-email">{dep.userEmail || matchedUser?.email || '-'}</span>
                              {matchedSellerStore && (
                                <span className="depo-seller-inline-badge">
                                  <i className="fa-solid fa-store"></i> {matchedSellerStore.storeName}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className={`deposit-badge ${dep.status}`} style={{ fontSize: '0.68rem', padding: '2px 8px' }}>
                            {dep.status === 'pending' ? 'Menunggu' : dep.status === 'approved' ? 'Lunas' : 'Ditolak'}
                          </span>
                        </div>

                        <div className="depo-card-body">
                          <div className="depo-card-nominal">
                            <span className="depo-card-nominal-label">Nominal Depo:</span>
                            <strong className="depo-card-nominal-val">+ Rp {Number(dep.amount || 0).toLocaleString('id-ID')}</strong>
                          </div>
                          <div className="depo-card-balance">
                            <span className="depo-card-balance-label">Saldo Akun Saat Ini:</span>
                            <strong className={`depo-card-balance-val ${userBal === 0 ? 'is-zero' : ''}`}>
                              Rp {userBal.toLocaleString('id-ID')}
                            </strong>
                          </div>
                        </div>

                        <div className="depo-card-footer">
                          <div className="depo-card-time">
                            <i className="fa-regular fa-clock" style={{ color: '#06b6d4' }}></i>
                            <span>{dt.full}</span>
                          </div>
                          <span style={{ fontStyle: 'italic' }}>{formatTimeAgo(dep.createdAt)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Stat Cards Pesanan Deposit */}
            <section className="admin-stats-grid orders-stats-grid">
              <div
                className={`admin-stat-card ${depositFilter === 'all' ? 'active-filter' : ''}`}
                onClick={() => setDepositFilter('all')}
                style={{ cursor: 'pointer' }}
              >
                <div className="stat-icon-wrap" style={{ background: 'rgba(6, 182, 212, 0.15)', color: '#06b6d4' }}>
                  <i className="fa-solid fa-money-bill-transfer"></i>
                </div>
                <div className="stat-info">
                  <span className="stat-label">Total Pesanan Deposit</span>
                  <strong className="stat-value">{depositsStats.total}</strong>
                </div>
              </div>

              <div
                className={`admin-stat-card ${depositFilter === 'pending' ? 'active-filter' : ''}`}
                onClick={() => setDepositFilter('pending')}
                style={{ cursor: 'pointer' }}
              >
                <div className="stat-icon-wrap" style={{ background: 'rgba(234, 179, 8, 0.15)', color: '#facc15' }}>
                  <i className="fa-solid fa-clock"></i>
                </div>
                <div className="stat-info">
                  <span className="stat-label">Menunggu Verifikasi</span>
                  <strong className="stat-value text-warning">{depositsStats.pendingCount}</strong>
                </div>
              </div>

              <div
                className={`admin-stat-card ${depositFilter === 'approved' ? 'active-filter' : ''}`}
                onClick={() => setDepositFilter('approved')}
                style={{ cursor: 'pointer' }}
              >
                <div className="stat-icon-wrap" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#34d399' }}>
                  <i className="fa-solid fa-circle-check"></i>
                </div>
                <div className="stat-info">
                  <span className="stat-label">Disetujui / Terkirim</span>
                  <strong className="stat-value text-success">{depositsStats.approvedCount}</strong>
                </div>
              </div>

              <div
                className={`admin-stat-card ${depositFilter === 'rejected' ? 'active-filter' : ''}`}
                onClick={() => setDepositFilter('rejected')}
                style={{ cursor: 'pointer' }}
              >
                <div className="stat-icon-wrap" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171' }}>
                  <i className="fa-solid fa-circle-xmark"></i>
                </div>
                <div className="stat-info">
                  <span className="stat-label">Ditolak</span>
                  <strong className="stat-value text-danger">{depositsStats.rejectedCount}</strong>
                </div>
              </div>

              <div className="admin-stat-card">
                <div className="stat-icon-wrap" style={{ background: 'rgba(124, 58, 237, 0.15)', color: '#c084fc' }}>
                  <i className="fa-solid fa-rupiah-sign"></i>
                </div>
                <div className="stat-info">
                  <span className="stat-label">Total Saldo Dompet Terkirim</span>
                  <strong className="stat-value text-cyan" style={{ fontSize: '1.15rem' }}>
                    Rp {depositsStats.totalApprovedAmount.toLocaleString('id-ID')}
                  </strong>
                </div>
              </div>
            </section>

            {/* Filter & Search Bar */}
            <section className="admin-filter-bar">
              <div className="filter-pill-group">
                <button
                  type="button"
                  className={`filter-pill ${depositFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setDepositFilter('all')}
                >
                  Semua ({depositsStats.total})
                </button>
                <button
                  type="button"
                  className={`filter-pill ${depositFilter === 'pending' ? 'active' : ''}`}
                  onClick={() => setDepositFilter('pending')}
                >
                  <span className="pill-dot warning"></span>
                  Menunggu ({depositsStats.pendingCount})
                </button>
                <button
                  type="button"
                  className={`filter-pill ${depositFilter === 'approved' ? 'active' : ''}`}
                  onClick={() => setDepositFilter('approved')}
                >
                  <span className="pill-dot success"></span>
                  Disetujui ({depositsStats.approvedCount})
                </button>
                <button
                  type="button"
                  className={`filter-pill ${depositFilter === 'rejected' ? 'active' : ''}`}
                  onClick={() => setDepositFilter('rejected')}
                >
                  <span className="pill-dot danger"></span>
                  Ditolak ({depositsStats.rejectedCount})
                </button>
              </div>

              <div className="search-input-wrap">
                <i className="fa-solid fa-magnifying-glass search-icon"></i>
                <input
                  type="text"
                  placeholder="Cari ID pesanan deposit, nama, email, whatsapp..."
                  value={depositSearch}
                  onChange={(e) => setDepositSearch(e.target.value)}
                  className="admin-search-input"
                />
                {depositSearch && (
                  <button
                    type="button"
                    className="clear-search-btn"
                    onClick={() => setDepositSearch('')}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            </section>

            {/* Deposits Orders Table */}
            <section className="admin-orders-list-section">
              {filteredDepositsList.length === 0 ? (
                <div className="admin-empty-state">
                  <i className="fa-solid fa-money-bill-transfer"></i>
                  <h3>Belum Ada Pesanan Deposit</h3>
                  <p>Tidak ada data pesanan deposit Dompet pada filter ini.</p>
                </div>
              ) : (
                <>
                <div className="admin-orders-table-wrapper desktop-table-only">
                  <table className="admin-orders-table">
                    <thead>
                      <tr>
                        <th>ID & Waktu Lengkap (WIB)</th>
                        <th>Akun Pengguna & Saldo Dompet</th>
                        <th>Nominal Depo & Metode</th>
                        <th>Bukti QRIS / Verifikasi</th>
                        <th>Status Depo</th>
                        <th style={{ textAlign: 'center' }}>Aksi Kirim Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDepositsList.map((dep) => {
                        const isPending = dep.status === 'pending';
                        const isApproved = dep.status === 'approved';
                        const isRejected = dep.status === 'rejected';

                        const matchedUser = (registeredUsers || []).find(
                          (u) =>
                            (dep.userId && (u.id === dep.userId || u.userId === dep.userId)) ||
                            (dep.userEmail && u.email && u.email.toLowerCase() === dep.userEmail.toLowerCase())
                        );
                        const userCurrentChaizMoney =
                          matchedUser?.chaizMoney != null
                            ? Number(matchedUser.chaizMoney) || 0
                            : dep.balanceSnapshot != null
                            ? Number(dep.balanceSnapshot) || 0
                            : 0;
                        const matchedSellerStore = findSellerStoreForDeposit(dep);
                        const isSaleCreditDep =
                          dep.depositType === 'seller_sale' ||
                          dep.gateway === 'auto_qris_sale' ||
                          dep.gateway === 'seller_sale_settled';
                        const isSalaryDep =
                          dep.depositType === 'seller_salary' ||
                          dep.gateway === 'seller_salary' ||
                          dep.paymentMethod === 'Gaji Seller Toko';
                        const userAvatar = matchedUser?.picture || matchedUser?.photoURL || dep.userAvatar;
                        const dt = formatDepositFullDateTime(dep.createdAt);

                        return (
                          <tr key={dep.id} className={isPending ? 'order-row-urgent' : ''}>
                            {/* ID & Date */}
                            <td>
                              <div className="depo-time-cell">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span className="depo-id-badge">#{String(dep.id || '').slice(-8)}</span>
                                  <span className="depo-relative-text">{formatTimeAgo(dep.createdAt)}</span>
                                </div>
                                <div className="depo-date-text">
                                  <i className="fa-regular fa-calendar" style={{ marginRight: '4px', color: '#06b6d4' }}></i>
                                  {dt.dateFormatted}
                                </div>
                                <div className="depo-time-text">
                                  <i className="fa-regular fa-clock" style={{ color: '#38bdf8' }}></i>
                                  {dt.timeFormatted}
                                </div>
                              </div>
                            </td>

                            {/* User details & Current Dompet Balance */}
                            <td>
                              <div className="depo-user-cell">
                                <div className="depo-user-avatar-wrap">
                                  {userAvatar ? (
                                    <img
                                      src={userAvatar}
                                      alt={dep.userName || 'User'}
                                      className="depo-user-avatar"
                                      referrerPolicy="no-referrer"
                                      onError={(e) => { e.target.style.display = 'none'; }}
                                    />
                                  ) : (
                                    <div className="depo-user-initial">
                                      {((dep.userName || matchedUser?.name || 'U').charAt(0)).toUpperCase()}
                                    </div>
                                  )}
                                </div>
                                <div className="depo-user-details">
                                  <strong className="depo-user-name">
                                    {dep.userName || matchedUser?.name || 'Pengguna'}
                                  </strong>
                                  <span className="depo-user-email">
                                    <i className="fa-regular fa-envelope" style={{ marginRight: '4px' }}></i>
                                    {dep.userEmail || matchedUser?.email || '-'}
                                  </span>
                                  {dep.userPhone && (
                                    <a
                                      href={`https://wa.me/${String(dep.userPhone).replace(/\D/g, '')}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="depo-user-phone"
                                    >
                                      <i className="fa-brands fa-whatsapp"></i> {dep.userPhone}
                                    </a>
                                  )}
                                  {matchedSellerStore && (
                                    <span className="depo-seller-inline-badge" title={`Seller Toko: ${matchedSellerStore.storeName}`}>
                                      <i className="fa-solid fa-store"></i> Seller: {matchedSellerStore.storeName}
                                    </span>
                                  )}
                                  {/* Saldo Dompet Akun Saat Ini (otomatis tampil termasuk Rp 0) */}
                                  <div
                                    className={`user-current-chaizmoney-badge ${userCurrentChaizMoney === 0 ? 'is-zero' : ''}`}
                                    title="Jumlah Saldo Dompet yang dimiliki akun ini saat ini"
                                  >
                                    <i className="fa-solid fa-wallet text-cyan"></i>
                                    <span className="badge-label">Saldo Akun:</span>
                                    <strong>Rp {userCurrentChaizMoney.toLocaleString('id-ID')}</strong>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Nominal & Gateway */}
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <strong style={{ fontSize: '1.08rem', color: 'var(--admin-cyan-light, #22d3ee)', fontWeight: 800 }}>
                                  + Rp {Number(dep.amount || 0).toLocaleString('id-ID')}
                                </strong>
                                {isSaleCreditDep ? (
                                  <span className="depo-gateway-pill gateway-salary" style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#34d399', borderColor: 'rgba(16, 185, 129, 0.35)' }}>
                                    <i className="fa-solid fa-coins"></i> Penjualan Lunas (Auto)
                                  </span>
                                ) : isSalaryDep ? (
                                  <span className="depo-gateway-pill gateway-salary">
                                    <i className="fa-solid fa-hand-holding-dollar"></i> Gaji Seller Toko
                                  </span>
                                ) : dep.gateway === 'chaizpay_qris' || dep.proofUrl === 'CHAIZPAY_SETTLED' ? (
                                  <span className="depo-gateway-pill gateway-janspay">
                                    <i className="fa-solid fa-bolt text-emerald"></i> ChaizPay Self-QRIS
                                  </span>
                                ) : dep.gateway === 'janspayment' ? (
                                  <span className="depo-gateway-pill gateway-janspay">
                                    <i className="fa-solid fa-bolt text-warning"></i> JansPayment QRIS
                                  </span>
                                ) : (
                                  <span className="depo-gateway-pill gateway-manual">
                                    <i className="fa-solid fa-qrcode"></i> QRIS Manual
                                  </span>
                                )}
                                {isApproved && dep.creditedAmount && dep.creditedAmount !== dep.amount && (
                                  <span style={{ fontSize: '0.74rem', color: 'var(--dash-emerald, #34d399)', fontWeight: 600 }}>
                                    <i className="fa-solid fa-check"></i> Masuk: Rp {Number(dep.creditedAmount).toLocaleString('id-ID')}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Bukti Foto / QRIS Gateway */}
                            <td>
                              {isSaleCreditDep || dep.proofUrl === 'SELLER_SALE_SETTLED' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                  <span style={{ fontSize: '0.74rem', color: 'var(--dash-emerald, #34d399)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <i className="fa-solid fa-store"></i> {dep.sellerStoreName || matchedSellerStore?.storeName || 'Toko Seller'}
                                  </span>
                                  <span style={{ fontSize: '0.68rem', color: 'var(--dash-text-muted, #94a3b8)' }}>
                                    Masuk Otomatis QRIS/Lunas
                                  </span>
                                </div>
                              ) : isSalaryDep || dep.proofUrl === 'SELLER_SALARY_PAYOUT' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                  <span style={{ fontSize: '0.74rem', color: 'var(--dash-emerald, #34d399)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <i className="fa-solid fa-store"></i> {dep.sellerStoreName || matchedSellerStore?.storeName || 'Toko Seller'}
                                  </span>
                                  <span style={{ fontSize: '0.68rem', color: 'var(--dash-text-muted, #94a3b8)' }}>
                                    Gaji Seller Dompet
                                  </span>
                                </div>
                              ) : dep.gateway === 'chaizpay_qris' || dep.proofUrl === 'CHAIZPAY_SETTLED' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                  <span style={{ fontSize: '0.74rem', color: 'var(--dash-emerald, #34d399)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <i className="fa-solid fa-shield-check"></i> ChaizPay Self-QRIS
                                  </span>
                                  <span style={{ fontSize: '0.68rem', color: 'var(--dash-text-muted, #94a3b8)' }}>
                                    Lunas Otomatis (SeaBank/GoPay)
                                  </span>
                                </div>
                              ) : dep.gateway === 'janspayment' || dep.proofUrl === 'JANSPAYMENT_SETTLED' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                  <span style={{ fontSize: '0.74rem', color: 'var(--dash-emerald, #34d399)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <i className="fa-solid fa-shield-check"></i> Gateway Otomatis
                                  </span>
                                  <span style={{ fontSize: '0.68rem', color: 'var(--dash-text-muted, #94a3b8)' }}>
                                    NMID JansPay
                                  </span>
                                </div>
                              ) : dep.proofUrl ? (
                                <button
                                  type="button"
                                  className="proof-thumb-btn"
                                  onClick={() => setSelectedDepositProof(dep)}
                                  title="Klik untuk memperbesar bukti pembayaran"
                                >
                                  <img
                                    src={dep.proofUrl}
                                    alt="Bukti Transfer"
                                    className="deposit-proof-thumb"
                                  />
                                </button>
                              ) : (
                                <span style={{ fontSize: '0.75rem', color: 'var(--dash-text-muted, #94a3b8)' }}>Tidak ada foto</span>
                              )}
                            </td>

                            {/* Status */}
                            <td>
                              <span className={`deposit-badge ${dep.status}`}>
                                {isPending && <i className="fa-solid fa-clock"></i>}
                                {isApproved && <i className="fa-solid fa-circle-check"></i>}
                                {isRejected && <i className="fa-solid fa-circle-xmark"></i>}
                                {isPending ? 'Menunggu' : isApproved ? 'Lunas / Berhasil' : 'Ditolak'}
                              </span>
                              {isApproved && dep.approvedBy && (
                                <div style={{ fontSize: '0.7rem', color: 'var(--dash-text-muted, #94a3b8)', marginTop: '2px' }}>
                                  oleh: {dep.approvedBy}
                                </div>
                              )}
                              {isRejected && dep.rejectReason && (
                                <div style={{ fontSize: '0.7rem', color: 'var(--dash-rose, #f87171)', marginTop: '2px' }}>
                                  Alasan: {dep.rejectReason}
                                </div>
                              )}
                            </td>

                            {/* Actions */}
                            <td style={{ textAlign: 'center' }}>
                              {isPending ? (
                                <div className="deposit-action-btns" style={{ justifyContent: 'center' }}>
                                  <button
                                    type="button"
                                    className="btn-action-credit"
                                    onClick={() => handleOpenCreditModal(dep)}
                                    title="Kirim saldo Dompet ke dompet pengguna"
                                  >
                                    <i className="fa-solid fa-paper-plane"></i>
                                    <span>Kirim Saldo Dompet</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-action-reject"
                                    onClick={() => handleOpenRejectDepositModal(dep)}
                                    title="Tolak pesanan deposit ini"
                                  >
                                    <i className="fa-solid fa-xmark"></i>
                                    <span>Tolak</span>
                                  </button>
                                </div>
                              ) : (
                                <span style={{ fontSize: '0.78rem', color: 'var(--dash-text-muted, #64748b)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                  <i className="fa-solid fa-circle-check text-success"></i> Selesai Diproses
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Tampilan Kartu Deposit Khusus Layar HP (<= 768px) */}
                <div className="mobile-cards-only">
                  {filteredDepositsList.map((dep) => {
                    const isPending = dep.status === 'pending';
                    const isApproved = dep.status === 'approved';
                    const isRejected = dep.status === 'rejected';
                    const matchedUser = (registeredUsers || []).find(
                      (u) =>
                        (dep.userId && (u.id === dep.userId || u.userId === dep.userId)) ||
                        (dep.userEmail && u.email && u.email.toLowerCase() === dep.userEmail.toLowerCase())
                    );
                    const userCurrentChaizMoney =
                      matchedUser?.chaizMoney != null
                        ? Number(matchedUser.chaizMoney) || 0
                        : dep.balanceSnapshot != null
                        ? Number(dep.balanceSnapshot) || 0
                        : 0;
                    const matchedSellerStore = findSellerStoreForDeposit(dep);
                    const isSalaryDep =
                      dep.depositType === 'seller_salary' ||
                      dep.gateway === 'seller_salary' ||
                      dep.paymentMethod === 'Gaji Seller Toko';
                    const userAvatar = matchedUser?.picture || matchedUser?.photoURL || dep.userAvatar;
                    const dt = formatDepositFullDateTime(dep.createdAt);

                    return (
                      <article
                        key={`mdep-${dep.id}`}
                        className={`mobile-record-card ${isPending ? 'is-urgent' : isApproved ? 'is-online' : 'is-banned'}`}
                      >
                        <div className="mcard-head">
                          <div className="mcard-id-group">
                            <span className="mcard-id-code">#{String(dep.id || '').slice(-8)}</span>
                            <span className="mcard-subtime">{formatTimeAgo(dep.createdAt)} &bull; {dt.timeFormatted}</span>
                          </div>
                          <span className={`dash-pill ${isPending ? 'is-amber' : isApproved ? 'is-emerald' : 'is-rose'}`}>
                            {isPending ? 'Menunggu' : isApproved ? 'Lunas' : 'Ditolak'}
                          </span>
                        </div>

                        <div className="mcard-user-row">
                          {userAvatar ? (
                            <img src={userAvatar} alt={dep.userName || 'User'} className="mcard-avatar-img" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="mcard-avatar-init">
                              {((dep.userName || matchedUser?.name || 'U').charAt(0)).toUpperCase()}
                            </div>
                          )}
                          <div className="mcard-user-meta">
                            <strong>{dep.userName || matchedUser?.name || 'Pengguna'}</strong>
                            <span>{dep.userEmail || matchedUser?.email || '-'}</span>
                            {matchedSellerStore && (
                              <span className="depo-seller-inline-badge">
                                <i className="fa-solid fa-store"></i> Seller: {matchedSellerStore.storeName}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mcard-box">
                          <div className="mcard-price-row">
                            <span className="mcard-price-val">+ Rp {Number(dep.amount || 0).toLocaleString('id-ID')}</span>
                            <span className="mcard-chip">
                              <i className={`fa-solid ${isSalaryDep ? 'fa-hand-holding-dollar text-success' : dep.gateway === 'chaizpay_qris' || dep.gateway === 'janspayment' ? 'fa-bolt text-warning' : 'fa-qrcode'}`}></i>
                              {isSalaryDep ? 'Gaji Seller' : dep.gateway === 'chaizpay_qris' ? 'ChaizPay QRIS' : dep.gateway === 'janspayment' ? 'JansPay QRIS' : 'QRIS Manual'}
                            </span>
                          </div>
                          <div className="mcard-meta-chips">
                            <span className={`mcard-chip ${userCurrentChaizMoney === 0 ? 'is-zero-wallet' : ''}`}>
                              <i className="fa-solid fa-wallet"></i> Saldo Akun: Rp {userCurrentChaizMoney.toLocaleString('id-ID')}
                            </span>
                            {dep.userPhone && (
                              <a
                                href={`https://wa.me/${String(dep.userPhone).replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noreferrer"
                                className="mcard-chip"
                                style={{ textDecoration: 'none' }}
                              >
                                <i className="fa-brands fa-whatsapp text-success"></i> {dep.userPhone}
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="mcard-actions">
                          {dep.proofUrl && (
                            <button
                              type="button"
                              className="mbtn"
                              onClick={() => setSelectedDepositProof(dep)}
                            >
                              <i className="fa-solid fa-image"></i>
                              <span>Bukti QRIS</span>
                            </button>
                          )}
                          {isPending ? (
                            <>
                              <button
                                type="button"
                                className="mbtn mbtn-primary mbtn-grow"
                                onClick={() => handleOpenCreditModal(dep)}
                              >
                                <i className="fa-solid fa-paper-plane"></i>
                                <span>Kirim Saldo</span>
                              </button>
                              <button
                                type="button"
                                className="mbtn mbtn-danger"
                                onClick={() => handleOpenRejectDepositModal(dep)}
                              >
                                <i className="fa-solid fa-xmark"></i>
                                <span>Tolak</span>
                              </button>
                            </>
                          ) : (
                            <span className="mcard-chip" style={{ flex: 1, justifyContent: 'center' }}>
                              <i className="fa-solid fa-circle-check text-success"></i>
                              {isApproved ? `Disetujui ${dep.approvedBy || ''}` : `Alasan: ${dep.rejectReason || 'Ditolak'}`}
                            </span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
                </>
              )}
            </section>
              </>
            )}
          </div>
        )}

        {/* ===================================================================
            MENU KHUSUS: SELLER TOKO (PENDING ACC, BAYAR GAJI, KURANGI SALDO & PENCAIRAN)
            =================================================================== */}
        {activeAdminTab === 'sellers' && (
          <AdminSellerTokoTab
            allStores={allSellerStoresList}
            allSellerProducts={allSellerProductsList}
            registeredUsers={registeredUsers}
            depositsList={depositsList}
            withdrawalsList={sellerWithdrawalsList}
            passwordResetRequests={passwordResetRequests}
            adminToken={adminSession?.token || ''}
            onReviewStore={handleReviewSellerStore}
            onModerateProduct={handleModerateSellerProduct}
            onDeleteProduct={handleAdminDeleteSellerProduct}
            onPaySalary={handleExecutePaySellerSalary}
            onDeductWallet={handleDeductSellerWallet}
            onSubmitWithdrawal={handleAdminSubmitWithdrawal}
            onProcessWithdrawal={handleProcessSellerWithdrawal}
            onExecutePasswordReset={handleExecuteAdminPasswordReset}
            onRejectPasswordReset={handleRejectAdminPasswordReset}
            onRefreshAll={() => {
              syncSellerStoresFromCloud().then(() => {
                setSellerStoresList(getAllRegisteredStoresList());
                setAllSellerStoresList(getAllStoresForAdminList());
                setAllSellerProductsList(getAllSellerProductsLocal());
              });
              syncSellerWithdrawalsFromCloud().then((wds) => Array.isArray(wds) && setSellerWithdrawalsList(wds));
              syncPasswordResetRequestsFromCloud(adminSession?.token || '').then((prs) => {
                if (Array.isArray(prs)) setPasswordResetRequests(prs);
              });
              syncRegisteredUsersFromCloud().then((u) => Array.isArray(u) && setRegisteredUsers(u));
              syncDepositsFromCloud().then((d) => Array.isArray(d) && setDepositsList(d));
              showToast('Data Seller Toko, pending & pencairan dimuat ulang!', 'fa-arrows-rotate', 'info');
            }}
            formatFullDateTime={formatDepositFullDateTime}
            formatTimeAgo={formatTimeAgo}
          />
        )}

        {/* ===================================================================
            MENU 6: GUDANG VOUCHER (KELOLA VOUCHER & DISKON MINIMAL BELANJA)
            =================================================================== */}
        {activeAdminTab === 'vouchers' && (
          <div className="tab-pane-content">
            {/* Header & Stats Banner */}
            <section className="admin-welcome-bar">
              <div className="welcome-text">
                <h2>🎟️ Gudang Voucher & Promo Toko</h2>
                <p>
                  Kelola kode voucher diskon untuk pembeli. Anda dapat mengatur <strong>nominal potongan harga</strong>, menetapkan aturan <strong>minimal pembelian</strong> (misal belanja minimal Rp 20.000 baru bisa menggunakan voucher), serta memantau voucher yang <strong>sudah digunakan (1x pakai langsung hangus)</strong>.
                </p>
              </div>

              <div className="admin-quick-actions">
                <button
                  type="button"
                  className="admin-action-btn action-refresh-orders"
                  onClick={async () => {
                    const fresh = await syncVouchersFromCloud();
                    setVouchersList(Array.isArray(fresh) ? fresh : getStoredVouchers());
                    showToast('Data Gudang Voucher disinkronkan dari Cloud!', 'fa-arrows-rotate', 'info');
                  }}
                  title="Muat ulang daftar voucher dari Cloud"
                >
                  <i className="fa-solid fa-arrows-rotate"></i>
                  <span>Refresh Gudang</span>
                </button>
              </div>
            </section>

            {/* Voucher Stats Cards */}
            <section className="admin-stats-grid">
              <div
                className={`admin-stat-card ${voucherFilter === 'all' ? 'active-filter' : ''}`}
                onClick={() => setVoucherFilter('all')}
                style={{ cursor: 'pointer' }}
              >
                <div className="stat-icon-wrap" style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#c084fc' }}>
                  <i className="fa-solid fa-ticket"></i>
                </div>
                <div className="stat-info">
                  <span className="stat-label">Total Semua Voucher</span>
                  <strong className="stat-value">{vouchersList.length}</strong>
                </div>
              </div>

              <div
                className={`admin-stat-card ${voucherFilter === 'active' ? 'active-filter' : ''}`}
                onClick={() => setVoucherFilter('active')}
                style={{ cursor: 'pointer' }}
              >
                <div className="stat-icon-wrap" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#34d399' }}>
                  <i className="fa-solid fa-circle-check"></i>
                </div>
                <div className="stat-info">
                  <span className="stat-label">Voucher Aktif (Siap Pakai)</span>
                  <strong className="stat-value text-success">
                    {vouchersList.filter((v) => !v.isUsed && v.isActive !== false).length}
                  </strong>
                </div>
              </div>

              <div
                className={`admin-stat-card ${voucherFilter === 'used' ? 'active-filter' : ''}`}
                onClick={() => setVoucherFilter('used')}
                style={{ cursor: 'pointer' }}
              >
                <div className="stat-icon-wrap" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171' }}>
                  <i className="fa-solid fa-fire"></i>
                </div>
                <div className="stat-info">
                  <span className="stat-label">Telah Hangus Dipakai</span>
                  <strong className="stat-value text-danger">
                    {vouchersList.filter((v) => v.isUsed).length}
                  </strong>
                </div>
              </div>
            </section>

            {/* Main Gudang Voucher Grid (Form Tambah Kiri, List Voucher Kanan) */}
            <div className="gudang-voucher-layout">
              {/* Form Tambah Voucher */}
              <div className="voucher-form-card">
                <div className="voucher-form-header">
                  <div className="voucher-header-badge">
                    <i className="fa-solid fa-ticket"></i>
                  </div>
                  <div>
                    <h3>Terbitkan Voucher Baru</h3>
                    <span>Buat kode promo baru untuk pembeli</span>
                  </div>
                </div>

                <form onSubmit={handleAddVoucherSubmit} className="voucher-create-form">
                  {/* Nama Voucher */}
                  <div className="vch-form-group">
                    <label className="vch-form-label" htmlFor="vchName">
                      <i className="fa-solid fa-tag text-purple"></i> Nama / Keterangan Promo <span className="text-danger">*</span>
                    </label>
                    <div className="vch-input-box">
                      <input
                        type="text"
                        id="vchName"
                        className="admin-vch-input"
                        placeholder="contoh: Promo Bebas Biaya atau Gajian Spesial"
                        value={voucherNameInput}
                        onChange={(e) => setVoucherNameInput(e.target.value)}
                        autoComplete="off"
                      />
                    </div>
                  </div>

                  {/* Kode Voucher */}
                  <div className="vch-form-group">
                    <div className="vch-label-row">
                      <label className="vch-form-label" htmlFor="vchCode">
                        <i className="fa-solid fa-barcode text-cyan"></i> Kode Voucher (Kupon) <span className="text-danger">*</span>
                      </label>
                      <button
                        type="button"
                        className="btn-random-code"
                        onClick={generateRandomVoucherCode}
                        title="Buat kode kupon acak otomatis"
                      >
                        <i className="fa-solid fa-dice"></i> Acak Kode
                      </button>
                    </div>
                    <div className="vch-input-box">
                      <input
                        type="text"
                        id="vchCode"
                        className="admin-vch-input vch-code-field"
                        placeholder="contoh: CHAIZ20K, FREEDEM32"
                        value={voucherCodeInput}
                        onChange={(e) => setVoucherCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                        required
                        autoComplete="off"
                      />
                    </div>
                    <small className="vch-hint-text">
                      <i className="fa-solid fa-circle-info"></i> Huruf otomatis kapital tanpa spasi.
                    </small>
                  </div>

                  {/* Potongan Diskon */}
                  <div className="vch-form-group">
                    <label className="vch-form-label" htmlFor="vchDiscount">
                      <i className="fa-solid fa-money-bill-wave text-emerald"></i> Jumlah Potongan Diskon (Rp) <span className="text-danger">*</span>
                    </label>
                    <div className="vch-currency-input-wrap">
                      <span className="vch-currency-prefix">Rp</span>
                      <input
                        type="number"
                        id="vchDiscount"
                        className="admin-vch-input vch-currency-field"
                        placeholder="20000"
                        value={voucherDiscountInput}
                        onChange={(e) => setVoucherDiscountInput(e.target.value)}
                        min="500"
                        step="500"
                        required
                      />
                    </div>
                    {/* Preset Nominal Diskon */}
                    <div className="vch-quick-presets">
                      <span className="preset-label">Pilihan Cepat:</span>
                      {[5000, 10000, 20000, 30000, 35000, 50000].map((amt) => (
                        <button
                          key={`preset-disc-${amt}`}
                          type="button"
                          className={`vch-preset-chip ${Number(voucherDiscountInput) === amt ? 'active' : ''}`}
                          onClick={() => setVoucherDiscountInput(String(amt))}
                        >
                          Rp {amt.toLocaleString('id-ID')}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Pengaturan Syarat Minimal Pembelian (2 Tombol Sesuai Permintaan) */}
                  <div className="vch-form-group min-purchase-settings-box">
                    <label className="vch-form-label">
                      <i className="fa-solid fa-cart-shopping text-warning"></i> Aturan Minimal Pembelian Pelanggan <span className="text-danger">*</span>
                    </label>
                    <span className="min-purchase-desc">
                      Pilih apakah pelanggan harus berbelanja dengan total tertentu untuk bisa menggunakan voucher ini:
                    </span>

                    {/* 2 Tombol Pilihan Minimal */}
                    <div className="min-purchase-toggle-row">
                      <button
                        type="button"
                        className={`btn-min-toggle ${hasMinPurchase ? 'active-enabled' : ''}`}
                        onClick={() => setHasMinPurchase(true)}
                      >
                        <i className={`fa-solid ${hasMinPurchase ? 'fa-circle-check' : 'fa-shield-halved'}`}></i>
                        <span>Aktifkan Minimal</span>
                      </button>

                      <button
                        type="button"
                        className={`btn-min-toggle ${!hasMinPurchase ? 'active-disabled' : ''}`}
                        onClick={() => setHasMinPurchase(false)}
                      >
                        <i className={`fa-solid ${!hasMinPurchase ? 'fa-circle-check' : 'fa-ban'}`}></i>
                        <span>Nonaktifkan Minimal</span>
                      </button>
                    </div>

                    {/* Jika Aktif: Input Jumlah Minimal Pembelian */}
                    {hasMinPurchase ? (
                      <div className="min-purchase-input-reveal">
                        <label className="vch-sub-label" htmlFor="minPurchaseAmount">
                          Minimal Belanja Berapa (Rp):
                        </label>
                        <div className="vch-currency-input-wrap">
                          <span className="vch-currency-prefix gold-prefix">Rp</span>
                          <input
                            type="number"
                            id="minPurchaseAmount"
                            className="admin-vch-input vch-currency-field"
                            placeholder="20000"
                            value={minPurchaseInput}
                            onChange={(e) => setMinPurchaseInput(e.target.value)}
                            min="1000"
                            step="1000"
                            required
                          />
                        </div>

                        {/* Presets Minimal Belanja */}
                        <div className="vch-quick-presets mt-8">
                          <span className="preset-label">Preset Min:</span>
                          {[10000, 20000, 30000, 50000, 100000].map((amt) => (
                            <button
                              key={`preset-min-${amt}`}
                              type="button"
                              className={`vch-preset-chip gold-chip ${Number(minPurchaseInput) === amt ? 'active' : ''}`}
                              onClick={() => setMinPurchaseInput(String(amt))}
                            >
                              Rp {amt.toLocaleString('id-ID')}
                            </button>
                          ))}
                        </div>

                        <div className="min-purchase-explainer active-explainer">
                          <i className="fa-solid fa-circle-exclamation text-warning"></i>
                          <span>
                            Pelanggan <strong>hanya bisa</strong> memakai voucher jika total belanja di keranjang <strong>di atas atau sama dengan Rp {Number(minPurchaseInput || 0).toLocaleString('id-ID')}</strong>.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="min-purchase-explainer no-min-explainer">
                        <i className="fa-solid fa-circle-check text-emerald"></i>
                        <span>
                          <strong>Bebas Belanja:</strong> Pelanggan dapat memakai voucher ini untuk nominal pembelian berapa pun <strong>tanpa syarat minimal</strong>.
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Catatan Tambahan */}
                  <div className="vch-form-group">
                    <label className="vch-form-label" htmlFor="vchDesc">
                      <i className="fa-solid fa-file-lines text-muted"></i> Catatan Tambahan (Opsional)
                    </label>
                    <textarea
                      id="vchDesc"
                      className="admin-vch-textarea"
                      rows="2"
                      placeholder="Keterangan singkat voucher..."
                      value={voucherDescInput}
                      onChange={(e) => setVoucherDescInput(e.target.value)}
                    ></textarea>
                  </div>

                  <div className="voucher-submit-wrap">
                    <button type="submit" className="btn-save-voucher">
                      <i className="fa-solid fa-paper-plane"></i>
                      <span>Terbitkan Voucher ke Toko</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Daftar Voucher di Gudang */}
              <div className="voucher-list-card">
                <div className="voucher-list-header">
                  <div>
                    <h3>Daftar Voucher Toko ({vouchersList.length})</h3>
                    <span>Voucher aktif & riwayat voucher 1x pakai yang telah digunakan</span>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="admin-action-btn action-backup-data"
                      onClick={() => setActiveAdminTab('backup')}
                      title="Buka Fitur Backup Data (voucher & data tetap aman walau dihapus)"
                    >
                      <i className="fa-solid fa-database"></i>
                      <span>Fitur Backup Data</span>
                    </button>

                    {vouchersList.filter((v) => v.isUsed).length > 0 && (
                      <button
                        type="button"
                        className="btn-clear-used-vouchers"
                        onClick={handleClearUsedVouchers}
                        title="Hapus semua voucher yang telah hangus dipakai (otomatis dibuatkan backup)"
                      >
                        <i className="fa-solid fa-trash-can"></i>
                        <span>Hapus Semua Voucher Telah Hangus ({vouchersList.filter((v) => v.isUsed).length})</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Filter & Search Bar */}
                <div className="vch-controls-bar">
                  <div className="admin-search-wrapper vch-search-wrapper">
                    <i className="fa-solid fa-magnifying-glass search-icon"></i>
                    <input
                      type="text"
                      className="admin-search-input"
                      placeholder="Cari voucher berdasarkan kode atau nama..."
                      value={voucherSearch}
                      onChange={(e) => setVoucherSearch(e.target.value)}
                    />
                    {voucherSearch && (
                      <button type="button" className="clear-search-btn" onClick={() => setVoucherSearch('')}>
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    )}
                  </div>

                  <div className="filter-pill-group">
                    <button
                      type="button"
                      className={`filter-pill ${voucherFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setVoucherFilter('all')}
                    >
                      Semua ({vouchersList.length})
                    </button>
                    <button
                      type="button"
                      className={`filter-pill ${voucherFilter === 'active' ? 'active' : ''}`}
                      onClick={() => setVoucherFilter('active')}
                    >
                      Aktif ({vouchersList.filter((v) => !v.isUsed && v.isActive !== false).length})
                    </button>
                    <button
                      type="button"
                      className={`filter-pill filter-pill-hangus ${voucherFilter === 'used' ? 'active' : ''}`}
                      onClick={() => setVoucherFilter('used')}
                    >
                      <i className="fa-solid fa-fire"></i>
                      Telah Hangus Dipakai ({vouchersList.filter((v) => v.isUsed).length})
                    </button>
                  </div>
                </div>

                {/* Cards List */}
                <div className="voucher-items-container">
                  {vouchersList
                    .filter((v) => {
                      if (voucherFilter === 'active') return !v.isUsed && v.isActive !== false;
                      if (voucherFilter === 'used') return v.isUsed;
                      return true;
                    })
                    .filter((v) => {
                      if (!voucherSearch.trim()) return true;
                      const q = voucherSearch.toLowerCase().trim();
                      return (
                        (v.code && v.code.toLowerCase().includes(q)) ||
                        (v.name && v.name.toLowerCase().includes(q)) ||
                        (v.description && v.description.toLowerCase().includes(q))
                      );
                    }).length === 0 ? (
                    <div className="empty-vouchers-notice">
                      <i className="fa-solid fa-ticket-simple text-purple"></i>
                      <h4>Belum Ada Voucher Ditemukan</h4>
                      <p>
                        {voucherSearch
                          ? `Tidak ada voucher yang cocok dengan pencarian "${voucherSearch}".`
                          : voucherFilter === 'used'
                          ? 'Belum ada voucher yang telah hangus dipakai oleh pelanggan.'
                          : 'Gudang voucher masih kosong. Terbitkan voucher baru menggunakan formulir di sebelah kiri!'}
                      </p>
                    </div>
                  ) : (
                    <div className="vouchers-cards-grid">
                      {vouchersList
                        .filter((v) => {
                          if (voucherFilter === 'active') return !v.isUsed && v.isActive !== false;
                          if (voucherFilter === 'used') return v.isUsed;
                          return true;
                        })
                        .filter((v) => {
                          if (!voucherSearch.trim()) return true;
                          const q = voucherSearch.toLowerCase().trim();
                          return (
                            (v.code && v.code.toLowerCase().includes(q)) ||
                            (v.name && v.name.toLowerCase().includes(q)) ||
                            (v.description && v.description.toLowerCase().includes(q))
                          );
                        })
                        .map((vch) => {
                          return (
                            <div
                              key={vch.id || vch.code}
                              className={`voucher-item-card ${vch.isUsed ? 'card-used-hangus' : !vch.isActive ? 'card-inactive' : 'card-active'}`}
                            >
                              {/* Pita / Ribbon Telah Hangus Dipakai jika sudah digunakan */}
                              {vch.isUsed && (
                                <div className="vch-hangus-ribbon-bar">
                                  <i className="fa-solid fa-fire"></i>
                                  <span>TELAH HANGUS DIPAKAI</span>
                                </div>
                              )}

                              <div className="voucher-card-top">
                                <div
                                  className={`voucher-code-badge ${vch.isUsed ? 'code-used-hangus' : ''}`}
                                  onClick={() => handleCopyVoucherCode(vch.code)}
                                  title={vch.isUsed ? 'Kode voucher telah hangus dipakai (klik untuk salin)' : 'Klik untuk menyalin kode voucher'}
                                >
                                  <i className={`fa-solid ${vch.isUsed ? 'fa-fire text-danger' : 'fa-ticket'}`}></i>
                                  <code className={vch.isUsed ? 'text-strikethrough' : ''}>{vch.code}</code>
                                  {vch.isUsed ? (
                                    <span className="code-hangus-tag">Telah Hangus</span>
                                  ) : (
                                    <i className="fa-regular fa-copy copy-icon"></i>
                                  )}
                                </div>

                                <div className="voucher-status-wrap">
                                  {vch.isUsed ? (
                                    <span className="vch-badge badge-hangus">
                                      <i className="fa-solid fa-ban"></i> Telah Hangus Dipakai
                                    </span>
                                  ) : vch.isActive ? (
                                    <span className="vch-badge badge-active">
                                      <i className="fa-solid fa-circle-check"></i> Aktif Siap Pakai
                                    </span>
                                  ) : (
                                    <span className="vch-badge badge-disabled">
                                      <i className="fa-solid fa-pause"></i> Dinonaktifkan
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="voucher-card-body">
                                <h4 className="voucher-item-name">{vch.name}</h4>
                                <div className="voucher-item-discount">
                                  <span className="discount-lbl">Potongan Diskon:</span>
                                  <strong className="discount-val">Rp {Number(vch.discountAmount || 0).toLocaleString('id-ID')}</strong>
                                </div>

                                <div className="voucher-item-rule">
                                  <i className={`fa-solid ${vch.hasMinPurchase ? 'fa-cart-shopping text-warning' : 'fa-circle-check text-emerald'}`}></i>
                                  <span>
                                    {vch.hasMinPurchase
                                      ? `Min. Belanja: Rp ${Number(vch.minPurchaseAmount || 20000).toLocaleString('id-ID')}`
                                      : 'Bebas (Tanpa Minimal Belanja)'}
                                  </span>
                                </div>

                                {vch.description && (
                                  <p className="voucher-item-desc">{vch.description}</p>
                                )}

                                {vch.isUsed && (
                                  <div className="voucher-used-metadata">
                                    <div className="hangus-alert-header">
                                      <i className="fa-solid fa-triangle-exclamation text-danger"></i>
                                      <strong>Telah Hangus Dipakai (1x Pakai)</strong>
                                    </div>
                                    <div className="used-meta-row">
                                      <i className="fa-solid fa-user-check text-danger"></i>
                                      <span>Dipakai oleh: <strong>{vch.usedBy || 'Pelanggan'}</strong></span>
                                    </div>
                                    {vch.usedAt && (
                                      <div className="used-meta-row">
                                        <i className="fa-regular fa-clock text-muted"></i>
                                        <span>Waktu: {formatDepositFullDateTime(vch.usedAt).full}</span>
                                      </div>
                                    )}
                                    {vch.usedOrder && (
                                      <div className="used-meta-row">
                                        <i className="fa-solid fa-receipt text-cyan"></i>
                                        <span>No. Pesanan: <code>{vch.usedOrder}</code></span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="voucher-card-footer">
                                {!vch.isUsed && (
                                  <button
                                    type="button"
                                    className={`btn-toggle-vch ${vch.isActive ? 'btn-toggle-disable' : 'btn-toggle-enable'}`}
                                    onClick={() => handleToggleVoucher(vch.id, vch.code, vch.isActive)}
                                    title={vch.isActive ? 'Nonaktifkan sementara voucher ini' : 'Aktifkan kembali voucher ini'}
                                  >
                                    <i className={`fa-solid ${vch.isActive ? 'fa-pause' : 'fa-play'}`}></i>
                                    <span>{vch.isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  className={`btn-delete-vch ${vch.isUsed ? 'btn-delete-hangus' : ''}`}
                                  onClick={() => handleDeleteVoucher(vch.id, vch.code)}
                                  title={vch.isUsed ? 'Hapus voucher yang telah hangus ini' : 'Hapus voucher ini dari gudang'}
                                >
                                  <i className="fa-solid fa-trash-can"></i>
                                  <span>{vch.isUsed ? 'Hapus Voucher yang Telah Hangus' : 'Hapus'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            MENU 7: PENGHASILAN & GRAFIK (OMSET, PENGGUNA, AKTIVITAS, PRODUK)
            =================================================================== */}
        {activeAdminTab === 'analytics' && (
          <AdminAnalyticsTab
            ordersList={adminOrdersList}
            depositsList={depositsList}
            registeredUsers={registeredUsers}
            activityLogs={activityLogs}
            permanentVisits={permanentVisits}
            vouchersList={vouchersList}
            productsList={productsList}
            isUserOnline={isUserOnline}
            onOpenBackup={() => setActiveAdminTab('backup')}
            onPrintPdf={() => openPrintablePdfReport(getCurrentSnapshotPayload())}
            onRefresh={handleForceCloudSync}
          />
        )}

        {/* ===================================================================
            MENU 8: FITUR BACKUP DATA & PEMULIHAN (ANTI-HAPUS SAAT RESET)
            =================================================================== */}
        {activeAdminTab === 'backup' && (
          <AdminBackupTab
            backupsList={backupsList}
            isSyncingBackups={isSyncingBackups}
            isWorkingBackup={isWorkingBackup}
            currentCounts={{
              users: registeredUsers.length,
              visits: permanentVisits.length,
              activities: activityLogs.length,
              orders: ordersList.length,
              deposits: depositsList.length,
              vouchers: vouchersList.length
            }}
            onCreateSnapshot={(lbl, rsn) => handleCreateBackupSnapshot(lbl, rsn, false)}
            onRestoreSnapshot={handleRestoreBackupSnapshot}
            onRestoreFromFile={handleRestoreFromFile}
            onDeleteSnapshot={handleDeleteBackupSnapshot}
            onDownloadJson={(snap) => {
              downloadBackupJson(snap || getCurrentSnapshotPayload());
              showToast('File backup .JSON berhasil diunduh!', 'fa-file-code', 'success');
            }}
            onDownloadCsv={() => {
              downloadBackupExcelCsv(getCurrentSnapshotPayload());
              showToast('File Excel (.CSV) berhasil diunduh!', 'fa-file-excel', 'success');
            }}
            onDownloadSql={() => {
              downloadBackupSql(getCurrentSnapshotPayload());
              showToast('File dump .SQL berhasil diunduh!', 'fa-database', 'success');
            }}
            onPrintPdf={() => {
              const ok = openPrintablePdfReport(getCurrentSnapshotPayload());
              if (!ok) {
                showToast('Izinkan pop-up browser untuk mencetak laporan PDF.', 'fa-triangle-exclamation', 'warning');
              }
            }}
            onRefreshBackups={handleRefreshBackups}
            onOpenAnalytics={() => setActiveAdminTab('analytics')}
          />
        )}

        {/* ===================================================================
            MENU 9: LOGIN WHATSAPP BOT 24 JAM (STRUK OTOMATIS VIA QR)
            =================================================================== */}
        {activeAdminTab === 'wa_bot' && (
          <AdminWhatsAppBotTab
            waBotState={waBotState}
            waBotOutbox={waBotOutbox}
            waPaymentConfig={waPaymentConfig}
            waAiConfig={waAiConfig}
            isActivating={isWaBotActivating}
            isDisconnecting={isWaBotDisconnecting}
            isSavingPayment={isSavingWaPayment}
            onRefresh={async () => {
              const res = await fetchWaBotStatusViaSql(adminSession?.token);
              if (res?.success && res?.data?.state) {
                prevWaBotStatusRef.current = res.data.state.status || 'offline';
                setWaBotState(res.data.state);
                if (Array.isArray(res.data.outbox)) setWaBotOutbox(res.data.outbox);
                if (res.data.paymentConfig) setWaPaymentConfig(res.data.paymentConfig);
                if (res.data.aiConfig) setWaAiConfig(res.data.aiConfig);
                showToast('Status Bot WhatsApp diperbarui!', 'fa-rotate text-info', 'info');
              } else {
                showToast(res?.error || 'Gagal memuat status Bot WhatsApp.', 'fa-triangle-exclamation', 'warning');
              }
            }}
            onActivate={async ({ botName, botPhone }) => {
              setIsWaBotActivating(true);
              try {
                const res = await activateWaBotViaSql(adminSession?.token, { botName, botPhone });
                if (!res?.success) {
                  showToast(res?.error || 'Gagal mengaktifkan Bot WhatsApp.', 'fa-circle-xmark', 'error');
                  return;
                }
                if (res.data?.state) {
                  setWaBotState(res.data.state);
                }
                if (res.data?.workerOnline === false) {
                  showToast(
                    'Perintah tersimpan, tetapi Server Bot 24 Jam (Node.js) belum menyala.',
                    'fa-server text-warning',
                    'warning'
                  );
                } else {
                  showToast(
                    'Menginisialisasi WhatsApp Bot... Tunggu sebentar hingga QR Code muncul!',
                    'fa-qrcode text-success',
                    'info'
                  );
                }
              } finally {
                setIsWaBotActivating(false);
              }
            }}
            onDisconnect={async () => {
              setIsWaBotDisconnecting(true);
              try {
                const res = await disconnectWaBotViaSql(adminSession?.token);
                if (res?.success && res.data?.state) {
                  prevWaBotStatusRef.current = 'offline';
                  setWaBotState(res.data.state);
                  showToast('Bot WhatsApp berhasil diputuskan & logout.', 'fa-plug-circle-xmark text-warning', 'info');
                } else {
                  showToast(res?.error || 'Gagal memutus sesi Bot WhatsApp.', 'fa-triangle-exclamation', 'warning');
                }
              } finally {
                setIsWaBotDisconnecting(false);
              }
            }}
            onSendTestReceipt={async (phone08) => {
              const testId = `TEST-${Date.now().toString().slice(-5)}`;
              const testOrderStub = {
                id: testId,
                customerName: adminSession?.adminName || 'Admin ChaizStore',
                productName: 'Tes Surat Nota Resmi Bot WA',
                customerUsername: adminSession?.username || 'admin_chaizstore',
                customerEmail: 'admin@chaizstore.online',
                customerPhone: phone08,
                productDuration: 'Aktif 24 Jam',
                warrantyPeriod: 'Garansi Resmi ChaizStore (100%)'
              };
              const testCredStub = {
                account: 'admin@chaizstore.online',
                phone: phone08
              };
              const testMeta = buildInvoiceReceiptMeta(testOrderStub, testCredStub);
              const testMsg = formatWhatsAppWebNotaCaption(testOrderStub, testCredStub);
              const res = await sendWaBotReceiptViaSql(
                {
                  orderId: testId,
                  customerName: adminSession?.adminName || 'Admin Tes',
                  phone: phone08,
                  message: testMsg,
                  receiptMeta: testMeta,
                  fallbackMessage: testMsg,
                  triggerSource: 'bot_test'
                },
                adminSession?.token || ''
              );
              if (res?.success) {
                if (res.data) {
                  setWaBotOutbox((prev) => [res.data, ...prev.filter((x) => x && x.id !== res.data.id)].slice(0, 25));
                }
                showToast(
                  res.data?.status === 'sent'
                    ? `Struk tes berhasil dikirim langsung ke ${phone08}!`
                    : `Struk tes masuk antrean kirim ke ${phone08}!`,
                  'fa-brands fa-whatsapp text-success',
                  'success'
                );
              } else {
                showToast(res?.error || 'Gagal mengirim struk tes.', 'fa-circle-xmark', 'error');
              }
            }}
            onSavePaymentConfig={async (nextPaymentCfg) => {
              setIsSavingWaPayment(true);
              try {
                const res = await saveWaBotPaymentConfigViaSql(adminSession?.token, nextPaymentCfg);
                if (res?.success && res.data?.paymentConfig) {
                  setWaPaymentConfig(res.data.paymentConfig);
                  showToast(
                    'Pengaturan Auto-Reply Payment (pay / payment) berhasil disimpan ke Bot & Cloud!',
                    'fa-circle-check text-success',
                    'success'
                  );
                  return true;
                }
                showToast(res?.error || 'Gagal menyimpan pengaturan Auto-Reply Payment.', 'fa-circle-xmark', 'error');
                return false;
              } finally {
                setIsSavingWaPayment(false);
              }
            }}
            onSendPaymentTest={async (phone08) => {
              const res = await sendWaBotPaymentTestViaSql(adminSession?.token, phone08);
              if (res?.success) {
                if (res.data) {
                  setWaBotOutbox((prev) => [res.data, ...prev.filter((x) => x && x.id !== res.data.id)].slice(0, 25));
                }
                showToast(
                  res.data?.status === 'sent'
                    ? `Foto QRIS & pesan Payment berhasil dikirim ke ${phone08}!`
                    : `Tes Foto QRIS & pesan Payment masuk antrean ke ${phone08}!`,
                  'fa-brands fa-whatsapp text-success',
                  'success'
                );
              } else {
                showToast(res?.error || 'Gagal mengirim tes Auto-Reply Payment.', 'fa-circle-xmark', 'error');
              }
            }}
            onTestAiReply={async (queryMsg) => {
              return await testWaBotAiReplyViaSql(adminSession?.token, queryMsg);
            }}
          />
        )}

        {/* ===================================================================
            MENU 10: CHAIZPAY SELF-HOSTED QRIS PAYMENT GATEWAY
            =================================================================== */}
        {activeAdminTab === 'gateway' && (
          <AdminGatewayTab
            gatewayConfig={gatewayConfig}
            gatewaySessions={gatewaySessions}
            gatewayLogs={gatewayLogs}
            isLoading={isLoadingGateway}
            isSaving={isSavingGateway}
            onShowToast={showToast}
            onRefresh={async () => {
              if (!adminSession?.token) return;
              setIsLoadingGateway(true);
              try {
                const res = await fetchGatewaySessionsViaSql(adminSession.token, 50);
                if (res?.success && res?.data) {
                  if (res.data.config) setGatewayConfig(res.data.config);
                  if (Array.isArray(res.data.sessions)) setGatewaySessions(res.data.sessions);
                  if (Array.isArray(res.data.logs)) setGatewayLogs(res.data.logs);
                  showToast('Data sesi & webhook Payment Gateway diperbarui!', 'fa-rotate', 'info');
                }
              } finally {
                setIsLoadingGateway(false);
              }
            }}
            onSaveConfig={async (nextCfg) => {
              if (!adminSession?.token) return false;
              setIsSavingGateway(true);
              try {
                const res = await saveGatewayConfigViaSql(adminSession.token, nextCfg);
                if (res?.success && res?.data) {
                  setGatewayConfig(res.data);
                  showToast('Konfigurasi Payment Gateway berhasil disimpan!', 'fa-circle-check', 'success');
                  return true;
                }
                showToast(res?.error || 'Gagal menyimpan konfigurasi gateway.', 'fa-circle-xmark', 'error');
                return false;
              } finally {
                setIsSavingGateway(false);
              }
            }}
            onConfirmSession={async (paymentId) => {
              if (!adminSession?.token) return;
              const res = await confirmGatewaySessionViaSql(adminSession.token, paymentId);
              if (res?.success && res?.data) {
                setGatewaySessions((prev) =>
                  prev.map((s) => (s && s.paymentId === paymentId ? res.data : s))
                );
                showToast(`Sesi ${paymentId} ditandai LUNAS! Layar pembeli otomatis terverifikasi.`, 'fa-circle-check', 'success');
              } else {
                showToast(res?.error || 'Gagal mengonfirmasi sesi.', 'fa-circle-xmark', 'error');
              }
            }}
            onTestWebhook={async (payload) => {
              if (!adminSession?.token) return null;
              const res = await testGatewayWebhookViaSql(adminSession.token, payload);
              if (res?.matched) {
                showToast(res.message || 'Simulasi webhook cocok & sesi lunas!', 'fa-bolt', 'success');
              }
              return res;
            }}
          />
        )}
          </div>
        </main>
      </div>

      {/* Native Mobile Floating Bottom Navigation Dock (<= 768px) */}
      <nav className="admin-mobile-bottom-dock" aria-label="Navigasi Bawah Mobile">
        <button
          type="button"
          className={`mobile-dock-btn ${activeAdminTab === 'dashboard' ? 'active' : ''}`}
          onClick={() => selectAdminTab('dashboard')}
        >
          <i className="fa-solid fa-house"></i>
          <span>Dashboard</span>
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${activeAdminTab === 'orders' ? 'active' : ''}`}
          onClick={() => selectAdminTab('orders')}
        >
          <i className="fa-solid fa-receipt"></i>
          <span>Pesanan</span>
          {pendingOrdersCount > 0 && <strong className="mobile-dock-badge">{pendingOrdersCount}</strong>}
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${activeAdminTab === 'chat' ? 'active' : ''}`}
          onClick={() => selectAdminTab('chat')}
        >
          <i className="fa-solid fa-comments"></i>
          <span>Chat</span>
          {totalChatUnread > 0 && <strong className="mobile-dock-badge">{totalChatUnread}</strong>}
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${activeAdminTab === 'deposits' ? 'active' : ''}`}
          onClick={() => selectAdminTab('deposits')}
        >
          <i className="fa-solid fa-money-bill-transfer"></i>
          <span>Deposit</span>
          {pendingDepositsCount > 0 && <strong className="mobile-dock-badge">{pendingDepositsCount}</strong>}
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${activeAdminTab === 'gudang' ? 'active' : ''}`}
          onClick={() => selectAdminTab('gudang')}
        >
          <i className="fa-solid fa-warehouse"></i>
          <span>Gudang</span>
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${isMobileDrawerOpen ? 'active' : ''}`}
          onClick={() => setIsMobileDrawerOpen(true)}
        >
          <i className="fa-solid fa-bars"></i>
          <span>Menu</span>
        </button>
      </nav>

      {/* ===================================================================
          MODAL: KIRIM SALDO DOMPET KE PENGGUNA (SEKALI KETIK RP)
          =================================================================== */}
      {selectedDepositForCredit && (() => {
        const creditTargetUser = (registeredUsers || []).find(
          (u) =>
            (selectedDepositForCredit.userId && (u.id === selectedDepositForCredit.userId || u.userId === selectedDepositForCredit.userId)) ||
            (selectedDepositForCredit.userEmail && u.email && u.email.toLowerCase() === selectedDepositForCredit.userEmail.toLowerCase())
        );
        const currentChaizMoney = creditTargetUser?.chaizMoney != null ? Number(creditTargetUser.chaizMoney) : 0;
        const inputNominal = parseInt(creditNominalInput, 10) || 0;
        const estimatedNewBalance = currentChaizMoney + inputNominal;
        const dtCredit = formatDepositFullDateTime(selectedDepositForCredit.createdAt);
        const targetAvatar = creditTargetUser?.picture || creditTargetUser?.photoURL || selectedDepositForCredit.userAvatar;

        return (
          <div className="admin-modal-backdrop" onClick={() => !isProcessingDeposit && setSelectedDepositForCredit(null)}>
            <div className="modal-box-credit-deposit" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header" style={{ borderBottomColor: 'rgba(6, 182, 212, 0.3)', paddingBottom: '12px' }}>
                <div className="modal-title-wrap">
                  <i className="fa-solid fa-money-bill-transfer" style={{ color: '#06b6d4', fontSize: '1.3rem' }}></i>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Kirim Saldo Dompet</h3>
                    <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Konfirmasi nominal, saldo langsung masuk dompet akun</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-modal-close"
                  onClick={() => setSelectedDepositForCredit(null)}
                  disabled={isProcessingDeposit}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <form onSubmit={handleExecuteApproveDeposit}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* Target User Info & Realtime Balance */}
                  <div style={{ background: 'rgba(15, 23, 42, 0.9)', padding: '14px', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                      {targetAvatar ? (
                        <img
                          src={targetAvatar}
                          alt="Avatar"
                          style={{ width: '42px', height: '42px', borderRadius: '50%', objectFit: 'cover', border: '2px solid rgba(6, 182, 212, 0.4)' }}
                        />
                      ) : (
                        <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: 'linear-gradient(135deg, #0891b2, #3b82f6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
                          {((selectedDepositForCredit.userName || 'U').charAt(0)).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Akun Tujuan Depo:</div>
                        <strong style={{ fontSize: '1rem', color: '#ffffff', display: 'block' }}>{selectedDepositForCredit.userName}</strong>
                        <span style={{ fontSize: '0.8rem', color: '#22d3ee' }}>{selectedDepositForCredit.userEmail}</span>
                      </div>
                    </div>

                    {/* Saldo Akun Saat Ini vs Estimasi Saldo Baru */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', background: 'rgba(0, 0, 0, 0.3)', padding: '10px', borderRadius: '8px' }}>
                      <div>
                        <span style={{ fontSize: '0.68rem', color: '#94a3b8', display: 'block' }}>Saldo Akun Saat Ini:</span>
                        <strong style={{ fontSize: '0.92rem', color: '#e2e8f0' }}>Rp {currentChaizMoney.toLocaleString('id-ID')}</strong>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: '0.68rem', color: '#94a3b8', display: 'block' }}>Estimasi Saldo Baru:</span>
                        <strong style={{ fontSize: '0.92rem', color: '#34d399' }}>Rp {estimatedNewBalance.toLocaleString('id-ID')}</strong>
                      </div>
                    </div>

                    <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <i className="fa-regular fa-clock" style={{ color: '#06b6d4' }}></i>
                      <span>Waktu Pengajuan: {dtCredit.full}</span>
                    </div>
                  </div>

                  {/* Proof preview snippet */}
                  {selectedDepositForCredit.proofUrl && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', background: 'rgba(30, 41, 59, 0.5)', borderRadius: '10px' }}>
                      <img
                        src={selectedDepositForCredit.proofUrl}
                        alt="Bukti Transfer"
                        style={{ width: '50px', height: '50px', objectFit: 'cover', borderRadius: '6px', cursor: 'pointer' }}
                        onClick={() => setSelectedDepositProof(selectedDepositForCredit)}
                      />
                      <div style={{ flex: 1, fontSize: '0.78rem', color: '#cbd5e1' }}>
                        <span>Bukti transfer terlampir.</span>
                        <button
                          type="button"
                          onClick={() => setSelectedDepositProof(selectedDepositForCredit)}
                          style={{ display: 'block', background: 'none', border: 'none', color: '#22d3ee', padding: 0, cursor: 'pointer', fontSize: '0.76rem', marginTop: '2px' }}
                        >
                          Klik untuk perbesar foto ↗
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Nominal Input (Sekali ketik Rp Dompet) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.84rem', fontWeight: 700, color: '#ffffff' }}>
                      Nominal Dompet yang Dikirim (Rp):
                    </label>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', fontWeight: 800, color: '#22d3ee' }}>
                        Rp
                      </span>
                      <input
                        type="number"
                        min="1"
                        value={creditNominalInput}
                        onChange={(e) => setCreditNominalInput(e.target.value)}
                        placeholder="Contoh: 50000"
                        required
                        autoFocus
                        style={{
                          width: '100%',
                          padding: '12px 14px 12px 42px',
                          fontSize: '1.2rem',
                          fontWeight: 800,
                          color: '#22d3ee',
                          background: '#090d16',
                          border: '1.5px solid rgba(6, 182, 212, 0.5)',
                          borderRadius: '12px',
                          outline: 'none'
                        }}
                      />
                    </div>
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      Nominal pengajuan pelanggan: <strong>Rp {Number(selectedDepositForCredit.amount || 0).toLocaleString('id-ID')}</strong>
                    </span>
                  </div>

                  {/* Modal Actions */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                    <button
                      type="button"
                      className="admin-modal-btn btn-cancel"
                      onClick={() => setSelectedDepositForCredit(null)}
                      disabled={isProcessingDeposit}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="admin-modal-btn btn-confirm-ban"
                      style={{ background: 'linear-gradient(135deg, #06b6d4, #10b981)', border: 'none', color: '#fff' }}
                      disabled={isProcessingDeposit}
                    >
                      {isProcessingDeposit ? (
                        <>
                          <i className="fa-solid fa-spinner fa-spin"></i>
                          <span>Mengirim Saldo...</span>
                        </>
                      ) : (
                        <>
                          <i className="fa-solid fa-paper-plane"></i>
                          <span>Kirim Saldo Dompet Sekarang</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================
          MODAL: PREVIEW BUKTI TRANSFER PEMBAYARAN QRIS
          =================================================================== */}
      {selectedDepositProof && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedDepositProof(null)}>
          <div className="modal-box-proof-view" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header" style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '10px' }}>
              <div className="modal-title-wrap">
                <i className="fa-solid fa-receipt text-cyan"></i>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Bukti Pembayaran Pesanan Deposit</h3>
                  <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                    Pengirim: {selectedDepositProof.userName} ({selectedDepositProof.userEmail})
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedDepositProof(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '100%', maxHeight: '60vh', overflow: 'auto', background: '#000', borderRadius: '12px', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '10px' }}>
                <img
                  src={selectedDepositProof.proofUrl}
                  alt="Bukti Transfer"
                  style={{ maxWidth: '100%', maxHeight: '55vh', objectFit: 'contain', borderRadius: '8px' }}
                />
              </div>

              <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: '#cbd5e1' }}>
                <span>Nominal: <strong style={{ color: '#22d3ee' }}>Rp {Number(selectedDepositProof.amount || 0).toLocaleString('id-ID')}</strong></span>
                <a
                  href={selectedDepositProof.proofUrl}
                  download={`bukti-deposit-${selectedDepositProof.id}.jpg`}
                  className="btn-download-qris-inline"
                  style={{ fontSize: '0.78rem', padding: '6px 14px' }}
                >
                  <i className="fa-solid fa-download"></i> Unduh Foto
                </a>
              </div>

              {selectedDepositProof.status === 'pending' && (
                <div style={{ width: '100%', display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '8px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
                  <button
                    type="button"
                    className="btn-action-credit"
                    onClick={() => {
                      const dep = selectedDepositProof;
                      setSelectedDepositProof(null);
                      handleOpenCreditModal(dep);
                    }}
                    style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                  >
                    <i className="fa-solid fa-paper-plane"></i> Lanjut Kirim Saldo Dompet
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: TOLAK PESANAN DEPOSIT
          =================================================================== */}
      {selectedDepositForReject && (
        <div className="admin-modal-backdrop" onClick={() => !isProcessingDeposit && setSelectedDepositForReject(null)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="admin-modal-header" style={{ borderBottomColor: 'rgba(239, 68, 68, 0.3)' }}>
              <div className="modal-title-wrap">
                <i className="fa-solid fa-circle-xmark text-danger"></i>
                <h3>Tolak Pesanan Deposit</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedDepositForReject(null)}
                disabled={isProcessingDeposit}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={handleExecuteRejectDeposit}>
              <div className="admin-modal-body">
                <p style={{ fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '12px' }}>
                  Apakah Anda yakin ingin menolak pesanan deposit dari <strong>{selectedDepositForReject.userName}</strong> senilai <strong>Rp {Number(selectedDepositForReject.amount || 0).toLocaleString('id-ID')}</strong>?
                </p>

                <div className="admin-input-group">
                  <label className="admin-input-label">Alasan Penolakan:</label>
                  <textarea
                    rows="3"
                    value={depositRejectReason}
                    onChange={(e) => setDepositRejectReason(e.target.value)}
                    className="admin-textarea"
                    placeholder="Tulis alasan penolakan..."
                    required
                  ></textarea>
                </div>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="admin-modal-btn btn-cancel"
                  onClick={() => setSelectedDepositForReject(null)}
                  disabled={isProcessingDeposit}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="admin-modal-btn btn-confirm-ban"
                  disabled={isProcessingDeposit}
                >
                  {isProcessingDeposit ? 'Memproses...' : 'Tolak Pesanan Deposit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: BANNED PENGGUNA (SEMENTARA / PERMANEN)
          =================================================================== */}
      {userToBan && (
        <div className="admin-modal-backdrop" onClick={() => setUserToBan(null)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '540px' }}>
            <div className="admin-modal-header" style={{ borderBottomColor: banType === 'permanent' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(245, 158, 11, 0.3)' }}>
              <div className="modal-title-wrap">
                <i className={banType === 'permanent' ? 'fa-solid fa-ban text-danger' : 'fa-solid fa-user-lock text-warning'}></i>
                <h3>Sanksi Banned Pengguna: {userToBan.name}</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setUserToBan(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={handleExecuteBan}>
              <div className="admin-modal-body">
                {/* User Target Card */}
                <div className="modal-user-summary mb-3">
                  <div className="avatar-with-presence">
                    {userToBan.picture ? (
                      <img src={userToBan.picture} alt={userToBan.name} className="modal-user-avatar" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="modal-user-avatar-initial">{(userToBan.name || 'U').charAt(0).toUpperCase()}</div>
                    )}
                  </div>
                  <div className="modal-user-summary-text">
                    <h4>{userToBan.name}</h4>
                    <span className="modal-email">{userToBan.email}</span>
                  </div>
                </div>

                {/* 1. Pilih Jenis Banned */}
                <div className="admin-form-group mb-3">
                  <label>Jenis Sanksi Banned <span className="text-danger">*</span></label>
                  <div className="ban-type-selector">
                    <button
                      type="button"
                      className={`ban-type-btn ${banType === 'temporary' ? 'active-temp' : ''}`}
                      onClick={() => setBanType('temporary')}
                    >
                      <i className="fa-solid fa-user-clock"></i>
                      <div>
                        <strong>Banned Sementara</strong>
                        <small>Akses diblokir dengan batas durasi tertentu</small>
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`ban-type-btn ${banType === 'permanent' ? 'active-perm' : ''}`}
                      onClick={() => setBanType('permanent')}
                    >
                      <i className="fa-solid fa-ban"></i>
                      <div>
                        <strong>Banned Permanen</strong>
                        <small>Akses diblokir selamanya sampai di-unban</small>
                      </div>
                    </button>
                  </div>
                </div>

                {/* 2. Jika Banned Sementara: Atur Durasi Waktu */}
                {banType === 'temporary' && (
                  <div className="admin-form-group mb-3" style={{ background: 'rgba(245, 158, 11, 0.08)', padding: '14px', borderRadius: '8px', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                    <label htmlFor="durationPreset">
                      <i className="fa-solid fa-stopwatch text-warning"></i> Atur Durasi Banned Sementara <span className="text-danger">*</span>
                    </label>

                    <div className="duration-presets-grid">
                      {[
                        { label: '15 Menit', val: '15' },
                        { label: '1 Jam', val: '60' },
                        { label: '6 Jam', val: '360' },
                        { label: '24 Jam (1 Hari)', val: '1440' },
                        { label: '3 Hari', val: '4320' },
                        { label: '7 Hari', val: '10080' },
                        { label: '30 Hari', val: '43200' },
                        { label: 'Kustom Menit', val: 'custom' }
                      ].map((p) => (
                        <button
                          key={p.val}
                          type="button"
                          className={`preset-btn ${banDurationPreset === p.val ? 'active' : ''}`}
                          onClick={() => setBanDurationPreset(p.val)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    {banDurationPreset === 'custom' && (
                      <div style={{ marginTop: '10px' }}>
                        <label style={{ fontSize: '12px', color: '#94a3b8' }}>Ketik Jumlah Durasi (Menit):</label>
                        <input
                          type="number"
                          min="1"
                          className="admin-text-input"
                          value={customBanMinutes}
                          onChange={(e) => setCustomBanMinutes(e.target.value)}
                          placeholder="Misal: 120 (2 jam)"
                          required
                        />
                      </div>
                    )}

                    <div style={{ marginTop: '10px', fontSize: '12px', color: '#fbbf24' }}>
                      <i className="fa-solid fa-circle-info"></i> Sanksi akan otomatis kadaluarsa setelah durasi waktu habis.
                    </div>
                  </div>
                )}

                {/* 3. Alasan Banned */}
                <div className="admin-form-group mb-3">
                  <label htmlFor="banReason">Alasan Banned <span className="text-danger">*</span></label>
                  <input
                    id="banReason"
                    type="text"
                    className="admin-text-input"
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="Contoh: Spam pesanan, aktivitas mencurigakan..."
                    required
                  />

                  {/* Preset Alasan Cepat */}
                  <div className="reason-quick-tags">
                    {[
                      'Spam pesanan palsu',
                      'Aktivitas mencurigakan',
                      'Pelanggaran aturan toko',
                      'Pending konfirmasi admin'
                    ].map((r) => (
                      <button
                        key={r}
                        type="button"
                        className="tag-btn"
                        onClick={() => setBanReason(r)}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setUserToBan(null)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`btn-modal-save ${banType === 'permanent' ? 'btn-ban-perm' : 'btn-ban-temp'}`}
                >
                  <i className="fa-solid fa-ban"></i> {banType === 'permanent' ? 'Terapkan Banned Permanen' : 'Terapkan Banned Sementara'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: DETAIL PROFIL PENGGUNA
          =================================================================== */}
      {selectedUserDetail && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedUserDetail(null)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div className="modal-title-wrap">
                <i className="fa-solid fa-id-card text-warning"></i>
                <h3>Detail Lengkap Pengguna</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedUserDetail(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="admin-modal-body">
              <div className="modal-user-summary">
                {selectedUserDetail.picture ? (
                  <img src={selectedUserDetail.picture} alt={selectedUserDetail.name} className="modal-user-avatar" referrerPolicy="no-referrer" />
                ) : (
                  <div className="modal-user-avatar-initial">{(selectedUserDetail.name || 'U').charAt(0).toUpperCase()}</div>
                )}
                <div className="modal-user-summary-text">
                  <h4 style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <span>{selectedUserDetail.name}</span>
                    <i
                      className={`fa-solid fa-circle-check verified-check-icon ${
                        selectedUserDetail.isOfficialVerified || selectedUserDetail.verifiedBadge === 'blue'
                          ? 'is-blue'
                          : 'is-green'
                      }`}
                    ></i>
                  </h4>
                  <span className="modal-email">
                    {selectedUserDetail.username ? `@${selectedUserDetail.username} • ` : ''}
                    {selectedUserDetail.email}
                  </span>
                  <div className="modal-badge-row">
                    <span className={`presence-badge ${isUserOnline(selectedUserDetail) ? 'presence-online' : 'presence-offline'}`}>
                      {isUserOnline(selectedUserDetail) ? 'Sedang Online' : 'Offline'}
                    </span>
                    <span className={`session-badge ${selectedUserDetail.sessionStatus === 'logged_out' ? 'session-logged-out' : 'session-logged-in'}`}>
                      {selectedUserDetail.sessionStatus === 'logged_out' ? 'Log Out' : 'Masih Login'}
                    </span>
                    <span
                      className={`verified-tier-pill ${
                        selectedUserDetail.isOfficialVerified || selectedUserDetail.verifiedBadge === 'blue'
                          ? 'is-blue'
                          : 'is-green'
                      }`}
                    >
                      <i className="fa-solid fa-circle-check"></i>
                      <span>
                        {selectedUserDetail.isOfficialVerified || selectedUserDetail.verifiedBadge === 'blue'
                          ? 'Centang Biru (Resmi)'
                          : 'Centang Hijau (Standar)'}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="modal-detail-rows">
                <div className="detail-row">
                  <span>User ID</span>
                  <code>{selectedUserDetail.id}</code>
                </div>
                <div className="detail-row">
                  <span>Status Presensi</span>
                  <strong className={isUserOnline(selectedUserDetail) ? 'text-success' : 'text-muted'}>
                    {isUserOnline(selectedUserDetail) ? '🟢 Sedang Online Sekarang' : '⚪ Offline'}
                  </strong>
                </div>
                <div className="detail-row">
                  <span>Status Sesi Login</span>
                  <strong className={selectedUserDetail.sessionStatus === 'logged_out' ? 'text-danger' : 'text-cyan'}>
                    {selectedUserDetail.sessionStatus === 'logged_out' ? '🚪 Sudah Log Out' : '🔑 Masih Login (Sesi Aktif)'}
                  </strong>
                </div>
                <div className="detail-row">
                  <span>Status Sanksi Banned</span>
                  {selectedUserDetail.banStatus?.isBanned ? (
                    <strong className="text-danger">
                      🚫 {selectedUserDetail.banStatus.banType === 'permanent' ? 'Banned Permanen' : `Banned Sementara (${formatBanRemaining(selectedUserDetail.banStatus.bannedUntil)})`}
                    </strong>
                  ) : (
                    <strong className="text-success">✅ Normal / Tidak Banned</strong>
                  )}
                </div>
                {selectedUserDetail.banStatus?.isBanned && (
                  <div className="detail-row">
                    <span>Alasan Banned</span>
                    <strong style={{ color: '#fbbf24' }}>"{selectedUserDetail.banStatus.reason}"</strong>
                  </div>
                )}
                <div className="detail-row">
                  <span>Perangkat & Sistem Operasi</span>
                  <strong>{selectedUserDetail.deviceType} • {selectedUserDetail.os}</strong>
                </div>
                <div className="detail-row">
                  <span>Browser</span>
                  <strong>{selectedUserDetail.browser}</strong>
                </div>
                <div className="detail-row">
                  <span>Waktu Terakhir Aktif</span>
                  <strong>{new Date(selectedUserDetail.lastActiveTime || Date.now()).toLocaleString('id-ID')} WIB ({formatTimeAgo(selectedUserDetail.lastActiveTime)})</strong>
                </div>
              </div>
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className={`btn-modal-save btn-verify-blue-modal ${
                  selectedUserDetail.isOfficialVerified || selectedUserDetail.verifiedBadge === 'blue' ? 'is-active' : ''
                }`}
                onClick={() => handleToggleOfficialVerify(selectedUserDetail)}
              >
                <i className="fa-solid fa-circle-check"></i>{' '}
                {selectedUserDetail.isOfficialVerified || selectedUserDetail.verifiedBadge === 'blue'
                  ? 'Kembalikan ke Centang Hijau'
                  : 'Beri Centang Biru Resmi'}
              </button>

              {selectedUserDetail.banStatus?.isBanned ? (
                <button
                  type="button"
                  className="btn-modal-save"
                  style={{ background: '#10b981' }}
                  onClick={() => handleExecuteUnban(selectedUserDetail)}
                >
                  <i className="fa-solid fa-user-check"></i> Cabut Banned (Unban)
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-modal-delete"
                  onClick={() => {
                    handleOpenBanModal(selectedUserDetail);
                    setSelectedUserDetail(null);
                  }}
                >
                  <i className="fa-solid fa-ban"></i> Banned Pengguna
                </button>
              )}

              <button
                type="button"
                className="btn-modal-close"
                onClick={() => setSelectedUserDetail(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: RIWAYAT AKTIVITAS LENGKAP PENGGUNA
          =================================================================== */}
      {selectedUserForHistory && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedUserForHistory(null)}>
          <div className="admin-modal-box modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div className="modal-title-wrap">
                <i className="fa-solid fa-clock-rotate-left text-cyan"></i>
                <h3>Riwayat Aktivitas: {selectedUserForHistory.name}</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedUserForHistory(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="admin-modal-body">
              <div className="modal-user-summary">
                <div className="avatar-with-presence">
                  {selectedUserForHistory.picture ? (
                    <img src={selectedUserForHistory.picture} alt={selectedUserForHistory.name} className="modal-user-avatar" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="modal-user-avatar-initial">{(selectedUserForHistory.name || 'U').charAt(0).toUpperCase()}</div>
                  )}
                  <span className={`avatar-status-badge ${isUserOnline(selectedUserForHistory) ? 'status-online' : 'status-offline'}`}></span>
                </div>

                <div className="modal-user-summary-text">
                  <h4>{selectedUserForHistory.name}</h4>
                  <span className="modal-email">{selectedUserForHistory.email}</span>
                  <div className="modal-badge-row">
                    <span className={`presence-badge ${isUserOnline(selectedUserForHistory) ? 'presence-online' : 'presence-offline'}`}>
                      {isUserOnline(selectedUserForHistory) ? 'Sedang Online' : 'Offline'}
                    </span>
                    <span className={`session-badge ${selectedUserForHistory.sessionStatus === 'logged_out' ? 'session-logged-out' : 'session-logged-in'}`}>
                      {selectedUserForHistory.sessionStatus === 'logged_out' ? 'Log Out' : 'Masih Login'}
                    </span>
                    {selectedUserForHistory.banStatus?.isBanned && (
                      <span className="badge-banned-alert">
                        <i className="fa-solid fa-ban"></i> {selectedUserForHistory.banStatus.banType === 'permanent' ? 'Banned Permanen' : 'Banned Sementara'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Linimasa Aktivitas */}
              <div className="user-timeline-wrapper">
                <h4 className="timeline-title">
                  <i className="fa-solid fa-timeline text-warning"></i> Linimasa Aktivitas ({userSpecificActivities.length} Aksi)
                </h4>

                {userSpecificActivities.length === 0 ? (
                  <div className="empty-sub-state">
                    <p>Belum ada catatan aktivitas detail untuk pengguna ini.</p>
                  </div>
                ) : (
                  <div className="timeline-list">
                    {userSpecificActivities.map((act, idx) => {
                      const badge = getActionBadge(act.actionType);
                      return (
                        <div key={act.id || idx} className="timeline-item">
                          <div className="timeline-marker">
                            <i className={`fa-solid ${badge.icon}`}></i>
                          </div>
                          <div className="timeline-content">
                            <div className="timeline-header">
                              <span className={`activity-type-badge ${badge.className}`}>{badge.label}</span>
                              <span className="timeline-time">{formatTimeAgo(act.timestamp)} • {act.timestamp ? `${new Date(act.timestamp).toLocaleTimeString('id-ID')} WIB` : '-'}</span>
                            </div>
                            <p className="timeline-desc">{act.description}</p>
                            <div className="timeline-footer-meta">
                              <span><i className="fa-solid fa-desktop"></i> {act.device}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="btn-modal-close"
                onClick={() => setSelectedUserForHistory(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: DETAIL RINCIAN AKSI KUNJUNGAN PENGUNJUNG (PERMANEN)
          =================================================================== */}
      {selectedVisitForModal && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedVisitForModal(null)}>
          <div className="admin-modal-box modal-box-visit-history" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div className="modal-title-wrap">
                <i className="fa-solid fa-shoe-prints text-indigo"></i>
                <div>
                  <h3 style={{ margin: 0 }}>Rincian Kunjungan & Aktivitas Pengunjung</h3>
                  <small style={{ color: '#94a3b8', fontSize: '11.5px' }}>Riwayat kronologis seluruh tindakan pelanggan selama berkunjung ke toko</small>
                </div>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedVisitForModal(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="admin-modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
              {/* Ringkasan Profil Pengunjung */}
              <div className="modal-user-summary-card">
                <div className="modal-avatar-wrapper">
                  {selectedVisitForModal.picture ? (
                    <img
                      src={selectedVisitForModal.picture}
                      alt={selectedVisitForModal.name}
                      className="modal-user-avatar-img"
                      referrerPolicy="no-referrer"
                      onError={(e) => { e.target.style.display = 'none'; }}
                    />
                  ) : (
                    <div className="modal-user-avatar-initial" style={{ background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)' }}>
                      {(selectedVisitForModal.name || 'G').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className={`avatar-status-badge ${isVisitOnline(selectedVisitForModal) ? 'status-online' : 'status-offline'}`}></span>
                </div>

                <div className="modal-user-summary-text">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <h4 style={{ margin: 0 }}>{selectedVisitForModal.name || 'Pengunjung Chaiz'}</h4>
                    {(selectedVisitForModal.email || '').toLowerCase().includes('@gmail.com') && (
                      <span className="gmail-badge"><i className="fa-brands fa-google text-danger"></i> Gmail</span>
                    )}
                  </div>
                  <span className="modal-email">{selectedVisitForModal.email || 'tanpa_email@chaizstore.id'}</span>
                  <div className="modal-badge-row" style={{ marginTop: '6px' }}>
                    <span className={`presence-badge ${isVisitOnline(selectedVisitForModal) ? 'presence-online' : 'presence-offline'}`}>
                      {isVisitOnline(selectedVisitForModal) ? '🟢 Sedang Online Sekarang' : '⚪ Selesai Berkunjung'}
                    </span>
                    <span className="badge-lock-info">
                      <i className="fa-solid fa-lock text-cyan"></i> Riwayat Permanen (Terkunci)
                    </span>
                    <span className="session-badge session-logged-in" style={{ fontSize: '11px' }}>
                      Total Datang: {selectedVisitForModal.totalVisitsCount || 1}x
                    </span>
                  </div>
                </div>
              </div>

              {/* Box Aktivitas Terkini */}
              <div className="visit-modal-current-box">
                <div className="current-box-header">
                  <span className="current-box-label"><i className="fa-solid fa-bolt text-warning"></i> Aktivitas Terkini (Lagi Ngapain):</span>
                  <small className="current-box-time">Terakhir aktif: {formatTimeAgo(selectedVisitForModal.lastActiveAt)} ({new Date(selectedVisitForModal.lastActiveAt || Date.now()).toLocaleTimeString('id-ID')} WIB)</small>
                </div>
                <strong className="current-box-desc">{selectedVisitForModal.currentActivity || 'Menjelajahi halaman toko ChaizStore'}</strong>
                <div className="current-box-device">
                  <i className={`fa-solid ${selectedVisitForModal.isMobile ? 'fa-mobile-screen-button text-cyan' : 'fa-laptop text-warning'}`}></i>
                  <span>Perangkat: {selectedVisitForModal.device || 'Web Browser'}</span>
                </div>
              </div>

              {/* Linimasa Kronologi Aksi */}
              <div className="user-timeline-wrapper" style={{ marginTop: '16px' }}>
                <h4 className="timeline-title">
                  <i className="fa-solid fa-timeline text-indigo"></i> Kronologi Riwayat Aksi ({selectedVisitForModal.activityHistory?.length || 1} Tindakan)
                </h4>

                <div className="timeline-list">
                  {(selectedVisitForModal.activityHistory || []).map((item, idx) => (
                    <div key={item.id || idx} className="timeline-item">
                      <div className="timeline-marker" style={{ background: 'rgba(99, 102, 241, 0.2)', color: '#818cf8', borderColor: '#6366f1' }}>
                        <i className="fa-solid fa-shoe-prints"></i>
                      </div>
                      <div className="timeline-content">
                        <div className="timeline-header">
                          <span className="activity-type-badge type-general" style={{ background: 'rgba(99, 102, 241, 0.15)', color: '#a5b4fc', borderColor: 'rgba(99, 102, 241, 0.3)' }}>
                            AKSI #{selectedVisitForModal.activityHistory.length - idx}
                          </span>
                          <span className="timeline-time">
                            {formatTimeAgo(item.timestamp)} • {new Date(item.timestamp).toLocaleTimeString('id-ID')} WIB
                          </span>
                        </div>
                        <p className="timeline-desc" style={{ color: '#e2e8f0', fontWeight: '600' }}>{item.action}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="btn-modal-action-notify"
                onClick={() => {
                  const target = selectedVisitForModal;
                  setSelectedVisitForModal(null);
                  handleOpenNoticeModal(target);
                }}
                style={{
                  background: 'rgba(99, 102, 241, 0.15)',
                  border: '1px solid rgba(99, 102, 241, 0.4)',
                  color: '#818cf8',
                  padding: '8px 16px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontWeight: '600',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <i className="fa-solid fa-bullhorn"></i> Kirim Catatan
              </button>
              <button
                type="button"
                className="btn-modal-close"
                onClick={() => setSelectedVisitForModal(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: KIRIM CATATAN / PEMBERITAHUAN KHUSUS ADMIN DENGAN CONTINUE
          =================================================================== */}
      {noticeTargetVisitor && (
        <div className="admin-modal-backdrop" onClick={() => setNoticeTargetVisitor(null)}>
          <div className="admin-modal-box admin-notice-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '580px' }}>
            <div className="admin-modal-header" style={{ borderBottomColor: 'rgba(99, 102, 241, 0.3)' }}>
              <div className="modal-title-wrap">
                <i className="fa-solid fa-bullhorn text-indigo"></i>
                <div>
                  <h3 style={{ margin: 0 }}>Kirim Catatan / Pengumuman ke Pengguna</h3>
                  <small style={{ color: '#94a3b8', fontSize: '11.5px' }}>
                    Pesan akan muncul di layar pengguna dengan tombol <strong>Continue</strong>. Saat diklik, sistem menandai <strong>🟢 Sudah Direspon</strong>.
                  </small>
                </div>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setNoticeTargetVisitor(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={handleSendNoticeSubmit}>
              <div className="admin-modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                {/* User Target Card */}
                <div className="notice-target-summary mb-3">
                  <div className="avatar-with-presence">
                    {noticeTargetVisitor.picture ? (
                      <img
                        src={noticeTargetVisitor.picture}
                        alt={noticeTargetVisitor.name}
                        className="modal-user-avatar"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="modal-user-avatar-initial" style={{ background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)' }}>
                        {(noticeTargetVisitor.name || 'P').charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="modal-user-summary-text">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <h4 style={{ margin: 0 }}>{noticeTargetVisitor.name || 'Pengunjung Chaiz'}</h4>
                      {(noticeTargetVisitor.email || '').toLowerCase().includes('@gmail.com') && (
                        <span className="gmail-badge"><i className="fa-brands fa-google text-danger"></i> Gmail</span>
                      )}
                    </div>
                    <span className="modal-email">{noticeTargetVisitor.email || 'tanpa_email@chaizstore.id'}</span>
                  </div>
                </div>

                {/* Status Catatan Sebelumnya (Jika ada) */}
                {noticeTargetVisitor.adminNotice && (
                  <div
                    className={`prev-notice-card ${
                      noticeTargetVisitor.adminNotice.status === 'responded' ? 'notice-card-responded' : 'notice-card-pending'
                    }`}
                  >
                    <div className="prev-notice-header">
                      <span className={`status-badge-inline ${noticeTargetVisitor.adminNotice.status === 'responded' ? 'badge-inline-green' : 'badge-inline-yellow'}`}>
                        {noticeTargetVisitor.adminNotice.status === 'responded' ? '🟢 SUDAH DIRESPON PENGGUNA' : '🟡 MENUNGGU RESPON PENGGUNA'}
                      </span>
                      <small className="prev-notice-time">
                        {noticeTargetVisitor.adminNotice.respondedAt
                          ? `Direspon: ${new Date(noticeTargetVisitor.adminNotice.respondedAt).toLocaleTimeString('id-ID')} WIB`
                          : `Terkirim: ${new Date(noticeTargetVisitor.adminNotice.sentAt).toLocaleTimeString('id-ID')} WIB`}
                      </small>
                    </div>
                    <p className="prev-notice-body">"{noticeTargetVisitor.adminNotice.message}"</p>
                  </div>
                )}

                {/* Form Inputs */}
                <div className="admin-form-group mb-3">
                  <label htmlFor="noticeTitleInput">
                    <i className="fa-solid fa-heading text-indigo"></i> Judul Catatan / Subjek <span className="text-danger">*</span>
                  </label>
                  <input
                    id="noticeTitleInput"
                    type="text"
                    className="admin-text-input"
                    value={noticeTitle}
                    onChange={(e) => setNoticeTitle(e.target.value)}
                    placeholder="Contoh: Pemberitahuan Akun Netflix / Catatan Khusus Pesanan"
                    required
                  />
                </div>

                <div className="admin-form-group mb-3">
                  <label htmlFor="noticeMessageInput">
                    <i className="fa-solid fa-envelope-open-text text-indigo"></i> Isi Pesan Catatan Admin <span className="text-danger">*</span>
                  </label>
                  <textarea
                    id="noticeMessageInput"
                    rows="4"
                    className="admin-text-input"
                    style={{ resize: 'vertical' }}
                    value={noticeMessage}
                    onChange={(e) => setNoticeMessage(e.target.value)}
                    placeholder="Tuliskan catatan khusus atau pengumuman yang wajib dibaca oleh pengguna ini..."
                    required
                  ></textarea>
                  <div style={{ marginTop: '6px', fontSize: '11.5px', color: '#94a3b8' }}>
                    <i className="fa-solid fa-circle-info text-cyan"></i> Pengguna akan melihat pesan ini dalam kotak dialog resmi dan harus mengklik tombol <strong>Continue</strong> untuk melanjutkan.
                  </div>
                </div>

                <div className="admin-form-group mb-3">
                  <label>Kategori Catatan</label>
                  <div className="notice-category-chips">
                    {[
                      { val: 'info', icon: 'fa-circle-info', color: '#38bdf8', label: 'Info Umum' },
                      { val: 'warning', icon: 'fa-triangle-exclamation', color: '#f59e0b', label: 'Perhatian' },
                      { val: 'urgent', icon: 'fa-bell', color: '#ef4444', label: 'Penting' },
                      { val: 'promo', icon: 'fa-gift', color: '#10b981', label: 'Hadiah / Promo' }
                    ].map((item) => (
                      <button
                        key={item.val}
                        type="button"
                        className={`category-chip-btn ${noticeType === item.val ? 'active' : ''}`}
                        onClick={() => setNoticeType(item.val)}
                      >
                        <i className={`fa-solid ${item.icon}`} style={{ color: item.color }}></i>
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-modal-close"
                  onClick={() => setNoticeTargetVisitor(null)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-modal-save"
                  style={{ background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)', color: '#fff', border: 'none' }}
                >
                  <i className="fa-solid fa-paper-plane"></i> Kirim Catatan Sekarang
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: KEAMANAN ADMIN (GANTI AKUN/PASSWORD & GANTI PIN 6-8 DIGIT)
          =================================================================== */}
      {isChangeCredsOpen && (
        <div className="admin-modal-backdrop" onClick={() => setIsChangeCredsOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div className="modal-title-wrap">
                <i className="fa-solid fa-shield-halved text-warning"></i>
                <h3>Keamanan: Akun, Password &amp; PIN Admin</h3>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setIsChangeCredsOpen(false)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="admin-security-modal-tabs">
              <button
                type="button"
                className={`admin-sec-tab-btn ${credsModalTab === 'password' ? 'active' : ''}`}
                onClick={() => {
                  setCredsModalTab('password');
                  setCredsError('');
                  setCredsSuccess('');
                }}
              >
                <i className="fa-solid fa-key"></i> Ganti Akun &amp; Password
              </button>
              <button
                type="button"
                className={`admin-sec-tab-btn ${credsModalTab === 'pin' ? 'active' : ''}`}
                onClick={() => {
                  setCredsModalTab('pin');
                  setCredsError('');
                  setCredsSuccess('');
                }}
              >
                <i className="fa-solid fa-hashtag"></i> Ganti PIN Login (6–8 Digit)
              </button>
            </div>

            {credsModalTab === 'pin' ? (
              <form onSubmit={handleChangePinSubmit}>
                <div className="admin-modal-body">
                  {credsError && (
                    <div className="admin-login-alert mb-3">
                      <i className="fa-solid fa-triangle-exclamation"></i>
                      <span>{credsError}</span>
                    </div>
                  )}
                  {credsSuccess && (
                    <div className="admin-login-success mb-3">
                      <i className="fa-solid fa-circle-check"></i>
                      <span>{credsSuccess}</span>
                    </div>
                  )}

                  <div className="admin-form-group mb-3">
                    <label htmlFor="oldPinInput">PIN Saat Ini (6–8 Digit) <span className="text-danger">*</span></label>
                    <div className="password-input-wrapper">
                      <input
                        id="oldPinInput"
                        type={showChangePinDigits ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={8}
                        className="admin-text-input"
                        placeholder="Masukkan PIN yang sedang aktif..."
                        value={oldPinInput}
                        onChange={handleNumericPinInput(setOldPinInput)}
                        required
                      />
                      <button
                        type="button"
                        className="btn-toggle-eye"
                        onClick={() => setShowChangePinDigits(!showChangePinDigits)}
                      >
                        <i className={`fa-solid ${showChangePinDigits ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                      </button>
                    </div>
                  </div>

                  <div className="admin-form-group mb-3">
                    <label htmlFor="newPinInput">PIN Baru (Min. 6 – Maks. 8 Digit Angka) <span className="text-danger">*</span></label>
                    <input
                      id="newPinInput"
                      type={showChangePinDigits ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={8}
                      className="admin-text-input"
                      placeholder="Contoh: 6 sampai 8 angka..."
                      value={newPinInput}
                      onChange={handleNumericPinInput(setNewPinInput)}
                      required
                    />
                    <small className="form-hint">
                      Terisi {newPinInput.length} digit (wajib 6 sampai 8 digit angka).
                    </small>
                  </div>

                  <div className="admin-form-group mb-3">
                    <label htmlFor="confirmPinInput">Konfirmasi PIN Baru <span className="text-danger">*</span></label>
                    <input
                      id="confirmPinInput"
                      type={showChangePinDigits ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={8}
                      className="admin-text-input"
                      placeholder="Ketik ulang PIN baru..."
                      value={confirmPinInput}
                      onChange={handleNumericPinInput(setConfirmPinInput)}
                      required
                    />
                  </div>
                </div>

                <div className="admin-modal-footer">
                  <button
                    type="button"
                    className="btn-modal-cancel"
                    onClick={() => setIsChangeCredsOpen(false)}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn-modal-save">
                    <i className="fa-solid fa-shield-check"></i> Simpan PIN Baru
                  </button>
                </div>
              </form>
            ) : (
            <form onSubmit={handleChangeCredsSubmit}>
              <div className="admin-modal-body">
                {credsError && (
                  <div className="admin-login-alert mb-3">
                    <i className="fa-solid fa-triangle-exclamation"></i>
                    <span>{credsError}</span>
                  </div>
                )}
                {credsSuccess && (
                  <div className="admin-login-success mb-3">
                    <i className="fa-solid fa-circle-check"></i>
                    <span>{credsSuccess}</span>
                  </div>
                )}

                <div className="admin-form-group mb-3">
                  <label htmlFor="oldPass">Password Lama Admin <span className="text-danger">*</span></label>
                  <input
                    id="oldPass"
                    type="password"
                    className="admin-text-input"
                    placeholder="Masukkan password saat ini..."
                    value={oldPass}
                    onChange={(e) => setOldPass(e.target.value)}
                    required
                  />
                </div>

                <div className="admin-form-group mb-3">
                  <label htmlFor="newUsername">Nama Akun / Username Baru</label>
                  <input
                    id="newUsername"
                    type="text"
                    className="admin-text-input"
                    placeholder="Contoh: chaizowner (Opsional)"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                  />
                  <small className="form-hint">Biarkan jika tidak ingin mengubah username.</small>
                </div>

                <div className="admin-form-group mb-3">
                  <label htmlFor="newPass">Password Baru Admin <span className="text-danger">*</span></label>
                  <input
                    id="newPass"
                    type="password"
                    className="admin-text-input"
                    placeholder="Minimal 6 karakter..."
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    required
                  />
                </div>

                <div className="admin-form-group mb-3">
                  <label htmlFor="confirmPass">Konfirmasi Password Baru <span className="text-danger">*</span></label>
                  <input
                    id="confirmPass"
                    type="password"
                    className="admin-text-input"
                    placeholder="Ketik ulang password baru..."
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setIsChangeCredsOpen(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-modal-save"
                >
                  <i className="fa-solid fa-shield-check"></i> Simpan Password Baru
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: RESTOCK GUDANG (PILIHAN 1: TAMBAHKAN AKUN & PASS / PILIHAN 2: MANUALITY)
          =================================================================== */}
      {selectedProductForRestock && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedProductForRestock(null)}>
          <div className="admin-modal-box modal-box-gudang" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div className="modal-title-wrap">
                <i className="fa-solid fa-warehouse text-warning"></i>
                <div>
                  <h3>Kelola Restock: {selectedProductForRestock.name}</h3>
                  <span className="modal-subtitle-text">
                    Kategori: {selectedProductForRestock.category} • Stok Toko Saat Ini: <strong className="text-success">{selectedProductForRestock.stock || 0} Akun Ready</strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedProductForRestock(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="admin-modal-body modal-gudang-body">
              {/* Mode Pengiriman Produk: Manual vs Instant Otomatis */}
              <div className="restock-delivery-mode-panel">
                <div className="restock-delivery-info">
                  <strong>
                    <i className={`fa-solid ${selectedProductForRestock.deliveryMode === 'instant' ? 'fa-bolt text-emerald' : 'fa-hand text-cyan'}`}></i>{' '}
                    Mode Pengiriman Pembeli:
                  </strong>
                  <small>
                    {selectedProductForRestock.deliveryMode === 'instant'
                      ? 'INSTANT — Pembeli yang lunas otomatis menerima akun dari Database Vault tanpa tunggu admin!'
                      : 'MANUAL — Pesanan masuk ke antrean Pesanan Masuk untuk dikirim manual oleh Admin.'}
                  </small>
                </div>
                <div className="gudang-delivery-toggle is-modal" role="group" aria-label="Pilih mode pengiriman">
                  <button
                    type="button"
                    className={`gudang-mode-pill ${selectedProductForRestock.deliveryMode !== 'instant' ? 'active-manual' : ''}`}
                    onClick={(e) => handleSetProductDeliveryMode(selectedProductForRestock, 'manual', e)}
                  >
                    <i className="fa-solid fa-hand"></i>
                    <span>Manual</span>
                  </button>
                  <button
                    type="button"
                    className={`gudang-mode-pill ${selectedProductForRestock.deliveryMode === 'instant' ? 'active-instant' : ''}`}
                    onClick={(e) => handleSetProductDeliveryMode(selectedProductForRestock, 'instant', e)}
                  >
                    <i className="fa-solid fa-bolt"></i>
                    <span>Instant</span>
                  </button>
                </div>
              </div>

              {/* Restock Mode Switcher: 1. Tambahkan Akun & Password | 2. Manuality */}
              <div className="restock-mode-tabs">
                <button
                  type="button"
                  className={`restock-mode-btn ${restockMode === 'account' ? 'active' : ''}`}
                  onClick={() => setRestockMode('account')}
                >
                  <i className="fa-solid fa-key"></i>
                  <div className="mode-btn-text">
                    <strong>1. Tambahkan Akun & Password</strong>
                    <small>Simpan kredensial ke Vault & stok otomatis nambah (+1)</small>
                  </div>
                </button>

                <button
                  type="button"
                  className={`restock-mode-btn ${restockMode === 'manuality' ? 'active' : ''}`}
                  onClick={() => {
                    setRestockMode('manuality');
                    setManualStockInput(String(selectedProductForRestock.stock || 0));
                  }}
                >
                  <i className="fa-solid fa-sliders"></i>
                  <div className="mode-btn-text">
                    <strong>2. Manuality (Atur Jumlah Stok)</strong>
                    <small>Atur atau tambah kuantitas stok langsung tanpa input akun</small>
                  </div>
                </button>
              </div>

              {/* -------------------------------------------------------------
                  MODE 1: TAMBAHKAN AKUN, USER, PIN & DURASI
                  ------------------------------------------------------------- */}
              {restockMode === 'account' && (() => {
                const durPresets = Array.isArray(selectedProductForRestock.durations)
                  ? selectedProductForRestock.durations
                      .map((d) => {
                        const parsed = parseDurationSpec(d?.name || d?.warranty || '');
                        return parsed
                          ? { label: d.name || parsed.durationLabel, value: String(parsed.durationValue), unit: parsed.durationUnit, canonicalKey: parsed.canonicalKey }
                          : null;
                      })
                      .filter(Boolean)
                  : [];

                return (
                  <div className="restock-pane-account">
                    <div className="restock-intro-banner">
                      <i className="fa-solid fa-circle-info text-cyan"></i>
                      <div>
                        <strong>Isi Data Akun &amp; Durasi Paket:</strong>
                        <p>Isi Email, Password, User, PIN, serta angka &amp; satuan durasi (Hari / Bulan / Tahun). Saat klik <strong>Restock</strong>, stok bertambah (+1) dan jendela menutup otomatis.</p>
                      </div>
                    </div>

                    <form onSubmit={handleAddAccountSubmit} className="add-account-form">
                      {renderVaultCredentialFields({
                        idPrefix: 'newAcc',
                        values: {
                          email: newAccEmail,
                          password: newAccPassword,
                          username: newAccUsername,
                          pin: newAccPin,
                          durationValue: newAccDurationVal,
                          durationUnit: newAccDurationUnit,
                          note: newAccNote
                        },
                        onChangeField: (field, val) => {
                          if (field === 'email') setNewAccEmail(val);
                          else if (field === 'password') setNewAccPassword(val);
                          else if (field === 'username') setNewAccUsername(val);
                          else if (field === 'pin') setNewAccPin(val);
                          else if (field === 'durationValue') setNewAccDurationVal(val);
                          else if (field === 'durationUnit') setNewAccDurationUnit(val);
                          else if (field === 'note') setNewAccNote(val);
                        },
                        showPassword: showNewAccPassword,
                        onTogglePassword: () => setShowNewAccPassword((prev) => !prev),
                        durPresets
                      })}

                      <div className="form-submit-row restock-action-bar">
                        <button
                          type="button"
                          className="btn-lihat-restock-link"
                          onClick={() => {
                            const p = selectedProductForRestock;
                            setSelectedProductForRestock(null);
                            handleOpenViewRestockModal(p);
                          }}
                        >
                          <i className="fa-solid fa-table-list"></i>
                          <span>Lihat Restock ({selectedProductForRestock.accounts?.length || 0})</span>
                        </button>

                        <button type="submit" className="btn-add-account-submit">
                          <i className="fa-solid fa-check-circle"></i>
                          <span>Restock (+1 Stok)</span>
                        </button>
                      </div>
                    </form>
                  </div>
                );
              })()}

              {/* -------------------------------------------------------------
                  MODE 2: MANUALITY (ATUR JUMLAH RESTOCK LANGSUNG)
                  ------------------------------------------------------------- */}
              {restockMode === 'manuality' && (
                <div className="restock-pane-manuality">
                  <div className="restock-intro-banner banner-amber">
                    <i className="fa-solid fa-sliders text-warning"></i>
                    <div>
                      <strong>Mode Manuality:</strong>
                      <p>Di mode ini tidak perlu input email & password satu per satu ("biasanya kosong doang"). Cukup tentukan <strong>jumlah restock</strong> yang diinginkan, lalu klik <strong>Konfirmasi</strong>. Jumlah stok di sisi pembeli/user akan otomatis langsung berubah realtime!</p>
                    </div>
                  </div>

                  <form onSubmit={handleConfirmManuality} className="manuality-form">
                    <div className="manuality-current-box">
                      <span className="manuality-box-label">Stok Toko Saat Ini:</span>
                      <strong className="manuality-box-value">{selectedProductForRestock.stock || 0} Akun</strong>
                    </div>

                    <div className="admin-form-group" style={{ marginTop: '16px' }}>
                      <label htmlFor="manualStockInput">
                        <i className="fa-solid fa-boxes-stacked text-cyan"></i> Ubah Menjadi Jumlah Stok Baru: <span className="text-danger">*</span>
                      </label>
                      <div className="manuality-input-row">
                        <input
                          id="manualStockInput"
                          type="number"
                          min="0"
                          max="9999"
                          className="admin-text-input manual-number-input"
                          value={manualStockInput}
                          onChange={(e) => setManualStockInput(e.target.value)}
                          required
                          autoFocus
                        />
                        <span className="unit-label">Akun</span>
                      </div>
                    </div>

                    {/* Quick Preset Buttons */}
                    <div className="manuality-presets-wrap">
                      <span className="presets-label">Tombol Cepat:</span>
                      <div className="presets-buttons-grid">
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() => setManualStockInput(String(Math.max(0, (selectedProductForRestock.stock || 0) + 5)))}
                        >
                          +5 Akun
                        </button>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() => setManualStockInput(String(Math.max(0, (selectedProductForRestock.stock || 0) + 10)))}
                        >
                          +10 Akun
                        </button>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() => setManualStockInput(String(Math.max(0, (selectedProductForRestock.stock || 0) + 20)))}
                        >
                          +20 Akun
                        </button>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() => setManualStockInput(String(Math.max(0, (selectedProductForRestock.stock || 0) + 50)))}
                        >
                          +50 Akun
                        </button>
                        <button
                          type="button"
                          className="btn-preset-quick btn-preset-danger"
                          onClick={() => setManualStockInput('0')}
                        >
                          Set Stok Kosong (0)
                        </button>
                      </div>
                    </div>

                    <div className="manuality-confirm-preview">
                      <i className="fa-solid fa-circle-check text-success"></i>
                      <span>
                        Stok di etalase web user akan langsung terupdate menjadi <strong>{manualStockInput || 0} Akun</strong> setelah dikonfirmasi.
                      </span>
                    </div>

                    <div className="form-submit-row" style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                      <button
                        type="button"
                        className="btn-modal-cancel"
                        onClick={() => setSelectedProductForRestock(null)}
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="btn-modal-save btn-confirm-manuality"
                      >
                        <i className="fa-solid fa-check-double"></i>
                        <span>Konfirmasi Perubahan Stok</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="btn-modal-close"
                onClick={() => setSelectedProductForRestock(null)}
              >
                Selesai / Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: LIHAT RESTOCK (TABEL KECIL AKUN + DURASI + TITIK TIGA EDIT)
          =================================================================== */}
      {selectedProductForViewRestock && (() => {
        const allAccs = Array.isArray(selectedProductForViewRestock.accounts)
          ? selectedProductForViewRestock.accounts
          : [];
        const durationBuckets = Array.from(
          new Set(allAccs.map((a) => a?.durationLabel || 'Tanpa Durasi'))
        );
        const filteredAccs =
          viewRestockDurationFilter === 'all'
            ? allAccs
            : allAccs.filter(
                (a) => (a?.durationLabel || 'Tanpa Durasi') === viewRestockDurationFilter
              );

        return (
          <div
            className="admin-modal-backdrop"
            onClick={() => {
              setSelectedProductForViewRestock(null);
              setEditingVaultAccount(null);
              setOpenVaultRowMenuId(null);
            }}
          >
            <div className="admin-modal-box modal-box-gudang modal-view-restock" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header">
                <div className="modal-title-wrap">
                  <i className="fa-solid fa-table-list text-cyan"></i>
                  <div>
                    <h3>Lihat Restock: {selectedProductForViewRestock.name}</h3>
                    <span className="modal-subtitle-text">
                      Vault Ready: <strong className="text-warning">{allAccs.length} Akun</strong> • Stok Toko:{' '}
                      <strong className="text-success">{selectedProductForViewRestock.stock || 0} Ready</strong>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-modal-close"
                  onClick={() => {
                    setSelectedProductForViewRestock(null);
                    setEditingVaultAccount(null);
                    setOpenVaultRowMenuId(null);
                  }}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="admin-modal-body modal-gudang-body">
                {editingVaultAccount ? (
                  <form onSubmit={handleSaveEditVaultAccount} className="edit-vault-account-card">
                    <div className="edit-vault-header">
                      <strong>
                        <i className="fa-solid fa-pen-to-square text-warning"></i> Edit Akun Restock
                      </strong>
                      <button
                        type="button"
                        className="btn-edit-back"
                        onClick={() => setEditingVaultAccount(null)}
                      >
                        <i className="fa-solid fa-arrow-left"></i> Kembali ke Tabel
                      </button>
                    </div>

                    {renderVaultCredentialFields({
                      idPrefix: 'editAcc',
                      values: editingVaultAccount,
                      onChangeField: (field, val) =>
                        setEditingVaultAccount((prev) => ({ ...prev, [field]: val })),
                      showPassword: showEditAccPassword,
                      onTogglePassword: () => setShowEditAccPassword((prev) => !prev),
                      durPresets: Array.isArray(selectedProductForViewRestock.durations)
                        ? selectedProductForViewRestock.durations
                            .map((d) => {
                              const parsed = parseDurationSpec(d?.name || d?.warranty || '');
                              return parsed
                                ? { label: d.name || parsed.durationLabel, value: String(parsed.durationValue), unit: parsed.durationUnit }
                                : null;
                            })
                            .filter(Boolean)
                        : []
                    })}

                    <div className="edit-vault-footer">
                      <button
                        type="button"
                        className="btn-modal-cancel"
                        onClick={() => setEditingVaultAccount(null)}
                      >
                        Batal
                      </button>
                      <button type="submit" className="btn-add-account-submit">
                        <i className="fa-solid fa-floppy-disk"></i>
                        <span>Simpan Perubahan Restock</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="view-restock-toolbar">
                      <div className="view-restock-filter-pills">
                        <button
                          type="button"
                          className={`view-dur-pill ${viewRestockDurationFilter === 'all' ? 'active' : ''}`}
                          onClick={() => setViewRestockDurationFilter('all')}
                        >
                          Semua ({allAccs.length})
                        </button>
                        {durationBuckets.map((lbl) => {
                          const cnt = allAccs.filter((a) => (a?.durationLabel || 'Tanpa Durasi') === lbl).length;
                          return (
                            <button
                              key={lbl}
                              type="button"
                              className={`view-dur-pill ${viewRestockDurationFilter === lbl ? 'active' : ''}`}
                              onClick={() => setViewRestockDurationFilter(lbl)}
                            >
                              {lbl} ({cnt})
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        className="btn-mini-add-restock"
                        onClick={() => {
                          const p = selectedProductForViewRestock;
                          setSelectedProductForViewRestock(null);
                          handleOpenRestockModal(p);
                        }}
                      >
                        <i className="fa-solid fa-plus"></i> Restock Baru
                      </button>
                    </div>

                    {filteredAccs.length === 0 ? (
                      <div className="empty-vault-state">
                        <i className="fa-solid fa-folder-open"></i>
                        <p>Belum ada akun restock tersimpan pada kategori ini.</p>
                        <small>Klik "Restock Baru" untuk mengisi Email, Password, User, PIN &amp; Durasi.</small>
                      </div>
                    ) : (
                      <div className={`restock-mini-table-wrap ${openVaultRowMenuId ? 'has-open-menu' : ''}`}>
                        <table className="restock-mini-table">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Akun &amp; Kredensial</th>
                              <th>Durasi</th>
                              <th className="th-act">Aksi</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredAccs.map((acc, idx) => {
                              const isPwVisible = !!visibleVaultPasswords[acc.id];
                              const isCopied = copiedAccId === acc.id;
                              const isRowMenuOpen = openVaultRowMenuId === acc.id;
                              const isNearBottom = idx >= filteredAccs.length - 1 && filteredAccs.length > 1;
                              const accDisplay = acc.email || acc.username || '-';

                              return (
                                <tr key={acc.id || idx}>
                                  <td className="td-num">{idx + 1}</td>
                                  <td>
                                    <div className="mini-acc-cell">
                                      <strong className="mini-acc-primary">{accDisplay}</strong>
                                      {acc.password && (
                                        <div className="mini-acc-subrow">
                                          <span className="mini-lbl">PW:</span>
                                          <code>{isPwVisible ? acc.password : '••••••••'}</code>
                                          <button
                                            type="button"
                                            className="btn-pw-eye mini"
                                            onClick={() => handleToggleVaultPassword(acc.id)}
                                            title="Lihat/Sembunyikan password"
                                          >
                                            <i className={`fa-solid ${isPwVisible ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                          </button>
                                        </div>
                                      )}
                                      {(acc.username || acc.pin) && (
                                        <div className="mini-acc-meta-tags">
                                          {acc.username && <span>User: <strong>{acc.username}</strong></span>}
                                          {acc.pin && <span>PIN: <strong>{acc.pin}</strong></span>}
                                        </div>
                                      )}
                                      {acc.note && <div className="mini-acc-note">{acc.note}</div>}
                                    </div>
                                  </td>
                                  <td>
                                    <span className={`mini-dur-badge ${acc.durationLabel ? 'has-dur' : ''}`}>
                                      {acc.durationLabel || '-'}
                                    </span>
                                  </td>
                                  <td className="td-act">
                                    <div className="vault-row-more-wrap">
                                      <button
                                        type="button"
                                        className="btn-row-more"
                                        aria-label={`Opsi baris restock ${idx + 1}`}
                                        aria-expanded={isRowMenuOpen}
                                        onClick={() =>
                                          setOpenVaultRowMenuId((prev) => (prev === acc.id ? null : acc.id))
                                        }
                                      >
                                        <i className="fa-solid fa-ellipsis-vertical"></i>
                                      </button>

                                      {isRowMenuOpen && (
                                        <div className={`vault-row-menu ${isNearBottom ? 'open-up' : ''}`} role="menu">
                                          <button
                                            type="button"
                                            className="vault-row-menu-item"
                                            role="menuitem"
                                            onClick={() => handleOpenEditVaultAccount(acc)}
                                          >
                                            <i className="fa-solid fa-pen-to-square text-warning"></i>
                                            <span>Edit</span>
                                          </button>
                                          <button
                                            type="button"
                                            className="vault-row-menu-item"
                                            role="menuitem"
                                            onClick={() => {
                                              handleCopyCredential(acc);
                                              setOpenVaultRowMenuId(null);
                                            }}
                                          >
                                            <i className={`fa-solid ${isCopied ? 'fa-check text-success' : 'fa-copy text-cyan'}`}></i>
                                            <span>{isCopied ? 'Disalin' : 'Salin'}</span>
                                          </button>
                                          <button
                                            type="button"
                                            className="vault-row-menu-item is-danger"
                                            role="menuitem"
                                            onClick={() =>
                                              handleDeleteAccount(acc.id, accDisplay, selectedProductForViewRestock)
                                            }
                                          >
                                            <i className="fa-solid fa-trash-can"></i>
                                            <span>Hapus</span>
                                          </button>
                                        </div>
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
                  </>
                )}
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-modal-close"
                  onClick={() => {
                    setSelectedProductForViewRestock(null);
                    setEditingVaultAccount(null);
                    setOpenVaultRowMenuId(null);
                  }}
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: TAMBAH / EDIT PRODUK (UPLOAD FOTO + EDIT UKURAN/CROP & VIDEO) */}
      <AdminProductFormModal
        isOpen={productFormModalState.isOpen}
        productToEdit={productFormModalState.product}
        onClose={() => setProductFormModalState({ isOpen: false, product: null })}
        onShowToast={showToast}
      />

      {/* ===================================================================
          MODAL: FULFILLMENT PESANAN (KIRIM AKUN, PW, PIN, CATATAN KHUSUS ADMIN)
          =================================================================== */}
      {selectedOrderForFulfill && (
        <div className="admin-modal-backdrop" onClick={() => setSelectedOrderForFulfill(null)}>
          <div className="admin-modal-box modal-box-fulfill" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div className="modal-title-wrap">
                <i className="fa-solid fa-receipt text-cyan"></i>
                <div>
                  <h3>Proses Pesanan: #{selectedOrderForFulfill.id}</h3>
                  <span className="modal-subtitle-text">
                    {selectedOrderForFulfill.productName || 'Produk'} • Pemesan: <strong>{selectedOrderForFulfill.customerName || 'Pelanggan'}</strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedOrderForFulfill(null)}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handleFulfillSubmit(e, true); }}>
              <div className="admin-modal-body">
                {/* Order Summary Strip */}
                <div className="fulfill-order-strip">
                  <div className="strip-item">
                    <span className="strip-label">Produk</span>
                    <strong className="strip-val">{selectedOrderForFulfill.productName || 'Produk'}</strong>
                  </div>
                  <div className="strip-item">
                    <span className="strip-label">Durasi / Paket</span>
                    <strong className="strip-val">{selectedOrderForFulfill.productDuration || 'Reguler'}</strong>
                  </div>
                  <div className="strip-item">
                    <span className="strip-label">Garansi</span>
                    <strong className="strip-val text-cyan">{selectedOrderForFulfill.warrantyPeriod || 'Aktif'}</strong>
                  </div>
                  <div className="strip-item">
                    <span className="strip-label">Total Tagihan</span>
                    <strong className="strip-val text-success">
                      Rp {Number(selectedOrderForFulfill.total ?? selectedOrderForFulfill.price ?? 0).toLocaleString('id-ID')}
                    </strong>
                  </div>
                  <div className="strip-item">
                    <span className="strip-label">Metode Bayar</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <strong className="strip-val">{selectedOrderForFulfill.paymentMethod || 'QRIS Instant'}</strong>
                      {parseOrderVoucherInfo(selectedOrderForFulfill).hasVoucher && (
                        <button
                          type="button"
                          className="btn-order-voucher-pill"
                          onClick={() => setSelectedOrderVoucher(selectedOrderForFulfill)}
                          title="Lihat Rincian Voucher"
                        >
                          <i className="fa-solid fa-ticket"></i> Voucher
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Proof of Payment Banner inside Fulfill Modal */}
                {selectedOrderForFulfill.proofUrl ? (
                  <div className="fulfill-proof-preview-banner">
                    <div className="proof-banner-info">
                      <i className="fa-solid fa-image text-cyan"></i>
                      <span>
                        Ada Bukti Transfer ({selectedOrderForFulfill.proofFileName || 'Bukti_Pembayaran.png'})
                        • <strong className="text-warning">{getProofTimeRemaining(selectedOrderForFulfill)?.text || 'Aktif'}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-banner-proof-view"
                      onClick={() => {
                        setProofImgError(false);
                        setSelectedOrderProof(selectedOrderForFulfill);
                      }}
                    >
                      <i className="fa-solid fa-magnifying-glass-plus"></i> Lihat Foto Bukti
                    </button>
                  </div>
                ) : selectedOrderForFulfill.proofExpired ? (
                  <div className="fulfill-proof-expired-notice">
                    <i className="fa-solid fa-ban text-muted"></i>
                    <span>Foto bukti pembayaran sudah terhapus (masa 2 hari berakhir / dihapus)</span>
                  </div>
                ) : null}

                {/* Data Pelanggan / Buyer Information Card */}
                <div className="fulfill-customer-card">
                  <div className="fulfill-customer-card-header">
                    <div className="customer-header-title">
                      <i className="fa-solid fa-address-card text-cyan"></i>
                      <span>Data Pemesan (Gunakan Langsung untuk Undangan / Aktivasi Akun)</span>
                    </div>
                    <span className="customer-no-pwd-badge">
                      <i className="fa-solid fa-shield-check"></i> Proses Cepat Tanpa Minta Password
                    </span>
                  </div>

                  {(() => {
                    const activeCustomerEmail =
                      selectedOrderForFulfill.customerEmail && selectedOrderForFulfill.customerEmail !== '-'
                        ? selectedOrderForFulfill.customerEmail
                        : (selectedOrderForFulfill.userEmail && selectedOrderForFulfill.userEmail !== '-'
                          ? selectedOrderForFulfill.userEmail
                          : (selectedOrderForFulfill.email && selectedOrderForFulfill.email !== '-' ? selectedOrderForFulfill.email : ''));

                    const activeCustomerPhone =
                      selectedOrderForFulfill.customerPhone && selectedOrderForFulfill.customerPhone !== '-'
                        ? selectedOrderForFulfill.customerPhone
                        : (selectedOrderForFulfill.phone && selectedOrderForFulfill.phone !== '-'
                          ? selectedOrderForFulfill.phone
                          : (selectedOrderForFulfill.wa && selectedOrderForFulfill.wa !== '-' ? selectedOrderForFulfill.wa : ''));

                    const displayEmail = activeCustomerEmail || fulfillAccount;
                    const displayPhone = activeCustomerPhone || fulfillCustomerPhone;

                    return (
                      <div className="fulfill-customer-grid">
                        {/* Nama Lengkap */}
                        <div className="customer-tile">
                          <span className="customer-tile-label">
                            <i className="fa-solid fa-user text-cyan"></i> Nama Lengkap Pelanggan:
                          </span>
                          <div className="customer-tile-content">
                            <strong className="customer-tile-val">{selectedOrderForFulfill.customerName || 'Pelanggan ChaizStore'}</strong>
                            <button
                              type="button"
                              className="btn-customer-tile-action"
                              onClick={() => {
                                navigator.clipboard.writeText(selectedOrderForFulfill.customerName || '');
                                showToast('Nama pembeli disalin!', 'fa-copy', 'info');
                              }}
                              title="Salin Nama"
                            >
                              <i className="fa-solid fa-copy"></i>
                            </button>
                          </div>
                        </div>

                        {/* Gmail / Email */}
                        <div className="customer-tile tile-email-focus">
                          <span className="customer-tile-label">
                            <i className="fa-solid fa-envelope text-warning"></i> Nama Gmail Pelanggan:
                          </span>
                          <div className="customer-tile-content">
                            {displayEmail ? (
                              <strong className="customer-tile-val email-val">{displayEmail}</strong>
                            ) : (
                              <span style={{ color: '#fbbf24', fontSize: '12px', fontStyle: 'italic' }}>
                                Belum tertera (isi di form akun)
                              </span>
                            )}
                            <div className="customer-tile-btns">
                              {displayEmail && (
                                <button
                                  type="button"
                                  className="btn-use-gmail-quick"
                                  onClick={() => {
                                    setFulfillAccount(displayEmail);
                                    showToast('Gmail pelanggan dimasukkan ke kolom akun!', 'fa-bolt', 'success');
                                  }}
                                  title="Masukkan email ini ke kolom formulir Akun"
                                >
                                  <i className="fa-solid fa-arrow-turn-down"></i> Pakai Gmail Ini
                                </button>
                              )}
                              {displayEmail && (
                                <button
                                  type="button"
                                  className="btn-customer-tile-action"
                                  onClick={() => {
                                    navigator.clipboard.writeText(displayEmail);
                                    showToast('Gmail pembeli disalin!', 'fa-copy', 'info');
                                  }}
                                  title="Salin Gmail"
                                >
                                  <i className="fa-solid fa-copy"></i>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* WhatsApp / Telepon */}
                        <div className="customer-tile tile-wa-focus">
                          <span className="customer-tile-label">
                            <i className="fa-brands fa-whatsapp text-success"></i> Nomor Telepon / WA Pelanggan:
                          </span>
                          <div className="customer-tile-content">
                            {displayPhone ? (
                              <strong className="customer-tile-val wa-val">{displayPhone}</strong>
                            ) : (
                              <span style={{ color: '#f87171', fontSize: '12px', fontStyle: 'italic' }}>
                                Belum tertera (isi di kolom WA bawah)
                              </span>
                            )}
                            <div className="customer-tile-btns">
                              {displayPhone && (
                                <a
                                  href={`https://wa.me/${cleanPhoneNumber(displayPhone)}?text=${encodeURIComponent(`Halo kak ${selectedOrderForFulfill.customerName || ''}, pesanan ${selectedOrderForFulfill.productName || ''} di ChaizStore sedang kami proses.`)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="btn-chat-wa-quick"
                                  title="Buka Chat WhatsApp ke nomor pembeli"
                                >
                                  <i className="fa-brands fa-whatsapp"></i> Chat WA
                                </a>
                              )}
                              {displayPhone && (
                                <button
                                  type="button"
                                  className="btn-customer-tile-action"
                                  onClick={() => {
                                    navigator.clipboard.writeText(displayPhone);
                                    showToast('Nomor WhatsApp disalin!', 'fa-copy', 'info');
                                  }}
                                  title="Salin Nomor WhatsApp"
                                >
                                  <i className="fa-solid fa-copy"></i>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Username jika ada */}
                        {selectedOrderForFulfill.customerUsername && selectedOrderForFulfill.customerUsername !== '-' && (
                          <div className="customer-tile">
                            <span className="customer-tile-label">
                              <i className="fa-solid fa-id-badge text-purple"></i> Username:
                            </span>
                            <div className="customer-tile-content" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {selectedOrderForFulfill.customerRobloxAvatar && (
                                <img
                                  src={selectedOrderForFulfill.customerRobloxAvatar}
                                  alt=""
                                  style={{ width: '28px', height: '28px', borderRadius: '50%', border: '1.5px solid #38bdf8', objectFit: 'cover' }}
                                />
                              )}
                              <strong className="customer-tile-val">{selectedOrderForFulfill.customerUsername}</strong>
                              <button
                                type="button"
                                className="btn-customer-tile-action"
                                onClick={() => {
                                  navigator.clipboard.writeText(selectedOrderForFulfill.customerUsername);
                                  showToast('Username disalin!', 'fa-copy', 'info');
                                }}
                                title="Salin Username"
                              >
                                <i className="fa-solid fa-copy"></i>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Mode Selector Tabs: 4 Mode Pengiriman */}
                <div className="fulfill-mode-selector-card">
                  <div className="fulfill-mode-header">
                    <span className="fulfill-mode-title">
                      <i className="fa-solid fa-sliders text-cyan"></i> Pilihan Format Pengiriman:
                    </span>
                    <span className="fulfill-mode-hint">
                      {fulfillMode === 'premium_account' && '🛡️ Mode Akun Premium (Nama Akun, Password, Profil, PIN, Durasi, Garansi)'}
                      {fulfillMode === 'voucher' && '🎟️ Mode Voucer / Key (Code Voucer & Catatan)'}
                      {fulfillMode === 'topup' && '⚡ Mode Top Up (Akun / ID Game, Gmail, Catatan)'}
                      {fulfillMode === 'note_only' && '📝 Mode Catatan Saja (Catatan / Panduan Khusus)'}
                    </span>
                  </div>
                  <div className="fulfill-mode-tab-buttons fulfill-mode-tab-4">
                    <button
                      type="button"
                      className={`btn-mode-tab ${fulfillMode === 'premium_account' ? 'active' : ''}`}
                      onClick={() => setFulfillMode('premium_account')}
                    >
                      <i className="fa-solid fa-user-shield"></i>
                      <span>Akun Premium</span>
                    </button>
                    <button
                      type="button"
                      className={`btn-mode-tab btn-mode-tab-voucher ${fulfillMode === 'voucher' ? 'active' : ''}`}
                      onClick={() => setFulfillMode('voucher')}
                    >
                      <i className="fa-solid fa-ticket"></i>
                      <span>Voucer / Key</span>
                    </button>
                    <button
                      type="button"
                      className={`btn-mode-tab btn-mode-tab-topup ${fulfillMode === 'topup' ? 'active' : ''}`}
                      onClick={() => setFulfillMode('topup')}
                    >
                      <i className="fa-solid fa-bolt"></i>
                      <span>Top Up</span>
                    </button>
                    <button
                      type="button"
                      className={`btn-mode-tab btn-mode-tab-note ${fulfillMode === 'note_only' ? 'active' : ''}`}
                      onClick={() => setFulfillMode('note_only')}
                    >
                      <i className="fa-solid fa-comment-dots"></i>
                      <span>Catatan Saja</span>
                    </button>
                  </div>
                </div>

                {/* 1. MODE: AKUN PREMIUM */}
                {fulfillMode === 'premium_account' && (
                  <div className="fulfill-account-simplified-box">
                    {/* Vault Helper: Check if Gudang has ready accounts for this product */}
                    {(() => {
                      const currentProdName = String(selectedOrderForFulfill.productName || '').toLowerCase();
                      const match = (productsList || []).find((p) => {
                        if (!p || !p.name) return false;
                        const pName = String(p.name).toLowerCase();
                        return currentProdName && (pName.includes(currentProdName) || currentProdName.includes(pName));
                      });
                      if (match && match.accounts && match.accounts.length > 0) {
                        return (
                          <div className="vault-quick-picker-box">
                            <div className="vault-quick-picker-header">
                              <i className="fa-solid fa-vault text-warning"></i>
                              <span>
                                Ditemukan <strong>{match.accounts.length} Akun Siap Pakai</strong> di Gudang ({match.name}):
                              </span>
                            </div>
                            <div className="vault-quick-picker-list">
                              {match.accounts.slice(0, 3).map((acc) => (
                                <button
                                  key={acc.id || acc.email}
                                  type="button"
                                  className="btn-vault-quick-pick"
                                  onClick={() => {
                                    setFulfillAccount(acc.email || '');
                                    setFulfillPassword(acc.password || '');
                                    if (acc.note) setFulfillProfile(acc.note);
                                    showToast(`Akun ${acc.email} berhasil dimasukkan ke form!`, 'fa-vault', 'info');
                                  }}
                                  title="Klik untuk gunakan akun ini"
                                >
                                  <i className="fa-solid fa-paste"></i>
                                  <span>Gunakan: <strong>{acc.email}</strong></span>
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      }
                      return null;
                    })()}

                    <div className="account-mode-banner">
                      <div className="account-banner-header">
                        <i className="fa-solid fa-circle-check text-success account-banner-icon"></i>
                        <div>
                          <strong>Kirim Kredensial Akun Premium</strong>
                          <p>
                            Isi detail kredensial akun pelanggan di bawah. Kolom yang dibiarkan kosong otomatis tidak akan disertakan pada pesan WhatsApp.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 1. NAMA AKUN / GMAIL PENGGUNA */}
                    <div className="admin-form-group account-field-card primary-field-card">
                      <div className="field-card-header">
                        <label htmlFor="fulfillAccount" className="account-field-label">
                          <span className="account-num-badge">1</span>
                          <i className="fa-solid fa-envelope text-cyan"></i>
                          <span>Nama Akun / Gmail Pengguna:</span>
                          <span className="field-required-pill" style={{ background: 'rgba(6, 182, 212, 0.2)', color: '#22d3ee', borderColor: 'rgba(6, 182, 212, 0.3)' }}>
                            Keisi Otomatis
                          </span>
                        </label>
                        {selectedOrderForFulfill.customerEmail && selectedOrderForFulfill.customerEmail !== '-' && (
                          <button
                            type="button"
                            className="btn-use-customer-gmail-inline"
                            onClick={() => {
                              setFulfillAccount(selectedOrderForFulfill.customerEmail);
                              showToast('Gmail pelanggan dimasukkan ke kolom akun!', 'fa-bolt', 'success');
                            }}
                            title="Muat ulang email dari pesanan pembeli"
                          >
                            <i className="fa-solid fa-arrow-turn-down"></i> Muat Ulang Gmail
                          </button>
                        )}
                      </div>
                      <input
                        id="fulfillAccount"
                        type="text"
                        className="admin-text-input account-primary-input"
                        placeholder="contoh: user.pelanggan@gmail.com"
                        value={fulfillAccount}
                        onChange={(e) => setFulfillAccount(e.target.value)}
                        autoFocus
                      />
                      <span className="field-sub-hint">
                        <i className="fa-solid fa-circle-info text-cyan"></i> Terisi otomatis dari email akun pelanggan yang terdaftar. Boleh diedit jika perlu.
                      </span>
                    </div>

                    {/* GRID FIELD MANUAL: PASSWORD, PROFIL, CODE PIN, DURASI, GARANSI */}
                    <div className="fulfill-fields-grid" style={{ marginTop: '14px', marginBottom: '14px' }}>
                      {/* Password */}
                      <div className="admin-form-group">
                        <div className="field-label-with-presets">
                          <label htmlFor="fulfillPassword">
                            <i className="fa-solid fa-lock text-warning"></i> Password:
                          </label>
                          <div className="mini-presets-row">
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => {
                                const randomPass = `Chaiz${Math.floor(1000 + Math.random() * 9000)}!`;
                                setFulfillPassword(randomPass);
                                setShowFulfillPassword(true);
                                showToast(`Password otomatis dibuat: ${randomPass}`, 'fa-key', 'info');
                              }}
                              title="Buat password acak otomatis"
                            >
                              + Acak
                            </button>
                            {fulfillPassword && (
                              <button
                                type="button"
                                className="btn-mini-preset btn-mini-preset-clear"
                                onClick={() => setFulfillPassword('')}
                                title="Kosongkan password"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="password-input-wrapper">
                          <input
                            id="fulfillPassword"
                            type={showFulfillPassword ? 'text' : 'password'}
                            className="admin-text-input"
                            placeholder="Password akun (kosongkan jika tidak ada)"
                            value={fulfillPassword}
                            onChange={(e) => setFulfillPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn-toggle-eye"
                            onClick={() => setShowFulfillPassword(!showFulfillPassword)}
                            title={showFulfillPassword ? 'Sembunyikan password' : 'Lihat password'}
                          >
                            <i className={`fa-solid ${showFulfillPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                          </button>
                        </div>
                      </div>

                      {/* Profil */}
                      <div className="admin-form-group">
                        <div className="field-label-with-presets">
                          <label htmlFor="fulfillProfile">
                            <i className="fa-solid fa-tv text-cyan"></i> Profil / Layar:
                          </label>
                          <div className="mini-presets-row">
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillProfile('Profil 1')}
                            >
                              P1
                            </button>
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillProfile('Profil 2')}
                            >
                              P2
                            </button>
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillProfile('Layar Utama')}
                            >
                              Utama
                            </button>
                          </div>
                        </div>
                        <input
                          id="fulfillProfile"
                          type="text"
                          className="admin-text-input"
                          placeholder="contoh: Profil 1 / Layar A"
                          value={fulfillProfile}
                          onChange={(e) => setFulfillProfile(e.target.value)}
                        />
                      </div>

                      {/* Code PIN */}
                      <div className="admin-form-group">
                        <div className="field-label-with-presets">
                          <label htmlFor="fulfillPin">
                            <i className="fa-solid fa-hashtag text-success"></i> Code PIN:
                          </label>
                          <div className="mini-presets-row">
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillPin('1234')}
                            >
                              1234
                            </button>
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillPin('0000')}
                            >
                              0000
                            </button>
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillPin(String(Math.floor(1000 + Math.random() * 9000)))}
                              title="PIN 4 digit acak"
                            >
                              + Acak
                            </button>
                          </div>
                        </div>
                        <input
                          id="fulfillPin"
                          type="text"
                          className="admin-text-input"
                          placeholder="contoh: 1234 (opsional)"
                          value={fulfillPin}
                          onChange={(e) => setFulfillPin(e.target.value)}
                        />
                      </div>

                      {/* Durasi */}
                      <div className="admin-form-group">
                        <div className="field-label-with-presets">
                          <label htmlFor="fulfillDuration">
                            <i className="fa-solid fa-clock text-cyan"></i> Durasi:
                          </label>
                          <div className="mini-presets-row">
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillDuration('1 Bulan')}
                            >
                              1 Bln
                            </button>
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillDuration('1 Tahun')}
                            >
                              1 Thn
                            </button>
                          </div>
                        </div>
                        <input
                          id="fulfillDuration"
                          type="text"
                          className="admin-text-input"
                          placeholder="contoh: 1 Bulan / 1 Tahun"
                          value={fulfillDuration}
                          onChange={(e) => setFulfillDuration(e.target.value)}
                        />
                      </div>

                      {/* Garansi */}
                      <div className="admin-form-group">
                        <div className="field-label-with-presets">
                          <label htmlFor="fulfillWarranty">
                            <i className="fa-solid fa-shield-halved text-success"></i> Garansi:
                          </label>
                          <div className="mini-presets-row">
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillWarranty('30 Hari')}
                            >
                              30 Hari
                            </button>
                            <button
                              type="button"
                              className="btn-mini-preset"
                              onClick={() => setFulfillWarranty('Full Garansi')}
                            >
                              Full
                            </button>
                          </div>
                        </div>
                        <input
                          id="fulfillWarranty"
                          type="text"
                          className="admin-text-input"
                          placeholder="contoh: 30 Hari / Garansi Penuh"
                          value={fulfillWarranty}
                          onChange={(e) => setFulfillWarranty(e.target.value)}
                        />
                      </div>
                    </div>

                    {/* CATATAN / PANDUAN PENGGUNA (OPSIONAL) */}
                    <div className="admin-form-group account-field-card primary-field-card">
                      <label htmlFor="fulfillAdminNote" className="account-field-label">
                        <i className="fa-solid fa-comment-dots text-warning"></i>
                        <span>Catatan / Panduan Pelanggan (Opsional)</span>
                      </label>
                      <textarea
                        id="fulfillAdminNote"
                        className="admin-text-input fulfill-note-textarea"
                        rows="3"
                        placeholder="Tuliskan catatan panduan atau cara aktivasi akun..."
                        value={fulfillAdminNote}
                        onChange={(e) => setFulfillAdminNote(e.target.value)}
                      ></textarea>

                      {/* Quick Presets for Account */}
                      <div className="fulfill-note-presets">
                        <span className="presets-label">Template Catatan Cepat:</span>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() =>
                            setFulfillAdminNote(
                              `Halo kak ${selectedOrderForFulfill.customerName || ''}, akun Anda sudah aktif dan siap digunakan. Garansi penuh ChaizStore 100%! Selamat menikmati.`
                            )
                          }
                        >
                          + Template Standar
                        </button>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() =>
                            setFulfillAdminNote(
                              `Halo kak ${selectedOrderForFulfill.customerName || ''}, akun Canva Pro sudah aktif langsung di email ${fulfillAccount || selectedOrderForFulfill.customerEmail || 'Anda'}. Silakan buka Canva.com dan cek invite tim. Full garansi 100%! Selamat berkarya!`
                            )
                          }
                        >
                          + Template Canva Pro
                        </button>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() =>
                            setFulfillAdminNote(
                              `Halo kak ${selectedOrderForFulfill.customerName || ''}, undangan YouTube / Spotify Premium sudah dikirim ke email ${fulfillAccount || selectedOrderForFulfill.customerEmail || 'Anda'}. Silakan buka inbox/spam email dan klik Accept Invitation. Garansi resmi ChaizStore aktif!`
                            )
                          }
                        >
                          + Template YouTube / Spotify
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. MODE: VOUCER / SERIAL KEY */}
                {fulfillMode === 'voucher' && (
                  <div className="fulfill-steam-mode-box">
                    <div className="steam-mode-banner">
                      <i className="fa-solid fa-ticket steam-banner-icon" style={{ color: '#f59e0b' }}></i>
                      <div className="steam-banner-text">
                        <strong>Pengiriman Voucer / Serial Key (2 Kolom Khusus)</strong>
                        <p>
                          Cukup isi <strong>1. Code Voucer / Key</strong> dan <strong>2. Catatan / Panduan</strong>. Data kredensial email/password tidak diperlukan.
                        </p>
                      </div>
                    </div>

                    <div className="steam-two-fields-wrapper">
                      {/* 1. Code Key */}
                      <div className="admin-form-group steam-field-card">
                        <div className="field-card-header" style={{ marginBottom: '8px' }}>
                          <label htmlFor="fulfillSteamCode" className="steam-field-label" style={{ margin: 0 }}>
                            <span className="steam-num-badge">1</span>
                            <i className="fa-solid fa-key text-warning"></i>
                            <span>Code Voucer / Serial Key:</span>
                            <span className="field-required-pill">Wajib Diisi</span>
                          </label>
                          <button
                            type="button"
                            className="btn-use-customer-gmail-inline"
                            onClick={() => {
                              const randomKey = `CHZ-${Math.random().toString(36).substring(2, 7).toUpperCase()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
                              setFulfillCode(randomKey);
                              showToast(`Kode key otomatis dibuat: ${randomKey}`, 'fa-ticket', 'info');
                            }}
                            title="Generate kode voucer acak"
                          >
                            <i className="fa-solid fa-wand-magic-sparkles"></i> + Buat Key Acak
                          </button>
                        </div>
                        <input
                          id="fulfillSteamCode"
                          type="text"
                          className="admin-text-input steam-code-input"
                          placeholder="contoh: STEAM-XXXXX-YYYYY-ZZZZZ atau CHAIZ-VOUCHER-8821"
                          value={fulfillCode}
                          onChange={(e) => setFulfillCode(e.target.value)}
                          required
                          autoFocus
                        />
                        <span className="field-sub-hint">
                          Kode Voucer / Key ini akan otomatis disertakan pada pesan WhatsApp & tampil di menu transaksi pembeli.
                        </span>
                      </div>

                      {/* 2. Catatan */}
                      <div className="admin-form-group steam-field-card">
                        <label htmlFor="fulfillSteamNote" className="steam-field-label">
                          <span className="steam-num-badge">2</span>
                          <i className="fa-solid fa-comment-dots text-cyan"></i>
                          <span>Catatan (Instruksi Aktivasi / Pesan Khusus Pembeli)</span>
                        </label>
                        <textarea
                          id="fulfillSteamNote"
                          className="admin-text-input fulfill-note-textarea steam-note-textarea"
                          rows="3"
                          placeholder="Tuliskan catatan cara aktivasi key atau pesan untuk pelanggan..."
                          value={fulfillAdminNote}
                          onChange={(e) => setFulfillAdminNote(e.target.value)}
                        ></textarea>

                        {/* Quick Presets for Steam Key / Voucher */}
                        <div className="fulfill-note-presets">
                          <span className="presets-label">Template Catatan:</span>
                          <button
                            type="button"
                            className="btn-preset-quick btn-preset-steam"
                            onClick={() =>
                              setFulfillAdminNote(
                                'Kode Key Original aktif & bergaransi resmi. Cara Aktivasi: Buka aplikasi/website penyedia -> Masukkan Code Key di atas -> Klik Redeem/Aktivasi. Selamat menikmati!'
                              )
                            }
                          >
                            <i className="fa-solid fa-key"></i> + Template Redeem Key
                          </button>
                          <button
                            type="button"
                            className="btn-preset-quick"
                            onClick={() =>
                              setFulfillAdminNote(
                                'Pesanan Voucer resmi berhasil diproses. Silakan segera aktivasi di akun Anda. Jika ada kendala, hubungi CS ChaizStore. Terima kasih sudah berbelanja!'
                              )
                            }
                          >
                            + Template Sukses
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. MODE: TOP UP GAME / SALDO */}
                {fulfillMode === 'topup' && (
                  <div className="fulfill-topup-mode-box" style={{ background: 'rgba(99, 102, 241, 0.08)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: 'var(--admin-radius-md)', padding: '16px', marginBottom: '16px' }}>
                    <div className="account-mode-banner" style={{ marginBottom: '14px' }}>
                      <div className="account-banner-header">
                        <i className="fa-solid fa-bolt text-warning account-banner-icon"></i>
                        <div>
                          <strong>Pengiriman Layanan Top Up Game / Saldo</strong>
                          <p>
                            Isi detail Akun / User ID Game pemesan dan konfirmasi status pengiriman saldo/diamond ke pelanggan.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 1. Nama Akun / ID Game */}
                    <div className="admin-form-group account-field-card primary-field-card" style={{ marginBottom: '14px' }}>
                      <label htmlFor="fulfillTopupAccount" className="account-field-label">
                        <span className="account-num-badge">1</span>
                        <i className="fa-solid fa-gamepad text-cyan"></i>
                        <span>Nama Akun / Game ID / User ID:</span>
                        <span className="field-required-pill">Wajib Diisi</span>
                      </label>
                      <input
                        id="fulfillTopupAccount"
                        type="text"
                        className="admin-text-input account-primary-input"
                        placeholder="contoh: ID Game 128491823 (Server 2049) atau Username"
                        value={fulfillAccount}
                        onChange={(e) => setFulfillAccount(e.target.value)}
                        autoFocus
                      />
                    </div>

                    {/* 2. Gmail Pemesan */}
                    <div className="admin-form-group account-field-card primary-field-card" style={{ marginBottom: '14px' }}>
                      <label className="account-field-label">
                        <span className="account-num-badge">2</span>
                        <i className="fa-solid fa-envelope text-warning"></i>
                        <span>Nama Gmail Pelanggan (Data Pesanan):</span>
                      </label>
                      <input
                        type="text"
                        className="admin-text-input"
                        value={selectedOrderForFulfill.customerEmail || '-'}
                        readOnly
                        style={{ opacity: 0.8, cursor: 'not-allowed' }}
                      />
                    </div>

                    {/* 3. Catatan Top Up */}
                    <div className="admin-form-group account-field-card primary-field-card">
                      <label htmlFor="fulfillTopupNote" className="account-field-label">
                        <span className="account-num-badge">3</span>
                        <i className="fa-solid fa-comment-dots text-success"></i>
                        <span>Catatan Pengiriman Top Up:</span>
                      </label>
                      <textarea
                        id="fulfillTopupNote"
                        className="admin-text-input fulfill-note-textarea"
                        rows="3"
                        placeholder="Tuliskan catatan konfirmasi top up..."
                        value={fulfillAdminNote}
                        onChange={(e) => setFulfillAdminNote(e.target.value)}
                      ></textarea>

                      <div className="fulfill-note-presets">
                        <span className="presets-label">Template Catatan:</span>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() =>
                            setFulfillAdminNote(
                              `Halo kak ${selectedOrderForFulfill.customerName || ''}, pesanan Top Up ${selectedOrderForFulfill.productName} telah sukses dikirim ke akun ${fulfillAccount || 'Anda'}. Silakan login dan periksa saldo/diamond Anda. Terima kasih!`
                            )
                          }
                        >
                          + Template Top Up Sukses
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. MODE: CATATAN SAJA */}
                {fulfillMode === 'note_only' && (
                  <div className="fulfill-note-mode-box" style={{ background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: 'var(--admin-radius-md)', padding: '16px', marginBottom: '16px' }}>
                    <div className="account-mode-banner" style={{ marginBottom: '14px' }}>
                      <div className="account-banner-header">
                        <i className="fa-solid fa-comment-dots text-emerald account-banner-icon"></i>
                        <div>
                          <strong>Kirim Catatan / Panduan Khusus Saja</strong>
                          <p>
                            Gunakan mode ini jika Anda hanya ingin mengirimkan panduan aktivasi, instruksi undangan, atau pesan konfirmasi tanpa menyertakan password akun baru.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="admin-form-group account-field-card primary-field-card">
                      <label htmlFor="fulfillNoteOnly" className="account-field-label">
                        <i className="fa-solid fa-pen-to-square text-cyan"></i>
                        <span>Isi Catatan / Panduan untuk Pelanggan:</span>
                        <span className="field-required-pill">Wajib Diisi</span>
                      </label>
                      <textarea
                        id="fulfillNoteOnly"
                        className="admin-text-input fulfill-note-textarea"
                        rows="4"
                        placeholder="Tuliskan catatan, link undangan, atau panduan aktivasi untuk pelanggan..."
                        value={fulfillAdminNote}
                        onChange={(e) => setFulfillAdminNote(e.target.value)}
                        autoFocus
                        required
                      ></textarea>

                      <div className="fulfill-note-presets">
                        <span className="presets-label">Template Cepat:</span>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() =>
                            setFulfillAdminNote(
                              `Halo kak ${selectedOrderForFulfill.customerName || ''}, pesanan Anda untuk ${selectedOrderForFulfill.productName} telah selesai kami proses. Silakan ikuti instruksi yang telah kami siapkan. Jika ada kendala, hubungi CS kami. Terima kasih!`
                            )
                          }
                        >
                          + Template Selesai
                        </button>
                        <button
                          type="button"
                          className="btn-preset-quick"
                          onClick={() =>
                            setFulfillAdminNote(
                              `Halo kak ${selectedOrderForFulfill.customerName || ''}, undangan membership/family ${selectedOrderForFulfill.productName} telah dikirim ke email ${selectedOrderForFulfill.customerEmail || 'Anda'}. Silakan cek inbox/spam email dan klik Terima Undangan. Full garansi aktif!`
                            )
                          }
                        >
                          + Template Undangan Email
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 5. FITUR UNGGAH FOTO BUKTI PENGIRIMAN DARI ADMIN (OPSIONAL) */}
                <div
                  className="admin-form-group account-field-card primary-field-card"
                  style={{
                    background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(16, 185, 129, 0.08) 100%)',
                    border: '1.5px dashed rgba(56, 189, 248, 0.45)',
                    borderRadius: 'var(--admin-radius-md)',
                    padding: '16px',
                    marginBottom: '16px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                    <label className="account-field-label" style={{ margin: 0, color: 'var(--dash-text, #ffffff)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <i className="fa-solid fa-camera-retro text-cyan" style={{ fontSize: '15px' }}></i>
                      <span>Unggah Foto Bukti / Screenshot Pengiriman (Opsional):</span>
                    </label>
                    <span style={{ fontSize: '11px', color: 'var(--dash-sky, #38bdf8)', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid rgba(56, 189, 248, 0.3)', padding: '2px 8px', borderRadius: '6px', fontWeight: 600 }}>
                      Otomatis Terkirim ke Pelanggan
                    </span>
                  </div>

                  {fulfillProofPhoto ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        background: 'var(--dash-surface-subtle, rgba(15, 23, 42, 0.85))',
                        border: '1px solid rgba(16, 185, 129, 0.45)',
                        borderRadius: '10px',
                        padding: '12px 14px'
                      }}
                    >
                      <img
                        src={fulfillProofPhoto.dataUrl}
                        alt="Preview Bukti Admin"
                        style={{
                          width: '64px',
                          height: '64px',
                          borderRadius: '8px',
                          objectFit: 'cover',
                          border: '2px solid #10b981',
                          boxShadow: '0 0 10px rgba(16, 185, 129, 0.35)',
                          flexShrink: 0
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ color: 'var(--dash-text, #ffffff)', fontSize: '13px', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {fulfillProofPhoto.name}
                        </strong>
                        <div style={{ fontSize: '11.5px', color: 'var(--dash-emerald, #34d399)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <i className="fa-solid fa-circle-check"></i>
                          <span>Foto berhasil diunggah ({fulfillProofPhoto.size})</span>
                        </div>
                        <small style={{ color: 'var(--dash-text-muted, #94a3b8)', fontSize: '11px' }}>
                          Foto ini akan tampil di menu rincian transaksi pembeli.
                        </small>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFulfillProofPhoto(null);
                          if (fulfillFileInputRef.current) fulfillFileInputRef.current.value = '';
                        }}
                        style={{
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid rgba(239, 68, 68, 0.35)',
                          color: '#f87171',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          fontSize: '12px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}
                        title="Hapus foto bukti ini"
                      >
                        <i className="fa-solid fa-trash-can"></i> Hapus
                      </button>
                    </div>
                  ) : (
                    <div>
                      <input
                        type="file"
                        accept="image/*"
                        ref={fulfillFileInputRef}
                        style={{ display: 'none' }}
                        onChange={handleAdminProofChange}
                      />
                      <button
                        type="button"
                        onClick={() => fulfillFileInputRef.current?.click()}
                        style={{
                          width: '100%',
                          padding: '14px',
                          borderRadius: '10px',
                          border: '1.5px dashed rgba(56, 189, 248, 0.45)',
                          background: 'rgba(56, 189, 248, 0.08)',
                          color: '#38bdf8',
                          fontWeight: 600,
                          fontSize: '13px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '10px',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        <i className="fa-solid fa-cloud-arrow-up" style={{ fontSize: '17px' }}></i>
                        <span>Klik untuk Unggah Foto Bukti / Screenshot Selesai (JPG / PNG)</span>
                      </button>
                      <span style={{ display: 'block', fontSize: '11.5px', color: '#94a3b8', marginTop: '6px' }}>
                        💡 Tidak wajib diisi. Jika diunggah, foto bukti akan otomatis dikirim dan bisa dilihat oleh pembeli.
                      </span>
                    </div>
                  )}
                </div>

                {/* FITUR KIRIM LEWAT WHATSAPP (TAMPIL DI SEMUA MODE PENGIRIMAN) */}
                <div className="fulfill-whatsapp-box">
                  <div className="fulfill-wa-header">
                    <div className="fulfill-wa-header-left">
                      <div className="fulfill-wa-icon">
                        <i className="fa-brands fa-whatsapp"></i>
                      </div>
                      <div>
                        <div className="fulfill-wa-title">Fitur Kirim Lewat WhatsApp</div>
                        <span className="fulfill-wa-badge">
                          <i className="fa-solid fa-bolt"></i> Auto-Generate Format Chat
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-preset-quick"
                      style={{ margin: 0, padding: '4px 10px', fontSize: '11px' }}
                      onClick={handleCopyWaText}
                      title="Salin isi pesan ke clipboard"
                    >
                      <i className={`fa-solid ${copyWaSuccess ? 'fa-check text-success' : 'fa-copy'}`}></i>
                      <span>{copyWaSuccess ? 'Tersalin!' : 'Salin Teks WA'}</span>
                    </button>
                  </div>

                  {/* Input Nomor WhatsApp Pelanggan */}
                  <div className="fulfill-wa-phone-row">
                    <div>
                      <label style={{ fontSize: '12px', color: '#94a3b8', display: 'block', marginBottom: '4px' }}>
                        <i className="fa-brands fa-whatsapp text-success" style={{ marginRight: '6px' }}></i>
                        Nomor WhatsApp Pelanggan (Tujuan Chat):
                      </label>
                      <div className="fulfill-wa-phone-input-wrap">
                        <i className="fa-brands fa-whatsapp fulfill-wa-phone-icon"></i>
                        <input
                          type="tel"
                          className="admin-text-input fulfill-wa-phone-input"
                          placeholder="contoh: 08123456789 atau 628123456789"
                          value={fulfillCustomerPhone}
                          onChange={(e) => setFulfillCustomerPhone(e.target.value)}
                        />
                      </div>
                    </div>
                    <div style={{ paddingTop: '18px' }}>
                      {selectedOrderForFulfill.customerPhone && (
                        <button
                          type="button"
                          className="btn-preset-quick"
                          style={{ margin: 0, padding: '8px 12px', fontSize: '12px' }}
                          onClick={() => {
                            setFulfillCustomerPhone(selectedOrderForFulfill.customerPhone);
                            showToast('Nomor HP dari pesanan dimuat ulang!', 'fa-phone', 'info');
                          }}
                          title="Gunakan nomor dari data pesanan"
                        >
                          <i className="fa-solid fa-rotate-left"></i> Reset Nomor
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Live Preview Box */}
                  {(() => {
                    const previewMeta = buildCurrentReceiptMeta(selectedOrderForFulfill);
                    const previewImgSrc = buildInvoiceReceiptSvgDataUrl(previewMeta, invoiceLogoDataUrl);
                    const previewNotaCaption = buildCurrentWebNotaCaption(selectedOrderForFulfill);
                    const previewAccountMsg = buildCurrentAccountOnlyWaMessage(selectedOrderForFulfill);
                    return (
                      <div className="fulfill-wa-preview-card">
                        <div className="fulfill-wa-preview-header">
                          <span className="fulfill-wa-preview-badge">
                            <i className="fa-solid fa-eye"></i> Live Preview Foto Nota &amp; Pesan WA
                          </span>
                          <span style={{ fontSize: '11px', color: '#64748b' }}>
                            Nota bebas akun • Hanya Gmail &amp; No. HP pelanggan
                          </span>
                        </div>

                        <div className="fulfill-invoice-preview-box">
                          <div className="fulfill-invoice-preview-topbar">
                            <span>
                              <i className="fa-solid fa-file-invoice"></i> Surat Nota Resmi (Tanpa Akun)
                            </span>
                            <button
                              type="button"
                              className="btn-download-invoice-png"
                              onClick={() => handleDownloadInvoicePng(previewMeta)}
                              title="Unduh gambar Surat Nota (PNG) untuk kirim manual"
                            >
                              <i className="fa-solid fa-download"></i> Unduh Foto Nota
                            </button>
                          </div>
                          <img
                            src={previewImgSrc}
                            alt="Preview Surat Nota Resmi UMKM JB Chaizstore"
                            className="fulfill-invoice-preview-img"
                          />
                        </div>

                        <div className="fulfill-wa-caption-label">
                          <i className="fa-solid fa-receipt"></i> Caption Nota WA (Proses di Web Saja / Nota Terpisah)
                        </div>
                        <div className="fulfill-wa-preview-bubble">
                          {renderFormattedWaPreview(previewNotaCaption)}
                        </div>

                        <div className="fulfill-wa-caption-label" style={{ marginTop: '10px' }}>
                          <i className="fa-solid fa-key"></i> Pesan Akun WA #1 (Hanya Terkirim Jika Klik Kirim Lewat WhatsApp)
                        </div>
                        <div className="fulfill-wa-preview-bubble">
                          {renderFormattedWaPreview(previewAccountMsg)}
                        </div>

                        <div className="fulfill-wa-rule-notice">
                          <i className="fa-solid fa-circle-check" style={{ marginTop: '2px' }}></i>
                          <span>
                            <strong>Aturan Pisah Akun &amp; Nota:</strong> Saat memilih <em>Proses di Web Saja</em> (atau Instant Web), akun dikirim lewat website sehingga WhatsApp <strong>hanya menerima Foto Nota + Gmail &amp; No. HP pelanggan</strong>. Saat memilih <em>Kirim Pesanan ke WhatsApp Pelanggan</em>, Bot mengirim <strong>Pesan Akun dulu</strong> lalu menyusul <strong>Foto Nota</strong>.
                          </span>
                        </div>

                    {/* TOMBOL UTAMA: LANGSUNG KIRIM KE WA PELANGGAN */}
                    <div className="fulfill-wa-direct-action-card">
                      <button
                        type="button"
                        className="btn-fulfill-submit-whatsapp btn-fulfill-giant-wa"
                        disabled={isFulfilling}
                        onClick={(e) => handleFulfillSubmit(e, true)}
                        title="Simpan pesanan selesai & langsung buka chat WhatsApp ke nomor pelanggan"
                      >
                        <i className={`fa-brands ${isFulfilling ? 'fa-spinner fa-spin' : 'fa-whatsapp'} giant-wa-icon`}></i>
                        <div className="giant-wa-text-wrap">
                          <span className="giant-wa-title">
                            {isFulfilling ? 'Sedang Memproses...' : 'Kirim Pesanan ke WhatsApp Pelanggan'}
                          </span>
                          <span className="giant-wa-sub">
                            {fulfillCustomerPhone || selectedOrderForFulfill.customerPhone
                              ? `Tujuan Chat: ${cleanPhoneNumber(fulfillCustomerPhone || selectedOrderForFulfill.customerPhone)} • Kredensial & catatan otomatis masuk`
                              : 'Klik untuk masukkan nomor WA & kirim langsung'}
                          </span>
                        </div>
                        <i className="fa-solid fa-paper-plane giant-wa-arrow"></i>
                      </button>
                    </div>
                  </div>
                    );
                  })()}
                </div>
              </div>

              <div className="admin-modal-footer" style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setSelectedOrderForFulfill(null)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn-modal-save btn-fulfill-secondary-save"
                  disabled={isFulfilling}
                  onClick={(e) => handleFulfillSubmit(e, false)}
                  title="Simpan status pesanan selesai ke database saja tanpa membuka WhatsApp"
                >
                  <i className={`fa-solid ${isFulfilling ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
                  <span>Proses di Web Saja</span>
                </button>
                <button
                  type="button"
                  className="btn-modal-save btn-fulfill-submit-whatsapp"
                  disabled={isFulfilling}
                  onClick={(e) => handleFulfillSubmit(e, true)}
                  title="Simpan pesanan selesai dan langsung buka chat WhatsApp ke nomor pelanggan"
                >
                  <i className={`fa-brands ${isFulfilling ? 'fa-spinner fa-spin' : 'fa-whatsapp'}`}></i>
                  <span>Kirim Pesanan Lewat WhatsApp</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: BUKTI KIRIMAN / TRANSFER PEMBAYARAN PEMBELI
          =================================================================== */}
      {/* ===================================================================
          MODAL: BUKTI KIRIMAN / TRANSFER PEMBAYARAN PEMBELI
          =================================================================== */}
      {selectedOrderProof && (
        <div
          className="admin-modal-backdrop proof-modal-backdrop"
          onClick={() => {
            setSelectedOrderProof(null);
            setProofImgError(false);
          }}
        >
          <div className="admin-modal-box modal-box-proof" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div className="modal-title-wrap">
                <i className="fa-solid fa-receipt text-cyan"></i>
                <div>
                  <h3>Bukti Kiriman Pembayaran: #{selectedOrderProof.id}</h3>
                  <span className="modal-subtitle-text">
                    Pemesan: <strong>{selectedOrderProof.customerName}</strong> ({selectedOrderProof.customerPhone || selectedOrderProof.customerEmail}) • {selectedOrderProof.productName}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => {
                  setSelectedOrderProof(null);
                  setProofImgError(false);
                }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="admin-modal-body">
              {/* Timer & Expiry Alert Notice */}
              <div className="proof-timer-card">
                <div className="proof-timer-icon">
                  <i className="fa-solid fa-hourglass-half"></i>
                </div>
                <div className="proof-timer-info">
                  <strong>Masa Simpan Foto Bukti: 2 Hari (48 Jam)</strong>
                  <p>
                    Foto bukti pembayaran ini diunggah pada <strong>{new Date(selectedOrderProof.proofUploadedAt || selectedOrderProof.createdAt).toLocaleString('id-ID')} WIB</strong>.
                    Sesuai ketentuan, file foto ini <strong>akan otomatis terhapus dalam waktu 2 hari</strong> sejak dikirim untuk menjaga kebersihan sistem dan privasi pelanggan.
                  </p>
                  <div className="proof-timer-countdown">
                    <i className="fa-regular fa-clock text-warning"></i>
                    <span>Status Waktu: <strong className="text-warning">{getProofTimeRemaining(selectedOrderProof).text}</strong></span>
                  </div>
                </div>
              </div>

              {/* Bukti QRIS Gateway Otomatis / Saldo Dompet / Foto Display Container */}
              {selectedOrderProof.isGatewayPaid || selectedOrderProof.proofUrl === 'GATEWAY_SUCCESS' || selectedOrderProof.proofUrl === 'CHAIZPAY_SETTLED' || selectedOrderProof.proofUrl === 'JANSPAYMENT_SETTLED' || selectedOrderProof.proofUrl === 'DOMPET_SETTLED' || selectedOrderProof.paymentStatus === 'Lunas' || (selectedOrderProof.paymentMethod && (selectedOrderProof.paymentMethod.includes('Gateway') || selectedOrderProof.paymentMethod.includes('Dompet'))) ? (
                <div className="gateway-proof-card">
                  <div className="gateway-proof-badge-header">
                    <div className="gateway-shield-icon">
                      <i className="fa-solid fa-circle-check"></i>
                    </div>
                    <div>
                      <h4 className="gateway-proof-title">PEMBAYARAN SUKSES & TERVERIFIKASI OTOMATIS</h4>
                      <p className="gateway-proof-subtitle">
                        {selectedOrderProof.proofUrl === 'DOMPET_SETTLED' || String(selectedOrderProof.paymentMethod || '').includes('Dompet')
                          ? 'Saldo Dompet ChaizStore • Terpotong Otomatis'
                          : 'QRIS Real Payment Gateway • Sistem Deteksi Realtime'}
                      </p>
                    </div>
                  </div>

                  <div className="gateway-receipt-grid">
                    <div className="receipt-col">
                      <span className="receipt-label">Status Pembayaran:</span>
                      <strong className="receipt-val text-emerald">
                        <i className="fa-solid fa-check-double"></i>{' '}
                        {selectedOrderProof.proofUrl === 'DOMPET_SETTLED' || String(selectedOrderProof.paymentMethod || '').includes('Dompet')
                          ? 'LUNAS (Saldo Dompet)'
                          : 'LUNAS (Verified by Gateway)'}
                      </strong>
                    </div>
                    <div className="receipt-col">
                      <span className="receipt-label">Total Dana Diterima:</span>
                      <strong className="receipt-val text-yellow" style={{ fontSize: '1.15rem' }}>
                        {formatRupiah(selectedOrderProof.total)}
                      </strong>
                    </div>
                    <div className="receipt-col">
                      <span className="receipt-label">Gateway Client Key:</span>
                      <span className="receipt-val receipt-code">
                        {selectedOrderProof.gatewayKey || 'js_c2ae56533ce1a2da9470e1e5916bd8cc67c732718d7b9c43'}
                      </span>
                    </div>
                    <div className="receipt-col">
                      <span className="receipt-label">Metode Pembayaran:</span>
                      <span className="receipt-val">
                        <i className="fa-solid fa-qrcode text-emerald"></i> {selectedOrderProof.paymentMethod || 'QRIS Payment Gateway Otomatis'}
                      </span>
                    </div>
                    <div className="receipt-col">
                      <span className="receipt-label">Merchant NMID:</span>
                      <span className="receipt-val">ID1026479345864 &bull; CHAIZSTORE</span>
                    </div>
                    <div className="receipt-col">
                      <span className="receipt-label">ID Pesanan:</span>
                      <span className="receipt-val">{selectedOrderProof.id}</span>
                    </div>
                  </div>

                  <div className="gateway-admin-note-box">
                    <i className="fa-solid fa-circle-info text-cyan"></i>
                    <div>
                      <strong>Instruksi Admin (Bebas Periksa Bukti Fisik):</strong>
                      <p>
                        Pembayaran pesanan ini telah otomatis lunas dan terverifikasi masuk ke sistem gateway tanpa perlu bukti foto screenshot. Admin tinggal klik tombol <strong>"Lanjut Proses & Kirim Akun"</strong> di bawah untuk langsung mengirimkan pesanan ke pelanggan!
                      </p>
                    </div>
                  </div>
                </div>
              ) : selectedOrderProof.proofUrl && !proofImgError ? (
                <div className="proof-photo-wrapper">
                  <div className="proof-photo-meta-bar">
                    <span className="proof-filename">
                      <i className="fa-solid fa-file-image text-cyan"></i> {selectedOrderProof.proofFileName || 'Bukti_Transfer.png'}
                    </span>
                    {selectedOrderProof.proofSize && (
                      <span className="proof-filesize">Ukuran: {selectedOrderProof.proofSize}</span>
                    )}
                    <a
                      href={selectedOrderProof.proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-open-original"
                      title="Buka gambar di tab baru"
                    >
                      <i className="fa-solid fa-arrow-up-right-from-square"></i> Buka Full ↗
                    </a>
                  </div>

                  <div className="proof-image-display">
                    <img
                      src={selectedOrderProof.proofUrl}
                      alt={`Bukti Transfer ${selectedOrderProof.customerName}`}
                      className="proof-img-element"
                      onError={() => setProofImgError(true)}
                    />
                  </div>
                </div>
              ) : proofImgError ? (
                <div className="proof-image-error-card">
                  <i className="fa-solid fa-triangle-exclamation text-warning"></i>
                  <div>
                    <h4>Foto Bukti Tidak Dapat Ditampilkan</h4>
                    <p>
                      File gambar bukti transfer pesanan ini mungkin merupakan URL eksternal lama yang sudah kedaluwarsa atau diblokir oleh jaringan.
                    </p>
                    {selectedOrderProof.proofUrl && (
                      <a
                        href={selectedOrderProof.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-open-fallback-link"
                      >
                        <i className="fa-solid fa-arrow-up-right-from-square"></i> Buka Link Foto di Tab Baru
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="proof-deleted-alert">
                  <i className="fa-solid fa-circle-exclamation text-danger"></i>
                  <div>
                    <strong>Foto Bukti Telah Dihapus / Tidak Tersedia</strong>
                    <p>{selectedOrderProof.proofDeletedReason || 'Foto bukti sudah kedaluwarsa setelah 2 hari atau dihapus oleh Admin.'}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="admin-modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                {selectedOrderProof.proofUrl && (
                  <button
                    type="button"
                    className="btn-admin-delete-proof"
                    onClick={() => handleDeleteProof(selectedOrderProof.id)}
                    title="Hapus foto bukti pembayaran ini sekarang dari database"
                  >
                    <i className="fa-solid fa-trash-can"></i>
                    <span>Hapus Foto Bukti Sekarang</span>
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => {
                    setSelectedOrderProof(null);
                    setProofImgError(false);
                  }}
                >
                  Tutup
                </button>
                <button
                  type="button"
                  className="btn-modal-save"
                  onClick={() => {
                    const target = selectedOrderProof;
                    setSelectedOrderProof(null);
                    setProofImgError(false);
                    handleOpenFulfillModal(target);
                  }}
                >
                  <i className="fa-solid fa-paper-plane"></i>
                  <span>Lanjut Proses & Kirim Akun</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          MODAL: DETAIL RINCIAN VOUCHER PESANAN (MENU 4)
          =================================================================== */}
      {selectedOrderVoucher && (() => {
        const vInfo = parseOrderVoucherInfo(selectedOrderVoucher);
        const displayTotal = (vInfo.hasVoucher && !selectedOrderVoucher.voucherCode && (Number(selectedOrderVoucher.total) === 0 || Number(selectedOrderVoucher.price) === 35000))
          ? 30000
          : Number(selectedOrderVoucher.total !== undefined && selectedOrderVoucher.total !== null ? selectedOrderVoucher.total : (selectedOrderVoucher.price || 0));

        return (
          <div className="admin-modal-backdrop" onClick={() => setSelectedOrderVoucher(null)}>
            <div className="admin-modal-box modal-voucher-card-box" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header">
                <div className="modal-title-wrap">
                  <i className="fa-solid fa-ticket text-cyan"></i>
                  <h3>Rincian Voucher Digunakan</h3>
                </div>
                <button
                  type="button"
                  className="admin-modal-close"
                  onClick={() => setSelectedOrderVoucher(null)}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="admin-modal-body">
                <div className="voucher-display-banner">
                  <div className="voucher-display-icon">
                    <i className="fa-solid fa-gift"></i>
                  </div>
                  <div className="voucher-display-info">
                    <span className="voucher-display-tag">Voucher Promo Terpakai</span>
                    <h3 className="voucher-display-code">{vInfo.code}</h3>
                    <p className="voucher-display-name">{vInfo.name}</p>
                  </div>
                </div>

                <div className="modal-detail-rows mt-3">
                  <div className="detail-row">
                    <span><i className="fa-solid fa-barcode text-cyan"></i> Kode Voucher</span>
                    <strong className="text-cyan font-mono" style={{ fontSize: '1.05rem', letterSpacing: '1px' }}>
                      {vInfo.code}
                    </strong>
                  </div>
                  <div className="detail-row">
                    <span><i className="fa-solid fa-tags text-emerald"></i> Potongan Harga Diskon</span>
                    <strong className="text-emerald" style={{ fontSize: '1.05rem' }}>
                      Rp {Number(vInfo.discountAmount).toLocaleString('id-ID')}
                    </strong>
                  </div>
                  <div className="detail-row">
                    <span><i className="fa-solid fa-circle-info text-warning"></i> Keterangan Voucher</span>
                    <span className="text-light" style={{ lineHeight: '1.4' }}>
                      {vInfo.description}
                    </span>
                  </div>
                  <div className="detail-row">
                    <span><i className="fa-solid fa-box text-cyan"></i> Produk Pesanan</span>
                    <strong>{selectedOrderVoucher.productName} ({selectedOrderVoucher.productDuration || 'Reguler'})</strong>
                  </div>
                  <div className="detail-row">
                    <span><i className="fa-solid fa-user text-muted"></i> Pembeli</span>
                    <span>{selectedOrderVoucher.customerName || selectedOrderVoucher.customerEmail || 'Pelanggan'}</span>
                  </div>
                  <div className="detail-row">
                    <span><i className="fa-solid fa-receipt text-warning"></i> Total Tagihan Pesanan</span>
                    <strong className="text-warning" style={{ fontSize: '1.1rem' }}>
                      Rp {displayTotal.toLocaleString('id-ID')}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="admin-modal-footer" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setSelectedOrderVoucher(null)}
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Dropdown Popover Titik Tiga Aksi Pesanan */}
      {orderMoreMenu?.order && (() => {
        const mOrder = orderMoreMenu.order;
        const alreadyRefunded = Boolean(mOrder.refunded || Number(mOrder.refundAmount) > 0);
        const orderAmt = Number(mOrder.total ?? mOrder.price ?? 0) || 0;
        return (
          <div
            className="admin-order-more-popover"
            style={{ top: `${orderMoreMenu.top}px`, left: `${orderMoreMenu.left}px` }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-order-more-head">
              <strong>#{mOrder.id}</strong>
              <span>{mOrder.customerName || 'Pelanggan'}</span>
            </div>

            {alreadyRefunded ? (
              <div className="admin-order-more-done-chip">
                <i className="fa-solid fa-circle-check"></i>
                <div>
                  <strong>Sudah Di-Refund</strong>
                  <small>
                    Rp {Number(mOrder.refundAmount || orderAmt).toLocaleString('id-ID')} ({mOrder.refundMethod === 'manual' ? 'Manual' : 'Dompet'})
                  </small>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="admin-order-more-item is-refund"
                onClick={() => handleOpenRefundModal(mOrder)}
              >
                <i className="fa-solid fa-rotate-left"></i>
                <div>
                  <strong>Refund Dana Pesanan</strong>
                  <small>Kembalikan Rp {orderAmt.toLocaleString('id-ID')} ke Pembeli</small>
                </div>
              </button>
            )}

            <button
              type="button"
              className="admin-order-more-item"
              onClick={() => handleOpenInspectCustomerAccount(mOrder)}
            >
              <i className="fa-solid fa-id-card-clip text-cyan"></i>
              <div>
                <strong>Cek Akun Pembeli</strong>
                <small>Saldo Dompet, Verifikasi &amp; Riwayat Order</small>
              </div>
            </button>

            <div className="admin-order-more-divider"></div>

            <button
              type="button"
              className="admin-order-more-item"
              onClick={() => {
                setSelectedChatOrderId(mOrder.id);
                setOrderMoreMenu(null);
                selectAdminTab('chat');
              }}
            >
              <i className="fa-solid fa-comments text-success"></i>
              <div>
                <strong>Buka Chat Pelanggan</strong>
                <small>Balas obrolan transaksi #{mOrder.id}</small>
              </div>
            </button>

            {(mOrder.proofUrl || mOrder.proofImage || mOrder.adminProofUrl) && (
              <button
                type="button"
                className="admin-order-more-item"
                onClick={() => {
                  setOrderMoreMenu(null);
                  if (mOrder.proofUrl || mOrder.proofImage) {
                    setProofImgError(false);
                    setSelectedOrderProof(mOrder);
                  } else if (mOrder.adminProofUrl) {
                    window.open(mOrder.adminProofUrl, '_blank');
                  }
                }}
              >
                <i className="fa-solid fa-image text-amber"></i>
                <div>
                  <strong>Lihat Bukti Pembayaran</strong>
                  <small>Periksa foto mutasi / kiriman</small>
                </div>
              </button>
            )}

            {mOrder.status !== 'rejected' && (
              <button
                type="button"
                className="admin-order-more-item is-danger"
                onClick={() => {
                  setOrderMoreMenu(null);
                  handleQuickRejectOrder(mOrder);
                }}
              >
                <i className="fa-solid fa-circle-xmark"></i>
                <div>
                  <strong>Tolak Pesanan Ini</strong>
                  <small>Ubah status menjadi Ditolak terlebih dulu</small>
                </div>
              </button>
            )}
          </div>
        );
      })()}

      {/* Modal Refund Dana Pesanan */}
      {refundTargetOrder?.order && (() => {
        const { order, matchedUser, defaultTotal, hasLinkedAccount } = refundTargetOrder;
        const cleanNumeric = Math.max(0, Math.floor(Number(String(refundAmountInput || '').replace(/[^0-9]/g, '')) || 0));
        return (
          <div className="admin-modal-backdrop" onClick={() => !isProcessingRefund && setRefundTargetOrder(null)}>
            <div className="admin-modal-box" style={{ maxWidth: '540px' }} onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header">
                <div className="modal-title-wrap">
                  <i className="fa-solid fa-rotate-left text-emerald"></i>
                  <h3>Refund Dana Pesanan</h3>
                </div>
                <button
                  type="button"
                  className="btn-modal-close"
                  onClick={() => !isProcessingRefund && setRefundTargetOrder(null)}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <form onSubmit={handleSubmitOrderRefund}>
                <div className="admin-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div className="admin-refund-summary-box">
                    <div className="admin-refund-summary-row">
                      <span>No. Pesanan</span>
                      <strong>#{order.id}</strong>
                    </div>
                    <div className="admin-refund-summary-row">
                      <span>Produk</span>
                      <strong>{order.productName || '-'}</strong>
                    </div>
                    <div className="admin-refund-summary-row">
                      <span>Pembeli</span>
                      <strong>
                        {order.customerName || 'Pelanggan'}
                        {(matchedUser?.username || order.customerUsername) ? ` (@${matchedUser?.username || order.customerUsername})` : ''}
                      </strong>
                    </div>
                    <div className="admin-refund-summary-row">
                      <span>Email / Dompet Saat Ini</span>
                      <strong>
                        {matchedUser?.email || (order.customerEmail && order.customerEmail !== '-' ? order.customerEmail : 'Tamu / Tanpa Email')}{' '}
                        {matchedUser ? `• Rp ${Number(matchedUser.chaizMoney || 0).toLocaleString('id-ID')}` : ''}
                      </strong>
                    </div>
                    <div className="admin-refund-summary-row">
                      <span>Total Pesanan</span>
                      <strong className="text-amber">Rp {defaultTotal.toLocaleString('id-ID')}</strong>
                    </div>
                  </div>

                  <div>
                    <label className="admin-refund-field-label">Pilih Metode Pengembalian Dana (Refund)</label>
                    <div className="admin-refund-method-grid">
                      <button
                        type="button"
                        disabled={!hasLinkedAccount}
                        className={`admin-refund-method-card ${refundMethodChoice === 'dompet' ? 'active' : ''}`}
                        onClick={() => hasLinkedAccount && setRefundMethodChoice('dompet')}
                      >
                        <div className="method-head">
                          <i className="fa-solid fa-wallet"></i>
                          <strong>Otomatis ke Dompet Web</strong>
                        </div>
                        <small>
                          {hasLinkedAccount
                            ? 'Saldo Dompet ChaizStore pembeli langsung bertambah otomatis & tercatat di mutasi deposit.'
                            : 'Tidak tersedia (pesanan tamu tanpa ID/Email akun terdaftar).'}
                        </small>
                      </button>

                      <button
                        type="button"
                        className={`admin-refund-method-card ${refundMethodChoice === 'manual' ? 'active' : ''}`}
                        onClick={() => setRefundMethodChoice('manual')}
                      >
                        <div className="method-head">
                          <i className="fa-solid fa-money-bill-transfer"></i>
                          <strong>Refund Manual / Transfer</strong>
                        </div>
                        <small>
                          Admin transfer manual ke DANA / QRIS / Rekening pembeli, lalu tandai status pesanan Sudah Di-Refund.
                        </small>
                      </button>
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label className="admin-refund-field-label" style={{ marginBottom: 0 }}>
                        Nominal Dana Refund (Rp)
                      </label>
                      {defaultTotal > 0 && (
                        <button
                          type="button"
                          className="admin-refund-quick-pill"
                          onClick={() => setRefundAmountInput(String(defaultTotal))}
                        >
                          100% Penuh (Rp {defaultTotal.toLocaleString('id-ID')})
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min="1"
                      className="admin-search-input"
                      style={{ width: '100%', paddingLeft: '14px' }}
                      placeholder="Contoh: 25000"
                      value={refundAmountInput}
                      onChange={(e) => setRefundAmountInput(e.target.value)}
                      required
                    />
                    {cleanNumeric > 0 && (
                      <small style={{ color: '#34d399', display: 'block', marginTop: '5px', fontWeight: 600 }}>
                        Pratinjau nominal dikembalikan: Rp {cleanNumeric.toLocaleString('id-ID')}
                      </small>
                    )}
                  </div>

                  <div>
                    <label className="admin-refund-field-label">Catatan Refund untuk Pembeli</label>
                    <textarea
                      rows={3}
                      className="admin-search-input"
                      style={{ width: '100%', paddingLeft: '14px', paddingTop: '10px', resize: 'vertical' }}
                      placeholder="Tulis alasan atau nomor referensi transfer refund..."
                      value={refundNoteInput}
                      onChange={(e) => setRefundNoteInput(e.target.value)}
                    />
                  </div>
                </div>

                <div className="admin-modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button
                    type="button"
                    className="btn-modal-cancel"
                    disabled={isProcessingRefund}
                    onClick={() => setRefundTargetOrder(null)}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="btn-modal-save"
                    disabled={isProcessingRefund || cleanNumeric <= 0}
                    style={{ background: 'linear-gradient(135deg, #059669, #10b981)', color: '#fff', border: 'none' }}
                  >
                    <i className={`fa-solid ${isProcessingRefund ? 'fa-spinner fa-spin' : 'fa-rotate-left'}`}></i>{' '}
                    <span>{isProcessingRefund ? 'Memproses Refund...' : `Proses Refund Rp ${cleanNumeric.toLocaleString('id-ID')}`}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Modal Cek Akun Pembeli dari Pesanan */}
      {inspectedCustomerAccount?.order && (() => {
        const { order, matchedUser, sellerStore, customerOrders, stats } = inspectedCustomerAccount;
        const badgeInfo = getAccountVerificationBadgeInfo(matchedUser || {
          name: order.customerName,
          email: order.customerEmail,
          username: order.customerUsername
        });
        const banState = matchedUser ? isUserBanned(matchedUser) : { isBanned: false };
        const userOnline = matchedUser ? isUserOnline(matchedUser) : false;
        const displayEmail =
          matchedUser?.email || (order.customerEmail && order.customerEmail !== '-' ? order.customerEmail : 'Tidak ada email');
        const displayPhone =
          matchedUser?.whatsapp || matchedUser?.phone || (order.customerPhone && order.customerPhone !== '-' ? order.customerPhone : '-');
        const alreadyRefunded = Boolean(order.refunded || Number(order.refundAmount) > 0);

        return (
          <div className="admin-modal-backdrop" onClick={() => setInspectedCustomerAccount(null)}>
            <div className="admin-modal-box" style={{ maxWidth: '620px' }} onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-header">
                <div className="modal-title-wrap">
                  <i className="fa-solid fa-id-card-clip text-cyan"></i>
                  <h3>Cek Akun Pembeli (#{order.id})</h3>
                </div>
                <button
                  type="button"
                  className="btn-modal-close"
                  onClick={() => setInspectedCustomerAccount(null)}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="admin-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="admin-inspect-user-hero">
                  {matchedUser?.picture ? (
                    <img
                      src={matchedUser.picture}
                      alt={matchedUser.name || order.customerName}
                      className="admin-inspect-avatar"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="admin-inspect-avatar-fallback">
                      {(matchedUser?.name || order.customerName || 'P').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="admin-inspect-identity">
                    <div className="admin-inspect-name-row">
                      <strong>{matchedUser?.name || order.customerName || 'Pelanggan ChaizStore'}</strong>
                      <i
                        className={`${badgeInfo.iconClass} verified-check-icon ${badgeInfo.isBlueVerified ? 'is-blue' : 'is-green'}`}
                        title={badgeInfo.title}
                      ></i>
                      {userOnline ? (
                        <span className="admin-inspect-pill is-online">Online</span>
                      ) : (
                        <span className="admin-inspect-pill is-muted">Offline</span>
                      )}
                      {banState.isBanned && (
                        <span className="admin-inspect-pill is-banned">BANNED</span>
                      )}
                    </div>
                    <div className="admin-inspect-submeta">
                      <span><i className="fa-solid fa-at"></i> @{matchedUser?.username || order.customerUsername || '-'}</span>
                      <span>•</span>
                      <span><i className="fa-regular fa-envelope"></i> {displayEmail}</span>
                      <span>•</span>
                      <span><i className="fa-brands fa-whatsapp text-success"></i> {displayPhone}</span>
                    </div>
                    <div className="admin-inspect-submeta" style={{ marginTop: '4px' }}>
                      <span>
                        <i className="fa-solid fa-shield-halved text-cyan"></i> Verifikasi Username:{' '}
                        <strong>{matchedUser?.usernameVerified ? 'Aktif Terverifikasi' : 'Belum / Opsional'}</strong>
                      </span>
                      {matchedUser && (
                        <>
                          <span>•</span>
                          <span>Total Login: <strong>{matchedUser.loginCount || 1}x</strong></span>
                          <span>•</span>
                          <span>ID: <code>{matchedUser.id || '-'}</code></span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {!matchedUser && (
                  <div className="admin-inspect-warning-note">
                    <i className="fa-solid fa-circle-info"></i>
                    <span>
                      Akun ini belum ditemukan di direktori pengguna terdaftar (kemungkinan checkout tamu atau sinkronisasi nama/email berbeda). Gunakan <strong>Refund Manual</strong> bila perlu pengembalian dana ke rekening/e-wallet pembeli.
                    </span>
                  </div>
                )}

                <div className="admin-inspect-kpi-grid">
                  <div className="admin-inspect-kpi-card">
                    <small>Saldo Dompet Web</small>
                    <strong className="text-emerald">
                      Rp {Number(matchedUser?.chaizMoney || 0).toLocaleString('id-ID')}
                    </strong>
                  </div>
                  <div className="admin-inspect-kpi-card">
                    <small>Total Order / Selesai</small>
                    <strong>{stats.totalOrders} ({stats.completedOrders} sukses)</strong>
                  </div>
                  <div className="admin-inspect-kpi-card">
                    <small>Ditolak / Di-Refund</small>
                    <strong className="text-rose">{stats.rejectedOrders} ({stats.refundedOrders} refund)</strong>
                  </div>
                  <div className="admin-inspect-kpi-card">
                    <small>Status Toko Seller</small>
                    <strong className={sellerStore ? 'text-cyan' : ''}>
                      {sellerStore ? `${sellerStore.storeName} (${sellerStore.status})` : 'Pembeli Biasa'}
                    </strong>
                  </div>
                </div>

                <div>
                  <h4 style={{ fontSize: '0.86rem', margin: '0 0 8px', color: '#cbd5e1' }}>
                    <i className="fa-solid fa-clock-rotate-left text-cyan"></i> Riwayat Transaksi Akun Ini ({customerOrders.length} terbaru)
                  </h4>
                  <div className="admin-inspect-orders-list">
                    {customerOrders.map((co) => (
                      <div key={co.id} className={`admin-inspect-order-row ${co.id === order.id ? 'is-current' : ''}`}>
                        <div>
                          <strong>#{co.id}</strong> — <span>{co.productName}</span>
                          {co.id === order.id && <span className="admin-inspect-current-tag">Dipilih</span>}
                        </div>
                        <div className="admin-inspect-order-right">
                          <span>Rp {Number(co.total ?? co.price ?? 0).toLocaleString('id-ID')}</span>
                          <span className={`dash-pill ${co.status === 'completed' ? 'is-emerald' : co.status === 'rejected' ? 'is-rose' : 'is-amber'}`}>
                            {co.status === 'completed' ? 'Selesai' : co.status === 'rejected' ? (co.refunded ? 'Ditolak & Refund' : 'Ditolak') : 'Proses'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="admin-modal-footer" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {matchedUser && (
                    <button
                      type="button"
                      className="btn-modal-cancel"
                      onClick={() => {
                        setInspectedCustomerAccount(null);
                        setUserSearchQuery(matchedUser.email || matchedUser.name || '');
                        setUserFilter('all');
                        selectAdminTab('users');
                        setSelectedUserDetail(matchedUser);
                      }}
                    >
                      <i className="fa-solid fa-users-gear"></i> Kelola di Menu Pengguna
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-modal-cancel"
                    onClick={() => {
                      setInspectedCustomerAccount(null);
                      setSelectedChatOrderId(order.id);
                      selectAdminTab('chat');
                    }}
                  >
                    <i className="fa-solid fa-comments text-success"></i> Chat Pembeli
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  {!alreadyRefunded && (
                    <button
                      type="button"
                      className="btn-modal-save"
                      style={{ background: 'linear-gradient(135deg, #059669, #10b981)', color: '#fff', border: 'none' }}
                      onClick={() => {
                        setInspectedCustomerAccount(null);
                        handleOpenRefundModal(order);
                      }}
                    >
                      <i className="fa-solid fa-rotate-left"></i> Refund Pesanan Ini
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-modal-cancel"
                    onClick={() => setInspectedCustomerAccount(null)}
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <InstallAdminAppModal
        isOpen={isAdminInstallModalOpen}
        onClose={() => setIsAdminInstallModalOpen(false)}
        onShowToast={showToast}
        deferredPrompt={adminDeferredPrompt}
        isInstalled={isAdminPwaInstalled}
        onClearDeferredPrompt={() => setAdminDeferredPrompt(null)}
        apkReady={isAdminApkReady}
        onRefreshApkStatus={setIsAdminApkReady}
      />

      {/* Toast Notification Container */}
      <div className="admin-toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`admin-toast-card toast-${t.type}`}>
            <i className={`fa-solid ${t.icon}`}></i>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
