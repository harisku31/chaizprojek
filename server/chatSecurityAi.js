// ===================================================================
// CHAIZSTORE AI CHAT SECURITY GUARD
// Memblokir permintaan/pemberian WhatsApp, Nomor HP, Instagram,
// TikTok, & sosmed lain serta ejaan/fragmentasi multi-pesan (misal: "0" lalu "8").
// Tetap mengizinkan transaksi sah: email akun, password, PIN, link undangan (Canva/Netflix/dll).
// ===================================================================

const DIGIT_WORDS_MAP = {
  kosong: '0',
  nol: '0',
  zero: '0',
  o: '0',
  satu: '1',
  siji: '1',
  one: '1',
  dua: '2',
  loro: '2',
  two: '2',
  tiga: '3',
  telu: '3',
  three: '3',
  empat: '4',
  papat: '4',
  four: '4',
  lima: '5',
  limo: '5',
  five: '5',
  enam: '6',
  nem: '6',
  six: '6',
  tujuh: '7',
  pitu: '7',
  seven: '7',
  delapan: '8',
  lapan: '8',
  wolu: '8',
  eight: '8',
  sembilan: '9',
  songo: '9',
  nine: '9'
};

const STRICT_DIGIT_WORDS = {
  kosong: '0',
  nol: '0',
  zero: '0',
  satu: '1',
  siji: '1',
  one: '1',
  dua: '2',
  loro: '2',
  two: '2',
  tiga: '3',
  telu: '3',
  three: '3',
  empat: '4',
  papat: '4',
  four: '4',
  lima: '5',
  limo: '5',
  five: '5',
  enam: '6',
  nem: '6',
  six: '6',
  tujuh: '7',
  pitu: '7',
  seven: '7',
  delapan: '8',
  lapan: '8',
  wolu: '8',
  eight: '8',
  sembilan: '9',
  songo: '9',
  nine: '9'
};

const BLOCKED_SOSMED_DOMAINS = [
  'wa.me',
  'api.whatsapp.com',
  'chat.whatsapp.com',
  'whatsapp.com',
  't.me',
  'telegram.me',
  'telegram.org',
  'instagram.com',
  'instagr.am',
  'ig.me',
  'tiktok.com',
  'vt.tiktok.com',
  'vm.tiktok.com',
  'facebook.com',
  'fb.com',
  'fb.me',
  'm.me',
  'messenger.com',
  'line.me',
  'discord.gg',
  'discord.com/invite',
  'discordapp.com',
  'twitter.com',
  'x.com/',
  'snapchat.com',
  'threads.net'
];

// Kata kunci terlarang saat dieja 1 persatu lintas pesan
const SPELLED_FORBIDDEN_WORDS = [
  { word: 'whatsapp', label: 'WhatsApp', category: 'whatsapp' },
  { word: 'whatsap', label: 'WhatsApp', category: 'whatsapp' },
  { word: 'watsap', label: 'WhatsApp', category: 'whatsapp' },
  { word: 'whatsup', label: 'WhatsApp', category: 'whatsapp' },
  { word: 'nowa', label: 'nomor WhatsApp', category: 'whatsapp' },
  { word: 'nohp', label: 'nomor HP', category: 'phone' },
  { word: 'nomorwa', label: 'nomor WhatsApp', category: 'whatsapp' },
  { word: 'nomorhp', label: 'nomor HP', category: 'phone' },
  { word: 'instagram', label: 'Instagram', category: 'instagram' },
  { word: 'insta', label: 'Instagram', category: 'instagram' },
  { word: 'tiktok', label: 'TikTok', category: 'tiktok' },
  { word: 'telegram', label: 'Telegram', category: 'sosmed' },
  { word: 'tele', label: 'Telegram', category: 'sosmed' },
  { word: 'facebook', label: 'Facebook', category: 'sosmed' },
  { word: 'discord', label: 'Discord', category: 'sosmed' },
  { word: 'snapchat', label: 'Snapchat', category: 'sosmed' },
  { word: 'twitter', label: 'Twitter', category: 'sosmed' },
  { word: 'japri', label: 'chat luar (japri)', category: 'off_platform' },
  // 2-huruf hanya dicek saat dieja terpisah per 1 huruf (misal "w" lalu "a")
  { word: 'wa', label: 'WhatsApp', category: 'whatsapp', onlySingleCharSpell: true },
  { word: 'ig', label: 'Instagram', category: 'instagram', onlySingleCharSpell: true },
  { word: 'tt', label: 'TikTok', category: 'tiktok', onlySingleCharSpell: true },
  { word: 'fb', label: 'Facebook', category: 'sosmed', onlySingleCharSpell: true },
  { word: 'dc', label: 'Discord', category: 'sosmed', onlySingleCharSpell: true }
];

function stripZeroWidth(str) {
  return String(str || '').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '');
}

/**
 * Hapus URL sah (non-sosmed), email akun, dan kode pesanan (#TRX-...)
 * agar transaksi pengiriman email, password, redeem code, & link undangan (Canva/Spotify/Netflix/dll)
 * TIDAK pernah terkena false positive.
 */
function stripSafeTransactionEntities(text) {
  let out = stripZeroWidth(text);
  // 1. Cek domain sosmed dulu di fungsi terpisah; di sini hapus email & order ID & URL umum
  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, ' [EMAIL] ');
  out = out.replace(/#?(?:TRX|CHZ|DEP|WD|SALE)-[A-Z0-9-]+/gi, ' [ORDERID] ');
  out = out.replace(/https?:\/\/[^\s]+/gi, (match) => {
    const low = match.toLowerCase();
    if (BLOCKED_SOSMED_DOMAINS.some((d) => low.includes(d))) {
      return match;
    }
    return ' [INVITELINK] ';
  });
  return out;
}

function normalizeLeet(str) {
  return str
    .toLowerCase()
    .replace(/4/g, 'a')
    .replace(/3/g, 'e')
    .replace(/1/g, 'i')
    .replace(/0/g, 'o')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/[@]/g, 'a');
}

/**
 * Ekstrak digit murni atau kata-kata angka Indonesia dari 1 pesan yang pendek/fragmented.
 * Contoh: "0" -> "0", "kosong" -> "0", "delapan" -> "8", "08" -> "08", "0 8 1" -> "081".
 */
function extractPureDigitChunk(rawMsg) {
  const clean = stripZeroWidth(rawMsg).trim().toLowerCase();
  if (!clean) return null;

  // Jangan anggap harga Rupiah / email / URL sebagai potongan nomor HP
  if (clean.includes('@') || clean.includes('http://') || clean.includes('https://') || /\brp\b/i.test(clean)) {
    return null;
  }

  // Case A: murni digit + spasi/titik/dash/koma/simbol pemisah pendek (maks 6 digit per fragmen)
  if (/^[\d\s.\-_,/+()]{1,12}$/.test(clean)) {
    const digits = clean.replace(/\D/g, '');
    if (digits.length >= 1 && digits.length <= 6) {
      return digits;
    }
  }

  // Case B: huruf 'o' tunggal bisa dipakai menggantikan '0' saat mengeja nomor
  if (clean === 'o' || clean === 'oo') {
    return '0'.repeat(clean.length);
  }

  // Case C: kata angka Indonesia (contoh: "kosong", "delapan", "kosong delapan satu")
  const words = clean.split(/[\s.\-_,/]+/).filter(Boolean);
  if (words.length >= 1 && words.length <= 6) {
    let mapped = '';
    for (const w of words) {
      if (STRICT_DIGIT_WORDS[w] !== undefined) {
        mapped += STRICT_DIGIT_WORDS[w];
      } else {
        return null;
      }
    }
    if (mapped.length > 0) return mapped;
  }

  return null;
}

/**
 * Ekstrak fragmen huruf pendek (untuk mendeteksi ejaan "w" + "a", "i" + "g", "t"+"i"+"k"+"t"+"o"+"k")
 */
function extractPureAlphaChunk(rawMsg) {
  const clean = stripZeroWidth(rawMsg).trim().toLowerCase();
  if (!clean) return null;
  if (clean.includes('@') || clean.includes('http')) return null;
  const alphaOnly = clean.replace(/[^a-z]/g, '');
  if (/^[a-z\s.\-_,/]{1,6}$/.test(clean) && alphaOnly.length >= 1 && alphaOnly.length <= 3) {
    return alphaOnly;
  }
  return null;
}

/**
 * Deteksi angka telepon / WhatsApp di dalam 1 pesan tunggal (termasuk spasi/titik/kata angka).
 */
function detectPhoneInSingleMessage(rawText) {
  const safe = stripSafeTransactionEntities(rawText);
  const low = safe.toLowerCase();

  // 1. Cek pola nomor HP Indonesia langsung (dengan atau tanpa pemisah spasi/titik/dash)
  // Contoh: 08123456789, 0812-3456-7890, +62 812 3456 7890, 0 8 1 2 3 4 5 6 7 8
  const phoneRegex = /(?<!\d)(?:\+?62[\s.\-()]*8|0[\s.\-()]*8)(?:[\s.\-()]*\d){5,12}(?!\d)/;
  if (phoneRegex.test(low)) {
    return { matched: true, reason: 'Terdeteksi nomor WhatsApp / telepon dalam pesan.' };
  }

  // 2. Cek obfuscation huruf O/I/L pada nomor HP: "o8i2...", "08l2..."
  const numNorm = low
    .replace(/\b(kosong|nol|zero)\b/g, '0')
    .replace(/\b(satu|one)\b/g, '1')
    .replace(/\b(dua|two)\b/g, '2')
    .replace(/\b(tiga|three)\b/g, '3')
    .replace(/\b(empat|four)\b/g, '4')
    .replace(/\b(lima|five)\b/g, '5')
    .replace(/\b(enam|six)\b/g, '6')
    .replace(/\b(tujuh|seven)\b/g, '7')
    .replace(/\b(delapan|lapan|eight)\b/g, '8')
    .replace(/\b(sembilan|nine)\b/g, '9');

  const compactDigits = numNorm.replace(/[\s.\-_,/()]+/g, '');
  if (/(?:\+?628|08)\d{5,12}/.test(compactDigits)) {
    return { matched: true, reason: 'Terdeteksi nomor WhatsApp / telepon yang disamarkan (ejaan kata angka atau spasi).' };
  }

  // Cek ejaan huruf pengganti angka (misal: o812345678)
  const wordTokens = low.split(/\s+/);
  for (const tok of wordTokens) {
    if (tok.length >= 8 && tok.length <= 15 && !tok.includes('[')) {
      const converted = tok
        .replace(/[oO]/g, '0')
        .replace(/[iIlL]/g, '1')
        .replace(/[sS]/g, '5')
        .replace(/[bB]/g, '8');
      if (/^(?:\+?628|08)\d{6,12}$/.test(converted)) {
        return { matched: true, reason: 'Terdeteksi nomor WhatsApp / HP yang disamarkan dengan huruf.' };
      }
    }
  }

  // Cek urutan >= 4 kata angka Indonesia dalam 1 pesan (misal: "kosong delapan satu dua tiga")
  const rawWords = low.split(/[\s.\-_,/]+/).filter(Boolean);
  let digitWordRun = '';
  for (const w of rawWords) {
    if (DIGIT_WORDS_MAP[w] !== undefined && w !== 'o') {
      digitWordRun += DIGIT_WORDS_MAP[w];
      if (digitWordRun.startsWith('08') && digitWordRun.length >= 3) {
        return { matched: true, reason: 'Terdeteksi upaya menyebutkan nomor WhatsApp dengan ejaan huruf.' };
      }
      if (digitWordRun.startsWith('628') && digitWordRun.length >= 4) {
        return { matched: true, reason: 'Terdeteksi upaya menyebutkan nomor WhatsApp dengan ejaan huruf.' };
      }
    } else if (w === 'o' && digitWordRun === '') {
      digitWordRun = '0';
    } else {
      digitWordRun = '';
    }
  }

  return { matched: false };
}

/**
 * Deteksi kontak / permintaan sosmed di 1 pesan tunggal.
 */
function detectSosmedInSingleMessage(rawText) {
  const fullLow = stripZeroWidth(rawText).toLowerCase();

  // 1. Cek domain / link sosmed langsung
  for (const domain of BLOCKED_SOSMED_DOMAINS) {
    if (fullLow.includes(domain)) {
      return {
        blocked: true,
        category: 'sosmed_link',
        reason: `Link media sosial / chat luar (${domain}) tidak diizinkan demi keamanan transaksi.`
      };
    }
  }

  const safe = stripSafeTransactionEntities(rawText);
  const low = safe.toLowerCase();
  const compactAlpha = normalizeLeet(low.replace(/[^a-zA-Z0-9]/g, ''));

  // 2. Kata kunci WhatsApp langsung / disamarkan (w.a, w-a, w_a, whatsap, watsap)
  if (
    /\b(?:whatsapp|whatsap|watsap|whatsup|wasap|wa\.?me|no\.?\s*wa|nomor\s*wa|chat\s*wa|minta\s*wa|bagi\s*wa|kirim\s*wa|pindah\s*wa|lewat\s*wa|via\s*wa|di\s*wa|ke\s*wa|wa\s*(?:aku|ku|saya|gw|gue|kamu|mu|anda|aja|dong|min|kak|bang|bos))\b/i.test(low) ||
    /\bw[\s.\-_*/]+a\b/i.test(low) ||
    /\b(?:no|nomor|minta|chat|pindah|kirim|bagi|hubungi)\s*(?:hp|telp|telepon|kontak|wa|w\.a)\b/i.test(low) ||
    compactAlpha.includes('whatsapp') ||
    compactAlpha.includes('whatsap') ||
    compactAlpha.includes('watsap') ||
    compactAlpha.includes('mintawa') ||
    compactAlpha.includes('nomorwa') ||
    compactAlpha.includes('chatwa') ||
    compactAlpha.includes('pindahwa')
  ) {
    return {
      blocked: true,
      category: 'whatsapp',
      reason: 'Security AI memblokir permintaan atau pemberian kontak WhatsApp. Lakukan seluruh komunikasi di dalam ChatMe ChaizStore.'
    };
  }

  // 3. Instagram (ig, insta, i.g, nama ig, minta ig, dm ig, follow ig)
  if (
    /\b(?:instagram|insta|instag|dm\s*ig|follow\s*ig|minta\s*ig|bagi\s*ig|nama\s*ig|akun\s*ig|id\s*ig|ig\s*(?:aku|ku|saya|gw|gue|kamu|mu|nya|aja|dong))\b/i.test(low) ||
    /\bi[\s.\-_*/]+g\b/i.test(low) ||
    compactAlpha.includes('instagram') ||
    compactAlpha.includes('mintaig') ||
    compactAlpha.includes('namaig') ||
    compactAlpha.includes('dmig')
  ) {
    return {
      blocked: true,
      category: 'instagram',
      reason: 'Security AI memblokir permintaan atau pemberian akun Instagram. Transaksi dan komunikasi wajib tetap di dalam ChaizStore.'
    };
  }

  // 4. TikTok (tiktok, tik tok, t.t, nama tiktok, minta tt, follow tiktok)
  if (
    /\b(?:tiktok|tik[\s.\-_]*tok|t1ktok|dm\s*tt|follow\s*tt|minta\s*tt|bagi\s*tt|nama\s*tt|akun\s*tt|id\s*tt|tt\s*(?:aku|ku|saya|gw|gue|kamu|mu|nya|aja|dong)|chat\s*tiktok)\b/i.test(low) ||
    /\bt[\s.\-_*/]+t\b/i.test(low) ||
    compactAlpha.includes('tiktok') ||
    compactAlpha.includes('mintatt') ||
    compactAlpha.includes('namatt')
  ) {
    return {
      blocked: true,
      category: 'tiktok',
      reason: 'Security AI memblokir permintaan atau pemberian akun TikTok. Gunakan ChatMe ChaizStore untuk komunikasi transaksi.'
    };
  }

  // 5. Sosmed & aplikasi chat lain (Telegram, Facebook, Discord, Line, Snapchat, Twitter, transaksi luar / japri)
  if (
    /\b(?:telegram|(?:chat|minta|bagi|kirim|pindah|lewat|via|di|ke)\s*(?:tele|fb|line|dc)|(?:tele|fb|line|dc)\s*(?:aku|ku|saya|gw|mu|nya|id|aja|dong)|t\.me|facebook|messenger|discord|id\s*line|snapchat|twitter|japri|chat\s*(?:di\s*)?luar|transaksi\s*(?:di\s*)?luar|transfer\s*langsung|tf\s*langsung|bayar\s*di\s*luar)\b/i.test(low) ||
    compactAlpha.includes('telegram') ||
    compactAlpha.includes('facebook') ||
    compactAlpha.includes('discord') ||
    compactAlpha.includes('snapchat') ||
    compactAlpha.includes('transaksiluar') ||
    compactAlpha.includes('chatdiluar') ||
    compactAlpha.includes('chattele') ||
    compactAlpha.includes('mintatele')
  ) {
    return {
      blocked: true,
      category: 'sosmed',
      reason: 'Security AI memblokir ajakan komunikasi/sosmed luar atau transaksi di luar sistem ChaizStore.'
    };
  }

  // 6. Deteksi singkat "wa" / "ig" / "tt" / "fb" / "dc" berdiri sendiri atau diikuti nama akun (@...)
  if (/^\s*(?:wa|w\.a|ig|i\.g|tt|t\.t|tele|fb|dc|japri|dm)\s*[:=\-]?\s*@?[a-z0-9._-]{0,24}\s*$/i.test(low)) {
    const firstTok = low.trim().split(/[\s:=\-]+/)[0];
    if (['wa', 'w.a', 'ig', 'i.g', 'tt', 't.t', 'tele', 'fb', 'dc', 'japri', 'dm'].includes(firstTok)) {
      return {
        blocked: true,
        category: 'sosmed_short',
        reason: 'Security AI memblokir penyebutan kontak WhatsApp / media sosial di dalam chat.'
      };
    }
  }

  return { blocked: false };
}

/**
 * Layer 1B: Deteksi ejaan multi-pesan ("0" lalu "8", "kosong" lalu "delapan", "w" lalu "a", dll).
 * Mengembalikan ID pesan sebelumnya yang harus otomatis DIHAPUS dari SQLite!
 */
function detectFragmentEvasion(newText, recentSenderMessages = []) {
  const windowMs = 15 * 60 * 1000; // 15 menit terakhir
  const nowMs = Date.now();
  const recent = (Array.isArray(recentSenderMessages) ? recentSenderMessages : [])
    .filter((m) => m && m.id && (!m.createdAtMs || nowMs - Number(m.createdAtMs) <= windowMs))
    .slice(-12);

  // --- A. DETEKSI EJAAN ANGKA / NOMOR HP ("0" -> "8" -> "1" -> "2" ...) ---
  const currentDigit = extractPureDigitChunk(newText);
  if (currentDigit !== null) {
    const trail = [];
    for (let i = recent.length - 1; i >= 0; i--) {
      const dc = extractPureDigitChunk(recent[i].message);
      if (dc !== null) {
        trail.unshift({ id: recent[i].id, digits: dc, raw: recent[i].message });
      } else {
        break;
      }
    }

    if (trail.length > 0) {
      const combinedDigits = trail.map((t) => t.digits).join('') + currentDigit;
      const deleteIds = trail.map((t) => t.id);

      // Kasus langsung seperti contoh user: pesan 1 "0", pesan 2 "8" (membentuk awalan "08")
      // atau "6" -> "2" -> "8" (membentuk awalan "628")
      if (combinedDigits.startsWith('08') || combinedDigits.includes('08') && combinedDigits.length >= 2) {
        if (trail.some((t) => t.digits.length <= 4) && currentDigit.length <= 6) {
          return {
            blocked: true,
            category: 'spelled_phone',
            reason: 'Security AI mendeteksi upaya mengeja nomor WhatsApp/HP satu per satu. Pesan sebelumnya telah dihapus otomatis.',
            deleteMessageIds: deleteIds
          };
        }
      }
      if (combinedDigits.startsWith('628') || (combinedDigits.includes('628') && combinedDigits.length >= 3)) {
        return {
          blocked: true,
          category: 'spelled_phone',
          reason: 'Security AI mendeteksi upaya mengeja nomor WhatsApp (+628) satu per satu. Pesan sebelumnya telah dihapus otomatis.',
          deleteMessageIds: deleteIds
        };
      }
      // 4+ fragmen angka berurutan yang panjangnya >= 6 digit (upaya mengeja nomor selain 08)
      if (trail.length >= 3 && combinedDigits.length >= 6) {
        return {
          blocked: true,
          category: 'spelled_phone',
          reason: 'Security AI memblokir pengiriman deretan angka terpisah satu per satu (terindikasi nomor telepon/kontak luar).',
          deleteMessageIds: deleteIds
        };
      }
    }
  }

  // --- B. DETEKSI EJAAN HURUF / SOSMED ("w" -> "a", "i" -> "g", "t"->"i"->"k"->"t"->"o"->"k") ---
  const currentAlpha = extractPureAlphaChunk(newText);
  if (currentAlpha !== null) {
    const trail = [];
    for (let i = recent.length - 1; i >= 0; i--) {
      const ac = extractPureAlphaChunk(recent[i].message);
      if (ac !== null) {
        trail.unshift({ id: recent[i].id, alpha: ac });
      } else {
        break;
      }
    }

    if (trail.length > 0) {
      const allParts = [...trail.map((t) => t.alpha), currentAlpha];
      const combinedAlpha = allParts.join('');
      const allSingleChars = allParts.every((p) => p.length === 1);

      for (const item of SPELLED_FORBIDDEN_WORDS) {
        if (item.onlySingleCharSpell && !allSingleChars) continue;
        if (combinedAlpha.endsWith(item.word) || combinedAlpha.includes(item.word)) {
          // Hanya hapus fragmen yang membentuk kata terlarang
          let acc = currentAlpha;
          const deleteIds = [];
          for (let i = trail.length - 1; i >= 0; i--) {
            acc = trail[i].alpha + acc;
            deleteIds.unshift(trail[i].id);
            if (acc.includes(item.word)) break;
          }
          return {
            blocked: true,
            category: `spelled_${item.category}`,
            reason: `Security AI mendeteksi upaya mengeja kata "${item.label}" satu per satu. Pesan sebelumnya telah dihapus otomatis.`,
            deleteMessageIds: deleteIds
          };
        }
      }
    }
  }

  // --- C. DETEKSI PERMINTAAN KONTAK TERPECAH 2 PESAN (misal: "minta" lalu "no", "chat" lalu "luar") ---
  const lowNew = stripZeroWidth(newText).trim().toLowerCase();
  const prevMsg = recent[recent.length - 1];
  if (prevMsg) {
    const combined2 = `${stripZeroWidth(prevMsg.message).trim().toLowerCase()} ${lowNew}`;
    if (
      /\b(?:minta|bagi|kirim|pindah|chat|hubungi)\s+(?:no\.?\s*wa|nomor\s*wa|wa|ig|insta|instagram|tt|tiktok|tele|telegram|fb|facebook|discord|nomor\s*hp|no\s*hp|di\s*luar)\b/i.test(
        combined2
      ) &&
      lowNew.length <= 16 &&
      !lowNew.includes('@') &&
      !lowNew.includes('http')
    ) {
      return {
        blocked: true,
        category: 'split_solicitation',
        reason: 'Security AI mendeteksi permintaan kontak WhatsApp/sosmed yang dipisah antar pesan. Pesan sebelumnya telah dihapus otomatis.',
        deleteMessageIds: [prevMsg.id]
      };
    }
  }

  return { blocked: false, deleteMessageIds: [] };
}

/**
 * Apakah pesan tampak ambigu sehingga layak diperiksa oleh Gemini AI Semantic Layer?
 * Menghemat latensi agar pesan transaksi normal (email akun, password, PIN, link undangan) langsung lolos 0ms.
 */
function shouldRunLlmSecurityCheck(text) {
  const safe = stripSafeTransactionEntities(text);
  const low = safe.toLowerCase();
  if (!low || low.length < 4) return false;
  // Jangan panggil LLM untuk pengiriman akun murni (email + pass + pin + link undangan)
  const stripped = low.replace(/\[(email|orderid|invitelink)\]/g, '').trim();
  if (!stripped) return false;
  return /\b(kontak|hubungi|nomor|nomer|sosmed|sosial|medsos|akun\s+pribadi|chat\s+lain|aplikasi\s+lain|sebelah|hijau|ijo|burung|hitam|merah|username\s+luar|add\s+aku|follow|dm|inbox|lanjut\s+di|pindah\s+di|eja|huruf|angka|delapan|kosong|nol)\b/i.test(
    low
  );
}

/**
 * Layer 2: Gemini AI Semantic Check (opsional otomatis bila GEMINI_API_KEY tersedia di server .env).
 * Fail-open ke Layer 1 agar transaksi sah tidak pernah macet.
 */
async function runGeminiSecurityClassifier(text, recentMessages = []) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  if (!apiKey) return null;

  const recentSnippet = (Array.isArray(recentMessages) ? recentMessages : [])
    .slice(-6)
    .map((m) => `- ${String(m.message || '').slice(0, 120)}`)
    .join('\n');

  const prompt = `Kamu adalah AI Moderator Keamanan Chat marketplace ChaizStore.
Tugasmu HANYA mengklasifikasikan apakah pesan baru dari pengguna/seller melanggar aturan anti-kontak-luar.

WAJIB BLOKIR (blocked=true) jika:
- Meminta atau memberi WhatsApp (WA), nomor HP, Telegram, Instagram, TikTok, Facebook, Discord, Line, atau sosmed lain.
- Menyamarkan/mengeja nomor telepon atau nama aplikasi/sosmed dengan kata/simbol/kode (misal "aplikasi ijo", "kosong delapan", dsb).
- Mengajak pindah chat atau transaksi di luar ChaizStore.

WAJIB IZINKAN (blocked=false) jika:
- Transaksi sah seperti mengirim email akun login, password, PIN, Profile, redeem code, ID game + server.
- Mengirim link undangan layanan (Canva, Spotify, Netflix, YouTube, Disney+, Google Drive, Steam, dsb).
- Obrolan normal seputar produk, stok, harga, garansi, atau pesanan.

Pesan sebelumnya dari pengirim ini:
${recentSnippet || '(tidak ada)'}

Pesan baru yang akan dikirim:
"${String(text || '').slice(0, 500)}"

Jawab HANYA JSON valid tanpa markdown:
{"blocked": boolean, "reason": "alasan singkat bahasa Indonesia", "deletePrevCount": number}`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 256,
          responseMimeType: 'application/json'
        }
      }),
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) return null;
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const raw = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('') || parts?.[0]?.text || '';
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    if (typeof parsed.blocked !== 'boolean') return null;

    const delCount = Math.max(0, Math.min(6, Number(parsed.deletePrevCount) || 0));
    const deleteIds =
      parsed.blocked && delCount > 0
        ? (Array.isArray(recentMessages) ? recentMessages : []).slice(-delCount).map((m) => m.id).filter(Boolean)
        : [];

    return {
      blocked: parsed.blocked,
      category: 'ai_semantic',
      reason:
        parsed.reason ||
        'Security AI mendeteksi upaya meminta/membagikan kontak WhatsApp, sosmed, atau transaksi luar.',
      deleteMessageIds: deleteIds,
      detector: 'gemini_ai'
    };
  } catch {
    return null;
  }
}

/**
 * Fungsi utama Security AI:
 * Memeriksa pesan baru + histori pesan pengirim sebelumnya (untuk deteksi ejaan 1 per 1).
 */
export async function inspectChatMessageWithSecurityAi({
  message = '',
  senderRole = 'customer',
  recentSenderMessages = []
} = {}) {
  // Admin resmi tidak diblokir saat menyelesaikan komplain/garansi khusus
  if (senderRole === 'admin') {
    return { blocked: false, deleteMessageIds: [], detector: 'admin_bypass' };
  }

  const text = String(message || '').trim();
  if (!text) {
    return { blocked: false, deleteMessageIds: [], detector: 'empty' };
  }

  // Layer 1A: Cek Domain Sosmed & Konteks WA/IG/TikTok di pesan tunggal
  const sosmedCheck = detectSosmedInSingleMessage(text);
  if (sosmedCheck.blocked) {
    return { ...sosmedCheck, deleteMessageIds: [], detector: 'rule_ai' };
  }

  // Layer 1B: Cek nomor telepon / WA di pesan tunggal (mengabaikan email/orderId/invite link sah)
  const phoneCheck = detectPhoneInSingleMessage(text);
  if (phoneCheck.matched) {
    return {
      blocked: true,
      category: 'phone_number',
      reason: phoneCheck.reason,
      deleteMessageIds: [],
      detector: 'rule_ai'
    };
  }

  // Layer 1C: Cek ejaan / fragmentasi multi-pesan ("0" lalu "8", "w" lalu "a", dll)
  const fragCheck = detectFragmentEvasion(text, recentSenderMessages);
  if (fragCheck.blocked) {
    return { ...fragCheck, detector: 'fragment_ai' };
  }

  // Layer 2: Gemini AI Semantic Check untuk kalimat ambigu / kode terselubung
  if (shouldRunLlmSecurityCheck(text)) {
    const llmVerdict = await runGeminiSecurityClassifier(text, recentSenderMessages);
    if (llmVerdict && llmVerdict.blocked) {
      return llmVerdict;
    }
  }

  return { blocked: false, deleteMessageIds: [], detector: 'clean' };
}
