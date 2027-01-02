/**
 * Modul konversi Video WhatsApp menjadi Audio MP3 320kbps menggunakan ffmpeg-static.
 * Mendukung 3 pola penggunaan:
 * 1. Kirim video dengan caption ".audio"
 * 2. Reply pesan video dengan ".audio"
 * 3. Kirim video tanpa caption lalu kirim ".audio" tepat setelahnya (cache 5 menit)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpegStatic from 'ffmpeg-static';
import { downloadMediaMessage } from '@whiskeysockets/baileys';
import {
  unwrapBaileysMessageContent,
  extractIncomingContextInfo,
  buildIdentitySet
} from './waGroupModeration.js';

const execFileAsync = promisify(execFile);

const MAX_VIDEO_BYTES = 64 * 1024 * 1024; // 64 MB batas aman RAM & CPU
const MAX_INLINE_GEMINI_MEDIA_BYTES = 4 * 1024 * 1024; // >4MB diringkas otomatis via ffmpeg agar cepat & muat Gemini inlineData
const RECENT_VIDEO_TTL_MS = 5 * 60 * 1000;
const RECENT_VIDEO_MAX_ITEMS = 40;
const recentVideoByKey = new Map();
const recentVideoByMsgId = new Map();

function resolveFfmpegPath() {
  const custom = String(process.env.FFMPEG_PATH || '').trim();
  if (custom) return custom;
  return ffmpegStatic || 'ffmpeg';
}

function toNumberLength(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val && typeof val === 'object') {
    if (typeof val.toNumber === 'function') return val.toNumber();
    if (typeof val.low === 'number') return val.low;
  }
  const parsed = Number(val || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Mengekstrak metadata media foto/video dari pesan Baileys (termasuk ephemeral, viewOnce, dokumen).
 */
export function extractIncomingMediaMeta(rawMessage) {
  const inner = unwrapBaileysMessageContent(rawMessage);
  if (!inner || typeof inner !== 'object') return null;

  if (inner.imageMessage && typeof inner.imageMessage === 'object') {
    return {
      kind: 'image',
      mediaCategory: 'image',
      media: inner.imageMessage,
      mimetype: String(inner.imageMessage.mimetype || 'image/jpeg'),
      seconds: 0,
      fileLength: toNumberLength(inner.imageMessage.fileLength)
    };
  }
  if (inner.videoMessage && typeof inner.videoMessage === 'object') {
    return {
      kind: 'video',
      mediaCategory: 'video',
      media: inner.videoMessage,
      mimetype: String(inner.videoMessage.mimetype || 'video/mp4'),
      seconds: toNumberLength(inner.videoMessage.seconds),
      fileLength: toNumberLength(inner.videoMessage.fileLength)
    };
  }
  if (inner.ptvMessage && typeof inner.ptvMessage === 'object') {
    return {
      kind: 'ptv',
      mediaCategory: 'video',
      media: inner.ptvMessage,
      mimetype: String(inner.ptvMessage.mimetype || 'video/mp4'),
      seconds: toNumberLength(inner.ptvMessage.seconds),
      fileLength: toNumberLength(inner.ptvMessage.fileLength)
    };
  }
  const doc = inner.documentMessage;
  const docMime = String(doc?.mimetype || '').toLowerCase();
  if (doc && docMime.startsWith('video/')) {
    return {
      kind: 'document_video',
      mediaCategory: 'video',
      media: doc,
      mimetype: docMime || 'video/mp4',
      seconds: toNumberLength(doc.seconds),
      fileLength: toNumberLength(doc.fileLength)
    };
  }
  if (doc && docMime.startsWith('image/')) {
    return {
      kind: 'document_image',
      mediaCategory: 'image',
      media: doc,
      mimetype: docMime || 'image/jpeg',
      seconds: 0,
      fileLength: toNumberLength(doc.fileLength)
    };
  }
  return null;
}

/**
 * Mengekstrak metadata video jika pesan berisi videoMessage, ptvMessage, atau dokumen video/*.
 */
export function extractVideoMediaMeta(rawMessage) {
  const meta = extractIncomingMediaMeta(rawMessage);
  return meta?.mediaCategory === 'video' ? meta : null;
}

/**
 * Menyimpan referensi pesan video masuk terbaru agar urutan:
 * [kirim video] -> [kirim teks ".audio"] tetap berjalan mulus tanpa harus reply.
 */
export function rememberRecentVideoMessage({ remoteJid, senderCandidates = [], msg }) {
  if (!remoteJid || !msg?.message) return false;
  const meta = extractVideoMediaMeta(msg.message);
  if (!meta) return false;

  const now = Date.now();
  for (const [k, item] of recentVideoByKey.entries()) {
    if (now - item.ts > RECENT_VIDEO_TTL_MS) recentVideoByKey.delete(k);
  }
  while (recentVideoByKey.size >= RECENT_VIDEO_MAX_ITEMS) {
    const oldestKey = recentVideoByKey.keys().next().value;
    if (!oldestKey) break;
    recentVideoByKey.delete(oldestKey);
  }

  const record = { msg, meta, ts: now };
  const msgId = String(msg?.key?.id || '').trim();
  if (msgId) {
    recentVideoByMsgId.set(msgId, record);
    while (recentVideoByMsgId.size > RECENT_VIDEO_MAX_ITEMS) {
      const oldestMsgId = recentVideoByMsgId.keys().next().value;
      if (!oldestMsgId) break;
      recentVideoByMsgId.delete(oldestMsgId);
    }
  }
  recentVideoByKey.set(`chat:${remoteJid}`, record);
  const senderIds = buildIdentitySet(senderCandidates);
  for (const sid of senderIds) {
    recentVideoByKey.set(`sender:${remoteJid}:${sid}`, record);
  }
  return true;
}

export function findRecentVideoMessage({ remoteJid, senderCandidates = [] }) {
  if (!remoteJid) return null;
  const now = Date.now();
  const senderIds = buildIdentitySet(senderCandidates);

  for (const sid of senderIds) {
    const entry = recentVideoByKey.get(`sender:${remoteJid}:${sid}`);
    if (entry && now - entry.ts <= RECENT_VIDEO_TTL_MS) {
      return entry;
    }
  }
  const chatEntry = recentVideoByKey.get(`chat:${remoteJid}`);
  if (chatEntry && now - chatEntry.ts <= RECENT_VIDEO_TTL_MS) {
    return chatEntry;
  }
  return null;
}

export function clearRecentVideoCache() {
  recentVideoByKey.clear();
  recentVideoByMsgId.clear();
}

/**
 * Mengenali perintah konversi video ke MP3 (".audio", "/audio", ".mp3", "/mp3", dll.).
 */
export function parseVideoToAudioCommand(text = '', { hasDirectOrQuotedVideo = false } = {}) {
  const clean = String(text || '')
    .replace(/\u200e|\u200f/g, '')
    .trim();
  if (!clean) return false;

  if (hasDirectOrQuotedVideo) {
    return /^[!/.]?(?:audio|mp3|toaudio|tomp3)(?:\s+.*)?$/i.test(clean);
  }
  return /^[!/.](?:audio|mp3|toaudio|tomp3)$/i.test(clean);
}

/**
 * Menentukan apakah pesan saat ini meminta konversi video -> MP3 320kbps,
 * serta mengambil objek pesan video sumbernya.
 */
export function resolveVideoAudioTarget({ msg, remoteJid, senderCandidates = [], incomingText = '' }) {
  const directMeta = extractVideoMediaMeta(msg?.message);
  const ctxInfo = extractIncomingContextInfo(msg);
  const quotedMeta = ctxInfo?.quotedMessage ? extractVideoMediaMeta(ctxInfo.quotedMessage) : null;
  const cachedQuoted = ctxInfo?.stanzaId ? recentVideoByMsgId.get(String(ctxInfo.stanzaId).trim()) : null;
  const hasDirectOrQuoted = Boolean(directMeta || quotedMeta || cachedQuoted);

  if (!parseVideoToAudioCommand(incomingText, { hasDirectOrQuotedVideo: hasDirectOrQuoted })) {
    return null;
  }

  if (directMeta) {
    return {
      source: 'direct_caption',
      targetMsg: msg,
      meta: directMeta
    };
  }

  if (quotedMeta && ctxInfo?.quotedMessage) {
    const quotedHasDownloadPath = Boolean(quotedMeta.media?.url || quotedMeta.media?.directPath);
    if (!quotedHasDownloadPath && cachedQuoted?.msg) {
      return {
        source: 'quoted_reply_cached',
        targetMsg: cachedQuoted.msg,
        meta: cachedQuoted.meta
      };
    }
    return {
      source: 'quoted_reply',
      targetMsg: {
        key: {
          remoteJid,
          fromMe: false,
          id: ctxInfo.stanzaId || msg?.key?.id || `quoted_${Date.now()}`,
          ...(ctxInfo.participant ? { participant: ctxInfo.participant } : {})
        },
        message: ctxInfo.quotedMessage
      },
      meta: quotedMeta
    };
  }

  if (cachedQuoted?.msg) {
    return {
      source: 'quoted_reply_cached',
      targetMsg: cachedQuoted.msg,
      meta: cachedQuoted.meta
    };
  }

  const recent = findRecentVideoMessage({ remoteJid, senderCandidates });
  if (recent) {
    return {
      source: 'recent_follow_up',
      targetMsg: recent.msg,
      meta: recent.meta
    };
  }

  return {
    source: 'missing_video',
    targetMsg: null,
    meta: null
  };
}

function guessExtFromMimetype(mimetype = '') {
  const m = String(mimetype || '').toLowerCase();
  if (m.includes('webm')) return '.webm';
  if (m.includes('quicktime') || m.includes('mov')) return '.mov';
  if (m.includes('x-matroska') || m.includes('mkv')) return '.mkv';
  if (m.includes('3gpp')) return '.3gp';
  if (m.includes('avi')) return '.avi';
  return '.mp4';
}

function parseDurationSecondsFromFfmpegOutput(stderr = '') {
  const match = String(stderr || '').match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (!match) return 0;
  const hours = Number(match[1]) || 0;
  const mins = Number(match[2]) || 0;
  const secs = Number(match[3]) || 0;
  const total = Math.round(hours * 3600 + mins * 60 + secs);
  return Number.isFinite(total) && total > 0 ? total : 0;
}

/**
 * Mengonversi buffer video menjadi buffer MP3 CBR 320kbps menggunakan ffmpeg-static.
 */
export async function convertVideoBufferToMp3Buffer(
  videoBuffer,
  { mimetype = 'video/mp4', ffmpegPath = resolveFfmpegPath(), timeoutMs = 120_000 } = {}
) {
  if (!Buffer.isBuffer(videoBuffer) || videoBuffer.length === 0) {
    const err = new Error('Buffer video kosong');
    err.code = 'EMPTY_VIDEO_BUFFER';
    throw err;
  }
  if (videoBuffer.length > MAX_VIDEO_BYTES) {
    const err = new Error('Ukuran video melebihi batas maksimal 64 MB');
    err.code = 'VIDEO_TOO_LARGE';
    throw err;
  }

  const tmpDir = os.tmpdir();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const inputPath = path.join(tmpDir, `chaiz_in_${stamp}${guessExtFromMimetype(mimetype)}`);
  const outputPath = path.join(tmpDir, `chaiz_out_${stamp}.mp3`);

  try {
    await fs.promises.writeFile(inputPath, videoBuffer);
    const args = [
      '-y',
      '-i',
      inputPath,
      '-vn',
      '-acodec',
      'libmp3lame',
      '-b:a',
      '320k',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-f',
      'mp3',
      outputPath
    ];

    const { stderr } = await execFileAsync(ffmpegPath, args, {
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024
    });

    if (!fs.existsSync(outputPath)) {
      const noAudioErr = new Error('Output MP3 tidak terbentuk (video tanpa trek audio)');
      noAudioErr.code = 'NO_AUDIO_TRACK';
      throw noAudioErr;
    }

    const mp3Buffer = await fs.promises.readFile(outputPath);
    if (!mp3Buffer || mp3Buffer.length < 128) {
      const emptyOutErr = new Error('Trek audio pada video kosong');
      emptyOutErr.code = 'NO_AUDIO_TRACK';
      throw emptyOutErr;
    }

    const durationSeconds = parseDurationSecondsFromFfmpegOutput(stderr);
    return { mp3Buffer, durationSeconds, bitrateKbps: 320 };
  } catch (err) {
    const msg = `${err?.stderr || ''} ${err?.message || ''}`.toLowerCase();
    if (
      msg.includes('does not contain any stream') ||
      msg.includes('matches no streams') ||
      msg.includes('could not find codec parameters') ||
      err?.code === 'NO_AUDIO_TRACK'
    ) {
      const typed = new Error('Video tidak memiliki audio/suara untuk dikonversi ke MP3');
      typed.code = 'NO_AUDIO_TRACK';
      throw typed;
    }
    throw err;
  } finally {
    await fs.promises.unlink(inputPath).catch(() => {});
    await fs.promises.unlink(outputPath).catch(() => {});
  }
}

/**
 * Mengunduh video dari pesan Baileys lalu mengubahnya menjadi MP3 320kbps.
 */
export async function downloadAndConvertWaVideoToMp3({
  sock,
  targetMsg,
  meta,
  logger,
  downloadMediaFn = downloadMediaMessage
}) {
  if (meta?.fileLength && meta.fileLength > MAX_VIDEO_BYTES) {
    const err = new Error('Ukuran video melebihi batas maksimal 64 MB');
    err.code = 'VIDEO_TOO_LARGE';
    throw err;
  }

  const videoBuffer = await downloadMediaFn(
    targetMsg,
    'buffer',
    {},
    {
      logger,
      ...(typeof sock?.updateMediaMessage === 'function'
        ? { reuploadRequest: sock.updateMediaMessage }
        : {})
    }
  );

  const converted = await convertVideoBufferToMp3Buffer(videoBuffer, {
    mimetype: meta?.mimetype || 'video/mp4'
  });

  const durationSeconds = converted.durationSeconds || meta?.seconds || 0;
  return {
    mp3Buffer: converted.mp3Buffer,
    durationSeconds,
    bitrateKbps: converted.bitrateKbps,
    inputBytes: Buffer.isBuffer(videoBuffer) ? videoBuffer.length : 0,
    outputBytes: converted.mp3Buffer.length
  };
}

function guessImageExtFromMime(mimetype = '') {
  const m = String(mimetype || '').toLowerCase();
  if (m.includes('png')) return '.png';
  if (m.includes('webp')) return '.webp';
  return '.jpg';
}

function isGeminiSupportedDirectImageMime(mimetype = '') {
  const m = String(mimetype || '').toLowerCase().split(';')[0].trim();
  return ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(m);
}

/**
 * Menyiapkan buffer gambar/video untuk Gemini inlineData:
 * - Gambar/video <= 4MB dengan format didukung dikirim langsung agar sangat cepat.
 * - Gambar besar/tak standar dikompresi ke JPEG ringan via ffmpeg-static.
 * - Video besar (>4MB) diambil 6 keyframe menjadi kolase JPEG 3x2 agar tetap terinspeksi penuh tanpa timeout.
 */
export async function normalizeMediaBufferForGemini(
  mediaBuffer,
  { mediaCategory = 'image', mimetype = 'image/jpeg', durationSeconds = 0, ffmpegPath = resolveFfmpegPath() } = {}
) {
  if (!Buffer.isBuffer(mediaBuffer) || mediaBuffer.length === 0) {
    return null;
  }

  const cleanMime = String(mimetype || '').toLowerCase().split(';')[0].trim();

  if (mediaCategory === 'image') {
    if (mediaBuffer.length <= MAX_INLINE_GEMINI_MEDIA_BYTES && isGeminiSupportedDirectImageMime(cleanMime)) {
      return {
        mimeType: cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime,
        dataBase64: mediaBuffer.toString('base64'),
        mediaCategory: 'image',
        transformed: false
      };
    }

    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const inPath = path.join(os.tmpdir(), `chaiz_img_in_${stamp}${guessImageExtFromMime(cleanMime)}`);
    const outPath = path.join(os.tmpdir(), `chaiz_img_out_${stamp}.jpg`);
    try {
      await fs.promises.writeFile(inPath, mediaBuffer);
      await execFileAsync(
        ffmpegPath,
        ['-y', '-i', inPath, '-vf', "scale='min(1280,iw)':-2", '-q:v', '4', outPath],
        { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
      );
      const outBuf = await fs.promises.readFile(outPath);
      return {
        mimeType: 'image/jpeg',
        dataBase64: outBuf.toString('base64'),
        mediaCategory: 'image',
        transformed: true
      };
    } finally {
      await fs.promises.unlink(inPath).catch(() => {});
      await fs.promises.unlink(outPath).catch(() => {});
    }
  }

  // Video <= 4MB MP4/WEBM dikirim langsung sebagai video penuh ke Gemini
  if (
    mediaBuffer.length <= MAX_INLINE_GEMINI_MEDIA_BYTES &&
    ['video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp'].includes(cleanMime)
  ) {
    return {
      mimeType: cleanMime,
      dataBase64: mediaBuffer.toString('base64'),
      mediaCategory: 'video',
      transformed: false
    };
  }

  // Video besar (>4MB) -> ekstrak storyboard 6 frame merata sebagai JPEG ringkas
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(os.tmpdir(), `chaiz_vid_in_${stamp}${guessExtFromMimetype(cleanMime)}`);
  const outPath = path.join(os.tmpdir(), `chaiz_vid_grid_${stamp}.jpg`);
  const secs = Math.max(1, Number(durationSeconds || 0));
  const sampleFps = secs >= 6 ? `6/${secs}` : '2';

  try {
    await fs.promises.writeFile(inPath, mediaBuffer);
    await execFileAsync(
      ffmpegPath,
      [
        '-y',
        '-i',
        inPath,
        '-vf',
        `fps=${sampleFps},scale='min(480,iw)':-2,tile=3x2:padding=4:color=black`,
        '-frames:v',
        '1',
        '-q:v',
        '5',
        outPath
      ],
      { timeout: 45_000, maxBuffer: 4 * 1024 * 1024 }
    );
    if (!fs.existsSync(outPath)) return null;
    const outBuf = await fs.promises.readFile(outPath);
    return {
      mimeType: 'image/jpeg',
      dataBase64: outBuf.toString('base64'),
      mediaCategory: 'video_storyboard',
      transformed: true
    };
  } finally {
    await fs.promises.unlink(inPath).catch(() => {});
    await fs.promises.unlink(outPath).catch(() => {});
  }
}

/**
 * Mengunduh foto/video Baileys secara aman untuk pemeriksaan & analisis AI Gemini.
 */
export async function prepareWaMediaForGemini({
  sock,
  targetMsg,
  meta,
  logger,
  downloadMediaFn = downloadMediaMessage
}) {
  if (!meta || !targetMsg) return null;
  if (meta.fileLength && meta.fileLength > MAX_VIDEO_BYTES) {
    return null;
  }

  const rawBuf = await downloadMediaFn(
    targetMsg,
    'buffer',
    {},
    {
      logger,
      ...(typeof sock?.updateMediaMessage === 'function'
        ? { reuploadRequest: sock.updateMediaMessage }
        : {})
    }
  );
  if (!Buffer.isBuffer(rawBuf) || rawBuf.length === 0 || rawBuf.length > MAX_VIDEO_BYTES) {
    return null;
  }

  return normalizeMediaBufferForGemini(rawBuf, {
    mediaCategory: meta.mediaCategory || 'image',
    mimetype: meta.mimetype,
    durationSeconds: meta.seconds || 0
  });
}
