/**
 * ChaizStore Adaptive Payment Gateway & Service Fee Algorithm
 * -------------------------------------------------------------------
 * Dirancang agar setiap transaksi Seller:
 * 1. Seller tetap menerima 100% utuh sesuai harga produk yang dipasang (sellerPayoutAmount).
 * 2. Menyesuaikan dengan biaya aktual Payment Gateway (misal ~Rp 280 - Rp 360 pada QRIS/GoPay)
 *    lalu menambahkan margin layanan acak yang rapi menjadi target Rp 500, Rp 850, atau dibulatkan Rp 1.000
 *    (bisa di bawah Rp 1.000 dan tidak pernah menumpuk menjadi Rp 1.340).
 * 3. Untuk nominal besar di atas Rp 100.000, membulatkan bersih ke kelipatan Rp 500 di atas biaya gateway.
 */

const STANDARD_FEE_TIERS = [500, 850, 1000];

export function estimateJanspayFeeAmount(baseAmount) {
  const cleanAmount = Math.max(0, Math.round(Number(baseAmount) || 0));
  if (cleanAmount <= 0) return 0;
  return Math.max(200, Math.round(200 + cleanAmount * 0.007));
}

export function estimateJanspayGatewayFee(baseAmount) {
  const cleanAmount = Math.max(0, Math.round(Number(baseAmount) || 0));
  if (cleanAmount <= 0) return 0;
  // Estimasi fee QRIS + kode unik gateway (~Rp 335 - Rp 360 pada transaksi standar)
  return estimateJanspayFeeAmount(cleanAmount) + 140;
}

export function pickRandomAdminTotalFeeTarget({
  gatewayFee = 0,
  baseAmount = 0,
  preferredTarget = null,
  randomFn = Math.random
} = {}) {
  const cleanGw = Math.max(0, Math.round(Number(gatewayFee) || 0));
  if (
    preferredTarget != null &&
    Number.isFinite(Number(preferredTarget)) &&
    Number(preferredTarget) > cleanGw + 60
  ) {
    return Math.round(Number(preferredTarget));
  }

  const eligibleStandard = STANDARD_FEE_TIERS.filter((tier) => tier >= cleanGw + 100);
  if (eligibleStandard.length > 0) {
    const r = Math.min(0.999999, Math.max(0, Number(randomFn()) || 0));
    const idx = Math.floor(r * eligibleStandard.length);
    return eligibleStandard[idx];
  }

  // Untuk transaksi nominal besar saat biaya gateway mendekati/di atas 900
  const r = Math.min(0.999999, Math.max(0, Number(randomFn()) || 0));
  const extraMargin = 250 + Math.round(r * 250 + Math.min(600, baseAmount * 0.003));
  return Math.ceil((cleanGw + extraMargin) / 500) * 500;
}

export function calculateGatewayMarkupPlan({
  productSubtotal = 0,
  sellerSubtotal = 0,
  preferredTarget = null,
  randomFn = Math.random
} = {}) {
  const cleanProductTotal = Math.max(0, Math.round(Number(productSubtotal) || 0));
  const cleanSellerSubtotal = Math.max(0, Math.round(Number(sellerSubtotal) || 0));
  if (cleanSellerSubtotal <= 0 || cleanProductTotal <= 0) {
    return {
      hasSellerMarkup: false,
      sellerSubtotal: 0,
      targetCap: 0,
      reservedGwTotal: 0,
      ownerMarkup: 0,
      gatewayRequestAmount: cleanProductTotal
    };
  }

  const estFeeOnly = estimateJanspayFeeAmount(cleanSellerSubtotal);
  const estGwTotal = estFeeOnly + 140;
  const targetCap = pickRandomAdminTotalFeeTarget({
    gatewayFee: estGwTotal,
    baseAmount: cleanSellerSubtotal,
    preferredTarget,
    randomFn
  });

  // Sisihkan ruang untuk fee+kode unik JansPayment agar total yang dibayar pembeli tetap di ~500 / ~850 / <=1.000 (tidak menumpuk 1.340)
  const reservedGwTotal = targetCap === 1000 ? estFeeOnly + 175 : estFeeOnly + 140;
  const ownerMarkup = Math.max(80, targetCap - reservedGwTotal);

  return {
    hasSellerMarkup: true,
    sellerSubtotal: cleanSellerSubtotal,
    targetCap,
    reservedGwTotal,
    ownerMarkup,
    gatewayRequestAmount: Math.max(1, cleanProductTotal + ownerMarkup)
  };
}

export function calculateSellerAdminFeeBreakdown(
  sellerSubtotal,
  { actualGatewayFee = null, preferredTarget = null, randomFn = Math.random } = {}
) {
  const baseAmount = Math.max(0, Math.round(Number(sellerSubtotal) || 0));
  if (baseAmount <= 0) {
    return {
      sellerSubtotal: 0,
      estimatedGatewayFee: 0,
      targetCap: 0,
      adminFee: 0,
      buyerTotal: 0,
      sellerPayoutAmount: 0,
      estimatedOwnerProfit: 0
    };
  }

  const gatewayFee =
    actualGatewayFee != null && Number.isFinite(Number(actualGatewayFee)) && Number(actualGatewayFee) >= 0
      ? Math.round(Number(actualGatewayFee))
      : estimateJanspayGatewayFee(baseAmount);

  const adminFee = pickRandomAdminTotalFeeTarget({
    gatewayFee,
    baseAmount,
    preferredTarget,
    randomFn
  });

  const estimatedOwnerProfit = Math.max(0, adminFee - gatewayFee);

  return {
    sellerSubtotal: baseAmount,
    estimatedGatewayFee: gatewayFee,
    targetCap: adminFee,
    adminFee,
    buyerTotal: baseAmount + adminFee,
    sellerPayoutAmount: baseAmount,
    estimatedOwnerProfit
  };
}

export function isSellerMarketplaceItem(item) {
  if (!item) return false;
  return Boolean(item.isSellerProduct || item.sellerId);
}

/**
 * Hitung rincian total Checkout (termasuk produk Seller vs Katalog Resmi & Voucher)
 * Mengembalikan breakdown keseluruhan serta alokasi per item.
 */
export function calculateOrderCheckoutBreakdown({
  items = [],
  discountAmount = 0,
  isFreeVoucher = false,
  preferredTarget = null,
  actualGatewayFee = null
} = {}) {
  const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
  const itemsSubtotal = safeItems.reduce(
    (sum, it) => sum + Math.max(0, Math.round(Number(it.total ?? (Number(it.price || 0) * (Number(it.qty) || 1))) || 0)),
    0
  );

  const officialItemsSubtotal = safeItems.reduce((sum, it) => {
    if (isSellerMarketplaceItem(it)) return sum;
    return sum + Math.max(0, Math.round(Number(it.total ?? (Number(it.price || 0) * (Number(it.qty) || 1))) || 0));
  }, 0);

  const sellerItemsSubtotal = safeItems.reduce((sum, it) => {
    if (!isSellerMarketplaceItem(it)) return sum;
    return sum + Math.max(0, Math.round(Number(it.total ?? (Number(it.price || 0) * (Number(it.qty) || 1))) || 0));
  }, 0);

  const hasOfficialItems = officialItemsSubtotal > 0;
  const hasSellerItems = sellerItemsSubtotal > 0;
  const hasOnlySellerItems = hasSellerItems && !hasOfficialItems;

  // Voucher / diskon hanya berlaku khusus produk Katalog Resmi Admin (Seller tidak mendapat voucher)
  const effectiveDiscount = hasOnlySellerItems
    ? 0
    : isFreeVoucher
      ? officialItemsSubtotal
      : Math.min(officialItemsSubtotal, Math.max(0, Math.round(Number(discountAmount) || 0)));

  const netOfficialTotal = Math.max(0, officialItemsSubtotal - effectiveDiscount);
  const netProductTotal = netOfficialTotal + sellerItemsSubtotal;

  // Jika produk seller aktif dan subtotal seller > 0, biaya layanan dihitung adaptif di 500 / 850 / 1.000
  const feeBreakdown =
    hasSellerItems && sellerItemsSubtotal > 0
      ? calculateSellerAdminFeeBreakdown(sellerItemsSubtotal, { preferredTarget, actualGatewayFee })
      : {
          sellerSubtotal: 0,
          estimatedGatewayFee: 0,
          targetCap: 0,
          adminFee: 0,
          buyerTotal: netProductTotal,
          sellerPayoutAmount: 0,
          estimatedOwnerProfit: 0
        };

  const finalTotal = netProductTotal + feeBreakdown.adminFee;

  // Hitung porsi fee & payout masing-masing item (untuk keranjang multi-seller & campuran admin+seller)
  let remainingFeePool = feeBreakdown.adminFee;
  let remainingOfficialDiscount = effectiveDiscount;
  const sellerIndices = safeItems
    .map((it, idx) => (isSellerMarketplaceItem(it) ? idx : -1))
    .filter((idx) => idx !== -1);
  const officialIndices = safeItems
    .map((it, idx) => (!isSellerMarketplaceItem(it) ? idx : -1))
    .filter((idx) => idx !== -1);
  const lastSellerIdx = sellerIndices.length > 0 ? sellerIndices[sellerIndices.length - 1] : -1;
  const lastOfficialIdx = officialIndices.length > 0 ? officialIndices[officialIndices.length - 1] : -1;

  const itemBreakdowns = safeItems.map((it, idx) => {
    const lineBase = Math.max(0, Math.round(Number(it.total ?? (Number(it.price || 0) * (Number(it.qty) || 1))) || 0));
    if (!isSellerMarketplaceItem(it)) {
      let lineDiscount = 0;
      if (effectiveDiscount > 0 && officialItemsSubtotal > 0) {
        if (isFreeVoucher || idx === lastOfficialIdx) {
          lineDiscount = Math.min(lineBase, remainingOfficialDiscount);
        } else {
          lineDiscount = Math.min(lineBase, Math.round((lineBase / officialItemsSubtotal) * effectiveDiscount));
        }
        remainingOfficialDiscount = Math.max(0, remainingOfficialDiscount - lineDiscount);
      }
      return {
        lineBase,
        adminFee: 0,
        gatewayFeeEstimate: 0,
        ownerProfit: 0,
        sellerPayoutAmount: 0,
        lineBuyerTotal: isFreeVoucher ? 0 : Math.max(0, lineBase - lineDiscount)
      };
    }

    let itemFee = 0;
    if (feeBreakdown.adminFee > 0 && sellerItemsSubtotal > 0) {
      if (idx === lastSellerIdx) {
        itemFee = Math.max(0, remainingFeePool);
      } else {
        itemFee = Math.round((lineBase / sellerItemsSubtotal) * feeBreakdown.adminFee);
        remainingFeePool = Math.max(0, remainingFeePool - itemFee);
      }
    }
    const itemGwEst = Math.round((lineBase / (sellerItemsSubtotal || 1)) * feeBreakdown.estimatedGatewayFee);
    const itemOwnerProfit = Math.max(0, itemFee - itemGwEst);

    return {
      lineBase,
      adminFee: itemFee,
      gatewayFeeEstimate: itemGwEst,
      ownerProfit: itemOwnerProfit,
      sellerPayoutAmount: lineBase,
      lineBuyerTotal: lineBase + itemFee
    };
  });

  return {
    itemsSubtotal,
    officialItemsSubtotal,
    netOfficialTotal,
    effectiveDiscount,
    netProductTotal,
    hasOfficialItems,
    hasSellerItems,
    hasOnlySellerItems,
    sellerItemsSubtotal,
    adminFee: feeBreakdown.adminFee,
    targetCap: feeBreakdown.targetCap,
    gatewayFeeEstimate: feeBreakdown.estimatedGatewayFee,
    ownerProfitEstimate: feeBreakdown.estimatedOwnerProfit,
    sellerPayoutAmount: sellerItemsSubtotal,
    finalTotal,
    itemBreakdowns
  };
}
