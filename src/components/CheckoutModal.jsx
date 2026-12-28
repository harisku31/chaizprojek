import React, { useState, useEffect, useMemo } from 'react';
import { findVoucher, findVoucherFresh, markVoucherAsUsed, syncVouchersFromCloud } from '../data/vouchers';
import { formatRupiah, copyToClipboard } from '../utils/format';
import { createTransaction, getUserKey } from '../utils/transactions';
import { playUserNoticeSound, unlockAudio } from '../utils/audioNotification';
import { generateQrisDataUrl } from '../utils/qrisGateway';
import { syncUserWalletBalance, deductWalletBalance, computeDompetDeduction } from '../utils/dompet';
import { QrisLogo, GopayLogo } from './PaymentLogos';
import { STORE_CLOSURE_CONFIG, notifyPurchaseClosed } from '../data/config';
import { WUWA_SERVERS } from './WutheringWavesBuyModal';
import { getAccountVerificationBadgeInfo } from '../utils/userAuth';
import {
  calculateOrderCheckoutBreakdown,
  estimateJanspayGatewayFee,
  isSellerMarketplaceItem,
  pickRandomAdminTotalFeeTarget
} from '../utils/feeAlgorithm';

export default function CheckoutModal({
  isOpen,
  onClose,
  items,
  source,
  authUser,
  initialVoucher,
  onOrderSuccess,
  onUpdateUser,
  onGoToDompet,
  onProceedToPayment,
  onShowToast,
  isPurchaseClosed = false,
  isGroupClosedPending = Boolean(STORE_CLOSURE_CONFIG.groupClosedPendingOrders && !STORE_CLOSURE_CONFIG.browseOnlyClosed)
}) {
  const [buyerUsername, setBuyerUsername] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerWa, setBuyerWa] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [capcutAccount, setCapcutAccount] = useState('');
  const [mlUserId, setMlUserId] = useState('');
  const [mlZoneId, setMlZoneId] = useState('');
  const [wuwaUserId, setWuwaUserId] = useState('');
  const [wuwaServer, setWuwaServer] = useState('SEA');
  const [bsUserId, setBsUserId] = useState('');

  // Voucher states
  const [voucherCodeInput, setVoucherCodeInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [selectedBonusItem, setSelectedBonusItem] = useState('Canva Pro (1 Bulan)');

  const [selectedMethod, setSelectedMethod] = useState('qris'); // 'dompet' | 'qris' | 'gopay' | 'ewallet' | 'bank'
  const [dompetBalance, setDompetBalance] = useState(() => Math.max(0, Number(authUser?.chaizMoney) || 0));
  const [isSyncingDompet, setIsSyncingDompet] = useState(false);

  useEffect(() => {
    setDompetBalance(Math.max(0, Number(authUser?.chaizMoney) || 0));
  }, [authUser?.chaizMoney]);

  // Reset voucher on modal open/close or pre-fill from initialVoucher + tarik voucher & saldo Dompet terbaru
  useEffect(() => {
    if (!isOpen) {
      setVoucherCodeInput('');
      setAppliedVoucher(null);
      setSelectedBonusItem('Canva Pro (1 Bulan)');
      setSelectedMethod('qris');
      setMlUserId('');
      setMlZoneId('');
      setWuwaUserId('');
      setWuwaServer('SEA');
      setBsUserId('');
      return undefined;
    }

    let cancelled = false;
    syncVouchersFromCloud().catch(() => {});
    if (authUser) {
      setIsSyncingDompet(true);
      syncUserWalletBalance(authUser)
        .then((freshBal) => {
          if (cancelled) return;
          setDompetBalance(freshBal);
          if (Number(authUser.chaizMoney) !== freshBal) {
            onUpdateUser?.({ chaizMoney: freshBal });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsSyncingDompet(false);
        });
    }

    const allItemsAreSeller = (items || []).length > 0 && (items || []).every((it) => isSellerMarketplaceItem(it));
    if (initialVoucher && !allItemsAreSeller) {
      setAppliedVoucher(initialVoucher);
      setVoucherCodeInput(initialVoucher.code);
    } else if (allItemsAreSeller) {
      setAppliedVoucher(null);
      setVoucherCodeInput('');
    }
    const mlItem = (items || []).find(
      (it) =>
        String(it.productId || '').startsWith('mlbb-') ||
        String(it.name || '').toLowerCase().includes('mobile legends') ||
        it.customerMlUserId
    );
    if (mlItem) {
      setMlUserId(mlItem.customerMlUserId || '');
      setMlZoneId(mlItem.customerMlZoneId || '');
    }
    const wuwaItem = (items || []).find(
      (it) =>
        String(it.productId || '').startsWith('wuwa-') ||
        String(it.name || '').toLowerCase().includes('wuthering') ||
        String(it.name || '').toLowerCase().includes('lunites') ||
        it.customerWuwaUserId
    );
    if (wuwaItem) {
      setWuwaUserId(wuwaItem.customerWuwaUserId || '');
      setWuwaServer(wuwaItem.customerWuwaServer || 'SEA');
    }
    const bsItem = (items || []).find(
      (it) =>
        String(it.productId || '').startsWith('bloodstrike-') ||
        String(it.name || '').toLowerCase().includes('blood strike') ||
        it.customerBloodStrikeUserId
    );
    if (bsItem) {
      setBsUserId(bsItem.customerBloodStrikeUserId || '');
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialVoucher, items, authUser?.id]);

  // Auto-fill dari akun login (Google / Member / Chaiz) atau item keranjang top-up
  useEffect(() => {
    if (isOpen) {
      const presetAccountItem = (items || []).find(
        (it) =>
          it.customerUsername &&
          !it.customerMlUserId &&
          !it.customerWuwaUserId &&
          !it.customerBloodStrikeUserId
      );
      if (authUser) {
        setBuyerUsername(
          presetAccountItem?.customerUsername ||
            authUser.username ||
            (authUser.name ? authUser.name.toLowerCase().replace(/\s+/g, '_') : '')
        );
        setBuyerName(authUser.name || '');
        setBuyerEmail(authUser.email || '');
        if (authUser.phone) {
          setBuyerWa(authUser.phone);
        }
      } else {
        setBuyerUsername(presetAccountItem?.customerUsername || '');
        setBuyerName('');
        setBuyerEmail('');
        setBuyerWa('');
      }
    }
  }, [isOpen, authUser, items]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingVoucher, setIsCheckingVoucher] = useState(false);
  const [dynamicQrisUrl, setDynamicQrisUrl] = useState(null);
  const [isGeneratingQris, setIsGeneratingQris] = useState(false);
  const [qrisTimerSeconds, setQrisTimerSeconds] = useState(900);

  const totalAmount = (items || []).reduce((acc, curr) => acc + (curr.total || curr.price || 0), 0);
  const officialItemsSubtotal = (items || []).reduce(
    (acc, curr) => (isSellerMarketplaceItem(curr) ? acc : acc + (curr.total || curr.price || 0)),
    0
  );
  const sellerItemsSubtotal = (items || []).reduce(
    (acc, curr) => (isSellerMarketplaceItem(curr) ? acc + (curr.total || curr.price || 0) : acc),
    0
  );
  const hasOfficialItems = officialItemsSubtotal > 0;
  const hasSellerItems = sellerItemsSubtotal > 0;
  const hasOnlySellerItems = hasSellerItems && !hasOfficialItems;

  useEffect(() => {
    if (hasOnlySellerItems && (appliedVoucher || voucherCodeInput)) {
      setAppliedVoucher(null);
      setVoucherCodeInput('');
    }
  }, [hasOnlySellerItems, appliedVoucher, voucherCodeInput]);

  // Voucher promo hanya berlaku khusus untuk produk Katalog Resmi Admin (Seller tidak ada voucher)
  let rawDiscountAmount = 0;
  if (appliedVoucher && !hasOnlySellerItems && hasOfficialItems) {
    if (appliedVoucher.type === 'discount') {
      rawDiscountAmount = Math.min(appliedVoucher.discountAmount, officialItemsSubtotal);
    } else if (appliedVoucher.type === 'full_free') {
      rawDiscountAmount = officialItemsSubtotal;
    }
  }
  const isFreeVoucher = Boolean(!hasOnlySellerItems && hasOfficialItems && appliedVoucher && appliedVoucher.type === 'full_free');
  const isGatewayMethod = selectedMethod === 'qris' || selectedMethod === 'gopay';
  // Kunci target acak (500 / 850 / 1000 atau skala besar) sekali per sesi checkout agar tidak berkedip saat mengetik
  const lockedFeeTarget = useMemo(() => {
    if (!isOpen || !hasSellerItems || sellerItemsSubtotal <= 0) return null;
    const estGw = selectedMethod === 'dompet' ? 0 : estimateJanspayGatewayFee(sellerItemsSubtotal);
    return pickRandomAdminTotalFeeTarget({ gatewayFee: estGw, baseAmount: sellerItemsSubtotal });
  }, [isOpen, hasSellerItems, sellerItemsSubtotal, selectedMethod]);

  const checkoutFeeInfo = calculateOrderCheckoutBreakdown({
    items,
    discountAmount: rawDiscountAmount,
    isFreeVoucher,
    preferredTarget: lockedFeeTarget,
    actualGatewayFee: selectedMethod === 'dompet' ? 0 : null
  });
  const discountAmount = checkoutFeeInfo.effectiveDiscount;
  // Di metode Payment Gateway (QRIS/GoPay), jangan tambahkan biaya statis di muka agar tidak dobel menjadi 1340 di JansPayment
  const adminFeeAmount = isGatewayMethod ? 0 : checkoutFeeInfo.adminFee;
  const finalTotal = isGatewayMethod ? checkoutFeeInfo.netProductTotal : checkoutFeeInfo.finalTotal;
  const dompetCheck = computeDompetDeduction(dompetBalance, finalTotal);

  // Dynamic QRIS Generator untuk Total Tagihan (misal Canva Rp 3.000)
  useEffect(() => {
    let isCancelled = false;
    if (isOpen && finalTotal > 0) {
      setIsGeneratingQris(true);
      generateQrisDataUrl({
        amount: finalTotal,
        orderId: `CHZ-${Date.now().toString().slice(-6)}`
      })
        .then((res) => {
          if (!isCancelled) {
            setDynamicQrisUrl(res.dataUrl);
            setIsGeneratingQris(false);
          }
        })
        .catch(() => {
          if (!isCancelled) setIsGeneratingQris(false);
        });
    }
    return () => {
      isCancelled = true;
    };
  }, [isOpen, finalTotal]);

  // Countdown Timer 15 Menit untuk Sesi QRIS Gateway
  useEffect(() => {
    if (!isOpen) {
      setQrisTimerSeconds(900);
      return;
    }
    const timer = setInterval(() => {
      setQrisTimerSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const hasCapcutOwnAccount = items.some((item) => {
    const nameMatch = (item.name || '').toLowerCase().includes('capcut');
    const durMatch =
      (item.duration || '').toLowerCase().includes('akun sendiri') ||
      (item.via || '').toLowerCase().includes('akun sendiri');
    return nameMatch && durMatch;
  });

  const hasMlbbItem = (items || []).some(
    (item) =>
      String(item.productId || '').startsWith('mlbb-') ||
      String(item.name || '').toLowerCase().includes('mobile legends') ||
      Boolean(item.customerMlUserId)
  );

  const hasRobloxItem = (items || []).some(
    (item) =>
      String(item.productId || '').startsWith('roblox-') ||
      String(item.name || '').toLowerCase().includes('roblox') ||
      String(item.name || '').toLowerCase().includes('robux') ||
      Boolean(item.customerRobloxId)
  );

  const hasSteamItem = (items || []).some(
    (item) =>
      String(item.productId || '').startsWith('steam-') ||
      String(item.name || '').toLowerCase().includes('steam')
  );

  const hasWuwaItem = (items || []).some(
    (item) =>
      String(item.productId || '').startsWith('wuwa-') ||
      String(item.name || '').toLowerCase().includes('wuthering') ||
      String(item.name || '').toLowerCase().includes('lunites') ||
      Boolean(item.customerWuwaUserId)
  );

  const hasBloodStrikeItem = (items || []).some(
    (item) =>
      String(item.productId || '').startsWith('bloodstrike-') ||
      String(item.name || '').toLowerCase().includes('blood strike') ||
      Boolean(item.customerBloodStrikeUserId)
  );

  const robloxPresetItem = (items || []).find(
    (it) =>
      String(it.productId || '').startsWith('roblox-') ||
      String(it.name || '').toLowerCase().includes('roblox') ||
      Boolean(it.customerRobloxId)
  );

  const handleMethodSelect = (methodKey) => {
    setSelectedMethod(methodKey);
  };

  const handleCopyRekening = async (number, label) => {
    const success = await copyToClipboard(number);
    if (success) {
      onShowToast(`Nomor ${label} (${number}) berhasil disalin!`, 'fa-copy');
    }
  };

  const handleDownloadQris = (e) => {
    e.preventDefault();
    const qrUrl = dynamicQrisUrl || '/Qris.png';
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `QRIS-ChaizStore-${finalTotal || 0}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onShowToast(`Foto QRIS Dinamis (${formatRupiah(finalTotal)}) berhasil di-download!`, 'fa-circle-check');
  };

  const handleApplyVoucher = async (codeOverride) => {
    if (hasOnlySellerItems) {
      onShowToast(
        'Kode voucher promo hanya berlaku khusus produk Katalog Resmi Admin (tidak tersedia untuk produk Seller).',
        'fa-circle-info',
        'warning'
      );
      return;
    }

    const raw = codeOverride || voucherCodeInput;
    if (!raw || !raw.trim()) {
      onShowToast('Silakan masukkan kode voucher / redeem code terlebih dahulu!', 'fa-triangle-exclamation');
      return;
    }

    setIsCheckingVoucher(true);
    let found = null;
    try {
      found = (await findVoucherFresh(raw)) || findVoucher(raw);
    } finally {
      setIsCheckingVoucher(false);
    }

    if (!found) {
      onShowToast('Kode voucher tidak valid atau tidak ditemukan!', 'fa-circle-xmark', 'error');
      return;
    }

    if (found.isUsed) {
      onShowToast(`Kode voucher "${found.code}" sudah pernah digunakan (1x pakai) dan telah hangus!`, 'fa-ban', 'error');
      return;
    }

    if (found.isActive === false) {
      onShowToast(`Kode voucher "${found.code}" sedang dinonaktifkan oleh Admin toko!`, 'fa-circle-xmark', 'warning');
      return;
    }

    // Periksa aturan syarat minimal belanja (khusus subtotal produk Katalog Resmi Admin)
    if (found.hasMinPurchase && officialItemsSubtotal < (Number(found.minPurchaseAmount) || 0)) {
      onShowToast(
        `Voucher ${found.code} hanya berlaku untuk minimal belanja produk Resmi Admin ${formatRupiah(found.minPurchaseAmount)}! (Belanja produk resmi Anda: ${formatRupiah(officialItemsSubtotal)})`,
        'fa-triangle-exclamation',
        'warning'
      );
      return;
    }

    setAppliedVoucher(found);
    setVoucherCodeInput(found.code);

    if (found.type === 'free_item' && (!selectedBonusItem || !found.bonusOptions.some((b) => b.name === selectedBonusItem))) {
      setSelectedBonusItem(found.bonusOptions[0].name);
    }

    if (found.type === 'full_free') {
      onShowToast('🎉 Kode Redeem VIP Valid! Tagihan Anda 100% Full Gratis (Rp 0)!', 'fa-crown');
    } else if (found.type === 'free_item') {
      onShowToast(`🎉 Kode Redeem Valid! Anda mendapatkan hadiah 1 akun premium gratis!`, 'fa-gift');
    } else {
      onShowToast(`✅ Kode Redeem Valid! Potongan ${formatRupiah(found.discountAmount)} berhasil diterapkan!`, 'fa-circle-check');
    }
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null);
    setVoucherCodeInput('');
    onShowToast('Kode voucher telah dihapus', 'fa-trash-can');
  };

  const handleSubmitOrder = async () => {
    if (isPurchaseClosed) {
      notifyPurchaseClosed(onShowToast);
      onClose?.();
      return;
    }
    unlockAudio();
    const username = buyerUsername.trim();
    const name = buyerName.trim();
    const wa = buyerWa.trim();
    const email = buyerEmail.trim() || '-';

    if (!name) {
      onShowToast('Silakan masukkan Nama Lengkap Anda terlebih dahulu!', 'fa-triangle-exclamation');
      const inputEl = document.getElementById('checkoutBuyerName');
      inputEl?.focus();
      inputEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (!wa) {
      onShowToast('⚠️ Jangan lupa isi nomor telepon / WhatsApp kamu!', 'fa-phone text-warning');
      const inputEl = document.getElementById('checkoutBuyerWa');
      inputEl?.focus();
      inputEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const cleanWaDigits = wa.replace(/[^0-9]/g, '');
    if (cleanWaDigits.length < 8) {
      onShowToast('Nomor telepon / WhatsApp kamu terlalu pendek! Minimal 8-15 digit (contoh: 081234567890).', 'fa-triangle-exclamation');
      const inputEl = document.getElementById('checkoutBuyerWa');
      inputEl?.focus();
      inputEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (hasCapcutOwnAccount && !capcutAccount.trim()) {
      onShowToast('Nama Akun CapCut wajib diisi untuk paket Akun Sendiri!', 'fa-triangle-exclamation');
      return;
    }

    const cleanMlU = mlUserId.replace(/\D/g, '').trim();
    const cleanMlZ = mlZoneId.replace(/\D/g, '').trim();
    if (hasMlbbItem && (cleanMlU.length < 4 || cleanMlZ.length < 2)) {
      onShowToast('Silakan lengkapi Masukan Data Akun Mobile Legends (User ID & Zone ID)!', 'fa-id-card text-warning');
      const targetEl = document.getElementById(cleanMlU.length < 4 ? 'checkoutMlUserId' : 'checkoutMlZoneId');
      targetEl?.focus();
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const cleanRobloxCheckoutUser = username.replace(/^@/, '').trim();
    if (hasRobloxItem && cleanRobloxCheckoutUser.length < 3) {
      onShowToast('Silakan isi Username Roblox pada Masukan Data Akun terlebih dahulu!', 'fa-id-card text-warning');
      const targetEl = document.getElementById('checkoutRobloxUsername') || document.getElementById('checkoutBuyerUsername');
      targetEl?.focus();
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const cleanWuwaU = wuwaUserId.trim();
    const cleanWuwaSrv = wuwaServer.trim();
    if (hasWuwaItem && (cleanWuwaU.length < 4 || !cleanWuwaSrv)) {
      onShowToast('Silakan lengkapi Masukan Data Akun Wuthering Waves (User ID & Server)!', 'fa-id-card text-warning');
      const targetEl = document.getElementById(cleanWuwaU.length < 4 ? 'checkoutWuwaUserId' : 'checkoutWuwaServer');
      targetEl?.focus();
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const cleanBsU = bsUserId.trim();
    if (hasBloodStrikeItem && cleanBsU.length < 4) {
      onShowToast('Silakan isi User ID Blood Strike pada Masukan Data Akun terlebih dahulu!', 'fa-id-card text-warning');
      const targetEl = document.getElementById('checkoutBsUserId');
      targetEl?.focus();
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const formattedMlId = hasMlbbItem ? `${cleanMlU} (${cleanMlZ})` : '';
    const formattedWuwaAccount = hasWuwaItem ? `${cleanWuwaU} (${cleanWuwaSrv})` : '';
    const preparedItems = (items || []).map((it, idx) => {
      const feePart = checkoutFeeInfo.itemBreakdowns[idx] || {
        adminFee: 0,
        gatewayFeeEstimate: 0,
        ownerProfit: 0,
        sellerPayoutAmount: 0,
        lineBuyerTotal: it.total || it.price || 0
      };
      const enrichWithFee = (itemObj) => ({
        ...itemObj,
        adminFee: feePart.adminFee,
        gatewayFeeEstimate: feePart.gatewayFeeEstimate,
        ownerProfit: feePart.ownerProfit,
        sellerPayoutAmount: feePart.sellerPayoutAmount,
        lineBuyerTotal: feePart.lineBuyerTotal
      });
      const isItemMlbb =
        String(it.productId || '').startsWith('mlbb-') ||
        String(it.name || '').toLowerCase().includes('mobile legends') ||
        Boolean(it.customerMlUserId);
      if (isItemMlbb) {
        const baseDur = String(it.duration || '').split('• ID:')[0].trim();
        return enrichWithFee({
          ...it,
          category: it.category || 'Top Up Game',
          duration: `${baseDur || it.name} • ID: ${formattedMlId}`,
          via: `User ID: ${formattedMlId}`,
          customerUsername: formattedMlId,
          customerMlUserId: cleanMlU,
          customerMlZoneId: cleanMlZ,
          warrantyPeriod: it.warrantyPeriod || 'Garansi Diamond Masuk 100%'
        });
      }

      const isItemRoblox =
        String(it.productId || '').startsWith('roblox-') ||
        String(it.name || '').toLowerCase().includes('roblox') ||
        Boolean(it.customerRobloxId);
      if (isItemRoblox) {
        const finalRobloxUser = cleanRobloxCheckoutUser || it.customerUsername || '';
        return enrichWithFee({
          ...it,
          category: it.category || 'Top Up Game',
          via: `Username: @${finalRobloxUser}`,
          customerUsername: finalRobloxUser,
          warrantyPeriod: it.warrantyPeriod || 'Garansi Robux Masuk 100%'
        });
      }

      const isItemSteam =
        String(it.productId || '').startsWith('steam-') ||
        String(it.name || '').toLowerCase().includes('steam');
      if (isItemSteam) {
        return enrichWithFee({
          ...it,
          category: it.category || 'Steam Key',
          customerUsername: username || it.customerUsername || authUser?.username || '',
          warrantyPeriod: it.warrantyPeriod || 'Garansi Resmi Valve 100% Valid'
        });
      }

      const isItemWuwa =
        String(it.productId || '').startsWith('wuwa-') ||
        String(it.name || '').toLowerCase().includes('wuthering') ||
        String(it.name || '').toLowerCase().includes('lunites') ||
        Boolean(it.customerWuwaUserId);
      if (isItemWuwa) {
        const baseDur = String(it.duration || '').split('• ID')[0].trim();
        return enrichWithFee({
          ...it,
          category: it.category || 'Top Up Game',
          duration: `${baseDur || it.name} • ID ${formattedWuwaAccount}`,
          via: `User ID: ${cleanWuwaU} • Server: ${cleanWuwaSrv}`,
          customerUsername: formattedWuwaAccount,
          customerWuwaUserId: cleanWuwaU,
          customerWuwaServer: cleanWuwaSrv,
          warrantyPeriod: it.warrantyPeriod || 'Garansi Lunites Masuk 100%'
        });
      }

      const isItemBloodStrike =
        String(it.productId || '').startsWith('bloodstrike-') ||
        String(it.name || '').toLowerCase().includes('blood strike') ||
        Boolean(it.customerBloodStrikeUserId);
      if (isItemBloodStrike) {
        const baseDur = String(it.duration || '').split('• User ID:')[0].trim();
        return enrichWithFee({
          ...it,
          category: it.category || 'Top Up Game',
          duration: `${baseDur || it.name} • User ID: ${cleanBsU}`,
          via: `User ID: ${cleanBsU}`,
          customerUsername: cleanBsU,
          customerBloodStrikeUserId: cleanBsU,
          warrantyPeriod: it.warrantyPeriod || 'Garansi Golds Masuk 100%'
        });
      }

      return enrichWithFee(it);
    });

    setIsSubmitting(true);

    // Validasi ulang status voucher secara realtime sebelum pesanan diproses (cegah double-use)
    if (appliedVoucher && appliedVoucher.code) {
      const latestVoucher = await findVoucherFresh(appliedVoucher.code).catch(() => findVoucher(appliedVoucher.code));
      if (!latestVoucher || latestVoucher.isUsed || latestVoucher.isActive === false) {
        setIsSubmitting(false);
        setAppliedVoucher(null);
        setVoucherCodeInput('');
        onShowToast(
          `⚠️ Kode voucher "${appliedVoucher.code}" sudah hangus atau tidak lagi aktif! Silakan cek kembali tagihan Anda.`,
          'fa-ban',
          'error'
        );
        return;
      }
    }

    const finalEmail = (authUser?.email || email || '').toLowerCase().trim();
    const finalUserId =
      authUser?.id ||
      getUserKey(authUser) ||
      (finalEmail && finalEmail !== '-' ? getUserKey({ email: finalEmail }) : null);

    // ===================================================================
    // JANSPAYMENT REALTIME QRIS / GOPAY GATEWAY (ANTI-FRAUD)
    // SELALU MENGALIHKAN KE HALAMAN QRIS REALTIME JANSPAYMENT
    // ===================================================================
    if (finalTotal > 0 && (selectedMethod === 'qris' || selectedMethod === 'gopay')) {
      const orderId = `CHZ-${Date.now().toString().slice(-6)}`;
      const orderPayload = {
        id: orderId,
        amount: finalTotal,
        total: finalTotal,
        originalTotal: checkoutFeeInfo.netProductTotal,
        productSubtotal: checkoutFeeInfo.netProductTotal,
        feeTarget: lockedFeeTarget,
        adminFee: 0,
        gatewayFeeEstimate: 0,
        ownerProfit: 0,
        sellerPayoutAmount: checkoutFeeInfo.sellerPayoutAmount,
        sellerId: preparedItems.length === 1 ? (preparedItems[0]?.sellerId || null) : null,
        sellerStoreName: preparedItems.length === 1 ? (preparedItems[0]?.sellerStoreName || null) : null,
        items: preparedItems,
        customerName: name || authUser?.name || 'Pelanggan ChaizStore',
        customerPhone: wa,
        customerEmail: finalEmail !== '-' ? finalEmail : 'order@chaizstore.my.id',
        customerUsername: hasMlbbItem
          ? formattedMlId
          : hasWuwaItem
          ? formattedWuwaAccount
          : hasBloodStrikeItem
          ? cleanBsU
          : hasRobloxItem
          ? cleanRobloxCheckoutUser
          : (username || authUser?.username || ''),
        customerMlUserId: hasMlbbItem ? cleanMlU : null,
        customerMlZoneId: hasMlbbItem ? cleanMlZ : null,
        customerWuwaUserId: hasWuwaItem ? cleanWuwaU : null,
        customerWuwaServer: hasWuwaItem ? cleanWuwaSrv : null,
        customerBloodStrikeUserId: hasBloodStrikeItem ? cleanBsU : null,
        customerRobloxAvatar: robloxPresetItem?.customerRobloxAvatar || null,
        customerRobloxFullAvatar: robloxPresetItem?.customerRobloxFullAvatar || null,
        customerRobloxDisplayName: robloxPresetItem?.customerRobloxDisplayName || null,
        customerRobloxId: robloxPresetItem?.customerRobloxId || null,
        paymentMethod: selectedMethod === 'gopay' ? 'GoPay Instant Otomatis' : 'QRIS Payment Gateway Otomatis',
        subMethod: selectedMethod,
        source: source,
        voucherCode: appliedVoucher ? appliedVoucher.code : null,
        voucherDiscount: appliedVoucher ? discountAmount : 0,
        voucherName: appliedVoucher ? appliedVoucher.name : null,
        voucherDescription: appliedVoucher ? (appliedVoucher.description || appliedVoucher.badge) : null,
        pendingGroupClosure: !isPurchaseClosed && isGroupClosedPending
      };

      setIsSubmitting(false);
      if (typeof onProceedToPayment === 'function') {
        onProceedToPayment(orderPayload);
      } else {
        try {
          localStorage.setItem('chaiz_active_payment', JSON.stringify(orderPayload));
          window.location.hash = `#pembayaran?trx=${orderId}&total=${finalTotal}&method=${selectedMethod}`;
        } catch {}
        onClose();
      }
      return;
    }

    // ===================================================================
    // PEMBAYARAN SALDO DOMPET (OTOMATIS POTONG SALDO & LUNAS INSTAN)
    // ===================================================================
    let dompetSettled = false;
    let dompetNewBalance = dompetBalance;
    if (finalTotal > 0 && selectedMethod === 'dompet') {
      const orderSummary = preparedItems.map((it) => it.name).join(', ');
      const debitRes = await deductWalletBalance(authUser, finalTotal, orderSummary);
      if (!debitRes.success) {
        if (debitRes.currentBalance != null) {
          setDompetBalance(debitRes.currentBalance);
          if (authUser && Number(authUser.chaizMoney) !== debitRes.currentBalance) {
            onUpdateUser?.({ chaizMoney: debitRes.currentBalance });
          }
        }
        setIsSubmitting(false);
        onShowToast(debitRes.message || 'Saldo Dompet tidak mencukupi!', 'fa-wallet text-warning');
        return;
      }
      dompetSettled = true;
      dompetNewBalance = debitRes.newBalance;
      setDompetBalance(debitRes.newBalance);
      onUpdateUser?.({ chaizMoney: debitRes.newBalance });
    }

    let methodTitle = 'QRIS Payment Gateway Otomatis';
    if (finalTotal === 0) {
      methodTitle = `Voucher Promo Bebas Biaya (100% Full Gratis - ${appliedVoucher ? appliedVoucher.code : 'GRATIS'})`;
    } else if (selectedMethod === 'dompet') {
      methodTitle = 'Saldo Dompet';
    } else if (selectedMethod === 'gopay') {
      methodTitle = 'GoPay Instant Otomatis';
    } else if (selectedMethod === 'ewallet') {
      methodTitle = 'E-Wallet Transfer (081809730331)';
    } else if (selectedMethod === 'bank') {
      methodTitle = 'Bank Muamalat (1410043224)';
    }

    const itemsText = preparedItems
      .map((item, idx) => {
        return `• Item ${idx + 1}: *${item.name}*\n  - Tipe/Durasi: ${item.duration} (${item.via})\n  - Harga Satuan: ${formatRupiah(item.price)}\n  - Jumlah: ${item.qty}x\n  - Subtotal: ${formatRupiah(item.total)}`;
      })
      .join('\n\n');

    let voucherSection = '';
    if (appliedVoucher && !hasOnlySellerItems) {
      if (appliedVoucher.type === 'discount') {
        voucherSection = `\n🎟️ *VOUCHER DIGUNAKAN:* ${appliedVoucher.code} (${appliedVoucher.name})\n🏷️ *POTONGAN DISKON:* -${formatRupiah(discountAmount)}`;
      } else if (appliedVoucher.type === 'full_free') {
        voucherSection = `\n🎟️ *VOUCHER DIGUNAKAN:* ${appliedVoucher.code} (${hasSellerItems ? 'Potongan 100% Produk Resmi Admin' : 'Potongan 100% Full Gratis'})\n🏷️ *POTONGAN DISKON:* -${formatRupiah(discountAmount)}`;
      } else if (appliedVoucher.type === 'free_item') {
        voucherSection = `\n🎟️ *VOUCHER DIGUNAKAN:* ${appliedVoucher.code} (${appliedVoucher.name})\n🎁 *BONUS ITEM GRATIS:* 1x ${selectedBonusItem} (Rp 0 - FREE)`;
      }
    }

    let totalHargaText = '';
    if (appliedVoucher) {
      totalHargaText = `💰 *SUBTOTAL:* ${formatRupiah(totalAmount)}${voucherSection}\n💵 *TOTAL HARGA TAGIHAN:* ${finalTotal === 0 ? 'Rp 0 (FULL GRATIS)' : formatRupiah(finalTotal)}`;
    } else {
      totalHargaText = `💰 *TOTAL HARGA:* ${formatRupiah(totalAmount)}`;
    }

    let capcutAccountLine = '';

    // Simpan otomatis ke sistem Transaksi Pelanggan & Admin secara lokal & cloud
    const createdOrderIds = [];
    const createdOrders = [];
    try {
      preparedItems.forEach((item) => {
        const isItemMlbb = Boolean(item.customerMlUserId) || String(item.productId || '').startsWith('mlbb-');
        const isItemWuwa = Boolean(item.customerWuwaUserId) || String(item.productId || '').startsWith('wuwa-');
        const isItemBloodStrike =
          Boolean(item.customerBloodStrikeUserId) || String(item.productId || '').startsWith('bloodstrike-');
        const itemIsSeller = isSellerMarketplaceItem(item);
        const canApplyVoucherToItem = Boolean(appliedVoucher && !hasOnlySellerItems && !itemIsSeller);
        const created = createTransaction({
          productId: item.productId || null,
          sellerId: item.sellerId || null,
          sellerStoreName: item.sellerStoreName || null,
          productName: item.name,
          productDuration: item.duration || 'Reguler',
          productCategory:
            item.category || (isItemMlbb || isItemWuwa || isItemBloodStrike ? 'Top Up Game' : 'Akun Premium'),
          price: item.price || 0,
          qty: item.qty || 1,
          total: preparedItems.length === 1 ? finalTotal : (item.lineBuyerTotal || item.total || item.price || 0),
          adminFee: item.adminFee || 0,
          gatewayFeeEstimate: item.gatewayFeeEstimate || 0,
          ownerProfit: item.ownerProfit || 0,
          sellerPayoutAmount: item.sellerPayoutAmount || 0,
          userId: finalUserId,
          userEmail: finalEmail !== '-' ? finalEmail : null,
          customerUsername: item.customerUsername || username || authUser?.username || '',
          customerMlUserId: item.customerMlUserId || null,
          customerMlZoneId: item.customerMlZoneId || null,
          customerWuwaUserId: item.customerWuwaUserId || null,
          customerWuwaServer: item.customerWuwaServer || null,
          customerBloodStrikeUserId: item.customerBloodStrikeUserId || null,
          customerRobloxAvatar: item.customerRobloxAvatar || null,
          customerRobloxFullAvatar: item.customerRobloxFullAvatar || null,
          customerRobloxDisplayName: item.customerRobloxDisplayName || null,
          customerRobloxId: item.customerRobloxId || null,
          customerName: name,
          customerEmail: finalEmail || email,
          customerPhone: wa,
          paymentMethod: methodTitle,
          paymentStatus: (finalTotal === 0 && !itemIsSeller) ? 'Lunas (Voucher)' : dompetSettled ? 'Lunas' : 'Pending',
          isGatewayPaid: dompetSettled,
          voucherCode: canApplyVoucherToItem ? appliedVoucher.code : null,
          voucherDiscount: canApplyVoucherToItem ? (discountAmount || (finalTotal === 0 ? item.total || item.price : 0)) : 0,
          voucherName: canApplyVoucherToItem ? appliedVoucher.name : null,
          voucherDescription: canApplyVoucherToItem ? (appliedVoucher.description || appliedVoucher.badge) : null,
          proofUrl: dompetSettled ? 'DOMPET_SETTLED' : null,
          proofFileName: dompetSettled ? 'Pembayaran Saldo Dompet' : null,
          proofSize: null,
          warrantyPeriod: item.warrantyPeriod || `Garansi Full ${item.duration || 'Aktif'}`,
          pendingGroupClosure: !isPurchaseClosed && isGroupClosedPending
        });
        if (created?.id) createdOrderIds.push(created.id);
        if (created) createdOrders.push(created);
      });

      // Jika pesanan menggunakan voucher (produk resmi admin), hanguskan voucher (1x Pakai) di lokal, Cloud Firebase & SQLite Admin
      if (appliedVoucher && !hasOnlySellerItems && appliedVoucher.code) {
        await markVoucherAsUsed(
          appliedVoucher.code,
          (finalEmail && finalEmail !== '-' ? finalEmail : name) || 'Pelanggan',
          createdOrderIds[0] || `ORD-${Date.now().toString().slice(-6)}`
        );
      }
    } catch (err) {}

    setIsSubmitting(false);
    onOrderSuccess(source, createdOrders);
    onClose();

    const hasInstantAutoOrder = createdOrders.some((o) => o && o.autoDelivered);
    if (!hasInstantAutoOrder) {
      playUserNoticeSound();
    }
    const isPendingGroupMode = !isPurchaseClosed && isGroupClosedPending;
    if (dompetSettled) {
      onShowToast(
        hasInstantAutoOrder
          ? `⚡ Pembayaran ${formatRupiah(finalTotal)} berhasil! Akun kamu otomatis diproses & dikirim Instant.`
          : isPendingGroupMode
          ? `✅ Pembayaran ${formatRupiah(finalTotal)} via Saldo Dompet berhasil! Pesanan masuk antrean Pending Sementara karena grup sedang ditutup (Sisa saldo: ${formatRupiah(dompetNewBalance)}).`
          : `✅ Pembayaran ${formatRupiah(finalTotal)} via Saldo Dompet berhasil! Sisa saldo: ${formatRupiah(dompetNewBalance)}.`,
        hasInstantAutoOrder ? 'fa-bolt text-success' : 'fa-wallet text-success'
      );
    } else {
      onShowToast(
        isPendingGroupMode
          ? '⏳ Pesanan berhasil masuk antrean Pending Sementara (grup sedang ditutup)! Pantau statusnya di menu Transaksi.'
          : hasOnlySellerItems
          ? '🎉 Pesanan berhasil dikirim ke Toko Seller! Pantau proses pesanan di menu Transaksi.'
          : '🎉 Pesanan berhasil dikirim ke Admin! Anda dapat memantau status pesanan di menu Transaksi.',
        isPendingGroupMode ? 'fa-clock text-warning' : 'fa-circle-check'
      );
    }
  };

  return (
    <div
      className="modal-overlay active"
      id="checkoutModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box checkout-modal-box">
        <button className="modal-close-btn" onClick={onClose} aria-label="Tutup">
          <i className="fa-solid fa-xmark"></i>
        </button>

        <div className="modal-header">
          <div className="modal-product-icon checkout-header-icon">
            <i className="fa-solid fa-cash-register"></i>
          </div>
          <div>
            <span className="modal-tag">Checkout Pesanan</span>
            <h3>Rincian & Pembayaran Akun</h3>
          </div>
        </div>

        <div className="modal-body checkout-modal-body">
          {/* 1. Detail Item Pesanan */}
          <div className="checkout-section">
            <h4 className="checkout-section-title">
              <i className="fa-solid fa-list-check text-primary"></i> Detail Item Pesanan
            </h4>
            <div className="checkout-items-table-wrapper">
              <table className="checkout-items-table">
                <thead>
                  <tr>
                    <th>Jenis Item</th>
                    <th>Harga</th>
                    <th style={{ textAlign: 'center' }}>Qty</th>
                    <th style={{ textAlign: 'right' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={idx}>
                      <td>
                        <span className="checkout-item-title">{item.name}</span>
                        <span className="checkout-item-badge">
                          {item.duration} &bull; {item.via}
                        </span>
                      </td>
                      <td>{formatRupiah(item.price)}</td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{item.qty}x</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#34d399' }}>
                        {formatRupiah(item.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Voucher & Kode Diskon Input — khusus produk Katalog Resmi Admin (tidak tersedia untuk produk Seller) */}
            {!hasOnlySellerItems && (
              <div className="checkout-voucher-section">
                <div className="checkout-voucher-header">
                  <label htmlFor="checkoutVoucherInput" className="checkout-voucher-title">
                    <i className="fa-solid fa-ticket text-cyan"></i>
                    <span>Punya Kode Voucher / Diskon?</span>
                    {hasSellerItems && hasOfficialItems && (
                      <small style={{ marginLeft: '6px', fontSize: '0.72rem', color: '#0369a1', fontWeight: 600 }}>
                        (Khusus Katalog Resmi Admin)
                      </small>
                    )}
                  </label>
                </div>

                {!appliedVoucher ? (
                  <div className="checkout-voucher-input-row">
                    <div className="clean-input-wrapper voucher-input-wrap">
                      <i className="fa-solid fa-tag clean-input-lead-icon text-cyan"></i>
                      <input
                        type="text"
                        id="checkoutVoucherInput"
                        className="clean-field-control checkout-voucher-input"
                        placeholder="Masukkan kode voucher..."
                        value={voucherCodeInput}
                        onChange={(e) => setVoucherCodeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyVoucher();
                          }
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn-apply-voucher"
                      disabled={isCheckingVoucher}
                      onClick={() => handleApplyVoucher()}
                    >
                      <i className={`fa-solid ${isCheckingVoucher ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>{' '}
                      {isCheckingVoucher ? 'Cek...' : 'Gunakan'}
                    </button>
                  </div>
                ) : (
                  <div className="checkout-applied-voucher-card">
                    <div className="applied-voucher-left">
                      <div className="applied-voucher-icon">
                        <i className={appliedVoucher.icon || "fa-solid fa-circle-check text-emerald"}></i>
                      </div>
                      <div className="applied-voucher-details">
                        <div className="applied-voucher-code-wrap">
                          <strong className="applied-voucher-code">{appliedVoucher.code}</strong>
                          <span className="applied-voucher-badge">{appliedVoucher.badge || 'Aktif'}</span>
                        </div>
                        <small className="applied-voucher-desc">{appliedVoucher.description}</small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-remove-voucher"
                      onClick={handleRemoveVoucher}
                      title="Batalkan Voucher"
                    >
                      <i className="fa-solid fa-xmark"></i> Batal
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Rincian Subtotal, Diskon, dan Total Tagihan */}
            <div className="checkout-totals-block">
              <div className="checkout-total-row subtotal-row">
                <span>Subtotal Pesanan:</span>
                <span>{formatRupiah(totalAmount)}</span>
              </div>

              {appliedVoucher && appliedVoucher.type === 'discount' && (
                <div className="checkout-total-row discount-row">
                  <span>
                    <i className="fa-solid fa-ticket text-teal"></i> Potongan Voucher ({appliedVoucher.code}):
                  </span>
                  <span className="discount-value">- {formatRupiah(discountAmount)}</span>
                </div>
              )}

              {appliedVoucher && !hasOnlySellerItems && appliedVoucher.type === 'full_free' && (
                <div className="checkout-total-row discount-row full-free-row">
                  <span>
                    <i className="fa-solid fa-crown text-warning"></i> Diskon Full Gratis ({appliedVoucher.code}):
                  </span>
                  <span className="discount-value">
                    - {formatRupiah(discountAmount)} {hasSellerItems ? '(100% Produk Resmi Gratis)' : '(Full 100% Gratis)'}
                  </span>
                </div>
              )}

              {appliedVoucher && appliedVoucher.type === 'free_item' && (
                <div className="checkout-total-row bonus-row">
                  <span>
                    <i className="fa-solid fa-gift text-cyan"></i> Bonus Item Gratis:
                  </span>
                  <span className="bonus-value">1x {selectedBonusItem} (Rp 0 - FREE)</span>
                </div>
              )}

              {hasSellerItems && isGatewayMethod && checkoutFeeInfo.netProductTotal > 0 ? (
                <div className="checkout-total-row admin-fee-row">
                  <span>
                    <i className="fa-solid fa-shield-halved text-cyan"></i> Biaya Layanan Gateway:
                  </span>
                  <span className="admin-fee-value" style={{ fontSize: '0.8rem' }}>Otomatis saat di QRIS Gateway</span>
                </div>
              ) : adminFeeAmount > 0 ? (
                <div className="checkout-total-row admin-fee-row">
                  <span>
                    <i className="fa-solid fa-shield-halved text-cyan"></i> Biaya Layanan:
                  </span>
                  <span className="admin-fee-value">+ {formatRupiah(adminFeeAmount)}</span>
                </div>
              ) : null}

              <div className="checkout-grand-total">
                <span>Total Tagihan:</span>
                <strong className={finalTotal === 0 ? 'text-free-glow' : ''}>
                  {finalTotal === 0 ? 'Rp 0 (FULL GRATIS)' : formatRupiah(finalTotal)}
                </strong>
              </div>
            </div>
          </div>

          {/* 2. Data Pemesan (Lurus ke bawah, rapi, bersih) */}
          <div className="checkout-section">
            <h4 className="checkout-section-title">
              <i className="fa-solid fa-user-check text-cyan"></i> Data Pemesan
            </h4>

            {authUser && (() => {
              const acctBadge = getAccountVerificationBadgeInfo(authUser);
              return (
                <div className={`checkout-google-sync-notice checkout-buyer-account-banner ${acctBadge.badgeClass}`}>
                  <div className="sync-notice-left">
                    {authUser.picture ? (
                      <img
                        src={authUser.picture}
                        alt={acctBadge.displayName}
                        className="checkout-sync-avatar"
                        referrerPolicy="no-referrer"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    ) : (
                      <div className="checkout-sync-avatar-fallback">
                        <i className={authUser.isGoogle ? 'fa-brands fa-google text-danger' : 'fa-solid fa-user text-cyan'}></i>
                      </div>
                    )}
                    <div className="sync-notice-account-details">
                      <div className="sync-notice-account-name-row">
                        <span className="sync-notice-account-prefix">Akun Profil:</span>
                        <strong className="sync-notice-account-name">{acctBadge.displayName}</strong>
                        <i
                          className={`${acctBadge.iconClass} verified-check-icon ${acctBadge.isBlueVerified ? 'is-blue' : 'is-green'}`}
                          title={acctBadge.title}
                        ></i>
                      </div>
                      <span className="sync-notice-account-sub">
                        {acctBadge.handle ? `${acctBadge.handle} • ` : ''}
                        {authUser.email || '-'}
                      </span>
                    </div>
                  </div>
                  <span className={`sync-notice-pill verified-tier-pill ${acctBadge.isBlueVerified ? 'is-blue' : 'is-green'}`}>
                    <i className="fa-solid fa-circle-check"></i>
                    <span>{acctBadge.isBlueVerified ? 'Terverifikasi Admin (Biru)' : 'Terverifikasi Profil (Hijau)'}</span>
                  </span>
                </div>
              );
            })()}

            <div className="clean-vertical-form">
              {/* 1. Username Akun */}
              <div className="clean-field-group">
                <label htmlFor="checkoutBuyerUsername" className="clean-field-label">
                  <i className="fa-solid fa-at text-cyan"></i>
                  <span>Username Akun</span>
                  <span className="clean-field-badge badge-opt">Opsional</span>
                </label>
                <div className="clean-input-wrapper">
                  <i className="fa-solid fa-user-tag clean-input-lead-icon text-cyan"></i>
                  <input
                    type="text"
                    id="checkoutBuyerUsername"
                    className="clean-field-control"
                    placeholder="Masukkan username akun pemesan (Opsional)..."
                    value={buyerUsername}
                    onChange={(e) => setBuyerUsername(e.target.value)}
                  />
                </div>
              </div>

              {/* 2. Nama Lengkap */}
              <div className="clean-field-group">
                <label htmlFor="checkoutBuyerName" className="clean-field-label">
                  <i className="fa-solid fa-user text-emerald"></i>
                  <span>Nama Akun Profil / Pembeli</span>
                  {authUser ? (() => {
                    const b = getAccountVerificationBadgeInfo(authUser);
                    return (
                      <span className={`clean-field-badge verified-tier-pill ${b.isBlueVerified ? 'is-blue' : 'is-green'}`}>
                        <i className="fa-solid fa-circle-check" style={{ marginRight: '4px' }}></i>
                        {b.isBlueVerified ? 'Centang Biru' : 'Centang Hijau'}
                      </span>
                    );
                  })() : (
                    <span className="clean-field-badge badge-req">*Wajib</span>
                  )}
                </label>
                <div className="clean-input-wrapper">
                  <i className="fa-solid fa-user clean-input-lead-icon text-emerald"></i>
                  <input
                    type="text"
                    id="checkoutBuyerName"
                    required
                    className="clean-field-control"
                    placeholder="Contoh: Andi Pratama"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                  />
                </div>
              </div>

              {/* 3. Email / Gmail Akun */}
              <div className="clean-field-group">
                <label htmlFor="checkoutBuyerEmail" className="clean-field-label">
                  <i className="fa-brands fa-google text-amber"></i>
                  <span>Email / Gmail Aktif</span>
                  <span className="clean-field-badge badge-req">*Wajib</span>
                </label>
                <div className="clean-input-wrapper">
                  <i className="fa-solid fa-envelope clean-input-lead-icon text-amber"></i>
                  <input
                    type="email"
                    id="checkoutBuyerEmail"
                    required
                    className="clean-field-control"
                    placeholder="Contoh: emailkamu@gmail.com"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                  />
                </div>
              </div>

              {/* 4. Nomor WhatsApp */}
              <div className={`clean-field-group ${!buyerWa.trim() ? 'field-highlight-wa' : ''}`}>
                <label htmlFor="checkoutBuyerWa" className="clean-field-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <i className="fa-brands fa-whatsapp text-success"></i>
                    <span>Nomor Telepon / WhatsApp Aktif</span>
                  </div>
                  {!buyerWa.trim() ? (
                    <span className="clean-field-badge" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.5)', fontWeight: 700, fontSize: '0.72rem', padding: '2px 8px', borderRadius: '6px' }}>
                      <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '4px' }}></i>Jangan Lupa Diisi
                    </span>
                  ) : (
                    <span className="clean-field-badge badge-req" style={{ color: '#10b981', background: 'rgba(16, 185, 129, 0.15)', borderColor: 'rgba(16, 185, 129, 0.3)' }}>
                      <i className="fa-solid fa-check" style={{ marginRight: '4px' }}></i>Sudah Terisi
                    </span>
                  )}
                </label>
                <div className="clean-input-wrapper" style={!buyerWa.trim() ? { borderColor: 'rgba(245, 158, 11, 0.65)', boxShadow: '0 0 0 2px rgba(245, 158, 11, 0.15)' } : {}}>
                  <i className="fa-brands fa-whatsapp clean-input-lead-icon text-success"></i>
                  <input
                    type="tel"
                    id="checkoutBuyerWa"
                    required
                    className="clean-field-control"
                    placeholder="Contoh: 081234567890 (Wajib diisi)"
                    value={buyerWa}
                    onChange={(e) => setBuyerWa(e.target.value)}
                  />
                </div>
                <div style={{ marginTop: '6px', fontSize: '0.78rem', color: !buyerWa.trim() ? '#fbbf24' : 'var(--text-muted, #94a3b8)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <i className={!buyerWa.trim() ? 'fa-solid fa-bullhorn text-warning' : 'fa-solid fa-circle-info'}></i>
                  <span><strong>Arahan:</strong> Jangan lupa isi nomor telepon / WhatsApp kamu agar admin dapat mengirimkan detail akun & informasi pesanan!</span>
                </div>
              </div>

              {/* Special CapCut Field */}
              {hasCapcutOwnAccount && (
                <div className="clean-field-group">
                  <label htmlFor="checkoutCapcutAccount" className="clean-field-label">
                    <i className="fa-solid fa-scissors text-teal"></i>
                    <span>Nama / ID Akun CapCut</span>
                    <span className="clean-field-badge badge-req">*Wajib CapCut</span>
                  </label>
                  <div className="clean-input-wrapper">
                    <i className="fa-solid fa-user-pen clean-input-lead-icon text-teal"></i>
                    <input
                      type="text"
                      id="checkoutCapcutAccount"
                      required
                      className="clean-field-control"
                      placeholder="Masukkan ID / Nama Akun CapCut kamu..."
                      value={capcutAccount}
                      onChange={(e) => setCapcutAccount(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {/* Masukan Data Akun Mobile Legends (jika ada item MLBB di keranjang) */}
              {hasMlbbItem && (
                <div className="mlbb-account-box" style={{ marginTop: '10px', marginBottom: 0 }}>
                  <div className="mlbb-account-box-header">
                    <span className="mlbb-account-step-pill">
                      <i className="fa-solid fa-user-check"></i> Masukan Data Akun
                    </span>
                    {mlUserId && mlZoneId && (
                      <span className="roblox-verified-badge">
                        <i className="fa-solid fa-circle-check"></i> {mlUserId} ({mlZoneId})
                      </span>
                    )}
                  </div>

                  <div className="mlbb-account-fields-grid">
                    <div className="mlbb-account-field">
                      <label className="mlbb-account-label" htmlFor="checkoutMlUserId">
                        User ID
                      </label>
                      <input
                        id="checkoutMlUserId"
                        type="text"
                        inputMode="numeric"
                        required
                        className={`mlbb-account-input ${mlUserId.trim().length >= 4 ? 'is-valid' : ''}`}
                        placeholder="User ID (cth: 1268190411)"
                        value={mlUserId}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const m = raw.match(/^\s*(\d+)\s*\((\d+)\)\s*$/);
                          if (m) {
                            setMlUserId(m[1]);
                            setMlZoneId(m[2]);
                          } else {
                            setMlUserId(raw.replace(/\D/g, ''));
                          }
                        }}
                      />
                    </div>

                    <div className="mlbb-account-field">
                      <label className="mlbb-account-label" htmlFor="checkoutMlZoneId">
                        Zone ID
                      </label>
                      <input
                        id="checkoutMlZoneId"
                        type="text"
                        inputMode="numeric"
                        required
                        className={`mlbb-account-input ${mlZoneId.trim().length >= 2 ? 'is-valid' : ''}`}
                        placeholder="Zone ID (cth: 15148)"
                        value={mlZoneId}
                        onChange={(e) => setMlZoneId(e.target.value.replace(/\D/g, ''))}
                      />
                    </div>
                  </div>

                  <ul className="mlbb-account-notes">
                    <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
                    <li>Kode Voucher akan dikirimkan melalui nomor WhatsApp terdaftar.</li>
                  </ul>
                </div>
              )}

              {/* Masukan Data Akun Roblox (jika ada item Robux Roblox di keranjang/checkout) */}
              {hasRobloxItem && (
                <div className="mlbb-account-box" style={{ marginTop: '10px', marginBottom: 0 }}>
                  <div className="mlbb-account-box-header">
                    <span className="mlbb-account-step-pill">
                      <i className="fa-solid fa-cube"></i> Masukan Data Akun (Roblox)
                    </span>
                    {buyerUsername.trim().length >= 3 && (
                      <span className="roblox-verified-badge">
                        <i className="fa-solid fa-circle-check"></i> @{buyerUsername.replace(/^@/, '').trim()}
                      </span>
                    )}
                  </div>

                  <div className="mlbb-account-field">
                    <label className="mlbb-account-label" htmlFor="checkoutRobloxUsername">
                      Username Akun Roblox (Wajib)
                    </label>
                    <input
                      id="checkoutRobloxUsername"
                      type="text"
                      required
                      className={`mlbb-account-input ${buyerUsername.trim().length >= 3 ? 'is-valid' : ''}`}
                      placeholder="Masukkan username akun Roblox kamu..."
                      value={buyerUsername}
                      onChange={(e) => setBuyerUsername(e.target.value)}
                    />
                  </div>

                  <ul className="mlbb-account-notes">
                    <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
                    <li>Kode Voucher akan dikirimkan melalui nomor WhatsApp terdaftar.</li>
                  </ul>
                </div>
              )}

              {/* Masukan Data Akun Wuthering Waves (jika ada item Lunites di keranjang) */}
              {hasWuwaItem && (
                <div className="mlbb-account-box" style={{ marginTop: '10px', marginBottom: 0 }}>
                  <div className="mlbb-account-box-header">
                    <span className="mlbb-account-step-pill">
                      <i className="fa-solid fa-moon"></i> Masukan Data Akun (Wuthering Waves)
                    </span>
                    {wuwaUserId.trim().length >= 4 && wuwaServer && (
                      <span className="roblox-verified-badge">
                        <i className="fa-solid fa-circle-check"></i> {wuwaUserId} ({wuwaServer})
                      </span>
                    )}
                  </div>

                  <div className="mlbb-account-fields-grid">
                    <div className="mlbb-account-field">
                      <label className="mlbb-account-label" htmlFor="checkoutWuwaUserId">
                        User ID
                      </label>
                      <input
                        id="checkoutWuwaUserId"
                        type="text"
                        inputMode="numeric"
                        required
                        className={`mlbb-account-input ${wuwaUserId.trim().length >= 4 ? 'is-valid' : ''}`}
                        placeholder="Masukkan User ID"
                        value={wuwaUserId}
                        onChange={(e) => setWuwaUserId(e.target.value.replace(/\D/g, ''))}
                      />
                    </div>

                    <div className="mlbb-account-field">
                      <label className="mlbb-account-label" htmlFor="checkoutWuwaServer">
                        Server
                      </label>
                      <select
                        id="checkoutWuwaServer"
                        className={`mlbb-account-input wuwa-server-select ${wuwaServer ? 'is-valid' : ''}`}
                        value={wuwaServer}
                        onChange={(e) => setWuwaServer(e.target.value)}
                      >
                        {WUWA_SERVERS.map((srv) => (
                          <option key={srv} value={srv}>
                            {srv}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <ul className="mlbb-account-notes">
                    <li>Pastikan User ID dan Server sesuai dengan profil in-game Wuthering Waves Anda.</li>
                    <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
                  </ul>
                </div>
              )}

              {/* Masukan Data Akun Blood Strike (jika ada item Golds Blood Strike) */}
              {hasBloodStrikeItem && (
                <div className="mlbb-account-box" style={{ marginTop: '10px', marginBottom: 0 }}>
                  <div className="mlbb-account-box-header">
                    <span className="mlbb-account-step-pill">
                      <i className="fa-solid fa-crosshairs"></i> Masukan Data Akun (Blood Strike)
                    </span>
                    {bsUserId.trim().length >= 4 && (
                      <span className="roblox-verified-badge">
                        <i className="fa-solid fa-circle-check"></i> ID: {bsUserId}
                      </span>
                    )}
                  </div>

                  <div className="mlbb-account-field">
                    <label className="mlbb-account-label" htmlFor="checkoutBsUserId">
                      User ID Blood Strike
                    </label>
                    <input
                      id="checkoutBsUserId"
                      type="text"
                      inputMode="numeric"
                      required
                      className={`mlbb-account-input ${bsUserId.trim().length >= 4 ? 'is-valid' : ''}`}
                      placeholder="Masukkan User ID Blood Strike"
                      value={bsUserId}
                      onChange={(e) => setBsUserId(e.target.value.replace(/\D/g, ''))}
                    />
                  </div>

                  <ul className="mlbb-account-notes">
                    <li>Pastikan User ID sesuai dengan profil di game Blood Strike Anda.</li>
                    <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
                  </ul>
                </div>
              )}

              {/* Masukan Data Akun Steam (jika checkout Steam Key tanpa MLBB/Roblox/WuWa/BloodStrike) */}
              {hasSteamItem && !hasRobloxItem && !hasMlbbItem && !hasWuwaItem && !hasBloodStrikeItem && (
                <div className="mlbb-account-box" style={{ marginTop: '10px', marginBottom: 0 }}>
                  <div className="mlbb-account-box-header">
                    <span className="mlbb-account-step-pill">
                      <i className="fa-brands fa-steam"></i> Masukan Data Akun (Steam Key)
                    </span>
                    <span className="clean-field-badge badge-opt">Opsional</span>
                  </div>
                  <div className="mlbb-account-field">
                    <label className="mlbb-account-label" htmlFor="checkoutSteamUsername">
                      Username Steam / ID Akun
                    </label>
                    <input
                      id="checkoutSteamUsername"
                      type="text"
                      className="mlbb-account-input"
                      placeholder="Masukkan Username Steam atau SteamID (Opsional)..."
                      value={buyerUsername}
                      onChange={(e) => setBuyerUsername(e.target.value)}
                    />
                  </div>
                  <ul className="mlbb-account-notes">
                    <li>Kami akan menghubungi nomor WhatsApp terdaftar jika ada kendala.</li>
                    <li>Kode Voucher / Steam Key akan dikirimkan melalui nomor WhatsApp terdaftar.</li>
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* 3. Metode Pembayaran */}
          <div className="checkout-section">
            <h4 className="checkout-section-title">
              <i className="fa-solid fa-wallet text-warning"></i> Metode Pembayaran
            </h4>
            <p className="checkout-section-desc">Pilih salah satu metode pembayaran di bawah ini:</p>

            {/* Arahan Pengingat Nomor HP jika belum diisi */}
            {!buyerWa.trim() && (
              <div
                style={{
                  background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.14), rgba(234, 88, 12, 0.08))',
                  border: '1.5px dashed rgba(245, 158, 11, 0.55)',
                  borderRadius: '12px',
                  padding: '10px 14px',
                  marginBottom: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: 'rgba(245, 158, 11, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', flexShrink: 0, fontSize: '0.95rem' }}>
                    <i className="fa-solid fa-phone-volume"></i>
                  </div>
                  <div>
                    <strong style={{ color: '#fbbf24', fontSize: '0.86rem', display: 'block' }}>
                      Pengingat: Jangan lupa isi nomor telepon kamu!
                    </strong>
                    <span style={{ color: '#cbd5e1', fontSize: '0.78rem' }}>
                      Nomor telepon di bagian atas belum terisi. Harap diisi agar pesanan kamu dapat diproses dengan cepat.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('checkoutBuyerWa');
                    el?.focus();
                    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  style={{
                    background: '#f59e0b',
                    color: '#0f172a',
                    fontWeight: 700,
                    fontSize: '0.75rem',
                    padding: '7px 12px',
                    borderRadius: '8px',
                    border: 'none',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  <i className="fa-solid fa-pen-to-square"></i> Isi Nomor
                </button>
              </div>
            )}

            {/* Pilihan Metode Pembayaran (Grid Bersih, Rapi & Responsif) */}
            <div className="checkout-payment-methods-grid">
              {/* 0. Saldo Dompet ChaizStore */}
              <div
                className={`checkout-pay-card dompet-card ${selectedMethod === 'dompet' ? 'active' : ''}`}
                onClick={() => handleMethodSelect('dompet')}
              >
                <div className="pay-card-top">
                  <div className="pay-card-icon-wrap" style={{ color: '#f59e0b', background: 'rgba(245, 158, 11, 0.16)' }}>
                    <i className="fa-solid fa-wallet"></i>
                  </div>
                  <span className={`pay-card-badge ${finalTotal === 0 || dompetCheck.canPay ? 'badge-emerald' : 'badge-amber'}`}>
                    {isSyncingDompet
                      ? 'Cek Saldo...'
                      : finalTotal === 0 || dompetCheck.canPay
                      ? 'Saldo Cukup • Lunas Instan'
                      : `Kurang ${formatRupiah(dompetCheck.shortfall)}`}
                  </span>
                </div>
                <div className="pay-card-body">
                  <strong>Bayar Pakai Saldo Dompet</strong>
                  <small>
                    Saldo Anda: <strong>{formatRupiah(dompetBalance)}</strong> • Bisa untuk semua Akun Premium &amp; Top Up
                  </small>
                </div>
                <div className="pay-card-indicator">
                  <i className={selectedMethod === 'dompet' ? 'fa-solid fa-circle-check text-warning' : 'fa-regular fa-circle'}></i>
                </div>
              </div>

              {/* 1. QRIS Gateway */}
              <div
                className={`checkout-pay-card ${selectedMethod === 'qris' ? 'active' : ''}`}
                onClick={() => handleMethodSelect('qris')}
              >
                <div className="pay-card-top">
                  <div className="pay-card-logo-wrap">
                    <QrisLogo />
                  </div>
                  <span className="pay-card-badge badge-emerald">Dinamis Otomatis</span>
                </div>
                <div className="pay-card-body">
                  <strong>QRIS Gateway</strong>
                  <small>Semua Bank & E-Wallet (BCA, Mandiri, BRI, DANA, OVO, dll)</small>
                </div>
                <div className="pay-card-indicator">
                  <i className={selectedMethod === 'qris' ? "fa-solid fa-circle-check text-emerald" : "fa-regular fa-circle"}></i>
                </div>
              </div>

              {/* 2. GoPay Instant */}
              <div
                className={`checkout-pay-card ${selectedMethod === 'gopay' ? 'active' : ''}`}
                onClick={() => handleMethodSelect('gopay')}
              >
                <div className="pay-card-top">
                  <div className="pay-card-logo-wrap gopay-wrap">
                    <GopayLogo />
                  </div>
                  <span className="pay-card-badge badge-cyan">Buka App Langsung</span>
                </div>
                <div className="pay-card-body">
                  <strong>GoPay Instant</strong>
                  <small>Bayar via Aplikasi GoPay di HP / Salin Nomor / QR</small>
                </div>
                <div className="pay-card-indicator">
                  <i className={selectedMethod === 'gopay' ? "fa-solid fa-circle-check text-cyan" : "fa-regular fa-circle"}></i>
                </div>
              </div>

              {/* 3. DANA / E-Wallet Manual */}
              <div
                className={`checkout-pay-card ${selectedMethod === 'ewallet' ? 'active' : ''}`}
                onClick={() => handleMethodSelect('ewallet')}
              >
                <div className="pay-card-top">
                  <div className="pay-card-icon-wrap text-cyan">
                    <i className="fa-solid fa-wallet"></i>
                  </div>
                  <span className="pay-card-badge badge-blue">Bebas Biaya</span>
                </div>
                <div className="pay-card-body">
                  <strong>DANA / E-Wallet</strong>
                  <small>0818-0973-0331 (a.n ChaizStore)</small>
                </div>
                <div className="pay-card-indicator">
                  <i className={selectedMethod === 'ewallet' ? "fa-solid fa-circle-check text-cyan" : "fa-regular fa-circle"}></i>
                </div>
              </div>

              {/* 4. Transfer Bank */}
              <div
                className={`checkout-pay-card ${selectedMethod === 'bank' ? 'active' : ''}`}
                onClick={() => handleMethodSelect('bank')}
              >
                <div className="pay-card-top">
                  <div className="pay-card-icon-wrap text-purple">
                    <i className="fa-solid fa-building-columns"></i>
                  </div>
                  <span className="pay-card-badge badge-purple">Bank Syariah</span>
                </div>
                <div className="pay-card-body">
                  <strong>Bank Muamalat</strong>
                  <small>1410043224 (a.n ChaizStore)</small>
                </div>
                <div className="pay-card-indicator">
                  <i className={selectedMethod === 'bank' ? "fa-solid fa-circle-check text-purple" : "fa-regular fa-circle"}></i>
                </div>
              </div>
            </div>

            {finalTotal === 0 && (
              <div className="method-free-banner">
                <i className="fa-solid fa-crown text-warning"></i>
                <span>
                  Voucher Full Gratis Aktif! Total Tagihan <strong>Rp 0</strong>. Tidak perlu transfer pembayaran.
                </span>
              </div>
            )}

            {/* Detail & Panduan Metode Terpilih */}
            {finalTotal > 0 && selectedMethod === 'dompet' && (
              <div className="checkout-method-detail-panel dompet-panel">
                <div className="panel-header-row">
                  <div className="panel-icon-circle text-warning" style={{ background: 'rgba(245, 158, 11, 0.16)' }}>
                    <i className="fa-solid fa-wallet"></i>
                  </div>
                  <div className="panel-title-text">
                    <strong>Pembayaran Menggunakan Saldo Dompet</strong>
                    <small>Potong saldo Dompet secara otomatis tanpa perlu transfer manual</small>
                  </div>
                </div>
                <div className="panel-account-strip">
                  <div className="strip-left">
                    <span className="strip-label">Saldo Dompet Anda Saat Ini:</span>
                    <strong className="strip-number">{formatRupiah(dompetBalance)}</strong>
                    <span className="strip-owner" style={{ color: dompetCheck.canPay ? '#10b981' : '#f87171', fontWeight: 700 }}>
                      {dompetCheck.canPay
                        ? `Tagihan ${formatRupiah(finalTotal)} • Sisa saldo nanti: ${formatRupiah(dompetCheck.newBalance)}`
                        : `Tagihan ${formatRupiah(finalTotal)} • Saldo kurang ${formatRupiah(dompetCheck.shortfall)}`}
                    </span>
                  </div>
                  {!dompetCheck.canPay && typeof onGoToDompet === 'function' && (
                    <button
                      type="button"
                      className="btn-strip-copy"
                      onClick={onGoToDompet}
                    >
                      <i className="fa-solid fa-plus-circle"></i> Isi Saldo Dompet
                    </button>
                  )}
                </div>
                <div className="panel-features-list">
                  {dompetCheck.canPay ? (
                    <>
                      <div className="panel-feat-item">
                        <i className="fa-solid fa-circle-check text-emerald"></i>
                        <span>Saldo Anda mencukupi untuk membayar tagihan <strong>{formatRupiah(finalTotal)}</strong> secara penuh.</span>
                      </div>
                      <div className="panel-feat-item">
                        <i className="fa-solid fa-bolt text-warning"></i>
                        <span>Pembayaran langsung berstatus <strong>LUNAS</strong> dan pesanan otomatis masuk antrean Admin.</span>
                      </div>
                    </>
                  ) : (
                    <div className="panel-feat-item">
                      <i className="fa-solid fa-triangle-exclamation text-warning"></i>
                      <span>
                        Saldo Dompet Anda belum cukup. Klik <strong>Isi Saldo Dompet</strong> untuk top up via QRIS instan atau pilih metode bayar lain di atas.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {finalTotal > 0 && selectedMethod === 'qris' && (
              <div className="checkout-method-detail-panel qris-panel">
                <div className="panel-header-row">
                  <div className="panel-icon-brand"><QrisLogo /></div>
                  <div className="panel-title-text">
                    <strong>QRIS Payment Gateway Otomatis</strong>
                    <small>Dapat di-scan dengan semua aplikasi Mobile Banking & E-Wallet</small>
                  </div>
                </div>
                <div className="panel-features-list">
                  <div className="panel-feat-item">
                    <i className="fa-solid fa-shield-check text-emerald"></i>
                    <span>Nominal tagihan <strong>{formatRupiah(finalTotal)}</strong> otomatis terkunci dan terverifikasi instan.</span>
                  </div>
                  <div className="panel-feat-item">
                    <i className="fa-solid fa-bolt text-warning"></i>
                    <span>Pesanan otomatis diproses kilat dan langsung masuk antrean prioritas sistem admin.</span>
                  </div>
                </div>
              </div>
            )}

            {finalTotal > 0 && selectedMethod === 'gopay' && (
              <div className="checkout-method-detail-panel gopay-panel">
                <div className="panel-header-row">
                  <div className="panel-icon-brand"><GopayLogo /></div>
                  <div className="panel-title-text">
                    <strong>GoPay Instant Gateway & Saldo GoPay</strong>
                    <small>Bayar instan via Aplikasi GoPay di HP atau scan QR GoPay</small>
                  </div>
                </div>
                <div className="panel-account-strip">
                  <div className="strip-left">
                    <span className="strip-label">Nomor Akun GoPay ChaizStore:</span>
                    <strong className="strip-number">0818-0973-0331</strong>
                    <span className="strip-owner">a.n Haris / ChaizStore</span>
                  </div>
                  <button
                    type="button"
                    className="btn-strip-copy"
                    onClick={() => handleCopyRekening('081809730331', 'Nomor GoPay')}
                  >
                    <i className="fa-regular fa-copy"></i> Salin Nomor
                  </button>
                </div>
                <div className="panel-features-list">
                  <div className="panel-feat-item">
                    <i className="fa-solid fa-mobile-screen-button text-cyan"></i>
                    <span>Tersedia tombol <strong>Buka Aplikasi GoPay</strong> di halaman pembayaran untuk bayar langsung di HP.</span>
                  </div>
                  <div className="panel-feat-item">
                    <i className="fa-solid fa-bolt text-warning"></i>
                    <span>Verifikasi instan otomatis dan aman terhubung langsung ke sistem.</span>
                  </div>
                </div>
              </div>
            )}

            {finalTotal > 0 && selectedMethod === 'ewallet' && (
              <div className="checkout-method-detail-panel ewallet-panel">
                <div className="panel-header-row">
                  <div className="panel-icon-circle text-cyan"><i className="fa-solid fa-wallet"></i></div>
                  <div className="panel-title-text">
                    <strong>Transfer Manual E-Wallet (DANA / OVO / ShopeePay)</strong>
                    <small>Kirim saldo ke nomor E-Wallet resmi ChaizStore di bawah ini</small>
                  </div>
                </div>
                <div className="panel-account-strip">
                  <div className="strip-left">
                    <span className="strip-label">Nomor E-Wallet (DANA / OVO / ShopeePay):</span>
                    <strong className="strip-number">0818-0973-0331</strong>
                    <span className="strip-owner">a.n Haris / ChaizStore</span>
                  </div>
                  <button
                    type="button"
                    className="btn-strip-copy"
                    onClick={() => handleCopyRekening('081809730331', 'Nomor E-Wallet')}
                  >
                    <i className="fa-regular fa-copy"></i> Salin Nomor
                  </button>
                </div>
                <div className="panel-features-list">
                  <div className="panel-feat-item">
                    <i className="fa-solid fa-circle-check text-emerald"></i>
                    <span>Transfer sesuai total tagihan <strong>{formatRupiah(finalTotal)}</strong> ke nomor di atas.</span>
                  </div>
                  <div className="panel-feat-item">
                    <i className="fa-solid fa-bolt text-warning"></i>
                    <span>Setelah transfer, klik tombol <strong>Kirim Pesanan</strong> di bawah. Admin langsung memproses pesanan Anda kilat 1-5 menit.</span>
                  </div>
                </div>
              </div>
            )}

            {finalTotal > 0 && selectedMethod === 'bank' && (
              <div className="checkout-method-detail-panel bank-panel">
                <div className="panel-header-row">
                  <div className="panel-icon-circle text-purple"><i className="fa-solid fa-building-columns"></i></div>
                  <div className="panel-title-text">
                    <strong>Transfer Bank Muamalat</strong>
                    <small>Transfer via m-Banking, ATM, atau Bank Syariah manapun</small>
                  </div>
                </div>
                <div className="panel-account-strip">
                  <div className="strip-left">
                    <span className="strip-label">Rekening Bank Muamalat:</span>
                    <strong className="strip-number">1410043224</strong>
                    <span className="strip-owner">a.n ChaizStore / Haris</span>
                  </div>
                  <button
                    type="button"
                    className="btn-strip-copy"
                    onClick={() => handleCopyRekening('1410043224', 'Rekening Bank Muamalat')}
                  >
                    <i className="fa-regular fa-copy"></i> Salin Rekening
                  </button>
                </div>
                <div className="panel-features-list">
                  <div className="panel-feat-item">
                    <i className="fa-solid fa-circle-check text-emerald"></i>
                    <span>Transfer sesuai total tagihan <strong>{formatRupiah(finalTotal)}</strong> ke rekening di atas.</span>
                  </div>
                  <div className="panel-feat-item">
                    <i className="fa-solid fa-bolt text-warning"></i>
                    <span>Setelah transfer, klik tombol <strong>Kirim Pesanan</strong> di bawah. Admin langsung memproses pesanan Anda kilat 1-5 menit.</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 5. Submit Order Button */}
          <div className="checkout-order-actions">
            {!isPurchaseClosed && isGroupClosedPending && (
              <div className="purchase-closed-modal-banner" style={{ marginBottom: '12px' }}>
                <i className="fa-solid fa-clock"></i>
                <span>
                  <strong>Info Grup Ditutup:</strong> Sistem belanja tetap aktif &amp; transaksi tetap diproses otomatis. Pesanan Anda akan masuk status <strong>Pending Sementara</strong> menunggu grup kembali buka.
                </span>
              </div>
            )}
            {!buyerWa.trim() && (
              <div
                style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  borderRadius: '10px',
                  padding: '9px 13px',
                  marginBottom: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  color: '#fca5a5',
                  fontSize: '0.8rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className="fa-solid fa-circle-exclamation text-danger" style={{ fontSize: '1rem' }}></i>
                  <span>
                    <strong>Perhatian:</strong> Jangan lupa isi nomor telepon kamu di formulir atas sebelum mengirim pesanan!
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('checkoutBuyerWa');
                    el?.focus();
                    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  style={{
                    background: 'rgba(239, 68, 68, 0.2)',
                    border: '1px solid rgba(239, 68, 68, 0.5)',
                    color: '#fecaca',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  Isi Nomor
                </button>
              </div>
            )}
            <button
              type="button"
              className={`btn btn-submit-order ${
                finalTotal === 0
                  ? 'btn-order-free'
                  : selectedMethod === 'dompet'
                  ? 'btn-dompet-order'
                  : selectedMethod === 'gopay'
                  ? 'btn-gopay-order'
                  : selectedMethod === 'qris'
                  ? 'btn-qris-order'
                  : 'btn-manual-order'
              }`}
              disabled={isSubmitting}
              onClick={() => {
                if (finalTotal > 0 && selectedMethod === 'dompet' && !dompetCheck.canPay) {
                  onShowToast(
                    `Saldo Dompet kurang ${formatRupiah(dompetCheck.shortfall)}. Mengarahkan ke menu Top Up Dompet...`,
                    'fa-wallet text-warning'
                  );
                  onGoToDompet?.();
                  return;
                }
                handleSubmitOrder();
              }}
            >
              {isSubmitting ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i>{' '}
                  <span>Memproses Pesanan...</span>
                </>
              ) : finalTotal === 0 ? (
                <>
                  <i className="fa-solid fa-gift"></i>{' '}
                  <span>Klaim Pesanan Gratis</span>{' '}
                  <i className="fa-solid fa-arrow-right"></i>
                </>
              ) : selectedMethod === 'dompet' ? (
                dompetCheck.canPay ? (
                  <>
                    <i className="fa-solid fa-wallet"></i>{' '}
                    <span>Bayar Pakai Saldo Dompet ({formatRupiah(finalTotal)})</span>{' '}
                    <i className="fa-solid fa-arrow-right"></i>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-circle-plus"></i>{' '}
                    <span>Saldo Dompet Kurang ({formatRupiah(dompetCheck.shortfall)}) • Isi Saldo</span>{' '}
                    <i className="fa-solid fa-arrow-right"></i>
                  </>
                )
              ) : selectedMethod === 'gopay' ? (
                <>
                  <i className="fa-solid fa-bolt"></i>{' '}
                  <span>Bayar via GoPay Instant ({formatRupiah(finalTotal)})</span> <i className="fa-solid fa-arrow-right"></i>
                </>
              ) : selectedMethod === 'qris' ? (
                <>
                  <i className="fa-solid fa-qrcode"></i>{' '}
                  <span>Lanjut ke Pembayaran QRIS ({formatRupiah(finalTotal)})</span> <i className="fa-solid fa-arrow-right"></i>
                </>
              ) : (
                <>
                  <i className="fa-solid fa-paper-plane"></i>{' '}
                  <span>Kirim Pesanan ({formatRupiah(finalTotal)})</span> <i className="fa-solid fa-arrow-right"></i>
                </>
              )}
            </button>
          </div>

          <p className="order-guarantee-text">
            {!isPurchaseClosed && isGroupClosedPending ? (
              <>
                <i className="fa-solid fa-clock text-warning"></i> Grup sedang ditutup sementara — sistem tetap aktif &amp; pesanan Anda masuk antrean Pending Sementara.
              </>
            ) : (
              <>
                <i className="fa-solid fa-shield-check text-success"></i> Transaksi Anda 100% aman & bergaransi penuh. Akun dikirim kilat 1-5 menit.
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
