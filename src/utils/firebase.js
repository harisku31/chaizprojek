// ===================================================================
// CHAIZSTORE CLOUD SYNC ENGINE (Firebase Realtime Database)
// Ultra-lightweight native Web Standards (Fetch + EventSource SSE)
// Quota-optimized: HTTP/2 SSE + Request Coalescing + Bounded Queries
// ===================================================================

export const FIREBASE_DB_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';

// In-flight GET request deduplication & short response TTL cache
const inFlightReads = new Map();
const recentReadCache = new Map();

// Helper: Network fetch with automatic exponential backoff retry (up to 3 attempts)
async function fetchWithRetry(url, options, maxRetries = 2) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        return { success: true, res };
      }
      if (attempt === maxRetries) {
        return { success: false, status: res.status };
      }
    } catch (err) {
      clearTimeout(timeoutId);
      if (attempt === maxRetries) {
        return { success: false, error: err };
      }
    }
    // Exponential backoff delay (100ms, 250ms, 500ms)
    await new Promise((resolve) => setTimeout(resolve, 100 * Math.pow(2.2, attempt)));
  }
  return { success: false };
}

function invalidateInFlightPath(cleanPath) {
  for (const cachedKey of inFlightReads.keys()) {
    const baseKey = cachedKey.split('?')[0];
    if (
      baseKey === cleanPath ||
      cleanPath.startsWith(`${baseKey}/`) ||
      baseKey.startsWith(`${cleanPath}/`)
    ) {
      inFlightReads.delete(cachedKey);
    }
  }
  for (const cachedKey of recentReadCache.keys()) {
    const baseKey = cachedKey.split('?')[0];
    if (
      baseKey === cleanPath ||
      cleanPath.startsWith(`${baseKey}/`) ||
      baseKey.startsWith(`${cleanPath}/`)
    ) {
      recentReadCache.delete(cachedKey);
    }
  }
}

// 1. Simpan Data ke Firebase (Set / Overwrite with Retry)
export async function writeToFirebase(path, data) {
  const cleanPath = path.replace(/^\/+|\/+$/g, '');
  invalidateInFlightPath(cleanPath);
  const result = await fetchWithRetry(`${FIREBASE_DB_URL}/${cleanPath}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  invalidateInFlightPath(cleanPath);
  return { success: result.success };
}

// 2. Update Parsial Data ke Firebase (Patch with Retry)
export async function updateInFirebase(path, partialData) {
  const cleanPath = path.replace(/^\/+|\/+$/g, '');
  invalidateInFlightPath(cleanPath);
  const result = await fetchWithRetry(`${FIREBASE_DB_URL}/${cleanPath}.json`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(partialData)
  });
  invalidateInFlightPath(cleanPath);
  return { success: result.success };
}

// 3. Baca Data Sekali dari Firebase (Get with In-Flight Coalescing, Optional Query & Short TTL)
export async function readFromFirebase(path, { query = '', ttlMs = 2500 } = {}) {
  const cleanPath = path.replace(/^\/+|\/+$/g, '');
  const cleanQuery = String(query || '').replace(/^\?+/, '').trim();
  const cacheKey = cleanQuery ? `${cleanPath}?${cleanQuery}` : cleanPath;

  if (ttlMs > 0) {
    const cached = recentReadCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < ttlMs) {
      return cached.data;
    }
  }

  // Coalesce duplicate parallel read requests for the same path+query
  if (inFlightReads.has(cacheKey)) {
    return inFlightReads.get(cacheKey);
  }

  const endpoint = cleanQuery
    ? `${FIREBASE_DB_URL}/${cleanPath}.json?${cleanQuery}`
    : `${FIREBASE_DB_URL}/${cleanPath}.json`;

  const readPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(endpoint, {
        cache: 'no-store',
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const json = await res.json();
        if (ttlMs > 0 && json !== undefined) {
          recentReadCache.set(cacheKey, { data: json, ts: Date.now() });
        }
        return json;
      }
      return undefined;
    } catch (err) {
      clearTimeout(timeoutId);
      console.warn(`[Firebase read error on ${cleanPath}]:`, err.message || err);
      return undefined;
    } finally {
      clearTimeout(timeoutId);
      inFlightReads.delete(cacheKey);
    }
  })();

  inFlightReads.set(cacheKey, readPromise);
  return readPromise;
}

// 4. Hapus Data dari Firebase (Delete with Retry)
export async function deleteFromFirebase(path) {
  const cleanPath = path.replace(/^\/+|\/+$/g, '');
  invalidateInFlightPath(cleanPath);
  const result = await fetchWithRetry(`${FIREBASE_DB_URL}/${cleanPath}.json`, {
    method: 'DELETE'
  });
  invalidateInFlightPath(cleanPath);
  return { success: result.success };
}

// Helper: In-memory deep delta applicator for Firebase SSE PUT/PATCH
function applyDeepDelta(target, pathParts, value, isPatch = false) {
  if (!target || typeof target !== 'object') return target;
  if (!pathParts || pathParts.length === 0) {
    if (isPatch && typeof value === 'object' && value !== null) {
      return { ...target, ...value };
    }
    return value;
  }

  let current = target;
  for (let i = 0; i < pathParts.length - 1; i++) {
    const key = pathParts[i];
    if (!current[key] || typeof current[key] !== 'object') {
      current[key] = {};
    }
    current = current[key];
  }

  const lastKey = pathParts[pathParts.length - 1];
  if (value === null && !isPatch) {
    if (Array.isArray(current)) {
      const idx = current.findIndex((it) => it && (it.id === lastKey || String(it.id) === lastKey));
      if (idx >= 0) current.splice(idx, 1);
    } else {
      delete current[lastKey];
    }
  } else if (isPatch && typeof value === 'object' && value !== null && typeof current[lastKey] === 'object' && current[lastKey] !== null) {
    current[lastKey] = { ...current[lastKey], ...value };
  } else {
    if (Array.isArray(current)) {
      const idx = current.findIndex((it) => it && (it.id === lastKey || String(it.id) === lastKey));
      if (idx >= 0) {
        current[idx] = isPatch ? { ...current[idx], ...value } : value;
      } else {
        current.unshift(value);
      }
    } else {
      current[lastKey] = value;
    }
  }
  return target;
}

// Active persistent SSE counter (Firebase uses HTTP/2 multiplexing; keep max 3 critical live streams)
let activeSseCount = 0;

// 5. Langganan Realtime Listener (SSE untuk path kritis agar hemat kuota + Polling Hemat Fallback)
export function listenToFirebase(path, callback, options = {}) {
  if (typeof window === 'undefined' || typeof callback !== 'function') return () => {};

  const cleanPath = path.replace(/^\/+|\/+$/g, '');
  const query = String(options.query || '').replace(/^\?+/, '').trim();
  const url = query
    ? `${FIREBASE_DB_URL}/${cleanPath}.json?${query}`
    : `${FIREBASE_DB_URL}/${cleanPath}.json`;

  let eventSource = null;
  let isClosed = false;
  let lastDataString = '';
  let currentData = null;
  let hasInitialDelivery = false;
  let debounceTimer = null;
  let fallbackInitialTimer = null;
  let lastSseActivityAt = 0;

  const pollIntervalMs = options.pollIntervalMs || options.intervalMs || (
    cleanPath === 'transactions' || cleanPath === 'deposits' ? 20000 :
    cleanPath.includes('activity') || cleanPath.includes('visit') || cleanPath.includes('review') ? 120000 :
    45000
  );

  // Hanya deliver callback jika data benar-benar berubah, hemat memori & kuota
  const deliverIfChanged = (data) => {
    if (isClosed || data === undefined) return;
    hasInitialDelivery = true;
    try {
      const serialized = JSON.stringify(data);
      if (serialized !== lastDataString) {
        lastDataString = serialized;
        currentData = data;
        const cloned = Array.isArray(data) ? [...data] : (data && typeof data === 'object' ? { ...data } : data);
        callback(cloned);
      }
    } catch {
      callback(data);
    }
  };

  // Trailing debounce untuk mencegah re-render berlebihan
  const scheduleDelivery = (data) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      deliverIfChanged(data);
    }, 40);
  };

  // Stream SSE untuk path kritis (transactions, deposits, products): 0 KB saat idle!
  const isCriticalStream = cleanPath === 'transactions' || cleanPath === 'deposits' || cleanPath === 'products';
  const allowSse = isCriticalStream && !query && activeSseCount < 3;

  const connectSseStream = () => {
    if (isClosed || !allowSse || typeof EventSource === 'undefined') return;
    try {
      if (eventSource) {
        try {
          eventSource.close();
          activeSseCount = Math.max(0, activeSseCount - 1);
        } catch {}
      }
      eventSource = new EventSource(url);
      activeSseCount++;

      eventSource.addEventListener('open', () => {
        lastSseActivityAt = Date.now();
      });

      eventSource.addEventListener('put', (e) => {
        if (isClosed) return;
        lastSseActivityAt = Date.now();
        try {
          const parsed = JSON.parse(e.data);
          if (!parsed.path || parsed.path === '/' || parsed.path === '') {
            currentData = parsed.data;
            scheduleDelivery(currentData);
          } else {
            const parts = parsed.path.replace(/^\/+|\/+$/g, '').split('/');
            if (!currentData || typeof currentData !== 'object') {
              currentData = {};
            }
            applyDeepDelta(currentData, parts, parsed.data, false);
            scheduleDelivery(currentData);
          }
        } catch {
          readFromFirebase(cleanPath, { query, ttlMs: 0 }).then((refreshed) => {
            if (refreshed !== undefined) scheduleDelivery(refreshed);
          });
        }
      });

      eventSource.addEventListener('patch', (e) => {
        if (isClosed) return;
        lastSseActivityAt = Date.now();
        try {
          const parsed = JSON.parse(e.data);
          if (!parsed.path || parsed.path === '/' || parsed.path === '') {
            if (currentData && typeof currentData === 'object' && parsed.data) {
              currentData = { ...currentData, ...parsed.data };
              scheduleDelivery(currentData);
            } else {
              currentData = parsed.data;
              scheduleDelivery(currentData);
            }
          } else {
            const parts = parsed.path.replace(/^\/+|\/+$/g, '').split('/');
            if (!currentData || typeof currentData === 'object') {
              if (!currentData || typeof currentData !== 'object') {
                currentData = {};
              }
              applyDeepDelta(currentData, parts, parsed.data, true);
              scheduleDelivery(currentData);
            }
          }
        } catch {
          readFromFirebase(cleanPath, { query, ttlMs: 0 }).then((refreshed) => {
            if (refreshed !== undefined) scheduleDelivery(refreshed);
          });
        }
      });

      eventSource.onerror = () => {};
    } catch (esErr) {
      console.warn(`[EventSource init error for ${cleanPath}]:`, esErr);
      eventSource = null;
    }
  };

  if (allowSse && typeof EventSource !== 'undefined') {
    connectSseStream();

    // Hanya fallback REST jika SSE gagal tersambung & belum ada delivery dalam 6 detik
    fallbackInitialTimer = setTimeout(() => {
      if (!isClosed && !hasInitialDelivery && (!eventSource || eventSource.readyState !== 1)) {
        readFromFirebase(cleanPath, { query, ttlMs: 0 }).then((initData) => {
          if (!isClosed && !hasInitialDelivery && initData !== undefined) {
            currentData = initData;
            deliverIfChanged(initData);
          }
        });
      }
    }, 6000);
  }

  // Untuk path non-SSE: lakukan initial fetch 1x
  if (!eventSource) {
    readFromFirebase(cleanPath, { query, ttlMs: 2500 }).then((initData) => {
      if (!isClosed && initData !== undefined) {
        currentData = initData;
        deliverIfChanged(initData);
      }
    });
  }

  // Saat aplikasi HP/tab dibuka kembali dari background, segarkan data & hidupkan SSE bila putus
  let lastResumeRefreshAt = 0;
  const handleResumeRefresh = () => {
    if (isClosed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const now = Date.now();
    if (now - lastResumeRefreshAt < 4000) return;
    lastResumeRefreshAt = now;

    if (allowSse && (!eventSource || eventSource.readyState === 2)) {
      connectSseStream();
    }
    readFromFirebase(cleanPath, { query, ttlMs: 0 }).then((refreshed) => {
      if (!isClosed && refreshed !== undefined) {
        scheduleDelivery(refreshed);
      }
    });
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleResumeRefresh);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleResumeRefresh);
    window.addEventListener('online', handleResumeRefresh);
  }

  // Polling hemat kuota: hanya berjalan saat tab aktif & SSE mati/stagnan
  const pollInterval = setInterval(() => {
    if (isClosed) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    if (eventSource && eventSource.readyState === 1 && Date.now() - lastSseActivityAt < 45000) {
      return;
    }

    readFromFirebase(cleanPath, { query, ttlMs: 0 }).then((refreshed) => {
      if (!isClosed && refreshed !== undefined) {
        scheduleDelivery(refreshed);
      }
    });
  }, pollIntervalMs);

  return () => {
    isClosed = true;
    if (debounceTimer) clearTimeout(debounceTimer);
    if (fallbackInitialTimer) clearTimeout(fallbackInitialTimer);
    clearInterval(pollInterval);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleResumeRefresh);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleResumeRefresh);
      window.removeEventListener('online', handleResumeRefresh);
    }
    if (eventSource) {
      try {
        eventSource.close();
        activeSseCount = Math.max(0, activeSseCount - 1);
      } catch {}
    }
  };
}
