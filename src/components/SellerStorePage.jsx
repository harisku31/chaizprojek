import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SELLER_POLICIES_CHAPTERS,
  WITHDRAWAL_METHODS,
  getWithdrawalMethodInfo,
  fetchSellerIncomingOrdersMerged,
  getUserStore,
  getSellerProducts,
  getUserSellerWithdrawals,
  isValidPhotoUrl,
  prepareStoreLogoDataUrl,
  registerUserStore,
  updateUserStore,
  toggleSellerProductStatus,
  deleteSellerProduct,
  syncSellerStoresFromCloud,
  syncSellerWithdrawalsFromCloud,
  listenToSellerUpdates,
  listenToSellerWithdrawals,
  submitSellerWithdrawal
} from '../utils/sellerStores';
import { getUserDeposits, syncDepositsFromCloud } from '../utils/deposits';
import { syncUserWalletBalance } from '../utils/dompet';
import { getUserTransactions, isOrderOwnedByUser, syncUserTransactionsFromCloud } from '../utils/transactions';
import {
  MIN_PASSWORD_LENGTH,
  normalizeUsername,
  setupUsernamePasswordVerification
} from '../utils/userAuth';
import {
  syncProductRatingsFromCloud,
  listenToProductRatings,
  getAllCombinedRatingEntries
} from '../utils/sellerRatings';
import {
  SellerTwoClassRatingSection,
  ProfileFinanceChartCard
} from './SellerProfileAnalyticsWidgets';
import {
  formatRupiah,
  formatRupiahInput,
  parseRupiahDigits
} from '../utils/format';
import SellerProductFormModal from './SellerProductFormModal';
import SellerRestockModal from './SellerRestockModal';
import SellerProductCardItem from './SellerProductCardItem';
import SellerIncomingOrdersPanel from './SellerIncomingOrdersPanel';
import { subscribeSellerOrdersSocket } from '../utils/socketClient';
import { getChatPortalUrl } from '../utils/directChats';
import { listenToFirebase } from '../utils/firebase';
import { playUserNoticeSound } from '../utils/audioNotification';

const WARRANTY_SUGGESTIONS = [
  'Garansi ganti akun baru 1x24 jam jika bermasalah (non-human error)',
  'Garansi full durasi sesuai paket selama mematuhi aturan toko',
  'Refund / ganti unit maksimal 1x24 jam apabila stok kendala'
];

const SALES_TYPE_EXAMPLES = [
  'Akun Game (MLBB / Roblox / FF / Valorant)',
  'Akun Streaming Premium (Netflix / Spotify / YouTube)',
  'Akun AI & Produktivitas (Canva Pro / ChatGPT / Gemini)',
  'Jasa Joki & Top Up Game',
  'Voucher Game & Steam Key Digital'
];

const OPERATING_HOURS_SUGGESTIONS = [
  'Setiap hari 08:00 - 22:00 WIB (Respon cepat)',
  'Senin - Minggu 09:00 - 23:00 WIB',
  'Online 24 Jam (Slow respon malam hari)'
];

const STOCK_SOURCE_SUGGESTIONS = [
  'Stok pribadi dibuat / dikelola sendiri',
  'Reseller / distributor resmi terpercaya',
  'Top up & voucher resmi langsung dari server'
];

/**
 * Halaman Khusus Pendaftaran Simpel Multi-Bagian (Tanpa KTP) & Pusat Toko Seller
 */
export default function SellerStorePage({
  authUser,
  onUpdateUser,
  onBackToProfile,
  onBackToStore,
  onOpenLogin,
  onOpenSellerMarketplace,
  onShowToast
}) {
  const [userStore, setUserStore] = useState(() =>
    authUser ? getUserStore(authUser.id, authUser.email) : null
  );
  const [sellerProducts, setSellerProducts] = useState(() =>
    authUser ? getSellerProducts(authUser.id) : []
  );
  const [withdrawals, setWithdrawals] = useState(() =>
    authUser ? getUserSellerWithdrawals(authUser.id, authUser.email) : []
  );
  const [salaryHistory, setSalaryHistory] = useState([]);
  const [userDepositsAll, setUserDepositsAll] = useState([]);
  const [userOrdersAll, setUserOrdersAll] = useState([]);
  const [ratingsTick, setRatingsTick] = useState(0);
  const [sellerSubTab, setSellerSubTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const tab = new URLSearchParams(window.location.search).get('tab');
      if (tab === 'orders' || tab === 'products' || tab === 'payout') return tab;
    }
    return 'payout';
  });
  const [isReapplyingRejected, setIsReapplyingRejected] = useState(false);

  // Setup wajib Username & Password langsung dari Portal Seller
  const [isCredSetupOpen, setIsCredSetupOpen] = useState(false);
  const [credUsernameInput, setCredUsernameInput] = useState('');
  const [credPasswordInput, setCredPasswordInput] = useState('');
  const [credConfirmInput, setCredConfirmInput] = useState('');
  const [credErrorMsg, setCredErrorMsg] = useState('');
  const [isSavingCreds, setIsSavingCreds] = useState(false);

  // Bagian 1: Data Pengelola & Kontak Aktif (Tanpa KTP, kosong agar diisi pendaftar)
  const [regFullNameLegal, setRegFullNameLegal] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regBackupContact, setRegBackupContact] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regSocialLink, setRegSocialLink] = useState('');
  const [regStoreLogoUrl, setRegStoreLogoUrl] = useState('');

  // Bagian 2 & 3: Detail Toko, Jenis Penjualan, Stok & Garansi
  const [regStoreName, setRegStoreName] = useState('');
  const [regSalesType, setRegSalesType] = useState('');
  const [regStockSource, setRegStockSource] = useState('');
  const [regExperienceDesc, setRegExperienceDesc] = useState('');
  const [regOperatingHours, setRegOperatingHours] = useState('');
  const [regSlogan, setRegSlogan] = useState('');
  const [regWarrantyPolicy, setRegWarrantyPolicy] = useState('');

  // Bagian 4: Metode & Akun Pencairan Saldo
  const [regPayoutMethodId, setRegPayoutMethodId] = useState('ewallet_dana');
  const [regPayoutAccountNumber, setRegPayoutAccountNumber] = useState('');
  const [regPayoutAccountName, setRegPayoutAccountName] = useState('');
  const [regPayoutBankBranch, setRegPayoutBankBranch] = useState('');

  // Bagian 5: Ringkasan Aturan Seller & Persetujuan Sederhana
  const policyScrollRef = useRef(null);
  const [readChapterIds, setReadChapterIds] = useState(() => new Set());
  const [agreePolicies, setAgreePolicies] = useState(false);
  const [agreeAccuracy, setAgreeAccuracy] = useState(false);
  const [agreeService, setAgreeService] = useState(false);
  const [regDigitalSig, setRegDigitalSig] = useState('');
  const [regError, setRegError] = useState('');
  const [isSubmittingReg, setIsSubmittingReg] = useState(false);

  // Withdrawal Modal
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [wdMethodId, setWdMethodId] = useState('ewallet_dana');
  const [wdDestNumber, setWdDestNumber] = useState('');
  const [wdDestName, setWdDestName] = useState('');
  const [wdAmountInput, setWdAmountInput] = useState('');
  const [wdNote, setWdNote] = useState('');
  const [isSubmittingWd, setIsSubmittingWd] = useState(false);

  // Product Modal, Edit Modal & Restock Modal
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState(null);
  const [productToRestock, setProductToRestock] = useState(null);

  // Incoming Orders (Pesanan Masuk Seller)
  const [incomingOrders, setIncomingOrders] = useState([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editStoreName, setEditStoreName] = useState('');
  const [editSlogan, setEditSlogan] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editStoreAvatar, setEditStoreAvatar] = useState('');
  const [heroLogoError, setHeroLogoError] = useState(false);
  const heroLogoInputRef = useRef(null);

  const refreshSellerData = () => {
    if (!authUser) {
      setUserStore(null);
      setSellerProducts([]);
      setWithdrawals([]);
      setSalaryHistory([]);
      return;
    }
    const foundStore = getUserStore(authUser.id, authUser.email);
    setUserStore(foundStore);
    setSellerProducts(getSellerProducts(foundStore?.id || authUser.id));
    setWithdrawals(getUserSellerWithdrawals(foundStore?.id || authUser.id, authUser.email));
    const userDeps = getUserDeposits(authUser);
    setUserDepositsAll(userDeps);
    setSalaryHistory(
      userDeps.filter(
        (d) =>
          d &&
          (d.depositType === 'seller_salary' ||
            d.gateway === 'seller_salary' ||
            d.paymentMethod === 'Gaji Seller Toko')
      )
    );
    const userTrx = (getUserTransactions(authUser) || []).filter((t) => isOrderOwnedByUser(t, authUser));
    setUserOrdersAll(userTrx);

    if (foundStore?.id || authUser?.id) {
      fetchSellerIncomingOrdersMerged(foundStore?.id || authUser.id, foundStore?.storeName || '')
        .then((list) => {
          if (Array.isArray(list)) setIncomingOrders(list);
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (!authUser) return undefined;
    const isOrderForMyStore = (trx) => {
      if (!trx) return false;
      const myIds = new Set(
        [userStore?.id, userStore?.userId, authUser?.id].filter(Boolean).map((x) => String(x).trim())
      );
      const myStoreName = String(userStore?.storeName || '').trim().toLowerCase();
      return (
        (trx.sellerId && myIds.has(String(trx.sellerId).trim())) ||
        (myStoreName && String(trx.sellerStoreName || '').trim().toLowerCase() === myStoreName)
      );
    };

    const handleNewSellerOrder = (newTrx) => {
      if (!newTrx?.id || !isOrderForMyStore(newTrx)) return;
      setIncomingOrders((prev) => {
        if (prev.some((o) => o && o.id === newTrx.id)) return prev;
        playUserNoticeSound();
        onShowToast?.(`🔔 Pesanan masuk baru #${newTrx.id}: ${newTrx.productName}!`, 'fa-bell text-warning');
        return [newTrx, ...prev];
      });
    };

    const unsubOrders = subscribeSellerOrdersSocket({
      onOrderIncoming: handleNewSellerOrder,
      onOrderUpdated: (updated) => {
        if (!updated?.id) return;
        setIncomingOrders((prev) => {
          if (!prev.some((o) => o && o.id === updated.id)) return prev;
          return prev.map((o) => (o && o.id === updated.id ? updated : o));
        });
      },
      onProductUpdated: () => {
        refreshSellerData();
      }
    });

    const syncOrdersFromMerged = () => {
      const targetId = userStore?.id || authUser?.id;
      if (!targetId) return;
      fetchSellerIncomingOrdersMerged(targetId, userStore?.storeName || '')
        .then((list) => {
          if (Array.isArray(list)) setIncomingOrders(list);
        })
        .catch(() => {});
    };

    const handleCustomTrx = (e) => {
      const type = e?.detail?.type;
      const newTrx = e?.detail?.data?.newTrx || e?.detail?.newTrx;
      if (type === 'NEW_TRANSACTION' && newTrx) {
        handleNewSellerOrder(newTrx);
      } else {
        syncOrdersFromMerged();
      }
    };
    window.addEventListener('chaiz_trx_updated', handleCustomTrx);

    const handleStorage = (e) => {
      if (e?.key === 'chaiz_transactions') syncOrdersFromMerged();
    };
    window.addEventListener('storage', handleStorage);

    let bc = null;
    try {
      if ('BroadcastChannel' in window) {
        bc = new BroadcastChannel('chaiz_admin_sync');
        bc.onmessage = (ev) => {
          const type = ev.data?.type;
          if (type === 'NEW_TRANSACTION') {
            const newTrx = ev.data?.data?.newTrx || ev.data?.newTrx;
            if (newTrx) handleNewSellerOrder(newTrx);
            else syncOrdersFromMerged();
          } else if (type === 'TRANSACTION_FULFILLED' || type === 'TRANSACTION_REJECTED' || type === 'TRANSACTION_RATED') {
            syncOrdersFromMerged();
          }
        };
      }
    } catch {}

    const unsubFirebaseTrx = listenToFirebase('transactions', (cloudData) => {
      if (!cloudData || typeof cloudData !== 'object') return;
      const arr = (Array.isArray(cloudData) ? cloudData : Object.values(cloudData))
        .filter((t) => t && t.id && isOrderForMyStore(t))
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setIncomingOrders((prev) => {
        if (prev.length > 0) {
          const prevIds = new Set(prev.map((p) => p?.id).filter(Boolean));
          const brandNew = arr.find((o) => !prevIds.has(o.id) && o.status === 'processing');
          if (brandNew) {
            playUserNoticeSound();
            onShowToast?.(`🔔 Pesanan masuk baru #${brandNew.id}: ${brandNew.productName}!`, 'fa-bell text-warning');
          }
        }
        return arr;
      });
    });

    return () => {
      unsubOrders?.();
      unsubFirebaseTrx?.();
      window.removeEventListener('chaiz_trx_updated', handleCustomTrx);
      window.removeEventListener('storage', handleStorage);
      if (bc) bc.close();
    };
  }, [authUser?.id, userStore?.id, userStore?.userId, userStore?.storeName]);

  useEffect(() => {
    if (!authUser) return undefined;
    refreshSellerData();
    syncSellerStoresFromCloud().then(refreshSellerData).catch(() => {});
    syncSellerWithdrawalsFromCloud().then(refreshSellerData).catch(() => {});
    syncDepositsFromCloud().then(refreshSellerData).catch(() => {});
    syncUserTransactionsFromCloud(authUser).then(refreshSellerData).catch(() => {});
    syncProductRatingsFromCloud().then(() => setRatingsTick((t) => t + 1)).catch(() => {});
    syncUserWalletBalance(authUser)
      .then((bal) => {
        if (typeof bal === 'number' && !isNaN(bal)) onUpdateUser?.({ chaizMoney: bal });
      })
      .catch(() => {});

    const unsubStores = listenToSellerUpdates(refreshSellerData);
    const unsubWd = listenToSellerWithdrawals(refreshSellerData);
    const unsubRatings = listenToProductRatings(() => setRatingsTick((t) => t + 1));
    return () => {
      unsubStores?.();
      unsubWd?.();
      unsubRatings?.();
    };
  }, [authUser?.id, authUser?.email]);

  const combinedRatings = useMemo(() => getAllCombinedRatingEntries(), [ratingsTick]);

  const currentWalletBalance = Math.max(0, Number(authUser?.chaizMoney) || 0);
  const pendingWithdrawalSum = useMemo(
    () =>
      withdrawals
        .filter((w) => w && w.status === 'pending')
        .reduce((sum, w) => sum + (Number(w.amount) || 0), 0),
    [withdrawals]
  );
  const availableWithdrawBalance = Math.max(0, currentWalletBalance - pendingWithdrawalSum);

  const selectedRegMethod = getWithdrawalMethodInfo(regPayoutMethodId);
  const selectedWdMethod = getWithdrawalMethodInfo(wdMethodId);

  const totalChapters = SELLER_POLICIES_CHAPTERS.length;
  const isAllPoliciesRead = agreePolicies || readChapterIds.size >= totalChapters;
  const isAllDeclarationsChecked = agreePolicies && agreeAccuracy && agreeService;

  const handleToggleChapterRead = (chapterId) => {
    setReadChapterIds((prev) => {
      const next = new Set(prev);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      if (next.size >= totalChapters) {
        setAgreePolicies(true);
      }
      return next;
    });
  };

  const handleMarkAllChaptersRead = () => {
    setReadChapterIds(new Set(SELLER_POLICIES_CHAPTERS.map((c) => c.id)));
    setAgreePolicies(true);
    if (policyScrollRef.current) {
      policyScrollRef.current.scrollTo({
        top: policyScrollRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  };

  const handlePolicyScroll = (e) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 24) {
      setReadChapterIds(new Set(SELLER_POLICIES_CHAPTERS.map((c) => c.id)));
    }
  };

  const handleAppendSalesExample = (example) => {
    setRegSalesType((prev) => {
      const clean = prev.trim();
      if (!clean) return example;
      if (clean.toLowerCase().includes(example.toLowerCase())) return prev;
      return `${clean}, ${example}`;
    });
  };

  const handleRegLogoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await prepareStoreLogoDataUrl(file);
      setRegStoreLogoUrl(compressed);
      onShowToast?.('Logo toko berhasil dipasang.', 'fa-image text-success');
    } catch (err) {
      onShowToast?.(err.message || 'Gagal memproses foto logo, silakan pilih gambar JPG/PNG lain.', 'fa-triangle-exclamation text-warning');
    } finally {
      e.target.value = '';
    }
  };

  const handlePendingLogoUpdate = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !userStore) return;
    try {
      const compressed = await prepareStoreLogoDataUrl(file);
      const updated = await updateUserStore(userStore.id, { avatar: compressed });
      if (updated) {
        setUserStore(updated);
        onShowToast?.('Logo toko berhasil diperbarui!', 'fa-circle-check text-success');
      }
    } catch (err) {
      onShowToast?.(err.message || 'Gagal memperbarui logo toko.', 'fa-triangle-exclamation text-warning');
    } finally {
      e.target.value = '';
    }
  };

  const handleStartReapply = () => {
    if (userStore) {
      setRegStoreName(userStore.storeName || '');
      setRegSalesType(userStore.salesType || userStore.categoryLabel || '');
      setRegCity(userStore.city || '');
      setRegSlogan(userStore.slogan || '');
      setRegWarrantyPolicy(userStore.warrantyPolicy || WARRANTY_SUGGESTIONS[0]);
      setRegStockSource(userStore.stockSource || '');
      setRegExperienceDesc(userStore.experienceDesc || '');
      setRegOperatingHours(userStore.operatingHours || OPERATING_HOURS_SUGGESTIONS[0]);
      setRegFullNameLegal(userStore.fullNameLegal || authUser?.name || '');
      setRegDisplayName(userStore.displayName || authUser?.name || '');
      setRegPhone(userStore.phone || authUser?.whatsapp || '');
      setRegBackupContact(userStore.backupContact || '');
      setRegSocialLink(userStore.socialLink || '');
      setRegStoreLogoUrl(isValidPhotoUrl(userStore.avatar) ? userStore.avatar : '');
      setRegPayoutMethodId(userStore.payoutMethodId || 'ewallet_dana');
      setRegPayoutAccountNumber(userStore.payoutAccountNumber || '');
      setRegPayoutAccountName(userStore.payoutAccountName || authUser?.name || '');
      setRegPayoutBankBranch(userStore.payoutBankBranch || '');
    }
    setRegError('');
    setIsReapplyingRejected(true);
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setRegError('');
    if (!authUser) {
      onOpenLogin?.();
      return;
    }
    if (!agreePolicies) {
      const msg = 'Centang persetujuan bahwa Anda sudah membaca ringkasan aturan seller di Bagian 5.';
      setRegError(msg);
      onShowToast?.(msg, 'fa-book-open text-warning');
      return;
    }
    if (!isAllDeclarationsChecked) {
      const msg = 'Harap centang ketiga kotak persetujuan simpel di Bagian 5 sebelum mengirim formulir.';
      setRegError(msg);
      onShowToast?.(msg, 'fa-triangle-exclamation text-warning');
      return;
    }

    const sellerHandle =
      authUser.username || (authUser.name ? authUser.name.toLowerCase().replace(/[^a-z0-9]/g, '_') : 'penjual');

    setIsSubmittingReg(true);
    try {
      const newStore = await registerUserStore(authUser.id, {
        storeName: regStoreName,
        salesType: regSalesType,
        slogan: regSlogan,
        phone: regPhone,
        backupContact: regBackupContact,
        city: regCity,
        displayName: regDisplayName,
        fullNameLegal: regFullNameLegal,
        socialLink: regSocialLink,
        stockSource: regStockSource,
        experienceDesc: regExperienceDesc,
        operatingHours: regOperatingHours,
        payoutMethodId: regPayoutMethodId,
        payoutAccountNumber: regPayoutAccountNumber,
        payoutAccountName: regPayoutAccountName,
        payoutBankBranch: regPayoutBankBranch,
        warrantyPolicy: regWarrantyPolicy,
        policiesReadCount: Math.max(readChapterIds.size, totalChapters),
        digitalSignatureName: regDigitalSig,
        ownerName: authUser.name || regFullNameLegal,
        ownerUsername: sellerHandle,
        ownerEmail: authUser.email || '',
        avatar: regStoreLogoUrl || authUser.picture || '',
        agreedTerms: true
      });
      setUserStore(newStore);
      setIsReapplyingRejected(false);
      onShowToast?.(
        `✅ Pendaftaran toko "${newStore.storeName}" berhasil dikirim! Menunggu ACC Admin.`,
        'fa-clock text-cyan'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg = err.message || 'Gagal mengirim formulir pendaftaran toko.';
      setRegError(msg);
      onShowToast?.(msg, 'fa-triangle-exclamation text-warning');
    } finally {
      setIsSubmittingReg(false);
    }
  };

  const handleOpenWithdrawModal = () => {
    if (!userStore) return;
    setWdMethodId(userStore.payoutMethodId || 'ewallet_dana');
    setWdDestNumber(userStore.payoutAccountNumber || userStore.phone || '');
    setWdDestName(userStore.payoutAccountName || userStore.fullNameLegal || authUser?.name || '');
    const defaultAmt = availableWithdrawBalance >= 3000 ? Math.min(availableWithdrawBalance, 50000) : 0;
    setWdAmountInput(defaultAmt > 0 ? formatRupiahInput(defaultAmt) : '');
    setWdNote('');
    setIsWithdrawModalOpen(true);
  };

  const handleOpenMandatoryCredSetup = () => {
    setCredUsernameInput(
      authUser?.username || (authUser?.name ? authUser.name.toLowerCase().replace(/[^a-z0-9]/g, '_') : '')
    );
    setCredPasswordInput('');
    setCredConfirmInput('');
    setCredErrorMsg('');
    setIsCredSetupOpen(true);
  };

  const handleSubmitMandatoryCreds = async (e) => {
    e.preventDefault();
    if (!authUser) return;
    setCredErrorMsg('');
    setIsSavingCreds(true);
    try {
      const res = await setupUsernamePasswordVerification(authUser, {
        username: normalizeUsername(credUsernameInput),
        password: credPasswordInput,
        confirmPassword: credConfirmInput
      });
      setIsSavingCreds(false);
      if (!res.success) {
        setCredErrorMsg(res.message || 'Gagal menyimpan username & password.');
        return;
      }
      onUpdateUser?.(res.updatedUserFields);
      setIsCredSetupOpen(false);
      onShowToast?.(
        `🔒 @${res.updatedUserFields.username} aktif! Kini bisa masuk tanpa Gmail & memproses Pesanan.`,
        'fa-shield-check text-success'
      );
    } catch {
      setIsSavingCreds(false);
      setCredErrorMsg('Terjadi kendala saat menyimpan username & password.');
    }
  };

  const handleSubmitWithdrawal = async (e) => {
    e.preventDefault();
    if (!userStore || isSubmittingWd) return;
    const amount = parseRupiahDigits(wdAmountInput);
    if (isNaN(amount) || amount < 1000) {
      onShowToast?.('Minimal pencairan uang adalah Rp 1.000.', 'fa-triangle-exclamation text-warning');
      return;
    }

    setIsSubmittingWd(true);
    try {
      const res = await submitSellerWithdrawal({
        sellerStore: userStore,
        userRecord: authUser,
        amount,
        methodId: wdMethodId,
        destinationNumber: wdDestNumber,
        destinationName: wdDestName,
        note: wdNote
      });
      if (res.success) {
        refreshSellerData();
        setIsWithdrawModalOpen(false);
        onShowToast?.(
          `🏦 Ajuan pencairan ${formatRupiah(amount)} via ${res.withdrawal.methodLabel} terkirim ke Admin!`,
          'fa-circle-check text-success'
        );
      } else {
        onShowToast?.(res.message || 'Gagal mengajukan pencairan uang.', 'fa-triangle-exclamation text-warning');
      }
    } finally {
      setIsSubmittingWd(false);
    }
  };

  const handleToggleStoreOpenClosed = async () => {
    if (!userStore || (userStore.status !== 'open' && userStore.status !== 'closed')) return;
    if (userStore.status === 'closed' && userStore.rejectionReason) {
      onShowToast?.(
        `Status toko dikunci Admin: ${userStore.rejectionReason}`,
        'fa-shield-halved text-warning'
      );
      return;
    }
    const nextStatus = userStore.status === 'closed' ? 'open' : 'closed';
    const updated = await updateUserStore(userStore.id, { status: nextStatus });
    if (updated) {
      setUserStore(updated);
      onShowToast?.(
        nextStatus === 'open' ? '🟢 Toko sekarang BUKA & menerima pesanan!' : '🔴 Toko ditutup sementara.',
        'fa-store text-cyan'
      );
    }
  };

  const handleSaveEditStore = async (e) => {
    e.preventDefault();
    if (!userStore || !editStoreName.trim()) return;
    const updated = await updateUserStore(userStore.id, {
      storeName: editStoreName.trim(),
      slogan: editSlogan.trim(),
      phone: editPhone.trim(),
      avatar: editStoreAvatar || ''
    });
    if (updated) {
      setUserStore(updated);
      setHeroLogoError(false);
      setIsEditModalOpen(false);
      onShowToast?.('Pengaturan & logo toko diperbarui.', 'fa-circle-check text-success');
    }
  };

  const handleQuickHeroLogoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !userStore) return;
    try {
      const logoUrl = await prepareStoreLogoDataUrl(file);
      const updated = await updateUserStore(userStore.id, { avatar: logoUrl });
      if (updated) {
        setUserStore(updated);
        setHeroLogoError(false);
        onShowToast?.('Logo toko berhasil diubah!', 'fa-camera text-success');
      }
    } catch (err) {
      onShowToast?.(err?.message || 'Gagal mengunggah logo toko.', 'fa-triangle-exclamation text-warning');
    } finally {
      e.target.value = '';
    }
  };

  const handleModalLogoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const logoUrl = await prepareStoreLogoDataUrl(file);
      setEditStoreAvatar(logoUrl);
    } catch (err) {
      onShowToast?.(err?.message || 'Gagal memproses foto logo toko.', 'fa-triangle-exclamation text-warning');
    } finally {
      e.target.value = '';
    }
  };

  const isStoreApproved = userStore && (userStore.status === 'open' || userStore.status === 'closed');
  const isStorePending = userStore && userStore.status === 'pending' && !isReapplyingRejected;
  const isStoreRejected = userStore && userStore.status === 'rejected' && !isReapplyingRejected;

  return (
    <section className="seller-dedicated-page">
      <div className="container seller-page-container">
        {authUser && !authUser.usernameVerified && (
          <div className="mandatory-cred-banner" style={{ marginBottom: '20px' }}>
            <div className="mandatory-cred-left">
              <div className="mandatory-cred-icon">
                <i className="fa-solid fa-shield-halved"></i>
              </div>
              <div>
                <strong>
                  PERINGATAN KEAMANAN SELLER: WAJIB DAFTARKAN USERNAME &amp; PASSWORD
                </strong>
                <p>
                  Demi menjaga keamanan toko, saldo, dan akses pesanan Anda: segera daftarkan <strong>@username &amp; password</strong> sekarang agar akun tetap bisa dibuka saat Gmail tidak ada dan saat memproses Pesanan.
                </p>
              </div>
            </div>
            <button type="button" className="btn-mandatory-red" onClick={handleOpenMandatoryCredSetup}>
              <i className="fa-solid fa-key"></i>
              <span>Daftar Username &amp; Password</span>
            </button>
          </div>
        )}

        {!authUser ? (
          <div className="seller-auth-empty-card">
            <div className="seller-auth-icon">
              <i className="fa-solid fa-user-lock"></i>
            </div>
            <h2>Masuk Terlebih Dahulu di Portal Seller</h2>
            <p>
              Halaman pendaftaran Seller Toko berada pada portal terpisah demi keamanan anti-penipuan. Silakan masuk menggunakan akun ChaizStore Anda untuk melanjutkan pengisian formulir &amp; membaca kebijakan.
            </p>
            <div className="seller-pending-footer">
              <button type="button" className="btn btn-primary" onClick={onOpenLogin}>
                <i className="fa-solid fa-right-to-bracket"></i>
                <span>Masuk Akun Sekarang</span>
              </button>
              <button type="button" className="btn-seller-nav-home" onClick={onBackToStore}>
                <span>Kembali ke Beranda</span>
              </button>
            </div>
          </div>
        ) : isStorePending ? (
          /* STATE: MENUNGGU ADMIN MEMBACA FORMULIR */
          <div className="seller-pending-review-wrap">
            <div className="seller-pending-card">
              <div className="seller-pending-icon">
                <i className="fa-solid fa-hourglass-half"></i>
              </div>
              <span className="seller-status-pill-pending">
                <i className="fa-solid fa-clock"></i> Menunggu Persetujuan Admin
              </span>
              <h1>Formulir Toko &ldquo;{userStore.storeName}&rdquo; Sedang Ditinjau Admin</h1>
              <p className="seller-pending-desc">
                Seluruh data pengelola, profil toko, jenis penjualan, metode pencairan, dan persetujuan aturan seller sudah diterima. Admin akan meninjau pengajuan Anda secara singkat sebelum toko diaktifkan.
              </p>

              <div className="seller-review-progress">
                <div className="review-step is-done">
                  <span className="step-dot"><i className="fa-solid fa-check"></i></span>
                  <strong>1. Formulir Terkirim</strong>
                </div>
                <div className="review-line is-active"></div>
                <div className="review-step is-current">
                  <span className="step-dot"><i className="fa-solid fa-eye"></i></span>
                  <strong>2. Dicek Singkat oleh Admin</strong>
                </div>
                <div className="review-line"></div>
                <div className="review-step">
                  <span className="step-dot"><i className="fa-solid fa-store"></i></span>
                  <strong>3. Toko Aktif &amp; Siap Jualan</strong>
                </div>
              </div>

              <div className="seller-submitted-summary">
                <div className="summary-item">
                  <span>Nama Toko</span>
                  <strong>{userStore.storeName}</strong>
                </div>
                <div className="summary-item">
                  <span>Jenis Penjualan (Ditulis Sendiri)</span>
                  <strong>{userStore.salesType || userStore.categoryLabel}</strong>
                </div>
                <div className="summary-item">
                  <span>Nama Pengelola Toko</span>
                  <strong>{userStore.fullNameLegal || userStore.ownerName}</strong>
                </div>
                <div className="summary-item">
                  <span>Domisili &amp; WhatsApp</span>
                  <strong>{userStore.city} &bull; {userStore.phone}</strong>
                </div>
                <div className="summary-item">
                  <span>Asal / Keterangan Stok</span>
                  <strong>{userStore.stockSource || '-'}</strong>
                </div>
                <div className="summary-item">
                  <span>Metode &amp; Rekening Pencairan</span>
                  <strong>
                    {userStore.payoutMethodLabel} &bull; {userStore.payoutAccountNumber} (a.n {userStore.payoutAccountName})
                  </strong>
                </div>
                <div className="summary-item">
                  <span>Persetujuan Aturan Seller</span>
                  <strong>
                    {userStore.policiesReadCount || totalChapters} Bagian Disetujui &bull; Atas Nama: {userStore.digitalSignatureName || userStore.fullNameLegal}
                  </strong>
                </div>
                <div className="summary-item">
                  <span>Jaminan Garansi</span>
                  <strong>{userStore.warrantyPolicy || '-'}</strong>
                </div>
                <div className="summary-item">
                  <span>Logo / Foto Profil Toko (Opsional)</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px', flexWrap: 'wrap' }}>
                    {isValidPhotoUrl(userStore.avatar) ? (
                      <img
                        src={userStore.avatar}
                        alt="Logo Toko"
                        style={{ width: '56px', height: '56px', objectFit: 'cover', borderRadius: '12px', border: '1px solid #cbd5e1' }}
                      />
                    ) : (
                      <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Menggunakan inisial toko (bisa tambah logo kapan saja)</span>
                    )}
                    <label htmlFor="pendingLogoUpload" className="btn-seller-refresh" style={{ cursor: 'pointer', padding: '7px 12px', fontSize: '0.78rem' }}>
                      <i className="fa-solid fa-camera"></i>
                      <span>{isValidPhotoUrl(userStore.avatar) ? 'Ubah Logo Toko' : 'Pasang Logo Toko (Opsional)'}</span>
                    </label>
                  </div>
                  <input
                    id="pendingLogoUpload"
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handlePendingLogoUpdate}
                  />
                </div>
              </div>

              <div className="seller-pending-footer">
                <button
                  type="button"
                  className="btn-seller-refresh"
                  onClick={() => {
                    syncSellerStoresFromCloud().then(refreshSellerData);
                    onShowToast?.('Status verifikasi terbaru berhasil dimuat.', 'fa-arrows-rotate text-cyan');
                  }}
                >
                  <i className="fa-solid fa-arrows-rotate"></i>
                  <span>Cek Status Terbaru</span>
                </button>
                <button type="button" className="btn-seller-nav-home" onClick={onBackToProfile}>
                  <span>Kembali ke Profil ChaizStore</span>
                </button>
              </div>
            </div>
          </div>
        ) : !isStoreApproved ? (
          /* STATE: FORMULIR PENDAFTARAN SELLER SIMPEL MULTI-BAGIAN (TANPA KTP) */
          <div className="seller-fullform-wrap">
            <div className="seller-reg-hero">
              <span className="seller-reg-tag">
                <i className="fa-solid fa-store"></i> Buka Toko Seller Gratis &bull; Tanpa KTP
              </span>
              <h1>Daftar Jadi Seller ChaizStore</h1>
              <p>
                Formulir pendaftaran sekarang lebih simpel, santai, dan <strong>tanpa perlu KTP</strong>! Cukup isi lengkap 5 bagian singkat di bawah ini mulai dari kontak aktif, profil toko, keterangan stok, hingga rekening pencairan saldo agar Admin mudah meninjau toko Anda.
              </p>
            </div>

            {isStoreRejected && (
              <div className="seller-rejected-banner">
                <div className="rejected-banner-icon">
                  <i className="fa-solid fa-circle-xmark"></i>
                </div>
                <div>
                  <strong>Pengajuan Sebelumnya Perlu Diperbaiki</strong>
                  <p>{userStore.rejectionReason || 'Ada beberapa data yang perlu dilengkapi ulang.'}</p>
                  <button type="button" className="btn-reapply-store" onClick={handleStartReapply}>
                    <i className="fa-solid fa-pen-to-square"></i>
                    <span>Perbaiki Formulir &amp; Ajukan Ulang</span>
                  </button>
                </div>
              </div>
            )}

            {(!isStoreRejected || isReapplyingRejected) && (
              <form className="seller-comfortable-form" onSubmit={handleRegisterSubmit}>
                {/* BAGIAN 1: DATA PENGELOLA & KONTAK AKTIF */}
                <div className="seller-form-step-card">
                  <div className="step-card-header">
                    <span className="step-number-pill">1</span>
                    <div>
                      <h3>Data Pengelola &amp; Kontak Aktif</h3>
                      <p>Tanpa KTP! Cukup isi nama dan kontak aktif agar Admin &amp; pembeli mudah menghubungi</p>
                    </div>
                  </div>

                  <div className="seller-form-grid-2">
                    <div className="sform-field">
                      <label htmlFor="regFullNameLegal">Nama Lengkap Pengelola *</label>
                      <input
                        id="regFullNameLegal"
                        type="text"
                        required
                        minLength={2}
                        value={regFullNameLegal}
                        onChange={(e) => setRegFullNameLegal(e.target.value)}
                        placeholder="Masukkan nama lengkap Anda (min. 2 huruf)"
                      />
                    </div>

                    <div className="sform-field">
                      <label htmlFor="regDisplayName">Nama Panggilan / Sapaan Seller *</label>
                      <input
                        id="regDisplayName"
                        type="text"
                        required
                        value={regDisplayName}
                        onChange={(e) => setRegDisplayName(e.target.value)}
                        placeholder="Nama panggilan saat Admin atau pembeli menyapa"
                      />
                    </div>
                  </div>

                  <div className="seller-form-grid-2">
                    <div className="sform-field">
                      <label htmlFor="regPhone">Nomor WhatsApp Utama Aktif *</label>
                      <input
                        id="regPhone"
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="Contoh: 081234567890"
                      />
                    </div>

                    <div className="sform-field">
                      <label htmlFor="regBackupContact">Kontak Cadangan (Telegram / No. WA ke-2)</label>
                      <input
                        id="regBackupContact"
                        type="text"
                        value={regBackupContact}
                        onChange={(e) => setRegBackupContact(e.target.value)}
                        placeholder="Contoh: @telegram_saya / 0898xxxxxxx (opsional)"
                      />
                    </div>
                  </div>

                  <div className="seller-form-grid-2">
                    <div className="sform-field">
                      <label htmlFor="regEmailView">Email Akun Terdaftar</label>
                      <input
                        id="regEmailView"
                        type="email"
                        readOnly
                        value={authUser.email || '-'}
                      />
                    </div>

                    <div className="sform-field">
                      <label htmlFor="regCity">Kota / Area Domisili *</label>
                      <input
                        id="regCity"
                        type="text"
                        required
                        minLength={2}
                        value={regCity}
                        onChange={(e) => setRegCity(e.target.value)}
                        placeholder="Contoh: Bandung / Jakarta Selatan / Surabaya"
                      />
                    </div>
                  </div>

                  <div className="seller-form-grid-2">
                    <div className="sform-field">
                      <label htmlFor="regSocialLink">Akun Media Sosial / Link Jualan (Opsional)</label>
                      <input
                        id="regSocialLink"
                        type="text"
                        value={regSocialLink}
                        onChange={(e) => setRegSocialLink(e.target.value)}
                        placeholder="Contoh: @ig_toko / TikTok / Telegram (boleh dikosongkan)"
                      />
                    </div>

                    <div className="sform-field">
                      <label htmlFor="regLogoUpload">Logo / Foto Profil Toko (Opsional)</label>
                      <div className="sform-upload-box">
                        <label htmlFor="regLogoUpload" className="sform-upload-trigger">
                          <i className="fa-solid fa-image"></i>
                          <span>{isValidPhotoSrc(regStoreLogoUrl) ? 'Ganti Logo Toko' : 'Pasang Logo Toko (JPG/PNG)'}</span>
                        </label>
                        <input
                          id="regLogoUpload"
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={handleRegLogoChange}
                        />
                        {isValidPhotoSrc(regStoreLogoUrl) && (
                          <div className="sform-photo-preview-row">
                            <img src={regStoreLogoUrl} alt="Preview Logo Toko" />
                            <button type="button" className="btn-remove-photo" onClick={() => setRegStoreLogoUrl('')}>
                              Hapus Logo
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* BAGIAN 2: IDENTITAS TOKO & JENIS PENJUALAN */}
                <div className="seller-form-step-card">
                  <div className="step-card-header">
                    <span className="step-number-pill">2</span>
                    <div>
                      <h3>Nama Toko, Jam Buka &amp; Jenis Penjualan</h3>
                      <p>Tentukan nama toko Anda sendiri dan tuliskan produk atau jasa yang ingin dijual</p>
                    </div>
                  </div>

                  <div className="seller-form-grid-2">
                    <div className="sform-field">
                      <label htmlFor="regStoreName">Nama Toko yang Diajukan *</label>
                      <input
                        id="regStoreName"
                        type="text"
                        required
                        minLength={3}
                        maxLength={40}
                        value={regStoreName}
                        onChange={(e) => setRegStoreName(e.target.value)}
                        placeholder="Contoh: Arka Gaming & Digital Store"
                      />
                    </div>

                    <div className="sform-field">
                      <label htmlFor="regSlogan">Slogan / Deskripsi Singkat Toko</label>
                      <input
                        id="regSlogan"
                        type="text"
                        maxLength={100}
                        value={regSlogan}
                        onChange={(e) => setRegSlogan(e.target.value)}
                        placeholder="Contoh: Fast respon, aman & bergaransi (opsional)"
                      />
                    </div>
                  </div>

                  <div className="sform-field">
                    <label htmlFor="regOperatingHours">Jam Operasional &amp; Estimasi Respon *</label>
                    <input
                      id="regOperatingHours"
                      type="text"
                      required
                      value={regOperatingHours}
                      onChange={(e) => setRegOperatingHours(e.target.value)}
                      placeholder="Contoh: Setiap hari 08:00 - 22:00 WIB (Respon cepat)"
                    />
                    <div className="warranty-chips-row">
                      {OPERATING_HOURS_SUGGESTIONS.map((text) => (
                        <button
                          key={text}
                          type="button"
                          className="warranty-chip-btn"
                          onClick={() => setRegOperatingHours(text)}
                        >
                          + {text}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="sform-field">
                    <label htmlFor="regSalesType">
                      Jenis Penjualan Toko Anda (Ketik Sendiri atau Pilih Saran) *
                    </label>
                    <textarea
                      id="regSalesType"
                      rows={2}
                      required
                      minLength={2}
                      value={regSalesType}
                      onChange={(e) => setRegSalesType(e.target.value)}
                      placeholder="Tulis sendiri produk atau jasa yang dijual, contoh: Top Up Game MLBB & FF, Akun Streaming Netflix/Spotify, Jasa Joki..."
                    />
                    <div className="warranty-chips-row">
                      {SALES_TYPE_EXAMPLES.map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          className="warranty-chip-btn"
                          onClick={() => handleAppendSalesExample(ex)}
                        >
                          + Tambahkan: {ex}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* BAGIAN 3: ASAL STOK, PENGALAMAN & GARANSI TOKO */}
                <div className="seller-form-step-card">
                  <div className="step-card-header">
                    <span className="step-number-pill">3</span>
                    <div>
                      <h3>Asal Stok, Pengalaman &amp; Komitmen Garansi</h3>
                      <p>Beri tahu Admin sedikit tentang stok dagangan dan layanan garansi ke pembeli</p>
                    </div>
                  </div>

                  <div className="seller-form-grid-2">
                    <div className="sform-field">
                      <label htmlFor="regStockSource">Asal / Keterangan Stok Produk *</label>
                      <textarea
                        id="regStockSource"
                        rows={2}
                        required
                        minLength={2}
                        value={regStockSource}
                        onChange={(e) => setRegStockSource(e.target.value)}
                        placeholder="Contoh: Stok pribadi / Supplier resmi / Reseller langsung..."
                      />
                      <div className="warranty-chips-row">
                        {STOCK_SOURCE_SUGGESTIONS.map((text) => (
                          <button
                            key={text}
                            type="button"
                            className="warranty-chip-btn"
                            onClick={() => setRegStockSource(text)}
                          >
                            + {text}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="sform-field">
                      <label htmlFor="regExperience">Pengalaman Berjualan (Opsional)</label>
                      <textarea
                        id="regExperience"
                        rows={2}
                        value={regExperienceDesc}
                        onChange={(e) => setRegExperienceDesc(e.target.value)}
                        placeholder="Ceritakan singkat (misal: Baru mulai jualan di ChaizStore / Sudah 1 tahun jualan top up)"
                      />
                    </div>
                  </div>

                  <div className="sform-field">
                    <label htmlFor="regWarranty">Komitmen Garansi &amp; Layanan Pembeli *</label>
                    <textarea
                      id="regWarranty"
                      rows={2}
                      required
                      minLength={4}
                      value={regWarrantyPolicy}
                      onChange={(e) => setRegWarrantyPolicy(e.target.value)}
                      placeholder="Tuliskan komitmen garansi toko Anda (atau klik salah satu saran di bawah)..."
                    />
                    <div className="warranty-chips-row">
                      {WARRANTY_SUGGESTIONS.map((text) => (
                        <button
                          key={text}
                          type="button"
                          className="warranty-chip-btn"
                          onClick={() => setRegWarrantyPolicy(text)}
                        >
                          + {text}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* BAGIAN 4: METODE & AKUN PENCAIRAN SALDO */}
                <div className="seller-form-step-card">
                  <div className="step-card-header">
                    <span className="step-number-pill">4</span>
                    <div>
                      <h3>Metode &amp; Akun Pencairan Saldo</h3>
                      <p>Pilih tujuan pencairan hasil jualan &amp; gaji seller sesuai metode di website ChaizStore</p>
                    </div>
                  </div>

                  <div className="sform-field">
                    <label htmlFor="regPayoutMethod">Pilih Metode Pencairan (Sesuai Method di Web) *</label>
                    <select
                      id="regPayoutMethod"
                      value={regPayoutMethodId}
                      onChange={(e) => setRegPayoutMethodId(e.target.value)}
                    >
                      {WITHDRAWAL_METHODS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="seller-form-grid-2">
                    <div className="sform-field">
                      <label htmlFor="regPayoutAcc">Nomor Rekening / E-Wallet Tujuan *</label>
                      <input
                        id="regPayoutAcc"
                        type="text"
                        required
                        minLength={4}
                        value={regPayoutAccountNumber}
                        onChange={(e) => setRegPayoutAccountNumber(e.target.value)}
                        placeholder={selectedRegMethod.placeholder}
                      />
                    </div>

                    <div className="sform-field">
                      <label htmlFor="regPayoutName">Nama Pemilik Rekening / Akun *</label>
                      <input
                        id="regPayoutName"
                        type="text"
                        required
                        minLength={2}
                        value={regPayoutAccountName}
                        onChange={(e) => setRegPayoutAccountName(e.target.value)}
                        placeholder="Nama penerima di rekening / akun E-Wallet Anda"
                      />
                    </div>
                  </div>

                  <div className="sform-field">
                    <label htmlFor="regPayoutBranch">Nama Bank / Cabang / Catatan Pencairan (Opsional)</label>
                    <input
                      id="regPayoutBranch"
                      type="text"
                      value={regPayoutBankBranch}
                      onChange={(e) => setRegPayoutBankBranch(e.target.value)}
                      placeholder="Contoh: Bank BCA / Akun DANA aktif (opsional)"
                    />
                  </div>
                </div>

                {/* BAGIAN 5: ATURAN SELLER SIMPEL & PERSETUJUAN */}
                <div className="seller-form-step-card seller-policy-step-card">
                  <div className="step-card-header">
                    <span className="step-number-pill">5</span>
                    <div style={{ flex: 1 }}>
                      <h3>Ringkasan Aturan Seller &amp; Persetujuan Sederhana</h3>
                      <p>Aturan singkat agar jual-beli tetap nyaman untuk Seller &amp; pembeli</p>
                    </div>
                    <span className={`policy-progress-pill ${isAllPoliciesRead ? 'is-complete' : ''}`}>
                      <i className={`fa-solid ${isAllPoliciesRead ? 'fa-circle-check' : 'fa-book-open'}`}></i>
                      <span>
                        {isAllPoliciesRead
                          ? `${totalChapters}/${totalChapters} Bagian Dipahami`
                          : `${readChapterIds.size}/${totalChapters} Bagian Ditandai`}
                      </span>
                    </span>
                  </div>

                  {/* Ringkasan Aturan Simpel */}
                  <div
                    ref={policyScrollRef}
                    onScroll={handlePolicyScroll}
                    className="seller-policy-document-box"
                  >
                    <div className="policy-doc-intro">
                      <strong>ATURAN RINGKAS SELLER CHAIZSTORE</strong>
                      <p>
                        Cukup pahami poin utama di bawah ini: pendaftaran gratis &amp; simpel, produk sesuai deskripsi, siap melayani garansi, dan dana masuk ke Dompet ChaizStore.
                      </p>
                    </div>

                    {SELLER_POLICIES_CHAPTERS.map((chap) => {
                      const isRead = agreePolicies || readChapterIds.has(chap.id);
                      return (
                        <article key={chap.id} className={`policy-chapter-card ${isRead ? 'is-read' : ''}`}>
                          <div className="policy-chapter-head">
                            <div>
                              <span className="policy-chapter-num">{chap.chapter}</span>
                              <h4>{chap.title}</h4>
                            </div>
                            <button
                              type="button"
                              className={`btn-mark-chapter ${isRead ? 'is-read' : ''}`}
                              onClick={() => handleToggleChapterRead(chap.id)}
                            >
                              <i className={`fa-solid ${isRead ? 'fa-circle-check' : 'fa-check'}`}></i>
                              <span>{isRead ? 'Sudah Dibaca' : 'Tandai Dibaca'}</span>
                            </button>
                          </div>
                          <ol className="policy-chapter-points">
                            {chap.points.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ol>
                        </article>
                      );
                    })}
                  </div>

                  <div className="policy-read-actions-bar">
                    <button
                      type="button"
                      className="btn-read-all-policies"
                      onClick={handleMarkAllChaptersRead}
                    >
                      <i className="fa-solid fa-check-double"></i>
                      <span>Tandai Semua Aturan Sudah Dibaca</span>
                    </button>
                  </div>

                  {/* 3 Kotak Persetujuan Simpel */}
                  <div className="seller-declarations-stack">
                    <label className="seller-agree-check">
                      <input
                        type="checkbox"
                        checked={agreePolicies}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setAgreePolicies(checked);
                          if (checked) {
                            setReadChapterIds(new Set(SELLER_POLICIES_CHAPTERS.map((c) => c.id)));
                          }
                        }}
                      />
                      <span>
                        <strong>[1] Pahami Aturan Seller:</strong> Saya sudah membaca dan menyetujui 5 bagian aturan ringkas Seller ChaizStore di atas.
                      </span>
                    </label>

                    <label className="seller-agree-check">
                      <input
                        type="checkbox"
                        checked={agreeAccuracy}
                        onChange={(e) => setAgreeAccuracy(e.target.checked)}
                      />
                      <span>
                        <strong>[2] Data &amp; Rekening Valid:</strong> Saya mengisi data pengelola, nomor WhatsApp, jenis penjualan, dan tujuan pencairan saldo dengan benar.
                      </span>
                    </label>

                    <label className="seller-agree-check">
                      <input
                        type="checkbox"
                        checked={agreeService}
                        onChange={(e) => setAgreeService(e.target.checked)}
                      />
                      <span>
                        <strong>[3] Produk Amanah &amp; Garansi Pembeli:</strong> Saya siap menjual produk/jasa yang jelas sumbernya, memberi deskripsi jujur, dan membantu klaim garansi sesuai aturan toko.
                      </span>
                    </label>
                  </div>

                  <div className="sform-field">
                    <label htmlFor="regDigitalSig">
                      Nama Konfirmasi Persetujuan *
                    </label>
                    <input
                      id="regDigitalSig"
                      type="text"
                      required
                      minLength={2}
                      value={regDigitalSig}
                      onChange={(e) => setRegDigitalSig(e.target.value)}
                      placeholder={`Ketik nama Anda sebagai tanda setuju (mis: ${regFullNameLegal || 'Arka'})`}
                    />
                  </div>

                  {regError && (
                    <div className="seller-form-error-box">
                      <i className="fa-solid fa-triangle-exclamation"></i>
                      <span>{regError}</span>
                    </div>
                  )}

                  <div className="seller-form-submit-row">
                    <button type="button" className="btn-seller-nav-home" onClick={onBackToProfile}>
                      Kembali ke Profil
                    </button>
                    <button
                      type="submit"
                      className="btn-seller-submit-primary"
                      disabled={isSubmittingReg}
                    >
                      <i className={`fa-solid ${isSubmittingReg ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
                      <span>
                        {isSubmittingReg
                          ? 'Mengirim Pendaftaran Toko...'
                          : 'Kirim Formulir Pendaftaran Toko'}
                      </span>
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        ) : (
          /* STATE: SELLER SUDAH DISETUJUI ADMIN (DASHBOARD PENUH TOKO SAYA & PENCAIRAN) */
          <div className="seller-approved-dashboard">
            <div className="seller-dash-hero">
              <div className="seller-dash-identity">
                <div className="seller-dash-avatar-wrap">
                  <div className="seller-dash-avatar">
                    {isValidPhotoUrl(userStore.avatar) && !heroLogoError ? (
                      <img
                        src={userStore.avatar}
                        alt={userStore.storeName || 'Logo Toko'}
                        className="seller-dash-avatar-img"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroLogoError(true)}
                      />
                    ) : (
                      <i className="fa-solid fa-store"></i>
                    )}
                  </div>
                  <input
                    ref={heroLogoInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleQuickHeroLogoChange}
                  />
                  <button
                    type="button"
                    className="btn-seller-logo-quick"
                    onClick={() => heroLogoInputRef.current?.click()}
                    title="Ubah foto / logo toko sesuka hati"
                  >
                    <i className="fa-solid fa-camera"></i> Ubah Foto
                  </button>
                </div>
                <div>
                  <div className="seller-dash-title-row">
                    <h1>{userStore.storeName}</h1>
                    <span className="seller-verified-badge">
                      <i className="fa-solid fa-circle-check"></i> Seller Terverifikasi
                    </span>
                  </div>
                  <p>{userStore.slogan || 'Pusat Akun & Layanan Digital Terpercaya'}</p>
                  <div className="seller-dash-meta">
                    <span><i className="fa-solid fa-tag"></i> {userStore.salesType || userStore.categoryLabel}</span>
                    <span><i className="fa-brands fa-whatsapp"></i> {userStore.phone}</span>
                    <span>
                      <i
                        className={`fa-solid fa-circle ${
                          userStore.status === 'open'
                            ? 'text-success'
                            : /tinjau/i.test(userStore.rejectionReason || '')
                            ? 'text-warning'
                            : 'text-danger'
                        }`}
                      ></i>
                      {userStore.status === 'open'
                        ? ' Toko Buka'
                        : /tinjau/i.test(userStore.rejectionReason || '')
                        ? ' Toko Ditinjau Admin'
                        : ' Tutup Sementara'}
                    </span>
                  </div>
                  {userStore.status === 'closed' && userStore.rejectionReason && (
                    <div
                      style={{
                        marginTop: '8px',
                        padding: '7px 11px',
                        borderRadius: '8px',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        background: /tinjau/i.test(userStore.rejectionReason)
                          ? 'rgba(245, 158, 11, 0.16)'
                          : 'rgba(239, 68, 68, 0.16)',
                        border: /tinjau/i.test(userStore.rejectionReason)
                          ? '1px solid rgba(251, 191, 36, 0.45)'
                          : '1px solid rgba(248, 113, 113, 0.45)',
                        color: /tinjau/i.test(userStore.rejectionReason) ? '#d97706' : '#dc2626'
                      }}
                    >
                      <i className="fa-solid fa-shield-halved" style={{ marginRight: '6px' }}></i>
                      {userStore.rejectionReason}
                    </div>
                  )}
                </div>
              </div>

              <div className="seller-dash-actions">
                <a
                  href={getChatPortalUrl()}
                  className="btn-seller-chatme-cta"
                  title="Buka ChatMe untuk ngobrol dengan Pelanggan, CS Chaiz & Developer Admin"
                >
                  <i className="fa-solid fa-comments"></i>
                  <span>ChatMe</span>
                </a>
                <button type="button" className="btn-seller-withdraw-cta" onClick={handleOpenWithdrawModal}>
                  <i className="fa-solid fa-money-bill-transfer"></i>
                  <span>Ajukan Pencairan Uang</span>
                </button>
                <button type="button" className="btn-seller-toggle" onClick={handleToggleStoreOpenClosed}>
                  <i className={`fa-solid ${userStore.status === 'open' ? 'fa-door-open' : 'fa-door-closed'}`}></i>
                  <span>{userStore.status === 'open' ? 'Toko Buka' : 'Aktifkan Toko'}</span>
                </button>
                <button
                  type="button"
                  className="btn-seller-edit-small"
                  onClick={() => {
                    setEditStoreName(userStore.storeName || '');
                    setEditSlogan(userStore.slogan || '');
                    setEditPhone(userStore.phone || '');
                    setEditStoreAvatar(isValidPhotoUrl(userStore.avatar) ? userStore.avatar : '');
                    setIsEditModalOpen(true);
                  }}
                >
                  <i className="fa-solid fa-gear"></i>
                  <span>Pengaturan</span>
                </button>
              </div>
            </div>

            <div className="seller-finance-grid">
              <div className="seller-finance-card is-primary">
                <span className="fin-label">Saldo Dompet Seller Saat Ini</span>
                <strong className="fin-value">{formatRupiah(currentWalletBalance)}</strong>
                <small>Termasuk gaji seller &amp; saldo Dompet Anda</small>
              </div>
              <div className="seller-finance-card">
                <span className="fin-label">Sedang Diajukan Pencairan</span>
                <strong className="fin-value text-warning">{formatRupiah(pendingWithdrawalSum)}</strong>
                <small>Menunggu transfer &amp; konfirmasi Admin</small>
              </div>
              <div className="seller-finance-card">
                <span className="fin-label">Saldo Tersedia Untuk Ditarik</span>
                <strong className="fin-value text-success">{formatRupiah(availableWithdrawBalance)}</strong>
                <small>Metode default: {userStore.payoutMethodLabel || 'DANA'}</small>
              </div>
            </div>

            {/* RATING 2 KELAS SELLER (GOOGLE MAPS + PRODUK) & GRAFIK KEUANGAN */}
            <SellerTwoClassRatingSection
              store={userStore}
              sellerProducts={sellerProducts}
              ratingsEntries={combinedRatings}
            />

            <ProfileFinanceChartCard
              deposits={userDepositsAll}
              orders={userOrdersAll}
              withdrawals={withdrawals}
              title="Grafik Keuangan Seller (Pemasukan, Pengeluaran & Pencairan Uang)"
            />

            <div className="seller-dash-tabs">
              <button
                type="button"
                className={`seller-dash-tab-btn ${sellerSubTab === 'orders' ? 'active is-orders-tab' : ''}`}
                onClick={() => {
                  setSellerSubTab('orders');
                  setIsLoadingOrders(true);
                  fetchSellerIncomingOrdersMerged(userStore?.id || authUser?.id, userStore?.storeName || '')
                    .then((list) => {
                      if (Array.isArray(list)) setIncomingOrders(list);
                    })
                    .finally(() => setIsLoadingOrders(false));
                }}
              >
                <i className="fa-solid fa-inbox"></i>
                <span>Pesanan Masuk</span>
                {incomingOrders.filter((o) => o.status !== 'completed' && o.status !== 'rejected').length > 0 && (
                  <span className="tab-pill-count is-orange">
                    {incomingOrders.filter((o) => o.status !== 'completed' && o.status !== 'rejected').length}
                  </span>
                )}
              </button>
              <button
                type="button"
                className={`seller-dash-tab-btn ${sellerSubTab === 'payout' ? 'active' : ''}`}
                onClick={() => setSellerSubTab('payout')}
              >
                <i className="fa-solid fa-money-bill-transfer"></i>
                <span>Pencairan Uang &amp; Gaji</span>
                {withdrawals.filter((w) => w.status === 'pending').length > 0 && (
                  <span className="tab-pill-count">{withdrawals.filter((w) => w.status === 'pending').length}</span>
                )}
              </button>
              <button
                type="button"
                className={`seller-dash-tab-btn ${sellerSubTab === 'products' ? 'active' : ''}`}
                onClick={() => setSellerSubTab('products')}
              >
                <i className="fa-solid fa-cubes"></i>
                <span>Kelola Dagangan ({sellerProducts.length})</span>
              </button>
              {onOpenSellerMarketplace && (
                <button type="button" className="seller-dash-tab-btn" onClick={onOpenSellerMarketplace}>
                  <i className="fa-solid fa-shop"></i>
                  <span>Lihat Marketplace Utama</span>
                </button>
              )}
            </div>

            {sellerSubTab === 'orders' ? (
              <SellerIncomingOrdersPanel
                sellerStore={userStore}
                authUser={authUser}
                sellerProducts={sellerProducts}
                incomingOrders={incomingOrders}
                isLoadingOrders={isLoadingOrders}
                onRefreshOrders={() => {
                  setIsLoadingOrders(true);
                  fetchSellerIncomingOrdersMerged(userStore?.id || authUser?.id, userStore?.storeName || '')
                    .then((list) => {
                      if (Array.isArray(list)) setIncomingOrders(list);
                    })
                    .finally(() => setIsLoadingOrders(false));
                }}
                onOrdersChange={setIncomingOrders}
                onProductUpdated={() => refreshSellerData()}
                onShowToast={onShowToast}
              />
            ) : sellerSubTab === 'payout' ? (
              <div className="seller-payout-panels">
                <div className="seller-payout-panel">
                  <div className="panel-head">
                    <h3>
                      <i className="fa-solid fa-building-columns"></i> Riwayat Pengajuan Pencairan Uang
                    </h3>
                    <button type="button" className="btn-inline-withdraw" onClick={handleOpenWithdrawModal}>
                      <i className="fa-solid fa-plus"></i> Ajukan Pencairan Baru
                    </button>
                  </div>

                  {withdrawals.length === 0 ? (
                    <div className="panel-empty">
                      <i className="fa-solid fa-receipt"></i>
                      <p>Belum ada pengajuan pencairan uang. Klik &ldquo;Ajukan Pencairan Baru&rdquo; untuk menarik saldo sesuai metode website.</p>
                    </div>
                  ) : (
                    <div className="seller-wd-list">
                      {withdrawals.map((wd) => (
                        <div key={wd.id} className="seller-wd-row">
                          <div className="wd-left">
                            <div className="wd-method-row">
                              <span className="wd-method-badge">{wd.methodLabel}</span>
                              <span className={`wd-status-badge status-${wd.status}`}>
                                {wd.status === 'pending'
                                  ? 'Menunggu Admin'
                                  : wd.status === 'approved'
                                  ? 'Sudah Dicairkan'
                                  : 'Ditolak'}
                              </span>
                            </div>
                            <strong>{wd.destinationNumber} &bull; a.n {wd.destinationName || '-'}</strong>
                            {wd.note && <small>Catatan: {wd.note}</small>}
                            {wd.status === 'rejected' && wd.rejectReason && (
                              <small className="text-danger">Alasan tolak: {wd.rejectReason}</small>
                            )}
                          </div>
                          <div className="wd-right">
                            <strong className="wd-amount">{formatRupiah(wd.amount)}</strong>
                            <small>{new Date(wd.createdAt).toLocaleString('id-ID')}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="seller-payout-panel">
                  <div className="panel-head">
                    <h3>
                      <i className="fa-solid fa-hand-holding-dollar"></i> Riwayat Gaji Seller Diterima
                    </h3>
                  </div>
                  {salaryHistory.length === 0 ? (
                    <div className="panel-empty">
                      <i className="fa-solid fa-wallet"></i>
                      <p>Belum ada catatan gaji masuk.</p>
                    </div>
                  ) : (
                    <div className="seller-wd-list">
                      {salaryHistory.map((sal) => (
                        <div key={sal.id} className="seller-wd-row">
                          <div className="wd-left">
                            <span className="wd-method-badge is-salary">Gaji Seller Toko</span>
                            <strong>{sal.customerNote || 'Pembayaran Gaji Seller'}</strong>
                            <small>Dikirim oleh: {sal.approvedBy || 'Admin ChaizStore'}</small>
                          </div>
                          <div className="wd-right">
                            <strong className="wd-amount text-success">+ {formatRupiah(sal.creditedAmount || sal.amount)}</strong>
                            <small>{new Date(sal.createdAt).toLocaleString('id-ID')}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="seller-payout-panel">
                <div className="panel-head">
                  <h3>
                    <i className="fa-solid fa-cubes"></i> Daftar Dagangan Toko ({sellerProducts.length})
                  </h3>
                  <button
                    type="button"
                    className="btn-inline-withdraw"
                    onClick={() => setIsProductModalOpen(true)}
                  >
                    <i className="fa-solid fa-plus"></i> Tambah Dagangan
                  </button>
                </div>

                {sellerProducts.length === 0 ? (
                  <div className="panel-empty">
                    <i className="fa-solid fa-box-open"></i>
                    <p>Belum ada dagangan di toko ini.</p>
                  </div>
                ) : (
                  <div className="seller-products-grid">
                    {sellerProducts.map((prod) => (
                      <SellerProductCardItem
                        key={prod.id}
                        prod={prod}
                        combinedRatings={combinedRatings}
                        onEdit={(item) => setProductToEdit(item)}
                        onRestock={(item) => setProductToRestock(item)}
                        onToggleStatus={async (id) => {
                          await toggleSellerProductStatus(id);
                          refreshSellerData();
                        }}
                        onDelete={async (item) => {
                          if (!window.confirm(`Yakin ingin menghapus produk "${item.name}"? Poster Google Drive juga akan ikut dihapus.`)) {
                            return;
                          }
                          await deleteSellerProduct(item.id);
                          refreshSellerData();
                          onShowToast?.(`Produk "${item.name}" berhasil dihapus.`, 'fa-trash text-warning');
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL PENCAIRAN */}
      {isWithdrawModalOpen && userStore && (
        <div className="profile-modal-overlay" style={{ display: 'flex' }}>
          <div className="profile-modal-backdrop" onClick={() => !isSubmittingWd && setIsWithdrawModalOpen(false)}></div>
          <div className="seller-modal-card" style={{ maxWidth: '500px' }}>
            <div className="seller-modal-header">
              <div className="seller-modal-title-wrap">
                <i className="fa-solid fa-money-bill-transfer text-success"></i>
                <h3>Ajukan Pencairan Uang Seller</h3>
              </div>
              <button type="button" className="btn-modal-close" onClick={() => !isSubmittingWd && setIsWithdrawModalOpen(false)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <form onSubmit={handleSubmitWithdrawal}>
              <div className="seller-modal-body">
                <div className="wd-balance-summary-box">
                  <span>Saldo Bisa Ditarik Saat Ini:</span>
                  <strong>{formatRupiah(availableWithdrawBalance)}</strong>
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Metode Pencairan (Sesuai Method Web) *</label>
                  <select className="seller-form-select" value={wdMethodId} onChange={(e) => setWdMethodId(e.target.value)}>
                    {WITHDRAWAL_METHODS.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Nomor Rekening / E-Wallet Tujuan *</label>
                  <input type="text" required className="seller-form-input" value={wdDestNumber} onChange={(e) => setWdDestNumber(e.target.value)} placeholder={selectedWdMethod.placeholder} />
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Nama Pemilik Rekening / Akun *</label>
                  <input type="text" required className="seller-form-input" value={wdDestName} onChange={(e) => setWdDestName(e.target.value)} />
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Nominal Pencairan (Min. Rp 1.000) *</label>
                  <div className="rp-preset-mini-row">
                    {[3000, 10000, 50000, 100000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`rp-preset-mini-btn ${parseRupiahDigits(wdAmountInput) === preset ? 'active' : ''}`}
                        onClick={() => setWdAmountInput(formatRupiahInput(preset))}
                      >
                        {formatRupiah(preset)}
                      </button>
                    ))}
                  </div>
                  <div className="rp-currency-input-wrap">
                    <span className="rp-currency-prefix">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      className="seller-form-input rp-currency-field"
                      value={wdAmountInput}
                      onChange={(e) => setWdAmountInput(formatRupiahInput(e.target.value))}
                      placeholder="Contoh: 3.000"
                    />
                  </div>
                  <small className="rp-formatted-hint">
                    Nominal diajukan:{' '}
                    <strong>{formatRupiah(parseRupiahDigits(wdAmountInput))}</strong>
                    {availableWithdrawBalance > 0 && parseRupiahDigits(wdAmountInput) > availableWithdrawBalance && (
                      <span style={{ color: '#ef4444', marginLeft: '6px' }}>
                        (Melebihi saldo tersedia {formatRupiah(availableWithdrawBalance)})
                      </span>
                    )}
                  </small>
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Catatan (Opsional)</label>
                  <input type="text" className="seller-form-input" value={wdNote} onChange={(e) => setWdNote(e.target.value)} />
                </div>
              </div>
              <div className="seller-modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setIsWithdrawModalOpen(false)} disabled={isSubmittingWd}>Batal</button>
                <button type="submit" className="btn-seller-submit" disabled={isSubmittingWd || availableWithdrawBalance < 1000}>
                  <i className="fa-solid fa-paper-plane"></i>
                  <span>{isSubmittingWd ? 'Mengajukan...' : 'Kirim Ajuan Pencairan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT DAGANGAN (DENGAN UPLOAD POSTER GOOGLE DRIVE) */}
      <SellerProductFormModal
        isOpen={isProductModalOpen || Boolean(productToEdit)}
        onClose={() => {
          setIsProductModalOpen(false);
          setProductToEdit(null);
        }}
        userStore={userStore}
        authUser={authUser}
        productToEdit={productToEdit}
        onSuccess={() => refreshSellerData()}
        onShowToast={onShowToast}
      />

      {/* MODAL RESTOCK KHUSUS SESUAI KATEGORI (AKUN PREMIUM / TOP UP / JOKI) */}
      <SellerRestockModal
        isOpen={Boolean(productToRestock)}
        onClose={() => setProductToRestock(null)}
        product={productToRestock}
        onSuccess={(updatedProd) => {
          refreshSellerData();
          if (updatedProd) setProductToRestock(updatedProd);
        }}
        onShowToast={onShowToast}
      />

      {/* MODAL PENGATURAN TOKO */}
      {isEditModalOpen && userStore && (
        <div className="profile-modal-overlay" style={{ display: 'flex' }}>
          <div className="profile-modal-backdrop" onClick={() => setIsEditModalOpen(false)}></div>
          <div className="seller-modal-card" style={{ maxWidth: '440px' }}>
            <div className="seller-modal-header">
              <div className="seller-modal-title-wrap">
                <i className="fa-solid fa-gear text-blue"></i>
                <h3>Pengaturan Toko</h3>
              </div>
              <button type="button" className="btn-modal-close" onClick={() => setIsEditModalOpen(false)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <form onSubmit={handleSaveEditStore}>
              <div className="seller-modal-body">
                <div className="seller-form-group">
                  <label className="seller-form-label">Logo / Foto Toko</label>
                  <div className="seller-edit-logo-row">
                    <div className="seller-edit-logo-preview">
                      {isValidPhotoUrl(editStoreAvatar) ? (
                        <img src={editStoreAvatar} alt="Preview Logo Toko" referrerPolicy="no-referrer" />
                      ) : (
                        <i className="fa-solid fa-store"></i>
                      )}
                    </div>
                    <div className="seller-edit-logo-actions">
                      <label className="btn-seller-logo-pick">
                        <i className="fa-solid fa-camera"></i>
                        <span>Pilih Foto</span>
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={handleModalLogoFileChange}
                        />
                      </label>
                      {isValidPhotoUrl(editStoreAvatar) && (
                        <button
                          type="button"
                          className="btn-seller-logo-reset"
                          onClick={() => setEditStoreAvatar('')}
                        >
                          <i className="fa-solid fa-trash-can"></i> Hapus
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Nama Toko</label>
                  <input type="text" required className="seller-form-input" value={editStoreName} onChange={(e) => setEditStoreName(e.target.value)} />
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Slogan</label>
                  <input type="text" className="seller-form-input" value={editSlogan} onChange={(e) => setEditSlogan(e.target.value)} />
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">WhatsApp</label>
                  <input type="tel" required className="seller-form-input" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                </div>
              </div>
              <div className="seller-modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setIsEditModalOpen(false)}>Batal</button>
                <button type="submit" className="btn-seller-submit">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DAFTAR USERNAME & PASSWORD WAJIB PROFIL */}
      {isCredSetupOpen && (
        <div className="profile-modal-overlay" style={{ display: 'flex' }}>
          <div className="profile-modal-backdrop" onClick={() => !isSavingCreds && setIsCredSetupOpen(false)}></div>
          <div className="seller-modal-card" style={{ maxWidth: '460px' }}>
            <div className="seller-modal-header">
              <div className="seller-modal-title-wrap">
                <i className="fa-solid fa-shield-halved text-cyan"></i>
                <h3>Daftarkan Username &amp; Password</h3>
              </div>
              <button type="button" className="btn-modal-close" onClick={() => !isSavingCreds && setIsCredSetupOpen(false)}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <form onSubmit={handleSubmitMandatoryCreds}>
              <div className="seller-modal-body">
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#475569', lineHeight: 1.5 }}>
                  Wajib didaftarkan agar Anda tetap bisa masuk ke halaman Seller/Akun ketika Gmail tidak tersedia serta memverifikasi Pesanan.
                </p>
                <div className="seller-form-group">
                  <label className="seller-form-label">Username (@) *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    className="seller-form-input"
                    value={credUsernameInput}
                    onChange={(e) => setCredUsernameInput(e.target.value)}
                    placeholder="Contoh: toko_arka"
                  />
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Password (Min. {MIN_PASSWORD_LENGTH} Karakter) *</label>
                  <input
                    type="password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    className="seller-form-input"
                    value={credPasswordInput}
                    onChange={(e) => setCredPasswordInput(e.target.value)}
                  />
                </div>
                <div className="seller-form-group">
                  <label className="seller-form-label">Ulangi Password *</label>
                  <input
                    type="password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    className="seller-form-input"
                    value={credConfirmInput}
                    onChange={(e) => setCredConfirmInput(e.target.value)}
                  />
                </div>
                {credErrorMsg && (
                  <div className="seller-form-error-box">
                    <i className="fa-solid fa-triangle-exclamation"></i>
                    <span>{credErrorMsg}</span>
                  </div>
                )}
              </div>
              <div className="seller-modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setIsCredSetupOpen(false)}>Batal</button>
                <button type="submit" className="btn-seller-submit" disabled={isSavingCreds}>
                  {isSavingCreds ? 'Menyimpan...' : 'Simpan Username & Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
