// ===================================================================
// OFFICIAL SURAT NOTA / INVOICE RECEIPT GENERATOR (UMKM JB CHAIZSTORE)
// Generates Word/PDF-style formal letterhead SVG shared between
// Browser Admin Preview/Download and Node Server PNG rendering (@resvg/resvg-js).
// ===================================================================

const sTrim = (v) => (v === null || v === undefined ? '' : String(v).trim());

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLine(text, maxChars = 44) {
  const raw = sTrim(text);
  if (!raw) return ['-'];
  if (raw.length <= maxChars) return [raw];
  const words = raw.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (w.length > maxChars) {
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      for (let i = 0; i < w.length; i += maxChars) {
        lines.push(w.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length > maxChars) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = candidate;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

/**
 * Ekstrak metadata bersih untuk Surat Nota Resmi (UMKM JB Chaizstore).
 */
export function buildInvoiceReceiptMeta(order = {}, data = {}) {
  const productName = sTrim(order.productName || data.productName) || 'Produk Digital';
  const prodLower = productName.toLowerCase();

  const isRobloxOrder =
    prodLower.includes('roblox') ||
    prodLower.includes('robux') ||
    Boolean(order.customerRobloxId || order.customerRobloxDisplayName);
  const isGameIdOrder =
    Boolean(order.customerMlUserId || order.customerWuwaUserId || order.customerBloodStrikeUserId) ||
    prodLower.includes('mobile legends') ||
    prodLower.includes('wuthering') ||
    prodLower.includes('blood strike');
  const usernameLabel = isRobloxOrder
    ? 'Username Roblox'
    : isGameIdOrder
    ? 'ID / Server Game'
    : 'Username';

  const customerUsername = sTrim(data.username || order.customerUsername || order.username);
  const customerEmail = sTrim(
    order.customerEmail && order.customerEmail !== '-'
      ? order.customerEmail
      : order.userEmail && order.userEmail !== '-'
      ? order.userEmail
      : order.email && order.email !== '-'
      ? order.email
      : data.email
  );
  const customerPhone = sTrim(data.phone || order.customerPhone || order.phone || order.wa);
  const duration = sTrim(data.duration !== undefined ? data.duration : order.productDuration);
  const warranty = sTrim(data.warranty !== undefined ? data.warranty : order.warrantyPeriod);

  const rawDate = order.processedAt || order.createdAt || data.date || new Date().toISOString();
  const parsedDate = new Date(rawDate);
  const dateFormatted = isNaN(parsedDate.getTime())
    ? new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
    : parsedDate.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

  const numericTotal = Number(order.total ?? order.price ?? data.total ?? 0) || 0;
  const totalFormatted =
    sTrim(data.totalFormatted) ||
    (numericTotal > 0 ? `Rp ${Math.round(numericTotal).toLocaleString('id-ID')}` : '');

  return {
    storeName: 'UMKM JB Chaizstore',
    orderId: sTrim(order.id || data.orderId) || '-',
    customerName: sTrim(order.customerName || data.customerName) || 'Pelanggan ChaizStore',
    productName,
    usernameLabel,
    customerUsername: customerUsername && customerUsername !== '-' ? customerUsername : '',
    customerEmail: customerEmail && customerEmail !== '-' ? customerEmail : '',
    customerPhone: customerPhone && customerPhone !== '-' ? customerPhone : '',
    duration: duration && duration !== '-' ? duration : '',
    warranty: warranty && warranty !== '-' ? warranty : '',
    totalFormatted,
    dateFormatted
  };
}

/**
 * Bangun SVG Surat Nota Resmi bergaya Dokumen Word/PDF lengkap dengan Logo & Kop UMKM JB Chaizstore.
 */
export function buildInvoiceReceiptSvg(metaInput = {}, logoDataUrl = '') {
  const meta = {
    storeName: metaInput.storeName || 'UMKM JB Chaizstore',
    orderId: sTrim(metaInput.orderId) || '-',
    customerName: sTrim(metaInput.customerName) || 'Pelanggan',
    productName: sTrim(metaInput.productName) || 'Produk',
    usernameLabel: sTrim(metaInput.usernameLabel) || 'Username',
    customerUsername: sTrim(metaInput.customerUsername),
    customerEmail: sTrim(metaInput.customerEmail),
    customerPhone: sTrim(metaInput.customerPhone),
    duration: sTrim(metaInput.duration),
    warranty: sTrim(metaInput.warranty),
    totalFormatted: sTrim(metaInput.totalFormatted),
    dateFormatted: sTrim(metaInput.dateFormatted) || new Date().toLocaleDateString('id-ID')
  };

  const rows = [
    { label: 'ID Pesanan', value: `#${meta.orderId}`, accent: true },
    { label: 'Produk', value: meta.productName, bold: true }
  ];
  if (meta.customerUsername) rows.push({ label: meta.usernameLabel, value: meta.customerUsername });
  if (meta.customerEmail) rows.push({ label: 'Nama Gmail Pelanggan', value: meta.customerEmail });
  if (meta.customerPhone) rows.push({ label: 'No. WhatsApp', value: meta.customerPhone });
  if (meta.duration) rows.push({ label: 'Durasi', value: meta.duration });
  if (meta.warranty) rows.push({ label: 'Garansi', value: meta.warranty, bold: true });
  if (meta.totalFormatted) rows.push({ label: 'Nominal Transaksi', value: `${meta.totalFormatted} (Lunas)` });

  const preparedRows = rows.map((r) => {
    const wrapped = wrapLine(r.value, 40);
    const height = Math.max(48, 24 + wrapped.length * 22);
    return { ...r, wrapped, height };
  });

  const tableStartY = 392;
  let curY = tableStartY;
  const rowSvgChunks = preparedRows.map((row, idx) => {
    const y = curY;
    curY += row.height;
    const bg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    const valColor = row.accent ? '#047857' : '#0f172a';
    const valWeight = row.accent || row.bold ? '700' : '600';
    const valTspans = row.wrapped
      .map(
        (line, lIdx) =>
          `<tspan x="330" dy="${lIdx === 0 ? 0 : 22}">${escapeXml(line)}</tspan>`
      )
      .join('');

    return `
      <rect x="64" y="${y}" width="792" height="${row.height}" fill="${bg}" />
      ${idx > 0 ? `<line x1="64" y1="${y}" x2="856" y2="${y}" stroke="#e2e8f0" stroke-width="1" />` : ''}
      <line x1="308" y1="${y}" x2="308" y2="${y + row.height}" stroke="#e2e8f0" stroke-width="1" />
      <text x="84" y="${y + 30}" font-family="'Segoe UI', Arial, sans-serif" font-size="15.5" font-weight="600" fill="#475569">${escapeXml(row.label)}</text>
      <text y="${y + 30}" font-family="'Segoe UI', Arial, sans-serif" font-size="16" font-weight="${valWeight}" fill="${valColor}">${valTspans}</text>
    `;
  });

  const tableHeight = curY - tableStartY;
  const footerStartY = curY + 34;
  const totalHeight = footerStartY + 190;

  const cleanLogoHref = sTrim(logoDataUrl);
  const logoMarkup = cleanLogoHref
    ? `<clipPath id="chaizLogoClip"><rect x="66" y="54" width="90" height="90" rx="18" /></clipPath>
       <rect x="66" y="54" width="90" height="90" rx="18" fill="#0f172a" stroke="#10b981" stroke-width="2.5" />
       <image href="${escapeXml(cleanLogoHref)}" x="68" y="56" width="86" height="86" clip-path="url(#chaizLogoClip)" preserveAspectRatio="xMidYMid slice" />`
    : `<rect x="66" y="54" width="90" height="90" rx="18" fill="#0f172a" stroke="#10b981" stroke-width="2.5" />
       <text x="111" y="109" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="30" font-weight="800" fill="#34d399">CS</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="920" height="${totalHeight}" viewBox="0 0 920 ${totalHeight}">
  <defs>
    <linearGradient id="topBarGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#0f172a" />
      <stop offset="55%" stop-color="#065f46" />
      <stop offset="100%" stop-color="#10b981" />
    </linearGradient>
    <linearGradient id="docHeaderBg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#064e3b" />
      <stop offset="100%" stop-color="#047857" />
    </linearGradient>
  </defs>

  <!-- Background Kertas Surat Resmi -->
  <rect x="0" y="0" width="920" height="${totalHeight}" fill="#e2e8f0" />
  <rect x="20" y="20" width="880" height="${totalHeight - 40}" rx="14" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" />
  <rect x="20" y="20" width="880" height="12" rx="6" fill="url(#topBarGrad)" />

  <!-- KOP SURAT RESMI UMKM JB CHAIZSTORE -->
  ${logoMarkup}

  <text x="176" y="70" font-family="'Segoe UI', Arial, sans-serif" font-size="12.5" font-weight="700" letter-spacing="1.8" fill="#059669">DOKUMEN SURAT NOTA RESMI</text>
  <text x="176" y="106" font-family="'Segoe UI', Arial, sans-serif" font-size="31" font-weight="800" fill="#0f172a">${escapeXml(meta.storeName)}</text>
  <text x="176" y="130" font-family="'Segoe UI', Arial, sans-serif" font-size="14.5" font-weight="500" fill="#475569">Pusat Produk Digital, Akun Premium, Voucher &amp; Top Up Game Terpercaya</text>
  <text x="176" y="150" font-family="'Segoe UI', Arial, sans-serif" font-size="13.5" font-weight="600" fill="#64748b">Website: chaizstore.online   |   WhatsApp Resmi: 0818-0973-0331</text>

  <!-- Garis Ganda Kop Surat -->
  <line x1="64" y1="172" x2="856" y2="172" stroke="#0f172a" stroke-width="3" />
  <line x1="64" y1="178" x2="856" y2="178" stroke="#10b981" stroke-width="1.5" />

  <!-- Judul Nota & Badge Lunas -->
  <text x="460" y="220" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="23" font-weight="800" letter-spacing="0.8" fill="#0f172a">NOTA PESANAN CHAIZSTORE</text>
  <line x1="295" y1="231" x2="625" y2="231" stroke="#cbd5e1" stroke-width="1.5" />

  <text x="64" y="268" font-family="'Segoe UI', Arial, sans-serif" font-size="14" font-weight="600" fill="#475569">No. Dokumen: <tspan font-weight="700" fill="#0f172a">#${escapeXml(meta.orderId)}</tspan></text>
  <text x="64" y="290" font-family="'Segoe UI', Arial, sans-serif" font-size="14" font-weight="600" fill="#475569">Tanggal Terbit: <tspan font-weight="700" fill="#0f172a">${escapeXml(meta.dateFormatted)} WIB</tspan></text>

  <rect x="676" y="252" width="180" height="36" rx="18" fill="#ecfdf5" stroke="#10b981" stroke-width="1.5" />
  <text x="766" y="275" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="13.5" font-weight="800" fill="#047857">LUNAS • SELESAI</text>

  <!-- Pembuka Surat -->
  <text x="64" y="330" font-family="'Segoe UI', Arial, sans-serif" font-size="15.5" font-weight="700" fill="#0f172a">Kepada Yth. Kak ${escapeXml(meta.customerName)},</text>
  <text x="64" y="354" font-family="'Segoe UI', Arial, sans-serif" font-size="14.5" font-weight="500" fill="#475569">Berikut adalah rincian resmi pesanan Anda yang telah diproses oleh admin kami:</text>

  <!-- Header Tabel Nota -->
  <rect x="64" y="368" width="792" height="24" fill="url(#docHeaderBg)" />
  <text x="84" y="384" font-family="'Segoe UI', Arial, sans-serif" font-size="11.5" font-weight="800" letter-spacing="1" fill="#ffffff">RINCIAN DATA</text>
  <text x="330" y="384" font-family="'Segoe UI', Arial, sans-serif" font-size="11.5" font-weight="800" letter-spacing="1" fill="#ffffff">KETERANGAN PESANAN</text>

  <!-- Isi Baris Tabel -->
  ${rowSvgChunks.join('\n')}
  <rect x="64" y="368" width="792" height="${24 + tableHeight}" fill="none" stroke="#94a3b8" stroke-width="1.5" rx="4" />

  <!-- Catatan Bawah & Stempel Resmi UMKM -->
  <rect x="64" y="${footerStartY}" width="470" height="114" rx="10" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2" />
  <text x="82" y="${footerStartY + 26}" font-family="'Segoe UI', Arial, sans-serif" font-size="13.5" font-weight="800" fill="#0f172a">Catatan Garansi &amp; Layanan Resmi:</text>
  <text x="82" y="${footerStartY + 49}" font-family="'Segoe UI', Arial, sans-serif" font-size="12.8" fill="#475569">1. Simpan foto surat nota ini sebagai bukti klaim garansi sah.</text>
  <text x="82" y="${footerStartY + 70}" font-family="'Segoe UI', Arial, sans-serif" font-size="12.8" fill="#475569">2. Data akun, akses &amp; panduan terlampir di pesan WhatsApp.</text>
  <text x="82" y="${footerStartY + 91}" font-family="'Segoe UI', Arial, sans-serif" font-size="12.8" fill="#475569">3. Layanan CS 24 Jam melalui WhatsApp Resmi ChaizStore.</text>

  <!-- Blok Tanda Tangan & Stempel Digital -->
  <g transform="translate(596, ${footerStartY + 6}) rotate(-6)">
    <rect x="0" y="0" width="168" height="58" rx="8" fill="none" stroke="#10b981" stroke-width="2" stroke-dasharray="4 2" opacity="0.85" />
    <text x="84" y="23" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="11" font-weight="800" letter-spacing="0.8" fill="#059669">TERVERIFIKASI RESMI</text>
    <text x="84" y="39" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="12" font-weight="800" fill="#047857">UMKM JB CHAIZSTORE</text>
    <text x="84" y="52" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="9.5" font-weight="700" fill="#10b981">100% BERGARANSI</text>
  </g>
  <text x="745" y="${footerStartY + 86}" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="13.5" font-weight="800" fill="#0f172a">Admin UMKM JB Chaizstore</text>
  <line x1="635" y1="${footerStartY + 92}" x2="855" y2="${footerStartY + 92}" stroke="#94a3b8" stroke-width="1" />
  <text x="745" y="${footerStartY + 109}" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="11.5" font-weight="600" fill="#64748b">chaizstore.online • Layanan Resmi</text>
</svg>`;
}

export function buildInvoiceReceiptSvgDataUrl(meta = {}, logoDataUrl = '') {
  const svg = buildInvoiceReceiptSvg(meta, logoDataUrl);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
