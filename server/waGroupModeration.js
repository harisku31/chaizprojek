/**
 * Helper modul moderasi Grup WhatsApp ChaizStore:
 * 1. Auto-delete pesan yang mengandung link grup / channel WhatsApp (hapus untuk semua orang)
 * 2. Perintah Admin "kick" via reply pesan atau tag @member
 * 3. Perintah Admin "hapus" via reply pesan ("dihapus pesan oleh Admin")
 */

const DEFAULT_OWNER_IDS = ['6281809730331', '081809730331', '176317249105980'];

export const ALLOWED_BOT_GROUP_JIDS = new Set([
  '120363427892346963@g.us', // JB UMKM PROMOSI ChaizStore
  '120363425744429680@g.us', // ChaizStore Akun premium JB UMKM & Sponsored Bisnis
  '120363426452933539@g.us' // Grup Create Bot
]);

const ALLOWED_GROUP_SUBJECT_PATTERN = /\b(?:umkm|chaizstore|create)\b/i;

/**
 * Mengizinkan bot aktif HANYA di grup UMKM / ChaizStore / Create saja
 * (mengabaikan grup lain seperti sekolah/PPLG/pesanan secara total).
 */
export async function isAllowedBotGroup({ sock, groupJid, metadataCache = null } = {}) {
  const jid = String(groupJid || '').trim();
  if (!jid.endsWith('@g.us')) return false;
  if (ALLOWED_BOT_GROUP_JIDS.has(jid)) return true;

  let meta = metadataCache && typeof metadataCache.get === 'function' ? metadataCache.get(jid) : null;
  if (!meta && typeof sock?.groupMetadata === 'function') {
    try {
      meta = await Promise.race([
        sock.groupMetadata(jid),
        new Promise((resolve) => setTimeout(() => resolve(null), 3500))
      ]);
      if (meta && metadataCache && typeof metadataCache.set === 'function') {
        metadataCache.set(jid, meta);
      }
    } catch (_) {}
  }

  const subject = String(meta?.subject || '').trim();
  if (subject) {
    return ALLOWED_GROUP_SUBJECT_PATTERN.test(subject);
  }

  if (metadataCache && typeof metadataCache.size === 'number' && metadataCache.size > 0) {
    return false;
  }

  return typeof sock?.groupMetadata !== 'function';
}

function extractJidUser(jid) {
  return String(jid || '')
    .trim()
    .split(':')[0]
    .split('@')[0];
}

function extractDigits(jidOrPhone) {
  return extractJidUser(jidOrPhone).replace(/\D/g, '');
}

function normalizeWaPhoneDigits(raw) {
  const digits = extractDigits(raw);
  if (!digits) return '';
  if (digits.startsWith('08')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8') && digits.length >= 9 && digits.length <= 13) return `62${digits}`;
  return digits;
}

/**
 * Membangun himpunan identitas (user & nomor 62...) dari daftar JID/nomor kandidat
 * agar pencocokan PN (@s.whatsapp.net) dan LID (@lid) Baileys v7 selalu akurat.
 */
export function buildIdentitySet(candidates = []) {
  const ids = new Set();
  for (const item of candidates) {
    const rawUser = extractJidUser(item).toLowerCase();
    if (rawUser) ids.add(rawUser);
    const digits = extractDigits(item);
    if (digits) ids.add(digits);
    const norm = normalizeWaPhoneDigits(item);
    if (norm) ids.add(norm);
  }
  return ids;
}

function identitiesIntersect(setA, setB) {
  for (const val of setA) {
    if (setB.has(val)) return true;
  }
  return false;
}

/**
 * Mengurai wrapper pesan Baileys (ephemeralMessage, viewOnceMessage*, groupStatusMessage*,
 * deviceSentMessage, editedMessage, dll.) hingga ke konten pesan inti.
 */
export function unwrapBaileysMessageContent(rawMessage) {
  let current = rawMessage;
  let depth = 0;
  while (current && typeof current === 'object' && depth < 10) {
    depth += 1;
    if (current.groupStatusMessageV2?.message) {
      current = current.groupStatusMessageV2.message;
      continue;
    }
    if (current.groupStatusMessage?.message) {
      current = current.groupStatusMessage.message;
      continue;
    }
    if (current.ephemeralMessage?.message) {
      current = current.ephemeralMessage.message;
      continue;
    }
    if (current.viewOnceMessage?.message) {
      current = current.viewOnceMessage.message;
      continue;
    }
    if (current.viewOnceMessageV2?.message) {
      current = current.viewOnceMessageV2.message;
      continue;
    }
    if (current.viewOnceMessageV2Extension?.message) {
      current = current.viewOnceMessageV2Extension.message;
      continue;
    }
    if (current.deviceSentMessage?.message) {
      current = current.deviceSentMessage.message;
      continue;
    }
    if (current.documentWithCaptionMessage?.message) {
      current = current.documentWithCaptionMessage.message;
      continue;
    }
    if (current.botInvokeMessage?.message) {
      current = current.botInvokeMessage.message;
      continue;
    }
    if (current.associatedChildMessage?.message) {
      current = current.associatedChildMessage.message;
      continue;
    }
    if (current.pollCreationOptionImageMessage?.message) {
      current = current.pollCreationOptionImageMessage.message;
      continue;
    }
    if (current.audioStickerMessage?.message) {
      current = current.audioStickerMessage.message;
      continue;
    }
    if (current.editedMessage?.message?.protocolMessage?.editedMessage) {
      current = current.editedMessage.message.protocolMessage.editedMessage;
      continue;
    }
    if (current.editedMessage?.message) {
      current = current.editedMessage.message;
      continue;
    }
    break;
  }
  return current || null;
}

/**
 * Mengecek apakah pesan merupakan postingan Status / Story Grup WhatsApp.
 */
export function isGroupStatusPostMessage(msg) {
  return Boolean(
    msg?.isGroupStatus === true ||
      msg?.statusKind === 'group' ||
      msg?.message?.groupStatusMessageV2?.message ||
      msg?.message?.groupStatusMessage?.message
  );
}

export function extractIncomingContextInfo(msg) {
  const inner = unwrapBaileysMessageContent(msg?.message);
  if (!inner || typeof inner !== 'object') return null;

  const contentKeys = [
    'extendedTextMessage',
    'imageMessage',
    'videoMessage',
    'documentMessage',
    'audioMessage',
    'stickerMessage',
    'buttonsResponseMessage',
    'templateButtonReplyMessage',
    'listResponseMessage',
    'interactiveResponseMessage',
    'contactMessage',
    'contactsArrayMessage',
    'locationMessage'
  ];

  for (const key of contentKeys) {
    if (inner[key]?.contextInfo) {
      return inner[key].contextInfo;
    }
  }

  for (const val of Object.values(inner)) {
    if (val && typeof val === 'object' && val.contextInfo) {
      return val.contextInfo;
    }
  }

  return null;
}

export function extractMessageUrlText(msg, incomingText = '') {
  const inner = unwrapBaileysMessageContent(msg?.message);
  const parts = [String(incomingText || '')];
  const ext = inner?.extendedTextMessage;
  if (ext?.matchedText) parts.push(String(ext.matchedText));
  if (ext?.canonicalUrl) parts.push(String(ext.canonicalUrl));
  return parts.join(' ').trim();
}

/**
 * Mendeteksi tautan undangan grup / channel WhatsApp dalam pesan teks maupun URL preview,
 * termasuk penulisan typo slash tunggal seperti "https:/whatsap...".
 */
export function containsWhatsappGroupInviteLink(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return false;

  const patterns = [
    /(?:https?:\/+)?(?:[a-z0-9-]+\.)*chat\.whatsapp\.com(?:\/[^\s]*)?/i,
    /(?:https?:\/+)?(?:www\.)?whatsapp\.com\/channel(?:\/[^\s]*)?/i,
    /(?:https?:\/+)?wa\.me\/joinchat(?:\/[^\s]*)?/i,
    /https?:\/+(?:[a-z0-9.-]*\.)?whatsap+p?(?:\.[a-z]{2,})?(?:\/[^\s]*)?/i
  ];

  return patterns.some((re) => re.test(raw));
}

const SAFE_STORE_AND_COMMON_DOMAINS = [
  'chaizstore.online',
  'chaizstore.vercel.app',
  'wa.me',
  'whatsapp.com',
  'youtube.com',
  'youtu.be',
  'google.com',
  'drive.google.com',
  'docs.google.com',
  'canva.com',
  'capcut.com',
  'tiktok.com',
  'instagram.com',
  'facebook.com',
  'github.com',
  'roblox.com',
  'steampowered.com'
];

/**
 * Mengekstrak URL atau domain tautan dari pesan teks grup.
 */
export function extractCandidateUrls(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const matches = raw.match(
    /(?:https?:\/+[^\s]+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|xyz|top|vip|site|online|win|bet|casino|club|icu|fun|live|id|me|co|cc|gg|tv|info|biz|pro|store|shop|app|io|ly)(?:\/[^\s]*)?)/gi
  );
  return Array.isArray(matches) ? matches : [];
}

function isDomainSafeListed(urlStr = '') {
  const clean = String(urlStr || '').toLowerCase();
  return SAFE_STORE_AND_COMMON_DOMAINS.some((dom) => {
    const idx = clean.indexOf(dom);
    if (idx === -1) return false;
    const prev = idx === 0 ? '' : clean[idx - 1];
    return prev === '' || prev === '/' || prev === '.' || prev === ':';
  });
}

/**
 * Deteksi cepat pola link / promosi situs judi online (judol) yang sangat jelas
 * agar dapat langsung dihapus & pelakunya di-kick tanpa menunggu latensi jaringan.
 */
export function containsObviousJudolSpam(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return false;

  const urls = extractCandidateUrls(raw);
  const hasNonSafeUrl = urls.some((u) => !isDomainSafeListed(u));

  const explicitJudolDomainRe =
    /(?:https?:\/+|www\.|[a-z0-9-]+\.)[^\s]*(?:slot|gacor|judol|judi|togel|toto(?:4d)?|maxwin|casino|bet88|bola88|zeus88|pgsoft|pragmatic|scatter|mahjongways|rungkad|jackpot|sbobet|bandar|depo88|hoki88)[^\s]*/i;
  if (explicitJudolDomainRe.test(raw)) {
    return true;
  }

  const strongJudolPromoPhrases = [
    /\bslot\s*gacor\b/i,
    /\bmahjong\s*ways\b/i,
    /\bgates\s+of\s+olympus\b/i,
    /\bstarlight\s+princess\b/i,
    /\bscatter\s*(?:hitam|naga|emas|mahjong)\b/i,
    /\brtp\s*(?:live\s*)?slot\b/i,
    /\banti\s*rungkad\b/i,
    /\b(?:maxwin|jp\s*paus|slot\s*88|bandar\s*togel|casino\s*online)\b/i
  ];
  if (strongJudolPromoPhrases.some((re) => re.test(raw))) {
    return true;
  }

  if (
    hasNonSafeUrl &&
    /\b(?:judol|judi|mahjong|slot|gacor|togel|toto|casino|betting|bet|poker|domino|zeus|olympus|scatter|jackpot|depo|withdraw|wd|bonus\s*new\s*member)\b/i.test(
      raw
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Menentukan apakah pesan grup mengandung URL/tautan mencurigakan atau kata kunci abu-abu judol
 * yang perlu diperiksa lebih lanjut oleh AI (menghindari spam panggilan AI pada chat biasa).
 */
export function shouldInspectTextForJudolAi(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return false;
  if (containsObviousJudolSpam(raw)) return true;

  const urls = extractCandidateUrls(raw);
  if (urls.some((u) => !isDomainSafeListed(u))) {
    return true;
  }

  if (/\b(?:judol|judi(?:\s*online)?|mahjong|togel|slot|gacor|casino|sbobet|pragmatic|rungkad|jackpot|kakek\s*zeus)\b/i.test(raw)) {
    return true;
  }

  return false;
}

/**
 * Mengenali perintah moderasi grup dari Admin/Owner:
 * - Reply pesan dengan "hapus" / "del" / "delete" -> { type: 'delete' }
 * - Reply pesan dengan "kick" atau tag @target bersama "kick" -> { type: 'kick' }
 */
export function parseGroupModerationCommand(text = '', ctxInfo = null) {
  const clean = String(text || '')
    .replace(/\u200e|\u200f/g, '')
    .trim();
  if (!clean) return null;

  const hasQuotedMessage = Boolean(ctxInfo?.stanzaId);
  const hasMentionedUser = Array.isArray(ctxInfo?.mentionedJid) && ctxInfo.mentionedJid.length > 0;

  // Perintah hapus pesan (wajib reply pesan target)
  if (
    hasQuotedMessage &&
    /^[!/.]?(?:hapus(?:\s+pesan)?|del|delete)(?:\s+@[^\s]+)*$/i.test(clean)
  ) {
    return { type: 'delete' };
  }

  // Perintah kick member (via reply pesan target ATAU tag @member)
  const isKickStart = /^[!/.]?kick(?:\s+.*)?$/i.test(clean);
  const isMentionThenKick = /^(?:@\S+\s+)+[!/.]?kick(?:\s+@\S+)*$/i.test(clean);
  if ((isKickStart || isMentionThenKick) && (hasQuotedMessage || hasMentionedUser)) {
    return { type: 'kick' };
  }

  return null;
}

/**
 * Memeriksa status Admin pengirim dan Admin bot dari groupMetadata (mendukung PN & LID Baileys v7).
 */
export async function inspectGroupModerationPermissions({
  sock,
  groupJid,
  senderCandidates = [],
  fromMe = false,
  botCandidates = [],
  ownerCandidates = DEFAULT_OWNER_IDS
}) {
  const senderSet = buildIdentitySet(senderCandidates);
  const botSet = buildIdentitySet(botCandidates);
  const ownerSet = buildIdentitySet(ownerCandidates);

  const isOwner = Boolean(fromMe) || identitiesIntersect(senderSet, ownerSet) || identitiesIntersect(senderSet, botSet);

  let metadata = null;
  if (typeof sock?.groupMetadata === 'function' && groupJid) {
    try {
      metadata = await sock.groupMetadata(groupJid);
    } catch (_) {}
  }

  const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];

  const findParticipant = (targetSet) =>
    participants.find((p) => {
      const pSet = buildIdentitySet([p?.id, p?.jid, p?.phoneNumber, p?.lid]);
      return identitiesIntersect(targetSet, pSet);
    }) || null;

  const senderParticipant = findParticipant(senderSet);
  const botParticipant = findParticipant(botSet);

  const isSenderGroupAdmin = Boolean(
    senderParticipant && (senderParticipant.admin === 'admin' || senderParticipant.admin === 'superadmin')
  );
  const isBotGroupAdmin = Boolean(
    botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin')
  );

  return {
    authorized: isOwner || isSenderGroupAdmin,
    isOwner,
    isSenderGroupAdmin,
    botFoundInGroup: Boolean(botParticipant),
    isBotGroupAdmin,
    participants,
    groupSubject: String(metadata?.subject || '').trim()
  };
}

/**
 * Membentuk key Baileys untuk mencabut (revoke) pesan grup yang di-reply.
 */
export function buildQuotedDeleteKey({
  groupJid,
  ctxInfo,
  botCandidates = [],
  botSentMessageIds = null
}) {
  const stanzaId = String(ctxInfo?.stanzaId || '').trim();
  if (!groupJid || !stanzaId) return null;

  const botSet = buildIdentitySet(botCandidates);
  const quotedParticipant = String(ctxInfo?.participant || '').trim();
  const quotedSenderSet = buildIdentitySet([quotedParticipant]);

  const isQuotedFromBot = Boolean(
    (botSentMessageIds && typeof botSentMessageIds.has === 'function' && botSentMessageIds.has(stanzaId)) ||
      (quotedParticipant && identitiesIntersect(quotedSenderSet, botSet))
  );

  if (isQuotedFromBot) {
    return {
      remoteJid: groupJid,
      fromMe: true,
      id: stanzaId
    };
  }

  return {
    remoteJid: groupJid,
    fromMe: false,
    id: stanzaId,
    ...(quotedParticipant ? { participant: quotedParticipant } : {})
  };
}

/**
 * Menyelesaikan JID target kick dari daftar @mention atau reply pesan, sambil mencegah kick diri sendiri/bot.
 */
export function resolveKickTargets({
  ctxInfo,
  participants = [],
  botCandidates = [],
  senderCandidates = [],
  allowSelfKick = false
}) {
  const botSet = buildIdentitySet(botCandidates);
  const senderSet = buildIdentitySet(senderCandidates);

  const rawTargets = [];
  const skippedProtected = [];
  const mentioned = Array.isArray(ctxInfo?.mentionedJid) ? ctxInfo.mentionedJid : [];
  for (const jid of mentioned) {
    const clean = String(jid || '').trim();
    if (!clean) continue;
    const jidSet = buildIdentitySet([clean]);
    if (identitiesIntersect(jidSet, botSet)) {
      skippedProtected.push({ candidate: clean, reason: 'bot_self' });
      continue;
    }
    rawTargets.push(clean);
  }

  if (rawTargets.length === 0 && ctxInfo?.participant) {
    const replyParticipant = String(ctxInfo.participant).trim();
    if (replyParticipant) {
      rawTargets.push(replyParticipant);
    }
  }

  const resolvedTargets = [];
  const seenResolved = new Set();

  for (const candidate of rawTargets) {
    const candSet = buildIdentitySet([candidate]);
    if (identitiesIntersect(candSet, botSet)) {
      skippedProtected.push({ candidate, reason: 'bot_self' });
      continue;
    }
    if (!allowSelfKick && identitiesIntersect(candSet, senderSet)) {
      skippedProtected.push({ candidate, reason: 'sender_self' });
      continue;
    }

    const matchedParticipant = participants.find((p) => {
      const pSet = buildIdentitySet([p?.id, p?.jid, p?.phoneNumber, p?.lid]);
      return identitiesIntersect(candSet, pSet);
    });

    if (matchedParticipant?.admin === 'superadmin') {
      skippedProtected.push({ candidate: matchedParticipant.id || candidate, reason: 'superadmin' });
      continue;
    }

    const finalJid = String(matchedParticipant?.id || candidate).trim();
    if (finalJid && !seenResolved.has(finalJid)) {
      seenResolved.add(finalJid);
      resolvedTargets.push(finalJid);
    }
  }

  return { targets: resolvedTargets, skippedProtected };
}
