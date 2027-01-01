// ===================================================================
// CHAIZSTORE DEDICATED SQL & NODE.JS BACKEND CLIENT ADAPTER
// Connects React frontend directly to Express + SQLite/PostgreSQL Engine
// High Performance, Sub-10ms Queries, Zero Browser Socket Limitations
// ===================================================================

const DEFAULT_LOCAL_API = 'http://127.0.0.1:3005';
let activeBackendUrl = null;

export function getSqlApiBaseUrl() {
  if (activeBackendUrl) return activeBackendUrl;
  if (typeof window === 'undefined') return DEFAULT_LOCAL_API;

  // 1. Cek environment variable jika didefinisikan di .env
  const metaEnv = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : null;
  if (metaEnv?.VITE_BACKEND_URL && metaEnv.VITE_BACKEND_URL.trim()) {
    return metaEnv.VITE_BACKEND_URL.trim().replace(/\/+$/, '');
  }
  if (metaEnv?.VITE_SQL_API_URL && metaEnv.VITE_SQL_API_URL.trim()) {
    return metaEnv.VITE_SQL_API_URL.trim().replace(/\/+$/, '');
  }

  // 2. Default: gunakan origin browser (terhubung via reverse proxy / Vite proxy ke port 3005)
  return window.location.origin;
}

let isSqlChecked = false;
let isSqlAvailable = false;
let lastCheckTime = 0;

/**
 * Periksa apakah server backend Node.js + SQLite sedang aktif (Circuit Breaker)
 */
export async function checkSqlBackendHealth() {
  const now = Date.now();
  if (isSqlChecked && isSqlAvailable && now - lastCheckTime < 10000) {
    return true;
  }

  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const tryUrls = isHttps
    ? [getSqlApiBaseUrl()]
    : [
        getSqlApiBaseUrl(),
        typeof window !== 'undefined' ? `http://${window.location.hostname}:3005` : 'http://127.0.0.1:3005',
        'http://127.0.0.1:3005',
        DEFAULT_LOCAL_API
      ];

  const uniqueUrls = [...new Set(tryUrls.filter(Boolean))];

  for (const url of uniqueUrls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);

      const res = await fetch(`${url}/health`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        activeBackendUrl = url;
        isSqlChecked = true;
        lastCheckTime = now;
        isSqlAvailable = true;
        return true;
      }
    } catch (_) {}
  }

  isSqlChecked = true;
  lastCheckTime = now;
  isSqlAvailable = false;
  return false;
}

function getCandidateUrls() {
  const current = getSqlApiBaseUrl();
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return [current].filter(Boolean);
  }
  const direct = typeof window !== 'undefined' ? `http://${window.location.hostname}:3005` : 'http://127.0.0.1:3005';
  return [...new Set([current, direct, 'http://127.0.0.1:3005', DEFAULT_LOCAL_API].filter(Boolean))];
}

/**
 * 1. Ambil Riwayat Transaksi Privat dari Database Node/SQLite
 */
export async function fetchUserTransactionsFromSql(userEmailOrKey) {
  if (!userEmailOrKey) return null;
  const clean = encodeURIComponent(String(userEmailOrKey).toLowerCase().trim());
  const urls = getCandidateUrls();

  for (const baseUrl of urls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      const res = await fetch(`${baseUrl}/api/transactions/user/${clean}`, {
        headers: { 'Accept': 'application/json' },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.success && Array.isArray(data.data)) {
          activeBackendUrl = baseUrl;
          isSqlAvailable = true;
          return data.data;
        }
      }
    } catch (err) {}
  }
  return null;
}

/**
 * 2. Ambil Semua Transaksi untuk Admin Dashboard dari Server Dedicated
 */
export async function fetchAllTransactionsFromSql() {
  const urls = getCandidateUrls();

  for (const baseUrl of urls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      const res = await fetch(`${baseUrl}/api/transactions`, {
        headers: { 'Accept': 'application/json' },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.success && Array.isArray(data.data)) {
          activeBackendUrl = baseUrl;
          isSqlAvailable = true;
          return data.data;
        }
      }
    } catch (err) {}
  }
  return null;
}

/**
 * 3. Simpan Transaksi Baru ke Database Dedicated
 * Memicu WebSocket 0ms ke seluruh Admin yang sedang membuka panel!
 */
export async function createTransactionInSql(transactionData) {
  const urls = getCandidateUrls();

  for (const baseUrl of urls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(`${baseUrl}/api/transactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(transactionData),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.success && (data.data || data.transaction)) {
          activeBackendUrl = baseUrl;
          isSqlAvailable = true;
          return data.data || data.transaction;
        }
      }
    } catch (err) {}
  }
  return null;
}

/**
 * 4. Update Status Transaksi di Backend (Fulfill / Reject / Note)
 */
export async function updateTransactionInSql(patchData) {
  const id = patchData?.id;
  if (!id) return null;
  const urls = getCandidateUrls();

  for (const baseUrl of urls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(`${baseUrl}/api/transactions/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(patchData),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.success) {
          activeBackendUrl = baseUrl;
          isSqlAvailable = true;
          return data.data || data.transaction;
        }
      }
    } catch (err) {}
  }
  return null;
}

/**
 * 4B. Refund Dana Pesanan ke Dompet / Manual
 */
export async function refundTransactionInSql(orderId, payload = {}) {
  if (!orderId) return { success: false, error: 'Order ID tidak valid.' };
  return fetchSqlJsonDetailed(`/api/transactions/${encodeURIComponent(String(orderId).trim())}/refund`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, 12000);
}

/**
 * 5. Hapus Foto Bukti di Database Server
 */
export async function deleteTransactionProofInSql(id) {
  if (!id) return false;
  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/transactions/${encodeURIComponent(id)}/proof`, {
      method: 'DELETE'
    });
    return res.ok;
  } catch (err) {
    return false;
  }
}

/**
 * 6. Hapus Satu Transaksi / Bersihkan Seluruh Transaksi di Database Server
 */
export async function deleteTransactionInSql(id) {
  if (!id) return false;
  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/transactions/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    return res.ok;
  } catch (err) {
    return false;
  }
}

export async function clearAllTransactionsInSql() {
  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/transactions`, {
      method: 'DELETE'
    });
    return res.ok;
  } catch (err) {
    return false;
  }
}

/**
 * 7. Sinkronisasi Profil User ke Database Dedicated
 */
export async function syncUserToSql(user) {
  if (!user) return null;
  const res = await fetchSqlJson('/api/users', {
    method: 'POST',
    body: JSON.stringify(user)
  }, 6000);
  return res?.data || res?.user || null;
}

export const saveUserToSql = syncUserToSql;

/**
 * 8. Ambil Semua Registered Users dari Database Dedicated
 */
export async function fetchAllUsersFromSql() {
  const res = await fetchSqlJson('/api/users', {}, 6000);
  return res && Array.isArray(res.data) ? res.data : null;
}

/**
 * 9. Update Ban Status di Database Dedicated
 */
export async function banUserInSql(id, banStatus) {
  if (!id) return false;
  const res = await fetchSqlJson(`/api/users/${encodeURIComponent(id)}/ban`, {
    method: 'PUT',
    body: JSON.stringify(banStatus)
  }, 6000);
  return Boolean(res?.success);
}

/**
 * 9B. Update Status Centang Biru (Terverifikasi Khusus / Admin) pada User
 */
export async function updateUserVerifiedBadgeInSql(id, isOfficialVerified) {
  if (!id) return null;
  const isBlue = Boolean(isOfficialVerified);
  const res = await fetchSqlJson(`/api/users/${encodeURIComponent(id)}/verify-badge`, {
    method: 'PUT',
    body: JSON.stringify({
      isOfficialVerified: isBlue,
      verifiedBadge: isBlue ? 'blue' : 'green'
    })
  }, 6000);
  return res?.data || null;
}

/**
 * 10. Hapus User dari Database Dedicated
 */
export async function deleteUserFromSql(id) {
  if (!id) return false;
  const res = await fetchSqlJson(`/api/users/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  }, 6000);
  return Boolean(res?.success);
}

/**
 * 11. Ambil Kunjungan Permanen dari Database Dedicated
 */
export async function fetchAllVisitsFromSql() {
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/visits`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.data)) {
        return data.data;
      }
    }
  } catch (err) {}
  return null;
}

/**
 * 12. Simpan Kunjungan Permanen ke Database Dedicated
 */
export async function saveVisitToSql(visit) {
  if (!visit) return null;
  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/visits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(visit)
    });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (err) {}
  return null;
}

/**
 * 13. Ambil Activity Logs dari Database Dedicated
 */
export async function fetchAllActivitiesFromSql(limit = 100) {
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/activities?limit=${limit}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.data)) {
        return data.data;
      }
    }
  } catch (err) {}
  return null;
}

/**
 * 14. Simpan Activity Log ke Database Dedicated
 */
export async function saveActivityToSql(act) {
  if (!act) return null;
  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/activities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(act)
    });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (err) {}
  return null;
}

// ===================================================================
// DEPOSIT REPOSITORY CALLS (DOMPET)
// ===================================================================

export async function createDepositInSql(dep) {
  if (!dep) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/deposits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dep)
    });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (err) {
    console.warn('Failed to save deposit in SQL:', err.message);
  }
  return null;
}

export async function fetchAllDepositsFromSql() {
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/deposits`, {
      headers: { 'Accept': 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.data)) {
        return data.data;
      }
    }
  } catch (err) {
    console.warn('Failed to fetch deposits from SQL:', err.message);
  }
  return null;
}

export async function fetchUserDepositsFromSql(userEmailOrKey) {
  if (!userEmailOrKey) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  const clean = encodeURIComponent(String(userEmailOrKey).toLowerCase().trim());
  try {
    const res = await fetch(`${baseUrl}/api/deposits/user/${clean}`, {
      headers: { 'Accept': 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.data)) {
        return data.data;
      }
    }
  } catch (err) {
    console.warn('Failed to fetch user deposits from SQL:', err.message);
  }
  return null;
}

export async function updateDepositInSql(id, patch) {
  if (!id || !patch) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/deposits/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (err) {
    console.warn('Failed to update deposit in SQL:', err.message);
  }
  return null;
}

// ===================================================================
// VOUCHER REPOSITORY CALLS (GUDANG VOUCHER & 1X PAKAI HANGUS)
// ===================================================================

export async function fetchAllVouchersFromSql() {
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${baseUrl}/api/vouchers`, {
      headers: { 'Accept': 'application/json' },
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.data)) {
        return data.data;
      }
    }
  } catch (err) {}
  return null;
}

export async function checkVoucherInSql(code) {
  if (!code) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  const clean = encodeURIComponent(String(code).trim().toUpperCase().replace(/\s+/g, ''));
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${baseUrl}/api/vouchers/check/${clean}`, {
      headers: { 'Accept': 'application/json' },
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (err) {}
  return null;
}

export async function saveVoucherInSql(voucher) {
  if (!voucher) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/vouchers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(voucher)
    });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (err) {}
  return null;
}

export async function useVoucherInSql(codeOrId, usedBy = 'Pelanggan', usedOrder = '') {
  if (!codeOrId) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/vouchers/use`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ code: codeOrId, id: codeOrId, usedBy, usedOrder })
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success) {
      return { success: true, data: data.data };
    }
    if (res.status === 409 && data) {
      return { success: false, reason: data.reason, data: data.data };
    }
  } catch (err) {}
  return null;
}

export async function toggleVoucherInSql(idOrCode) {
  if (!idOrCode) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/vouchers/${encodeURIComponent(idOrCode)}/toggle`, {
      method: 'PATCH',
      headers: { 'Accept': 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (err) {}
  return null;
}

export async function deleteVoucherInSql(idOrCode) {
  if (!idOrCode) return false;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return false;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/vouchers/${encodeURIComponent(idOrCode)}`, {
      method: 'DELETE'
    });
    return res.ok;
  } catch (err) {
    return false;
  }
}

export async function clearUsedVouchersInSql() {
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return false;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/vouchers/used/clear`, {
      method: 'DELETE'
    });
    return res.ok;
  } catch (err) {
    return false;
  }
}

// ===================================================================
// DATA BACKUPS & RESTORE API CALLS (SQLITE SERVER)
// ===================================================================

export async function fetchAllBackupsFromSql() {
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/backups`, { headers: { 'Accept': 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && Array.isArray(data.data)) {
        return data.data;
      }
    }
  } catch (_) {}
  return null;
}

export async function fetchBackupDetailFromSql(id) {
  if (!id) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/backups/${encodeURIComponent(id)}`, {
      headers: { 'Accept': 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (_) {}
  return null;
}

export async function createBackupInSql(snapshot) {
  if (!snapshot) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/backups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(snapshot)
    });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch (_) {}
  return null;
}

export async function restoreBackupInSql(payload) {
  if (!payload) return null;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return null;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/backups/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ data: payload })
    });
    if (res.ok) {
      const data = await res.json();
      return data?.counts || null;
    }
  } catch (_) {}
  return null;
}

export async function deleteBackupFromSql(id) {
  if (!id) return false;
  const isHealthy = await checkSqlBackendHealth();
  if (!isHealthy) return false;

  const baseUrl = getSqlApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/backups/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    return res.ok;
  } catch (_) {
    return false;
  }
}

// ===================================================================
// ADMIN AUTHENTICATION API (SQL DATABASE BACKED)
// ===================================================================

export async function adminLoginViaSql(username, password, pin = '') {
  const urls = getCandidateUrls();
  let lastError = 'Server database tidak terjangkau. Pastikan server backend Node.js aktif.';

  for (const baseUrl of urls) {
    try {
      const payload = { username, password };
      if (pin) payload.pin = String(pin).trim();
      const res = await fetch(`${baseUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.status === 404) {
        lastError = 'Endpoint /api/admin/login tidak tersedia (HTTP 404).';
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        return {
          success: true,
          requiresPin: Boolean(data.requiresPin),
          challengeToken: data.challengeToken || null,
          token: data.token || null,
          admin: data.admin
        };
      }
      return { success: false, error: data.error || 'Username atau password admin salah!' };
    } catch (e) {
      lastError = e.message;
    }
  }

  return { success: false, error: `Gagal terhubung ke database server: ${lastError}` };
}

export async function verifyAdminPinViaSql({ challengeToken = '', username = '', password = '', pin = '' } = {}) {
  const urls = getCandidateUrls();
  let lastError = 'Server database tidak terjangkau.';

  for (const baseUrl of urls) {
    try {
      const res = await fetch(`${baseUrl}/api/admin/verify-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken, username, password, pin: String(pin || '').trim() })
      });
      if (res.status === 404) {
        lastError = 'Endpoint /api/admin/verify-pin tidak tersedia (HTTP 404).';
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.token) {
        return { success: true, token: data.token, admin: data.admin };
      }
      return { success: false, error: data.error || 'PIN Keamanan salah!' };
    } catch (e) {
      lastError = e.message;
    }
  }

  return { success: false, error: `Gagal terhubung ke database server: ${lastError}` };
}

export async function verifyAdminSessionViaSql(token) {
  if (!token) return { valid: false };
  const urls = getCandidateUrls();

  for (const baseUrl of urls) {
    try {
      const res = await fetch(`${baseUrl}/api/admin/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ token })
      });
      if (res.status === 404) continue;
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.success && data.admin) {
          return { valid: true, admin: data.admin };
        }
      }
      if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 503) {
        return { valid: false };
      }
    } catch (_) {}
  }

  return { valid: false };
}

export async function changeAdminPasswordViaSql(token, oldPassword, newUsername, newPassword) {
  if (!token) return { success: false, error: 'Sesi admin tidak sah' };
  const urls = getCandidateUrls();
  let lastError = 'Server database tidak merespons';

  for (const baseUrl of urls) {
    try {
      const res = await fetch(`${baseUrl}/api/admin/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ token, oldPassword, newUsername, newPassword })
      });
      if (res.status === 404) {
        lastError = 'Endpoint /api/admin/change-password tidak tersedia (HTTP 404).';
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        return { success: true, token: data.token, admin: data.admin };
      }
      return { success: false, error: data.error || 'Gagal mengubah password' };
    } catch (e) {
      lastError = `Koneksi ke database server gagal: ${e.message}`;
    }
  }

  return { success: false, error: lastError };
}

export async function changeAdminPinViaSql(token, oldPin, newPin) {
  if (!token) return { success: false, error: 'Sesi admin tidak sah' };
  const urls = getCandidateUrls();
  let lastError = 'Server database tidak merespons';

  for (const baseUrl of urls) {
    try {
      const res = await fetch(`${baseUrl}/api/admin/change-pin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ token, oldPin: String(oldPin || '').trim(), newPin: String(newPin || '').trim() })
      });
      if (res.status === 404) {
        lastError = 'Endpoint /api/admin/change-pin tidak tersedia (HTTP 404).';
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        return { success: true, token: data.token, admin: data.admin };
      }
      return { success: false, error: data.error || 'Gagal mengubah PIN' };
    } catch (e) {
      lastError = `Koneksi ke database server gagal: ${e.message}`;
    }
  }

  return { success: false, error: lastError };
}

export async function adminLogoutViaSql(token) {
  if (!token) return;
  const urls = getCandidateUrls();

  for (const baseUrl of urls) {
    try {
      const res = await fetch(`${baseUrl}/api/admin/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ token })
      });
      if (res.status !== 404) break;
    } catch (_) {}
  }
}

// ===================================================================
// TRANSACTION LIVE CHAT API CALLS (WHATSAPP-STYLE + 3-DAY AUTO CLEAN)
// ===================================================================

async function fetchSqlJson(path, options = {}, timeoutMs = 3500) {
  const urls = getCandidateUrls();
  for (const baseUrl of urls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
          'Accept': 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {})
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data && data.success) {
          activeBackendUrl = baseUrl;
          isSqlAvailable = true;
          return data;
        }
      }
    } catch (_) {}
  }
  return null;
}

export async function fetchTransactionChatMessages(orderId) {
  if (!orderId) return null;
  return fetchSqlJson(`/api/chats/${encodeURIComponent(String(orderId).trim())}`);
}

export async function sendTransactionChatMessage(orderId, payload) {
  if (!orderId || !payload?.message) return null;
  return fetchSqlJsonDetailed(`/api/chats/${encodeURIComponent(String(orderId).trim())}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, 10000);
}

export async function markTransactionChatRead(orderId, readerRole = 'customer') {
  if (!orderId) return null;
  return fetchSqlJson(`/api/chats/${encodeURIComponent(String(orderId).trim())}/read`, {
    method: 'POST',
    body: JSON.stringify({ readerRole })
  });
}

export async function fetchAdminChatThreads() {
  return fetchSqlJson('/api/chats/threads');
}

export async function fetchUserChatSummaries({ userKey = null, email = null, orderIds = [] } = {}) {
  return fetchSqlJson('/api/chats/user-summary', {
    method: 'POST',
    body: JSON.stringify({ userKey, email, orderIds })
  });
}

export async function cleanupExpiredChatsInSql(days = 3) {
  return fetchSqlJson('/api/chats/cleanup', {
    method: 'POST',
    body: JSON.stringify({ days, force: true })
  });
}

export async function updateChatSettingsInSql(settings) {
  return fetchSqlJson('/api/chats/settings', {
    method: 'PATCH',
    body: JSON.stringify(settings || {})
  });
}

export async function deleteTransactionChatThreadInSql(orderId) {
  if (!orderId) return null;
  return fetchSqlJson(`/api/chats/${encodeURIComponent(String(orderId).trim())}`, {
    method: 'DELETE'
  });
}

// ===================================================================
// SELLER STORES & PAYROLL API CALLS
// ===================================================================

export async function fetchAllSellerStoresFromSql() {
  const res = await fetchSqlJson('/api/seller-stores', {}, 8000);
  return Array.isArray(res?.data) ? res.data : null;
}

export async function saveSellerStoreInSql(store) {
  if (!store || !store.storeName) return null;
  const res = await fetchSqlJson('/api/seller-stores', {
    method: 'POST',
    body: JSON.stringify(store)
  }, 8000);
  return res?.data || null;
}

export async function paySellerSalaryInSql(payload) {
  if (!payload || !payload.amount) return null;
  return fetchSqlJson('/api/deposits/seller-salary', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function reviewSellerStoreInSql(storeId, payload) {
  if (!storeId) return null;
  return fetchSqlJson(`/api/seller-stores/${encodeURIComponent(storeId)}/review`, {
    method: 'PATCH',
    body: JSON.stringify(payload || {})
  });
}

export async function deductSellerWalletInSql(sellerId, payload) {
  if (!sellerId || !payload?.amount) return null;
  return fetchSqlJson(`/api/seller-stores/${encodeURIComponent(sellerId)}/deduct-wallet`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function fetchAllSellerWithdrawalsFromSql() {
  const res = await fetchSqlJson('/api/seller-withdrawals');
  return Array.isArray(res?.data) ? res.data : null;
}

export async function createSellerWithdrawalInSql(payload) {
  if (!payload || !payload.amount) return null;
  return fetchSqlJson('/api/seller-withdrawals', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function processSellerWithdrawalInSql(id, payload) {
  if (!id) return null;
  return fetchSqlJson(`/api/seller-withdrawals/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload || {})
  });
}

export async function fetchUserByUsernameFromSql(username) {
  const clean = String(username || '').trim().replace(/^@+/, '');
  if (!clean) return null;
  const res = await fetchSqlJson(`/api/users/by-username/${encodeURIComponent(clean)}`);
  return res?.data || null;
}

export async function fetchAllProductRatingsFromSql() {
  const res = await fetchSqlJson('/api/product-ratings');
  return Array.isArray(res?.data) ? res.data : null;
}

export async function saveProductRatingInSql(rating) {
  if (!rating || !rating.productId) return null;
  const res = await fetchSqlJson('/api/product-ratings', {
    method: 'POST',
    body: JSON.stringify(rating)
  });
  return res || null;
}

// ===================================================================
// SELLER PRODUCTS & GOOGLE DRIVE 5TB IMAGE BRIDGE API CALLS
// ===================================================================

export function extractReadableErrorMessage(raw, fallback = 'Terjadi kesalahan sistem.') {
  if (!raw) return fallback;
  if (typeof raw === 'string') return raw.trim() || fallback;
  if (raw instanceof Error) return raw.message || fallback;
  if (typeof raw === 'object') {
    if (typeof raw.error === 'string' && raw.error.trim()) return raw.error.trim();
    if (raw.error && typeof raw.error === 'object') {
      const nested = raw.error.message || raw.error.msg || raw.error.error || raw.error.code;
      if (typeof nested === 'string' && nested.trim()) return nested.trim();
    }
    const candidate = raw.message || raw.msg || raw.detail || raw.reason || raw.code;
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return fallback;
}

async function fetchSqlJsonDetailed(path, options = {}, timeoutMs = 15000) {
  const urls = getCandidateUrls();
  let lastErrorPayload = null;

  for (const baseUrl of urls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: {
          'Accept': 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {})
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const data = await res.json().catch(() => null);
      if (res.ok && data && data.success) {
        activeBackendUrl = baseUrl;
        isSqlAvailable = true;
        return data;
      }
      const readableErr = extractReadableErrorMessage(
        data,
        res.status === 404
          ? 'Layanan server tidak ditemukan (HTTP 404).'
          : `Permintaan gagal (HTTP ${res.status}).`
      );
      if (res.status === 404 || res.status >= 500) {
        lastErrorPayload = {
          ...(data && typeof data === 'object' ? data : {}),
          success: false,
          status: res.status,
          error: readableErr
        };
        continue;
      }
      if (data && typeof data === 'object' && (data.error || data.code || data.message)) {
        lastErrorPayload = { ...data, success: false, status: res.status, error: readableErr };
        if (res.status >= 400 && res.status < 500) {
          return lastErrorPayload;
        }
      }
    } catch (_) {}
  }

  return (
    lastErrorPayload || {
      success: false,
      error: 'Server backend SQLite tidak merespons. Pastikan koneksi internet & server aktif.'
    }
  );
}

export async function fetchGdrivePublicStatusInSql() {
  return fetchSqlJson('/api/seller-products/gdrive-status', {}, 5000);
}

export async function fetchAdminGdriveSettingsInSql(adminToken) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/admin/gdrive-settings', {
    headers: { 'Authorization': `Bearer ${adminToken}` }
  }, 6000);
}

export async function saveAdminGdriveSettingsInSql(adminToken, payload) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/admin/gdrive-settings', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify(payload || {})
  }, 8000);
}

export async function testAdminGdriveConnectionInSql(adminToken, payload = {}) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/admin/gdrive-settings/test', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify(payload || {})
  }, 24000);
}

export async function uploadSellerProductImageToGdriveInSql(payload) {
  return fetchSqlJsonDetailed('/api/seller-products/upload-image', {
    method: 'POST',
    body: JSON.stringify(payload || {})
  }, 45000);
}

export const uploadAdminMediaToGdriveInSql = uploadSellerProductImageToGdriveInSql;

export async function fetchAllSellerProductsFromSql() {
  const res = await fetchSqlJson('/api/seller-products', {}, 8000);
  return Array.isArray(res?.data) ? res.data : null;
}

export async function saveSellerProductInSql(product) {
  if (!product || !product.name || !product.sellerId) return null;
  const res = await fetchSqlJson('/api/seller-products', {
    method: 'POST',
    body: JSON.stringify(product)
  }, 8000);
  return res?.data || null;
}

export async function updateSellerProductInSql(productId, partialData) {
  if (!productId) return null;
  const res = await fetchSqlJson(`/api/seller-products/${encodeURIComponent(productId)}`, {
    method: 'PATCH',
    body: JSON.stringify(partialData || {})
  }, 8000);
  return res?.data || null;
}

export async function deleteSellerProductInSql(productId) {
  if (!productId) return null;
  return fetchSqlJson(`/api/seller-products/${encodeURIComponent(productId)}`, {
    method: 'DELETE'
  }, 10000);
}

export async function moderateSellerProductInSql(productId, adminToken, { action = 'review', note = '', productData = null } = {}) {
  if (!productId) return { success: false, error: 'Product ID wajib diisi.' };
  if (!adminToken) return { success: false, status: 401, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed(`/api/admin/seller-products/${encodeURIComponent(productId)}/moderate`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ action, note, productData })
  }, 10000);
}

export async function deleteSellerProductByAdminInSql(productId, adminToken) {
  if (!productId) return { success: false, error: 'Product ID wajib diisi.' };
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed(`/api/admin/seller-products/${encodeURIComponent(productId)}`, {
    method: 'DELETE',
    headers: { 'Authorization': `Bearer ${adminToken}` }
  }, 12000);
}

/**
 * 17. Password Reset Requests (Lupa Password -> Admin Reset 123456)
 */
export async function submitPasswordResetRequestInSql(payload) {
  return fetchSqlJsonDetailed('/api/password-resets', {
    method: 'POST',
    body: JSON.stringify(payload || {})
  }, 8000);
}

export async function fetchAllPasswordResetRequestsInSql(adminToken) {
  if (!adminToken) return null;
  const res = await fetchSqlJson('/api/password-resets', {
    headers: { 'Authorization': `Bearer ${adminToken}` }
  }, 8000);
  return Array.isArray(res?.data) ? res.data : null;
}

export async function fetchActivePasswordResetNoticeInSql({ userId = '', email = '', username = '' } = {}) {
  const qs = new URLSearchParams({
    ...(userId ? { userId } : {}),
    ...(email ? { email } : {}),
    ...(username ? { username } : {})
  }).toString();
  const res = await fetchSqlJson(`/api/password-resets/active${qs ? `?${qs}` : ''}`, {}, 6000);
  return res?.data || null;
}

export async function executeAdminPasswordResetInSql(adminToken, payload) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/admin/password-resets/execute', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify(payload || {})
  }, 10000);
}

export async function rejectPasswordResetRequestInSql(adminToken, requestId, reason) {
  if (!adminToken || !requestId) return { success: false, error: 'Parameter tidak lengkap.' };
  return fetchSqlJsonDetailed(`/api/admin/password-resets/${encodeURIComponent(requestId)}/reject`, {
    method: 'PATCH',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ reason })
  }, 8000);
}

export async function ackPasswordResetNoticeInSql(requestId, payload = {}) {
  if (!requestId) return null;
  return fetchSqlJson(`/api/password-resets/${encodeURIComponent(requestId)}/ack`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, 6000);
}

// ===================================================================
// SELLER INCOMING ORDERS (PESANAN MASUK & PROSES MANUAL/INSTANT)
// ===================================================================

export async function fetchSellerIncomingOrdersFromSql(sellerId, storeName = '') {
  if (!sellerId) return null;
  const qs = storeName ? `?storeName=${encodeURIComponent(storeName)}` : '';
  const res = await fetchSqlJson(`/api/transactions/seller/${encodeURIComponent(sellerId)}${qs}`, {}, 8000);
  return Array.isArray(res?.data) ? res.data : null;
}

export async function processSellerOrderInSql(orderId, payload = {}) {
  if (!orderId) return { success: false, error: 'Order ID tidak valid.' };
  return fetchSqlJsonDetailed(`/api/seller/orders/${encodeURIComponent(orderId)}/process`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, 12000);
}

// ===================================================================
// DIRECT CHATME (CS CHAIZ / DEVELOPER ADMIN / CUSTOMER <-> SELLER)
// ===================================================================

export async function fetchDirectChatThreadsFromSql({ userId = '', email = '', sellerId = '', role = '' } = {}) {
  const qs = new URLSearchParams(
    Object.entries({ userId, email, sellerId, role }).filter(([, v]) => Boolean(v))
  ).toString();
  return fetchSqlJson(`/api/direct-chats/threads${qs ? `?${qs}` : ''}`, {}, 8000);
}

export async function fetchDirectChatUnreadFromSql({ userId = '', email = '', sellerId = '' } = {}) {
  const qs = new URLSearchParams(
    Object.entries({ userId, email, sellerId }).filter(([, v]) => Boolean(v))
  ).toString();
  return fetchSqlJson(`/api/direct-chats/unread${qs ? `?${qs}` : ''}`, {}, 6000);
}

export async function openDirectChatThreadInSql(payload = {}) {
  return fetchSqlJson('/api/direct-chats/threads/open', {
    method: 'POST',
    body: JSON.stringify(payload)
  }, 8000);
}

export async function fetchDirectChatMessagesFromSql(threadId) {
  if (!threadId) return null;
  return fetchSqlJson(`/api/direct-chats/${encodeURIComponent(threadId)}/messages`, {}, 8000);
}

export async function sendDirectChatMessageInSql(threadId, payload = {}) {
  if (!threadId || !payload?.message) return null;
  return fetchSqlJsonDetailed(`/api/direct-chats/${encodeURIComponent(threadId)}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, 10000);
}

export async function markDirectChatReadInSql(threadId, readerRole = 'customer') {
  if (!threadId) return null;
  return fetchSqlJson(`/api/direct-chats/${encodeURIComponent(threadId)}/read`, {
    method: 'POST',
    body: JSON.stringify({ readerRole })
  }, 6000);
}

export async function deleteDirectChatThreadInSql(threadId) {
  if (!threadId) return null;
  return fetchSqlJson(`/api/direct-chats/${encodeURIComponent(threadId)}`, {
    method: 'DELETE'
  }, 6000);
}

// ===================================================================
// WHATSAPP BOT 24 JAM & STRUK OTOMATIS API
// ===================================================================

export async function fetchWaBotStatusViaSql(adminToken) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/wa-bot/status', {
    method: 'GET',
    headers: { 'Authorization': `Bearer ${adminToken}` }
  }, 7000);
}

export async function activateWaBotViaSql(adminToken, { botName = '', botPhone = '' } = {}) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/wa-bot/activate', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({
      botName: String(botName || '').trim(),
      botPhone: String(botPhone || '').trim()
    })
  }, 10000);
}

export async function disconnectWaBotViaSql(adminToken) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/wa-bot/disconnect', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({})
  }, 10000);
}

export async function sendWaBotReceiptViaSql(payload = {}, adminToken = '') {
  const headers = adminToken ? { 'Authorization': `Bearer ${adminToken}` } : {};
  return fetchSqlJsonDetailed('/api/wa-bot/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload || {})
  }, 10000);
}

export async function saveWaBotPaymentConfigViaSql(adminToken, paymentConfig = {}) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/wa-bot/payment-config', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ paymentConfig })
  }, 10000);
}

export async function sendWaBotPaymentTestViaSql(adminToken, phone = '') {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/wa-bot/payment-test', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ phone: String(phone || '').trim() })
  }, 10000);
}

export async function saveWaBotAiConfigViaSql(adminToken, aiConfig = {}) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/wa-bot/ai-config', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ aiConfig })
  }, 10000);
}

export async function testWaBotAiReplyViaSql(adminToken, message = '') {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/wa-bot/ai-test', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ message: String(message || '').trim() })
  }, 15000);
}

// ===================================================================
// GRANULAR PRODUCTS & GUDANG RESTOCK SYNC API
// ===================================================================

export async function fetchProductsFromSql() {
  const res = await fetchSqlJson('/api/products', { method: 'GET' }, 7000);
  return Array.isArray(res?.data) ? res.data : null;
}

export async function mutateProductInSql(mutation = {}, adminToken = '') {
  const headers = adminToken ? { 'Authorization': `Bearer ${adminToken}` } : {};
  return fetchSqlJsonDetailed('/api/products', {
    method: 'POST',
    headers,
    body: JSON.stringify(mutation || {})
  }, 10000);
}

// ===================================================================
// CHAIZPAY SELF-HOSTED QRIS PAYMENT GATEWAY ADMIN API
// ===================================================================

export async function fetchGatewayConfigViaSql(adminToken) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/admin/gateway-config', {
    method: 'GET',
    headers: { 'Authorization': `Bearer ${adminToken}` }
  }, 8000);
}

export async function saveGatewayConfigViaSql(adminToken, config = {}) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/admin/gateway-config', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ config })
  }, 10000);
}

export async function fetchGatewaySessionsViaSql(adminToken, limit = 50) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed(`/api/admin/gateway-sessions?limit=${encodeURIComponent(limit)}`, {
    method: 'GET',
    headers: { 'Authorization': `Bearer ${adminToken}` }
  }, 8000);
}

export async function confirmGatewaySessionViaSql(adminToken, paymentId, note = '') {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/admin/gateway-confirm', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ paymentId, note })
  }, 10000);
}

export async function testGatewayWebhookViaSql(adminToken, { text = '', amount = null, applyMatch = false } = {}) {
  if (!adminToken) return { success: false, error: 'Token sesi admin tidak ditemukan.' };
  return fetchSqlJsonDetailed('/api/admin/gateway-test-webhook', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${adminToken}` },
    body: JSON.stringify({ text, amount, applyMatch: Boolean(applyMatch) })
  }, 10000);
}
