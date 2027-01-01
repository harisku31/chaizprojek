// ===================================================================
// CHAIZPAY SELF-HOSTED QRIS PAYMENT GATEWAY CORE ENGINE
// Shared between Browser, Express + SQLite, and Vercel Serverless
// ===================================================================

export const DEFAULT_CHAIZ_STATIC_QRIS =
  '00020101021126610014COM.GO-JEK.WWW01189360091437613423570210G7613423570303UMI51440014ID.CO.QRIS.WWW0215ID10264793458640303UMI5204899953033605802ID5924ChaizStore 081809730331,6007CIANJUR61054328162070703A016304E7FE';

export const DEFAULT_CHAIZ_NMID = 'ID1026479345864';
export const DEFAULT_SELF_GATEWAY_WEBHOOK_SECRET = 'chz_gw_9f4a2e71c8b34d60a1f95e2d';

export const DEFAULT_SELF_GATEWAY_CONFIG = {
  mode: 'self_qris', // 'self_qris' | 'janspayment'
  merchantName: 'CHAIZSTORE DIGITAL',
  merchantNmid: DEFAULT_CHAIZ_NMID,
  receiverLabel: 'SeaBank: 9012 7501 8272 / GoPay Merchant (A/N CHAIZSTORE DIGITAL)',
  staticQris: DEFAULT_CHAIZ_STATIC_QRIS,
  uniqueCodeMin: 1,
  uniqueCodeMax: 299,
  sessionTimeoutMinutes: 6,
  webhookSecret: DEFAULT_SELF_GATEWAY_WEBHOOK_SECRET,
  allowManualConfirm: true,
  updatedAt: null
};

/**
 * Kalkulasi Checksum CRC16-CCITT (0xFFFF / polynomial 0x1021) standar EMVCo QRIS
 */
export function calculateEmvQrisCrc16(str) {
  const input = String(str || '');
  let crc = 0xffff;
  for (let c = 0; c < input.length; c++) {
    crc ^= input.charCodeAt(c) << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Parse EMVCo TLV root tags dari payload QRIS
 */
export function parseEmvQrisTlv(rawPayload, minTags = 4) {
  const str = String(rawPayload || '').trim();
  const tags = [];
  let idx = 0;
  while (idx + 4 <= str.length) {
    const tag = str.slice(idx, idx + 2);
    const lenStr = str.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(lenStr)) return null;
    const len = Number(lenStr);
    const valStart = idx + 4;
    const valEnd = valStart + len;
    if (valEnd > str.length) return null;
    tags.push({ tag, value: str.slice(valStart, valEnd) });
    idx = valEnd;
  }
  if (idx !== str.length || tags.length < minTags) return null;
  return tags;
}

/**
 * Validasi string QRIS (EMVCo TLV + Tag 00=01 + Tag 58=ID + Checksum CRC16 Tag 63)
 */
export function validateStaticQrisString(rawPayload) {
  const clean = String(rawPayload || '').trim();
  if (!clean || clean.length < 40) {
    return { valid: false, error: 'String QRIS terlalu pendek atau kosong.' };
  }
  const tags = parseEmvQrisTlv(clean);
  if (!tags) {
    return { valid: false, error: 'Format TLV QRIS tidak valid.' };
  }
  const tagMap = new Map(tags.map((t) => [t.tag, t.value]));
  if (tagMap.get('00') !== '01') {
    return { valid: false, error: 'Header payload QRIS (Tag 00) bukan standar 01.' };
  }
  if (!tagMap.get('63') || tagMap.get('63').length !== 4) {
    return { valid: false, error: 'Checksum CRC16 (Tag 63) QRIS tidak ditemukan.' };
  }
  const crcIndex = clean.lastIndexOf('6304');
  if (crcIndex === -1 || crcIndex + 8 !== clean.length) {
    return { valid: false, error: 'Posisi Tag 6304 CRC16 QRIS tidak sesuai.' };
  }
  const expectedCrc = calculateEmvQrisCrc16(clean.slice(0, crcIndex + 4));
  const actualCrc = tagMap.get('63').toUpperCase();
  if (expectedCrc !== actualCrc) {
    return {
      valid: false,
      error: `Checksum QRIS tidak cocok (terbaca ${actualCrc}, seharusnya ${expectedCrc}).`
    };
  }
  const hasIndonesianQris = clean.includes('ID.CO.QRIS.WWW') || tagMap.get('58') === 'ID';
  if (!hasIndonesianQris) {
    return { valid: false, error: 'Payload bukan QRIS Indonesia (ID).' };
  }

  return {
    valid: true,
    merchantName: tagMap.get('59') || '',
    merchantCity: tagMap.get('60') || '',
    nmid: extractNmidFromQris(clean, tags)
  };
}

/**
 * Ekstrak NMID (misal ID1026479345864) dari sub-TLV Tag 51 / 26 / 27 QRIS
 */
export function extractNmidFromQris(rawPayload, parsedTags = null) {
  const clean = String(rawPayload || '').trim();
  const tags = parsedTags || parseEmvQrisTlv(clean) || [];
  const candidateTagIds = ['51', '26', '27', '28', '29'];

  for (const targetId of candidateTagIds) {
    for (const t of tags) {
      if (t.tag !== targetId) continue;
      const subTags = parseEmvQrisTlv(t.value, 1) || [];
      for (const st of subTags) {
        if (st.tag === '02' && /^ID\d{10,18}$/i.test(String(st.value || '').trim())) {
          return String(st.value).trim();
        }
      }
      for (const st of subTags) {
        const m = String(st.value || '').match(/\bID\d{12,16}\b/);
        if (m) return m[0];
      }
    }
  }

  const fallbackMatch = clean.match(/ID\d{13}/);
  return fallbackMatch ? fallbackMatch[0] : '';
}

function serializeEmvTag(tag, value) {
  const strVal = String(value ?? '');
  const lenStr = String(strVal.length).padStart(2, '0');
  return `${tag}${lenStr}${strVal}`;
}

/**
 * Ubah string QRIS Statis menjadi QRIS Dinamis dengan nominal terkunci (Tag 54) & CRC16 baru.
 */
export function buildDynamicQrisString(staticQris, amount) {
  const cleanAmount = Math.max(1, Math.round(Number(amount) || 1));
  const amountStr = String(cleanAmount);
  const raw = String(staticQris || DEFAULT_CHAIZ_STATIC_QRIS).trim() || DEFAULT_CHAIZ_STATIC_QRIS;
  const parsed = parseEmvQrisTlv(raw);

  if (!parsed) {
    // Fallback aman bila format string non-standar
    const base = raw.replace('010211', '010212');
    const withoutCrc = base.endsWith('6304' + base.slice(-4)) ? base.slice(0, -8) : base;
    const tag54 = serializeEmvTag('54', amountStr);
    const pos58 = withoutCrc.indexOf('5802ID');
    const merged =
      pos58 !== -1
        ? withoutCrc.slice(0, pos58) + tag54 + withoutCrc.slice(pos58)
        : withoutCrc + tag54;
    const body = `${merged}6304`;
    return body + calculateEmvQrisCrc16(body);
  }

  const rebuilt = [];
  let inserted54 = false;
  for (const { tag, value } of parsed) {
    if (tag === '63') continue; // CRC selalu dihitung ulang di akhir
    if (tag === '54') continue; // Buang nominal lama agar diganti nominal baru
    if (tag === '01') {
      rebuilt.push(serializeEmvTag('01', '12')); // 12 = QRIS Dinamis
      continue;
    }
    if ((tag === '58' || Number(tag) > 54) && !inserted54) {
      rebuilt.push(serializeEmvTag('54', amountStr));
      inserted54 = true;
    }
    rebuilt.push(serializeEmvTag(tag, value));
  }
  if (!inserted54) {
    rebuilt.push(serializeEmvTag('54', amountStr));
  }

  const payloadWithoutCrc = `${rebuilt.join('')}6304`;
  return payloadWithoutCrc + calculateEmvQrisCrc16(payloadWithoutCrc);
}

/**
 * Sanitasi konfigurasi ChaizPay Self-Hosted Gateway
 */
export function sanitizeSelfGatewayConfig(raw = {}, previous = {}, { includeSecret = true } = {}) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const prev = previous && typeof previous === 'object' ? previous : {};

  const rawMode = String(base.mode ?? prev.mode ?? DEFAULT_SELF_GATEWAY_CONFIG.mode).trim().toLowerCase();
  const mode = rawMode === 'janspayment' ? 'janspayment' : 'self_qris';

  let staticQris = String(base.staticQris ?? prev.staticQris ?? DEFAULT_CHAIZ_STATIC_QRIS).trim();
  if (!staticQris) staticQris = DEFAULT_CHAIZ_STATIC_QRIS;

  const qrisMeta = validateStaticQrisString(staticQris);
  const merchantNameRaw = String(base.merchantName ?? prev.merchantName ?? '').trim();
  const merchantName =
    (merchantNameRaw || qrisMeta.merchantName || DEFAULT_SELF_GATEWAY_CONFIG.merchantName).slice(0, 64);

  const merchantNmidRaw = String(base.merchantNmid ?? prev.merchantNmid ?? '').trim();
  const merchantNmid =
    (merchantNmidRaw || qrisMeta.nmid || DEFAULT_CHAIZ_NMID).slice(0, 32);

  const receiverLabel = String(
    base.receiverLabel ?? prev.receiverLabel ?? DEFAULT_SELF_GATEWAY_CONFIG.receiverLabel
  )
    .trim()
    .slice(0, 140) || DEFAULT_SELF_GATEWAY_CONFIG.receiverLabel;

  const minRaw = Number(base.uniqueCodeMin ?? prev.uniqueCodeMin ?? DEFAULT_SELF_GATEWAY_CONFIG.uniqueCodeMin);
  const maxRaw = Number(base.uniqueCodeMax ?? prev.uniqueCodeMax ?? DEFAULT_SELF_GATEWAY_CONFIG.uniqueCodeMax);
  const uniqueCodeMin = Math.max(1, Math.min(900, Math.round(Number.isFinite(minRaw) ? minRaw : 1)));
  const uniqueCodeMax = Math.max(uniqueCodeMin + 10, Math.min(999, Math.round(Number.isFinite(maxRaw) ? maxRaw : 299)));

  const timeoutRaw = Number(
    base.sessionTimeoutMinutes ?? prev.sessionTimeoutMinutes ?? DEFAULT_SELF_GATEWAY_CONFIG.sessionTimeoutMinutes
  );
  const sessionTimeoutMinutes = Math.max(3, Math.min(60, Math.round(Number.isFinite(timeoutRaw) ? timeoutRaw : 6)));

  const allowManualConfirm =
    base.allowManualConfirm !== undefined
      ? Boolean(base.allowManualConfirm)
      : prev.allowManualConfirm !== undefined
      ? Boolean(prev.allowManualConfirm)
      : true;

  let webhookSecret = String(
    base.webhookSecret ?? prev.webhookSecret ?? DEFAULT_SELF_GATEWAY_WEBHOOK_SECRET
  ).trim();
  if (!webhookSecret) webhookSecret = DEFAULT_SELF_GATEWAY_WEBHOOK_SECRET;

  const result = {
    mode,
    merchantName,
    merchantNmid,
    receiverLabel,
    staticQris,
    uniqueCodeMin,
    uniqueCodeMax,
    sessionTimeoutMinutes,
    allowManualConfirm,
    qrisValid: Boolean(qrisMeta.valid),
    updatedAt: base.updatedAt || prev.updatedAt || new Date().toISOString()
  };

  if (includeSecret) {
    result.webhookSecret = webhookSecret;
  }

  return result;
}

/**
 * Pilih nominal unik (baseAmount + uniqueCode) yang TIDAK bertabrakan dengan sesi pending lain yang masih aktif.
 */
export function pickAvailableUniquePayableAmount({
  baseAmount,
  activePendingAmounts = [],
  minCode = 1,
  maxCode = 299,
  randomFn = Math.random
} = {}) {
  const cleanBase = Math.max(1, Math.round(Number(baseAmount) || 1));
  const usedSet = new Set(
    (Array.isArray(activePendingAmounts) ? activePendingAmounts : [])
      .map((v) => Math.round(Number(v) || 0))
      .filter((v) => v > 0)
  );

  const cleanMin = Math.max(1, Math.min(999, Math.round(Number(minCode) || 1)));
  const cleanMax = Math.max(cleanMin, Math.min(999, Math.round(Number(maxCode) || 299)));

  const available = [];
  for (let code = cleanMin; code <= cleanMax; code++) {
    const candidate = cleanBase + code;
    if (!usedSet.has(candidate)) {
      available.push({ code, payableAmount: candidate });
    }
  }

  if (available.length > 0) {
    const r = Math.min(0.999999, Math.max(0, Number(randomFn()) || 0));
    const chosen = available[Math.floor(r * available.length)];
    return {
      uniqueCode: chosen.code,
      payableAmount: chosen.payableAmount,
      collisionExpanded: false
    };
  }

  // Fallback bila semua rentang penuh: perluas ke 300..999
  for (let code = cleanMax + 1; code <= 999; code++) {
    const candidate = cleanBase + code;
    if (!usedSet.has(candidate)) {
      return {
        uniqueCode: code,
        payableAmount: candidate,
        collisionExpanded: true
      };
    }
  }

  // Fallback terakhir jika benar-benar >999 sesi bersamaan pada nominal sama
  const fallbackCode = cleanMin + Math.floor((Number(randomFn()) || 0) * (cleanMax - cleanMin + 1));
  return {
    uniqueCode: fallbackCode,
    payableAmount: cleanBase + fallbackCode,
    collisionExpanded: true
  };
}

function normalizeIndonesianCurrencyNumber(rawNumberStr) {
  let s = String(rawNumberStr || '').trim();
  if (!s) return 0;

  // Buang sen desimal di akhir: ",00" atau ".00" (jika sebelumnya ada pemisah ribuan)
  s = s.replace(/([.,]00)$/, '');

  // Jika ada titik & koma, misal "1.250.000,50" -> buang titik ribuan, potong desimal koma
  if (s.includes('.') && s.includes(',')) {
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > lastDot) {
      s = s.slice(0, lastComma).replace(/\./g, '');
    } else {
      s = s.slice(0, lastDot).replace(/,/g, '');
    }
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  } else if (/^\d{1,3}(,\d{3})+$/.test(s)) {
    s = s.replace(/,/g, '');
  } else {
    s = s.replace(/[^\d]/g, '');
  }

  const num = Number(s);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

/**
 * Ekstrak nominal rupiah dan info pengirim/provider dari teks notifikasi Android
 * (Mendukung format SeaBank, GoPay Merchant, Shopee Partner, DANA Bisnis, BCA, BRI, Mandiri, OVO, dll.)
 */
export function parseNotificationPaymentInfo({
  amount = null,
  text = '',
  message = '',
  title = '',
  body = '',
  appName = '',
  packageName = ''
} = {}) {
  const combinedText = [title, body, text, message].filter(Boolean).join(' ').trim();
  const lower = combinedText.toLowerCase();

  // Deteksi sumber bank/app
  let detectedChannel = String(appName || '').trim();
  const pkgLower = String(packageName || '').toLowerCase();
  if (!detectedChannel) {
    if (lower.includes('seabank') || pkgLower.includes('seabank')) detectedChannel = 'SeaBank';
    else if (
      lower.includes('gopay merchant') ||
      lower.includes('gobiz') ||
      lower.includes('gopay') ||
      pkgLower.includes('gopaymerchant') ||
      pkgLower.includes('gobiz') ||
      pkgLower.includes('gojek.resto')
    )
      detectedChannel = 'GoPay Merchant';
    else if (lower.includes('shopee partner') || pkgLower.includes('shopee.partner')) detectedChannel = 'Shopee Partner';
    else if (lower.includes('dana') || pkgLower.includes('dana')) detectedChannel = 'DANA';
    else if (lower.includes('bca') || pkgLower.includes('bca')) detectedChannel = 'BCA';
    else if (lower.includes('bri') || pkgLower.includes('bri')) detectedChannel = 'BRI';
    else if (lower.includes('qris')) detectedChannel = 'QRIS';
    else detectedChannel = 'Webhook Notifikasi';
  }

  // Filter notifikasi keluar (jangan sampai transfer KELUAR / pencairan dana disalahartikan sebagai uang masuk!)
  const isOutgoing =
    /\b(transfer berhasil ke|pembayaran ke|anda mengirim|debit keluar|tarik dana berhasil|pencairan dana|penarikan saldo|penarikan dana|withdraw|pengeluaran|berhasil dikirim ke)\b/i.test(
      lower
    ) && !/\b(masuk|diterima|menerima|pembayaran qris|terkredit|kredit)\b/i.test(lower);

  if (isOutgoing) {
    return {
      amount: 0,
      amounts: [],
      isOutgoing: true,
      channel: detectedChannel,
      rawText: combinedText
    };
  }

  const foundAmounts = [];
  const pushAmt = (val) => {
    const clean = Math.round(Number(val) || 0);
    if (clean >= 100 && clean <= 100_000_000 && !foundAmounts.includes(clean)) {
      foundAmounts.push(clean);
    }
  };

  if (amount !== null && amount !== undefined && amount !== '') {
    if (typeof amount === 'number') {
      pushAmt(amount);
    } else {
      pushAmt(normalizeIndonesianCurrencyNumber(String(amount)));
    }
  }

  // Prioritas 1: Angka yang diawali "Rp" / "IDR"
  const currencyRegex = /(?:rp\.?|idr)\s*([\d.,]+)/gi;
  let match;
  while ((match = currencyRegex.exec(combinedText)) !== null) {
    pushAmt(normalizeIndonesianCurrencyNumber(match[1]));
  }

  // Prioritas 2: Angka terformat ribuan dengan titik/koma setelah kata kunci nominal (misal "sebesar 15.137")
  if (foundAmounts.length === 0) {
    const formattedRegex = /\b(\d{1,3}(?:[.,]\d{3})+)(?:[.,]\d{2})?\b/g;
    while ((match = formattedRegex.exec(combinedText)) !== null) {
      pushAmt(normalizeIndonesianCurrencyNumber(match[1]));
    }
  }

  // Prioritas 3: Angka murni setelah kata "sebesar" / "nominal" / "masuk"
  if (foundAmounts.length === 0) {
    const keywordAmtRegex = /(?:sebesar|nominal|senilai|masuk|transfer|terima)\s+(\d{3,9})\b/gi;
    while ((match = keywordAmtRegex.exec(combinedText)) !== null) {
      pushAmt(Number(match[1]));
    }
  }

  return {
    amount: foundAmounts[0] || 0,
    amounts: foundAmounts,
    isOutgoing: false,
    channel: detectedChannel,
    rawText: combinedText
  };
}

/**
 * Perbandingan secret konstan waktu (mencegah timing attack)
 */
export function timingSafeSecretMatch(provided, expected) {
  const a = String(provided || '').trim();
  const b = String(expected || '').trim();
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
