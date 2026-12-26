import crypto from 'node:crypto';
import { inspectChatMessageWithSecurityAi } from '../server/chatSecurityAi.js';

const FIREBASE_DB_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';

function sendJson(res, statusCode, data) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(data);
  }
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

function fbSafeKey(raw) {
  const cleaned = String(raw || '').trim().replace(/[.#$\[\]\/]/g, '_');
  return cleaned || '_';
}

async function parseJsonBody(req) {
  if (Buffer.isBuffer(req.body)) {
    try {
      return JSON.parse(req.body.toString('utf8') || '{}');
    } catch {
      return {};
    }
  }
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body || '{}');
    } catch {
      return {};
    }
  }
  if (req.readableEnded) return {};
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

async function fbGet(path) {
  try {
    const res = await fetch(`${FIREBASE_DB_URL}/${path}.json?ts=${Date.now()}`, {
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

async function fbPut(path, payload) {
  const res = await fetch(`${FIREBASE_DB_URL}/${path}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(6000)
  });
  return res.ok;
}

async function fbPatch(path, payload) {
  const res = await fetch(`${FIREBASE_DB_URL}/${path}.json`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(6000)
  });
  return res.ok;
}

async function fbDelete(path) {
  const res = await fetch(`${FIREBASE_DB_URL}/${path}.json`, {
    method: 'DELETE',
    signal: AbortSignal.timeout(6000)
  });
  return res.ok;
}

function sanitizeHandle(raw) {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

function formatDirectThreadMeta(row, usersMap = {}, storesMap = {}) {
  if (!row) return null;
  const userObj = row.customerId ? usersMap?.[row.customerId] : null;
  const storeObj =
    row.threadType === 'customer_seller' && row.sellerId ? storesMap?.[row.sellerId] : null;

  const cleanUsername = sanitizeHandle(row.customerUsername || userObj?.username || '');
  const safeUsernameLabel = cleanUsername
    ? `@${cleanUsername}`
    : row.customerDisplayName
    ? `@${sanitizeHandle(row.customerDisplayName) || 'pelanggan'}`
    : '@pelanggan';

  return {
    ...row,
    customerUsername: cleanUsername || '',
    customerUsernameLabel: safeUsernameLabel,
    customerDisplayName: row.customerDisplayName || userObj?.name || safeUsernameLabel,
    customerPicture: userObj?.picture || row.customerPicture || null,
    customerIsBlue: Boolean(
      row.customerIsBlue || userObj?.isOfficialVerified || userObj?.verifiedBadge === 'blue'
    ),
    sellerStoreName:
      row.threadType === 'dev_admin'
        ? 'Developer Admin'
        : storeObj?.storeName || row.sellerStoreName || 'Toko Seller',
    sellerStoreHandle: storeObj?.storeHandle || row.sellerStoreHandle || '',
    sellerPicture: storeObj?.avatar || row.sellerPicture || null,
    sellerIsBlue: Boolean(
      row.threadType === 'dev_admin' ||
        row.sellerIsBlue ||
        storeObj?.isOfficialVerified ||
        storeObj?.verifiedBadge === 'blue'
    ),
    unreadByCustomer: Number(row.unreadByCustomer) || 0,
    unreadBySeller: Number(row.unreadBySeller) || 0,
    unreadByAdmin: Number(row.unreadByAdmin) || 0,
    lastMessageAtMs: Number(row.lastMessageAtMs) || 0
  };
}

function resolveOwnedSellerIds(cleanUid, cleanEmail, storesMap = {}) {
  const sellerIds = new Set();
  if (cleanUid) sellerIds.add(cleanUid);
  Object.values(storesMap || {}).forEach((st) => {
    if (!st) return;
    const matchId = cleanUid && (st.id === cleanUid || st.userId === cleanUid);
    const matchEmail = cleanEmail && String(st.ownerEmail || '').toLowerCase().trim() === cleanEmail;
    if ((matchId || matchEmail) && st.id) {
      sellerIds.add(String(st.id).trim());
    }
  });
  return sellerIds;
}

async function handleDirectChatRoute(req, res, sub, url) {
  const pathParts = (url.pathname || '').split('/').filter(Boolean);
  const pathThreadFallback =
    pathParts[0] === 'api' && pathParts[1] === 'direct-chats' && !['threads', 'unread'].includes(pathParts[2])
      ? decodeURIComponent(pathParts[2] || '')
      : '';
  const threadIdRaw = String(
    url.searchParams.get('threadId') || req.query?.threadId || pathThreadFallback || ''
  ).trim();
  const safeThreadKey = threadIdRaw ? fbSafeKey(threadIdRaw) : '';

  if (req.method === 'GET' && sub === 'threads') {
    const role = String(url.searchParams.get('role') || req.query?.role || '').trim();
    const cleanUid = String(url.searchParams.get('userId') || req.query?.userId || '').trim();
    const cleanEmail = String(url.searchParams.get('email') || req.query?.email || '')
      .toLowerCase()
      .trim();
    const sellerStoreId = String(url.searchParams.get('sellerId') || req.query?.sellerId || '').trim();

    const [threadsMap, usersMap, storesMap] = await Promise.all([
      fbGet('direct_chat_threads'),
      fbGet('registered_users'),
      fbGet('user_stores')
    ]);

    const allRows = Object.values(threadsMap || {})
      .filter((t) => t && Number(t.lastMessageAtMs || 0) > 0)
      .map((t) => formatDirectThreadMeta(t, usersMap || {}, storesMap || {}))
      .sort((a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0));

    if (role === 'admin') {
      return sendJson(res, 200, {
        success: true,
        threads: allRows.filter((t) => t.threadType === 'dev_admin')
      });
    }

    const sellerIds = resolveOwnedSellerIds(cleanUid, cleanEmail, storesMap || {});
    if (sellerStoreId) sellerIds.add(sellerStoreId);

    const threads = allRows
      .filter((t) => {
        if (t.threadType === 'dev_admin') {
          return (
            (cleanUid && t.customerId === cleanUid) ||
            (cleanEmail && String(t.customerEmail || '').toLowerCase() === cleanEmail)
          );
        }
        const isBuyer =
          (cleanUid && t.customerId === cleanUid) ||
          (cleanEmail && String(t.customerEmail || '').toLowerCase() === cleanEmail);
        const isSellerSide = Boolean(t.sellerId && sellerIds.has(String(t.sellerId)));
        return isBuyer || isSellerSide;
      })
      .map((t) => {
        const viewerIsSeller =
          t.threadType === 'customer_seller' && Boolean(t.sellerId && sellerIds.has(String(t.sellerId)));
        return {
          ...t,
          viewerRole: viewerIsSeller ? 'seller' : 'customer',
          peerUnreadCount: viewerIsSeller ? t.unreadBySeller : t.unreadByCustomer
        };
      });

    return sendJson(res, 200, { success: true, threads });
  }

  if (req.method === 'GET' && sub === 'unread') {
    const cleanUid = String(url.searchParams.get('userId') || req.query?.userId || '').trim();
    const cleanEmail = String(url.searchParams.get('email') || req.query?.email || '')
      .toLowerCase()
      .trim();
    const sellerStoreId = String(url.searchParams.get('sellerId') || req.query?.sellerId || '').trim();

    const [threadsMap, storesMap] = await Promise.all([
      fbGet('direct_chat_threads'),
      fbGet('user_stores')
    ]);
    const sellerIds = resolveOwnedSellerIds(cleanUid, cleanEmail, storesMap || {});
    if (sellerStoreId) sellerIds.add(sellerStoreId);

    let customerUnread = 0;
    let sellerUnread = 0;
    Object.values(threadsMap || {}).forEach((t) => {
      if (!t || Number(t.lastMessageAtMs || 0) <= 0) return;
      const isBuyer =
        (cleanUid && t.customerId === cleanUid) ||
        (cleanEmail && String(t.customerEmail || '').toLowerCase() === cleanEmail);
      const isSellerSide = t.threadType === 'customer_seller' && Boolean(t.sellerId && sellerIds.has(String(t.sellerId)));
      if (isBuyer) customerUnread += Number(t.unreadByCustomer) || 0;
      if (isSellerSide) sellerUnread += Number(t.unreadBySeller) || 0;
    });

    return sendJson(res, 200, {
      success: true,
      customerUnread,
      sellerUnread,
      totalUnread: customerUnread + sellerUnread
    });
  }

  if (req.method === 'POST' && sub === 'threads-open') {
    const body = await parseJsonBody(req);
    const threadType =
      body.threadType === 'dev_admin' || String(body.threadId || '').startsWith('dev_')
        ? 'dev_admin'
        : 'customer_seller';
    const customerId = String(body.customerId || body.userId || '').trim();
    const sellerId = threadType === 'dev_admin' ? 'DEVELOPER_ADMIN' : String(body.sellerId || '').trim();
    const resolvedThreadId =
      String(body.threadId || '').trim() ||
      (threadType === 'dev_admin' ? `dev_${customerId}` : `p2p_${customerId}__${sellerId}`);
    if (!resolvedThreadId) {
      return sendJson(res, 400, { success: false, error: 'Thread ID tidak valid.' });
    }
    const key = fbSafeKey(resolvedThreadId);
    const [existing, usersMap, storesMap] = await Promise.all([
      fbGet(`direct_chat_threads/${key}`),
      fbGet('registered_users'),
      fbGet('user_stores')
    ]);
    const nowIso = new Date().toISOString();
    const custHint = body.customerHint || {};
    const sellerHint = body.sellerHint || {};
    const custUser = customerId ? usersMap?.[customerId] : null;
    const storeObj = threadType === 'customer_seller' && sellerId ? storesMap?.[sellerId] : null;
    const custUsername = sanitizeHandle(custUser?.username || custHint.username || existing?.customerUsername || '');
    const custDisplay = String(
      custUser?.name || custHint.name || existing?.customerDisplayName || (custUsername ? `@${custUsername}` : 'Pelanggan')
    ).trim();

    const mergedThread = {
      ...(existing || {}),
      threadId: resolvedThreadId,
      threadType,
      customerId: customerId || existing?.customerId || '',
      customerUsername: custUsername,
      customerDisplayName: custDisplay,
      customerEmail: String(custUser?.email || custHint.email || existing?.customerEmail || '').toLowerCase().trim(),
      customerPicture: custUser?.picture || custHint.picture || existing?.customerPicture || null,
      customerIsBlue: Boolean(custUser?.isOfficialVerified || custUser?.verifiedBadge === 'blue' || existing?.customerIsBlue),
      sellerId: storeObj?.id || sellerId || existing?.sellerId || '',
      sellerStoreName:
        threadType === 'dev_admin'
          ? 'Developer Admin'
          : String(storeObj?.storeName || sellerHint.storeName || existing?.sellerStoreName || 'Toko Seller').trim(),
      sellerStoreHandle:
        threadType === 'dev_admin'
          ? 'admin_chaizstore'
          : sanitizeHandle(storeObj?.storeHandle || sellerHint.storeHandle || existing?.sellerStoreHandle || ''),
      sellerPicture: storeObj?.avatar || sellerHint.picture || existing?.sellerPicture || null,
      sellerIsBlue: Boolean(
        threadType === 'dev_admin' || storeObj?.isOfficialVerified || storeObj?.verifiedBadge === 'blue' || existing?.sellerIsBlue
      ),
      lastOrderId: String(body.orderId || existing?.lastOrderId || '').trim(),
      lastProductName: String(body.productName || existing?.lastProductName || '').trim(),
      lastMessage: existing?.lastMessage || '',
      lastSenderRole: existing?.lastSenderRole || '',
      lastSenderId: existing?.lastSenderId || '',
      lastMessageAt: existing?.lastMessageAt || '',
      lastMessageAtMs: Number(existing?.lastMessageAtMs) || 0,
      unreadByCustomer: Number(existing?.unreadByCustomer) || 0,
      unreadBySeller: Number(existing?.unreadBySeller) || 0,
      unreadByAdmin: Number(existing?.unreadByAdmin) || 0,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };
    await fbPut(`direct_chat_threads/${key}`, mergedThread);
    return sendJson(res, 200, {
      success: true,
      thread: formatDirectThreadMeta(mergedThread, usersMap || {}, storesMap || {})
    });
  }

  if (req.method === 'GET' && sub === 'messages') {
    if (!threadIdRaw) return sendJson(res, 200, { success: true, thread: null, messages: [] });
    const [thread, msgsMap, usersMap, storesMap] = await Promise.all([
      fbGet(`direct_chat_threads/${safeThreadKey}`),
      fbGet(`direct_chats/${safeThreadKey}`),
      fbGet('registered_users'),
      fbGet('user_stores')
    ]);
    const messages = Object.values(msgsMap || {})
      .filter(Boolean)
      .map((m) => ({ ...m, isRead: Boolean(m.isRead), createdAtMs: Number(m.createdAtMs) || 0 }))
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
    return sendJson(res, 200, {
      success: true,
      thread: formatDirectThreadMeta(thread, usersMap || {}, storesMap || {}),
      messages
    });
  }

  if (req.method === 'POST' && sub === 'messages') {
    const body = await parseJsonBody(req);
    const text = String(body.message || '').trim();
    if (!threadIdRaw || !text) {
      return sendJson(res, 400, { success: false, error: 'Pesan tidak boleh kosong.' });
    }
    const senderRole = body.senderRole === 'admin' ? 'admin' : body.senderRole === 'seller' ? 'seller' : 'customer';
    const [existingThread, msgsMap, usersMap, storesMap] = await Promise.all([
      fbGet(`direct_chat_threads/${safeThreadKey}`),
      fbGet(`direct_chats/${safeThreadKey}`),
      fbGet('registered_users'),
      fbGet('user_stores')
    ]);

    const sortedMsgs = Object.values(msgsMap || {})
      .filter(Boolean)
      .sort((a, b) => (Number(a.createdAtMs) || 0) - (Number(b.createdAtMs) || 0));

    const recentMsgs = sortedMsgs
      .filter(
        (m) =>
          m.senderRole === senderRole &&
          (!body.senderId || String(m.senderId || '') === String(body.senderId || ''))
      )
      .slice(-12);

    const secVerdict = await inspectChatMessageWithSecurityAi({
      message: text,
      senderRole,
      recentSenderMessages: recentMsgs
    });

    if (secVerdict.blocked) {
      const deleteIds = Array.isArray(secVerdict.deleteMessageIds) ? secVerdict.deleteMessageIds : [];
      if (deleteIds.length > 0) {
        await Promise.allSettled(
          deleteIds.map((delId) => fbDelete(`direct_chats/${safeThreadKey}/${fbSafeKey(delId)}`))
        );
      }
      const delSet = new Set(deleteIds);
      const remaining = sortedMsgs.filter((m) => !delSet.has(m.id));
      const latest = remaining[remaining.length - 1] || null;
      if (existingThread) {
        await fbPatch(`direct_chat_threads/${safeThreadKey}`, {
          lastMessage: latest ? String(latest.message || '').slice(0, 300) : '',
          lastSenderRole: latest?.senderRole || '',
          lastMessageAt: latest?.createdAt || '',
          lastMessageAtMs: Number(latest?.createdAtMs) || 0,
          updatedAt: new Date().toISOString()
        });
      }
      return sendJson(res, 422, {
        success: false,
        blockedBySecurityAi: true,
        category: secVerdict.category,
        detector: secVerdict.detector,
        reason: secVerdict.reason,
        error: secVerdict.reason,
        deletedIds: deleteIds,
        thread: existingThread
      });
    }

    const threadType =
      body.threadType === 'dev_admin' || threadIdRaw.startsWith('dev_') ? 'dev_admin' : 'customer_seller';
    const customerId = String(body.customerId || existingThread?.customerId || '').trim();
    const sellerId =
      threadType === 'dev_admin' ? 'DEVELOPER_ADMIN' : String(body.sellerId || existingThread?.sellerId || '').trim();
    const custUser = customerId ? usersMap?.[customerId] : null;
    const storeObj = threadType === 'customer_seller' && sellerId ? storesMap?.[sellerId] : null;
    const custHint = body.customerHint || {};
    const sellerHint = body.sellerHint || {};
    const custUsername = sanitizeHandle(custUser?.username || custHint.username || existingThread?.customerUsername || '');
    const custDisplay = String(
      custUser?.name || custHint.name || existingThread?.customerDisplayName || (custUsername ? `@${custUsername}` : 'Pelanggan')
    ).trim();
    const resolvedStoreName =
      threadType === 'dev_admin'
        ? 'Developer Admin'
        : String(storeObj?.storeName || sellerHint.storeName || existingThread?.sellerStoreName || 'Toko Seller').trim();
    const senderLabel =
      senderRole === 'admin'
        ? 'Developer Admin'
        : senderRole === 'seller'
        ? resolvedStoreName
        : custUsername
        ? `@${custUsername}`
        : '@pelanggan';

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const msgId = body.id || `dmsg_${nowMs}_${crypto.randomBytes(3).toString('hex')}`;
    const savedMsg = {
      id: msgId,
      threadId: threadIdRaw,
      senderRole,
      senderId: String(body.senderId || '').trim(),
      senderName: String(body.senderName || senderLabel).trim(),
      senderLabel,
      message: text,
      isRead: false,
      createdAt: nowIso,
      createdAtMs: nowMs
    };

    const incCust = senderRole === 'customer' ? 0 : 1;
    const incSeller = senderRole === 'seller' || threadType === 'dev_admin' ? 0 : 1;
    const incAdmin = senderRole === 'admin' || threadType !== 'dev_admin' ? 0 : 1;

    const updatedThreadRaw = {
      ...(existingThread || {}),
      threadId: threadIdRaw,
      threadType,
      customerId,
      customerUsername: custUsername,
      customerDisplayName: custDisplay,
      customerEmail: String(custUser?.email || custHint.email || existingThread?.customerEmail || '').toLowerCase().trim(),
      customerPicture: custUser?.picture || custHint.picture || existingThread?.customerPicture || null,
      customerIsBlue: Boolean(custUser?.isOfficialVerified || custUser?.verifiedBadge === 'blue' || existingThread?.customerIsBlue),
      sellerId: storeObj?.id || sellerId,
      sellerStoreName: resolvedStoreName,
      sellerStoreHandle:
        threadType === 'dev_admin'
          ? 'admin_chaizstore'
          : sanitizeHandle(storeObj?.storeHandle || sellerHint.storeHandle || existingThread?.sellerStoreHandle || ''),
      sellerPicture: storeObj?.avatar || sellerHint.picture || existingThread?.sellerPicture || null,
      sellerIsBlue: Boolean(
        threadType === 'dev_admin' || storeObj?.isOfficialVerified || storeObj?.verifiedBadge === 'blue' || existingThread?.sellerIsBlue
      ),
      lastOrderId: String(body.orderId || existingThread?.lastOrderId || '').trim(),
      lastProductName: String(body.productName || existingThread?.lastProductName || '').trim(),
      lastMessage: text.slice(0, 300),
      lastSenderRole: senderRole,
      lastSenderId: String(body.senderId || '').trim(),
      lastMessageAt: nowIso,
      lastMessageAtMs: nowMs,
      unreadByCustomer: (Number(existingThread?.unreadByCustomer) || 0) + incCust,
      unreadBySeller: (Number(existingThread?.unreadBySeller) || 0) + incSeller,
      unreadByAdmin: (Number(existingThread?.unreadByAdmin) || 0) + incAdmin,
      createdAt: existingThread?.createdAt || nowIso,
      updatedAt: nowIso
    };

    await Promise.all([
      fbPut(`direct_chats/${safeThreadKey}/${fbSafeKey(msgId)}`, savedMsg),
      fbPut(`direct_chat_threads/${safeThreadKey}`, updatedThreadRaw)
    ]);

    return sendJson(res, 201, {
      success: true,
      data: savedMsg,
      thread: formatDirectThreadMeta(updatedThreadRaw, usersMap || {}, storesMap || {})
    });
  }

  if (req.method === 'POST' && sub === 'read') {
    const body = await parseJsonBody(req);
    const readerRole = body?.readerRole === 'admin' ? 'admin' : body?.readerRole === 'seller' ? 'seller' : 'customer';
    if (!threadIdRaw) return sendJson(res, 200, { success: true, thread: null });

    const [thread, msgsMap] = await Promise.all([
      fbGet(`direct_chat_threads/${safeThreadKey}`),
      fbGet(`direct_chats/${safeThreadKey}`)
    ]);

    const readPatches = [];
    Object.entries(msgsMap || {}).forEach(([k, m]) => {
      if (m && m.senderRole !== readerRole && !m.isRead) {
        readPatches.push(fbPatch(`direct_chats/${safeThreadKey}/${k}`, { isRead: true }));
      }
    });
    if (readPatches.length > 0) await Promise.allSettled(readPatches);

    let updatedThread = thread || null;
    if (thread) {
      const threadPatch = { updatedAt: new Date().toISOString() };
      if (readerRole === 'admin') threadPatch.unreadByAdmin = 0;
      else if (readerRole === 'seller') threadPatch.unreadBySeller = 0;
      else threadPatch.unreadByCustomer = 0;
      await fbPatch(`direct_chat_threads/${safeThreadKey}`, threadPatch);
      updatedThread = { ...thread, ...threadPatch };
    }

    return sendJson(res, 200, { success: true, thread: updatedThread });
  }

  if (req.method === 'DELETE' && sub === 'thread') {
    if (threadIdRaw) {
      await Promise.allSettled([
        fbDelete(`direct_chats/${safeThreadKey}`),
        fbDelete(`direct_chat_threads/${safeThreadKey}`)
      ]);
    }
    return sendJson(res, 200, { success: true });
  }

  return sendJson(res, 404, { success: false, error: 'Endpoint direct chat tidak ditemukan.' });
}

async function handleTransactionChatRoute(req, res, sub, url) {
  const pathParts = (url.pathname || '').split('/').filter(Boolean);
  const pathOrderFallback =
    pathParts[0] === 'api' &&
    pathParts[1] === 'chats' &&
    !['threads', 'settings', 'user-summary', 'cleanup'].includes(pathParts[2])
      ? decodeURIComponent(pathParts[2] || '')
      : '';
  const orderIdRaw = String(url.searchParams.get('orderId') || req.query?.orderId || pathOrderFallback || '').trim();
  const safeOrderKey = orderIdRaw ? fbSafeKey(orderIdRaw) : '';
  const defaultSettings = { autoCleanEnabled: true, retentionDays: 3, lastCleanedAt: null };

  if (sub === 'settings') {
    const existing = (await fbGet('chat_settings')) || defaultSettings;
    if (req.method === 'GET') {
      return sendJson(res, 200, { success: true, settings: { ...defaultSettings, ...existing } });
    }
    if (req.method === 'PATCH' || req.method === 'POST') {
      const body = await parseJsonBody(req);
      const updated = {
        ...defaultSettings,
        ...existing,
        ...(body.autoCleanEnabled !== undefined ? { autoCleanEnabled: Boolean(body.autoCleanEnabled) } : {}),
        ...(body.retentionDays !== undefined ? { retentionDays: Math.max(1, Number(body.retentionDays) || 3) } : {}),
        updatedAt: new Date().toISOString()
      };
      await fbPut('chat_settings', updated);
      return sendJson(res, 200, { success: true, settings: updated, cleanResult: null });
    }
  }

  if (req.method === 'POST' && sub === 'cleanup') {
    const body = await parseJsonBody(req);
    const days = Math.max(1, Number(body?.days) || 3);
    const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;
    const [allMsgs, allThreads, settings] = await Promise.all([
      fbGet('transaction_chats'),
      fbGet('transaction_chat_threads'),
      fbGet('chat_settings')
    ]);
    let deletedMessages = 0;
    let deletedThreads = 0;
    const ops = [];
    Object.entries(allMsgs || {}).forEach(([oKey, msgsObj]) => {
      if (!msgsObj || typeof msgsObj !== 'object') return;
      const entries = Object.entries(msgsObj);
      let kept = 0;
      entries.forEach(([mKey, m]) => {
        const ts = Number(m?.createdAtMs) || Date.parse(m?.createdAt || '') || Date.now();
        if (ts < cutoffMs) {
          deletedMessages++;
          ops.push(fbDelete(`transaction_chats/${oKey}/${mKey}`));
        } else {
          kept++;
        }
      });
      if (kept === 0 && allThreads?.[oKey]) {
        deletedThreads++;
        ops.push(fbDelete(`transaction_chat_threads/${oKey}`));
      }
    });
    if (ops.length > 0) await Promise.allSettled(ops);
    const nextSettings = { ...defaultSettings, ...(settings || {}), lastCleanedAt: new Date().toISOString() };
    await fbPut('chat_settings', nextSettings);
    return sendJson(res, 200, { success: true, deletedMessages, deletedThreads, settings: nextSettings });
  }

  if (req.method === 'GET' && sub === 'threads') {
    const [threadsMap, allChatsMap, usersMap, settingsRaw] = await Promise.all([
      fbGet('transaction_chat_threads'),
      fbGet('transaction_chats'),
      fbGet('registered_users'),
      fbGet('chat_settings')
    ]);
    const settings = { ...defaultSettings, ...(settingsRaw || {}) };
    const retentionMs = (Number(settings.retentionDays) || 3) * 24 * 60 * 60 * 1000;
    let totalUnread = 0;
    const threads = Object.values(threadsMap || {})
      .filter(Boolean)
      .map((t) => {
        const safeKey = fbSafeKey(t.orderId);
        const msgs = Object.values(allChatsMap?.[safeKey] || {}).filter(Boolean);
        const unreadByAdmin = msgs.filter((m) => m.senderRole === 'customer' && !m.isReadByAdmin).length;
        totalUnread += unreadByAdmin;
        const oldestMs = msgs.reduce((min, m) => {
          const ts = Number(m.createdAtMs) || Date.now();
          return min === null || ts < min ? ts : min;
        }, null);
        const matchedUser =
          (t.userKey && usersMap?.[t.userKey]) ||
          Object.values(usersMap || {}).find(
            (u) => u && t.userEmail && String(u.email || '').toLowerCase() === String(t.userEmail || '').toLowerCase()
          ) ||
          null;
        return {
          ...t,
          customerPicture: matchedUser?.picture || t.customerPicture || null,
          totalMessages: msgs.length,
          unreadByAdmin,
          oldestMessageAtMs: oldestMs,
          expiresAtMs: oldestMs ? oldestMs + retentionMs : null
        };
      })
      .sort((a, b) => (Number(b.lastMessageAtMs) || 0) - (Number(a.lastMessageAtMs) || 0));

    return sendJson(res, 200, {
      success: true,
      threads,
      totalUnread,
      expiredMessagesCount: 0,
      settings
    });
  }

  if (req.method === 'POST' && sub === 'user-summary') {
    const body = await parseJsonBody(req);
    const { userKey, email, orderIds = [] } = body || {};
    const cleanUid = String(userKey || '').toLowerCase().trim();
    const cleanEmail = String(email || '').toLowerCase().trim();
    const orderSet = new Set((Array.isArray(orderIds) ? orderIds : []).map((id) => String(id).trim()));

    const [threadsMap, allChatsMap] = await Promise.all([
      fbGet('transaction_chat_threads'),
      fbGet('transaction_chats')
    ]);
    const summaries = {};
    let totalUnread = 0;

    Object.values(threadsMap || {}).forEach((t) => {
      if (!t || !t.orderId) return;
      const matchesOrder = orderSet.has(String(t.orderId));
      const matchesUser = cleanUid && String(t.userKey || t.userId || '').toLowerCase() === cleanUid;
      const matchesEmail = cleanEmail && String(t.userEmail || '').toLowerCase() === cleanEmail;
      if (!matchesOrder && !matchesUser && !matchesEmail) return;

      const msgs = Object.values(allChatsMap?.[fbSafeKey(t.orderId)] || {}).filter(Boolean);
      const unreadCount = msgs.filter((m) => m.senderRole === 'admin' && !m.isReadByCustomer).length;
      totalUnread += unreadCount;
      summaries[t.orderId] = {
        unreadCount,
        lastMessage: t.lastMessage || '',
        lastSenderRole: t.lastSenderRole || '',
        lastMessageAtMs: Number(t.lastMessageAtMs) || 0,
        totalMessages: msgs.length
      };
    });

    return sendJson(res, 200, { success: true, summaries, totalUnread });
  }

  if (req.method === 'GET' && sub === 'order') {
    if (!orderIdRaw) return sendJson(res, 200, { success: true, thread: null, messages: [], settings: defaultSettings });
    const [thread, msgsMap, settingsRaw] = await Promise.all([
      fbGet(`transaction_chat_threads/${safeOrderKey}`),
      fbGet(`transaction_chats/${safeOrderKey}`),
      fbGet('chat_settings')
    ]);
    const settings = { ...defaultSettings, ...(settingsRaw || {}) };
    const messages = Object.values(msgsMap || {})
      .filter(Boolean)
      .map((m) => ({
        ...m,
        isReadByAdmin: Boolean(m.isReadByAdmin),
        isReadByCustomer: Boolean(m.isReadByCustomer),
        createdAtMs: Number(m.createdAtMs) || 0
      }))
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
    return sendJson(res, 200, { success: true, thread: thread || null, messages, settings });
  }

  if (req.method === 'DELETE' && sub === 'order') {
    let deletedMessages = 0;
    if (orderIdRaw) {
      const existing = await fbGet(`transaction_chats/${safeOrderKey}`);
      deletedMessages = Object.keys(existing || {}).length;
      await Promise.allSettled([
        fbDelete(`transaction_chats/${safeOrderKey}`),
        fbDelete(`transaction_chat_threads/${safeOrderKey}`)
      ]);
    }
    return sendJson(res, 200, { success: true, deletedMessages });
  }

  if (req.method === 'POST' && sub === 'messages') {
    const body = await parseJsonBody(req);
    const text = String(body.message || '').trim();
    if (!orderIdRaw || !text) {
      return sendJson(res, 400, { success: false, error: 'Order ID dan pesan tidak boleh kosong' });
    }
    const senderRole = body.senderRole === 'admin' ? 'admin' : 'customer';
    const [existingThread, msgsMap] = await Promise.all([
      fbGet(`transaction_chat_threads/${safeOrderKey}`),
      fbGet(`transaction_chats/${safeOrderKey}`)
    ]);

    const sortedMsgs = Object.values(msgsMap || {})
      .filter(Boolean)
      .sort((a, b) => (Number(a.createdAtMs) || 0) - (Number(b.createdAtMs) || 0));
    const recentMsgs = sortedMsgs.filter((m) => m.senderRole === senderRole).slice(-12);

    const secVerdict = await inspectChatMessageWithSecurityAi({
      message: text,
      senderRole,
      recentSenderMessages: recentMsgs
    });

    if (secVerdict.blocked) {
      const deleteIds = Array.isArray(secVerdict.deleteMessageIds) ? secVerdict.deleteMessageIds : [];
      if (deleteIds.length > 0) {
        await Promise.allSettled(
          deleteIds.map((id) => fbDelete(`transaction_chats/${safeOrderKey}/${fbSafeKey(id)}`))
        );
      }
      const delSet = new Set(deleteIds);
      const remaining = sortedMsgs.filter((m) => !delSet.has(m.id));
      const latest = remaining[remaining.length - 1] || null;
      if (existingThread) {
        await fbPatch(`transaction_chat_threads/${safeOrderKey}`, {
          lastMessage: latest ? String(latest.message || '').slice(0, 300) : '',
          lastSenderRole: latest?.senderRole || '',
          lastMessageAt: latest?.createdAt || '',
          lastMessageAtMs: Number(latest?.createdAtMs) || 0,
          updatedAt: new Date().toISOString()
        });
      }
      return sendJson(res, 422, {
        success: false,
        blockedBySecurityAi: true,
        category: secVerdict.category,
        detector: secVerdict.detector,
        reason: secVerdict.reason,
        error: secVerdict.reason,
        deletedIds: deleteIds,
        thread: existingThread || null
      });
    }

    const msgMs = Number(body.createdAtMs) || (body.createdAt ? new Date(body.createdAt).getTime() : Date.now()) || Date.now();
    const msgIso = body.createdAt || new Date(msgMs).toISOString();
    const msgId = body.id || `MSG-${msgMs}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const orderMeta = body.orderMeta || {};

    const savedMsg = {
      id: msgId,
      orderId: orderIdRaw,
      senderRole,
      senderName:
        body.senderName || (senderRole === 'admin' ? 'Admin ChaizStore' : existingThread?.customerName || 'Pelanggan Chaiz'),
      senderEmail: body.senderEmail || existingThread?.userEmail || null,
      senderPicture: body.senderPicture || existingThread?.customerPicture || null,
      userKey: body.userKey || orderMeta.userKey || orderMeta.userId || existingThread?.userKey || null,
      message: text,
      isReadByAdmin: senderRole === 'admin',
      isReadByCustomer: senderRole === 'customer',
      createdAt: msgIso,
      createdAtMs: msgMs
    };

    const nextThread = {
      ...(existingThread || {}),
      orderId: orderIdRaw,
      userKey: savedMsg.userKey,
      userId: orderMeta.userId || existingThread?.userId || savedMsg.userKey,
      userEmail: savedMsg.senderEmail || orderMeta.userEmail || orderMeta.customerEmail || existingThread?.userEmail || '-',
      customerName:
        (senderRole === 'customer' ? body.senderName : null) ||
        orderMeta.customerName ||
        existingThread?.customerName ||
        'Pelanggan Chaiz',
      customerPhone: orderMeta.customerPhone || existingThread?.customerPhone || '-',
      customerUsername: orderMeta.customerUsername || existingThread?.customerUsername || '',
      customerPicture: savedMsg.senderPicture || orderMeta.customerPicture || existingThread?.customerPicture || null,
      productName: orderMeta.productName || existingThread?.productName || 'Pesanan ChaizStore',
      productDuration: orderMeta.productDuration || existingThread?.productDuration || 'Reguler',
      orderStatus: orderMeta.orderStatus || orderMeta.status || existingThread?.orderStatus || 'processing',
      orderTotal: Number(orderMeta.orderTotal ?? orderMeta.total ?? existingThread?.orderTotal ?? 0) || 0,
      lastMessage: text.slice(0, 300),
      lastSenderRole: senderRole,
      lastMessageAt: msgIso,
      lastMessageAtMs: msgMs,
      totalMessages: sortedMsgs.length + 1,
      updatedAt: msgIso
    };

    await Promise.all([
      fbPut(`transaction_chats/${safeOrderKey}/${fbSafeKey(msgId)}`, savedMsg),
      fbPut(`transaction_chat_threads/${safeOrderKey}`, nextThread)
    ]);

    return sendJson(res, 201, {
      success: true,
      data: savedMsg,
      thread: nextThread
    });
  }

  if (req.method === 'POST' && sub === 'read') {
    const body = await parseJsonBody(req);
    const readerRole = body?.readerRole === 'admin' ? 'admin' : 'customer';
    if (!orderIdRaw) return sendJson(res, 200, { success: true, orderId: '', readerRole });

    const msgsMap = await fbGet(`transaction_chats/${safeOrderKey}`);
    const ops = [];
    Object.entries(msgsMap || {}).forEach(([k, m]) => {
      if (!m) return;
      if (readerRole === 'admin' && m.senderRole === 'customer' && !m.isReadByAdmin) {
        ops.push(fbPatch(`transaction_chats/${safeOrderKey}/${k}`, { isReadByAdmin: true }));
      } else if (readerRole === 'customer' && m.senderRole === 'admin' && !m.isReadByCustomer) {
        ops.push(fbPatch(`transaction_chats/${safeOrderKey}/${k}`, { isReadByCustomer: true }));
      }
    });
    if (ops.length > 0) await Promise.allSettled(ops);
    return sendJson(res, 200, { success: true, orderId: orderIdRaw, readerRole });
  }

  return sendJson(res, 404, { success: false, error: 'Endpoint chat transaksi tidak ditemukan.' });
}

export default async function handler(req, res) {
  // CORS configuration
  res.setHeader?.('Access-Control-Allow-Credentials', 'true');
  res.setHeader?.('Access-Control-Allow-Origin', '*');
  res.setHeader?.('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader?.(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return typeof res.status === 'function' ? res.status(200).end() : (res.writeHead(200), res.end());
  }

  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const channel = String(parsedUrl.searchParams.get('channel') || req.query?.channel || '').toLowerCase();
    const sub = String(parsedUrl.searchParams.get('sub') || req.query?.sub || '').toLowerCase();
    const pathname = parsedUrl.pathname || '';

    if (channel === 'direct' || pathname.startsWith('/api/direct-chats')) {
      const resolvedSub =
        sub ||
        (pathname.endsWith('/threads/open')
          ? 'threads-open'
          : pathname.endsWith('/threads')
          ? 'threads'
          : pathname.endsWith('/unread')
          ? 'unread'
          : pathname.endsWith('/messages')
          ? 'messages'
          : pathname.endsWith('/read')
          ? 'read'
          : 'thread');
      return await handleDirectChatRoute(req, res, resolvedSub, parsedUrl);
    }

    if (channel === 'trx' || pathname.startsWith('/api/chats')) {
      const resolvedSub =
        sub ||
        (pathname.endsWith('/threads')
          ? 'threads'
          : pathname.endsWith('/settings')
          ? 'settings'
          : pathname.endsWith('/user-summary')
          ? 'user-summary'
          : pathname.endsWith('/cleanup')
          ? 'cleanup'
          : pathname.endsWith('/messages')
          ? 'messages'
          : pathname.endsWith('/read')
          ? 'read'
          : 'order');
      return await handleTransactionChatRoute(req, res, resolvedSub, parsedUrl);
    }
  } catch (err) {
    return sendJson(res, 500, { success: false, error: err?.message || 'Chat server error.' });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    let parsedBody = req.body;
    if (Buffer.isBuffer(parsedBody)) {
      parsedBody = JSON.parse(parsedBody.toString('utf8') || '{}');
    } else if (typeof parsedBody === 'string') {
      parsedBody = JSON.parse(parsedBody || '{}');
    }
    const { contents, systemInstruction, generationConfig } = parsedBody || {};

    if (!contents || !Array.isArray(contents)) {
      return res.status(400).json({ error: 'Bad Request: "contents" is required' });
    }

    const apiKey =
      process.env.GEMINI_API_KEY ||
      process.env.VITE_GEMINI_API_KEY ||
      "";

    if (!apiKey) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured in Vercel environment variables.'
      });
    }

    // Stable & high-speed official Gemini models with robust fallback
    const models = [
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
      "gemini-3.7-flash",
      "gemini-flash-latest",
      "gemini-flash-lite-latest",
      "gemini-3.8-flash",
      "gemma-4-31b-it",
      "gemma-4-26b-a4b-it"
    ];

    const payload = {
      contents,
      systemInstruction: systemInstruction || undefined,
      generationConfig: generationConfig || {
        temperature: 0.7,
        maxOutputTokens: 1000
      }
    };

    let replyText = null;
    let lastError = null;

    for (const model of models) {
      try {
        const isGemma = model.startsWith('gemma');
        let requestContents = contents;
        let requestSys = systemInstruction;

        if (isGemma && systemInstruction) {
          requestSys = undefined;
          const sysText =
            typeof systemInstruction === 'string'
              ? systemInstruction
              : systemInstruction.parts?.[0]?.text || '';
          if (sysText) {
            const firstParts = contents[0]?.parts || [];
            const firstText = firstParts.map((p) => p.text || '').join('\n');
            requestContents = [
              {
                role: 'user',
                parts: [{ text: `[Instruksi Sistem & Konteks:\n${sysText}]\n\n${firstText}` }]
              },
              ...contents.slice(1)
            ];
          }
        }

        const modelPayload = {
          contents: requestContents,
          systemInstruction: requestSys || undefined,
          generationConfig: generationConfig || {
            temperature: 0.7,
            maxOutputTokens: 1000
          }
        };

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(modelPayload),
          signal: AbortSignal.timeout(5000)
        });

        if (response.ok) {
          const data = await response.json();
          const candidate = data.candidates?.[0];
          if (candidate && candidate.content && candidate.content.parts) {
            const parts = candidate.content.parts;
            let cleanText = '';
            for (const part of parts) {
              if (!part.thought && part.text) {
                cleanText += (cleanText ? '\n' : '') + part.text;
              }
            }
            if (!cleanText && parts[0]?.text) {
              cleanText = parts[0].text;
            }
            if (cleanText) {
              return res.status(200).json({ reply: cleanText.trim(), modelUsed: model });
            }
          }
        } else {
          const errData = await response.text();
          lastError = `[${model}] HTTP ${response.status}: ${errData}`;
        }
      } catch (err) {
        lastError = `[${model}] ${err.message}`;
      }
    }

    return res.status(502).json({
      error: 'Semua model AI sedang sibuk atau tidak merespons.',
      details: lastError
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
