/**
 * ChaizStore Password Reset Workflow Engine
 * Menangani pengajuan Lupa Password dari Seller/Pembeli -> masuk ke Admin Seller Toko ->
 * Admin Reset Password ke 123456 -> Notifikasi Jendela Reset Password ke Seller ->
 * Seller ketik 123456 dan wajib membuat Password Baru pribadi demi keamanan.
 */

import {
  readFromFirebase,
  writeToFirebase,
  updateInFirebase,
  listenToFirebase
} from './firebase.js';
import {
  submitPasswordResetRequestInSql,
  fetchAllPasswordResetRequestsInSql,
  fetchActivePasswordResetNoticeInSql,
  executeAdminPasswordResetInSql,
  rejectPasswordResetRequestInSql,
  ackPasswordResetNoticeInSql,
  saveUserToSql
} from './sqlApi.js';
import {
  getRegisteredUsers,
  saveRegisteredUsers,
  recordUserActivity,
  getAdminSession
} from './userTracker.js';
import {
  normalizeUsername,
  getFirebaseCredKey,
  hashUserPassword,
  verifyCurrentUserPassword,
  changeVerifiedPassword,
  loginWithUsernameCredentials
} from './userAuth.js';

export const DEFAULT_ADMIN_TEMP_PASSWORD = '123456';
const LOCAL_RESET_REQUESTS_KEY = 'chaiz_password_reset_requests';
const LOCAL_WATCH_HANDLES_KEY = 'chaiz_pending_reset_watch';
const LOCAL_CRED_KEY = 'chaiz_user_credentials';
const FIREBASE_RESET_PATH = 'password_reset_requests';

let resetBroadcastChannel = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    resetBroadcastChannel = new BroadcastChannel('chaiz_admin_sync');
  }
} catch {}

export function getLocalPasswordResetRequests() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_RESET_REQUESTS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveLocalPasswordResetRequests(list = []) {
  if (typeof localStorage === 'undefined') return;
  try {
    const sorted = [...list].sort(
      (a, b) => new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime()
    );
    localStorage.setItem(LOCAL_RESET_REQUESTS_KEY, JSON.stringify(sorted.slice(0, 150)));
  } catch {}
}

function upsertLocalResetRequest(reqObj) {
  if (!reqObj || !reqObj.id) return;
  const list = getLocalPasswordResetRequests().filter((r) => r && r.id !== reqObj.id);
  list.unshift(reqObj);
  saveLocalPasswordResetRequests(list);
}

export function getWatchedResetHandles() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_WATCH_HANDLES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function addWatchedResetHandle(username) {
  const clean = normalizeUsername(username).toLowerCase();
  if (!clean || typeof localStorage === 'undefined') return;
  try {
    const list = getWatchedResetHandles().filter((h) => h !== clean);
    list.unshift(clean);
    localStorage.setItem(LOCAL_WATCH_HANDLES_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {}
}

export function clearWatchedResetHandle(username) {
  const clean = normalizeUsername(username).toLowerCase();
  if (typeof localStorage === 'undefined') return;
  try {
    if (!clean) {
      localStorage.removeItem(LOCAL_WATCH_HANDLES_KEY);
      return;
    }
    const list = getWatchedResetHandles().filter((h) => h !== clean);
    localStorage.setItem(LOCAL_WATCH_HANDLES_KEY, JSON.stringify(list));
  } catch {}
}

export async function syncPasswordResetRequestsFromCloud(adminToken = '') {
  const map = {};
  getLocalPasswordResetRequests().forEach((r) => {
    if (r && r.id) map[r.id] = r;
  });

  if (adminToken) {
    try {
      const sqlList = await fetchAllPasswordResetRequestsInSql(adminToken);
      if (Array.isArray(sqlList)) {
        sqlList.forEach((r) => {
          if (r && r.id) map[r.id] = r;
        });
      }
    } catch {}
  }

  try {
    const fbData = await readFromFirebase(FIREBASE_RESET_PATH);
    if (fbData && typeof fbData === 'object') {
      Object.entries(fbData).forEach(([k, val]) => {
        if (val && typeof val === 'object') {
          const id = val.id || k;
          const prev = map[id];
          const prevTs = new Date(prev?.updatedAt || 0).getTime();
          const fbTs = new Date(val.updatedAt || 0).getTime();
          if (!prev || fbTs > prevTs) {
            map[id] = { ...val, id };
          }
        }
      });
    }
  } catch {}

  const merged = Object.values(map).sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
  saveLocalPasswordResetRequests(merged);
  return merged;
}

export async function submitForgotPasswordRequest({
  accountName,
  username,
  lastRememberedPassword = '',
  authUser = null
}) {
  const cleanUsername = normalizeUsername(username);
  const cleanLower = cleanUsername.toLowerCase();
  const cleanName = String(accountName || '').trim();

  if (!cleanName || cleanName.length < 2) {
    return { success: false, message: 'Harap masukkan Nama Anda / Nama Akun terlebih dahulu.' };
  }
  if (!cleanUsername || cleanUsername.length < 3) {
    return { success: false, message: 'Username minimal 3 karakter (huruf, angka, _ . -).' };
  }

  const nowIso = new Date().toISOString();
  const fallbackId = `pwr_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const payload = {
    id: fallbackId,
    userId: authUser?.id || '',
    userEmail: authUser?.email || '',
    accountName: cleanName,
    username: cleanUsername,
    lastRememberedPassword: String(lastRememberedPassword || '').trim() || '-',
    note: 'Pengajuan Lupa Password dari Pengguna / Seller'
  };

  let savedReq = null;
  try {
    const sqlRes = await submitPasswordResetRequestInSql(payload);
    if (sqlRes?.success && sqlRes?.data) {
      savedReq = sqlRes.data;
    } else if (sqlRes?.error && !sqlRes?.networkError) {
      return { success: false, message: sqlRes.error };
    }
  } catch {}

  if (!savedReq) {
    savedReq = {
      ...payload,
      usernameLower: cleanLower,
      status: 'pending',
      tempPassword: null,
      resetBy: null,
      resetAt: null,
      completedAt: null,
      noticeSeen: false,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  upsertLocalResetRequest(savedReq);
  addWatchedResetHandle(cleanLower);

  try {
    await writeToFirebase(`${FIREBASE_RESET_PATH}/${savedReq.id}`, savedReq);
  } catch {}

  try {
    if (authUser?.id) {
      recordUserActivity(
        authUser,
        'PASSWORD_RESET_REQUESTED',
        `Mengajukan reset password untuk @${cleanUsername}`
      );
    }
  } catch {}

  try {
    resetBroadcastChannel?.postMessage({ type: 'PASSWORD_RESET_REQUESTED', request: savedReq });
  } catch {}

  return { success: true, request: savedReq };
}

export async function executeAdminPasswordReset({
  adminToken = '',
  request = null,
  user = null,
  adminName = 'Admin ChaizStore',
  tempPassword = DEFAULT_ADMIN_TEMP_PASSWORD
}) {
  const cleanTemp = String(tempPassword || DEFAULT_ADMIN_TEMP_PASSWORD).trim() || DEFAULT_ADMIN_TEMP_PASSWORD;
  const targetUsername = request?.username || user?.username || '';
  const targetUserId = request?.userId || user?.id || '';
  const targetEmail = request?.userEmail || user?.email || '';
  const targetName = request?.accountName || user?.name || targetUsername || 'Seller';

  const effectiveAdminToken = adminToken || getAdminSession()?.token || '';
  let result = null;
  if (effectiveAdminToken) {
    try {
      const sqlRes = await executeAdminPasswordResetInSql(effectiveAdminToken, {
        requestId: request?.id || '',
        userId: targetUserId,
        username: targetUsername,
        userEmail: targetEmail,
        accountName: targetName,
        tempPassword: cleanTemp
      });
      if (sqlRes?.success && sqlRes?.data) {
        result = sqlRes.data;
      } else if (sqlRes?.error && sqlRes?.status && sqlRes.status !== 401) {
        return { success: false, message: sqlRes.error };
      }
    } catch {}
  }

  const nowIso = new Date().toISOString();
  if (!result) {
    const cleanHandle = normalizeUsername(targetUsername || targetName).replace(/\s+/g, '_');
    const cleanLower = cleanHandle.toLowerCase();
    const { passwordSalt, passwordHash } = await hashUserPassword(cleanTemp);
    const resolvedId = targetUserId || `usr_${cleanLower}`;
    const localUser = {
      ...(user || {}),
      id: resolvedId,
      name: targetName,
      email: targetEmail || `${cleanLower}@chaizstore.id`,
      username: cleanHandle,
      usernameLower: cleanLower,
      usernameVerified: true,
      passwordSalt,
      passwordHash,
      passwordUpdatedAt: nowIso,
      mustChangePassword: true,
      passwordResetAt: nowIso
    };
    const localReq = {
      ...(request || {}),
      id: request?.id || `pwr_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      userId: resolvedId,
      userEmail: localUser.email,
      accountName: targetName,
      username: cleanHandle,
      usernameLower: cleanLower,
      status: 'reset_done',
      tempPassword: cleanTemp,
      resetBy: adminName,
      resetAt: nowIso,
      noticeSeen: false,
      createdAt: request?.createdAt || nowIso,
      updatedAt: nowIso
    };
    result = { success: true, tempPassword: cleanTemp, request: localReq, user: localUser };
    try {
      await saveUserToSql(localUser);
    } catch {}
  }

  const updatedReq = result.request;
  const updatedUser = result.user;

  // Sync credential hashes everywhere (localStorage & Firebase)
  if (updatedUser) {
    try {
      const users = getRegisteredUsers();
      const idx = users.findIndex(
        (u) =>
          (updatedUser.id && u.id === updatedUser.id) ||
          (updatedUser.email && u.email && u.email.toLowerCase() === updatedUser.email.toLowerCase())
      );
      if (idx !== -1) {
        users[idx] = { ...users[idx], ...updatedUser };
      } else {
        users.unshift(updatedUser);
      }
      saveRegisteredUsers(users);
    } catch {}

    try {
      const cleanLower = normalizeUsername(updatedUser.usernameLower || updatedUser.username || '').toLowerCase();
      if (cleanLower && updatedUser.passwordHash && updatedUser.passwordSalt) {
        const rawMap = localStorage.getItem(LOCAL_CRED_KEY);
        const map = rawMap ? JSON.parse(rawMap) : {};
        const credNode = {
          userId: updatedUser.id,
          email: updatedUser.email || '',
          name: updatedUser.name || targetName,
          username: updatedUser.username,
          usernameLower: cleanLower,
          passwordSalt: updatedUser.passwordSalt,
          passwordHash: updatedUser.passwordHash,
          updatedAt: nowIso,
          mustChangePassword: true
        };
        map[cleanLower] = credNode;
        localStorage.setItem(LOCAL_CRED_KEY, JSON.stringify(map));

        updateInFirebase(`registered_users/${updatedUser.id}`, {
          username: updatedUser.username,
          usernameLower: cleanLower,
          usernameVerified: true,
          passwordSalt: updatedUser.passwordSalt,
          passwordHash: updatedUser.passwordHash,
          passwordUpdatedAt: updatedUser.passwordUpdatedAt || nowIso,
          mustChangePassword: true,
          passwordResetAt: updatedUser.passwordResetAt || nowIso
        }).catch(() => {});

        writeToFirebase(`user_credentials/${getFirebaseCredKey(cleanLower)}`, credNode).catch(() => {});
      }
    } catch {}
  }

  if (updatedReq) {
    upsertLocalResetRequest(updatedReq);
    try {
      await writeToFirebase(`${FIREBASE_RESET_PATH}/${updatedReq.id}`, updatedReq);
    } catch {}
    try {
      resetBroadcastChannel?.postMessage({ type: 'PASSWORD_RESET_EXECUTED', request: updatedReq });
    } catch {}
  }

  return { success: true, tempPassword: cleanTemp, request: updatedReq, user: updatedUser };
}

export async function rejectAdminPasswordReset({ adminToken = '', requestId, reason }) {
  if (!requestId) return { success: false, message: 'ID pengajuan tidak ditemukan.' };
  let updated = null;
  if (adminToken) {
    const sqlRes = await rejectPasswordResetRequestInSql(adminToken, requestId, reason);
    if (sqlRes?.success && sqlRes?.data) {
      updated = sqlRes.data;
    }
  }
  const existing = getLocalPasswordResetRequests().find((r) => r.id === requestId);
  const finalObj = updated || {
    ...(existing || { id: requestId }),
    status: 'rejected',
    note: reason || 'Pengajuan ditolak Admin.',
    noticeSeen: true,
    updatedAt: new Date().toISOString()
  };
  upsertLocalResetRequest(finalObj);
  try {
    await updateInFirebase(`${FIREBASE_RESET_PATH}/${requestId}`, finalObj);
  } catch {}
  return { success: true, request: finalObj };
}

export async function checkActivePasswordResetNotice({ authUser = null } = {}) {
  const handlesToCheck = getWatchedResetHandles();
  const userHandle = normalizeUsername(authUser?.usernameLower || authUser?.username || '').toLowerCase();

  // 1. Check SQLite for logged-in user
  if (authUser) {
    try {
      const sqlNotice = await fetchActivePasswordResetNoticeInSql({
        userId: authUser.id || '',
        email: authUser.email || '',
        username: userHandle
      });
      if (sqlNotice && sqlNotice.status === 'reset_done') {
        upsertLocalResetRequest(sqlNotice);
        return sqlNotice;
      }
    } catch {}
  }

  // 2. Check SQLite for watched forgot-password handles (when user is logged out waiting for reset!)
  for (const h of handlesToCheck) {
    try {
      const sqlNotice = await fetchActivePasswordResetNoticeInSql({ username: h });
      if (sqlNotice && sqlNotice.status === 'reset_done') {
        upsertLocalResetRequest(sqlNotice);
        return sqlNotice;
      }
    } catch {}
  }

  // 3. Fallback: localStorage or Firebase
  const local = getLocalPasswordResetRequests();
  const matchedLocal = local.find((r) => {
    if (!r || r.status !== 'reset_done' || r.noticeSeen) return false;
    const rh = String(r.usernameLower || r.username || '').toLowerCase();
    if (authUser) {
      const myEmail = (authUser.email || '').toLowerCase().trim();
      if (authUser.id && r.userId === authUser.id) return true;
      if (myEmail && r.userEmail && r.userEmail.toLowerCase().trim() === myEmail) return true;
      if (userHandle && rh === userHandle) return true;
    }
    return rh && handlesToCheck.includes(rh);
  });
  if (matchedLocal) return matchedLocal;

  try {
    const fbData = await readFromFirebase(FIREBASE_RESET_PATH);
    if (fbData && typeof fbData === 'object') {
      const fbList = Object.values(fbData).filter(Boolean);
      const matchedFb = fbList.find((r) => {
        if (r.status !== 'reset_done' || r.noticeSeen) return false;
        const rh = String(r.usernameLower || r.username || '').toLowerCase();
        if (authUser) {
          const myEmail = (authUser.email || '').toLowerCase().trim();
          if (authUser.id && r.userId === authUser.id) return true;
          if (myEmail && r.userEmail && r.userEmail.toLowerCase().trim() === myEmail) return true;
          if (userHandle && rh === userHandle) return true;
        }
        return rh && handlesToCheck.includes(rh);
      });
      if (matchedFb) {
        upsertLocalResetRequest(matchedFb);
        return matchedFb;
      }
    }
  } catch {}

  return null;
}

export async function acknowledgeResetNotice(resetRequest, { authUser = null, markCompleted = false } = {}) {
  if (!resetRequest?.id) return;
  const userId = authUser?.id || resetRequest.userId || '';
  const username = authUser?.username || resetRequest.username || '';
  const nextObj = {
    ...resetRequest,
    noticeSeen: true,
    ...(markCompleted ? { status: 'completed', completedAt: new Date().toISOString() } : {}),
    updatedAt: new Date().toISOString()
  };
  upsertLocalResetRequest(nextObj);
  if (markCompleted && username) {
    clearWatchedResetHandle(username);
  }
  try {
    await ackPasswordResetNoticeInSql(resetRequest.id, { userId, username, markCompleted });
  } catch {}
  try {
    await updateInFirebase(`${FIREBASE_RESET_PATH}/${resetRequest.id}`, {
      noticeSeen: true,
      ...(markCompleted ? { status: 'completed', completedAt: nextObj.completedAt } : {}),
      updatedAt: nextObj.updatedAt
    });
  } catch {}
}

export async function markMatchingResetRequestsCompleted(authUser) {
  if (!authUser) return;
  const userId = authUser.id || '';
  const email = (authUser.email || '').toLowerCase().trim();
  const handle = normalizeUsername(authUser.usernameLower || authUser.username || '').toLowerCase();
  const all = await syncPasswordResetRequestsFromCloud('').catch(() => getLocalPasswordResetRequests());
  const matches = (all || []).filter((r) => {
    if (!r || (r.status !== 'pending' && r.status !== 'reset_done')) return false;
    const rh = normalizeUsername(r.usernameLower || r.username || '').toLowerCase();
    return (
      (userId && r.userId === userId) ||
      (email && r.userEmail && r.userEmail.toLowerCase().trim() === email) ||
      (handle && rh === handle)
    );
  });
  for (const m of matches) {
    await acknowledgeResetNotice(m, { authUser, markCompleted: true }).catch(() => {});
  }
  if (handle) clearWatchedResetHandle(handle);
}

export async function completeForcedPasswordChange({
  authUser = null,
  resetRequest = null,
  currentTempPassword,
  newPassword,
  confirmNewPassword
}) {
  const cleanTemp = String(currentTempPassword || '').trim();
  if (!cleanTemp) {
    return { success: false, message: 'Masukkan password sementara yang diberikan Admin (contoh: 123456).' };
  }

  let workingUser = authUser;
  if (!workingUser && resetRequest?.username) {
    const loginRes = await loginWithUsernameCredentials(resetRequest.username, cleanTemp);
    if (!loginRes?.matched || !loginRes?.user) {
      return {
        success: false,
        message: loginRes?.message || 'Password sementara salah! Pastikan Anda mengetik 123456 sesuai reset Admin.'
      };
    }
    if (loginRes.banned) {
      return { success: false, message: 'Akun ini sedang terkena sanksi Banned.' };
    }
    workingUser = loginRes.user;
  }

  if (!workingUser) {
    return { success: false, message: 'Akun tidak ditemukan. Silakan masuk terlebih dahulu.' };
  }

  const verifyCheck = await verifyCurrentUserPassword(workingUser, cleanTemp);
  if (!verifyCheck.valid) {
    return {
      success: false,
      message: 'Password sementara tidak cocok! Silakan ketik password reset dari Admin (contoh: 123456).'
    };
  }

  const changeRes = await changeVerifiedPassword(workingUser, {
    currentPassword: cleanTemp,
    newPassword,
    confirmPassword: confirmNewPassword
  });

  if (!changeRes.success) {
    return changeRes;
  }

  const finalFields = {
    ...changeRes.updatedUserFields,
    mustChangePassword: false
  };

  if (resetRequest?.id) {
    await acknowledgeResetNotice(resetRequest, { authUser: workingUser, markCompleted: true });
  } else {
    clearWatchedResetHandle(workingUser.username || '');
  }

  try {
    resetBroadcastChannel?.postMessage({
      type: 'PASSWORD_RESET_USER_COMPLETED',
      userId: workingUser.id,
      username: workingUser.username
    });
  } catch {}

  return {
    success: true,
    loggedInUser: !authUser ? { ...workingUser, ...finalFields } : null,
    updatedUserFields: finalFields
  };
}

export function isResetNoticeMatch(payload, authUser = null) {
  if (!payload || payload.status === 'rejected' || payload.status === 'completed') return false;
  const rh = normalizeUsername(payload.usernameLower || payload.username || '').toLowerCase();
  const watched = getWatchedResetHandles();
  if (watched.length > 0 && rh && watched.includes(rh)) return true;
  if (!authUser) return false;
  const myId = authUser.id || authUser.userId || '';
  const myEmail = (authUser.email || '').toLowerCase().trim();
  const myHandle = normalizeUsername(authUser.usernameLower || authUser.username || '').toLowerCase();
  if (myId && payload.userId && payload.userId === myId) return true;
  if (myEmail && payload.userEmail && String(payload.userEmail).toLowerCase().trim() === myEmail) return true;
  if (myHandle && rh && myHandle === rh) return true;
  return false;
}

export function listenToPasswordResetUpdates(callback) {
  const unsubs = [];

  const handleStorage = (e) => {
    if (e.key === LOCAL_RESET_REQUESTS_KEY) {
      callback?.({ type: 'STORAGE' });
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    unsubs.push(() => window.removeEventListener('storage', handleStorage));
  }

  let bc = null;
  try {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      bc = new BroadcastChannel('chaiz_admin_sync');
      bc.onmessage = (ev) => {
        if (
          ev.data?.type === 'PASSWORD_RESET_REQUESTED' ||
          ev.data?.type === 'PASSWORD_RESET_EXECUTED' ||
          ev.data?.type === 'PASSWORD_RESET_USER_COMPLETED'
        ) {
          if (ev.data.request) upsertLocalResetRequest(ev.data.request);
          callback?.(ev.data);
        }
      };
      unsubs.push(() => {
        try {
          bc?.close();
        } catch {}
      });
    }
  } catch {}

  try {
    const unsubFb = listenToFirebase(FIREBASE_RESET_PATH, (data) => {
      if (data && typeof data === 'object') {
        const list = Object.values(data).filter(Boolean);
        saveLocalPasswordResetRequests(list);
        callback?.({ type: 'FIREBASE', requests: list });
      }
    });
    if (typeof unsubFb === 'function') unsubs.push(unsubFb);
  } catch {}

  return () => {
    unsubs.forEach((fn) => fn && fn());
  };
}
