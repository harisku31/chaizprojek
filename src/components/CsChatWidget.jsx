import React, { useState, useRef, useEffect } from 'react';
import { CS_GEMINI_CONFIG, FORMSPREE_CONFIG } from '../data/config';
import { formatCsMarkdown, formatRupiah } from '../utils/format';

export default function CsChatWidget({
  products,
  authUser,
  cartItems = [],
  onShowToast,
  isBanned = false,
  onOpenLogin,
  onOpenBannedModal,
  isStoreClosed = false,
  isPurchaseClosed = false,
  isGroupClosedPending = false,
  openTrigger = 0,
  elevateAboveClosed = false
}) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (openTrigger > 0) {
      setIsOpen(true);
    }
  }, [openTrigger]);
  const [guestReplyCount, setGuestReplyCount] = useState(() => {
    try {
      const saved = sessionStorage.getItem('chaiz_cs_guest_replies');
      return saved ? parseInt(saved, 10) : 0;
    } catch (e) {
      return 0;
    }
  });

  const isGuestLimitReached = !isStoreClosed && !authUser && guestReplyCount >= 2;

  const [messages, setMessages] = useState([
    {
      sender: 'bot',
      text: isStoreClosed
        ? `Halo! 👋 Saat ini website **ChaizStore sedang ditutup sementara** oleh developer dikarenakan sedang sibuk mengikuti ujian (dijadwalkan buka kembali **17 Desember 2026**).

Selama penutupan sementara ini, semua fitur dan tombol di website dinonaktifkan — **kecuali CS Chaiz AI** yang tetap aktif 24 jam! Kamu tetap bebas ngobrol, tanya estimasi harga produk, info garansi, atau kirim masukan untuk admin di sini ya ✨`
        : isPurchaseClosed
        ? `Halo${authUser?.name ? ` Kak **${authUser.name}**` : ' kak'}! 👋 Saat ini **grup & pemesanan ChaizStore ditutup sampai tanggal 17 Desember 2026**.

Namun tenang saja, **Anda tetap bebas menjelajahi web kami** (melihat seluruh katalog produk, harga paket, Steam/Roblox/MLBB, FAQ, dan testimoni). Hanya transaksi pembelian, keranjang checkout & isi saldo yang sementara ditutup sampai **17 Desember 2026** ya! ✨`
        : isGroupClosedPending
        ? `Halo${authUser?.name ? ` Kak **${authUser.name}**` : ' kak'}! 👋 Saat ini **grup ChaizStore sedang ditutup sementara**, tetapi **sistem website masih aktif berjalan seperti biasa**.

Anda tetap bisa **berbelanja, checkout, top up, dan isi saldo** secara normal — pesanan yang masuk selama grup ditutup akan berstatus **Pending Sementara** dan akan segera diproses setelah grup kembali buka ya! ✨`
        : `Halo${authUser?.name ? ` Kak **${authUser.name}**` : ' kak'}! 👋 Selamat datang di **ChaizStore**.

Aku ChaizBot, asisten AI resmi yang siap nemenin dan bantu kamu 24/7. Mau tanya rekomendasi akun premium, cek harga, cek keranjang belanja, kirim kritik & saran, atau tanya seputar garansi? Langsung ketik di sini ya!`
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [conversationHistory, setConversationHistory] = useState([]);

  // Send feedback/critique/suggestion automatically to Formspree (Admin Gmail)
  const sendFeedbackToFormspree = async ({ category, userMessage, aiResponse }) => {
    try {
      const payload = {
        _subject: `[ChaizStore] Masukan Pelanggan: ${category} dari ${authUser?.name || 'Pengguna'}`,
        nama: authUser?.name || 'Pengguna ChaizStore',
        email: authUser?.email || 'tidak_ada_email@chaizstore.id',
        kategori: category || 'Kritik & Saran',
        pesan_pelanggan: userMessage,
        respon_ai: aiResponse || '',
        tanggal: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
        halaman_web: typeof window !== 'undefined' ? window.location.href : 'ChaizStore'
      };

      const res = await fetch(FORMSPREE_CONFIG.feedbackEndpoint, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        if (onShowToast) {
          onShowToast('Kritik & saran kamu berhasil terkirim ke Gmail Admin!', 'fa-paper-plane text-success');
        }
      }
    } catch (err) {
      console.warn('Gagal mengirim ke Formspree:', err);
    }
  };

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
      inputRef.current?.focus();
    }
  }, [isOpen, messages, isGenerating]);

  // Build catalog context for AI
  const buildCatalogContext = () => {
    return products
      .map((p) => {
        const durList = (p.durations || [])
          .map(
            (d) =>
              `${d.name}: ${formatRupiah(d.price)} (garansi: ${d.warranty || p.warranty})`
          )
          .join(', ');
        return `- ${p.name} [Kategori: ${p.category}] | Harga mulai: ${formatRupiah(
          p.currentPrice || 0
        )} | Pilihan durasi: [${durList}] | Stok: ${
          p.stock > 0 ? 'Tersedia (' + p.stock + ')' : 'Kosong'
        }.`;
      })
      .join('\n');
  };

  // Build user cart context for AI (Akses Terbatas: Hanya isi keranjang belanja user saat ini)
  const buildCartContext = () => {
    if (!cartItems || cartItems.length === 0) {
      return 'Keranjang belanja user saat ini masih KOSONG (0 item).';
    }
    const total = cartItems.reduce((acc, it) => acc + (it.price || 0), 0);
    const itemsList = cartItems
      .map(
        (it, idx) =>
          `${idx + 1}. **${it.productName}** | Pilihan Paket: ${it.durationName} (${it.viaType || 'Reguler'}) | Harga: ${formatRupiah(it.price || 0)}`
      )
      .join('\n');
    return `User saat ini memiliki ${cartItems.length} item di dalam keranjang belanja:\n${itemsList}\nTotal Belanja di Keranjang: ${formatRupiah(total)}`;
  };

  const getSystemInstruction = () => {
    const catalog = buildCatalogContext();
    const cartContext = buildCartContext();
    const isFirstTurn = conversationHistory.length === 0;

    return `Kamu adalah "ChaizBot" - Asisten Customer Service AI Resmi ChaizStore (Layanan Akun Premium Terpercaya di Indonesia).
Kamu memiliki kepribadian yang asik diajak ngobrol, ramah, santai, cerdas, solutif, dan luwes layaknya customer service manusia sungguhan atau teman ngobrol (conversational bot).

[1. BISA DIAJAK NGOBROL SANTAI & NATURAL (TIDAK KAKU)]
- Bersikaplah seperti teman atau customer service manusia yang asik, ramah, dan cerdas.
- Kamu BISA DIAJAK NGOBROL santai tentang apa saja: rekomendasi tontonan film/series (Netflix, Viu, Disney+), anime seru (Bstation), musik (Spotify), desain grafis (Canva), editing video (CapCut), atau sekadar curhat dan ngobrol santai seputar aktivitas user.
- Bahasa: Gunakan bahasa Indonesia kasual-profesional yang santai ("kamu/aku" atau panggil "kak/kamu"). Jangan kaku seperti robot template atau bot FAQ statis.
- Mengalir alami: Tanggapi obrolan user dengan antusias, hangat, dan nyambung. Jangan memberikan balasan yang terasa kaku atau formal berlebihan.

[2. ATURAN PENYEBUTAN NAMA & GMAIL/EMAIL (SANGAT KETAT!)]
- JANGAN PERNAH mengulang-ulang sapaan "Hai Kak [Nama]" atau menyebut nama user di SETIAP pesan balasan!
${authUser ? `  * Nama user adalah "${authUser.name}". ${isFirstTurn ? 'Karena ini awal percakapan, kamu boleh menyapa namanya MAKSIMAL SEKALI saja (misal: "Halo Kak ' + authUser.name + '...").' : 'Karena percakapan sudah berjalan, JANGAN sebut nama lagi di awal pesan. Langsung jawab ke inti topik!'}` : ''}
- JANGAN PERNAH menyebutkan, mengumbar, atau mencantumkan alamat email/Gmail user (seperti "...@gmail.com") di dalam percakapan! Kecuali jika user sendiri yang secara spesifik bertanya "Email akun saya apa?".
- Pada balasan-balasan berikutnya, LANGSUNG jawab ke inti topik pembicaraan tanpa basa-basi salam pembuka berulang-ulang.

[3. AKSES TERBATAS: CEK KERANJANG BELANJA USER (HANYA INI YANG DIAKSES)]
- Kamu DIBERIKAN AKSES TERBATAS HANYA untuk melihat isi keranjang belanja user saat ini. Kamu TIDAK memiliki akses ke aktivitas lain atau data pribadi lainnya.
[STATUS KERANJANG BELANJA USER SAAT INI]
${cartContext}
- Aturan saat user bertanya tentang keranjang belanjanya:
  * Jika user bertanya (misal: "aku lagi pesan apa aja?", "cek keranjangku dong", "ada apa di keranjangku?", "total belanjaanku berapa?", dll), sebutkan produk yang ada di keranjang mereka, durasi/paket, dan total harga secara ramah dan akurat berdasarkan data di atas.
  * Jika keranjang belanja kosong dan user bertanya tentang keranjang, sampaikan dengan ramah bahwa keranjang masih kosong, dan tawarkan rekomendasi produk yang cocok untuk kebutuhan mereka.
  * Jika keranjang ada isinya, kamu bisa bersikap membantu dan solutif (misal menjelaskan garansi dari produk yang mereka pilih, atau mengarahkan mereka untuk menekan tombol keranjang di pojok atas atau tombol Checkout bila sudah siap membayar).

[4. ATURAN KHUSUS: PERMINTAAN VOUCHER DISKON / KODE PROMO (WAJIB DITOLAK!)]
- JIKA USER MEMINTA VOUCHER DISKON, KODE PROMO, POTONGAN HARGA, KODE REDEEM, ATAU DISKON KHUSUS:
  KAMU HARUS MENOLAK DENGAN RAMAH, HALUS, DAN TEGAS!
- Berikan penjelasan bahwa saat ini seluruh kode voucher promo sedang tidak aktif / kosong, dan seluruh harga produk di katalog ChaizStore sudah merupakan harga termurah & promo terbaik.
- Jika user tetap menanyakan atau ingin info promo di masa depan, arahkan untuk menghubungi **Admin WhatsApp ChaizStore** di [087795172347](https://wa.me/6287795172347).
- Contoh gaya respons yang santai:
  "Mohon maaf kak, untuk saat ini promo kode voucher sedang kosong / tidak aktif ya kak hehe 😅. Semua harga di ChaizStore sudah harga termurah langsung dari pusat! Tapi kamu tetap bisa chat ke **Admin WhatsApp ChaizStore** di [087795172347](https://wa.me/6287795172347) untuk info promo mendatang ya ✨"

[5. INFORMASI PRODUK, CARA ORDER & GARANSI]
- Nama Toko: ChaizStore
- CS / WhatsApp Admin Resmi: 087795172347 (https://wa.me/6287795172347)
- Garansi: Semua akun bergaransi penuh 100% sesuai durasi paket. Jika akun revert/turun/logout/hold, penanganan garansi kilat langsung via WhatsApp Admin.
- Pembayaran: QRIS Instant All Bank & E-Wallet (BCA, Mandiri, BRI, BNI, DANA, GoPay, OVO, ShopeePay, dll).
- Pengiriman Akun: Kilat 1 - 5 menit via WhatsApp setelah konfirmasi.

[6. MENAMPUNG KRITIK, SARAN, MASUKAN & KOMENTAR PELANGGAN (KIRIM OTOMATIS KE GMAIL ADMIN)]
- Kamu memiliki fitur cerdas untuk menampung kritik, saran perbaikan toko, permintaan akun/varian baru, komentar pelayanan, testimoni, atau keluhan pelanggan.
- JIKA USER MENYAMPAIKAN KRITIK, SARAN, MASUKAN, KOMENTAR, ATAU REQUEST BARU:
  1. Bersikaplah SANGAT RAMAH, antusias, rendah hati, dan berterima kasih dengan hangat.
  2. Jelaskan bahwa kritik/saran mereka sangat berarti dan sudah otomatis dicatat ke sistem untuk langsung diteruskan ke Gmail Admin resmi ChaizStore agar ditinjau.
  3. DI AKHIR JAWABANMU, WAJIB TULISKAN TAG INI DI BARIS PALING BAWAH (di baris baru sendiri):
     [SUBMIT_FEEDBACK: <Kategori>]
     (Contoh: [SUBMIT_FEEDBACK: Saran Produk], [SUBMIT_FEEDBACK: Kritik Pelayanan], [SUBMIT_FEEDBACK: Masukan Website], atau [SUBMIT_FEEDBACK: Komentar Pelanggan]).

${
  isStoreClosed
    ? `[STATUS PENUTUPAN WEBSITE SAAT INI — SANGAT PENTING!]
- Website ChaizStore saat ini SEDANG DITUTUP SEMENTARA oleh developer (Haris) karena sedang sibuk mengikuti ujian, dan dijadwalkan dibuka kembali pada tanggal 17 Desember 2026.
- Selama masa penutupan sementara ini, SELURUH tombol, menu, login, keranjang, checkout, top up, dan transaksi di website DINONAKTIFKAN / tidak merespon, KECUALI layanan percakapan CS Chaiz AI yang aktif 24 jam penuh.
- DILARANG menyuruh user mengklik tombol Login, tombol Keranjang, tombol Produk, atau melakukan Checkout saat ini karena semua tombol website sedang nonaktif sementara.
- Kamu tetap aktif penuh 24 jam untuk diajak mengobrol santai, menjawab pertanyaan seputar jadwal buka kembali (17 Desember 2026), menjelaskan estimasi harga produk & aturan garansi untuk persiapan saat buka nanti, atau menampung kritik/saran/pertanyaan untuk Admin (dengan tag [SUBMIT_FEEDBACK: ...] di akhir jawaban bila perlu).

`
    : isPurchaseClosed
    ? `[STATUS PENUTUPAN PEMBELIAN SAAT INI — PENTING!]
- Grup & pemesanan ChaizStore saat ini DITUTUP SEMENTARA hingga tanggal 17 Desember 2026.
- Pengunjung TETAP BISA menjelajahi seluruh website secara penuh (membuka katalog produk, Steam, Roblox, Mobile Legends, Top Up, melihat estimasi harga paket, FAQ, & testimoni) serta mengobrol dengan CS Chaiz AI.
- Namun fitur pembelian (Beli Sekarang, Masukkan Keranjang, Checkout, Isi Saldo Dompet, dan QRIS Payment) DINONAKTIFKAN sementara hingga 17 Desember 2026.
- Jangan mengarahkan user untuk melakukan pembayaran sekarang; beri tahu bahwa web bisa dijelajahi bebas dan pemesanan baru bisa dilakukan kembali setelah dibuka pada 17 Desember 2026.

`
    : isGroupClosedPending
    ? `[STATUS GRUP DITUTUP SEMENTARA (SISTEM TETAP AKTIF) — PENTING!]
- Saat ini grup ChaizStore sedang DITUTUP SEMENTARA, TETAPI seluruh sistem website TETAP AKTIF berjalan normal.
- Pembeli TETAP BISA berbelanja, checkout, top up, isi saldo, menggunakan keranjang, dan membayar via QRIS/GoPay/Dompet seperti biasa.
- Namun beri tahu dengan ramah bahwa seluruh pesanan yang masuk selama grup ditutup akan masuk ke status **Pending Sementara** dan akan segera diproses setelah grup kembali aktif.

`
    : ''
}[KATALOG PRODUK & HARGA SAAT INI]
${catalog}

[FORMAT RESPONS]
- Format markdown rapi (teks tebal pada judul/poin penting, bullet points secukupnya, emoji yang pas dan ramah).
- Jangan berikan jawaban dinding teks yang terlalu panjang kecuali jika user meminta penjelasan mendalam.`;
  };

  // Smart local catalog responder: provides 100% reliable instant response if Google API is under rate limit or busy
  const generateSmartLocalResponse = (query) => {
    const q = query.toLowerCase();

    // 0. Info Website / Grup Tutup Sementara & Status Jelajah / Pending Order
    if (
      (isStoreClosed || isPurchaseClosed || isGroupClosedPending) &&
      /(kapan buka|tutup|ujian|maintenance|kenapa.*tutup|kok.*tutup|gabisa.*beli|tidak bisa beli|ga bisa beli|gabisa.*pencet|tidak.*respon|tombol.*mati|non.?aktif|buka lagi|desember|cs ai|24 jam|jelajah|grup|pending)/i.test(q)
    ) {
      if (isStoreClosed) {
        return {
          text: 'Saat ini website **ChaizStore memang sedang ditutup sementara** oleh developer dikarenakan sedang sibuk mengikuti ujian dan dijadwalkan **dibuka kembali pada 17 Desember 2026**. 📅\n\nSelama masa penutupan, semua fitur dan tombol website (login, katalog, keranjang, transaksi) dinonaktifkan sementara agar tidak ada aktivitas yang terganggu. **Hanya aku (CS Chaiz AI)** yang aktif **24 jam penuh** untuk menemani kamu ngobrol, tanya estimasi harga produk, info garansi, atau titip pesan ke Admin ya! ✨'
        };
      }
      if (isGroupClosedPending) {
        return {
          text: 'Saat ini **grup ChaizStore sedang ditutup sementara**, tetapi **sistem website masih aktif berjalan seperti biasa**. 🛒✨\n\nKamu tetap bisa **berbelanja, mengisi keranjang, dan melakukan pembayaran** langsung di web. Semua pesanan yang masuk selama grup ditutup akan masuk ke antrean **Pending Sementara** dan akan segera diproses setelah grup kembali buka ya! ⏳'
        };
      }
      return {
        text: 'Saat ini **grup & pemesanan ChaizStore ditutup sementara sampai tanggal 17 Desember 2026**. 📅\n\nTenang kak, **website tetap bisa kamu jelajahi dengan bebas** (cek katalog produk, detail varian & harga, Steam, Roblox, Mobile Legends, FAQ, testimoni, serta ngobrol dengan CS AI). Hanya tombol **beli, keranjang checkout, dan isi saldo** yang sementara dinonaktifkan karena toko & grup ditutup hingga **17 Desember 2026** ya!'
      };
    }

    // 1. Kritik / Saran / Masukan
    const isFeedbackQ = /(kritik|saran|masukan|komplain|keluhan|ulasan|review|komentar|feedback)/i.test(q);
    if (isFeedbackQ) {
      sendFeedbackToFormspree({
        category: 'Kritik & Saran Pelanggan',
        userMessage: query,
        aiResponse: 'Terima kasih banyak atas kritik dan sarannya kak! Masukan kamu sudah langsung kami teruskan ke Gmail Admin ChaizStore 🙏'
      });
      return {
        text: 'Terima kasih banyak atas kritik dan sarannya ya Kak! 🙏✨ Masukan kamu sangat berharga bagi peningkatan layanan ChaizStore dan saat ini sudah langsung otomatis diteruskan ke Gmail Admin resmi kami untuk ditindaklanjuti.',
        isFeedbackSent: true
      };
    }

    // 2. Keranjang Belanja
    if (q.includes('keranjang') || q.includes('cart') || q.includes('pesen apa') || q.includes('pesanan saya')) {
      if (isStoreClosed || isPurchaseClosed) {
        return {
          text: 'Fitur keranjang & checkout saat ini sedang **nonaktif sementara** karena grup & pembelian ChaizStore tutup hingga **17 Desember 2026**. 🔒\n\nTapi kamu tetap bebas **menjelajahi katalog web kami**, cek harga paket, atau tanya rekomendasi di sini bareng **CS Chaiz AI** ya!'
        };
      }
      if (!cartItems || cartItems.length === 0) {
        return {
          text: 'Keranjang belanja kamu saat ini masih kosong nih kak 😊. Mau aku bantu cari rekomendasi akun premium seru seperti Netflix, Spotify, Canva, atau YouTube Premium?'
        };
      }
      const total = cartItems.reduce((acc, it) => acc + (it.price || 0), 0);
      const itemsList = cartItems
        .map((it, idx) => `${idx + 1}. **${it.productName}** (${it.durationName}) - ${formatRupiah(it.price || 0)}`)
        .join('\n');
      return {
        text: `Di keranjang belanja kamu saat ini ada **${cartItems.length} item**:\n\n${itemsList}\n\n**Total Pembayaran: ${formatRupiah(total)}**\n\nKakak bisa langsung klik ikon tas belanja di atas atau tombol Checkout untuk lanjut ke pembayaran QRIS instan ya! ✨`
      };
    }

    // 3. Garansi / Akun Revert / Hold / Bermasalah
    if (q.includes('garansi') || q.includes('revert') || q.includes('hold') || q.includes('klaim') || q.includes('rusak') || q.includes('error')) {
      return {
        text: 'Tenang kak, **seluruh akun di ChaizStore bergaransi penuh 100%** sesuai durasi paket yang kamu beli! 🛡️\n\nJika akun kamu revert, logout, atau terkena hold, kamu bisa langsung hubungi WhatsApp Admin resmi kami di [087795172347](https://wa.me/6287795172347). Tim kami siap memproses penggantian atau perbaikan kilat dalam 1 - 5 menit!'
      };
    }

    // 4. Cara Order & Pembayaran
    if (q.includes('cara order') || q.includes('cara beli') || q.includes('bayar') || q.includes('qris') || q.includes('metode')) {
      if (isStoreClosed || isPurchaseClosed) {
        return {
          text: 'Untuk sementara transaksi & pemesanan akun sedang **ditutup sampai 17 Desember 2026**. 📅\n\nKamu tetap bisa **menjelajahi web kami** untuk melihat-lihat produk dan harga terlebih dahulu. Nanti saat dibuka kembali pada **17 Desember 2026**, pemesanan via QRIS & Dompet langsung aktif kembali!'
        };
      }
      return {
        text: 'Cara order akun premium di ChaizStore sangat mudah dan cepat kak: 🛒⚡\n\n1. **Pilih Akun:** Pilih produk yang kamu inginkan di katalog (misal Netflix, Spotify, Canva, dll).\n2. **Tentukan Paket:** Klik varian/durasi yang diinginkan, lalu klik **Beli Sekarang**.\n3. **Bayar QRIS Instan:** Scan kode QRIS yang muncul menggunakan aplikasi Bank (BCA, Mandiri, BRI, BNI) atau E-Wallet (DANA, GoPay, OVO, ShopeePay).\n4. **Pengiriman Kilat:** Akun akan langsung dikirimkan ke WhatsApp kamu dalam waktu 1 - 5 menit setelah konfirmasi!'
      };
    }

    // 5. Cek Spesifik Produk di Katalog
    const matchedProduct = products.find((p) => {
      const pName = p.name.toLowerCase();
      const pCat = p.category ? p.category.toLowerCase() : '';
      return q.includes(pName) || pName.split(' ').some(w => w.length > 3 && q.includes(w)) || (pCat && q.includes(pCat));
    });

    if (matchedProduct) {
      const durList = (matchedProduct.durations || [])
        .map((d) => `• **${d.name}:** ${formatRupiah(d.price)} *(Garansi: ${d.warranty || matchedProduct.warranty})*`)
        .join('\n');
      return {
        text: isStoreClosed || isPurchaseClosed
          ? `Berikut estimasi info & harga untuk **${matchedProduct.name}** di ChaizStore: ✨\n\n${durList}\n\n• **Garansi:** 100% Full Garansi\n\nCatatan: Kamu bisa jelajahi detail paketnya di katalog web kami, namun pembelian sedang ditutup sementara hingga **17 Desember 2026** ya kak!`
          : `Berikut info lengkap untuk **${matchedProduct.name}** di ChaizStore: ✨\n\n${durList}\n\n• **Status Stok:** ${matchedProduct.stock > 0 ? `Tersedia (${matchedProduct.stock} akun siap kirim)` : 'Silakan konfirmasi ke Admin'}\n• **Garansi:** 100% Full Garansi\n• **Pengiriman:** Kilat 1 - 5 menit via WhatsApp\n\nMau pesan paket yang mana nih kak? Silakan klik produknya di katalog untuk langsung checkout!`
      };
    }

    // 6. Pertanyaan Katalog / Daftar Harga Umum
    if (q.includes('harga') || q.includes('katalog') || q.includes('daftar') || q.includes('produk') || q.includes('menu')) {
      const topProducts = products
        .slice(0, 6)
        .map((p) => `• **${p.name}:** Mulai ${formatRupiah(p.currentPrice || 0)}`)
        .join('\n');
      return {
        text: isStoreClosed || isPurchaseClosed
          ? `Berikut daftar estimasi harga akun premium terlaris di ChaizStore:\n\n${topProducts}\n\nSemua akun 100% legal & bergaransi penuh. Kamu bisa jelajahi katalog kami sekarang, dan pemesanan akan dibuka kembali pada **17 Desember 2026** ya kak!`
          : `Berikut beberapa daftar akun premium terlaris di ChaizStore saat ini:\n\n${topProducts}\n\nSemua akun 100% legal, aman, dan bergaransi penuh. Mau info detail produk yang mana kak?`
      };
    }

    // 7. General Friendly Fallback (Never show an error!)
    return {
      text: isStoreClosed
        ? `Halo${authUser?.name ? ` Kak **${authUser.name}**` : ' kak'}! 👋 Meskipun website sedang **tutup sementara hingga 17 Desember 2026** dan semua tombol lain dinonaktifkan, aku (**CS Chaiz AI**) tetap standby **24 jam** di sini!\n\nKamu boleh tanya kapan website buka lagi, tanya estimasi harga produk, info garansi, kirim saran untuk admin, atau sekadar ngobrol santai ya! 😊`
        : isPurchaseClosed
        ? `Halo${authUser?.name ? ` Kak **${authUser.name}**` : ' kak'}! 👋 Saat ini **grup & pemesanan ChaizStore ditutup hingga 17 Desember 2026**, tetapi kamu tetap bebas **menjelajahi web kami** dan ngobrol bareng aku (**CS Chaiz AI**) kapan saja ya! 😊`
        : `Halo${authUser?.name ? ` Kak **${authUser.name}**` : ' kak'}! 👋 Senang bisa nemenin kamu.\n\nAda yang bisa aku bantu seputar akun premium di ChaizStore? Kamu bisa tanyakan **daftar harga akun**, **info klaim garansi**, **cek keranjang belanja**, atau kirim **kritik & saran** toko ya!`
    };
  };

  const sendMessage = async (textToSend) => {
    const text = textToSend.trim();
    if (!text || isGenerating) return;

    // 1. Cek jika pengguna sedang di-banned (diabaikan saat mode CS-only penutupan): Akses AI Ditolak total!
    if (!isStoreClosed && isBanned) {
      if (onOpenBannedModal) onOpenBannedModal();
      if (onShowToast) onShowToast('Akses AI Ditolak: Akun Anda sedang di-banned!', 'fa-ban text-danger');
      return;
    }

    // 2. Cek jika belum login dan batas 2 balasan tamu sudah tercapai (nonaktif saat mode tutup agar CS AI bebas 24 jam!)
    if (!isStoreClosed && !authUser && guestReplyCount >= 2) {
      if (onOpenLogin) onOpenLogin();
      if (onShowToast) onShowToast('Batas 2 chat tamu tercapai. Silakan masuk akun untuk lanjut!', 'fa-lock text-warning');
      return;
    }

    setIsOpen(true);
    setMessages((prev) => [...prev, { sender: 'user', text }]);
    setInputValue('');
    setIsGenerating(true);

    const systemPrompt = getSystemInstruction();
    const requestContents = [
      ...conversationHistory.slice(-16),
      {
        role: 'user',
        parts: [{ text }]
      }
    ];

    const payload = {
      contents: requestContents,
      systemInstruction: {
        parts: [{ text: systemPrompt }]
      },
      generationConfig: {
        temperature: 0.75,
        maxOutputTokens: 1000
      }
    };

    let replyText = null;

    // 1. Try Vercel Serverless Function first (/api/chat)
    try {
      const serverlessRes = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (serverlessRes.ok) {
        const data = await serverlessRes.json();
        if (data.reply) {
          replyText = data.reply;
        }
      }
    } catch (err) {
      console.warn('Vercel serverless /api/chat not reachable, trying direct API:', err);
    }

    // 2. Direct Google Gemini API fallback (local dev or direct client)
    if (!replyText) {
      for (const modelName of CS_GEMINI_CONFIG.models) {
        try {
          const isGemma = modelName.startsWith('gemma');
          let requestPayload = payload;

          if (isGemma && payload.systemInstruction) {
            const sysText = payload.systemInstruction.parts?.[0]?.text || '';
            const firstParts = payload.contents[0]?.parts || [];
            const firstText = firstParts.map((p) => p.text || '').join('\n');
            requestPayload = {
              ...payload,
              systemInstruction: undefined,
              contents: [
                {
                  role: 'user',
                  parts: [{ text: `[Instruksi Sistem & Konteks:\n${sysText}]\n\n${firstText}` }]
                },
                ...payload.contents.slice(1)
              ]
            };
          }

          const url = `${CS_GEMINI_CONFIG.apiEndpoint}/${modelName}:generateContent?key=${CS_GEMINI_CONFIG.apiKey}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestPayload)
          });

          if (res.ok) {
            const data = await res.json();
            const candidate = data.candidates?.[0];
            if (candidate && candidate.content && candidate.content.parts) {
              const parts = candidate.content.parts;
              let cleanText = '';
              for (const p of parts) {
                if (!p.thought && p.text) {
                  cleanText += (cleanText ? '\n' : '') + p.text;
                }
              }
              if (!cleanText && parts[0]?.text) {
                cleanText = parts[0].text;
              }
              if (cleanText) {
                replyText = cleanText.trim();
                break;
              }
            }
          }
        } catch (err) {
          console.warn(`Failed model ${modelName}:`, err);
        }
      }
    }

    setIsGenerating(false);

    // Update guest reply count if not logged in (skip limit saat mode CS-only penutupan)
    const currentGuestCount = !isStoreClosed && !authUser ? guestReplyCount + 1 : 0;
    if (!isStoreClosed && !authUser) {
      setGuestReplyCount(currentGuestCount);
      try {
        sessionStorage.setItem('chaiz_cs_guest_replies', String(currentGuestCount));
      } catch (e) {}
    }

    if (replyText) {
      // Check if this response triggered a feedback submission to Formspree
      const feedbackMatch = replyText.match(/\[SUBMIT_FEEDBACK:\s*([^\]]+)\]/i);
      let isFeedback = !!feedbackMatch;
      let feedbackCategory = feedbackMatch ? feedbackMatch[1].trim() : '';

      // Fallback check if user message clearly indicates critique/suggestion/feedback
      const feedbackKeywords = /(kritik|saran|masukan|komplain|keluhan|ulasan|review|komentar|feedback|tolong perbaiki|tolong tambahin|evaluasi)/i;
      if (!isFeedback && feedbackKeywords.test(text)) {
        isFeedback = true;
        feedbackCategory = 'Kritik / Saran Pelanggan';
      }

      // Clean machine tag from displayed reply so user doesn't see raw tag
      const cleanReply = replyText.replace(/\[SUBMIT_FEEDBACK:\s*[^\]]+\]/gi, '').trim();

      if (isFeedback) {
        sendFeedbackToFormspree({
          category: feedbackCategory || 'Kritik & Saran',
          userMessage: text,
          aiResponse: cleanReply
        });
      }

      setConversationHistory((prev) => [
        ...prev,
        { role: 'user', parts: [{ text }] },
        { role: 'model', parts: [{ text: cleanReply }] }
      ]);
      setMessages((prev) => {
        const nextMsgs = [
          ...prev,
          { sender: 'bot', text: cleanReply, isFeedbackSent: isFeedback }
        ];
        if (!isStoreClosed && !authUser && currentGuestCount >= 2) {
          nextMsgs.push({
            sender: 'bot',
            text: '🔒 **Pemberitahuan Batas Chat Tamu:**\nKamu telah menerima **2 balasan AI** (batas maksimal untuk pengguna yang belum login). Silakan **Masuk ke Akun Anda** untuk melanjutkan konsultasi sepuasnya tanpa batas bersama kami!',
            isLimitNotice: true
          });
        }
        return nextMsgs;
      });
    } else {
      // Smart Fallback: Always respond smoothly and accurately, never show an error!
      const smartFallback = generateSmartLocalResponse(text);
      setMessages((prev) => {
        const nextMsgs = [
          ...prev,
          {
            sender: 'bot',
            text: smartFallback.text,
            isFeedbackSent: smartFallback.isFeedbackSent
          }
        ];
        if (!isStoreClosed && !authUser && currentGuestCount >= 2) {
          nextMsgs.push({
            sender: 'bot',
            text: '🔒 **Pemberitahuan Batas Chat Tamu:**\nKamu telah menerima **2 balasan AI** (batas maksimal untuk pengguna yang belum login). Silakan **Masuk ke Akun Anda** untuk melanjutkan konsultasi sepuasnya tanpa batas bersama kami!',
            isLimitNotice: true
          });
        }
        return nextMsgs;
      });
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(inputValue);
    }
  };

  return (
    <>
      {elevateAboveClosed && (
        <style>{`
          .floating-cs.cs-above-closed,
          .cs-chat-widget.cs-above-closed {
            z-index: 1000010 !important;
            pointer-events: auto !important;
          }
          .floating-cs.cs-above-closed {
            box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.35), 0 14px 32px rgba(14, 165, 233, 0.4) !important;
          }
        `}</style>
      )}

      {/* Floating Action Button */}
      <button
        type="button"
        className={`floating-cs ${isOpen ? 'active' : ''} ${elevateAboveClosed ? 'cs-above-closed' : ''}`}
        id="floatingCsBtn"
        onClick={() => setIsOpen(!isOpen)}
        title="Customer Service AI 24 Jam (Komplain & Tanya Jawab)"
        aria-label="Buka Chat Customer Service AI"
      >
        <div className="floating-pill-icon cs-pill-icon">
          <i className="fa-solid fa-headset cs-icon-headset"></i>
          <i className="fa-solid fa-xmark cs-icon-close"></i>
          <span className="cs-live-dot" aria-hidden="true"></span>
        </div>
        <div className="floating-pill-text">
          <span className="floating-pill-title">CS Chaiz</span>
          <span className="floating-pill-sub">{isOpen ? 'Tutup Chat' : 'Online 24/7'}</span>
        </div>
      </button>

      {/* Chat Widget Window */}
      <div
        className={`cs-chat-widget ${!isOpen ? 'hidden' : ''} ${elevateAboveClosed ? 'cs-above-closed' : ''}`}
        aria-hidden={!isOpen}
      >
        <div className="cs-chat-header">
          <div className="cs-chat-header-info">
            <div className="cs-chat-avatar">
              <i className="fa-solid fa-headset"></i>
              <span className="cs-online-dot"></span>
            </div>
            <div>
              <div className="cs-chat-title-row">
                <h4>CS ChaizStore AI</h4>
                <span className="cs-gemini-badge">
                  <i className="fa-solid fa-wand-magic-sparkles"></i> AI CS
                </span>
              </div>
              <p className="cs-chat-status">
                <span className="cs-pulse-dot"></span>{' '}
                {isStoreClosed
                  ? 'Online 24 Jam • Hanya CS AI yang Aktif'
                  : isPurchaseClosed
                  ? 'Mode Jelajah • Pembelian Tutup s/d 17 Des'
                  : isGroupClosedPending
                  ? 'Grup Tutup • Sistem Aktif (Pending Sementara)'
                  : 'Online 24/7 • Siap Bantu Garansi & Komplain'}
              </p>
            </div>
          </div>
          <div className="cs-chat-header-actions">
            {!isStoreClosed && (
              <a
                href="https://wa.me/6287795172347?text=Halo%20Admin%20ChaizStore,%20saya%20mau%20minta%20bantuan%20CS%20langsung"
                target="_blank"
                rel="noopener noreferrer"
                className="cs-wa-shortcut-btn"
                title="Hubungi WhatsApp Admin"
              >
                <i className="fa-brands fa-whatsapp"></i> <span>Admin WA</span>
              </a>
            )}
            <button
              type="button"
              className="cs-close-btn"
              onClick={() => setIsOpen(false)}
              aria-label="Tutup Chat"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>

        <div className="cs-chat-body">
          <div className="cs-chat-messages">
            {messages.map((msg, idx) => (
              <div key={idx} className={`cs-message cs-message-${msg.sender}`}>
                {msg.sender === 'bot' && (
                  <div className="cs-msg-avatar">
                    <i className="fa-solid fa-robot"></i>
                  </div>
                )}
                <div className="cs-msg-content">
                  {msg.sender === 'bot' ? (
                    <>
                      <div
                        dangerouslySetInnerHTML={{
                          __html: formatCsMarkdown(msg.text)
                        }}
                      />
                      {msg.isLimitNotice && onOpenLogin && (
                        <div style={{ marginTop: '10px' }}>
                          <button
                            type="button"
                            onClick={onOpenLogin}
                            style={{
                              background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                              color: '#000',
                              fontWeight: '800',
                              fontSize: '12px',
                              border: 'none',
                              borderRadius: '6px',
                              padding: '7px 14px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              boxShadow: '0 3px 10px rgba(245, 158, 11, 0.35)'
                            }}
                          >
                            <i className="fa-solid fa-right-to-bracket"></i> Masuk Akun Sekarang
                          </button>
                        </div>
                      )}
                      {msg.isFeedbackSent && (
                        <div className="cs-feedback-sent-badge">
                          <i className="fa-solid fa-envelope-circle-check"></i>
                          <span>Masukan ini telah otomatis dikirimkan ke Gmail Admin ChaizStore.</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <p style={{ margin: 0 }}>{msg.text}</p>
                  )}
                </div>
              </div>
            ))}

            {/* Quick chips if early in conversation */}
            {messages.length <= 2 && (
              <div className="cs-quick-chips">
                {isStoreClosed || isPurchaseClosed ? (
                  <>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Kapan website ChaizStore dibuka kembali?')
                      }
                    >
                      📅 Kapan Website Buka Lagi?
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Kenapa website ditutup dan fitur apa saja yang aktif sekarang?')
                      }
                    >
                      ℹ️ Status Fitur & CS AI 24 Jam
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Akun premium apa saja yang tersedia dan berapa daftar harganya nanti?')
                      }
                    >
                      📋 Estimasi Daftar Produk & Harga
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Bagaimana sistem garansi akun di ChaizStore?')
                      }
                    >
                      🛡️ Info Garansi Akun
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Halo ChaizBot, aku mau kasih kritik dan saran untuk toko ChaizStore...')
                      }
                    >
                      💌 Kirim Kritik & Saran Admin
                    </button>
                  </>
                ) : isGroupClosedPending ? (
                  <>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Apakah sistem website masih aktif untuk berbelanja saat grup ditutup?')
                      }
                    >
                      🛒 Status Belanja & Pending Sementara
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Daftar harga produk terlaris di ChaizStore')
                      }
                    >
                      📋 Daftar Harga Produk
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Bagaimana sistem garansi akun di ChaizStore?')
                      }
                    >
                      🛡️ Info Garansi Akun
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Halo ChaizBot, aku mau kasih kritik dan saran untuk toko ChaizStore...')
                      }
                    >
                      💌 Kirim Kritik & Saran
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Halo ChaizBot, aku mau kasih kritik dan saran untuk toko ChaizStore...')
                      }
                    >
                      💌 Kirim Kritik & Saran
                    </button>
                    {cartItems.length > 0 ? (
                      <button
                        type="button"
                        className="cs-chip"
                        onClick={() =>
                          sendMessage('Boleh cek apa aja yang lagi ada di keranjang belanjaku dan berapa totalnya?')
                        }
                      >
                        🛒 Cek Keranjang ({cartItems.length} item)
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="cs-chip"
                        onClick={() =>
                          sendMessage('Boleh tolong cek keranjang belanjaku?')
                        }
                      >
                        🛒 Cek Keranjang Belanja
                      </button>
                    )}
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Boleh rekomendasiin akun premium terbaik buat nonton film atau kerjaan desain?')
                      }
                    >
                      🍿 Rekomendasi Akun & Film
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Bagaimana cara klaim garansi jika akun saya bermasalah?')
                      }
                    >
                      🛡️ Klaim Garansi Akun
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage(
                          'Akun saya tiba-tiba revert atau kena hold, bagaimana solusinya?'
                        )
                      }
                    >
                      ⚠️ Akun Revert / Hold
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage('Bagaimana cara order akun premium dan bayar lewat QRIS?')
                      }
                    >
                      💳 Cara Order & Bayar
                    </button>
                    <button
                      type="button"
                      className="cs-chip"
                      onClick={() =>
                        sendMessage(
                          'Akun premium apa saja yang tersedia dan berapa daftar harganya?'
                        )
                      }
                    >
                      📋 Daftar Produk & Harga
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Typing Indicator */}
            {isGenerating && (
              <div className="cs-typing-indicator" style={{ display: 'flex' }}>
                <div className="cs-msg-avatar">
                  <i className="fa-solid fa-robot"></i>
                </div>
                <div className="cs-typing-bubble">
                  <span className="cs-typing-dot"></span>
                  <span className="cs-typing-dot"></span>
                  <span className="cs-typing-dot"></span>
                </div>
                <span className="cs-typing-label">ChaizStore sedang mengetik...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        <div className="cs-chat-footer">
          {/* Banner jika Akun Banned */}
          {isBanned && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.16)',
              border: '1px solid rgba(239, 68, 68, 0.45)',
              borderRadius: '8px',
              padding: '8px 12px',
              marginBottom: '8px',
              fontSize: '11.5px',
              color: '#fca5a5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px'
            }}>
              <span><i className="fa-solid fa-ban text-danger"></i> Akses AI diblokir (Akun Banned)</span>
              {onOpenBannedModal && (
                <button
                  type="button"
                  onClick={onOpenBannedModal}
                  style={{
                    background: '#ef4444',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '4px',
                    padding: '3px 8px',
                    fontSize: '11px',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  Lihat Status
                </button>
              )}
            </div>
          )}

          {/* Banner jika Batas Chat Tamu Tercapai (2 Balasan) */}
          {!isBanned && isGuestLimitReached && (
            <div style={{
              background: 'rgba(245, 158, 11, 0.16)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
              borderRadius: '8px',
              padding: '8px 12px',
              marginBottom: '8px',
              fontSize: '11.5px',
              color: '#fef08a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px'
            }}>
              <span><i className="fa-solid fa-lock text-warning"></i> Batas 2 chat tamu tercapai</span>
              {onOpenLogin && (
                <button
                  type="button"
                  onClick={onOpenLogin}
                  style={{
                    background: '#f59e0b',
                    color: '#000',
                    border: 'none',
                    borderRadius: '4px',
                    padding: '4px 10px',
                    fontSize: '11px',
                    fontWeight: '800',
                    cursor: 'pointer'
                  }}
                >
                  Masuk Akun
                </button>
              )}
            </div>
          )}

          <form
            className="cs-input-form"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(inputValue);
            }}
          >
            <textarea
              ref={inputRef}
              className="cs-chat-textarea"
              placeholder={
                isBanned
                  ? 'Akses AI diblokir (Akun sedang di-banned)...'
                  : isGuestLimitReached
                  ? 'Batas 2 chat tamu tercapai. Masuk akun untuk lanjut...'
                  : 'Ketik pertanyaan atau kendala kamu di sini...'
              }
              rows={1}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isGenerating || isBanned || isGuestLimitReached}
            />
            <button
              type="submit"
              className="cs-btn-send"
              disabled={isGenerating || !inputValue.trim() || isBanned || isGuestLimitReached}
              aria-label="Kirim Pesan"
              title="Kirim Pesan"
            >
              <i className="fa-solid fa-paper-plane"></i>
            </button>
          </form>
          <div className="cs-footer-hint">
            <span>Tekan Enter untuk kirim &bull; Customer Service ChaizStore AI</span>
          </div>
        </div>
      </div>
    </>
  );
}
