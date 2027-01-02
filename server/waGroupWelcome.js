// ===================================================================
// CHAIZSTORE WHATSAPP GROUP WELCOME BANNER + AI GREETING ENGINE
// Renders a high-res PNG welcome card on member join (Group Profile Header,
// Circular Member Photo, Name, Phone Number, WhatsApp ID) + @mention + AI text.
// ===================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { normalizeIndonesianWaPhone } from '../src/utils/format.js';
import { WA_AI_MODEL_CHAIN } from '../src/utils/waAiConfig.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

let cachedStoreLogoDataUrl = null;

function getStoreFallbackLogoDataUrl() {
  if (cachedStoreLogoDataUrl !== null) return cachedStoreLogoDataUrl;
  const candidates = [
    path.join(__dirname, '..', 'public', 'chaizz.png'),
    path.join(__dirname, '..', 'dist', 'chaizz.png'),
    path.join(__dirname, '..', 'chaizz.png')
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        cachedStoreLogoDataUrl = `data:image/png;base64,${fs.readFileSync(p).toString('base64')}`;
        return cachedStoreLogoDataUrl;
      }
    } catch (_) {}
  }
  cachedStoreLogoDataUrl = '';
  return '';
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clipText(str, maxLen = 40) {
  const clean = String(str ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '-';
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen - 1).trimEnd() + '…';
}

function getInitials(name = '') {
  const words = String(name || '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'WA';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

export function buildFallbackAvatarDataUrl(label = 'WA', gradStart = '#0284c7', gradEnd = '#10b981') {
  const initials = escapeXml(getInitials(label));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
    <defs>
      <linearGradient id="avBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${gradStart}"/>
        <stop offset="100%" stop-color="${gradEnd}"/>
      </linearGradient>
    </defs>
    <rect width="240" height="240" rx="120" fill="url(#avBg)"/>
    <circle cx="120" cy="120" r="108" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="4"/>
    <text x="120" y="138" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="84" font-weight="800" fill="#ffffff">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

export async function fetchImageUrlAsDataUrl(url = '') {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return '';
  try {
    const res = await fetch(cleanUrl, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return '';
    const rawType = String(res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const mime = rawType.startsWith('image/') ? rawType : 'image/jpeg';
    const arrBuf = await res.arrayBuffer();
    if (!arrBuf || arrBuf.byteLength === 0 || arrBuf.byteLength > 4 * 1024 * 1024) return '';
    return `data:${mime};base64,${Buffer.from(arrBuf).toString('base64')}`;
  } catch {
    return '';
  }
}

function formatReadableWaPhone(rawDigits = '') {
  const digits = String(rawDigits || '').replace(/\D/g, '');
  if (!digits) return '';
  const norm = normalizeIndonesianWaPhone(digits);
  if (norm.isValid) return norm.display08;
  return digits.length >= 7 ? `+${digits}` : '';
}

/**
 * Bangun markup SVG banner penyambutan member grup:
 * - Paling atas: Foto Profil + Nama Grup
 * - Tengah: Lingkaran bulat khusus Foto Profil member baru
 * - Bawah foto: Nama Profil WA -> Nomor Telepon -> ID WhatsApp
 */
export function buildGroupWelcomeBannerSvg({
  groupName = 'Grup ChaizStore',
  groupAvatarDataUrl = '',
  memberName = 'Member Baru',
  memberPhone = '-',
  memberId = '-',
  memberAvatarDataUrl = ''
} = {}) {
  const safeGroupName = clipText(groupName || 'Grup WhatsApp', 34);
  const safeMemberName = clipText(memberName || 'Member Baru', 28);
  const safePhone = clipText(memberPhone || 'Privasi Tersembunyi', 28);
  const safeId = clipText(memberId || '-', 42);

  const finalGroupImg =
    groupAvatarDataUrl ||
    getStoreFallbackLogoDataUrl() ||
    buildFallbackAvatarDataUrl(safeGroupName, '#0ea5e9', '#6366f1');
  const finalMemberImg =
    memberAvatarDataUrl ||
    buildFallbackAvatarDataUrl(safeMemberName, '#06b6d4', '#10b981');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="780" viewBox="0 0 1200 780">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050914"/>
      <stop offset="55%" stop-color="#0b1326"/>
      <stop offset="100%" stop-color="#091a24"/>
    </linearGradient>
    <radialGradient id="glowLeft" cx="15%" cy="18%" r="55%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowRight" cx="86%" cy="84%" r="55%">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="50%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
    <clipPath id="groupAvatarClip">
      <circle cx="144" cy="116" r="34"/>
    </clipPath>
    <clipPath id="memberAvatarClip">
      <circle cx="600" cy="296" r="98"/>
    </clipPath>
  </defs>

  <rect width="1200" height="780" fill="url(#bgGrad)"/>
  <rect width="1200" height="780" fill="url(#glowLeft)"/>
  <rect width="1200" height="780" fill="url(#glowRight)"/>

  <!-- Main Card -->
  <rect x="44" y="38" width="1112" height="704" rx="30" fill="#0b1222" fill-opacity="0.92" stroke="#334155" stroke-width="2"/>

  <!-- Top Header: Group Avatar + Group Name -->
  <rect x="82" y="64" width="1036" height="104" rx="24" fill="#111c33" stroke="#1e3a5f" stroke-width="2"/>
  <circle cx="144" cy="116" r="38" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
  <image href="${escapeXml(finalGroupImg)}" x="110" y="82" width="68" height="68" preserveAspectRatio="xMidYMid slice" clip-path="url(#groupAvatarClip)"/>

  <text x="200" y="99" font-family="'Segoe UI', Arial, sans-serif" font-size="13" font-weight="800" letter-spacing="1.6" fill="#38bdf8">PROFIL &amp; NAMA GRUP WHATSAPP</text>
  <text x="200" y="136" font-family="'Segoe UI', Arial, sans-serif" font-size="27" font-weight="800" fill="#ffffff">${escapeXml(safeGroupName)}</text>

  <rect x="838" y="92" width="252" height="46" rx="23" fill="#064e3b" stroke="#10b981" stroke-width="1.8"/>
  <text x="964" y="121" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="14" font-weight="800" letter-spacing="0.8" fill="#a7f3d0">SELAMAT DATANG MEMBER</text>

  <!-- Center Circular Member Photo Ring -->
  <circle cx="600" cy="296" r="118" fill="#38bdf8" fill-opacity="0.08"/>
  <circle cx="600" cy="296" r="108" fill="#070d1b" stroke="url(#ringGrad)" stroke-width="7"/>
  <image href="${escapeXml(finalMemberImg)}" x="502" y="198" width="196" height="196" preserveAspectRatio="xMidYMid slice" clip-path="url(#memberAvatarClip)"/>

  <!-- 1. Member WhatsApp Profile Name -->
  <text x="600" y="440" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="13" font-weight="800" letter-spacing="1.8" fill="#94a3b8">NAMA PROFIL WHATSAPP</text>
  <text x="600" y="486" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="38" font-weight="800" fill="#ffffff">${escapeXml(safeMemberName)}</text>

  <!-- 2. Member Phone Number -->
  <rect x="230" y="514" width="740" height="58" rx="16" fill="#0f1d35" stroke="#1e40af" stroke-width="1.6"/>
  <text x="600" y="551" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="22" font-weight="700" fill="#ffffff">
    <tspan fill="#38bdf8">No. Telepon: </tspan>${escapeXml(safePhone)}
  </text>

  <!-- 3. Member WhatsApp ID -->
  <rect x="230" y="586" width="740" height="56" rx="16" fill="#131b2e" stroke="#4c1d95" stroke-width="1.6"/>
  <text x="600" y="621" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="20" font-weight="700" fill="#e2e8f0">
    <tspan fill="#c4b5fd">ID Member: </tspan>${escapeXml(safeId)}
  </text>

  <!-- Footer -->
  <rect x="210" y="670" width="780" height="44" rx="22" fill="#0f172a" stroke="#1e293b" stroke-width="1.4"/>
  <text x="600" y="697" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-size="14" font-weight="700" fill="#94a3b8">Bot + AI ChaizStore 24 Jam  •  Semoga betah &amp; silakan perkenalkan diri ya Kak ✨</text>
</svg>`;
}

export function renderGroupWelcomeBannerPngBuffer(meta = {}) {
  const svg = buildGroupWelcomeBannerSvg(meta);
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: 'Segoe UI'
    }
  });
  return Buffer.from(resvg.render().asPng());
}

/**
 * Buat sambutan hangat AI Lite (dengan fallback natural jika API sibuk).
 */
export async function generateGroupWelcomeAiMessage({
  apiKey = '',
  groupName = 'Grup ChaizStore',
  memberName = 'Kakak'
} = {}) {
  const cleanName = clipText(memberName || 'Kakak', 40);
  const cleanGroup = clipText(groupName || 'grup ini', 60);
  const fallbackMsg = `Halo *${cleanName}*, senang sekali menyambut Kakak bergabung di grup *${cleanGroup}*! Yuk perkenalkan diri, betah-betah di sini ya, dan jangan sungkan untuk bertanya kalau butuh bantuan 😊🙏`;

  if (!apiKey) return fallbackMsg;

  const models = WA_AI_MODEL_CHAIN.slice(0, 2);
  for (const model of models) {
    try {
      const res = await fetch(
        `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'Kamu adalah Bot + AI penyambut ramah di grup WhatsApp. Buat pesan sambutan singkat (2 kalimat saja) dalam bahasa Indonesia yang sopan, hangat, dan akrab untuk member baru. JANGAN pakai salam pembuka "Selamat datang kak" karena baris pertama sudah menuliskannya, dan JANGAN menyertakan link atau markdown JSON.'
                }
              ]
            },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Member baru bernama "${cleanName}" baru saja bergabung ke grup "${cleanGroup}". Tulis 2 kalimat sambutan ramah.`
                  }
                ]
              }
            ],
            generationConfig: {
              temperature: 0.6,
              maxOutputTokens: 160
            }
          }),
          signal: AbortSignal.timeout(4500)
        }
      );
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts
        .filter((p) => !p.thought && p.text)
        .map((p) => p.text)
        .join(' ')
        .replace(/^selamat\s+datang\s+kak[^.!?\n]*[.!?\s]*/i, '')
        .trim();
      if (text && text.length >= 12) {
        return text;
      }
    } catch (_) {}
  }
  return fallbackMsg;
}

export function buildGroupWelcomeCaption({ mentionHandle = '', aiGreeting = '' } = {}) {
  const cleanHandle = String(mentionHandle || '').replace(/^@+/, '').trim();
  const greetLine = cleanHandle
    ? `Selamat datang kak @${cleanHandle} 🎉✨`
    : `Selamat datang kak! 🎉✨`;
  return aiGreeting ? `${greetLine}\n\n${aiGreeting}` : greetLine;
}

/**
 * Kumpulkan profil grup & member baru (nama WA, nomor HP, ID, dan foto profil)
 * dari Baileys socket dengan aman dan timeout singkat.
 */
export async function resolveGroupMemberWelcomeData({
  sock,
  groupJid,
  participant,
  contactCache = null,
  groupMetadataCache = null
} = {}) {
  const rawObj =
    participant && typeof participant === 'object'
      ? participant
      : { id: String(participant || '').trim() };

  const primaryJid = String(rawObj.id || rawObj.lid || rawObj.phoneNumber || '').trim();
  let pnJid = String(
    rawObj.phoneNumber ||
      (primaryJid.endsWith('@s.whatsapp.net') ? primaryJid : '')
  ).trim();
  const lidJid = String(
    rawObj.lid ||
      (primaryJid.endsWith('@lid') ? primaryJid : '')
  ).trim();

  if (!pnJid && primaryJid.endsWith('@lid') && sock?.signalRepository?.lidMapping?.getPNForLID) {
    try {
      const resolvedPn = await Promise.race([
        sock.signalRepository.lidMapping.getPNForLID(primaryJid),
        new Promise((resolve) => setTimeout(() => resolve(null), 1500))
      ]);
      if (resolvedPn && String(resolvedPn).includes('@')) {
        const userPart = String(resolvedPn).split(':')[0].split('@')[0];
        if (userPart) pnJid = `${userPart}@s.whatsapp.net`;
      }
    } catch (_) {}
  }

  let groupMeta = groupMetadataCache || null;
  if (!groupMeta && sock?.groupMetadata) {
    try {
      groupMeta = await Promise.race([
        sock.groupMetadata(groupJid),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000))
      ]);
    } catch (_) {}
  }

  const groupName = String(groupMeta?.subject || '').trim() || 'Grup ChaizStore';
  const metaParticipant = Array.isArray(groupMeta?.participants)
    ? groupMeta.participants.find(
        (p) =>
          p &&
          ((primaryJid && (p.id === primaryJid || p.lid === primaryJid)) ||
            (pnJid && (p.id === pnJid || p.phoneNumber === pnJid)) ||
            (lidJid && (p.id === lidJid || p.lid === lidJid)))
      )
    : null;

  if (!pnJid && metaParticipant?.phoneNumber) {
    pnJid = String(metaParticipant.phoneNumber).trim();
  }

  const cachedEntry =
    contactCache?.get?.(primaryJid) ||
    contactCache?.get?.(pnJid) ||
    contactCache?.get?.(lidJid) ||
    null;

  const pnDigits = pnJid.split(':')[0].split('@')[0].replace(/\D/g, '');
  const formattedPhone = formatReadableWaPhone(pnDigits) || 'Privasi WhatsApp';

  const cleanMemberId = (primaryJid || pnJid || lidJid).split(':')[0] || '-';
  const candidateName =
    String(
      rawObj.notify ||
        rawObj.name ||
        cachedEntry?.notify ||
        cachedEntry?.name ||
        cachedEntry?.verifiedName ||
        metaParticipant?.notify ||
        metaParticipant?.name ||
        metaParticipant?.verifiedName ||
        rawObj.username ||
        ''
    ).trim() ||
    (formattedPhone !== 'Privasi WhatsApp' ? formattedPhone : `Member ${cleanMemberId.split('@')[0].slice(-6)}`);

  const tryProfilePicDataUrl = async (jids = []) => {
    if (!sock?.profilePictureUrl) return '';
    const unique = [...new Set(jids.filter(Boolean))];
    for (const jid of unique) {
      for (const size of ['image', 'preview']) {
        try {
          const picUrl = await Promise.race([
            sock.profilePictureUrl(jid, size, 3500),
            new Promise((resolve) => setTimeout(() => resolve(null), 4000))
          ]);
          if (picUrl) {
            const dataUrl = await fetchImageUrlAsDataUrl(picUrl);
            if (dataUrl) return dataUrl;
          }
        } catch (_) {}
      }
    }
    return '';
  };

  const [groupAvatarDataUrl, memberAvatarDataUrl] = await Promise.all([
    tryProfilePicDataUrl([groupJid]),
    tryProfilePicDataUrl([primaryJid, pnJid, lidJid])
  ]);

  const mentionJid = primaryJid || pnJid || lidJid;
  const mentionHandle = mentionJid.split(':')[0].split('@')[0];

  return {
    groupJid,
    groupName,
    groupAvatarDataUrl,
    memberName: candidateName,
    memberPhone: formattedPhone,
    memberId: cleanMemberId,
    memberAvatarDataUrl,
    mentionJid,
    mentionHandle
  };
}
