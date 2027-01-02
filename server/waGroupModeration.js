/**
 * Helper modul moderasi Grup WhatsApp ChaizStore:
 * 1. Auto-delete pesan yang mengandung link grup / channel WhatsApp (hapus untuk semua orang)
 * 2. Perintah Admin "kick" via reply pesan atau tag @member
 * 3. Perintah Admin "hapus" via reply pesan ("dihapus pesan oleh Admin")
 */

const DEFAULT_OWNER_IDS = ['6281809730331', '081809730331', '176317249105980'];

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
 * Mengurai wrapper pesan Baileys (ephemeralMessage, viewOnceMessage*, editedMessage, dll.)
 * lalu mengekstrak contextInfo (stanzaId, participant, mentionedJid) beserta URL preview.
 */
export function unwrapBaileysMessageContent(rawMessage) {
  let current = rawMessage;
  let depth = 0;
  while (current && typeof current === 'object' && depth < 6) {
    depth += 1;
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
    if (current.editedMessage?.message) {
      current = current.editedMessage.message;
      continue;
    }
    if (current.associatedChildMessage?.message) {
      current = current.associatedChildMessage.message;
      continue;
    }
    break;
  }
  return current || null;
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
