import { formatRupiah } from './format';

/**
 * Penjawab lokal cerdas untuk CS Chaiz ketika GEMINI_API_KEY belum disetel
 * atau seluruh model AI eksternal sedang sibuk/rate-limit.
 */
export function buildSmartCsLocalReply(
  userText,
  { authUser = null, isSeller = false, sellerStoreName = '', products = [] } = {}
) {
  const raw = String(userText || '').trim();
  const q = raw.toLowerCase();
  const firstName = authUser?.name ? String(authUser.name).trim().split(/\s+/)[0] : '';

  // 1. Pertanyaan identitas ("kamu ai kan?", "siapa kamu", "bot ya", "manusia bukan")
  if (
    /(kamu\s*ai|lu\s*ai|lo\s*ai|ini\s*ai|apakah\s*kamu\s*ai|kamu\s*bot|bot\s*ya|bot\s*kan|manusia\s*bukan|orang\s*asli|siapa\s*kamu|nama\s*kamu|siapa\s*ini)/.test(
      q
    )
  ) {
    return (
      `Iya betul${firstName ? ` Kak ${firstName}` : ' kak'}! Aku **CS Chaiz**, asisten **AI** resmi ChaizStore yang aktif 24 jam untuk bantu jawab pertanyaan cepat seputar katalog, harga, garansi, dan cara order. 😊\n\n` +
      `Kalau kamu ingin ngobrol langsung dengan **Admin manusia**, silakan klik kontak **Developer Admin** di daftar sebelah kiri ya!`
    );
  }

  // 2. Kemampuan bot ("bisa apa", "bantu apa")
  if (/(bisa\s*apa|bantu\s*apa|fitur\s*apa|fungsinya|gimana\s*pake)/.test(q)) {
    return (
      `Aku bisa bantu kamu seputar:\n` +
      `• **Cek harga & stok** produk katalog resmi (contoh: ketik *"harga netflix"* atau *"canva"*)\n` +
      `• **Info cara order & pembayaran** QRIS / Dompet\n` +
      `• **Panduan garansi** & aturan keamanan chat (**Security AI**)\n` +
      `• **Info toko seller** & fitur Pesanan Masuk / ChatMe\n\n` +
      `Mau tanya apa dulu nih? ✨`
    );
  }

  // 3. Sapaan & obrolan santai
  if (/^(halo+|hai+|hi+|hey+|p|pp+|pagi|siang|sore|malam|assalam\w*|oy|woy|min|kak|bro|gan)[\s!?.]*$/.test(q)) {
    return (
      `Halo${firstName ? ` Kak **${firstName}**` : ''}! 👋 Aku **CS Chaiz**.\n` +
      `${isSeller && sellerStoreName ? `Semangat jualannya untuk toko **${sellerStoreName}**! ` : ''}` +
      `Ada yang bisa aku bantu hari ini? Bisa tanya harga produk, garansi, cara beli, atau fitur seller ya.`
    );
  }

  // 3b. Izin bertanya ("mau nanya boleh?", "boleh tanya?", "tanya dong")
  if (/(mau\s*nanya|boleh\s*nanya|boleh\s*tanya|nanya\s*dong|tanya\s*dong|izin\s*tanya|numpang\s*nanya)/.test(q)) {
    return `Boleh banget${firstName ? ` Kak ${firstName}` : ' kak'}! 😊 Silakan ketik langsung pertanyaannya di sini ya.`;
  }

  if (/(apa\s*kabar|gimana\s*kabar|lagi\s*apa|sehat)/.test(q)) {
    return `Kabarku baik banget dan selalu standby 24/7 nih! Kamu gimana? Lagi cari akun premium atau mau cek pesanan? 😊`;
  }

  if (/(makasih|terima\s*kasih|thanks|thx|tq|mantap|keren|oke+|ok|siap)/.test(q)) {
    return `Sama-sama${firstName ? ` Kak ${firstName}` : ''}! 🙏 Kalau butuh bantuan lagi, langsung chat di sini atau hubungi **Developer Admin** ya.`;
  }

  // 4. Pertanyaan khusus Security AI / larangan WA & sosmed
  if (/(kenapa.*hapus|kenapa.*blokir|security\s*ai|gabisa\s*kirim.*wa|ga\s*bisa.*wa|minta\s*wa|nomor\s*wa|sosmed|instagram|tiktok)/.test(q)) {
    return (
      `Demi keamanan bersama dari penipuan, **Security AI** otomatis memblokir permintaan/pembagian **WhatsApp, nomor HP, Instagram, TikTok, dan sosmed luar** (termasuk yang dieja satu per satu seperti *"0"* lalu *"8"*).\n\n` +
      `Pengiriman transaksi resmi seperti **email akun, password, PIN, redeem code, dan link undangan** (Canva/Spotify/Netflix/dll) tetap **diizinkan penuh** di dalam ChatMe! 🔒`
    );
  }

  // 5. Info Seller / Pesanan Masuk
  if (/(seller|buka\s*toko|pesanan\s*masuk|pencairan|withdraw|gaji|restock|upload\s*produk)/.test(q)) {
    return (
      `Untuk mengelola toko seller:\n` +
      `• Buka menu **Toko Saya** (**/seller**) dari header atas.\n` +
      `• Cek tab **Pesanan Masuk** untuk memproses pesanan secara **Instan** (ambil stok restock otomatis) atau **Manual**.\n` +
      `• Di sana juga tersedia tab **Kelola Dagangan** (restock & upload poster) dan **Pencairan Uang & Gaji**.\n` +
      `• Pembeli tetap bisa kamu hubungi langsung lewat tab pelanggan di **ChatMe** (tampil sebagai **@username**).`
    );
  }

  // 6. Garansi / Kendala / Komplain
  if (/(garansi|refund|revert|hold|error|gagal|rusak|masalah|komplain|tipu|lupa\s*password|reset)/.test(q)) {
    return (
      `Tenang kak, transaksi di **ChaizStore** dilindungi garansi sesuai paket yang dibeli! 🛡️\n\n` +
      `Jika mengalami kendala pesanan, akun bermasalah, atau lupa password, silakan buka kontak **Developer Admin** di sebelah kiri dan sertakan **ID Pesanan / @username** supaya langsung dicek Admin.`
    );
  }

  // 7. Cara Order / Pembayaran / Voucher
  if (/(cara\s*order|cara\s*beli|bayar|qris|dompet|deposit|voucher|diskon|admin\s*fee|biaya\s*admin)/.test(q)) {
    return (
      `Cara belanja di ChaizStore:\n` +
      `1. Cari produk **Resmi Admin** atau **Seller** lewat kolom pencarian di Beranda.\n` +
      `2. Pilih varian/durasi lalu klik **Beli Sekarang**.\n` +
      `3. Bayar praktis lewat **QRIS Instan** atau **Saldo Dompet**.\n\n` +
      `Catatan: **Voucher promo** hanya berlaku khusus produk **Katalog Resmi Admin** (tidak berlaku di produk seller).`
    );
  }

  // 8. Pencocokan produk spesifik dari katalog
  const safeProds = Array.isArray(products) ? products : [];
  const matchedProduct = safeProds.find((p) => {
    if (!p?.name) return false;
    const pName = p.name.toLowerCase();
    return q.includes(pName) || pName.split(/\s+/).some((w) => w.length > 3 && q.includes(w));
  });
  if (matchedProduct) {
    const durList = (matchedProduct.durations || [])
      .map((d) => `• **${d.name}:** ${formatRupiah(d.price || 0)}`)
      .join('\n');
    return (
      `Berikut info **${matchedProduct.name}** di Katalog Resmi ChaizStore: ✨\n\n` +
      `${durList || `• Mulai **${formatRupiah(matchedProduct.currentPrice || 0)}**`}\n\n` +
      `• **Stok:** ${matchedProduct.stock > 0 ? `Tersedia (${matchedProduct.stock})` : 'Silakan cek katalog / Admin'}\n` +
      `Kamu bisa klik **Beranda** lalu ketik *"${matchedProduct.name}"* di kolom pencarian untuk langsung beli!`
    );
  }

  // 9. Daftar harga / katalog umum
  if (/(harga|katalog|daftar|produk|jual\s*apa|ready|stok|menu)/.test(q)) {
    if (safeProds.length > 0) {
      const topList = safeProds
        .slice(0, 6)
        .map((p) => `• **${p.name}:** mulai ${formatRupiah(p.currentPrice || 0)}`)
        .join('\n');
      return `Ini beberapa produk populer di **ChaizStore**:\n\n${topList}\n\nKlik **Beranda** untuk mencari produk **Resmi Admin** maupun **Seller** lainnya!`;
    }
    return `Seluruh produk **Resmi Admin** dan **Toko Seller** bisa langsung dicari melalui kolom pencarian di **Beranda** ChaizStore ya kak!`;
  }

  // 10. Jawaban ringkas untuk pertanyaan bebas saat GEMINI_API_KEY belum terpasang
  return (
    `Siap kak, untuk saat ini aku paling akurat bantu seputar **harga produk, cara order, garansi, fitur seller, dan keamanan ChatMe**.\n\n` +
    `Kalau butuh jawaban bebas/khusus di luar topik itu, silakan langsung hubungi kontak **Developer Admin** di panel kiri ya! 😊`
  );
}
