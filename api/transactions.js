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

function parseBody(req) {
  return new Promise((resolve) => {
    if (Buffer.isBuffer(req.body)) {
      try {
        return resolve(JSON.parse(req.body.toString('utf8') || '{}'));
      } catch {
        return resolve({});
      }
    }
    if (req.body && typeof req.body === 'object') {
      return resolve(req.body);
    }
    if (typeof req.body === 'string') {
      try {
        return resolve(JSON.parse(req.body));
      } catch {
        return resolve({});
      }
    }
    if (req.readableEnded) {
      return resolve({});
    }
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

async function fbGetJson(path) {
  try {
    const res = await fetch(`${FIREBASE_DB_URL}/${path}.json?ts=${Date.now()}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

async function fbWrite(path, method, payload) {
  await fetch(`${FIREBASE_DB_URL}/${path}.json`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5000)
  });
}

async function emitOrderPulse(orderId, status) {
  await fbWrite('chaiz_orders_pulse', 'PUT', {
    lastOrderId: String(orderId || '').trim(),
    status: String(status || 'updated').trim(),
    updatedAtMs: Date.now()
  }).catch(() => {});
}

async function syncTrxEverywhere(trxId, patchData, existingTrx = null) {
  const safeId = encodeURIComponent(String(trxId || '').trim());
  const tasks = [
    fbWrite(`transactions/${safeId}`, 'PATCH', patchData),
    emitOrderPulse(trxId, patchData.status || existingTrx?.status || 'updated')
  ];
  const uKey = patchData.userKey || patchData.userId || existingTrx?.userKey || existingTrx?.userId;
  if (uKey) {
    const cleanKey = encodeURIComponent(String(uKey).toLowerCase().trim());
    tasks.push(fbWrite(`user_transactions/${cleanKey}/${safeId}`, 'PATCH', patchData));
  }
  await Promise.allSettled(tasks);
}

async function settleSellerSaleInFirebase(trx) {
  if (!trx || !trx.sellerId || trx.status === 'rejected' || trx.sellerSettled) return trx;
  const isPaid =
    Boolean(trx.isGatewayPaid) ||
    String(trx.paymentStatus || '').toLowerCase().includes('lunas') ||
    trx.status === 'completed';
  if (!isPaid) return trx;

  const payout = Math.round(
    Number(trx.sellerPayoutAmount || Number(trx.price || 0) * (Number(trx.qty) || 1)) || 0
  );
  if (payout <= 0) return trx;

  const nowIso = new Date().toISOString();
  const depId = `SALE-${trx.id}`;
  const storesMap = (await fbGetJson('user_stores')) || {};
  const store =
    storesMap[trx.sellerId] ||
    Object.values(storesMap).find((st) => st && (st.id === trx.sellerId || st.userId === trx.sellerId)) ||
    null;

  const targetEmail = String(store?.ownerEmail || '').toLowerCase().trim();
  const usersMap = (await fbGetJson('registered_users')) || {};
  let existingUser = usersMap[trx.sellerId] || (store?.id ? usersMap[store.id] : null) || null;
  if (!existingUser && targetEmail) {
    existingUser =
      Object.values(usersMap).find(
        (u) => u && String(u.email || '').toLowerCase().trim() === targetEmail
      ) || null;
  }

  const targetUserId = existingUser?.id || store?.id || trx.sellerId;
  const nextBalance = (Number(existingUser?.chaizMoney) || 0) + payout;
  const safeUserKey = encodeURIComponent(String(targetUserId).trim());
  const nextUserPayload = {
    ...(existingUser || {}),
    id: targetUserId,
    name: existingUser?.name || store?.ownerName || trx.sellerStoreName || 'Seller ChaizStore',
    email: existingUser?.email || targetEmail || '',
    chaizMoney: nextBalance,
    lastActiveTime: nowIso,
    lastActivitySummary: `Penjualan Lunas (${trx.productName}) +Rp ${payout.toLocaleString('id-ID')} masuk ke Dompet`
  };

  const saleDeposit = {
    id: depId,
    userId: targetUserId,
    userKey: targetUserId,
    userName: nextUserPayload.name,
    userEmail: nextUserPayload.email || '-',
    amount: payout,
    creditedAmount: payout,
    totalPaid: Number(trx.total) || payout,
    taxAmount: Number(trx.adminFee) || 0,
    paymentMethod: trx.isGatewayPaid ? 'Penjualan Lunas (QRIS/Otomatis)' : 'Penjualan Lunas (Terverifikasi)',
    gateway: trx.isGatewayPaid ? 'auto_qris_sale' : 'seller_sale_settled',
    depositType: 'seller_sale',
    sellerStoreId: store?.id || trx.sellerId,
    sellerStoreName: store?.storeName || trx.sellerStoreName || 'Toko Seller',
    isGatewayPaid: true,
    paymentId: trx.id,
    proofUrl: 'SELLER_SALE_SETTLED',
    customerNote: `Penjualan #${trx.id}: ${trx.productName} (${trx.qty || 1}x)`,
    adminNote: `Dana penjualan masuk otomatis 100% ke Dompet Seller Rp ${payout.toLocaleString('id-ID')}.`,
    status: 'approved',
    approvedAt: nowIso,
    approvedBy: 'Sistem Auto-Settlement ChaizStore',
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const settlePatch = {
    sellerSettled: true,
    sellerSettledAt: nowIso,
    sellerSettlementDepositId: depId,
    updatedAt: nowIso
  };

  await Promise.allSettled([
    fbWrite(`registered_users/${safeUserKey}`, 'PATCH', nextUserPayload),
    fbWrite(`deposits/${encodeURIComponent(depId)}`, 'PUT', saleDeposit),
    syncTrxEverywhere(trx.id, settlePatch, trx)
  ]);

  return { ...trx, ...settlePatch };
}

async function handleSellerProcessOrder(req, res, orderIdParam) {
  const body = await parseBody(req);
  const orderId = String(orderIdParam || body.orderId || '').trim();
  const cleanSellerId = String(body.sellerId || '').trim();
  const mode = String(body.mode || 'manual').trim().toLowerCase();

  if (!orderId || !cleanSellerId) {
    return sendJson(res, 400, { success: false, error: 'Order ID dan Seller ID wajib diisi.' });
  }

  const trx = await fbGetJson(`transactions/${encodeURIComponent(orderId)}`);
  if (!trx) {
    return sendJson(res, 404, { success: false, error: 'Pesanan tidak ditemukan.' });
  }

  const storesMap = (await fbGetJson('user_stores')) || {};
  const store =
    storesMap[cleanSellerId] ||
    Object.values(storesMap).find(
      (st) => st && (st.id === cleanSellerId || st.userId === cleanSellerId)
    ) ||
    null;

  const ownsOrder =
    String(trx.sellerId || '').trim() === cleanSellerId ||
    (store?.id && String(trx.sellerId || '').trim() === String(store.id).trim()) ||
    (store?.storeName &&
      String(trx.sellerStoreName || '').trim().toLowerCase() === String(store.storeName).trim().toLowerCase());

  if (!ownsOrder) {
    return sendJson(res, 403, {
      success: false,
      error: 'Anda tidak memiliki akses untuk memproses pesanan toko lain.'
    });
  }

  const nowIso = new Date().toISOString();
  const storeLabel = store?.storeName || trx.sellerStoreName || 'Seller ChaizStore';

  if (mode === 'reject') {
    const cleanReason = String(body.rejectReason || 'Pesanan tidak dapat diproses oleh penjual').trim();
    const rejectPatch = {
      status: 'rejected',
      rejectReason: cleanReason,
      rejectedAt: nowIso,
      processedBy: storeLabel,
      isRead: false,
      updatedAt: nowIso
    };
    await syncTrxEverywhere(orderId, rejectPatch, trx);
    const updatedTrx = { ...trx, ...rejectPatch };
    return sendJson(res, 200, {
      success: true,
      mode: 'reject',
      data: updatedTrx,
      transaction: updatedTrx,
      updatedProduct: null
    });
  }

  const matchedProduct = trx.productId ? await fbGetJson(`seller_products/${encodeURIComponent(trx.productId)}`) : null;
  const orderQty = Math.max(1, Number(trx.qty) || 1);
  let nextCredentials = {};
  let updatedProduct = null;
  let deliveryMethod = 'seller_manual';

  if (mode === 'instant') {
    if (!matchedProduct) {
      return sendJson(res, 400, {
        success: false,
        code: 'PRODUCT_NOT_FOUND',
        error: 'Produk terkait tidak ditemukan di gudang seller. Silakan gunakan Proses Manual.'
      });
    }
    const currentItems = Array.isArray(matchedProduct.stockItems) ? matchedProduct.stockItems : [];
    if (currentItems.length === 0) {
      return sendJson(res, 400, {
        success: false,
        code: 'NO_STOCK_ITEM',
        error: 'Stok kredensial instan kosong! Silakan Restock dulu di menu Kelola Dagangan atau kirim lewat Proses Manual.'
      });
    }
    const popped = currentItems[0];
    const remainingItems = currentItems.slice(1);
    const normCat = String(matchedProduct.category || '').toLowerCase();

    nextCredentials = normCat.includes('top')
      ? {
          account: popped.redeemCode || '',
          code: popped.redeemCode || '',
          password: '',
          profile: '',
          pin: '',
          username: '',
          note: popped.note || ''
        }
      : {
          account: popped.accountName || popped.account || popped.email || '',
          password: popped.password || '',
          profile: popped.profile || '',
          pin: popped.pin || '',
          username: popped.username || popped.accountName || '',
          code: popped.redeemCode || '',
          note: popped.note || ''
        };

    const nextStock =
      remainingItems.length > 0 || normCat.includes('akun')
        ? remainingItems.length
        : Math.max(0, (Number(matchedProduct.stock) || 0) - orderQty);
    const prodPatch = {
      stockItems: remainingItems,
      stock: nextStock,
      salesCount: (Number(matchedProduct.salesCount) || 0) + orderQty,
      updatedAt: nowIso
    };
    await fbWrite(`seller_products/${encodeURIComponent(matchedProduct.id)}`, 'PATCH', prodPatch);
    updatedProduct = { ...matchedProduct, ...prodPatch };
    deliveryMethod = 'seller_instant';
  } else {
    const creds = body.credentials || {};
    nextCredentials = {
      account: String(creds.account || creds.email || '').trim(),
      password: String(creds.password || '').trim(),
      username: String(creds.username || '').trim(),
      profile: String(creds.profile || '').trim(),
      pin: String(creds.pin || '').trim(),
      code: String(creds.code || creds.redeemCode || '').trim()
    };
    if (matchedProduct) {
      const nextStock = Math.max(0, (Number(matchedProduct.stock) || 0) - orderQty);
      const prodPatch = {
        stock: nextStock,
        salesCount: (Number(matchedProduct.salesCount) || 0) + orderQty,
        updatedAt: nowIso
      };
      await fbWrite(`seller_products/${encodeURIComponent(matchedProduct.id)}`, 'PATCH', prodPatch);
      updatedProduct = { ...matchedProduct, ...prodPatch };
    }
    deliveryMethod = String(trx.productCategory || '').toLowerCase().includes('joki')
      ? 'seller_joki'
      : 'seller_manual';
  }

  const finalNote =
    String(body.sellerNote || '').trim() ||
    (mode === 'instant'
      ? `Pesanan diproses INSTAN oleh toko ${storeLabel}. Silakan cek data pesanan Anda!`
      : `Pesanan telah diproses oleh toko ${storeLabel}. Terima kasih sudah berbelanja!`);
  const cleanProofUrl =
    typeof body.adminProofUrl === 'string' && body.adminProofUrl.trim() && body.adminProofUrl.trim() !== 'data:,'
      ? body.adminProofUrl.trim()
      : null;

  const completePatch = {
    status: 'completed',
    paymentStatus: 'Lunas',
    isGatewayPaid: true,
    deliveryMethod,
    credentials: nextCredentials,
    adminNote: finalNote,
    ...(cleanProofUrl ? { adminProofUrl: cleanProofUrl } : {}),
    processedBy: storeLabel,
    processedAt: nowIso,
    isRead: false,
    updatedAt: nowIso
  };
  await syncTrxEverywhere(orderId, completePatch, trx);
  let updatedTrx = { ...trx, ...completePatch };
  updatedTrx = await settleSellerSaleInFirebase(updatedTrx);

  return sendJson(res, 200, {
    success: true,
    mode,
    data: updatedTrx,
    transaction: updatedTrx,
    updatedProduct
  });
}

export default async function handler(req, res) {
  res.setHeader?.('Access-Control-Allow-Credentials', 'true');
  res.setHeader?.('Access-Control-Allow-Origin', '*');
  res.setHeader?.('Access-Control-Allow-Methods', 'GET,OPTIONS,POST,PUT,PATCH,DELETE');
  res.setHeader?.(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    if (typeof res.status === 'function') return res.status(200).end();
    res.writeHead(200);
    return res.end();
  }

  try {
    const url = new URL(req.url, 'http://localhost');
    const pathParts = url.pathname.split('/').filter(Boolean);
    const actionParam = String(url.searchParams.get('action') || req.query?.action || '').trim();
    const sellerIdQuery = String(url.searchParams.get('sellerId') || req.query?.sellerId || '').trim();
    const storeNameQuery = String(url.searchParams.get('storeName') || req.query?.storeName || '').trim();
    // e.g. /api/transactions/user/:userKey, /api/transactions/seller/:sellerId, /api/seller/orders/:id/process, or /api/transactions/:id
    let userKeyParam = url.searchParams.get('userKey');
    let orderIdParam = url.searchParams.get('id') || req.query?.id || '';
    let sellerIdParam = sellerIdQuery;

    if (pathParts[2] === 'user' && pathParts[3]) {
      userKeyParam = pathParts[3];
    } else if (pathParts[2] === 'seller' && pathParts[3]) {
      sellerIdParam = pathParts[3];
    } else if (pathParts[1] === 'seller' && pathParts[2] === 'orders' && pathParts[3] && pathParts[4] === 'process') {
      orderIdParam = pathParts[3];
    } else if (pathParts[2] && pathParts[2] !== 'user' && pathParts[2] !== 'seller') {
      orderIdParam = pathParts[2];
    }

    // 1. GET: Ambil Transaksi
    if (req.method === 'GET') {
      if (orderIdParam && !sellerIdParam && !userKeyParam) {
        const one = await fbGetJson(`transactions/${encodeURIComponent(orderIdParam)}`);
        if (!one) {
          return sendJson(res, 404, { success: false, error: 'Transaction not found' });
        }
        return sendJson(res, 200, { success: true, data: one });
      }
      if (sellerIdParam || storeNameQuery) {
        const cleanSellerId = String(sellerIdParam || '').trim();
        const cleanStore = String(storeNameQuery || '').trim().toLowerCase();
        const [trxMap, storesMap] = await Promise.all([
          fbGetJson('transactions'),
          fbGetJson('user_stores')
        ]);
        const matchedIds = new Set();
        if (cleanSellerId) matchedIds.add(cleanSellerId);
        Object.values(storesMap || {}).forEach((st) => {
          if (!st) return;
          if (cleanSellerId && (st.id === cleanSellerId || st.userId === cleanSellerId || st.ownerEmail === cleanSellerId)) {
            if (st.id) matchedIds.add(st.id);
            if (st.userId) matchedIds.add(st.userId);
          } else if (cleanStore && String(st.storeName || '').trim().toLowerCase() === cleanStore) {
            if (st.id) matchedIds.add(st.id);
          }
        });
        const allList = trxMap ? (Array.isArray(trxMap) ? trxMap.filter(Boolean) : Object.values(trxMap).filter(Boolean)) : [];
        const filtered = allList
          .filter((trx) => {
            if (!trx) return false;
            if (trx.sellerId && matchedIds.has(String(trx.sellerId).trim())) return true;
            if (cleanStore && String(trx.sellerStoreName || '').trim().toLowerCase() === cleanStore) return true;
            return false;
          })
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        return sendJson(res, 200, { success: true, count: filtered.length, data: filtered });
      }

      if (userKeyParam) {
        const cleanKey = encodeURIComponent(userKeyParam.toLowerCase().trim());
        const fbRes = await fetch(`${FIREBASE_DB_URL}/user_transactions/${cleanKey}.json?ts=${Date.now()}`);
        if (!fbRes.ok) {
          return sendJson(res, 200, { success: true, count: 0, data: [] });
        }
        const data = await fbRes.json();
        const list = data ? (Array.isArray(data) ? data.filter(Boolean) : Object.values(data).filter(Boolean)) : [];
        return sendJson(res, 200, { success: true, count: list.length, data: list });
      }

      const fbRes = await fetch(`${FIREBASE_DB_URL}/transactions.json?ts=${Date.now()}`);
      if (!fbRes.ok) {
        return sendJson(res, 200, { success: true, count: 0, data: [] });
      }
      const data = await fbRes.json();
      const list = data ? (Array.isArray(data) ? data.filter(Boolean) : Object.values(data).filter(Boolean)) : [];
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      return sendJson(res, 200, { success: true, count: list.length, data: list });
    }

    // 2. POST: Proses Pesanan Seller, Refund Pesanan, atau Buat Pesanan Baru
    if (req.method === 'POST') {
      if (actionParam === 'refund' || (pathParts[1] === 'transactions' && pathParts[3] === 'refund')) {
        const targetId = orderIdParam || pathParts[2];
        const body = await parseBody(req);
        const trx = targetId ? await fbGetJson(`transactions/${encodeURIComponent(targetId)}`) : null;
        if (!trx) {
          return sendJson(res, 404, { success: false, error: 'Pesanan tidak ditemukan.' });
        }
        const defaultAmt = Math.max(0, Math.floor(Number(trx.total ?? trx.price ?? 0) || 0));
        const numAmount =
          body.amount != null && body.amount !== ''
            ? Math.max(0, Math.floor(Number(body.amount) || 0))
            : defaultAmt;
        if (numAmount <= 0) {
          return sendJson(res, 400, { success: false, error: 'Nominal refund harus lebih dari Rp 0.' });
        }
        const cleanMethod = body.refundMethod === 'manual' ? 'manual' : 'dompet';
        const adminName = String(body.adminName || 'Admin ChaizStore').trim();
        const nowIso = new Date().toISOString();
        const cleanEmail = String(
          trx.userEmail || (trx.customerEmail && trx.customerEmail !== '-' ? trx.customerEmail : '') || ''
        )
          .toLowerCase()
          .trim();
        const cleanHandle = String(trx.customerUsername || '').trim().replace(/^@+/, '').toLowerCase();

        const usersMap = (await fbGetJson('registered_users')) || {};
        const existingUser =
          (trx.userId && usersMap[trx.userId]) ||
          (trx.userKey && usersMap[trx.userKey]) ||
          Object.values(usersMap).find(
            (u) =>
              u &&
              ((cleanEmail && String(u.email || '').toLowerCase().trim() === cleanEmail) ||
                (cleanHandle && String(u.usernameLower || u.username || '').toLowerCase().trim() === cleanHandle))
          ) ||
          null;

        let updatedUser = existingUser;
        let savedDeposit = null;
        let prevBal = Number(existingUser?.chaizMoney) || 0;
        let nextBal = prevBal;

        if (cleanMethod === 'dompet') {
          const targetUid =
            existingUser?.id ||
            trx.userId ||
            trx.userKey ||
            (cleanEmail ? `usr_${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}` : null);
          if (!targetUid) {
            return sendJson(res, 400, {
              success: false,
              error: 'Akun pembeli tidak terdaftar, gunakan metode Refund Manual.'
            });
          }
          prevBal = Number(existingUser?.chaizMoney) || 0;
          nextBal = prevBal + numAmount;
          updatedUser = {
            ...(existingUser || {}),
            id: targetUid,
            name: existingUser?.name || trx.customerName || 'Pelanggan ChaizStore',
            email: existingUser?.email || cleanEmail || null,
            chaizMoney: nextBal,
            lastActiveTime: nowIso,
            lastActivitySummary: `Menerima Refund Pesanan #${trx.id} Rp ${numAmount.toLocaleString('id-ID')}`
          };
          const depId = `DEP-REFUND-${trx.id}-${Date.now().toString().slice(-4)}`;
          savedDeposit = {
            id: depId,
            userId: targetUid,
            userKey: targetUid,
            userName: updatedUser.name,
            userEmail: updatedUser.email || cleanEmail || '',
            userPhone: updatedUser.whatsapp || trx.customerPhone || '',
            amount: numAmount,
            creditedAmount: numAmount,
            totalPaid: numAmount,
            taxAmount: 0,
            paymentMethod: 'Refund Pesanan',
            gateway: 'order_refund',
            depositType: 'order_refund',
            isGatewayPaid: true,
            proofUrl: 'ORDER_REFUND',
            customerNote: body.note || `Refund pesanan #${trx.id}`,
            adminNote: `Refund ke Dompet oleh ${adminName}`,
            status: 'approved',
            approvedAt: nowIso,
            approvedBy: adminName,
            createdAt: nowIso,
            updatedAt: nowIso
          };
          const safeUid = encodeURIComponent(String(targetUid).replace(/[.#$\[\]\/]/g, '_'));
          await Promise.all([
            fbWrite(`registered_users/${safeUid}`, 'PUT', updatedUser),
            fbWrite(`deposits/${encodeURIComponent(depId)}`, 'PUT', savedDeposit),
            fbWrite(`user_deposits/${safeUid}/${encodeURIComponent(depId)}`, 'PUT', savedDeposit)
          ]);
        }

        const finalNote =
          String(body.note || '').trim() ||
          (cleanMethod === 'dompet'
            ? `Dana Rp ${numAmount.toLocaleString('id-ID')} sudah di-refund ke Saldo Dompet Anda.`
            : `Dana Rp ${numAmount.toLocaleString('id-ID')} sudah di-refund secara manual oleh Admin.`);

        const refundPatch = {
          status: trx.status === 'processing' ? 'rejected' : trx.status,
          rejectReason: trx.rejectReason || finalNote,
          rejectedAt: trx.rejectedAt || (trx.status === 'processing' ? nowIso : null),
          refunded: true,
          refundAmount: numAmount,
          refundMethod: cleanMethod,
          refundNote: finalNote,
          refundedAt: nowIso,
          refundedBy: adminName,
          adminNote: finalNote,
          isRead: false,
          updatedAt: nowIso
        };
        await syncTrxEverywhere(targetId, refundPatch, trx);
        const updatedTrx = { ...trx, ...refundPatch };
        return sendJson(res, 200, {
          success: true,
          data: updatedTrx,
          transaction: updatedTrx,
          user: updatedUser,
          deposit: savedDeposit,
          previousBalance: prevBal,
          newBalance: nextBal
        });
      }
      if (actionParam === 'seller-process' || (pathParts[1] === 'seller' && pathParts[2] === 'orders' && pathParts[4] === 'process')) {
        return await handleSellerProcessOrder(req, res, orderIdParam);
      }
      const body = await parseBody(req);
      if (!body || (!body.productName && !body.id)) {
        return sendJson(res, 400, { success: false, error: 'Invalid transaction data' });
      }

      const id = body.id || `TRX-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;
      const trxData = {
        ...body,
        id,
        createdAt: body.createdAt || new Date().toISOString(),
        status: body.status || 'processing'
      };

      // Simpan ke node root & privat secara paralel
      const writes = [
        fetch(`${FIREBASE_DB_URL}/transactions/${encodeURIComponent(id)}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(trxData)
        }),
        emitOrderPulse(id, trxData.status)
      ];
      const uKey = trxData.userKey || trxData.userId;
      if (uKey) {
        const cleanKey = encodeURIComponent(String(uKey).toLowerCase().trim());
        writes.push(
          fetch(`${FIREBASE_DB_URL}/user_transactions/${cleanKey}/${encodeURIComponent(id)}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(trxData)
          })
        );
      }
      await Promise.allSettled(writes);

      const settledTrx = await settleSellerSaleInFirebase(trxData);
      return sendJson(res, 201, { success: true, data: settledTrx });
    }

    // 3. PATCH / PUT: Update Transaksi
    if (req.method === 'PATCH' || req.method === 'PUT') {
      const body = await parseBody(req);
      const id = String(orderIdParam || body.id || '').trim();
      if (!id) {
        return sendJson(res, 400, { success: false, error: 'Transaction ID is required' });
      }

      const existing = await fbGetJson(`transactions/${encodeURIComponent(id)}`);
      const patchData = {
        ...body,
        updatedAt: new Date().toISOString()
      };

      await syncTrxEverywhere(id, patchData, existing);
      const mergedTrx = { ...(existing || {}), ...patchData, id };
      return sendJson(res, 200, { success: true, data: mergedTrx, transaction: mergedTrx });
    }

    // 4. DELETE: Hapus Foto Bukti atau Transaksi
    if (req.method === 'DELETE') {
      const id = orderIdParam;
      const isProofDelete = actionParam === 'proof' || pathParts[3] === 'proof';

      if (id && isProofDelete) {
        const existingRes = await fetch(`${FIREBASE_DB_URL}/transactions/${encodeURIComponent(id)}.json?ts=${Date.now()}`);
        const existing = existingRes.ok ? await existingRes.json().catch(() => null) : null;
        if (!existing) {
          return sendJson(res, 404, { success: false, error: 'Transaction not found' });
        }

        const proofPatch = {
          proofUrl: null,
          proofExpired: true,
          proofDeletedReason: 'Foto bukti dihapus oleh Admin',
          updatedAt: new Date().toISOString()
        };

        await fetch(`${FIREBASE_DB_URL}/transactions/${encodeURIComponent(id)}.json`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(proofPatch)
        });

        const uKey = existing.userKey || existing.userId;
        if (uKey) {
          const cleanKey = encodeURIComponent(String(uKey).toLowerCase().trim());
          await fetch(`${FIREBASE_DB_URL}/user_transactions/${cleanKey}/${encodeURIComponent(id)}.json`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(proofPatch)
          });
        }

        return sendJson(res, 200, { success: true, data: { ...existing, ...proofPatch } });
      }

      if (!id) {
        await Promise.all([
          fetch(`${FIREBASE_DB_URL}/transactions.json`, { method: 'DELETE' }),
          fetch(`${FIREBASE_DB_URL}/user_transactions.json`, { method: 'DELETE' })
        ]);
        return sendJson(res, 200, { success: true, message: 'All transactions cleared' });
      }

      await fetch(`${FIREBASE_DB_URL}/transactions/${encodeURIComponent(id)}.json`, {
        method: 'DELETE'
      });

      return sendJson(res, 200, { success: true, message: 'Transaction deleted' });
    }

    return sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
  } catch (err) {
    return sendJson(res, 500, { success: false, error: err.message });
  }
}
