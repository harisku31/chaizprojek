import React, { useState, useEffect, useRef } from 'react';
import AnnouncementBar from './components/AnnouncementBar';
import IntroSplashScreen from './components/IntroSplashScreen';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import TrustBarSection from './components/TrustBarSection';
import ItemkuCategoryGrid from './components/ItemkuCategoryGrid';
import FlashDeals from './components/FlashDeals';
import ProductCatalog from './components/ProductCatalog';
import MobileBottomNav from './components/MobileBottomNav';
import HowToOrder from './components/HowToOrder';
import Testimonials from './components/Testimonials';
import FAQ from './components/FAQ';
import QuickSettingMenu from './components/QuickSettingMenu';
import FloatingChatMeButton from './components/FloatingChatMeButton';
import CtaBanner from './components/CtaBanner';
import Footer from './components/Footer';
import ProductModal from './components/ProductModal';
import TopUpModal from './components/TopUpModal';
import TopUpPage from './components/TopUpPage';
import SteamPage from './components/SteamPage';
import RobloxPage from './components/RobloxPage';
import MobileLegendsPage from './components/MobileLegendsPage';
import WutheringWavesPage from './components/WutheringWavesPage';
import BloodStrikePage from './components/BloodStrikePage';
import TransactionsPage from './components/TransactionsPage';
import SearchResultsPage from './components/SearchResultsPage';
import SellerProductDetailPage from './components/SellerProductDetailPage';
import TestimonialsPage from './components/TestimonialsPage';
import UserProfilePage from './components/UserProfilePage';
import {
  getSellerPortalUrl,
  isUserSellerAccount,
  listenToSellerUpdates,
  syncSellerStoresFromCloud
} from './utils/sellerStores';
import { saveRecentSearch } from './utils/marketplaceSearch';
import CheckoutModal from './components/CheckoutModal';
import QrisPaymentPage from './components/QrisPaymentPage';
import CartDrawer from './components/CartDrawer';
import LoginGateModal from './components/LoginGateModal';
import ForgotPasswordModal from './components/ForgotPasswordModal';
import PasswordResetNoticeModal from './components/PasswordResetNoticeModal';
import OrderAuthGateModal, {
  isPesananSessionUnlocked,
  clearPesananSessionUnlock
} from './components/OrderAuthGateModal';
import InstallAppModal from './components/InstallAppModal';
import InstallAppBanner from './components/InstallAppBanner';
import CsChatWidget from './components/CsChatWidget';
import ToastContainer from './components/ToastContainer';
import BannedNoticeModal from './components/BannedNoticeModal';
import UnbannedNoticeModal from './components/UnbannedNoticeModal';
import OrderNotificationModal from './components/OrderNotificationModal';
import InstantOrderProcessModal from './components/InstantOrderProcessModal';
import UserNoticeModal from './components/UserNoticeModal';
import {
  syncAppIconBadge,
  sendDeviceNotification
} from './utils/mobileBadge';
import StoreClosedNotice from './components/StoreClosedNotice';
import {
  recordUserLogin,
  recordUserLogout,
  recordUserHeartbeat,
  setUserOffline,
  recordUserActivity,
  recordUserVisit,
  updateVisitHeartbeat,
  isUserBanned,
  getUserActiveNotice,
  respondToUserNotice,
  listenToUserNotice,
  getRegisteredUsers,
  saveRegisteredUsers
} from './utils/userTracker';

import {
  getDatabaseProducts,
  subscribeToProductChanges
} from './utils/productDatabase';
import {
  getUserKey,
  getUserTransactions,
  saveUserTransactions,
  getTransactions,
  saveTransactions,
  getRecentOrderIds,
  isOrderBelongsToSession,
  getActiveNotificationCount,
  syncUserTransactionsFromCloud,
  listenToUserTransactions
} from './utils/transactions';
import { listenToFirebase, updateInFirebase } from './utils/firebase';
import { syncUserWalletBalance } from './utils/dompet';
import {
  checkActivePasswordResetNotice,
  isResetNoticeMatch,
  listenToPasswordResetUpdates,
  acknowledgeResetNotice
} from './utils/passwordReset';
import { syncUserToSql, fetchUserChatSummaries } from './utils/sqlApi';
import { subscribeUserSocket, subscribeVouchersSocket } from './utils/socketClient';
import { syncVouchersFromCloud, listenToVouchers, saveStoredVouchers } from './data/vouchers';
import { formatRupiah } from './utils/format';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from './data/config';
import {
  playUserSuccessSound,
  playUserRejectSound,
  playUserNoticeSound,
  triggerNotificationVibrate,
  unlockAudio
} from './utils/audioNotification';

// Diatur melalui STORE_CLOSURE_CONFIG.websiteTemporarilyClosed di src/data/config.js
const WEBSITE_TEMPORARILY_CLOSED = Boolean(STORE_CLOSURE_CONFIG.websiteTemporarilyClosed);
// Mode CS-only mengunci seluruh interaksi halaman dengan inert (harus false agar web bisa dijelajahi)
const STORE_CLOSED_CS_ONLY_MODE = false;
// Mode penutupan grup dengan pembelian nonaktif (harus false agar sistem tetap aktif)
const STORE_PURCHASE_CLOSED_MODE = STORE_CLOSURE_CONFIG.browseOnlyClosed;
// Mode informasi grup ditutup sementara tetapi sistem tetap aktif (yang berbelanja masuk antrean Pending Sementara)
const STORE_GROUP_CLOSED_PENDING_MODE =
  !STORE_CLOSED_CS_ONLY_MODE &&
  !STORE_PURCHASE_CLOSED_MODE &&
  Boolean(STORE_CLOSURE_CONFIG.groupClosedPendingOrders);

function StorefrontApp() {
  // Product Database & Realtime Stock State
  const [products, setProducts] = useState(() => getDatabaseProducts());

  // Listen for realtime product & stock changes from Admin Gudang
  useEffect(() => {
    const unsubscribe = subscribeToProductChanges((updatedProducts) => {
      setProducts(updatedProducts);
    });
    return unsubscribe;
  }, []);

  // Realtime sync Gudang Voucher dari Admin (Firebase + SQLite + Socket.io)
  useEffect(() => {
    syncVouchersFromCloud().catch(() => {});
    const unsubListen = listenToVouchers(() => {});
    const unsubSocket = subscribeVouchersSocket({
      onVouchersSynced: (list) => {
        if (Array.isArray(list)) saveStoredVouchers(list, { broadcast: true });
      },
      onVoucherUpdated: () => {
        syncVouchersFromCloud().catch(() => {});
      }
    });
    return () => {
      unsubListen?.();
      unsubSocket?.();
    };
  }, []);

  // Auth state
  const [authUser, setAuthUser] = useState(() => {
    try {
      const saved = localStorage.getItem('chaiz_auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Cart state
  const [cartItems, setCartItems] = useState(() => {
    try {
      const saved = localStorage.getItem('chaiz_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Toasts
  const [toasts, setToasts] = useState([]);

  // Theme Mode: 'light' | 'dark'
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('chaiz_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('chaiz_theme', theme);
    } catch {}
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Active Order Notification Modal state (Kiriman Sukses / Ditolak dari Admin)
  const [activeOrderAlert, setActiveOrderAlert] = useState(null);
  const [instantModalOrders, setInstantModalOrders] = useState(null);
  const [autoOpenTrxId, setAutoOpenTrxId] = useState(null);
  const [autoOpenChatTrxId, setAutoOpenChatTrxId] = useState(null);
  const [unreadNotifCount, setUnreadNotifCount] = useState(() => getActiveNotificationCount(authUser));
  const [chatSummaries, setChatSummaries] = useState({});
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const refreshCustomerChatSummaries = async (targetUser = authUser) => {
    const recentIds = getRecentOrderIds();
    if (!targetUser && recentIds.length === 0) {
      setChatSummaries({});
      setUnreadChatCount(0);
      return;
    }
    const res = await fetchUserChatSummaries({
      userKey: targetUser ? (targetUser.id || getUserKey(targetUser)) : null,
      email: targetUser?.email || null,
      orderIds: recentIds
    });
    if (res && res.success) {
      setChatSummaries(res.summaries || {});
      setUnreadChatCount(Number(res.totalUnread) || 0);
    }
  };

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScrollNonce, setSearchScrollNonce] = useState(0);
  const [currentCategory, setCurrentCategory] = useState('all');
  const [highlightedProductId, setHighlightedProductId] = useState(null);

  // Active View Tab: 'store' (Akun Premium) | 'topup' (Top Up Center) | 'steam' (Menu Khusus Steam Key) | 'roblox' (Menu Robux) | 'mlbb' (Menu Mobile Legends) | 'wuwa' (Menu Wuthering Waves) | 'transaksi' | 'testimoni' | 'profile' | 'pembayaran'
  const [activeTab, setActiveTab] = useState(() => {
    if (STORE_CLOSED_CS_ONLY_MODE) return 'store';
    if (window.location.hash.startsWith('#pembayaran')) return 'pembayaran';
    if (window.location.hash === '#steam') return 'steam';
    if (window.location.hash === '#roblox') return 'roblox';
    if (window.location.hash === '#mobile-legends' || window.location.hash === '#mlbb') return 'mlbb';
    if (window.location.hash === '#wuthering' || window.location.hash === '#wuwa') return 'wuwa';
    if (window.location.hash === '#bloodstrike' || window.location.hash === '#blood-strike') return 'bloodstrike';
    if (window.location.hash === '#topup') return 'topup';
    if (window.location.hash === '#transaksi') return 'transaksi';
    if (window.location.hash === '#testimoni') return 'testimoni';
    if (window.location.hash === '#toko-saya') return 'toko-saya';
    if (window.location.hash === '#pencarian' || window.location.hash.startsWith('#search')) return 'search';
    if (window.location.hash.startsWith('#produk-seller')) return 'seller-product';
    if (window.location.hash.startsWith('#profile')) return 'profile';
    return 'store';
  });

  const [selectedSellerProductId, setSelectedSellerProductId] = useState(() => {
    try {
      if (window.location.hash.startsWith('#produk-seller')) {
        return new URLSearchParams(window.location.hash.split('?')[1] || '').get('id') || '';
      }
      return '';
    } catch {
      return '';
    }
  });
  const [selectedSellerProductObj, setSelectedSellerProductObj] = useState(null);
  const [sellerProductBackTab, setSellerProductBackTab] = useState('store');

  // Intro Splash Screen State (Tampil dengan animasi logo ChaizStore saat memasuki website)
  const [showIntro, setShowIntro] = useState(
    () => STORE_CLOSED_CS_ONLY_MODE || !window.location.hash.startsWith('#pembayaran')
  );

  // Jendela pemberitahuan info penutupan grup (tampil jika mode tutup sementara atau grup tutup pending aktif)
  const [isClosedNoticeOpen, setIsClosedNoticeOpen] = useState(
    () => STORE_CLOSED_CS_ONLY_MODE || STORE_PURCHASE_CLOSED_MODE || STORE_GROUP_CLOSED_PENDING_MODE
  );
  const [csOpenTrigger, setCsOpenTrigger] = useState(0);
  const lockedStoreRef = useRef(null);

  // Aktifkan atribut inert native agar seluruh tombol/tautan/input website tidak bisa difokus atau diklik kecuali CS Chaiz AI
  useEffect(() => {
    if (!lockedStoreRef.current) return;
    lockedStoreRef.current.inert = STORE_CLOSED_CS_ONLY_MODE;
  }, []);

  const blockLockedInteraction = (e) => {
    if (!STORE_CLOSED_CS_ONLY_MODE) return;
    e.preventDefault();
    e.stopPropagation();
  };

  // Listen to hash change (back/forward button, links)
  useEffect(() => {
    if (STORE_CLOSED_CS_ONLY_MODE) return undefined;
    const handleHashChange = () => {
      if (window.location.hash.startsWith('#pembayaran')) {
        setActiveTab('pembayaran');
      } else if (window.location.hash === '#steam') {
        setActiveTab('steam');
      } else if (window.location.hash === '#roblox') {
        setActiveTab('roblox');
      } else if (window.location.hash === '#mobile-legends' || window.location.hash === '#mlbb') {
        setActiveTab('mlbb');
      } else if (window.location.hash === '#wuthering' || window.location.hash === '#wuwa') {
        setActiveTab('wuwa');
      } else if (window.location.hash === '#bloodstrike' || window.location.hash === '#blood-strike') {
        setActiveTab('bloodstrike');
      } else if (window.location.hash === '#topup') {
        setActiveTab('topup');
      } else if (window.location.hash === '#transaksi') {
        setActiveTab('transaksi');
      } else if (window.location.hash === '#testimoni') {
        setActiveTab('testimoni');
      } else if (window.location.hash === '#toko-saya') {
        setActiveTab('toko-saya');
      } else if (window.location.hash === '#pencarian' || window.location.hash.startsWith('#search')) {
        setActiveTab('search');
      } else if (window.location.hash.startsWith('#produk-seller')) {
        const qs = window.location.hash.split('?')[1] || '';
        setSelectedSellerProductId(new URLSearchParams(qs).get('id') || '');
        setActiveTab('seller-product');
      } else if (window.location.hash.startsWith('#profile')) {
        setActiveTab('profile');
      } else {
        setActiveTab('store');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleSwitchTab = (tab, extraParams = null) => {
    if (STORE_CLOSED_CS_ONLY_MODE) return;
    if (tab === 'transaksi') {
      if (!authUser) {
        setIsLoginOpen(true);
        return;
      }
      if (isUserSellerAccount(authUser) && (!authUser.usernameVerified || !isPesananSessionUnlocked(authUser))) {
        setOrderAuthGateIntent({ type: 'transaksi', label: 'Halaman Pesanan Seller' });
        return;
      }
    }
    setActiveTab(tab);
    if (tab === 'pembayaran') {
      const hashStr = extraParams ? `pembayaran?${extraParams}` : 'pembayaran';
      if (!window.location.hash.startsWith('#pembayaran')) {
        window.location.hash = hashStr;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_PAYMENT', 'Membuka Halaman Pembayaran Gateway');
      }
    } else if (tab === 'steam') {
      if (window.location.hash !== '#steam') {
        window.location.hash = 'steam';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_STEAM', 'Membuka menu Steam Key Game Resmi');
      }
    } else if (tab === 'roblox') {
      if (window.location.hash !== '#roblox') {
        window.location.hash = 'roblox';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_ROBLOX', 'Membuka menu Robux Roblox');
      }
    } else if (tab === 'mlbb') {
      if (window.location.hash !== '#mobile-legends') {
        window.location.hash = 'mobile-legends';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_MOBILE_LEGENDS', 'Membuka menu Diamonds Mobile Legends Indonesia');
      }
    } else if (tab === 'wuwa') {
      if (window.location.hash !== '#wuthering') {
        window.location.hash = 'wuthering';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_WUTHERING_WAVES', 'Membuka menu Top Up Lunites Wuthering Waves');
      }
    } else if (tab === 'bloodstrike') {
      if (window.location.hash !== '#bloodstrike') {
        window.location.hash = 'bloodstrike';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_BLOODSTRIKE', 'Membuka menu Top Up Golds Blood Strike');
      }
    } else if (tab === 'topup') {
      if (window.location.hash !== '#topup') {
        window.location.hash = 'topup';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_TOPUP', 'Membuka menu Top Up Akun & Games');
      }
    } else if (tab === 'transaksi') {
      if (window.location.hash !== '#transaksi') {
        window.location.hash = 'transaksi';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'testimoni') {
      if (window.location.hash !== '#testimoni') {
        window.location.hash = 'testimoni';
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_TESTIMONIALS', 'Membuka Halaman Testimoni & Kritik');
      }
    } else if (tab === 'toko-saya') {
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_SELLER_PAGE', 'Membuka Portal Khusus Pendaftaran & Toko Seller');
      }
      window.location.href = getSellerPortalUrl();
      return;
    } else if (tab === 'search') {
      if (window.location.hash !== '#pencarian') {
        window.location.hash = 'pencarian';
      }
      if (!extraParams?.skipScrollTop) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (tab === 'seller-product') {
      const targetPid = typeof extraParams === 'string' ? extraParams : extraParams?.productId || selectedSellerProductId;
      const hashStr = targetPid ? `produk-seller?id=${encodeURIComponent(targetPid)}` : 'produk-seller';
      if (window.location.hash !== `#${hashStr}`) {
        window.location.hash = hashStr;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'profile') {
      const hashStr = extraParams ? `profile?${extraParams}` : 'profile';
      if (!window.location.hash.startsWith('#profile') || extraParams) {
        window.location.hash = hashStr;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_PROFILE', 'Membuka Halaman Profil Pengguna');
      }
    } else {
      if (
        window.location.hash.startsWith('#pembayaran') ||
        window.location.hash === '#topup' ||
        window.location.hash === '#steam' ||
        window.location.hash === '#roblox' ||
        window.location.hash === '#mobile-legends' ||
        window.location.hash === '#mlbb' ||
        window.location.hash === '#wuthering' ||
        window.location.hash === '#wuwa' ||
        window.location.hash === '#bloodstrike' ||
        window.location.hash === '#blood-strike' ||
        window.location.hash === '#pencarian' ||
        window.location.hash.startsWith('#search') ||
        window.location.hash.startsWith('#produk-seller') ||
        window.location.hash === '#profile' ||
        window.location.hash === '#toko-saya' ||
        window.location.hash === '#testimoni' ||
        window.location.hash === '#transaksi'
      ) {
        history.pushState('', document.title, window.location.pathname + window.location.search);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (authUser) {
        recordUserActivity(authUser, 'VIEW_PRODUCTS', 'Menjelajahi katalog Akun Premium');
      }
    }
  };

  // Modals & Banned Status
  const [bannedInfo, setBannedInfo] = useState(null);
  const [isBannedModalOpen, setIsBannedModalOpen] = useState(false);
  const [activeUserNotice, setActiveUserNotice] = useState(null);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [modalProduct, setModalProduct] = useState(null);
  const [isTopUpOpen, setIsTopUpOpen] = useState(false);
  const [unbannedNoticeData, setUnbannedNoticeData] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [orderAuthGateIntent, setOrderAuthGateIntent] = useState(null);
  const [forgotPasswordIntent, setForgotPasswordIntent] = useState(null);
  const [activePasswordResetNotice, setActivePasswordResetNotice] = useState(null);
  const [checkoutData, setCheckoutData] = useState({
    isOpen: false,
    source: 'single', // 'single' | 'cart'
    items: [],
    initialVoucher: null
  });
  const [sellerGateRefreshTick, setSellerGateRefreshTick] = useState(0);

  useEffect(() => {
    syncSellerStoresFromCloud()
      .then(() => setSellerGateRefreshTick((t) => t + 1))
      .catch(() => {});
    const onSellerEvt = () => setSellerGateRefreshTick((t) => t + 1);
    window.addEventListener('chaiz_seller_updated', onSellerEvt);
    const unsubSeller = listenToSellerUpdates(() => {
      setSellerGateRefreshTick((t) => t + 1);
    });
    return () => {
      window.removeEventListener('chaiz_seller_updated', onSellerEvt);
      if (typeof unsubSeller === 'function') unsubSeller();
    };
  }, []);

  // Check banned strictly via real-time validator (never trapped by stale state)
  const isCurrentBanned = Boolean(authUser && isUserBanned(authUser).isBanned);
  const isCurrentSellerAccount = Boolean(authUser && isUserSellerAccount(authUser));
  void sellerGateRefreshTick;

  // Check initial auth & verify banned / unbanned status (TIDAK memaksa login di awal agar pengunjung bebas explore katalog)
  useEffect(() => {
    // 1. Cek jika ada catatan pemulihan akun (unbanned notice) dari admin
    try {
      const rawNotice = localStorage.getItem('chaiz_last_unbanned_notice');
      if (rawNotice) {
        const noticeObj = JSON.parse(rawNotice);
        const myEmail = (authUser?.email || '').toLowerCase().trim();
        const myId = authUser?.id || '';
        if (
          !authUser ||
          (noticeObj.email && myEmail === noticeObj.email.toLowerCase().trim()) ||
          (noticeObj.userId && myId === noticeObj.userId)
        ) {
          setUnbannedNoticeData(noticeObj);
          localStorage.removeItem('chaiz_last_unbanned_notice');
        }
      }
    } catch (e) {}

    // Pengunjung baru dibiarkan masuk & menjelajahi katalog bebas. Login hanya diminta saat memilih/checkout produk.
    if (authUser) {
      const banCheck = isUserBanned(authUser);
      if (banCheck.isBanned) {
        const bannedUser = { ...authUser, isBanned: true, banStatus: banCheck };
        setBannedInfo(banCheck);
        setAuthUser(bannedUser);
        setIsBannedModalOpen(true);
      } else {
        // Akun TIDAK di-banned! Bersihkan status sanksi lama
        setBannedInfo(null);
        setIsBannedModalOpen(false);
        if (authUser.isBanned) {
          const cleanUser = { ...authUser, isBanned: false, banStatus: null };
          setAuthUser(cleanUser);
          try {
            localStorage.setItem('chaiz_auth_user', JSON.stringify(cleanUser));
          } catch (e) {}
          setUnbannedNoticeData({ name: authUser.name || 'Pengguna' });
        }
        recordUserLogin(authUser)
          .then((syncedRecord) => {
            if (syncedRecord && !syncedRecord.isBanned) {
              const isBlue = Boolean(syncedRecord.isOfficialVerified || syncedRecord.verifiedBadge === 'blue');
              handleUpdateUser({
                isOfficialVerified: isBlue,
                verifiedBadge: isBlue ? 'blue' : 'green',
                ...(syncedRecord.usernameVerified ? {
                  username: syncedRecord.username || authUser.username,
                  usernameLower: syncedRecord.usernameLower || authUser.usernameLower,
                  usernameVerified: true
                } : {})
              });
            }
          })
          .catch(() => {});
      }
    }

    // Redirect to admin portal if hash is #admin
    if (window.location.hash === '#admin') {
      window.location.href = '/admin.html';
    }

    // Lacak kunjungan awal pengunjung (baik tamu belum login maupun pengguna login di ponsel/laptop)
    try {
      const visitorId = localStorage.getItem('chaiz_visitor_id') || `vis_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      localStorage.setItem('chaiz_visitor_id', visitorId);

      const target = authUser || {
        id: visitorId,
        userId: visitorId,
        name: 'Pengunjung Toko',
        email: 'pengunjung@chaizstore.id'
      };
      recordUserVisit(target, 'Membuka beranda toko ChaizStore');
    } catch (e) {}
  }, []);

  // Heartbeat & Presence tracking (Sedang Online vs Offline & Auto-detect ban / unban)
  useEffect(() => {
    if (!authUser) return;

    recordUserHeartbeat(authUser);
    recordUserVisit(authUser, 'Membuka beranda toko ChaizStore');
    updateVisitHeartbeat(authUser);

    // Instant cross-tab sync listener if admin bans or unbans user from admin portal
    let bc = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('chaiz_admin_sync');
        bc.onmessage = (ev) => {
          if (ev.data?.type === 'USER_BANNED') {
            const banCheck = isUserBanned(authUser);
            if (banCheck.isBanned) {
              const bannedUser = { ...authUser, isBanned: true, banStatus: banCheck };
              setBannedInfo(banCheck);
              setAuthUser(bannedUser);
              setIsBannedModalOpen(true);
              setIsLoginOpen(false);
              try {
                localStorage.setItem('chaiz_auth_user', JSON.stringify(bannedUser));
              } catch (e) {}
            }
          } else if (ev.data?.type === 'USER_UNBANNED') {
            const banCheck = isUserBanned(authUser);
            if (!banCheck.isBanned) {
              setBannedInfo(null);
              setIsBannedModalOpen(false);
              setAuthUser((prev) => {
                if (!prev) return null;
                const clean = { ...prev, isBanned: false, banStatus: null };
                try {
                  localStorage.setItem('chaiz_auth_user', JSON.stringify(clean));
                } catch (e) {}
                return clean;
              });
              setUnbannedNoticeData({ name: authUser?.name || 'Pengguna' });
              showToast('Akun Anda telah di-unban oleh Admin! Akses kembali aktif.', 'fa-circle-check text-success');
            }
          }
        };
      }
    } catch (e) {}

    const handleStorage = (e) => {
      if (
        e.key === 'chaiz_banned_users' ||
        e.key === 'chaiz_registered_users' ||
        e.key === 'chaiz_last_unbanned_notice'
      ) {
        const banCheck = isUserBanned(authUser);
        if (banCheck.isBanned) {
          const bannedUser = { ...authUser, isBanned: true, banStatus: banCheck };
          setBannedInfo(banCheck);
          setAuthUser(bannedUser);
          setIsBannedModalOpen(true);
          setIsLoginOpen(false);
          try {
            localStorage.setItem('chaiz_auth_user', JSON.stringify(bannedUser));
          } catch (err) {}
        } else {
          // Akun sudah di-unban
          if (bannedInfo?.isBanned || authUser?.isBanned || isBannedModalOpen) {
            setBannedInfo(null);
            setIsBannedModalOpen(false);
            setAuthUser((prev) => {
              if (!prev) return null;
              const clean = { ...prev, isBanned: false, banStatus: null };
              try {
                localStorage.setItem('chaiz_auth_user', JSON.stringify(clean));
              } catch (err) {}
              return clean;
            });
            setUnbannedNoticeData({ name: authUser?.name || 'Pengguna' });
            showToast('Akun Anda telah dipulihkan! Akses belanja aktif kembali.', 'fa-circle-check text-success');
          }
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    const hbInterval = setInterval(() => {
      const banCheck = isUserBanned(authUser);
      if (banCheck.isBanned) {
        const bannedUser = { ...authUser, isBanned: true, banStatus: banCheck };
        setBannedInfo(banCheck);
        setAuthUser(bannedUser);
        setIsBannedModalOpen(true);
        setIsLoginOpen(false);
        try {
          localStorage.setItem('chaiz_auth_user', JSON.stringify(bannedUser));
        } catch (e) {}
      } else {
        if (bannedInfo?.isBanned || authUser?.isBanned || isBannedModalOpen) {
          setBannedInfo(null);
          setIsBannedModalOpen(false);
          setAuthUser((prev) => {
            if (!prev) return null;
            const clean = { ...prev, isBanned: false, banStatus: null };
            try {
              localStorage.setItem('chaiz_auth_user', JSON.stringify(clean));
            } catch (e) {}
            return clean;
          });
          setUnbannedNoticeData({ name: authUser?.name || 'Pengguna' });
        }
        recordUserHeartbeat(authUser);
    recordUserVisit(authUser, 'Membuka beranda toko ChaizStore');
    updateVisitHeartbeat(authUser);
      }
    }, 8000);

    const handleBeforeUnload = () => {
      setUserOffline(authUser);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setUserOffline(authUser);
      } else if (document.visibilityState === 'visible') {
        recordUserHeartbeat(authUser);
        updateVisitHeartbeat(authUser);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (bc) bc.close();
      window.removeEventListener('storage', handleStorage);
      clearInterval(hbInterval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [authUser, bannedInfo, isBannedModalOpen]);

  // Realtime Listener for Admin Official Notices (Catatan Khusus Admin & Tombol Continue)
  useEffect(() => {
    // 1. Initial check on mount / auth change
    if (authUser) {
      const pendingNotice = getUserActiveNotice(authUser);
      if (pendingNotice) {
        setActiveUserNotice(pendingNotice);
        playUserNoticeSound();
      }
    }

    // 2. Realtime listener via Firebase RTDB
    const unsubNotice = authUser
      ? listenToUserNotice(authUser, (notice) => {
          if (notice && notice.status === 'pending') {
            setActiveUserNotice(notice);
            playUserNoticeSound();
          }
        })
      : () => {};

    // 3. Realtime listener via BroadcastChannel
    let noticeBc = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        noticeBc = new BroadcastChannel('chaiz_admin_sync');
        noticeBc.onmessage = (ev) => {
          if (ev.data?.type === 'USER_NOTICE_SENT') {
            const notice = ev.data?.notice;
            if (notice && notice.status === 'pending') {
              const myEmail = (authUser?.email || '').toLowerCase().trim();
              const myId = authUser?.id || '';
              const targetEmail = (notice.targetEmail || '').toLowerCase().trim();
              const targetId = notice.targetUserId || '';
              if (
                (myEmail && targetEmail && myEmail === targetEmail) ||
                (myId && targetId && myId === targetId)
              ) {
                setActiveUserNotice(notice);
                playUserNoticeSound();
              }
            }
          }
        };
      }
    } catch (e) {}

    return () => {
      if (unsubNotice) unsubNotice();
      if (noticeBc) noticeBc.close();
    };
  }, [authUser]);

  // Handle User clicking "Continue" on the Admin Notice Modal
  const handleContinueNotice = () => {
    if (activeUserNotice) {
      respondToUserNotice(
        activeUserNotice.id,
        authUser || { id: activeUserNotice.targetUserId, email: activeUserNotice.targetEmail }
      );
      setActiveUserNotice(null);
      playUserNoticeSound();
      showToast('Terima kasih! Respon Anda telah terkirim ke Admin.', 'fa-circle-check text-success');
    }
  };

  // Realtime Order & Notification Watcher (Memantau respon Admin secara instan via Firebase RTDB, BroadcastChannel & Storage)
  useEffect(() => {
    // A. Muat riwayat status yang sudah pernah dinotifikasikan dari localStorage
    const getNotifiedMap = () => {
      try {
        const raw = localStorage.getItem('chaiz_notified_orders');
        return raw ? JSON.parse(raw) : {};
      } catch {
        return {};
      }
    };

    const saveNotifiedMap = (map) => {
      try {
        localStorage.setItem('chaiz_notified_orders', JSON.stringify(map));
      } catch {}
    };

    const notifiedMap = getNotifiedMap();
    const knownStatuses = { ...notifiedMap };

    // Sinkronkan hitungan badge awal
    const updateBadge = () => {
      const nextCount = getActiveNotificationCount(authUser);
      setUnreadNotifCount(nextCount);
      return nextCount;
    };
    updateBadge();

    // Handler pusat saat terdeteksi update status pesanan dari Admin
    const handleOrderStatusChange = (trx, source = 'unknown') => {
      if (!trx || !trx.id) return;
      // Cek apakah pesanan ini milik user atau dibuat di perangkat ini
      if (!isOrderBelongsToSession(trx, authUser)) return;

      const id = trx.id;
      const currentStatus = trx.status;

      // Simpan status terbaru
      knownStatuses[id] = currentStatus;

      // Sinkronkan ke local storage agar halaman Transaksi & modal langsung terupdate
      try {
        if (authUser) {
          const userList = getUserTransactions(authUser);
          const uIdx = userList.findIndex((t) => t.id === id);
          if (uIdx >= 0) {
            userList[uIdx] = { ...userList[uIdx], ...trx };
          } else {
            userList.unshift(trx);
          }
          saveUserTransactions(authUser, userList, { broadcast: false });
        }
        const allList = getTransactions();
        const aIdx = allList.findIndex((t) => t.id === id);
        if (aIdx >= 0) {
          allList[aIdx] = { ...allList[aIdx], ...trx };
          saveTransactions(allList, { broadcast: false });
        }
        window.dispatchEvent(new CustomEvent('chaiz_trx_updated', { detail: { type: 'ORDER_UPDATED', data: trx } }));
      } catch (storageErr) {}

      // Jika status adalah 'completed' dan belum pernah dinotifikasi untuk status ini
      if (currentStatus === 'completed' && notifiedMap[id] !== 'completed') {
        notifiedMap[id] = 'completed';
        saveNotifiedMap(notifiedMap);

        // WAJIB: Bunyikan suara kemenangan sukses & getarkan ponsel
        playUserSuccessSound();
        triggerNotificationVibrate('success');

        // Tampilkan popup notifikasi dialog kiriman admin
        setActiveOrderAlert(trx);

        // Tampilkan toast notifikasi
        showToast(
          `🎉 Pesanan #${id} (${trx.productName}) telah SELESAI diproses Admin! Akun Anda sudah siap.`,
          'fa-circle-check text-success',
          'success'
        );

        const nextUnread = updateBadge();
        sendDeviceNotification({
          title: `Pesanan #${id} Siap Digunakan!`,
          body: `${trx.productName} sudah dikirim. Tap untuk cek detail akun kamu.`,
          icon: '/chaizz.png',
          badge: '/chaizz.png',
          tag: `chaiz-order-${id}`,
          url: '/#transaksi',
          swScope: '/',
          badgeCount: Math.max(1, (nextUnread || 0) + (unreadChatCount || 0))
        });
      } else if (currentStatus === 'rejected' && notifiedMap[id] !== 'rejected') {
        notifiedMap[id] = 'rejected';
        saveNotifiedMap(notifiedMap);

        // WAJIB: Bunyikan nada peringatan penolakan
        playUserRejectSound();
        triggerNotificationVibrate('rejected');

        // Tampilkan popup notifikasi dialog penolakan admin
        setActiveOrderAlert(trx);

        // Tampilkan toast
        showToast(
          `⚠️ Pesanan #${id} (${trx.productName}) DITOLAK Admin: ${trx.rejectReason || trx.adminNote || 'Bukti transfer tidak valid'}`,
          'fa-circle-xmark text-danger',
          'warning'
        );

        const nextUnread = updateBadge();
        sendDeviceNotification({
          title: `Pesanan #${id} Perlu Perhatian`,
          body: trx.rejectReason || trx.adminNote || 'Pesanan ditolak oleh Admin. Tap untuk detail.',
          icon: '/chaizz.png',
          badge: '/chaizz.png',
          tag: `chaiz-order-${id}`,
          url: '/#transaksi',
          swScope: '/',
          badgeCount: Math.max(1, (nextUnread || 0) + (unreadChatCount || 0))
        });
      }
    };

    // 1. Firebase RTDB Watcher: Langganan node privat user jika login
    let unsubscribeUserTrx = () => {};
    if (authUser) {
      unsubscribeUserTrx = listenToUserTransactions(authUser, (userList) => {
        if (Array.isArray(userList)) {
          userList.forEach((trx) => handleOrderStatusChange(trx, 'firebase_user_trx'));
          updateBadge();
        }
      });
    }

    // 1B. Socket.io Realtime Listener (Sub-10ms Bel Chime untuk Member & Guest!)
    const recentOrderIdsList = getRecentOrderIds();
    const userSocketPayload = {
      userKey: authUser ? (authUser.id || getUserKey(authUser)) : null,
      userId: authUser?.id || null,
      email: authUser?.email || null,
      username: authUser?.username || null,
      orderIds: recentOrderIdsList
    };
    refreshCustomerChatSummaries(authUser);

    const notifiedDepositIds = new Set();
    const handleApprovedDepositRealtime = (dep, explicitNewBalance = null) => {
      if (!dep || !authUser) return;
      const myEmail = (authUser.email || '').toLowerCase().trim();
      const myId = authUser.id || authUser.userId || '';
      const depEmail = (dep.userEmail || '').toLowerCase().trim();
      const depId = dep.userId || dep.userKey || '';
      const isMine =
        (myEmail && depEmail && myEmail === depEmail) ||
        (myId && depId && myId === depId);
      if (!isMine) return;

      if (explicitNewBalance !== null && explicitNewBalance !== undefined) {
        setAuthUser((prev) => {
          if (!prev) return null;
          const clean = { ...prev, chaizMoney: Number(explicitNewBalance) || 0 };
          try {
            localStorage.setItem('chaiz_auth_user', JSON.stringify(clean));
          } catch (e) {}
          return clean;
        });
      }

      syncUserWalletBalance(authUser)
        .then((freshBal) => {
          if (typeof freshBal === 'number' && !isNaN(freshBal)) {
            setAuthUser((prev) => {
              if (!prev) return null;
              const clean = { ...prev, chaizMoney: freshBal };
              try {
                localStorage.setItem('chaiz_auth_user', JSON.stringify(clean));
              } catch (e) {}
              return clean;
            });
          }
        })
        .catch(() => {});

      const depKey = dep.id || dep.depositId;
      if (depKey && !notifiedDepositIds.has(depKey)) {
        notifiedDepositIds.add(depKey);
        const amt = Number(dep.creditedAmount || dep.amount) || 0;
        const isSalary =
          dep.depositType === 'seller_salary' ||
          dep.gateway === 'seller_salary' ||
          dep.paymentMethod === 'Gaji Seller Toko';
        playUserSuccessSound();
        showToast(
          isSalary
            ? `💸 Gaji Seller Toko${dep.sellerStoreName ? ` (${dep.sellerStoreName})` : ''} sebesar ${formatRupiah(amt)} telah masuk ke Dompet Anda!`
            : `🎉 Deposit Dompet sebesar ${formatRupiah(amt)} berhasil disetujui Admin! Saldo sudah masuk.`,
          'fa-wallet text-success'
        );
      }
    };

    const unsubscribeSocketUser = subscribeUserSocket(userSocketPayload, {
      onOrderUpdated: (updatedTrx) => {
        if (updatedTrx) {
          handleOrderStatusChange(updatedTrx, 'socket_user_trx');
          updateBadge();
        }
      },
      onDepositUpdated: (updatedDep) => {
        if (updatedDep && updatedDep.status === 'approved') {
          handleApprovedDepositRealtime(updatedDep);
        }
      },
      onChatMessage: (payload) => {
        const msg = payload?.message;
        const oid = payload?.orderId;
        if (!msg || !oid) return;
        refreshCustomerChatSummaries(authUser);
        if (
          (msg.senderRole === 'admin' || msg.senderRole === 'seller') &&
          typeof window !== 'undefined' &&
          (window.__chaizActiveCustomerChatOrderId !== oid || (typeof document !== 'undefined' && document.hidden))
        ) {
          playUserNoticeSound();
          showToast(
            `💬 Balasan ${msg.senderRole === 'seller' ? 'Seller' : 'Admin'} (#${oid}): "${String(msg.message || '').slice(0, 60)}"`,
            'fa-comments text-success'
          );
          sendDeviceNotification({
            title: `Pesan Baru ${msg.senderRole === 'seller' ? 'Seller' : 'Admin'} (#${oid})`,
            body: String(msg.message || '').slice(0, 90),
            icon: '/chaizz.png',
            badge: '/chaizz.png',
            tag: `chaiz-chat-${oid}`,
            url: '/#transaksi',
            swScope: '/',
            badgeCount: Math.max(1, (unreadNotifCount || 0) + (unreadChatCount || 0) + 1)
          });
        }
      },
      onChatRead: () => {
        refreshCustomerChatSummaries(authUser);
      },
      onChatCleaned: () => {
        refreshCustomerChatSummaries(authUser);
      },
      onSellerStoreUpdated: (updatedStore) => {
        if (!updatedStore || !authUser) return;
        const myId = authUser.id || '';
        const myEmail = (authUser.email || '').toLowerCase().trim();
        const isMine =
          (myId && updatedStore.id === myId) ||
          (myEmail && String(updatedStore.ownerEmail || '').toLowerCase().trim() === myEmail);
        if (!isMine) return;
        if (updatedStore.status === 'open') {
          playUserSuccessSound();
          showToast(`🎉 Selamat! Toko Seller "${updatedStore.storeName}" telah DISETUJUI Admin dan resmi aktif!`, 'fa-store text-success');
        } else if (updatedStore.status === 'rejected') {
          playUserRejectSound();
          showToast(`⚠️ Pendaftaran Toko "${updatedStore.storeName}" ditolak: ${updatedStore.rejectionReason || 'Periksa kembali data Anda.'}`, 'fa-circle-xmark text-danger');
        }
      },
      onSellerWithdrawalUpdated: (wd) => {
        if (!wd || !authUser) return;
        const myId = authUser.id || '';
        const myEmail = (authUser.email || '').toLowerCase().trim();
        const isMine =
          (myId && (wd.userId === myId || wd.sellerStoreId === myId)) ||
          (myEmail && String(wd.userEmail || '').toLowerCase().trim() === myEmail);
        if (!isMine) return;
        syncUserWalletBalance(authUser).then((bal) => {
          if (typeof bal === 'number' && !isNaN(bal)) {
            setAuthUser((prev) => (prev ? { ...prev, chaizMoney: bal } : null));
          }
        }).catch(() => {});
        if (wd.status === 'approved') {
          playUserSuccessSound();
          showToast(`💸 Pencairan dana ${formatRupiah(wd.amount)} via ${wd.methodLabel} telah disetujui & dikirim Admin!`, 'fa-money-bill-transfer text-success');
        } else if (wd.status === 'rejected') {
          playUserRejectSound();
          showToast(`⚠️ Pencairan dana ${formatRupiah(wd.amount)} ditolak: ${wd.rejectReason || 'Silakan cek data rekening.'}`, 'fa-circle-xmark text-danger');
        }
      },
      onSellerWalletUpdated: (info) => {
        if (!info || !authUser) return;
        const myId = authUser.id || '';
        const myEmail = (authUser.email || '').toLowerCase().trim();
        const isMine =
          (myId && info.userId === myId) ||
          (myEmail && String(info.email || '').toLowerCase().trim() === myEmail);
        if (!isMine) return;
        if (typeof info.newBalance === 'number') {
          setAuthUser((prev) => {
            if (!prev) return null;
            const clean = { ...prev, chaizMoney: info.newBalance };
            try { localStorage.setItem('chaiz_auth_user', JSON.stringify(clean)); } catch {}
            return clean;
          });
        }
        if (info.type === 'deduct') {
          showToast(`ℹ️ Saldo Dompet Anda dikurangi ${formatRupiah(info.amount)}${info.reason ? ` (${info.reason})` : ''}.`, 'fa-wallet text-warning');
        } else if (info.type === 'sale_credit') {
          playUserSuccessSound();
          showToast(
            `💰 Pembayaran Lunas! +${formatRupiah(info.amount)} dari penjualan "${info.productName || 'Produk'}" otomatis masuk ke Dompet Seller Anda!`,
            'fa-wallet text-success'
          );
        }
      },
      onVerifyBadgeUpdated: (payload) => {
        if (!payload || !authUser) return;
        const isBlue = Boolean(payload.isOfficialVerified || payload.verifiedBadge === 'blue');
        handleUpdateUser({
          isOfficialVerified: isBlue,
          verifiedBadge: isBlue ? 'blue' : 'green'
        });
        showToast(
          isBlue
            ? '✅ Selamat! Akun Anda kini mendapat Lencana Centang Biru Resmi dari Admin.'
            : 'ℹ️ Status lencana akun Anda dikembalikan ke Centang Hijau standar.',
          isBlue ? 'fa-circle-check text-cyan' : 'fa-circle-check text-success'
        );
      },
      onPasswordResetNotice: (payload) => {
        if (isResetNoticeMatch(payload, authUser)) {
          playUserNoticeSound();
          showToast(
            `🔑 Admin telah mereset password @${payload.username} menjadi ${payload.tempPassword || '123456'}! Silakan ganti ke password baru Anda.`,
            'fa-key text-cyan'
          );
          setActivePasswordResetNotice(payload);
        }
      }
    });

    checkActivePasswordResetNotice({ authUser })
      .then((notice) => {
        if (notice) {
          setActivePasswordResetNotice(notice);
        } else if (authUser?.mustChangePassword) {
          setActivePasswordResetNotice({
            id: `forced_${authUser.id}`,
            userId: authUser.id,
            userEmail: authUser.email,
            accountName: authUser.name,
            username: authUser.username,
            tempPassword: '123456',
            status: 'reset_done'
          });
        }
      })
      .catch(() => {});

    const unsubPasswordResets = listenToPasswordResetUpdates((ev) => {
      if (ev?.type === 'PASSWORD_RESET_EXECUTED' && ev.request && isResetNoticeMatch(ev.request, authUser)) {
        setActivePasswordResetNotice(ev.request);
      } else {
        checkActivePasswordResetNotice({ authUser }).then((n) => n && setActivePasswordResetNotice(n)).catch(() => {});
      }
    });

    const handleChatLocalUpdated = () => {
      refreshCustomerChatSummaries(authUser);
    };
    window.addEventListener('chaiz_chat_updated', handleChatLocalUpdated);

    // 2. Firebase RTDB Watcher: Langganan langsung ke ID pesanan yang masih 'processing'
    const unsubsOrders = [];
    const recentIds = getRecentOrderIds();
    recentIds.slice(0, 15).forEach((orderId) => {
      if (notifiedMap[orderId] === 'completed' || notifiedMap[orderId] === 'rejected') return;
      try {
        const unsub = listenToFirebase(`transactions/${orderId}`, (cloudTrx) => {
          if (cloudTrx && (cloudTrx.status === 'completed' || cloudTrx.status === 'rejected')) {
            handleOrderStatusChange(cloudTrx, 'firebase_single_trx');
          }
        });
        unsubsOrders.push(unsub);
      } catch (e) {}
    });

    // 3. BroadcastChannel Watcher (Lintas tab browser)
    let bc = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('chaiz_admin_sync');
        bc.onmessage = (ev) => {
          const type = ev.data?.type;
          if (type === 'DEPOSIT_APPROVED') {
            const payloadDep = ev.data?.deposit || {
              id: ev.data?.depositId,
              userId: ev.data?.userId,
              userEmail: ev.data?.userEmail,
              userName: ev.data?.userName,
              creditedAmount: ev.data?.creditedAmount,
              amount: ev.data?.creditedAmount
            };
            handleApprovedDepositRealtime(payloadDep, ev.data?.newBalance);
          } else if (type === 'DOMPET_BALANCE_UPDATED') {
            const myEmail = (authUser?.email || '').toLowerCase().trim();
            const myId = authUser?.id || '';
            const depEmail = (ev.data?.userEmail || '').toLowerCase().trim();
            const depId = ev.data?.userId || '';
            if ((myEmail && depEmail && myEmail === depEmail) || (myId && depId && myId === depId)) {
              setAuthUser((prev) => {
                if (!prev) return null;
                const clean = { ...prev, chaizMoney: ev.data.newBalance };
                try {
                  localStorage.setItem('chaiz_auth_user', JSON.stringify(clean));
                } catch (e) {}
                return clean;
              });
            }
          } else if (type === 'PASSWORD_RESET_EXECUTED' && ev.data?.request) {
            if (isResetNoticeMatch(ev.data.request, authUser)) {
              setActivePasswordResetNotice(ev.data.request);
            }
          }
          const updated = ev.data?.data?.updatedTrx || ev.data?.updatedTrx;
          if (updated && (type === 'TRANSACTION_FULFILLED' || type === 'TRANSACTION_REJECTED')) {
            handleOrderStatusChange(updated, 'broadcast_channel');
          } else {
            updateBadge();
          }
        };
      }
    } catch (e) {}

    // 4. Custom Window Events & Storage Events
    const handleTrxCustomEvent = (e) => {
      const type = e.detail?.type;
      const updated = e.detail?.data?.updatedTrx || e.detail?.updatedTrx;
      if (updated && (type === 'TRANSACTION_FULFILLED' || type === 'TRANSACTION_REJECTED')) {
        handleOrderStatusChange(updated, 'custom_event');
      } else {
        updateBadge();
      }
    };
    window.addEventListener('chaiz_trx_updated', handleTrxCustomEvent);
    window.addEventListener('chaiz_notifications_read', updateBadge);

    const handleStorage = (e) => {
      if (e.key === 'chaiz_transactions' || (e.key && e.key.startsWith('chaiz_user_trx_'))) {
        updateBadge();
      }
    };
    window.addEventListener('storage', handleStorage);

    // 5. Polling berkala (fallback setiap 8 detik) untuk memastikan zero-miss
    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (authUser) {
        syncUserTransactionsFromCloud(authUser).then((fresh) => {
          if (Array.isArray(fresh)) {
            fresh.forEach((t) => handleOrderStatusChange(t, 'poll'));
          }
        }).catch(() => {});
      }
    }, 8000);

    return () => {
      unsubscribeUserTrx();
      unsubscribeSocketUser();
      if (typeof unsubPasswordResets === 'function') unsubPasswordResets();
      unsubsOrders.forEach((fn) => {
        try { fn(); } catch {}
      });
      if (bc) bc.close();
      window.removeEventListener('chaiz_trx_updated', handleTrxCustomEvent);
      window.removeEventListener('chaiz_notifications_read', updateBadge);
      window.removeEventListener('chaiz_chat_updated', handleChatLocalUpdated);
      window.removeEventListener('storage', handleStorage);
      clearInterval(pollTimer);
    };
  }, [authUser]);

  // Save auth user & record login for admin dashboard monitoring
  const handleLoginSuccess = (user) => {
    // Check if user is banned
    const banCheck = isUserBanned(user);
    if (banCheck.isBanned) {
      const bannedUser = { ...user, isBanned: true, banStatus: banCheck };
      setBannedInfo(banCheck);
      setAuthUser(bannedUser);
      setIsBannedModalOpen(true);
      setIsLoginOpen(false);
      try {
        localStorage.setItem('chaiz_auth_user', JSON.stringify(bannedUser));
      } catch (e) {}
      return;
    }

    // Login normal & TIDAK di-banned
    setBannedInfo(null);
    setIsBannedModalOpen(false);
    const cleanUser = {
      ...user,
      id: user.id || getUserKey(user),
      isBanned: false,
      banStatus: null
    };
    setAuthUser(cleanUser);
    try {
      localStorage.setItem('chaiz_auth_user', JSON.stringify(cleanUser));
    } catch (e) {
      console.error(e);
    }
    recordUserLogin(cleanUser)
      .then((syncedRecord) => {
        if (syncedRecord && !syncedRecord.isBanned) {
          const isBlue = Boolean(
            syncedRecord.isOfficialVerified ||
            syncedRecord.verifiedBadge === 'blue' ||
            cleanUser.isOfficialVerified ||
            cleanUser.verifiedBadge === 'blue'
          );
          const restoredFields = {
            username: syncedRecord.username || cleanUser.username,
            usernameLower: syncedRecord.usernameLower || cleanUser.usernameLower,
            usernameVerified: Boolean(syncedRecord.usernameVerified || cleanUser.usernameVerified),
            isOfficialVerified: isBlue,
            verifiedBadge: isBlue ? 'blue' : 'green',
            mustChangePassword: Boolean(syncedRecord.mustChangePassword || cleanUser.mustChangePassword),
            whatsapp: syncedRecord.whatsapp || cleanUser.whatsapp,
            phone: syncedRecord.whatsapp || syncedRecord.phone || cleanUser.phone,
            chaizMoney:
              syncedRecord.chaizMoney != null ? Number(syncedRecord.chaizMoney) : cleanUser.chaizMoney
          };
          handleUpdateUser(restoredFields);
        }
      })
      .catch(() => {});
    syncUserToSql(cleanUser).catch(() => {});

    // Jika ada tindakan tertunda saat memilih produk sebelum login, lanjutkan hanya jika pembelian tidak ditutup
    if (pendingAction) {
      if (STORE_PURCHASE_CLOSED_MODE) {
        notifyPurchaseClosed(showToast);
        setPendingAction(null);
      } else {
        const sellerRequiresGate =
          isUserSellerAccount(cleanUser) &&
          (!cleanUser.usernameVerified || !isPesananSessionUnlocked(cleanUser));
        if (sellerRequiresGate && pendingAction.type === 'checkout_single') {
          const item = pendingAction.item;
          const voucher = pendingAction.voucher;
          setOrderAuthGateIntent({
            type: 'checkout_single',
            label: `Proses Pesanan Seller (${item.productName || item.name || 'Produk'})`,
            item,
            voucher
          });
        } else if (sellerRequiresGate && pendingAction.type === 'checkout_cart') {
          setOrderAuthGateIntent({
            type: 'checkout_cart',
            label: `Proses Pesanan Seller Keranjang (${cartItems.length} Produk)`
          });
        } else if (pendingAction.type === 'checkout_single') {
          const item = pendingAction.item;
          const voucher = pendingAction.voucher;
          setCheckoutData({
            isOpen: true,
            source: 'single',
            items: [item],
            initialVoucher: voucher
          });
          showToast(`Melanjutkan pembelian ${item.productName || item.name || 'produk'}...`, 'fa-bag-shopping text-cyan');
        } else if (pendingAction.type === 'add_to_cart') {
          const item = pendingAction.item;
          const updated = [...cartItems, item];
          saveCart(updated);
          showToast(`${item.productName} (${item.durationName}) dimasukkan ke keranjang!`, 'fa-cart-plus text-success');
        } else if (pendingAction.type === 'checkout_cart') {
          const formatted = cartItems.map((it) => ({
            productId: it.productId || null,
            sellerId: it.sellerId || null,
            sellerStoreName: it.sellerStoreName || null,
            isSellerProduct: Boolean(it.isSellerProduct),
            category: it.category || null,
            deliveryType: it.deliveryType || null,
            name: it.productName,
            duration: it.durationName,
            via: it.viaType,
            price: it.price,
            qty: 1,
            total: it.price
          }));
          setIsCartOpen(false);
          setCheckoutData({
            isOpen: true,
            source: 'cart',
            items: formatted
          });
        }
        setPendingAction(null);
      }
    }

    // Cek jika akun ini baru saja di-unban, tampilkan jendela pemberitahuan!
    try {
      const rawNotice = localStorage.getItem('chaiz_last_unbanned_notice');
      if (rawNotice) {
        const noticeObj = JSON.parse(rawNotice);
        const myEmail = (user.email || '').toLowerCase().trim();
        if (noticeObj.email && noticeObj.email === myEmail) {
          setUnbannedNoticeData(noticeObj);
          localStorage.removeItem('chaiz_last_unbanned_notice');
        }
      }
    } catch (e) {}
  };

  const handleLogout = () => {
    if (authUser) {
      recordUserLogout(authUser);
    }
    clearPesananSessionUnlock(authUser);
    setAuthUser(null);
    setBannedInfo(null);
    setIsBannedModalOpen(false);
    try {
      localStorage.removeItem('chaiz_auth_user');
      localStorage.removeItem('chaiz_transactions');
    } catch (e) {
      console.error(e);
    }
    showToast('Anda telah keluar dari akun.', 'fa-right-from-bracket');
  };

  // Update profile user (username, whatsapp/phone, avatar picture, chaizMoney)
  const handleUpdateUser = (updatedFields) => {
    setAuthUser((prev) => {
      if (!prev) return null;
      const updated = { ...prev, ...updatedFields };
      try {
        localStorage.setItem('chaiz_auth_user', JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to save updated auth user:', e);
      }

      // Sync to registered users list in localStorage
      try {
        const users = getRegisteredUsers();
        const myKey = updated.id || getUserKey(updated);
        const myEmail = (updated.email || '').toLowerCase().trim();
        const idx = users.findIndex(
          (u) =>
            (myKey && (u.id === myKey || u.userId === myKey)) ||
            (myEmail && u.email && u.email.toLowerCase().trim() === myEmail)
        );
        if (idx !== -1) {
          users[idx] = { ...users[idx], ...updatedFields };
          saveRegisteredUsers(users);
        }
      } catch (e) {
        console.error('Failed to sync updated user to directory:', e);
      }

      // Sync to SQL & Firebase in background
      try {
        syncUserToSql(updated).catch(() => {});
        const myKey = updated.id || getUserKey(updated);
        if (myKey) {
          const { passwordHash: _ph, passwordSalt: _ps, ...safeFields } = updatedFields || {};
          if (Object.keys(safeFields).length > 0) {
            updateInFirebase(`registered_users/${myKey}`, safeFields).catch(() => {});
          }
        }
      } catch (e) {}

      return updated;
    });
  };

  // Cart persistence
  const saveCart = (newCart) => {
    setCartItems(newCart);
    try {
      localStorage.setItem('chaiz_cart', JSON.stringify(newCart));
    } catch (e) {
      console.error(e);
    }
  };

  const handleAddToCart = (item) => {
    if (STORE_PURCHASE_CLOSED_MODE) {
      notifyPurchaseClosed(showToast);
      return;
    }

    // 1. Cek jika akun terkena Banned: Tidak bisa akses apa-apa
    if (isCurrentBanned) {
      setIsBannedModalOpen(true);
      showToast('Akses Ditolak: Akun Anda sedang di-banned!', 'fa-ban text-danger');
      return;
    }

    // 2. Cek jika belum login: Simpan pilihan produk lalu buka modal login
    if (!authUser) {
      setPendingAction({
        type: 'add_to_cart',
        item: item
      });
      setIsLoginOpen(true);
      showToast('Silakan login terlebih dahulu untuk memasukkan produk ke keranjang!', 'fa-right-to-bracket text-warning');
      return;
    }

    const updated = [...cartItems, item];
    saveCart(updated);
    recordUserActivity(authUser, 'ADD_TO_CART', `Menambahkan ${item.productName} (${item.durationName}) ke keranjang`);
    showToast(`${item.productName} (${item.durationName}) dimasukkan ke keranjang!`, 'fa-cart-plus');
  };

  const handleRemoveCartItem = (itemId) => {
    const target = cartItems.find((it) => it.id === itemId);
    const updated = cartItems.filter((it) => it.id !== itemId);
    saveCart(updated);
    if (authUser) {
      recordUserActivity(authUser, 'REMOVE_CART', `Menghapus ${target?.productName || 'produk'} dari keranjang`);
    }
    showToast('Item dihapus dari keranjang', 'fa-trash-can');
  };

  // Toast helper
  const showToast = (message, icon = 'fa-circle-check') => {
    const safeMsg =
      typeof message === 'string'
        ? message
        : message?.message || message?.error?.message || message?.code || 'Notifikasi';
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message: safeMsg, icon }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  // Pisahkan alur klik produk Resmi Admin (ProductModal/TopUp Admin) vs Produk Seller (pindah ke halaman khusus SellerProductDetailPage)
  const handleOpenCatalogProduct = (prodOrId, fromTab = activeTab) => {
    if (!prodOrId) return;
    if (typeof prodOrId === 'string') {
      setSelectedSellerProductId(prodOrId);
      setSelectedSellerProductObj(null);
      setSellerProductBackTab(fromTab === 'search' ? 'search' : fromTab === 'transaksi' ? 'transaksi' : 'store');
      handleSwitchTab('seller-product', prodOrId);
      return;
    }
    if (prodOrId.isSteamSpecial) {
      handleSwitchTab('steam');
      return;
    }
    if (prodOrId.isSellerProduct) {
      setSelectedSellerProductId(prodOrId.id);
      setSelectedSellerProductObj(prodOrId);
      setSellerProductBackTab(fromTab === 'search' ? 'search' : 'store');
      handleSwitchTab('seller-product', prodOrId.id);
      return;
    }
    setModalProduct(prodOrId);
  };

  // Search & point execution -> otomatis masuk Halaman Pencarian Ala Itemku & auto-scroll mulus ke hasil
  const executeSearchAndPoint = (query) => {
    const cleanQ = String(query || '').trim();
    if (cleanQ.length >= 2) {
      saveRecentSearch(cleanQ);
      window.dispatchEvent(new Event('chaiz_recent_searches_updated'));
    }
    setSearchQuery(cleanQ);
    setCurrentCategory('all');
    setHighlightedProductId(null);
    handleSwitchTab('search', { skipScrollTop: true });
    setSearchScrollNonce((n) => n + 1);
  };

  // Checkout handlers
  const handleProceedCheckoutFromModal = (singleItem, initialVoucher = null) => {
    if (STORE_PURCHASE_CLOSED_MODE) {
      notifyPurchaseClosed(showToast);
      return;
    }

    // 1. Cek jika akun terkena Banned
    if (isCurrentBanned) {
      setIsBannedModalOpen(true);
      showToast('Akses Ditolak: Akun Anda sedang di-banned!', 'fa-ban text-danger');
      return;
    }

    // 2. Cek jika belum login -> buka modal Login biasa. Username & Password wajib HANYA untuk akun Seller!
    if (!authUser) {
      setPendingAction({
        type: 'checkout_single',
        item: singleItem,
        voucher: initialVoucher || singleItem.appliedVoucher || null
      });
      setIsLoginOpen(true);
      return;
    }

    if (isUserSellerAccount(authUser) && (!authUser.usernameVerified || !isPesananSessionUnlocked(authUser))) {
      setOrderAuthGateIntent({
        type: 'checkout_single',
        label: `Proses Pesanan Seller (${singleItem.productName || singleItem.name || 'Produk'})`,
        item: singleItem,
        voucher: initialVoucher || singleItem.appliedVoucher || null
      });
      return;
    }

    recordUserActivity(authUser, 'OPEN_CHECKOUT', `Membuka pembayaran beli ${singleItem.productName || singleItem.name || 'produk'}`);
    setCheckoutData({
      isOpen: true,
      source: 'single',
      items: [singleItem],
      initialVoucher: initialVoucher || singleItem.appliedVoucher || null
    });
  };

  const handleProceedCheckoutFromCart = () => {
    if (STORE_PURCHASE_CLOSED_MODE) {
      notifyPurchaseClosed(showToast);
      return;
    }

    // 1. Cek jika akun terkena Banned
    if (isCurrentBanned) {
      setIsBannedModalOpen(true);
      showToast('Akses Ditolak: Akun Anda sedang di-banned!', 'fa-ban text-danger');
      return;
    }

    if (cartItems.length === 0) {
      showToast('Keranjang belanja Anda masih kosong!', 'fa-basket-shopping');
      return;
    }

    // 2. Cek jika belum login -> buka modal Login biasa. Username & Password wajib HANYA untuk akun Seller!
    if (!authUser) {
      setPendingAction({ type: 'checkout_cart' });
      setIsLoginOpen(true);
      return;
    }

    if (isUserSellerAccount(authUser) && (!authUser.usernameVerified || !isPesananSessionUnlocked(authUser))) {
      setOrderAuthGateIntent({
        type: 'checkout_cart',
        label: `Proses Pesanan Seller Keranjang (${cartItems.length} Produk)`
      });
      return;
    }
    recordUserActivity(authUser, 'OPEN_CHECKOUT', `Membuka checkout keranjang (${cartItems.length} produk)`);
    const formatted = cartItems.map((it) => ({
      productId: it.productId || null,
      sellerId: it.sellerId || null,
      sellerStoreName: it.sellerStoreName || null,
      isSellerProduct: Boolean(it.isSellerProduct || it.sellerId),
      name: it.productName,
      duration: it.durationName,
      via: it.viaType,
      category: it.category || 'Akun Premium',
      price: it.price,
      qty: it.qty || 1,
      total: it.total || it.price,
      customerUsername: it.customerUsername || '',
      customerMlUserId: it.customerMlUserId || null,
      customerMlZoneId: it.customerMlZoneId || null,
      customerRobloxAvatar: it.customerRobloxAvatar || null,
      customerRobloxFullAvatar: it.customerRobloxFullAvatar || null,
      customerRobloxDisplayName: it.customerRobloxDisplayName || null,
      customerRobloxId: it.customerRobloxId || null,
      warrantyPeriod: it.warrantyPeriod || null
    }));
    setIsCartOpen(false);
    setCheckoutData({
      isOpen: true,
      source: 'cart',
      items: formatted
    });
  };

  const handleOpenCart = () => {
    if (isCurrentBanned) {
      setIsBannedModalOpen(true);
      showToast('Akses Ditolak: Akun Anda sedang di-banned, tidak bisa mengakses keranjang!', 'fa-ban text-danger');
      return;
    }
    setIsCartOpen(true);
  };

  // Sinkronkan saldo Dompet terbaru saat user login atau berubah
  useEffect(() => {
    if (!authUser) return undefined;
    let cancelled = false;
    syncUserWalletBalance(authUser)
      .then((freshBalance) => {
        if (!cancelled && Number(authUser.chaizMoney) !== freshBalance) {
          handleUpdateUser({ chaizMoney: freshBalance });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authUser?.id]);

  useEffect(() => {
    const totalCustomerBadge = (unreadNotifCount || 0) + (unreadChatCount || 0);
    syncAppIconBadge(totalCustomerBadge);
  }, [unreadNotifCount, unreadChatCount]);

  const handleOrderSuccess = (source, createdOrders = []) => {
    if (authUser) {
      recordUserActivity(authUser, 'SUBMIT_ORDER', 'Berhasil memproses pesanan belanja');
    }
    if (source === 'cart') {
      saveCart([]);
    }
    const autoOrders = Array.isArray(createdOrders) ? createdOrders.filter((o) => o && o.autoDelivered) : [];
    if (autoOrders.length > 0) {
      try {
        const raw = localStorage.getItem('chaiz_notified_orders');
        const map = raw ? JSON.parse(raw) : {};
        autoOrders.forEach((o) => {
          if (o?.id) map[o.id] = 'completed';
        });
        localStorage.setItem('chaiz_notified_orders', JSON.stringify(map));
      } catch {}
      setInstantModalOrders(autoOrders);
      playUserSuccessSound();
      setUnreadNotifCount(getActiveNotificationCount(authUser));
    }
  };

  const [activePaymentOrder, setActivePaymentOrder] = useState(() => {
    try {
      const saved = localStorage.getItem('chaiz_active_payment');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const saveActivePaymentOrder = (order) => {
    setActivePaymentOrder(order);
    try {
      if (order) {
        localStorage.setItem('chaiz_active_payment', JSON.stringify(order));
      } else {
        localStorage.removeItem('chaiz_active_payment');
      }
    } catch {}
  };

  const handleProceedToPayment = (orderData) => {
    if (STORE_PURCHASE_CLOSED_MODE) {
      notifyPurchaseClosed(showToast);
      return;
    }
    saveActivePaymentOrder(orderData);
    setCheckoutData({ isOpen: false, source: 'single', items: [], initialVoucher: null });
    const methodParam = orderData.subMethod || (orderData.paymentMethod && orderData.paymentMethod.toLowerCase().includes('gopay') ? 'gopay' : 'qris');
    const query = `trx=${orderData.id}&total=${orderData.amount || orderData.total}&method=${methodParam}`;
    handleSwitchTab('pembayaran', query);
  };

  return (
    <>
      {STORE_CLOSED_CS_ONLY_MODE && (
        <style>{`
          .storefront-cs-only-locked,
          .storefront-cs-only-locked * {
            pointer-events: none !important;
            user-select: none !important;
            -webkit-user-select: none !important;
          }
        `}</style>
      )}

      {showIntro && (
        <IntroSplashScreen
          onFinish={() => setShowIntro(false)}
          minDurationMs={2000}
        />
      )}

      <div
        ref={lockedStoreRef}
        className={STORE_CLOSED_CS_ONLY_MODE ? 'storefront-cs-only-locked' : undefined}
        aria-disabled={STORE_CLOSED_CS_ONLY_MODE ? 'true' : undefined}
        onClickCapture={blockLockedInteraction}
        onMouseDownCapture={blockLockedInteraction}
        onPointerDownCapture={blockLockedInteraction}
        onTouchStartCapture={blockLockedInteraction}
        onSubmitCapture={blockLockedInteraction}
        onKeyDownCapture={blockLockedInteraction}
      >
        <AnnouncementBar
        onOpenInstall={() => setIsInstallModalOpen(true)}
        onOpenTesti={() => handleSwitchTab('testimoni')}
        onOpenFaq={() => {
          const el = document.getElementById('faq');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }}
        isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
        isGroupClosedPending={STORE_GROUP_CLOSED_PENDING_MODE}
        onOpenClosedNotice={() => setIsClosedNoticeOpen(true)}
      />

      <Navbar
        authUser={authUser}
        onLogout={handleLogout}
        onOpenLogin={() => setIsLoginOpen(true)}
        onOpenInstall={() => setIsInstallModalOpen(true)}
        cartCount={cartItems.length}
        onOpenCart={handleOpenCart}
        products={products}
        onOpenProductModal={(prod) => handleOpenCatalogProduct(prod, activeTab)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectSearchTag={(tag) => executeSearchAndPoint(tag)}
        onExecuteSearch={executeSearchAndPoint}
        onOpenTopUp={() => handleSwitchTab('topup')}
        activeTab={activeTab}
        onSwitchTab={handleSwitchTab}
        isBanned={isCurrentBanned}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        unreadChatCount={unreadChatCount}
      />

      {/* Notifikasi Banner Pasang/Download Aplikasi (Dapat dilewati 1 hari) */}
      <InstallAppBanner onOpenInstall={() => setIsInstallModalOpen(true)} />

      <main>
        {activeTab === 'pembayaran' ? (
          STORE_PURCHASE_CLOSED_MODE ? (
            <section className="container" style={{ padding: '48px 16px 72px', textAlign: 'center' }}>
              <div className="empty-state" style={{ maxWidth: '520px', margin: '0 auto' }}>
                <i className="fa-solid fa-store-slash text-warning" style={{ fontSize: '42px', marginBottom: '12px' }}></i>
                <h3>Grup &amp; Pembelian Ditutup s/d {STORE_CLOSURE_CONFIG.reopenDate}</h3>
                <p>Anda tetap dapat menjelajahi seluruh katalog website kami, namun pembayaran sementara ditutup.</p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleSwitchTab('store')}
                  style={{ marginTop: '14px' }}
                >
                  <i className="fa-solid fa-compass"></i> Jelajahi Web Kami
                </button>
              </div>
            </section>
          ) : (
            <QrisPaymentPage
              order={activePaymentOrder}
              authUser={authUser}
              onCancel={() => {
                saveActivePaymentOrder(null);
                handleSwitchTab('store');
                showToast('Pembayaran dibatalkan', 'fa-circle-xmark');
              }}
              onSuccess={(completedOrder, createdOrders = []) => {
                saveActivePaymentOrder(null);
                const list = Array.isArray(createdOrders) ? createdOrders : [];
                const targetOrderId = (list[0] && list[0].id) || completedOrder?.id || null;
                const autoOrders = list.filter((o) => o && o.autoDelivered);
                if (autoOrders.length > 0) {
                  try {
                    const raw = localStorage.getItem('chaiz_notified_orders');
                    const map = raw ? JSON.parse(raw) : {};
                    autoOrders.forEach((o) => {
                      if (o?.id) map[o.id] = 'completed';
                    });
                    localStorage.setItem('chaiz_notified_orders', JSON.stringify(map));
                  } catch {}
                  setUnreadNotifCount(getActiveNotificationCount(authUser));
                }
                if (targetOrderId) {
                  setAutoOpenTrxId(targetOrderId);
                }
                handleOrderSuccess('checkout', []);
                handleSwitchTab('transaksi');
              }}
              onShowToast={showToast}
            />
          )
        ) : activeTab === 'steam' ? (
          <SteamPage
            onBackToTopUp={() => handleSwitchTab('topup')}
            onBackToStore={() => handleSwitchTab('store')}
            onShowToast={showToast}
            authUser={authUser}
            isBanned={isCurrentBanned}
            onOpenLogin={() => setIsLoginOpen(true)}
            onOpenBannedModal={() => setIsBannedModalOpen(true)}
            onAddToCart={handleAddToCart}
            onProceedCheckout={handleProceedCheckoutFromModal}
            isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          />
        ) : activeTab === 'roblox' ? (
          <RobloxPage
            onBackToTopUp={() => handleSwitchTab('topup')}
            onBackToStore={() => handleSwitchTab('store')}
            onShowToast={showToast}
            authUser={authUser}
            isBanned={isCurrentBanned}
            onOpenLogin={() => setIsLoginOpen(true)}
            onOpenBannedModal={() => setIsBannedModalOpen(true)}
            onGoToTransactions={() => handleSwitchTab('transaksi')}
            onAddToCart={handleAddToCart}
            onProceedCheckout={handleProceedCheckoutFromModal}
            isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          />
        ) : activeTab === 'mlbb' ? (
          <MobileLegendsPage
            onBackToTopUp={() => handleSwitchTab('topup')}
            onBackToStore={() => handleSwitchTab('store')}
            onShowToast={showToast}
            authUser={authUser}
            isBanned={isCurrentBanned}
            onOpenLogin={() => setIsLoginOpen(true)}
            onOpenBannedModal={() => setIsBannedModalOpen(true)}
            onGoToTransactions={() => handleSwitchTab('transaksi')}
            onProceedToPayment={handleProceedToPayment}
            onAddToCart={handleAddToCart}
            onProceedCheckout={handleProceedCheckoutFromModal}
            isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          />
        ) : activeTab === 'wuwa' ? (
          <WutheringWavesPage
            onBackToTopUp={() => handleSwitchTab('topup')}
            onBackToStore={() => handleSwitchTab('store')}
            onShowToast={showToast}
            authUser={authUser}
            isBanned={isCurrentBanned}
            onOpenBannedModal={() => setIsBannedModalOpen(true)}
            onAddToCart={handleAddToCart}
            onProceedCheckout={handleProceedCheckoutFromModal}
            isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          />
        ) : activeTab === 'bloodstrike' ? (
          <BloodStrikePage
            onBackToTopUp={() => handleSwitchTab('topup')}
            onBackToStore={() => handleSwitchTab('store')}
            onShowToast={showToast}
            authUser={authUser}
            isBanned={isCurrentBanned}
            onOpenBannedModal={() => setIsBannedModalOpen(true)}
            onAddToCart={handleAddToCart}
            onProceedCheckout={handleProceedCheckoutFromModal}
            isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          />
        ) : activeTab === 'topup' ? (
          <TopUpPage
            onBackToStore={() => handleSwitchTab('store')}
            onOpenSteamMenu={() => handleSwitchTab('steam')}
            onOpenRobloxMenu={() => handleSwitchTab('roblox')}
            onOpenMobileLegendsMenu={() => handleSwitchTab('mlbb')}
            onOpenWuwaMenu={() => handleSwitchTab('wuwa')}
            onOpenBloodStrikeMenu={() => handleSwitchTab('bloodstrike')}
            onShowToast={showToast}
            authUser={authUser}
            isBanned={isCurrentBanned}
            onOpenLogin={() => setIsLoginOpen(true)}
            onOpenBannedModal={() => setIsBannedModalOpen(true)}
          />
        ) : activeTab === 'transaksi' ? (
          (authUser && isCurrentSellerAccount && (!authUser.usernameVerified || !isPesananSessionUnlocked(authUser))) ? (
            <section className="container" style={{ padding: '48px 16px 80px' }}>
              <div className="profile-login-gate-card" style={{ maxWidth: '520px', margin: '0 auto' }}>
                <div className="gate-icon-circle">
                  <i className="fa-solid fa-user-lock"></i>
                </div>
                <h2>Verifikasi Keamanan Akun Seller</h2>
                <p>
                  Khusus akun Seller: untuk membuka halaman Pesanan &amp; mengelola pesanan, silakan verifikasi menggunakan Username &amp; Password Seller Anda.
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => setOrderAuthGateIntent({ type: 'transaksi', label: 'Halaman Pesanan Seller' })}
                >
                  <i className="fa-solid fa-key"></i>
                  <span>Masukkan Username &amp; Password</span>
                </button>
              </div>
            </section>
          ) : (
            <TransactionsPage
              key={authUser?.email || authUser?.id || 'guest'}
              onBackToStore={() => handleSwitchTab('store')}
              onShowToast={showToast}
              authUser={authUser}
              onOpenLogin={() => setIsLoginOpen(true)}
              autoOpenTrxId={autoOpenTrxId}
              onClearAutoOpenTrxId={() => setAutoOpenTrxId(null)}
              autoOpenChatTrxId={autoOpenChatTrxId}
              onClearAutoOpenChatTrxId={() => setAutoOpenChatTrxId(null)}
              chatSummaries={chatSummaries}
              onRefreshChatSummaries={() => refreshCustomerChatSummaries(authUser)}
              onOpenSellerProduct={(pid) => handleOpenCatalogProduct(pid, 'transaksi')}
            />
          )
        ) : activeTab === 'testimoni' ? (
          <TestimonialsPage
            onBackToStore={() => handleSwitchTab('store')}
            onShowToast={showToast}
            authUser={authUser}
            onOpenLogin={() => setIsLoginOpen(true)}
          />
        ) : activeTab === 'search' ? (
          <SearchResultsPage
            products={products}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onResetSearch={() => {
              setSearchQuery('');
              setCurrentCategory('all');
            }}
            onBackToStore={() => handleSwitchTab('store')}
            onOpenProductModal={(prod) => handleOpenCatalogProduct(prod, 'search')}
            onOpenSteamMenu={() => handleSwitchTab('steam')}
            onSwitchTab={handleSwitchTab}
            onShowToast={showToast}
            highlightedProductId={highlightedProductId}
            searchScrollNonce={searchScrollNonce}
          />
        ) : activeTab === 'seller-product' ? (
          <SellerProductDetailPage
            productId={selectedSellerProductId}
            initialProduct={selectedSellerProductObj}
            authUser={authUser}
            onBack={() => handleSwitchTab(sellerProductBackTab || 'store')}
            onAddToCart={handleAddToCart}
            onProceedCheckout={handleProceedCheckoutFromModal}
            onOpenLogin={() => setIsLoginOpen(true)}
            onShowToast={showToast}
            isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          />
        ) : activeTab === 'profile' ? (
          <UserProfilePage
            authUser={authUser}
            onUpdateUser={handleUpdateUser}
            onBackToStore={() => handleSwitchTab('store')}
            onOpenSellerPage={() => {
              window.location.href = getSellerPortalUrl();
            }}
            onOpenSellerMarketplace={() => {
              handleSwitchTab('store');
              setCurrentCategory('all');
              setTimeout(() => {
                document.getElementById('katalog-seller')?.scrollIntoView({ behavior: 'smooth' });
              }, 120);
            }}
            onGoToTransactions={() => handleSwitchTab('transaksi')}
            onOpenLogin={() => setIsLoginOpen(true)}
            onOpenForgotPassword={(uname) => setForgotPasswordIntent({ initialUsername: uname || authUser?.username || '' })}
            onLogout={handleLogout}
            onShowToast={showToast}
            isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          />
        ) : (
          <>
            <Hero
              products={products}
              onOpenProductModal={(prod) => setModalProduct(prod)}
              onSwitchTab={handleSwitchTab}
            />

            {/* Promo Flash Deals / Rekomendasi Sale Hari Ini (posisi atas tepat di bawah Banner) */}
            <FlashDeals
              products={products}
              onOpenProductModal={(prod) => setModalProduct(prod)}
              onSwitchTab={handleSwitchTab}
              onShowToast={showToast}
            />

            {/* Menu Kategori Ikon Populer Ala Itemku */}
            <ItemkuCategoryGrid
              onSelectCategory={(catId, query) => {
                setCurrentCategory(catId);
                if (query) {
                  executeSearchAndPoint(query);
                } else {
                  const el = document.getElementById('katalog');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }
              }}
              onSwitchTab={handleSwitchTab}
            />

            {/* Baris 4 Kartu Keunggulan Utama (posisi di bawah menggantikan FlashDeals) */}
            <TrustBarSection />

            <ProductCatalog
              products={products}
              currentCategory={currentCategory}
              onCategoryChange={setCurrentCategory}
              searchQuery={searchQuery}
              onResetSearch={() => {
                setSearchQuery('');
                setCurrentCategory('all');
              }}
              onOpenProductModal={(prod) => handleOpenCatalogProduct(prod, 'store')}
              onOpenSteamMenu={() => handleSwitchTab('steam')}
              onShowToast={showToast}
              highlightedProductId={highlightedProductId}
              activeTab={activeTab}
              onSwitchTab={handleSwitchTab}
            />

            <HowToOrder />
            <Testimonials
              onOpenAllReviews={() => handleSwitchTab('testimoni')}
              authUser={authUser}
              onOpenLogin={() => setIsLoginOpen(true)}
              onShowToast={showToast}
            />
            <FAQ />
            <CtaBanner />
          </>
        )}
      </main>

      <Footer
        onOpenLogin={() => setIsLoginOpen(true)}
        onOpenInstall={() => setIsInstallModalOpen(true)}
        onOpenTestimonials={() => handleSwitchTab('testimoni')}
        onShowToast={showToast}
      />

        {/* Product Selection Modal */}
        <ProductModal
          product={
            modalProduct
              ? modalProduct.isCustomPromo
                ? {
                    ...modalProduct,
                    stock: products.find((p) => p.id === modalProduct.id)?.stock ?? modalProduct.stock
                  }
                : products.find((p) => p.id === modalProduct.id) || modalProduct
              : null
          }
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && !!modalProduct}
          onClose={() => setModalProduct(null)}
          onAddToCart={handleAddToCart}
          onProceedCheckout={handleProceedCheckoutFromModal}
          onShowToast={showToast}
          isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          authUser={authUser}
          onOpenLogin={() => setIsLoginOpen(true)}
        />

        {/* Checkout & Payment Modal */}
        <CheckoutModal
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && !STORE_PURCHASE_CLOSED_MODE && checkoutData.isOpen}
          source={checkoutData.source}
          items={checkoutData.items}
          initialVoucher={checkoutData.initialVoucher}
          authUser={authUser}
          onClose={() => setCheckoutData({ isOpen: false, source: 'single', items: [], initialVoucher: null })}
          onProceedToPayment={handleProceedToPayment}
          onOrderSuccess={handleOrderSuccess}
          onUpdateUser={handleUpdateUser}
          onGoToDompet={() => {
            setCheckoutData({ isOpen: false, source: 'single', items: [], initialVoucher: null });
            handleSwitchTab('profile');
          }}
          onShowToast={showToast}
          isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          isGroupClosedPending={STORE_GROUP_CLOSED_PENDING_MODE}
        />

        {/* Cart Drawer */}
        <CartDrawer
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && isCartOpen}
          onClose={() => setIsCartOpen(false)}
          items={cartItems}
          onRemoveItem={handleRemoveCartItem}
          onCheckout={handleProceedCheckoutFromCart}
          isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
          isGroupClosedPending={STORE_GROUP_CLOSED_PENDING_MODE}
        />

        {/* Login Gate Modal */}
        <LoginGateModal
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && isLoginOpen}
          onClose={() => setIsLoginOpen(false)}
          onLoginSuccess={(loggedUser) => {
            handleLoginSuccess(loggedUser);
            if (loggedUser?.mustChangePassword) {
              checkActivePasswordResetNotice({ authUser: loggedUser })
                .then((notice) => {
                  setActivePasswordResetNotice(
                    notice || {
                      id: `forced_${loggedUser.id}`,
                      userId: loggedUser.id,
                      userEmail: loggedUser.email,
                      accountName: loggedUser.name,
                      username: loggedUser.username,
                      tempPassword: '123456',
                      status: 'reset_done'
                    }
                  );
                })
                .catch(() => {});
            }
          }}
          onOpenForgotPassword={(uname) => setForgotPasswordIntent({ initialUsername: uname || '' })}
          onShowToast={showToast}
        />

        {/* Gerbang Username & Password saat Klik Pesanan / Proses Pesanan */}
        <OrderAuthGateModal
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && Boolean(orderAuthGateIntent)}
          onClose={() => setOrderAuthGateIntent(null)}
          authUser={authUser}
          intentLabel={orderAuthGateIntent?.label || 'Pesanan'}
          onLoginSuccess={handleLoginSuccess}
          onUpdateUser={handleUpdateUser}
          onSwitchToGoogleLogin={() => setIsLoginOpen(true)}
          onGoToProfileSetup={() => {
            setOrderAuthGateIntent(null);
            handleSwitchTab('profile');
          }}
          onOpenForgotPassword={(uname) => setForgotPasswordIntent({ initialUsername: uname || authUser?.username || '' })}
          onShowToast={showToast}
          onUnlocked={(unlockedUser) => {
            if (unlockedUser?.mustChangePassword) {
              checkActivePasswordResetNotice({ authUser: unlockedUser })
                .then((notice) => {
                  setActivePasswordResetNotice(
                    notice || {
                      id: `forced_${unlockedUser.id}`,
                      userId: unlockedUser.id,
                      userEmail: unlockedUser.email,
                      accountName: unlockedUser.name,
                      username: unlockedUser.username,
                      tempPassword: '123456',
                      status: 'reset_done'
                    }
                  );
                })
                .catch(() => {});
            }
            const intent = orderAuthGateIntent;
            setOrderAuthGateIntent(null);
            if (!intent) return;
            if (intent.type === 'transaksi') {
              setActiveTab('transaksi');
              if (window.location.hash !== '#transaksi') {
                window.location.hash = 'transaksi';
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (intent.type === 'checkout_single' && intent.item) {
              recordUserActivity(
                unlockedUser,
                'OPEN_CHECKOUT',
                `Membuka pembayaran beli ${intent.item.productName || intent.item.name || 'produk'}`
              );
              setCheckoutData({
                isOpen: true,
                source: 'single',
                items: [intent.item],
                initialVoucher: intent.voucher || null
              });
            } else if (intent.type === 'checkout_cart') {
              const formatted = cartItems.map((it) => ({
                productId: it.productId || null,
                sellerId: it.sellerId || null,
                sellerStoreName: it.sellerStoreName || null,
                isSellerProduct: Boolean(it.isSellerProduct || it.sellerId),
                name: it.productName,
                duration: it.durationName,
                via: it.viaType,
                category: it.category || 'Akun Premium',
                price: it.price,
                qty: it.qty || 1,
                total: it.total || it.price,
                customerUsername: it.customerUsername || '',
                customerMlUserId: it.customerMlUserId || null,
                customerMlZoneId: it.customerMlZoneId || null,
                customerRobloxAvatar: it.customerRobloxAvatar || null,
                customerRobloxFullAvatar: it.customerRobloxFullAvatar || null,
                customerRobloxDisplayName: it.customerRobloxDisplayName || null,
                customerRobloxId: it.customerRobloxId || null,
                warrantyPeriod: it.warrantyPeriod || null
              }));
              setIsCartOpen(false);
              setCheckoutData({
                isOpen: true,
                source: 'cart',
                items: formatted
              });
            }
          }}
        />

        {/* Pasang Aplikasi Modal (PWA & APK Android) */}
        <InstallAppModal
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && isInstallModalOpen}
          onClose={() => setIsInstallModalOpen(false)}
          onShowToast={showToast}
        />

        <ForgotPasswordModal
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && Boolean(forgotPasswordIntent)}
          onClose={() => setForgotPasswordIntent(null)}
          authUser={authUser}
          initialUsername={forgotPasswordIntent?.initialUsername || ''}
          onShowToast={showToast}
        />

        <PasswordResetNoticeModal
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && Boolean(activePasswordResetNotice)}
          resetNotice={activePasswordResetNotice}
          authUser={authUser}
          onCompleted={(res) => {
            setActivePasswordResetNotice(null);
            if (res?.loggedInUser) {
              handleLoginSuccess(res.loggedInUser);
            } else if (res?.updatedUserFields) {
              handleUpdateUser(res.updatedUserFields);
            }
          }}
          onDismissTemporarily={() => {
            if (activePasswordResetNotice) {
              acknowledgeResetNotice(activePasswordResetNotice, { authUser, markCompleted: false });
            }
            setActivePasswordResetNotice(null);
          }}
          onShowToast={showToast}
        />

        {/* Tombol Mengambang ChatMe di Atas Pesanan & CS (Oren untuk Seller, Biru/Indigo untuk Non-Seller) */}
        <FloatingChatMeButton authUser={authUser} />

        {/* Menu Tombol Mengambang Setting di Atas CS: Cara Order, FAQ & Testimoni Pelanggan */}
        <QuickSettingMenu
          activeTab={activeTab}
          onSwitchTab={handleSwitchTab}
          onOpenTopUp={() => handleSwitchTab('topup')}
          onOpenInstall={() => setIsInstallModalOpen(true)}
          authUser={authUser}
        />

        {/* Top Up Game & E-Wallet Modal */}
        <TopUpModal
          isOpen={!STORE_CLOSED_CS_ONLY_MODE && isTopUpOpen}
          onClose={() => setIsTopUpOpen(false)}
          onShowToast={showToast}
          authUser={authUser}
          isBanned={isCurrentBanned}
          onOpenLogin={() => setIsLoginOpen(true)}
          onOpenBannedModal={() => setIsBannedModalOpen(true)}
          onAddToCart={handleAddToCart}
          onProceedCheckout={handleProceedCheckoutFromModal}
          isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
        />

        {/* Itemku Mobile Bottom Navigation Bar (Khusus Tampilan HP / Mobile) */}
        <MobileBottomNav
          activeTab={activeTab}
          onSwitchTab={handleSwitchTab}
          cartCount={cartItems.length}
          onOpenCart={handleOpenCart}
          authUser={authUser}
          onOpenLogin={() => setIsLoginOpen(true)}
          unreadChatCount={unreadChatCount}
        />
      </div>

      {/* Gemini AI Customer Service Chat Widget (Tetap aktif 24 jam saat website ditutup sementara) */}
      <CsChatWidget
        products={products}
        authUser={authUser}
        cartItems={cartItems}
        onShowToast={showToast}
        isBanned={STORE_CLOSED_CS_ONLY_MODE ? false : isCurrentBanned}
        onOpenLogin={STORE_CLOSED_CS_ONLY_MODE ? undefined : () => setIsLoginOpen(true)}
        onOpenBannedModal={STORE_CLOSED_CS_ONLY_MODE ? undefined : () => setIsBannedModalOpen(true)}
        isStoreClosed={STORE_CLOSED_CS_ONLY_MODE}
        isPurchaseClosed={STORE_PURCHASE_CLOSED_MODE}
        isGroupClosedPending={STORE_GROUP_CLOSED_PENDING_MODE}
        openTrigger={csOpenTrigger}
        elevateAboveClosed={STORE_CLOSED_CS_ONLY_MODE && !showIntro}
      />

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} />

      {/* Banned Sanksi Notice Modal */}
      <BannedNoticeModal
        banInfo={!STORE_CLOSED_CS_ONLY_MODE && isBannedModalOpen ? bannedInfo : null}
        onClose={() => setIsBannedModalOpen(false)}
        onLogout={handleLogout}
      />

      {/* Unbanned Notice Modal: Akun Anda Tidak Di-banned Lagi */}
      <UnbannedNoticeModal
        isOpen={!STORE_CLOSED_CS_ONLY_MODE && Boolean(unbannedNoticeData)}
        userName={unbannedNoticeData?.name || authUser?.name}
        onClose={() => setUnbannedNoticeData(null)}
      />

      {/* Popup Dialog Kiriman Notifikasi Admin (Sukses / Ditolak) */}
      <OrderNotificationModal
        isOpen={!STORE_CLOSED_CS_ONLY_MODE && Boolean(activeOrderAlert)}
        order={activeOrderAlert}
        onClose={() => setActiveOrderAlert(null)}
        onOpenOrderDetail={(order) => {
          setActiveOrderAlert(null);
          setAutoOpenTrxId(order?.id || null);
          handleSwitchTab('transaksi');
        }}
      />

      {/* Modal Proses & Terkirim Otomatis Instant Order */}
      <InstantOrderProcessModal
        isOpen={!STORE_CLOSED_CS_ONLY_MODE && Array.isArray(instantModalOrders) && instantModalOrders.length > 0}
        orders={instantModalOrders || []}
        onClose={() => setInstantModalOrders(null)}
        onCheckOrder={(targetOrder) => {
          setInstantModalOrders(null);
          setAutoOpenTrxId(targetOrder?.id || null);
          handleSwitchTab('transaksi');
        }}
      />

      {/* Modal Catatan & Pengumuman Khusus dari Admin dengan Tombol Continue */}
      <UserNoticeModal
        isOpen={!STORE_CLOSED_CS_ONLY_MODE && Boolean(activeUserNotice)}
        notice={activeUserNotice}
        onContinue={handleContinueNotice}
      />

      {/* Pemberitahuan Informasi Penutupan Grup */}
      {(STORE_CLOSED_CS_ONLY_MODE || STORE_PURCHASE_CLOSED_MODE || STORE_GROUP_CLOSED_PENDING_MODE) && (
        <StoreClosedNotice
          isOpen={!showIntro && isClosedNoticeOpen}
          browseOnlyMode={!STORE_CLOSED_CS_ONLY_MODE && STORE_PURCHASE_CLOSED_MODE}
          groupClosedPendingMode={STORE_GROUP_CLOSED_PENDING_MODE}
          reopeningDate={STORE_CLOSURE_CONFIG.reopenDate}
          onClose={() => setIsClosedNoticeOpen(false)}
          onOpenCsChat={() => {
            setIsClosedNoticeOpen(false);
            setCsOpenTrigger((n) => n + 1);
          }}
        />
      )}
    </>
  );
}

export default function App() {
  if (WEBSITE_TEMPORARILY_CLOSED) {
    return (
      <StoreClosedNotice
        browseOnlyMode={false}
        maintenanceMode={Boolean(STORE_CLOSURE_CONFIG.maintenanceMode)}
        reopeningDate={STORE_CLOSURE_CONFIG.reopenDate}
      />
    );
  }
  return <StorefrontApp />;
}
