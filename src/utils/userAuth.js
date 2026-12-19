/**
 * ChaizStore Username & Password Verification / Authentication Engine
 * Allows verified Google users to set a unique @username + password (min 8 chars),
 * verify their current password before changing it, and log back in with username & password
 * after logging out across localStorage, Firebase Realtime Database, and SQLite backend.
 */

import { readFromFirebase, writeToFirebase, updateInFirebase, deleteFromFirebase } from './firebase.js';
import { saveUserToSql, fetchAllUsersFromSql, fetchUserByUsernameFromSql } from './sqlApi.js';
import {
  getRegisteredUsers,
  saveRegisteredUsers,
  getUniqueUserId,
  recordUserActivity,
  isUserBanned
} from './userTracker.js';

const FIREBASE_PATH_USERS = 'registered_users';
const FIREBASE_PATH_CREDENTIALS = 'user_credentials';
const LOCAL_CRED_KEY = 'chaiz_user_credentials';
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Normalize @username cleanly (strip leading @, lowercase, valid chars only).
 */
export const PESANAN_UNLOCK_DURATION_MS = 24 * 60 * 60 * 1000;

export function normalizeUsername(raw = '') {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_.-]/g, '');
}

export function isUserBlueVerified(user) {
  if (!user) return false;
  if (user.isOfficialVerified === true || user.isOfficialVerified === 1) return true;
  if (user.isBlueVerified === true || user.isBlueVerified === 1) return true;
  if (String(user.verifiedBadge || '').toLowerCase() === 'blue') return true;
  if (String(user.sellerVerifiedBadge || '').toLowerCase() === 'blue') return true;
  if (String(user.role || '').toLowerCase() === 'admin' || user.isAdmin === true) return true;
  return false;
}

export function getAccountVerificationBadgeInfo(user) {
  const isBlue = isUserBlueVerified(user);
  const displayName = user?.name || user?.fullName || 'Pengguna Chaiz';
  const rawHandle = normalizeUsername(user?.username || user?.usernameLower || '');
  return {
    isBlueVerified: isBlue,
    variant: isBlue ? 'blue' : 'green',
    colorHex: isBlue ? '#0284c7' : '#10b981',
    iconClass: 'fa-solid fa-circle-check',
    badgeClass: isBlue ? 'acct-badge-blue' : 'acct-badge-green',
    title: isBlue
      ? 'Terverifikasi Resmi / Admin (Centang Biru)'
      : 'Akun Profil Terverifikasi (Centang Hijau)',
    label: isBlue ? 'Terverifikasi Resmi' : 'Akun Profil Aktif',
    displayName,
    handle: rawHandle ? `@${rawHandle}` : ''
  };
}

export function getFirebaseCredKey(usernameLower = '') {
  return String(usernameLower || '')
    .toLowerCase()
    .trim()
    .replace(/[.#$\[\]\/]/g, '_');
}

/**
 * Validate password strength (minimum 8 characters required).
 */
export function validatePasswordStrength(password = '') {
  const pw = String(password || '');
  if (pw.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Password minimal harus ${MIN_PASSWORD_LENGTH} karakter (saat ini ${pw.length} karakter).`
    };
  }
  return { valid: true, message: '' };
}

/**
 * Pure JavaScript SHA-256 fallback (RFC 6234) in case crypto.subtle is unavailable (e.g. non-HTTPS LAN).
 */
function pureJsSha256(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words = [];
  const asciiBitLength = ascii.length * 8;

  const hash = (pureJsSha256.h = pureJsSha256.h || []);
  const k = (pureJsSha256.k = pureJsSha256.k || []);
  let primeCounter = k.length;

  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  const workingHash = hash.slice(0);
  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = workingHash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = workingHash[0];
      const e = workingHash[4];
      const temp1 =
        workingHash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & workingHash[5]) ^ (~e & workingHash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & workingHash[1]) ^ (a & workingHash[2]) ^ (workingHash[1] & workingHash[2]));

      workingHash.unshift((temp1 + temp2) | 0);
      workingHash[4] = (workingHash[4] + temp1) | 0;
      workingHash.pop();
    }

    for (let i = 0; i < 8; i++) {
      workingHash[i] = (workingHash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (workingHash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

function generateSaltHex(byteLen = 16) {
  const bytes = new Uint8Array(byteLen);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(message) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle?.digest) {
      const msgBuffer = new TextEncoder().encode(message);
      const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', msgBuffer);
      return Array.from(new Uint8Array(hashBuffer), (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  // Fallback for non-secure HTTP contexts
  const utf8Bytes = unescape(encodeURIComponent(message));
  return pureJsSha256(utf8Bytes);
}

export async function hashUserPassword(password, salt = generateSaltHex()) {
  const passwordHash = await sha256Hex(`${salt}:${String(password)}`);
  return { passwordSalt: salt, passwordHash };
}

export async function verifyUserPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const computed = await sha256Hex(`${salt}:${String(password)}`);
  return computed === expectedHash;
}

function getLocalCredentialsMap() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_CRED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalCredentialEntry(usernameLower, entry) {
  try {
    if (typeof localStorage === 'undefined' || !usernameLower) return;
    const map = getLocalCredentialsMap();
    map[usernameLower] = entry;
    localStorage.setItem(LOCAL_CRED_KEY, JSON.stringify(map));
  } catch {}
}

function deleteLocalCredentialEntry(usernameLower) {
  try {
    if (typeof localStorage === 'undefined' || !usernameLower) return;
    const map = getLocalCredentialsMap();
    if (usernameLower in map) {
      delete map[usernameLower];
      localStorage.setItem(LOCAL_CRED_KEY, JSON.stringify(map));
    }
  } catch {}
}

function matchUserRecord(u, userId, email) {
  if (!u) return false;
  const uId = u.id || u.userId || '';
  const uEmail = (u.email || '').toLowerCase().trim();
  return (userId && uId === userId) || (email && uEmail === email);
}

function getCredentialTimestampMs(rec) {
  if (!rec) return 0;
  const resetTs = Date.parse(rec.passwordResetAt || '') || 0;
  const pwTs = Date.parse(rec.passwordUpdatedAt || '') || 0;
  // Important: registered_users.updatedAt changes on heartbeats/presence; only use updatedAt for dedicated credential entries
  const isUserDirectoryRow =
    rec.source === 'sqlite' ||
    rec.source === 'local_users' ||
    rec.source === 'firebase_user' ||
    rec.source === 'sqlite_all' ||
    rec.source === 'firebase_all' ||
    rec.sessionStatus !== undefined ||
    rec.loginCount !== undefined;
  const credNodeTs = isUserDirectoryRow ? 0 : (Date.parse(rec.updatedAt || '') || 0);
  return Math.max(resetTs, pwTs, credNodeTs);
}

function pickNewestCredential(candidates = []) {
  const valid = candidates.filter((c) => c && c.passwordHash && c.passwordSalt);
  if (valid.length === 0) return null;
  return valid.sort((a, b) => getCredentialTimestampMs(b) - getCredentialTimestampMs(a))[0];
}

async function resolveUserCredentials(authUser) {
  if (!authUser) return null;
  const userId = authUser.id || getUniqueUserId(authUser);
  const email = (authUser.email || '').toLowerCase().trim();
  const handleLower = normalizeUsername(authUser.username || '').toLowerCase();

  const candidates = [];
  let sqlCand = null;

  // 1. Check local registered_users
  try {
    const users = getRegisteredUsers();
    const localUser = users.find((u) => matchUserRecord(u, userId, email));
    if (localUser?.passwordHash && localUser?.passwordSalt) {
      candidates.push({
        source: 'local_users',
        userId: localUser.id || userId,
        email: localUser.email || email,
        name: localUser.name || authUser.name,
        username: localUser.username || handleLower,
        usernameLower: (localUser.usernameLower || localUser.username || handleLower).toLowerCase(),
        passwordSalt: localUser.passwordSalt,
        passwordHash: localUser.passwordHash,
        passwordUpdatedAt: localUser.passwordUpdatedAt || null,
        passwordResetAt: localUser.passwordResetAt || null,
        mustChangePassword: Boolean(localUser.mustChangePassword),
        usernameVerified: true
      });
    }
  } catch {}

  // 2. Check local credential map
  if (handleLower) {
    try {
      const localMap = getLocalCredentialsMap();
      const entry = localMap[handleLower];
      if (entry?.passwordHash && entry?.passwordSalt) {
        candidates.push({
          ...entry,
          source: 'local_cred_map'
        });
      }
    } catch {}
  }

  // 3. Check SQLite, Firebase registered_users, and Firebase user_credentials in parallel and pick newest timestamp
  const [sqlRes, fbUserRes, fbCredRes] = await Promise.allSettled([
    handleLower ? fetchUserByUsernameFromSql(handleLower) : Promise.resolve(null),
    userId ? readFromFirebase(`${FIREBASE_PATH_USERS}/${userId}`) : Promise.resolve(null),
    handleLower ? readFromFirebase(`${FIREBASE_PATH_CREDENTIALS}/${getFirebaseCredKey(handleLower)}`) : Promise.resolve(null)
  ]);

  if (sqlRes.status === 'fulfilled' && sqlRes.value?.passwordHash && sqlRes.value?.passwordSalt) {
    const u = sqlRes.value;
    sqlCand = {
      source: 'sqlite',
      userId: u.id || userId,
      email: u.email || email,
      name: u.name || authUser.name,
      username: u.username || handleLower,
      usernameLower: (u.usernameLower || u.username || handleLower).toLowerCase(),
      passwordSalt: u.passwordSalt,
      passwordHash: u.passwordHash,
      passwordUpdatedAt: u.passwordUpdatedAt || null,
      passwordResetAt: u.passwordResetAt || null,
      mustChangePassword: Boolean(u.mustChangePassword),
      usernameVerified: true
    };
    candidates.push(sqlCand);
  }

  if (fbUserRes.status === 'fulfilled' && fbUserRes.value?.passwordHash && fbUserRes.value?.passwordSalt) {
    const fbUser = fbUserRes.value;
    candidates.push({
      source: 'firebase_user',
      userId: fbUser.id || userId,
      email: fbUser.email || email,
      name: fbUser.name || authUser.name,
      username: fbUser.username || handleLower,
      usernameLower: (fbUser.usernameLower || fbUser.username || handleLower).toLowerCase(),
      passwordSalt: fbUser.passwordSalt,
      passwordHash: fbUser.passwordHash,
      passwordUpdatedAt: fbUser.passwordUpdatedAt || null,
      passwordResetAt: fbUser.passwordResetAt || null,
      mustChangePassword: Boolean(fbUser.mustChangePassword),
      usernameVerified: true
    });
  }

  if (fbCredRes.status === 'fulfilled' && fbCredRes.value?.passwordHash && fbCredRes.value?.passwordSalt) {
    const fbCred = fbCredRes.value;
    candidates.push({
      ...fbCred,
      source: 'firebase_cred',
      username: fbCred.username || handleLower,
      usernameLower: (fbCred.usernameLower || fbCred.username || handleLower).toLowerCase(),
      usernameVerified: true
    });
  }

  const best = pickNewestCredential(candidates);
  if (!best) return null;

  // Sync stale local cache & stale SQLite record when a newer password reset (e.g. 123456) is resolved
  const resolvedHandle = normalizeUsername(best.usernameLower || best.username || handleLower).toLowerCase();
  const bestUpdatedIso = best.passwordResetAt || best.passwordUpdatedAt || best.updatedAt || new Date().toISOString();
  try {
    if (resolvedHandle) {
      saveLocalCredentialEntry(resolvedHandle, {
        userId: best.userId || userId,
        email: best.email || email,
        name: best.name || authUser.name || 'Pengguna ChaizStore',
        username: best.username || resolvedHandle,
        usernameLower: resolvedHandle,
        passwordSalt: best.passwordSalt,
        passwordHash: best.passwordHash,
        updatedAt: bestUpdatedIso,
        mustChangePassword: Boolean(best.mustChangePassword)
      });
    }
    const users = getRegisteredUsers();
    const idx = users.findIndex((u) => matchUserRecord(u, best.userId || userId, best.email || email));
    if (idx !== -1) {
      const localTs = getCredentialTimestampMs(users[idx]);
      if (getCredentialTimestampMs(best) > localTs) {
        users[idx] = {
          ...users[idx],
          username: best.username || users[idx].username,
          usernameLower: resolvedHandle || users[idx].usernameLower,
          usernameVerified: true,
          passwordSalt: best.passwordSalt,
          passwordHash: best.passwordHash,
          passwordUpdatedAt: bestUpdatedIso,
          mustChangePassword: Boolean(best.mustChangePassword)
        };
        saveRegisteredUsers(users);
      }
    }
  } catch {}

  if (best.source !== 'sqlite' && (!sqlCand || getCredentialTimestampMs(best) > getCredentialTimestampMs(sqlCand))) {
    try {
      saveUserToSql({
        id: best.userId || userId,
        email: best.email || email,
        name: best.name || authUser.name,
        username: best.username || resolvedHandle,
        usernameLower: resolvedHandle,
        usernameVerified: true,
        passwordSalt: best.passwordSalt,
        passwordHash: best.passwordHash,
        passwordUpdatedAt: bestUpdatedIso,
        passwordResetAt: best.passwordResetAt || bestUpdatedIso,
        mustChangePassword: Boolean(best.mustChangePassword)
      }).catch(() => {});
    } catch {}
  }

  return best;
}

/**
 * Sync whether the current logged-in user already verified their username + password in the cloud.
 */
export async function syncAuthVerificationState(authUser) {
  if (!authUser) return null;
  const userId = authUser.id || getUniqueUserId(authUser);
  try {
    const fbUser = userId ? await readFromFirebase(`${FIREBASE_PATH_USERS}/${userId}`) : null;
    if (fbUser?.usernameVerified && fbUser?.passwordHash) {
      return {
        username: fbUser.username || authUser.username,
        usernameLower: fbUser.usernameLower || normalizeUsername(fbUser.username || '').toLowerCase(),
        usernameVerified: true,
        passwordUpdatedAt: fbUser.passwordUpdatedAt || null
      };
    }
  } catch {}

  const creds = await resolveUserCredentials(authUser);
  if (creds) {
    return {
      username: creds.username || authUser.username,
      usernameLower: creds.usernameLower || normalizeUsername(creds.username || '').toLowerCase(),
      usernameVerified: true,
      passwordUpdatedAt: creds.passwordUpdatedAt || null
    };
  }
  return null;
}

async function checkUsernameAvailability(usernameLower, currentUserId, currentEmail) {
  // Check local registered users
  try {
    const localUsers = getRegisteredUsers();
    const conflictLocal = localUsers.find((u) => {
      const uHandle = normalizeUsername(u.usernameLower || u.username || '').toLowerCase();
      return uHandle === usernameLower && !matchUserRecord(u, currentUserId, currentEmail) && u.usernameVerified;
    });
    if (conflictLocal) {
      return { available: false, message: `Username @${usernameLower} sudah digunakan akun lain.` };
    }
  } catch {}

  // Check Firebase user_credentials index
  try {
    const fbCred = await readFromFirebase(`${FIREBASE_PATH_CREDENTIALS}/${getFirebaseCredKey(usernameLower)}`);
    if (fbCred && fbCred.userId && fbCred.userId !== currentUserId) {
      const credEmail = (fbCred.email || '').toLowerCase().trim();
      if (!currentEmail || credEmail !== currentEmail) {
        return { available: false, message: `Username @${usernameLower} sudah terdaftar oleh pengguna lain.` };
      }
    }
  } catch {}

  return { available: true };
}

async function persistCredentialsEverywhere(authUser, { cleanUsername, passwordSalt, passwordHash, nowIso }) {
  const userId = authUser.id || getUniqueUserId(authUser);
  const email = (authUser.email || '').toLowerCase().trim();
  const usernameLower = cleanUsername.toLowerCase();
  const oldUsernameLower = normalizeUsername(authUser.username || '').toLowerCase();

  const credFields = {
    username: cleanUsername,
    usernameLower,
    usernameVerified: true,
    passwordSalt,
    passwordHash,
    passwordUpdatedAt: nowIso,
    mustChangePassword: Boolean(authUser.keepMustChangePassword) ? true : false
  };

  // 1. Update local registered_users directory
  let fullUpdatedRecord = {
    ...authUser,
    id: userId,
    ...credFields
  };
  try {
    const users = getRegisteredUsers();
    const idx = users.findIndex((u) => matchUserRecord(u, userId, email));
    if (idx !== -1) {
      users[idx] = { ...users[idx], ...credFields };
      fullUpdatedRecord = users[idx];
    } else {
      users.unshift(fullUpdatedRecord);
    }
    saveRegisteredUsers(users);
  } catch {}

  // 2. Save fast credential lookup node locally & in Firebase
  const credNode = {
    userId,
    email: authUser.email || '',
    name: authUser.name || 'Pengguna ChaizStore',
    username: cleanUsername,
    usernameLower,
    passwordSalt,
    passwordHash,
    updatedAt: nowIso
  };
  if (oldUsernameLower && oldUsernameLower !== usernameLower) {
    deleteLocalCredentialEntry(oldUsernameLower);
    try {
      deleteFromFirebase(`${FIREBASE_PATH_CREDENTIALS}/${getFirebaseCredKey(oldUsernameLower)}`).catch(() => {});
    } catch {}
  }
  saveLocalCredentialEntry(usernameLower, credNode);
  try {
    await writeToFirebase(`${FIREBASE_PATH_CREDENTIALS}/${getFirebaseCredKey(usernameLower)}`, credNode);
  } catch {}

  // 3. Update Firebase registered_users/${userId} & SQLite
  try {
    await updateInFirebase(`${FIREBASE_PATH_USERS}/${userId}`, credFields);
  } catch {}
  try {
    await saveUserToSql(fullUpdatedRecord);
  } catch {}

  return {
    username: cleanUsername,
    usernameLower,
    usernameVerified: true,
    mustChangePassword: Boolean(credFields.mustChangePassword),
    passwordUpdatedAt: nowIso
  };
}

/**
 * First-time username + password verification from #profile.
 */
export async function setupUsernamePasswordVerification(authUser, { username, password, confirmPassword }) {
  if (!authUser) {
    return { success: false, message: 'Silakan login terlebih dahulu.' };
  }

  const cleanUsername = normalizeUsername(username);
  if (!cleanUsername || cleanUsername.length < 3) {
    return { success: false, message: 'Username minimal 3 karakter (hanya huruf, angka, _ . -).' };
  }
  if (cleanUsername.length > 24) {
    return { success: false, message: 'Username maksimal 24 karakter.' };
  }

  const pwCheck = validatePasswordStrength(password);
  if (!pwCheck.valid) {
    return { success: false, message: pwCheck.message };
  }

  if (password !== confirmPassword) {
    return { success: false, message: 'Password kedua (konfirmasi password) tidak sama!' };
  }

  const userId = authUser.id || getUniqueUserId(authUser);
  const email = (authUser.email || '').toLowerCase().trim();
  const availability = await checkUsernameAvailability(cleanUsername.toLowerCase(), userId, email);
  if (!availability.available) {
    return { success: false, message: availability.message };
  }

  const { passwordSalt, passwordHash } = await hashUserPassword(password);
  const nowIso = new Date().toISOString();

  const updatedFields = await persistCredentialsEverywhere(authUser, {
    cleanUsername,
    passwordSalt,
    passwordHash,
    nowIso
  });

  try {
    recordUserActivity(authUser, 'VERIFY_USERNAME_AUTH', `Memverifikasi login username @${cleanUsername} dengan password`);
  } catch {}

  return { success: true, updatedUserFields: updatedFields };
}

/**
 * Verify current password before unlocking Change Password fields.
 */
export async function verifyCurrentUserPassword(authUser, currentPassword) {
  if (!authUser) {
    return { valid: false, message: 'Sesi akun tidak ditemukan.' };
  }
  if (!currentPassword) {
    return { valid: false, message: 'Silakan ketik password Anda saat ini.' };
  }

  const creds = await resolveUserCredentials(authUser);
  if (!creds) {
    return { valid: false, message: 'Password belum diverifikasi. Silakan verifikasi username terlebih dahulu.' };
  }

  const isMatch = await verifyUserPassword(currentPassword, creds.passwordSalt, creds.passwordHash);
  if (!isMatch) {
    return { valid: false, message: 'Password salah! Pastikan Anda menuliskan password yang benar.' };
  }

  return { valid: true };
}

/**
 * Update password after verifying current password. Enforces min 8 chars + confirmation match.
 */
export async function changeVerifiedPassword(authUser, { currentPassword, newPassword, confirmPassword }) {
  const verifyRes = await verifyCurrentUserPassword(authUser, currentPassword);
  if (!verifyRes.valid) {
    return { success: false, message: verifyRes.message };
  }

  const pwCheck = validatePasswordStrength(newPassword);
  if (!pwCheck.valid) {
    return { success: false, message: pwCheck.message };
  }

  if (newPassword !== confirmPassword) {
    return { success: false, message: 'Password baru kedua (konfirmasi) tidak sama!' };
  }

  const cleanUsername = normalizeUsername(authUser.username || authUser.name || '');
  const { passwordSalt, passwordHash } = await hashUserPassword(newPassword);
  const nowIso = new Date().toISOString();

  const updatedFields = await persistCredentialsEverywhere(authUser, {
    cleanUsername: cleanUsername || 'user',
    passwordSalt,
    passwordHash,
    nowIso
  });

  try {
    recordUserActivity(authUser, 'CHANGE_PASSWORD', `Mengubah password akun @${updatedFields.username}`);
  } catch {}

  return { success: true, updatedUserFields: updatedFields };
}

/**
 * Migrate username handle index if user renames username in Edit Profile after verifying.
 */
export async function migrateVerifiedUsername(authUser, oldUsername, newUsername) {
  const oldLower = normalizeUsername(oldUsername).toLowerCase();
  const cleanNew = normalizeUsername(newUsername);
  const newLower = cleanNew.toLowerCase();
  if (!cleanNew || oldLower === newLower) return { success: true };

  const creds = await resolveUserCredentials(authUser);
  if (!creds) return { success: true };

  const userId = authUser.id || getUniqueUserId(authUser);
  const email = (authUser.email || '').toLowerCase().trim();
  const availability = await checkUsernameAvailability(newLower, userId, email);
  if (!availability.available) {
    return { success: false, message: availability.message };
  }

  await persistCredentialsEverywhere(
    { ...authUser, username: oldUsername },
    {
      cleanUsername: cleanNew,
      passwordSalt: creds.passwordSalt,
      passwordHash: creds.passwordHash,
      nowIso: new Date().toISOString()
    }
  );
  return { success: true };
}

/**
 * Log in using a verified @username + password (for logged-out users).
 */
export async function loginWithUsernameCredentials(rawUsername, password) {
  const cleanHandle = normalizeUsername(rawUsername).toLowerCase();
  if (!cleanHandle || !password) {
    return { matched: false, message: 'Harap isi username dan password.' };
  }

  const candidates = [];

  // 1. Gather local candidates
  try {
    const localUsers = getRegisteredUsers();
    const localHit = localUsers.find((u) => {
      const h = normalizeUsername(u.usernameLower || u.username || '').toLowerCase();
      return h === cleanHandle && Boolean(u.passwordHash && u.passwordSalt);
    });
    if (localHit) candidates.push({ ...localHit, source: 'local_users' });
  } catch {}

  try {
    const localMap = getLocalCredentialsMap();
    if (localMap[cleanHandle]?.passwordHash && localMap[cleanHandle]?.passwordSalt) {
      candidates.push({ ...localMap[cleanHandle], source: 'local_cred_map' });
    }
  } catch {}

  // 2. Fetch SQLite & Firebase credential sources in parallel and prefer the newest timestamp
  const [sqlUserRes, fbCredRes] = await Promise.allSettled([
    fetchUserByUsernameFromSql(cleanHandle),
    readFromFirebase(`${FIREBASE_PATH_CREDENTIALS}/${getFirebaseCredKey(cleanHandle)}`)
  ]);

  let matchedUser = null;
  if (sqlUserRes.status === 'fulfilled' && sqlUserRes.value?.passwordHash && sqlUserRes.value?.passwordSalt) {
    matchedUser = sqlUserRes.value;
    candidates.push({ ...sqlUserRes.value, source: 'sqlite' });
  }
  if (fbCredRes.status === 'fulfilled' && fbCredRes.value?.passwordHash && fbCredRes.value?.passwordSalt) {
    candidates.push({ ...fbCredRes.value, source: 'firebase_cred' });
  }

  // 3. Fallback scan only if none matched directly
  if (candidates.length === 0) {
    try {
      const fbAll = await readFromFirebase(FIREBASE_PATH_USERS);
      if (fbAll) {
        const list = Array.isArray(fbAll) ? fbAll.filter(Boolean) : Object.values(fbAll).filter(Boolean);
        const hit = list.find((u) => {
          const h = normalizeUsername(u.usernameLower || u.username || '').toLowerCase();
          return h === cleanHandle && Boolean(u.passwordHash && u.passwordSalt);
        });
        if (hit) {
          matchedUser = hit;
          candidates.push({ ...hit, source: 'firebase_all' });
        }
      }
    } catch {}
  }

  if (candidates.length === 0) {
    try {
      const sqlUsers = await fetchAllUsersFromSql();
      if (Array.isArray(sqlUsers)) {
        const hit = sqlUsers.find((u) => {
          const h = normalizeUsername(u.usernameLower || u.username || '').toLowerCase();
          return h === cleanHandle && Boolean(u.passwordHash && u.passwordSalt);
        });
        if (hit) {
          matchedUser = hit;
          candidates.push({ ...hit, source: 'sqlite_all' });
        }
      }
    } catch {}
  }

  const authSource = pickNewestCredential(candidates);
  if (!authSource) {
    return {
      matched: false,
      message: 'Username belum terdaftar/diverifikasi atau tidak ditemukan.'
    };
  }

  const isPasswordOk = await verifyUserPassword(password, authSource.passwordSalt, authSource.passwordHash);
  if (!isPasswordOk) {
    return {
      matched: false,
      message: 'Username atau password salah. Silakan periksa kembali.'
    };
  }

  // Resolve full up-to-date user record (to preserve Dompet balance, avatar, phone, etc.)
  const targetUserId = authSource.userId || authSource.id;
  let fullUser = matchedUser ? { ...matchedUser, ...authSource } : { ...authSource };

  try {
    if (targetUserId) {
      const freshFbUser = await readFromFirebase(`${FIREBASE_PATH_USERS}/${targetUserId}`);
      if (freshFbUser) {
        const authTs = getCredentialTimestampMs(authSource);
        const fbTs = getCredentialTimestampMs(freshFbUser);
        if (authTs >= fbTs) {
          fullUser = {
            ...freshFbUser,
            ...fullUser,
            mustChangePassword: Boolean(authSource.mustChangePassword)
          };
        } else {
          fullUser = { ...(fullUser || {}), ...freshFbUser };
        }
      }
    }
  } catch {}

  if (!fullUser) {
    const localUsers = getRegisteredUsers();
    fullUser = localUsers.find((u) => matchUserRecord(u, targetUserId, (authSource.email || '').toLowerCase())) || {
      id: targetUserId,
      email: authSource.email || `${cleanHandle}@chaizstore.id`,
      name: authSource.name || cleanHandle,
      username: authSource.username || cleanHandle,
      usernameLower: cleanHandle
    };
  }

  const banCheck = isUserBanned(fullUser);
  if (banCheck.isBanned) {
    return {
      matched: true,
      banned: true,
      user: fullUser
    };
  }

  // Strip sensitive passwordHash/Salt from active session object while preserving flags
  const { passwordHash: _ph, passwordSalt: _ps, ...safeUser } = fullUser;
  const isOfficialVerified =
    Boolean(safeUser.isOfficialVerified) || String(safeUser.verifiedBadge || '').toLowerCase() === 'blue';
  const restoredUser = {
    ...safeUser,
    id: safeUser.id || targetUserId,
    username: safeUser.username || authSource.username || cleanHandle,
    usernameLower: safeUser.usernameLower || cleanHandle,
    usernameVerified: true,
    isOfficialVerified,
    verifiedBadge: isOfficialVerified ? 'blue' : 'green',
    mustChangePassword: Boolean(safeUser.mustChangePassword),
    passwordResetAt: safeUser.passwordResetAt || null,
    isGoogle: safeUser.isGoogle !== undefined ? safeUser.isGoogle : true,
    loggedInViaUsername: true,
    loginTime: new Date().toISOString()
  };

  return {
    matched: true,
    user: restoredUser
  };
}
