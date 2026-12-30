// Format Rupiah Helper (selalu memakai awalan Rp + titik ribuan, mis. 3000 -> "Rp 3.000")
export function formatRupiah(number) {
  if (number === null || number === undefined || number === '') return 'Rp 0';
  const num = Number(number);
  if (!Number.isFinite(num)) return 'Rp 0';
  const rounded = Math.round(num);
  const absFormatted = Math.abs(rounded).toLocaleString('id-ID');
  return rounded < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

// Ambil angka bulat murni dari input nominal bertitik (mis. "3.000" -> 3000)
export function parseRupiahDigits(rawValue) {
  const digits = String(rawValue ?? '').replace(/\D/g, '');
  if (!digits) return 0;
  return parseInt(digits, 10) || 0;
}

// Format angka input secara live dengan pemisah titik ribuan (mis. "3000" -> "3.000")
export function formatRupiahInput(rawValue) {
  const digits = String(rawValue ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const num = parseInt(digits, 10);
  if (!Number.isFinite(num) || num === 0) return '';
  return num.toLocaleString('id-ID');
}

// Simple & Safe Markdown Parser for CS AI responses
export function formatCsMarkdown(rawText) {
  if (!rawText) return "";

  // Escape HTML
  let text = rawText
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Code blocks
  text = text.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');

  // Inline code
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__(.*?)__/g, '<strong>$1</strong>');

  // Italic
  text = text.replace(/(^|[^\*])\*([^\*]+)\*(?!\*)/g, '$1<em>$2</em>');
  text = text.replace(/(^|[^_])_([^_]+)_(?!_)/g, '$1<em>$2</em>');

  // Markdown Links [Label](url)
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="cs-msg-link">$1</a>');

  // Auto link URLs
  text = text.replace(/(^|[^\w"'])(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer" class="cs-msg-link">$2</a>');

  // Lines & Lists
  const lines = text.split("\n");
  let inUl = false;
  let inOl = false;
  let htmlLines = [];

  for (let line of lines) {
    const trimmed = line.trim();
    const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    const olMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);

    if (ulMatch) {
      if (!inUl) {
        if (inOl) { htmlLines.push('</ol>'); inOl = false; }
        htmlLines.push('<ul class="cs-msg-list">');
        inUl = true;
      }
      htmlLines.push(`<li>${ulMatch[1]}</li>`);
    } else if (olMatch) {
      if (!inOl) {
        if (inUl) { htmlLines.push('</ul>'); inUl = false; }
        htmlLines.push('<ol class="cs-msg-list">');
        inOl = true;
      }
      htmlLines.push(`<li>${olMatch[2]}</li>`);
    } else {
      if (inUl) { htmlLines.push('</ul>'); inUl = false; }
      if (inOl) { htmlLines.push('</ol>'); inOl = false; }

      if (trimmed === "") {
        htmlLines.push('<div class="cs-msg-spacer"></div>');
      } else {
        htmlLines.push(`<p>${line}</p>`);
      }
    }
  }

  if (inUl) htmlLines.push('</ul>');
  if (inOl) htmlLines.push('</ol>');

  return htmlLines.join("\n");
}

// Helper to copy text to clipboard
export async function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback
    }
  }
  try {
    const tempInput = document.createElement("input");
    tempInput.value = text;
    document.body.appendChild(tempInput);
    tempInput.select();
    document.execCommand("copy");
    document.body.removeChild(tempInput);
    return true;
  } catch {
    return false;
  }
}

// Kompresi foto bukti transfer / identitas via Canvas agar ringan (~25-75KB), cepat di-upload, dan aman di localStorage
export function compressImageFile(file, maxWidth = 720, maxHeight = 960, quality = 0.62) {
  return new Promise((resolve) => {
    try {
      // Guard jika pemanggil mengirim (file, maxDim, qualityFloat) dengan 3 argumen
      let resolvedMaxH = maxHeight;
      let resolvedQuality = quality;
      if (typeof maxHeight === 'number' && maxHeight > 0 && maxHeight <= 1 && arguments.length === 3) {
        resolvedQuality = maxHeight;
        resolvedMaxH = maxWidth || 900;
      }
      resolvedMaxH = Math.max(64, Number(resolvedMaxH) || 960);
      const resolvedMaxW = Math.max(64, Number(maxWidth) || 720);
      const safeQuality = Math.min(0.95, Math.max(0.3, Number(resolvedQuality) || 0.68));

      const reader = new FileReader();
      reader.onload = (readerEvent) => {
        const rawDataUrl = readerEvent.target?.result;
        const image = new Image();
        image.onload = () => {
          let width = Number(image.naturalWidth || image.width) || 0;
          let height = Number(image.naturalHeight || image.height) || 0;
          if (width < 1 || height < 1) {
            resolve(rawDataUrl || null);
            return;
          }

          if (width > resolvedMaxW) {
            height = Math.max(1, Math.round((height * resolvedMaxW) / width));
            width = resolvedMaxW;
          }
          if (height > resolvedMaxH) {
            width = Math.max(1, Math.round((width * resolvedMaxH) / height));
            height = resolvedMaxH;
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(width));
          canvas.height = Math.max(1, Math.round(height));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl || null);
            return;
          }
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

          const compressedDataUrl = canvas.toDataURL('image/jpeg', safeQuality);
          if (!compressedDataUrl || compressedDataUrl === 'data:,' || compressedDataUrl.length < 32) {
            resolve(rawDataUrl || null);
            return;
          }
          resolve(compressedDataUrl);
        };
        image.onerror = () => resolve(rawDataUrl || null);
        image.src = rawDataUrl;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    } catch {
      resolve(null);
    }
  });
}

// Upload proof image to temporary cloud host
export async function uploadProofImage(file) {
  try {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("expire", "172800"); // 48h

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    const res = await fetch("https://tmpfiles.org/api/v1/upload", {
      method: "POST",
      body: formData,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (data && data.status === "success" && data.data && data.data.url) {
        return data.data.url.replace("tmpfiles.org/", "tmpfiles.org/dl/");
      }
    }
  } catch (err) {
    console.warn("Upload proof error:", err);
  }
  return null;
}

// Copy image to clipboard for desktop WA Web
export async function copyImageBlobToClipboard(file) {
  try {
    if (!navigator.clipboard || !window.ClipboardItem) return false;

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);
          canvas.toBlob(async (blob) => {
            if (!blob) return resolve(false);
            try {
              await navigator.clipboard.write([
                new ClipboardItem({ "image/png": blob })
              ]);
              resolve(true);
            } catch {
              resolve(false);
            }
          }, "image/png");
        } catch {
          resolve(false);
        }
      };
      reader.onerror = () => resolve(false);
      img.src = URL.createObjectURL(file);
    });
  } catch {
    return false;
  }
}

/**
 * Ekstrak Google Drive File ID dari URL Drive jika tersedia.
 */
export function extractGdriveFileId(rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return '';
  const queryMatch = val.match(/[?&]id=([A-Za-z0-9_-]{8,120})/);
  if (queryMatch) return queryMatch[1];
  const pathMatch = val.match(/\/d\/([A-Za-z0-9_-]{8,120})/);
  if (pathMatch) return pathMatch[1];
  const proxyMatch = val.match(/\/api\/media\/gdrive\/([A-Za-z0-9_-]{8,120})/);
  if (proxyMatch) return proxyMatch[1];
  return '';
}

/**
 * Menormalkan path/URL gambar produk (lokal public asset vs URL eksternal / Google Drive).
 */
export function resolveProductImageSrc(image, driveFileId = '') {
  const raw = String(image || '').trim();
  if (raw) {
    if (
      raw.startsWith('data:') ||
      raw.startsWith('http://') ||
      raw.startsWith('https://') ||
      raw.startsWith('blob:') ||
      raw.startsWith('/')
    ) {
      return raw;
    }
    return `/${raw}`;
  }
  const fid = String(driveFileId || '').trim();
  if (fid) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fid)}&sz=w1000`;
  }
  return '';
}

/**
 * URL proxy lokal fallback jika browser memblokir load langsung dari domain Google Drive.
 */
export function getGdriveProxyFallbackSrc(image, driveFileId = '') {
  const fid = String(driveFileId || extractGdriveFileId(image) || '').trim();
  return fid ? `/api/media/gdrive/${encodeURIComponent(fid)}` : '';
}

/**
 * Menormalkan link/dataUrl video produk menjadi { kind: 'video' | 'iframe', src }
 * agar dapat diputar di modal produk Admin & Storefront.
 */
export function resolveVideoMediaMeta(rawVideoUrl = '', videoDriveFileId = '') {
  const raw = String(rawVideoUrl || '').trim();
  const driveId = String(videoDriveFileId || extractGdriveFileId(raw) || '').trim();
  if (!raw && !driveId) return null;

  const ytMatch = raw.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,32})/i);
  if (ytMatch) {
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${encodeURIComponent(ytMatch[1])}?rel=0`
    };
  }

  if (driveId && (!raw || raw.includes('drive.google.com'))) {
    return {
      kind: 'video',
      src: `/api/media/gdrive/${encodeURIComponent(driveId)}`,
      iframeFallbackSrc: `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`
    };
  }

  return {
    kind: 'video',
    src: raw
  };
}

/**
 * Menormalkan nomor WhatsApp Indonesia ('08...', '+628...', '628...')
 * menjadi format lokal 08xx dan internasional 628xx untuk pengiriman Bot WA.
 */
export function normalizeIndonesianWaPhone(rawPhone) {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return { isValid: false, display08: '', intl62: '' };

  if (digits.startsWith('62')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!digits.startsWith('8') || digits.length < 8 || digits.length > 14) {
    return { isValid: false, display08: '', intl62: '' };
  }

  return {
    isValid: true,
    display08: `0${digits}`,
    intl62: `62${digits}`
  };
}

function buildFulfillDetailSections(mode = 'premium_account', data = {}, adminNote = '') {
  const sTrim = (val) => (val === null || val === undefined ? '' : String(val).trim());
  const account = sTrim(data.account);
  const password = sTrim(data.password);
  const profile = sTrim(data.profile);
  const pin = sTrim(data.pin);
  const code = sTrim(data.code);
  const note = sTrim(adminNote);
  const lines = [];

  if (mode === 'note_only') {
    if (note) {
      lines.push(`📝 *CATATAN ADMIN:*`);
      lines.push(note);
    }
  } else if (mode === 'premium_account') {
    const credLines = [];
    if (account) credLines.push(`• *Nama Akun / Email:* ${account}`);
    if (password) credLines.push(`• *Password:* ${password}`);
    if (profile) credLines.push(`• *Profile / Layar:* ${profile}`);
    if (pin) credLines.push(`• *PIN:* ${pin}`);

    if (credLines.length > 0) {
      lines.push(`🔐 *DATA AKUN & AKSES:*`);
      credLines.forEach((cl) => lines.push(cl));
    }

    if (note) {
      if (lines.length > 0) lines.push(``);
      lines.push(`📝 *CATATAN ADMIN:*`);
      lines.push(note);
    }
  } else if (mode === 'voucher') {
    if (code) {
      lines.push(`🎟️ *KODE VOUCER / KEY:*`);
      lines.push(`• *Code:* ${code}`);
    }
    if (note) {
      if (lines.length > 0) lines.push(``);
      lines.push(`📝 *PANDUAN / CATATAN:*`);
      lines.push(note);
    }
  } else if (mode === 'topup') {
    const topupLines = [];
    if (account) topupLines.push(`• *Akun / ID Tujuan:* ${account}`);
    if (topupLines.length > 0) {
      lines.push(`⚡ *DETAIL TOP UP:*`);
      topupLines.forEach((tl) => lines.push(tl));
    }
    if (note) {
      if (lines.length > 0) lines.push(``);
      lines.push(`📝 *CATATAN ADMIN:*`);
      lines.push(note);
    }
  }

  if (data.adminProofUrl || data.hasAdminProof) {
    if (lines.length > 0) lines.push(``);
    lines.push(`📸 *BUKTI PENGIRIMAN:*`);
    lines.push(`Screenshot bukti pengiriman dapat dilihat di menu riwayat pesanan website ChaizStore.`);
  }

  if (lines.length > 0) lines.push(``);
  lines.push(`━━━━━━━━━━━━━━━`);
  lines.push(`🛡️ *Garansi Resmi ChaizStore (100%)*`);
  lines.push(`Ada kendala login atau aktivasi? Langsung balas chat ini ya kak 🙏✨`);

  return lines;
}

/**
 * Membangun caption Surat Nota khusus untuk WA (Proses di Web / Instant Web / Nota Terpisah).
 * HANYA mencantumkan Gmail & No. WhatsApp pelanggan — TIDAK mengirim akun/password/PIN produk ke WA.
 */
export function formatWhatsAppWebNotaCaption(order, data = {}) {
  if (!order) return '';
  const sTrim = (val) => (val === null || val === undefined ? '' : String(val).trim());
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
  const productName = sTrim(order.productName) || 'ChaizStore';

  const lines = [`🧾 *NOTA PESANAN CHAIZSTORE*`];
  if (customerEmail && customerEmail !== '-') {
    lines.push(`• *Nama Gmail Pelanggan:* ${customerEmail}`);
  }
  if (customerPhone && customerPhone !== '-') {
    lines.push(`• *No. WhatsApp:* ${customerPhone}`);
  }

  lines.push(``);
  lines.push(`✅ Pesanan *${productName}* telah selesai. Foto Surat Nota resmi terlampir (cek akun di *Riwayat Pesanan* website).`);
  lines.push(``);
  lines.push(`━━━━━━━━━━━━━━━`);
  lines.push(`🛡️ *Garansi Resmi ChaizStore (100%)*`);
  lines.push(`Ada kendala login atau aktivasi? Langsung balas chat ini ya kak 🙏✨`);

  return lines.join('\n').trim();
}

/**
 * Membangun pesan khusus Pengiriman Akun lewat WhatsApp (dikirim PERTAMA sebelum Foto Nota terpisah).
 */
export function formatWhatsAppAccountOnlyMessage(order, mode = 'premium_account', data = {}, adminNote = '') {
  if (!order) return '';
  const sTrim = (val) => (val === null || val === undefined ? '' : String(val).trim());
  const customerName = sTrim(order.customerName) || 'Kak';
  const productName = sTrim(order.productName) || 'Produk';

  const lines = [
    `Halo kak *${customerName}*, salam dari *ChaizStore* ✨`,
    `Berikut data akun/akses pesanan *${productName}* Anda:`,
    ``,
    ...buildFulfillDetailSections(mode, data, adminNote)
  ];
  return lines.join('\n').trim();
}

/**
 * Membangun caption WhatsApp ringkas & bersih untuk dikirim bersama Foto Surat Nota resmi.
 * Hanya berisi DATA AKUN & AKSES, CATATAN ADMIN, dan footer garansi resmi.
 */
export function formatWhatsAppReceiptCaption(order, mode = 'premium_account', data = {}, adminNote = '') {
  if (!order) return '';
  return buildFulfillDetailSections(mode, data, adminNote).join('\n').trim();
}

/**
 * Membangun teks Nota & Pengiriman Pesanan WhatsApp lengkap (untuk fallback teks / link wa.me manual).
 */
export function formatWhatsAppFulfillMessage(order, mode = 'premium_account', data = {}, adminNote = '') {
  if (!order) return '';
  const sTrim = (val) => (val === null || val === undefined ? '' : String(val).trim());

  const customerName = sTrim(order.customerName) || 'Kak';
  const orderId = order.id || '-';
  const productName = sTrim(order.productName) || 'Produk';
  const prodLower = productName.toLowerCase();
  const duration = sTrim(data.duration !== undefined ? data.duration : order.productDuration);
  const warranty = sTrim(data.warranty !== undefined ? data.warranty : order.warrantyPeriod);

  const customerEmail = sTrim(
    order.customerEmail && order.customerEmail !== '-'
      ? order.customerEmail
      : order.userEmail && order.userEmail !== '-'
      ? order.userEmail
      : order.email && order.email !== '-'
      ? order.email
      : data.email
  );
  const customerPhone = sTrim(
    data.phone || order.customerPhone || order.phone || order.wa
  );
  const customerUsername = sTrim(
    data.username || order.customerUsername || order.username
  );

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

  const lines = [
    `Halo kak *${customerName}*, salam dari *ChaizStore* ✨`,
    `Pesanan Anda telah selesai diproses oleh Admin.`,
    ``,
    `━━━━━━━━━━━━━━━`,
    `🧾 *NOTA PESANAN CHAIZSTORE*`,
    `• *ID Pesanan:* #${orderId}`,
    `• *Produk:* ${productName}`
  ];

  if (customerUsername && customerUsername !== '-') {
    lines.push(`• *${usernameLabel}:* ${customerUsername}`);
  }
  if (customerEmail && customerEmail !== '-') {
    lines.push(`• *Nama Gmail Pelanggan:* ${customerEmail}`);
  }
  if (customerPhone && customerPhone !== '-') {
    lines.push(`• *No. WhatsApp:* ${customerPhone}`);
  }
  if (duration && duration !== '-') {
    lines.push(`• *Durasi:* ${duration}`);
  }
  if (warranty && warranty !== '-') {
    lines.push(`• *Garansi:* ${warranty}`);
  }

  lines.push(`━━━━━━━━━━━━━━━`);
  lines.push(``);
  lines.push(...buildFulfillDetailSections(mode, data, adminNote));

  return lines.join('\n');
}
