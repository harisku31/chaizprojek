export const PRODUCTS = [
  {
    id: "canva-pro",
    name: "Canva Pro Desain & AI",
    category: "produktivitas",
    icon: "fa-solid fa-palette",
    iconColor: "#06b6d4",
    image: "canva.png",
    stock: 5,
    warranty: "1 Bulan",
    badge: "Desain Pro",
    badgeClass: "badge-bestseller",
    isFlashSale: false,
    oldPrice: 10000,
    currentPrice: 3000,
    features: [
      "Durasi: 1 Bulan Penuh",
      "Garansi: 1 Bulan Penggantian",
      "Akses 100 Juta+ Foto, Font & Template Pro",
      "Magic Studio AI & Brand Kit",
      "Bisa Desain di HP, Tablet & Laptop / PC"
    ],
    durations: [
      { id: "1m", name: "1 Bulan", price: 3000, warranty: "1 Bulan", tag: "Hemat" }
    ]
  },
  {
    id: "youtube-prem",
    name: "YouTube Premium & Music",
    category: "streaming",
    icon: "fa-brands fa-youtube",
    iconColor: "#ef4444",
    image: "youtube.png",
    stock: 0,
    outOfStock: true,
    warranty: "Habis / Stok Kosong",
    badge: "Stok Kosong",
    badgeClass: "badge-sealed",
    isFlashSale: false,
    oldPrice: 15000,
    currentPrice: 6000,
    priceNote: "Habis / Stok Kosong",
    features: [
      "Keterangan: Habis / Stok Kosong",
      "Durasi: 1 Bulan Penuh",
      "Garansi: 1 Bulan Penggantian",
      "Bebas Iklan di Semua Video & Musik",
      "Background Play & Download Offline",
      "Hubungi CS WhatsApp jika ingin PO Restock"
    ],
    durations: [
      { id: "1m", name: "1 Bulan", price: 6000, warranty: "1 Bulan", tag: "Stok Kosong", outOfStock: true }
    ]
  },
  {
    id: "capcut-pro",
    name: "CapCut Pro Video Editor",
    category: "produktivitas",
    icon: "fa-solid fa-scissors",
    iconColor: "#14b8a6",
    image: "capcut.png",
    stock: 10,
    warranty: "7 Hari / 1 Bulan",
    badge: "Privat 7H & 1B",
    badgeClass: "badge-bestseller",
    isFlashSale: false,
    oldPrice: 35000,
    currentPrice: 10000,
    priceNote: "Mulai Rp 10.000 (7 Hari & 1 Bulan Privat)",
    features: [
      "Pilihan: 7 Hari Privat (Rp 10.000) & 1 Bulan Privat (Rp 20.000)",
      "Akun Privat 100% (Bukan Sharing, Lebih Aman & Stabil)",
      "Garansi: Penuh Sesuai Durasi Paket (7 Hari / 1 Bulan)",
      "Semua Efek, Font & Transisi VIP Terbuka",
      "Auto Caption ID, Bebas Watermark & Ekspor 4K 60fps"
    ],
    durations: [
      { id: "7d-privat", name: "7 Hari Privat", price: 10000, warranty: "7 Hari", tag: "Akun Privat" },
      { id: "1m-privat", name: "1 Bulan Privat", price: 20000, warranty: "1 Bulan", tag: "Akun Privat" }
    ]
  },
  {
    id: "gemini-advanced",
    name: "Gemini Pro (Google AI)",
    category: "ai",
    icon: "fa-solid fa-wand-magic-sparkles",
    iconColor: "#38bdf8",
    image: "gemini.png",
    stock: 20,
    warranty: "1 Bulan / 3 Bulan / 1 Tahun",
    badge: "Version 4 Argon & Student",
    badgeClass: "badge-flash",
    isFlashSale: true,
    oldPrice: 20000,
    currentPrice: 7000,
    priceNote: "Mulai Rp 7.000 (Student & Version 4 Argon)",
    features: [
      "Pilihan: Version Student & Version 4 Argon (AI Canggih)",
      "1 Bulan Student: Rp 7.000 | 1 Thn Student Pro: Rp 50.000",
      "1 Bulan Version 4 Argon: Rp 8.000 | 3 Bulan: Rp 45.000",
      "Akses Model Gemini 1.5 Pro, Ultra & AI Canggih",
      "Penyimpanan Cloud Google One 2TB & Riset Cepat",
      "Garansi Penuh Sesuai Pilihan Durasi Paket"
    ],
    durations: [
      { id: "1m-student", name: "1 Bulan (Version Student)", price: 7000, warranty: "1 Bulan", tag: "Student Rp 7.000" },
      { id: "1m-argon", name: "1 Bulan (Version 4 Argon AI Canggih)", price: 8000, warranty: "1 Bulan", tag: "V4 Argon Rp 8.000" },
      { id: "3m-argon", name: "3 Bulan (Version 4 Argon)", price: 45000, warranty: "3 Bulan", tag: "V4 Argon Rp 45.000" },
      { id: "1y-student-pro", name: "1 Tahun (Gemini Student Pro)", price: 50000, warranty: "1 Tahun", tag: "Student Pro 1 Thn" }
    ]
  },
  {
    id: "alight-motion",
    name: "Alight Motion Pro",
    category: "produktivitas",
    icon: "fa-solid fa-play",
    iconColor: "#10b981",
    image: "alightmotion.png",
    stock: 10,
    warranty: "1 Bulan / 1 Tahun",
    badge: "1 Bln & 1 Thn",
    badgeClass: "badge-bestseller",
    isFlashSale: false,
    oldPrice: 15000,
    currentPrice: 3000,
    features: [
      "Pilihan Durasi: 1 Bulan & 1 Tahun",
      "Garansi: Sesuai Durasi Paket",
      "Bebas Watermark & Preset XML Support",
      "Semua Efek, Font & Transisi Terbuka",
      "Ekspor Kualitas Full HD / 4K Lancar"
    ],
    durations: [
      { id: "1m", name: "1 Bulan", price: 3000, warranty: "1 Bulan", tag: "Hemat" },
      { id: "1y", name: "1 Tahun", price: 12000, warranty: "1 Tahun", tag: "Best Deal" }
    ]
  },
  {
    id: "netflix-4k",
    name: "Netflix Premium 4K UHD",
    category: "streaming",
    icon: "fa-solid fa-film",
    iconColor: "#f43f5e",
    image: "netflix.png",
    stock: 15,
    warranty: "1 Bulan",
    badge: "Via Profil",
    badgeClass: "badge-bestseller",
    isFlashSale: true,
    oldPrice: 45000,
    currentPrice: 30000,
    features: [
      "Durasi: 1 Bulan (Via Profil)",
      "Garansi: 1 Bulan Penuh Anti On-Hold",
      "1 User 1 Profil Sendiri (Bisa Pasang PIN)",
      "Kualitas Ultra HD 4K + HDR Resmi",
      "Bisa Nonton di HP, Laptop, Tablet & TV"
    ],
    durations: [
      { id: "1m-profile", name: "1 Bulan (Via Profil)", price: 30000, warranty: "1 Bulan", tag: "1 User 1 Profil" }
    ]
  },
  {
    id: "viu-prem",
    name: "VIU Premium",
    category: "streaming",
    icon: "fa-solid fa-video",
    iconColor: "#eab308",
    image: "viu.png",
    stock: 2000,
    warranty: "1 Bulan",
    badge: "Ready 2000+",
    badgeClass: "badge-bestseller",
    isFlashSale: false,
    oldPrice: 10000,
    currentPrice: 3000,
    features: [
      "Durasi: 1 Bulan Penuh",
      "Garansi: 1 Bulan Penggantian Penuh",
      "Nonton Drama Korea, Anime & Asia Lengkap",
      "Bebas Iklan & Subtitle Indonesia Resmi",
      "Kualitas Jernih Full HD di Semua Perangkat"
    ],
    durations: [
      { id: "1m", name: "1 Bulan", price: 3000, warranty: "1 Bulan", tag: "Populer" }
    ]
  },
  {
    id: "bstation-prem",
    name: "Bstation (Bilibili Premium)",
    category: "streaming",
    icon: "fa-solid fa-tv",
    iconColor: "#0284c7",
    image: "bstation.png",
    stock: 0,
    outOfStock: true,
    warranty: "Habis / Stok Kosong",
    badge: "Stok Kosong",
    badgeClass: "badge-sealed",
    isFlashSale: false,
    oldPrice: 15000,
    currentPrice: 7000,
    priceNote: "Habis / Stok Kosong",
    features: [
      "Keterangan: Habis / Stok Kosong",
      "Pilihan: 1 Bulan Sharing & 1 Bulan Privat",
      "Garansi: 1 Bulan Penggantian Penuh",
      "Nonton Anime Kualitas 1080p / 4K UHD",
      "Bebas Iklan & Download Video Offline",
      "Hubungi CS WhatsApp jika ingin PO Restock"
    ],
    durations: [
      { id: "1m-sharing", name: "1 Bulan Sharing", price: 7000, warranty: "1 Bulan", tag: "Stok Kosong", outOfStock: true },
      { id: "1m-privat", name: "1 Bulan Privat", price: 10000, warranty: "1 Bulan", tag: "Stok Kosong", outOfStock: true }
    ]
  },
  {
    id: "grok-ai",
    name: "Grok AI (xAI Premium)",
    category: "ai",
    icon: "fa-solid fa-lock",
    iconColor: "#f59e0b",
    image: null,
    stock: 0,
    isUnreleased: true,
    warranty: "Belum Dirilis",
    badge: "Segel: Belum Dirilis",
    badgeClass: "badge-sealed",
    isFlashSale: false,
    oldPrice: null,
    currentPrice: 0,
    priceNote: "Segel Belum Dirilis",
    features: [
      "Tanda Segel: Belum Dirilis Resmi",
      "Model AI Generasi Terbaru xAI Elon Musk",
      "Real-time Knowledge Update dari X / Twitter",
      "Mode Fun & Uncensored Jawaban Cerdas",
      "Nantikan Jadwal Perilisan Resmi di ChaizStore"
    ],
    durations: [
      { id: "unreleased", name: "Segel Belum Dirilis", price: 0, warranty: "-", tag: "Segel", outOfStock: true }
    ]
  },
  {
    id: "duolingo-plus",
    name: "Duolingo Super (Plus)",
    category: "produktivitas",
    icon: "fa-solid fa-feather-pointed",
    iconColor: "#58cc02",
    image: "duolingo.png",
    stock: 10,
    warranty: "1 Bulan / 12 Bulan",
    badge: "Edukasi",
    badgeClass: "badge-bestseller",
    isFlashSale: false,
    oldPrice: 25000,
    currentPrice: 10000,
    features: [
      "Pilihan: 1 Bulan & 12 Bulan Link Redeem",
      "Garansi: Sesuai Durasi Paket",
      "Nyawa Tanpa Batas (Unlimited Hearts)",
      "Bebas Gangguan Iklan Selama Belajar Bahasa",
      "Latihan Personalisasi & Review Kesalahan"
    ],
    durations: [
      { id: "1m", name: "1 Bulan Super", price: 10000, warranty: "1 Bulan", tag: "Hemat" },
      { id: "12m-redeem", name: "12 Bulan (Link Redeem)", price: 19000, warranty: "12 Bulan", tag: "Best Deal" }
    ]
  }
];
