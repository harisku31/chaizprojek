// ===================================================================
// CHAIZSTORE HIGH-PERFORMANCE REALTIME BACKEND SERVER
// Express.js + Socket.io (WebSocket) + Native SQLite Database
// Instant 0ms Order Chimes, Unlimited Data Capacity, Zero Browser Limits
// ===================================================================

try {
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile();
  }
} catch (_) {}

import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

process.on('unhandledRejection', (reason) => {
  const msg = reason?.stack || reason?.message || String(reason || 'unknown');
  console.error('⚠️ [SERVER UNHANDLED REJECTION]:', String(msg).slice(0, 400));
});

process.on('uncaughtException', (err) => {
  const msg = err?.stack || err?.message || String(err || 'unknown');
  console.error('❌ [SERVER UNCAUGHT EXCEPTION]:', String(msg).slice(0, 500));
});
import {
  getAllTransactions,
  getTransactionsByUser,
  getTransactionById,
  saveTransaction,
  updateTransaction,
  deleteTransaction,
  clearTransactions,
  refundOrderInDb,
  getAllUsers,
  saveUser,
  deleteUser,
  getAllVisits,
  saveVisit,
  getAllActivities,
  saveActivity,
  getAllDeposits,
  getDepositsByUser,
  getDepositById,
  saveDeposit,
  updateDeposit,
  deleteDeposit,
  clearDeposits,
  verifyAdminLogin,
  verifyAdminPinStep,
  verifyAdminSessionToken,
  deleteAdminSession,
  updateAdminPasswordInDb,
  updateAdminPinInDb,
  getAllVouchers,
  getVoucherByIdOrCode,
  saveVoucher,
  redeemVoucherAtomic,
  toggleVoucherActiveInDb,
  deleteVoucherInDb,
  clearUsedVouchersInDb,
  getAllBackupsMeta,
  getBackupSnapshotById,
  saveBackupSnapshot,
  deleteBackupSnapshotById,
  restoreDataIntoDb,
  getChatSettings,
  updateChatSettings,
  purgeExpiredTransactionChats,
  getTransactionChatMessages,
  saveTransactionChatMessage,
  markTransactionChatsAsRead,
  getAdminChatThreads,
  getUserChatSummaries,
  deleteTransactionChatThread,
  getAllSellerStores,
  getSellerStoreByIdOrEmail,
  saveSellerStore,
  deleteSellerStore,
  reviewSellerStoreInDb,
  paySellerSalaryInDb,
  deductSellerWalletInDb,
  getAllSellerWithdrawals,
  getSellerWithdrawalsByUser,
  createSellerWithdrawalInDb,
  processSellerWithdrawalInDb,
  getUserByUsername,
  getAllProductRatings,
  saveProductRating,
  getGdriveSettings,
  getPublicGdriveSettings,
  saveGdriveSettings,
  getAllSellerProducts,
  getSellerProductById,
  saveSellerProductInDb,
  updateSellerProductInDb,
  moderateSellerProductInDb,
  deleteSellerProductInDb,
  getAllPasswordResetRequests,
  getActivePasswordResetForUser,
  createPasswordResetRequestInDb,
  executeAdminPasswordResetInDb,
  acknowledgePasswordResetNoticeInDb,
  rejectPasswordResetRequestInDb,
  settleSellerOrderEarningsInDb,
  getTransactionsBySeller,
  processSellerOrderInDb,
  ensureDirectChatThreadInDb,
  saveDirectChatMessageInDb,
  getDirectChatMessagesInDb,
  getDirectChatThreadsForViewer,
  markDirectChatReadInDb,
  getDirectChatUnreadSummaryInDb,
  deleteDirectChatThreadInDb,
  getRecentTransactionChatMessagesBySender,
  deleteTransactionChatMessagesByIds,
  getRecentDirectChatMessagesBySender,
  deleteDirectChatMessagesByIds,
  getAllProductsFromDb,
  saveAllProductsInDb,
  getSelfGatewayConfig,
  saveSelfGatewayConfig,
  createSelfGatewaySession,
  getSelfGatewaySession,
  confirmSelfGatewaySession,
  processSelfGatewayWebhook,
  listSelfGatewaySessions,
  listSelfGatewayWebhookLogs
} from './db.js';
import { mergeProductsWithCatalog, applyProductMutationOnList } from '../src/utils/productCatalogCore.js';
import { inspectChatMessageWithSecurityAi } from './chatSecurityAi.js';
import chatAiApiHandler from '../api/chat.js';
import {
  initWhatsappBotWorker,
  getWhatsappBotStatusSnapshot,
  activateWhatsappBot,
  disconnectWhatsappBot,
  enqueueOrSendWhatsappReceipt,
  getWhatsappPaymentConfig,
  saveWhatsappPaymentConfig,
  getWhatsappAiConfig,
  saveWhatsappAiConfig,
  runAiPreviewReply
} from './whatsappBot.js';
import robloxUserApiHandler from '../api/roblox-user.js';

const PORT = process.env.PORT || 3005;
const app = express();
const server = http.createServer(app);

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const distDir = join(__dirname, '..', 'dist');

// Socket.io Realtime WebSocket Engine with unrestricted CORS
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']
  },
  pingInterval: 10000,
  pingTimeout: 5000,
  maxHttpBufferSize: 2e7 // 20 MB buffer for proof image attachments
});

// Middlewares
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Serve frontend static assets from dist if available
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));

  app.get('/admin', (req, res) => {
    const adminPath = join(distDir, 'admin.html');
    if (fs.existsSync(adminPath)) {
      return res.sendFile(adminPath);
    }
    res.sendFile(join(distDir, 'index.html'));
  });

  app.get('/admin.html', (req, res) => {
    const adminPath = join(distDir, 'admin.html');
    if (fs.existsSync(adminPath)) {
      return res.sendFile(adminPath);
    }
    res.status(404).send('Admin page not found');
  });

  const serveSellerPortal = (req, res) => {
    const sellerPath = join(distDir, 'seller.html');
    if (fs.existsSync(sellerPath)) {
      return res.sendFile(sellerPath);
    }
    res.sendFile(join(distDir, 'index.html'));
  };
  app.get(['/seller', '/seller/', '/seller.html', '/daftar-seller', '/toko-saya'], serveSellerPortal);

  const serveChatPortal = (req, res) => {
    const chatPath = join(distDir, 'chat.html');
    if (fs.existsSync(chatPath)) {
      return res.sendFile(chatPath);
    }
    res.sendFile(join(distDir, 'index.html'));
  };
  app.get(['/chat', '/chat/', '/chat.html', '/chatme'], serveChatPortal);
}

// Tracking connected clients
let adminSocketsCount = 0;
let userSocketsCount = 0;

io.on('connection', (socket) => {
  const clientType = socket.handshake.query.type || 'user';
  if (clientType === 'admin') {
    adminSocketsCount++;
    socket.join('admin-room');
    console.log(`⚡ [Socket.io]: Admin Connected (${socket.id}). Active Admins: ${adminSocketsCount}`);
  } else {
    userSocketsCount++;
    const userKey = socket.handshake.query.userKey;
    if (userKey) {
      socket.join(`user-${userKey}`);
      socket.join(`user-${String(userKey).toLowerCase().trim()}`);
    }
  }

  // Admin registers
  socket.on('admin:register', () => {
    socket.join('admin-room');
    console.log(`⚡ [Socket.io]: Admin Registered room (${socket.id})`);
  });

  // User registers their private channel (supports string or object with userKey, userId, email, orderIds)
  socket.on('user:register', (data) => {
    if (!data) return;
    if (typeof data === 'string') {
      const clean = data.trim();
      socket.join(`user-${clean}`);
      socket.join(`user-${clean.toLowerCase()}`);
    } else if (typeof data === 'object') {
      if (data.userKey) {
        socket.join(`user-${data.userKey}`);
        socket.join(`user-${String(data.userKey).toLowerCase().trim()}`);
      }
      if (data.userId) {
        socket.join(`user-${data.userId}`);
        socket.join(`user-${String(data.userId).toLowerCase().trim()}`);
      }
      if (data.email) {
        socket.join(`user-${String(data.email).toLowerCase().trim()}`);
      }
      if (data.username) {
        const cleanU = String(data.username).trim().replace(/^@+/, '').toLowerCase();
        if (cleanU) socket.join(`user-${cleanU}`);
      }
      if (Array.isArray(data.orderIds)) {
        data.orderIds.forEach((oid) => {
          if (oid) socket.join(`order-${oid}`);
        });
      }
    }
  });

  // Pelanggan melacak pesanan spesifik (guest & member)
  socket.on('order:track', (orderId) => {
    if (orderId) {
      socket.join(`order-${orderId}`);
    }
  });

  // Live Chat Transaksi room join/leave
  socket.on('chat:join', (orderId) => {
    if (orderId) {
      socket.join(`order-${String(orderId).trim()}`);
    }
  });

  socket.on('chat:leave', (orderId) => {
    if (orderId) {
      socket.leave(`order-${String(orderId).trim()}`);
    }
  });

  // Live ChatMe Direct room join/leave (CS / Developer Admin / Customer <-> Seller)
  socket.on('direct_chat:join', (threadId) => {
    if (threadId) {
      socket.join(`direct-${String(threadId).trim()}`);
    }
  });

  socket.on('direct_chat:leave', (threadId) => {
    if (threadId) {
      socket.leave(`direct-${String(threadId).trim()}`);
    }
  });

  // Client disconnect
  socket.on('disconnect', () => {
    if (clientType === 'admin') {
      adminSocketsCount = Math.max(0, adminSocketsCount - 1);
    } else {
      userSocketsCount = Math.max(0, userSocketsCount - 1);
    }
  });
});

// ===================================================================
// REST API ROUTES
// ===================================================================

// CS AI Chat & Roblox User Lookup (mendukung port 3005 langsung maupun via Vite dev middleware)
app.post('/api/chat', (req, res) => chatAiApiHandler(req, res));
app.all('/api/roblox-user', (req, res) => robloxUserApiHandler(req, res));

// Health & Status Check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    server: 'ChaizStore Dedicated Node.js + Socket.io Server',
    uptime: process.uptime(),
    activeAdmins: adminSocketsCount,
    activeUsers: userSocketsCount,
    database: 'SQLite (Native WAL Mode)',
    timestamp: new Date().toISOString()
  });
});

// -------------------------------------------------------------------
// SECURE ADMIN AUTHENTICATION ROUTES (NATIVE SQL & CRYPTO PBKDF2)
// -------------------------------------------------------------------

// Admin Login via SQLite Database
app.post('/api/admin/login', (req, res) => {
  try {
    const { username, password, pin } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username dan password admin wajib diisi!' });
    }
    const result = verifyAdminLogin(username, password, pin);
    if (result.success) {
      res.json({
        success: true,
        requiresPin: Boolean(result.requiresPin),
        challengeToken: result.challengeToken || null,
        token: result.token || null,
        admin: result.admin
      });
    } else {
      res.status(401).json({ success: false, error: result.reason || 'Kredensial tidak valid' });
    }
  } catch (err) {
    console.error('[Admin Login Error]:', err);
    res.status(500).json({ success: false, error: 'Terjadi kesalahan sistem pada database server' });
  }
});

// Admin Step-2 PIN Verification (6-8 digit numeric)
app.post('/api/admin/verify-pin', (req, res) => {
  try {
    const { challengeToken, username, password, pin } = req.body || {};
    if (!pin) {
      return res.status(400).json({ success: false, error: 'PIN Keamanan wajib diisi!' });
    }
    const result = challengeToken
      ? verifyAdminPinStep(challengeToken, pin)
      : verifyAdminLogin(username, password, pin);
    if (result.success && result.token) {
      res.json({ success: true, token: result.token, admin: result.admin });
    } else {
      res.status(401).json({ success: false, error: result.reason || 'PIN Keamanan salah!' });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: 'Gagal memverifikasi PIN admin' });
  }
});

// Admin Session Verification
app.post('/api/admin/verify', (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = req.body?.token || (authHeader ? authHeader.replace(/^Bearer\s+/i, '') : null);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Token sesi tidak ditemukan' });
    }
    const session = verifyAdminSessionToken(token);
    if (session) {
      res.json({ success: true, admin: session });
    } else {
      res.status(401).json({ success: false, error: 'Sesi kedaluwarsa atau tidak valid' });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: 'Gagal memverifikasi sesi admin' });
  }
});

// Admin Change Password & Username in SQLite Database
app.post('/api/admin/change-password', (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = req.body?.token || (authHeader ? authHeader.replace(/^Bearer\s+/i, '') : null);
    const { oldPassword, newUsername, newPassword } = req.body || {};
    if (!token) {
      return res.status(401).json({ success: false, error: 'Sesi admin tidak sah' });
    }
    const result = updateAdminPasswordInDb(token, oldPassword, newUsername, newPassword);
    if (result.success) {
      res.json({ success: true, admin: result.admin });
    } else {
      res.status(400).json({ success: false, error: result.reason });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: 'Gagal memperbarui kredensial di database server' });
  }
});

// Admin Change PIN in SQLite Database (6-8 digit numeric)
app.post('/api/admin/change-pin', (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = req.body?.token || (authHeader ? authHeader.replace(/^Bearer\s+/i, '') : null);
    const { oldPin, newPin } = req.body || {};
    if (!token) {
      return res.status(401).json({ success: false, error: 'Sesi admin tidak sah' });
    }
    const result = updateAdminPinInDb(token, oldPin, newPin);
    if (result.success) {
      res.json({ success: true, admin: result.admin });
    } else {
      res.status(400).json({ success: false, error: result.reason });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: 'Gagal memperbarui PIN admin di database server' });
  }
});

// Admin Logout
app.post('/api/admin/logout', (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = req.body?.token || (authHeader ? authHeader.replace(/^Bearer\s+/i, '') : null);
    if (token) {
      deleteAdminSession(token);
    }
    res.json({ success: true });
  } catch (_) {
    res.json({ success: true });
  }
});

// -------------------------------------------------------------------
// CHAIZPAY SELF-HOSTED QRIS PAYMENT GATEWAY + JANSPAYMENT FALLBACK
// -------------------------------------------------------------------
const JANSPAYMENT_BASE_URL = 'https://janspayment.com';
const JANSPAYMENT_API_KEY = process.env.JANSPAYMENT_API_KEY || 'js_c2ae56533ce1a2da9470e1e5916bd8cc67c732718d7b9c43';
const GATEWAY_FIREBASE_BASE = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';

async function syncSelfGatewayConfigToCloud(cfg) {
  try {
    await fetch(`${GATEWAY_FIREBASE_BASE}/chaiz_gateway_config.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cfg),
      signal: AbortSignal.timeout(4000)
    });
  } catch (_) {}
}

async function handleCheckGatewayStatus(req, res, pId) {
  const cleanId = String(pId || '').trim();
  if (!cleanId) {
    return res.status(400).json({ success: false, error: 'payment_id is required' });
  }

  // 1. Cek sesi Self-Hosted ChaizPay terlebih dahulu
  const localSess = getSelfGatewaySession(cleanId);
  if (localSess) {
    return res.json({
      success: true,
      mode: 'self_qris',
      provider: localSess.provider,
      data: {
        payment_id: localSess.paymentId,
        order_id: localSess.orderId,
        amount: localSess.payableAmount,
        requested_amount: localSess.requestedAmount,
        credit_amount: localSess.creditAmount,
        unique_code: localSess.uniqueCode,
        paid: localSess.paid,
        expired: localSess.expired,
        cancelled: localSess.cancelled,
        paid_source: localSess.paidSource,
        matched_channel: localSess.matchedChannel,
        payment: {
          payment_id: localSess.paymentId,
          status: localSess.status,
          paid_at: localSess.paidAt || null,
          expires_at: localSess.expiresAt || null
        }
      },
      message: localSess.paid
        ? 'Pembayaran lunas terverifikasi ChaizPay Gateway'
        : localSess.expired
        ? 'Sesi QRIS telah kedaluwarsa'
        : 'Menunggu pembayaran masuk'
    });
  }

  if (cleanId.startsWith('CHZGW-')) {
    return res.status(404).json({ success: false, error: 'Sesi pembayaran QRIS tidak ditemukan.' });
  }

  // 2. Fallback cek ke JansPayment (untuk payment_id lama / mode JansPayment)
  const jansRes = await fetch(`${JANSPAYMENT_BASE_URL}/gateaway/payment/check`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${JANSPAYMENT_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ payment_id: cleanId })
  });
  const data = await jansRes.json();
  return res.status(jansRes.status).json(data);
}

app.get('/api/gateway/public-config', (req, res) => {
  try {
    const cfg = getSelfGatewayConfig({ includeSecret: false });
    res.json({ success: true, data: cfg });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Inisialisasi Sesi QRIS Dinamis (ChaizPay Self-QRIS atau JansPayment sesuai pengaturan Admin)
app.post('/api/gateway/create-qris', async (req, res) => {
  try {
    const {
      orderId,
      amount,
      creditAmount,
      customerName,
      customerEmail,
      note,
      orderType,
      meta,
      forceMode
    } = req.body || {};
    if (!orderId || !amount) {
      return res.status(400).json({ success: false, error: 'orderId and amount are required' });
    }
    const cleanAmount = Math.max(1, Math.round(Number(amount)));
    const cfg = getSelfGatewayConfig({ includeSecret: false });
    const effectiveMode = forceMode === 'janspayment' || forceMode === 'self_qris' ? forceMode : cfg.mode;

    if (effectiveMode === 'self_qris') {
      const created = createSelfGatewaySession({
        orderId,
        amount: cleanAmount,
        creditAmount: creditAmount != null ? Math.max(1, Math.round(Number(creditAmount))) : cleanAmount,
        note: note || `Pesanan #${orderId} ${customerName || 'ChaizStore'}`,
        customerName,
        customerEmail,
        orderType: orderType || (String(orderId).startsWith('TOPUP-') ? 'topup' : 'order'),
        meta
      });
      const sess = created.session;
      console.log(
        `💳 [ChaizPay Self-QRIS]: Order ${orderId}: Base Rp ${cleanAmount} + Kode ${sess.uniqueCode} = Rp ${sess.payableAmount} (${sess.paymentId})`
      );
      io.to('admin-room').emit('gateway_session_created', sess);
      return res.json({
        success: true,
        mode: 'self_qris',
        provider: 'ChaizPay Self-QRIS',
        data: {
          payment_id: sess.paymentId,
          order_id: sess.orderId,
          amount: sess.payableAmount,
          requested_amount: sess.requestedAmount,
          credit_amount: sess.creditAmount,
          unique_code: sess.uniqueCode,
          fee_amount: 0,
          qr_string: sess.qrString,
          merchant_name: created.config.merchantName,
          merchant_nmid: created.config.merchantNmid,
          receiver_label: created.config.receiverLabel,
          timeout_seconds: created.timeoutSeconds,
          expires_at: sess.expiresAt,
          payment: {
            expires_at: sess.expiresAt
          }
        }
      });
    }

    const jansRes = await fetch(`${JANSPAYMENT_BASE_URL}/gateaway/qris/create`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${JANSPAYMENT_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: cleanAmount,
        ref: orderId,
        note: note || `Pesanan #${orderId} ${customerName || 'ChaizStore'}`
      })
    });

    const data = await jansRes.json();
    console.log(`💳 [JansPayment]: Create QRIS Order ${orderId}: Rp ${cleanAmount} -> Result:`, data.success ? data.data?.payment_id : data.message);
    res.status(jansRes.status).json(data);
  } catch (err) {
    console.error('❌ [Gateway Create Error]:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Cek Status Pembayaran Realtime (ChaizPay Self-QRIS / JansPayment)
app.post('/api/gateway/check-status', async (req, res) => {
  try {
    const { payment_id, paymentId } = req.body || {};
    await handleCheckGatewayStatus(req, res, payment_id || paymentId);
  } catch (err) {
    console.error('❌ [Gateway Check Error]:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/gateway/check-status/:paymentId', async (req, res) => {
  try {
    await handleCheckGatewayStatus(req, res, req.params.paymentId);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Webhook Notifikasi Android (MacroDroid / Tasker / SeaBank / GoPay Merchant / Shopee Partner)
app.post('/api/gateway/webhook', (req, res) => {
  try {
    const body = req.body || {};
    const authHeader = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    const secret =
      req.headers['x-webhook-secret'] ||
      req.query?.secret ||
      body.secret ||
      body.token ||
      authHeader ||
      '';
    const sourceIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

    const result = processSelfGatewayWebhook({
      secret,
      amount: body.amount ?? body.nominal ?? req.query?.amount ?? null,
      text: body.text || body.notif || body.notification || req.query?.text || '',
      message: body.message || body.msg || '',
      title: body.title || '',
      body: body.body || body.content || '',
      appName: body.appName || body.app || body.bank || '',
      packageName: body.packageName || body.package || '',
      paymentId: body.paymentId || body.payment_id || '',
      ref: body.ref || body.orderId || '',
      sourceIp,
      dryRun: false
    });

    if (result.matched && result.payment) {
      console.log(
        `⚡ [ChaizPay Webhook Lunas]: ${result.payment.paymentId} (Rp ${result.payment.payableAmount}) via ${result.parsed?.channel}`
      );
      io.emit('gateway_payment_paid', result.payment);
      io.to('admin-room').emit('gateway_webhook_event', result);
    }

    return res.status(result.statusCode || 200).json(result);
  } catch (err) {
    console.error('❌ [Gateway Webhook Error]:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Gateway Configuration, Sessions, Manual Confirm & Test Webhook
app.get('/api/admin/gateway-config', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    res.json({ success: true, data: getSelfGatewayConfig({ includeSecret: true }) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/gateway-config', async (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    const incoming = req.body?.config && typeof req.body.config === 'object' ? req.body.config : (req.body || {});
    const saved = saveSelfGatewayConfig(incoming);
    if (!saved.success) {
      return res.status(400).json({ success: false, error: saved.error });
    }
    syncSelfGatewayConfigToCloud(saved.config).catch(() => {});
    res.json({ success: true, data: saved.config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/gateway-sessions', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    const limit = Number(req.query?.limit || 50);
    res.json({
      success: true,
      data: {
        config: getSelfGatewayConfig({ includeSecret: true }),
        sessions: listSelfGatewaySessions(limit),
        logs: listSelfGatewayWebhookLogs(40)
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/gateway-confirm', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    const { paymentId, note } = req.body || {};
    const confirmed = confirmSelfGatewaySession({
      paymentId,
      paidSource: 'admin_manual',
      matchedNotificationText: note || 'Dikonfirmasi lunas manual oleh Admin ChaizStore',
      matchedChannel: 'Admin Manual'
    });
    if (!confirmed.success) {
      return res.status(404).json(confirmed);
    }
    io.emit('gateway_payment_paid', confirmed.payment);
    res.json({ success: true, data: confirmed.payment, alreadyPaid: Boolean(confirmed.alreadyPaid) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/gateway-test-webhook', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    const { text = '', amount = null, applyMatch = false } = req.body || {};
    const result = processSelfGatewayWebhook({
      text,
      amount,
      appName: 'Simulasi Admin',
      sourceIp: '127.0.0.1',
      dryRun: !applyMatch
    });
    if (applyMatch && result.matched && result.payment) {
      io.emit('gateway_payment_paid', result.payment);
    }
    res.status(result.statusCode || 200).json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// MIDTRANS PAYMENT GATEWAY (PRODUCTION)
// -------------------------------------------------------------------
const MIDTRANS_SERVER_KEY = process.env.MIDTRANS_SERVER_KEY || '';
const MIDTRANS_CLIENT_KEY = process.env.MIDTRANS_CLIENT_KEY || '';
const MIDTRANS_SNAP_URL = 'https://app.midtrans.com/snap/v1/transactions';

// 1. Buat Snap Token untuk QRIS / E-Wallet Otomatis
app.post('/api/midtrans/create-transaction', async (req, res) => {
  try {
    const { orderId, amount, customerName, customerEmail, customerPhone, items } = req.body;

    if (!orderId || !amount) {
      return res.status(400).json({ success: false, error: 'orderId and amount are required' });
    }

    if (!MIDTRANS_SERVER_KEY) {
      return res.status(500).json({ success: false, error: 'MIDTRANS_SERVER_KEY is not configured in environment variables' });
    }

    const authHeader = 'Basic ' + Buffer.from(`${MIDTRANS_SERVER_KEY}:`).toString('base64');

    const payload = {
      transaction_details: {
        order_id: String(orderId),
        gross_amount: Math.round(Number(amount))
      },
      customer_details: {
        first_name: customerName || 'Pelanggan ChaizStore',
        email: customerEmail && customerEmail.includes('@') ? customerEmail : 'order@chaizstore.my.id',
        phone: customerPhone || '081234567890'
      }
    };

    if (items && Array.isArray(items) && items.length > 0) {
      payload.item_details = items.map((it, idx) => ({
        id: String(it.productId || it.id || `item-${idx + 1}`).slice(0, 50),
        price: Math.round(Number(it.price || it.total || amount)),
        quantity: Number(it.qty || 1),
        name: String(it.name || 'Produk Digital').slice(0, 50)
      }));
    }

    const response = await fetch(MIDTRANS_SNAP_URL, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('❌ [Midtrans API Error]:', data);
      return res.status(response.status).json({ success: false, error: data.error_messages || data.message || 'Midtrans error', details: data });
    }

    console.log(`✅ [Midtrans Snap Token Created]: Order ${orderId} -> Token: ${data.token}`);
    res.json({ success: true, token: data.token, redirect_url: data.redirect_url, clientKey: MIDTRANS_CLIENT_KEY });
  } catch (err) {
    console.error('❌ [Midtrans Error]:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Webhook / Notification Handler dari Midtrans (Instant Callback)
app.post('/api/midtrans/notification', (req, res) => {
  try {
    const notif = req.body;
    console.log('⚡ [Midtrans Webhook Received]:', notif.order_id, notif.transaction_status);

    const orderId = notif.order_id;
    const status = notif.transaction_status;
    const fraudStatus = notif.fraud_status;

    let orderStatus = 'Menunggu Pembayaran';
    let isPaid = false;

    if (status === 'capture') {
      if (fraudStatus === 'accept') {
        orderStatus = 'Diproses';
        isPaid = true;
      }
    } else if (status === 'settlement') {
      orderStatus = 'Diproses';
      isPaid = true;
    } else if (status === 'pending') {
      orderStatus = 'Menunggu Pembayaran';
    } else if (status === 'deny' || status === 'expire' || status === 'cancel') {
      orderStatus = 'Gagal';
    }

    // Update transaksi di database SQLite
    const updated = updateTransaction(orderId, {
      status: isPaid ? 'Diproses' : orderStatus,
      paymentStatus: isPaid ? 'Lunas' : (orderStatus === 'Gagal' ? 'Gagal' : 'Menunggu'),
      paymentMethod: `Midtrans (${notif.payment_type || 'QRIS'})`,
      midtransStatus: status,
      settlementTime: notif.settlement_time || new Date().toISOString()
    });

    if (updated) {
      if (updated.userKey || updated.userId) {
        io.to(`user-${updated.userKey || updated.userId}`).emit('order:user_updated', updated);
      }
      if (!isSellerTransaction(updated)) {
        io.to('admin-room').emit('order:updated', updated);
        if (isPaid) {
          io.to('admin-room').emit('order:incoming', {
            newTrx: updated,
            timestamp: Date.now(),
            sound: true
          });
        }
      } else if (isPaid) {
        emitSellerOrderIncoming(updated);
      }
    }

    res.status(200).json({ status: 'OK', message: 'Notification processed' });
  } catch (err) {
    console.error('❌ [Midtrans Webhook Error]:', err.message);
    res.status(500).json({ status: 'Error', error: err.message });
  }
});

// -------------------------------------------------------------------
// 1. TRANSAKSI (ORDERS)
// -------------------------------------------------------------------

// Ambil semua transaksi (Khusus Admin)
app.get('/api/transactions', (req, res) => {
  try {
    const list = getAllTransactions();
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Ambil transaksi milik user tertentu (100% Isolasi Privat)
app.get('/api/transactions/user/:userKey', (req, res) => {
  try {
    const userKey = req.params.userKey;
    const list = getTransactionsByUser(userKey);
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Helper deteksi pesanan milik Seller Toko (tidak masuk ke Pesanan Admin)
function isSellerTransaction(trx) {
  if (!trx || typeof trx !== 'object') return false;
  const sid = String(trx.sellerId || '').trim();
  const sname = String(trx.sellerStoreName || '').trim().toLowerCase();
  return Boolean(sid || (sname && sname !== 'chaizstore official'));
}

function emitSellerOrderIncoming(trx) {
  if (!trx) return;
  const payload = { newTrx: trx, timestamp: Date.now(), sound: true };
  const sellerRooms = new Set();
  if (trx.sellerId) {
    sellerRooms.add(`user-${trx.sellerId}`);
    sellerRooms.add(`user-${String(trx.sellerId).toLowerCase().trim()}`);
  }
  sellerRooms.forEach((room) => {
    io.to(room).emit('seller:order_incoming', payload);
  });
  io.emit('seller:order_incoming', payload);
}

// Helper broadcast settlement penjualan seller ke dompet realtime
function trySettleAndEmitSellerOrder(trx) {
  if (!trx || !trx.id || !trx.sellerId) return trx;
  const settlement = settleSellerOrderEarningsInDb(trx.id);
  if (!settlement?.settled) return trx;

  io.to('admin-room').emit('deposit:incoming', settlement.deposit);
  io.to('admin-room').emit('user:presence_updated', settlement.sellerUser);
  io.emit('seller:wallet_updated', {
    userId: settlement.sellerUser.id,
    email: settlement.sellerUser.email,
    newBalance: settlement.newBalance,
    type: 'sale_credit',
    amount: settlement.amount,
    orderId: trx.id,
    productName: trx.productName,
    storeName: settlement.deposit?.sellerStoreName || trx.sellerStoreName
  });
  console.log(`💰 [Auto-Settle Seller]: Order ${trx.id} Lunas -> +Rp ${settlement.amount.toLocaleString('id-ID')} masuk Dompet ${settlement.sellerUser.name} (Saldo: Rp ${settlement.newBalance.toLocaleString('id-ID')})`);
  return settlement.transaction || trx;
}

// Buat Transaksi Baru dari Checkout (Akun Premium / Steam / Roblox)
app.post('/api/transactions', (req, res) => {
  try {
    const trxData = req.body;
    if (!trxData || !trxData.productName) {
      return res.status(400).json({ success: false, error: 'Product name is required' });
    }

    let saved = saveTransaction(trxData);
    saved = trySettleAndEmitSellerOrder(saved);

    if (isSellerTransaction(saved)) {
      // Pesanan Seller hanya dipancarkan ke halaman Seller, bukan Admin
      emitSellerOrderIncoming(saved);
      console.log(`🛍️ [Socket.io Seller Order]: New Seller Order Emitted: ${saved.id} (${saved.productName}) -> Seller ${saved.sellerStoreName || saved.sellerId}`);
    } else {
      // 🚀 PANCARKAN SINYAL WEBSOCKET 0ms KE SELURUH ADMIN:
      // Memicu bel kasir "Ting-Ting!" seketika tanpa delay dan tanpa kuota!
      io.to('admin-room').emit('order:incoming', {
        newTrx: saved,
        timestamp: Date.now(),
        sound: true
      });
      // Broadcast fallback ke global socket
      io.emit('order:incoming', { newTrx: saved, timestamp: Date.now(), sound: true });
      io.emit('order:new_global', saved);

      console.log(`🔔 [Socket.io Event]: New Order Emitted: ${saved.id} (${saved.productName}) by ${saved.customerName}`);
    }

    res.status(201).json({ success: true, data: saved });
    fetch('https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app/chaiz_orders_pulse.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lastOrderId: saved.id, status: saved.status, updatedAtMs: Date.now() })
    }).catch(() => {});
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update Transaksi (Proses / Kirim Akun / Tolak)
const handleUpdateTransaction = async (req, res) => {
  try {
    const id = String(req.params.id || req.body?.id || '').trim();
    const patch = req.body || {};
    let updated = updateTransaction(id, patch);

    if (!updated && id) {
      // Ambil dari Firebase bila pesanan baru dibuat lewat Vercel
      try {
        const fbRes = await fetch(
          `https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app/transactions/${encodeURIComponent(id)}.json`,
          { signal: AbortSignal.timeout(4000) }
        );
        const cloudTrx = fbRes.ok ? await fbRes.json().catch(() => null) : null;
        if (cloudTrx && cloudTrx.id) {
          updated = saveTransaction({ ...cloudTrx, ...patch, id });
        }
      } catch (_) {}
    }

    if (!updated) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }

    updated = trySettleAndEmitSellerOrder(updated);

    fetch('https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app/chaiz_orders_pulse.json', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lastOrderId: updated.id, status: updated.status, updatedAtMs: Date.now() })
    }).catch(() => {});

    // 1. Beritahukan ke seluruh admin
    io.to('admin-room').emit('order:updated', updated);

    // 2. Beritahukan ke pembeli di semua channel (order room, user room, email room)
    const targetRooms = new Set();
    if (updated.id) targetRooms.add(`order-${updated.id}`);
    if (updated.userKey) {
      targetRooms.add(`user-${updated.userKey}`);
      targetRooms.add(`user-${String(updated.userKey).toLowerCase().trim()}`);
    }
    if (updated.userId) {
      targetRooms.add(`user-${updated.userId}`);
      targetRooms.add(`user-${String(updated.userId).toLowerCase().trim()}`);
    }
    if (updated.userEmail && updated.userEmail !== '-') {
      targetRooms.add(`user-${String(updated.userEmail).toLowerCase().trim()}`);
    }
    if (updated.customerEmail && updated.customerEmail !== '-') {
      targetRooms.add(`user-${String(updated.customerEmail).toLowerCase().trim()}`);
    }

    targetRooms.forEach((room) => {
      io.to(room).emit('order:user_updated', updated);
    });

    // 3. Broadcast fallback ke seluruh client agar browser/tab yang terbuka langsung terupdate
    io.emit('order:updated', updated);
    io.emit('order:user_updated_global', updated);

    console.log(`⚡ [Socket.io Event]: Order ${updated.id} status updated to [${updated.status}] -> Broadcasted to rooms:`, Array.from(targetRooms));

    res.json({ success: true, data: updated, transaction: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

app.put('/api/transactions/:id', handleUpdateTransaction);
app.patch('/api/transactions/:id', handleUpdateTransaction);
app.patch('/api/transactions', handleUpdateTransaction);

// Refund Dana Pesanan (Kembalikan ke Saldo Dompet atau Tandai Refund Manual)
app.post('/api/transactions/:id/refund', (req, res) => {
  try {
    const orderId = req.params.id;
    const { amount, refundMethod = 'dompet', note = '', adminName = 'Admin ChaizStore' } = req.body || {};
    const result = refundOrderInDb({ orderId, amount, refundMethod, note, adminName });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }

    const updated = result.transaction;
    io.to('admin-room').emit('order:updated', updated);
    io.emit('order:updated', updated);

    const targetRooms = new Set();
    if (updated.id) targetRooms.add(`order-${updated.id}`);
    if (updated.userKey) targetRooms.add(`user-${updated.userKey}`);
    if (updated.userId) targetRooms.add(`user-${updated.userId}`);
    if (updated.userEmail && updated.userEmail !== '-') {
      targetRooms.add(`user-${String(updated.userEmail).toLowerCase().trim()}`);
    }
    if (updated.customerEmail && updated.customerEmail !== '-') {
      targetRooms.add(`user-${String(updated.customerEmail).toLowerCase().trim()}`);
    }
    targetRooms.forEach((room) => io.to(room).emit('order:user_updated', updated));
    io.emit('order:user_updated_global', updated);

    if (result.user) {
      io.to('admin-room').emit('user:presence_updated', result.user);
      if (result.user.id) io.to(`user-${result.user.id}`).emit('user:presence_updated', result.user);
    }
    if (result.deposit) {
      io.to('admin-room').emit('deposit:updated', result.deposit);
      if (result.deposit.userKey) io.to(`user-${result.deposit.userKey}`).emit('deposit:updated', result.deposit);
    }

    console.log(`💸 [Order Refund]: #${orderId} (${refundMethod}) Rp ${Number(updated.refundAmount || 0).toLocaleString('id-ID')}`);
    res.json({
      success: true,
      data: updated,
      transaction: updated,
      user: result.user || null,
      deposit: result.deposit || null,
      previousBalance: result.previousBalance ?? 0,
      newBalance: result.newBalance ?? 0
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Hapus Foto Bukti Pembayaran
app.delete('/api/transactions/:id/proof', (req, res) => {
  try {
    const id = req.params.id;
    const updated = updateTransaction(id, {
      proofUrl: null,
      proofExpired: true,
      proofDeletedReason: 'Foto bukti dihapus oleh Admin'
    });
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }
    io.to('admin-room').emit('order:updated', updated);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Hapus Satu Transaksi
app.delete('/api/transactions/:id', (req, res) => {
  try {
    const id = req.params.id;
    deleteTransaction(id);
    io.to('admin-room').emit('order:deleted', { id });
    res.json({ success: true, message: 'Transaction deleted' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Bersihkan Seluruh Transaksi
app.delete('/api/transactions', (req, res) => {
  try {
    clearTransactions();
    io.to('admin-room').emit('orders:cleared');
    res.json({ success: true, message: 'All transactions cleared' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 1B. DOMPET DEPOSITS (TOP UP SALDO)
// -------------------------------------------------------------------

app.get('/api/deposits', (req, res) => {
  try {
    const list = getAllDeposits();
    res.json({ success: true, data: list, count: list.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/deposits/user/:userKey', (req, res) => {
  try {
    const list = getDepositsByUser(req.params.userKey);
    res.json({ success: true, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

function emitDepositUserUpdate(updated) {
  if (!updated) return;
  const targetRooms = new Set();
  if (updated.id) targetRooms.add(`deposit-${updated.id}`);
  if (updated.userKey) {
    targetRooms.add(`user-${updated.userKey}`);
    targetRooms.add(`user-${String(updated.userKey).toLowerCase().trim()}`);
  }
  if (updated.userId) {
    targetRooms.add(`user-${updated.userId}`);
    targetRooms.add(`user-${String(updated.userId).toLowerCase().trim()}`);
  }
  if (updated.userEmail && updated.userEmail !== '-') {
    targetRooms.add(`user-${String(updated.userEmail).toLowerCase().trim()}`);
  }

  targetRooms.forEach((room) => {
    io.to(room).emit('deposit:user_updated', updated);
  });

  io.to('admin-room').emit('deposit:updated', updated);
  io.emit('deposit:updated', updated);
  io.emit('deposit:user_updated_global', updated);
}

app.post('/api/deposits', (req, res) => {
  try {
    const depData = req.body;
    if (!depData || !depData.amount) {
      return res.status(400).json({ success: false, error: 'Amount is required' });
    }
    const saved = saveDeposit(depData);

    // Emit realtime ke admin
    io.to('admin-room').emit('deposit:incoming', {
      deposit: saved,
      timestamp: Date.now(),
      sound: true
    });
    io.emit('deposit:new_global', saved);

    // Jika langsung approved (e.g. JansPayment / Gaji Seller), beritahu user room langsung
    if (saved && saved.status === 'approved') {
      emitDepositUserUpdate(saved);
    }

    console.log(`💰 [Deposit Event]: New Deposit ${saved.id}: Rp ${saved.amount} by ${saved.userName}`);
    res.status(201).json({ success: true, data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Pembayaran Gaji Khusus Seller Toko Terdaftar -> Saldo Dompet Seller
app.post('/api/deposits/seller-salary', (req, res) => {
  try {
    const { sellerId, ownerEmail, storeData, amount, salaryNote, adminName, depositId } = req.body || {};

    // Pastikan toko dari Cloud/Local ikut tersinkron ke SQLite jika belum ada dan valid punya storeName
    if (storeData && storeData.storeName && (storeData.id || storeData.ownerEmail)) {
      saveSellerStore(storeData);
    }

    const result = paySellerSalaryInDb({
      sellerId: sellerId || storeData?.id,
      ownerEmail: ownerEmail || storeData?.ownerEmail,
      amount,
      salaryNote,
      adminName,
      depositId
    });

    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }

    io.to('admin-room').emit('user:presence_updated', result.user);
    io.to('admin-room').emit('deposit:incoming', {
      deposit: result.deposit,
      timestamp: Date.now(),
      sound: true
    });
    io.emit('deposit:new_global', result.deposit);
    emitDepositUserUpdate(result.deposit);

    console.log(
      `💸 [Seller Salary]: ${result.store.storeName} (+Rp ${Number(amount).toLocaleString('id-ID')}) -> Saldo Rp ${Number(result.newBalance).toLocaleString('id-ID')}`
    );
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const handleUpdateDeposit = (req, res) => {
  try {
    const id = req.params.id || req.body.id;
    const patch = req.body;
    const updated = updateDeposit(id, patch);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Deposit not found' });
    }

    emitDepositUserUpdate(updated);

    console.log(`💰 [Socket.io Event]: Deposit ${updated.id} status updated to [${updated.status}]`);

    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

app.put('/api/deposits/:id', handleUpdateDeposit);
app.patch('/api/deposits/:id', handleUpdateDeposit);
app.patch('/api/deposits', handleUpdateDeposit);

app.delete('/api/deposits/:id', (req, res) => {
  try {
    deleteDeposit(req.params.id);
    io.to('admin-room').emit('deposit:deleted', { id: req.params.id });
    res.json({ success: true, message: 'Deposit deleted' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 2. REGISTERED USERS (DAFTAR & STATUS PENGGUNA)
// -------------------------------------------------------------------

app.get('/api/users', (req, res) => {
  try {
    const users = getAllUsers();
    res.json({ success: true, count: users.length, data: users });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/users/by-username/:username', (req, res) => {
  try {
    const user = getUserByUsername(req.params.username);
    if (!user) {
      return res.status(404).json({ success: false, error: 'Username belum terdaftar.' });
    }
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const handleSaveUser = (req, res) => {
  try {
    const user = req.body;
    if (!user) {
      return res.status(400).json({ success: false, error: 'User data is required' });
    }
    if (!user.id && !user.userId) {
      user.id = user.userKey || (user.email ? `usr_${user.email.replace(/[^a-zA-Z0-9]/g, '_')}` : `usr_${Date.now()}`);
    }
    const saved = saveUser(user);
    io.to('admin-room').emit('user:presence_updated', saved);
    res.json({ success: true, data: saved, user: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

app.post('/api/users', handleSaveUser);
app.post('/api/auth', handleSaveUser);

app.put('/api/users/:id/ban', (req, res) => {
  try {
    const id = req.params.id;
    const banStatus = req.body;
    const user = saveUser({ id, banStatus });
    io.to('admin-room').emit('user:banned_changed', user);
    io.to(`user-${id}`).emit('user:ban_status_updated', banStatus);
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/users/:id/verify-badge', (req, res) => {
  try {
    const id = req.params.id;
    const { isOfficialVerified, verifiedBadge } = req.body || {};
    const isBlue = Boolean(isOfficialVerified) || String(verifiedBadge || '').toLowerCase() === 'blue';
    const user = saveUser({
      id,
      isOfficialVerified: isBlue,
      verifiedBadge: isBlue ? 'blue' : 'green'
    });
    io.to('admin-room').emit('user:presence_updated', user);
    io.to(`user-${id}`).emit('user:verify_badge_updated', {
      id,
      isOfficialVerified: isBlue,
      verifiedBadge: isBlue ? 'blue' : 'green'
    });
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/users/:id', (req, res) => {
  try {
    const id = req.params.id;
    deleteUser(id);
    io.to('admin-room').emit('user:deleted', { id });
    res.json({ success: true, message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 3. VISITS & ACTIVITIES
// -------------------------------------------------------------------

app.get('/api/visits', (req, res) => {
  try {
    const visits = getAllVisits();
    res.json({ success: true, count: visits.length, data: visits });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/visits', (req, res) => {
  try {
    const v = req.body;
    const saved = saveVisit(v);
    io.to('admin-room').emit('visit:recorded', saved);
    res.json({ success: true, data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/activities', (req, res) => {
  try {
    const limit = Number(req.query.limit) || 100;
    const acts = getAllActivities(limit);
    res.json({ success: true, count: acts.length, data: acts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/activities', (req, res) => {
  try {
    const act = req.body;
    const saved = saveActivity(act);
    io.to('admin-room').emit('activity:recorded', saved);
    res.json({ success: true, data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 3B. GUDANG VOUCHER (1X PAKAI LANGSUNG HANGUS DI ADMIN & CHECKOUT)
// -------------------------------------------------------------------

app.get('/api/vouchers', (req, res) => {
  try {
    const list = getAllVouchers();
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/vouchers/check/:code', (req, res) => {
  try {
    const voucher = getVoucherByIdOrCode(req.params.code);
    if (!voucher) {
      return res.status(404).json({ success: false, reason: 'NOT_FOUND' });
    }
    res.json({ success: true, data: voucher });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/vouchers', (req, res) => {
  try {
    const vData = req.body;
    if (!vData || !vData.code) {
      return res.status(400).json({ success: false, error: 'Kode voucher wajib diisi' });
    }
    const saved = saveVoucher(vData);
    io.to('admin-room').emit('voucher:updated', saved);
    io.emit('vouchers:updated', getAllVouchers());
    res.status(201).json({ success: true, data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const handleUseVoucherRoute = (req, res) => {
  try {
    const codeOrId = req.params.id || req.body?.code || req.body?.id;
    const usedBy = req.body?.usedBy || req.body?.userEmail || 'Pelanggan';
    const usedOrder = req.body?.usedOrder || req.body?.orderId || '';

    if (!codeOrId) {
      return res.status(400).json({ success: false, error: 'Kode atau ID voucher wajib diisi' });
    }

    const result = redeemVoucherAtomic(codeOrId, usedBy, usedOrder);
    if (!result.success) {
      const status = result.reason === 'NOT_FOUND' ? 404 : 409;
      return res.status(status).json({
        success: false,
        reason: result.reason,
        data: result.voucher || null
      });
    }

    io.to('admin-room').emit('voucher:used', result.voucher);
    io.to('admin-room').emit('voucher:updated', result.voucher);
    io.emit('vouchers:updated', getAllVouchers());

    console.log(`🔥 [Voucher Hangus]: Voucher ${result.voucher.code} dipakai oleh ${usedBy} (Order: ${usedOrder || '-'})`);
    res.json({ success: true, data: result.voucher });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
};

app.post('/api/vouchers/use', handleUseVoucherRoute);
app.post('/api/vouchers/:id/use', handleUseVoucherRoute);

app.patch('/api/vouchers/:id/toggle', (req, res) => {
  try {
    const updated = toggleVoucherActiveInDb(req.params.id);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Voucher not found' });
    }
    io.to('admin-room').emit('voucher:updated', updated);
    io.emit('vouchers:updated', getAllVouchers());
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/vouchers/:id', (req, res) => {
  try {
    if (req.body?.isUsed === true) {
      return handleUseVoucherRoute(req, res);
    }
    const existing = getVoucherByIdOrCode(req.params.id);
    const saved = saveVoucher({ ...(existing || {}), ...(req.body || {}), id: existing?.id || req.params.id });
    if (!saved) {
      return res.status(404).json({ success: false, error: 'Voucher not found' });
    }
    io.to('admin-room').emit('voucher:updated', saved);
    io.emit('vouchers:updated', getAllVouchers());
    res.json({ success: true, data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/vouchers/used/clear', (req, res) => {
  try {
    const clearedCount = clearUsedVouchersInDb();
    io.emit('vouchers:updated', getAllVouchers());
    res.json({ success: true, clearedCount });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/vouchers/:id', (req, res) => {
  try {
    deleteVoucherInDb(req.params.id);
    io.emit('vouchers:updated', getAllVouchers());
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 3C. BACKUP & RESTORE DATA SNAPSHOTS (ANTI-HAPUS SAAT RESET)
// -------------------------------------------------------------------

app.get('/api/backups', (req, res) => {
  try {
    const list = getAllBackupsMeta();
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/backups/:id', (req, res) => {
  try {
    const snap = getBackupSnapshotById(req.params.id);
    if (!snap) {
      return res.status(404).json({ success: false, error: 'Backup snapshot tidak ditemukan' });
    }
    res.json({ success: true, data: snap });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/backups', (req, res) => {
  try {
    const body = req.body || {};
    const saved = saveBackupSnapshot({
      id: body.id,
      label: body.label || 'Backup Data ChaizStore',
      reason: body.reason || 'manual',
      createdBy: body.createdBy || 'Admin ChaizStore',
      stats: body.stats || {},
      data: body.data || {},
      createdAt: body.createdAt
    });

    // Simpan juga salinan fisik JSON di folder backup_data/snapshots agar tetap aman walau DB direset
    try {
      const snapDir = join(__dirname, '..', 'backup_data', 'snapshots');
      if (!fs.existsSync(snapDir)) fs.mkdirSync(snapDir, { recursive: true });
      fs.writeFileSync(join(snapDir, `${saved.id}.json`), JSON.stringify(saved, null, 2), 'utf8');
    } catch (_) {}

    io.to('admin-room').emit('backup:created', {
      id: saved.id,
      label: saved.label,
      reason: saved.reason,
      createdBy: saved.createdBy,
      stats: saved.stats,
      createdAt: saved.createdAt
    });
    res.status(201).json({ success: true, data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/backups/restore', (req, res) => {
  try {
    const body = req.body || {};
    let payload = body.data || body;
    if (body.backupId) {
      const snap = getBackupSnapshotById(body.backupId);
      if (!snap) {
        return res.status(404).json({ success: false, error: 'Snapshot backup tidak ditemukan' });
      }
      payload = snap.data;
    }
    const counts = restoreDataIntoDb(payload);
    io.to('admin-room').emit('backup:restored', { counts });
    io.emit('vouchers:updated', getAllVouchers());
    res.json({ success: true, counts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/backups/:id', (req, res) => {
  try {
    deleteBackupSnapshotById(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 4. ONE-CLICK AUTO SYNC FROM FIREBASE RTDB
// -------------------------------------------------------------------

export async function syncFromFirebase() {
  const FIREBASE_DB_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';
  try {
    console.log('🔄 [Auto-Sync]: Checking & seeding database from Cloud Firebase...');
    const [trxRes, usersRes, visitsRes, actsRes, vouchersRes, depositsRes] = await Promise.all([
      fetch(`${FIREBASE_DB_URL}/transactions.json`, { signal: AbortSignal.timeout(8000) }).catch(() => null),
      fetch(`${FIREBASE_DB_URL}/registered_users.json`, { signal: AbortSignal.timeout(8000) }).catch(() => null),
      fetch(`${FIREBASE_DB_URL}/permanent_visits.json?orderBy="$key"&limitToLast=80`, { signal: AbortSignal.timeout(8000) }).catch(() => null),
      fetch(`${FIREBASE_DB_URL}/activity_logs.json?orderBy="$key"&limitToLast=80`, { signal: AbortSignal.timeout(8000) }).catch(() => null),
      fetch(`${FIREBASE_DB_URL}/vouchers.json`, { signal: AbortSignal.timeout(6000) }).catch(() => null),
      fetch(`${FIREBASE_DB_URL}/deposits.json`, { signal: AbortSignal.timeout(6000) }).catch(() => null)
    ]);

    if (trxRes && trxRes.ok) {
      const data = await trxRes.json();
      if (data && typeof data === 'object') {
        Object.values(data).forEach((t) => {
          if (t && t.id) saveTransaction(t);
        });
      }
    }

    if (usersRes && usersRes.ok) {
      const data = await usersRes.json();
      if (data && typeof data === 'object') {
        Object.values(data).forEach((u) => {
          if (u && (u.id || u.userId)) saveUser(u);
        });
      }
    }

    if (visitsRes && visitsRes.ok) {
      const data = await visitsRes.json();
      if (data && typeof data === 'object') {
        Object.values(data).forEach((v) => {
          if (v && (v.id || v.userId)) saveVisit(v);
        });
      }
    }

    if (actsRes && actsRes.ok) {
      const data = await actsRes.json();
      if (data && typeof data === 'object') {
        Object.values(data).forEach((a) => {
          if (a && a.id) saveActivity(a);
        });
      }
    }

    if (vouchersRes && vouchersRes.ok) {
      const data = await vouchersRes.json();
      if (data && typeof data === 'object') {
        const list = Array.isArray(data) ? data.filter(Boolean) : Object.values(data).filter(Boolean);
        list.forEach((v) => {
          if (v && v.code) saveVoucher({ ...v, preserveExisting: true });
        });
      }
    }

    if (depositsRes && depositsRes.ok) {
      const data = await depositsRes.json();
      if (data && typeof data === 'object') {
        const list = Array.isArray(data) ? data.filter(Boolean) : Object.values(data).filter(Boolean);
        list.forEach((d) => {
          if (d && d.id) saveDeposit(d);
        });
      }
    }

    console.log('✅ [Auto-Sync]: Database fully seeded and synchronized from Cloud Firebase!');
    return true;
  } catch (err) {
    console.warn('⚠️ [Auto-Sync warning]:', err.message);
    return false;
  }
}

app.post('/api/sync/from-firebase', async (req, res) => {
  const success = await syncFromFirebase();
  res.json({ success, message: success ? 'Data synced from Firebase' : 'Sync error' });
});

// -------------------------------------------------------------------
// 5. TRANSACTION LIVE CHAT (WHATSAPP-STYLE + 3-DAY AUTO CLEANUP)
// -------------------------------------------------------------------

function collectOrderSocketRooms(orderId, thread = null) {
  const rooms = new Set();
  if (orderId) rooms.add(`order-${String(orderId).trim()}`);
  const trx = orderId ? getTransactionById(String(orderId).trim()) : null;

  const addUserRoom = (val) => {
    if (!val || val === '-') return;
    const raw = String(val).trim();
    if (!raw) return;
    rooms.add(`user-${raw}`);
    rooms.add(`user-${raw.toLowerCase()}`);
  };

  if (trx) {
    addUserRoom(trx.userKey);
    addUserRoom(trx.userId);
    addUserRoom(trx.userEmail);
    addUserRoom(trx.customerEmail);
  }
  if (thread) {
    addUserRoom(thread.userKey);
    addUserRoom(thread.userId);
    addUserRoom(thread.userEmail);
  }
  return Array.from(rooms);
}

function runScheduledChatCleanup() {
  try {
    const result = purgeExpiredTransactionChats({ force: false });
    if (result && !result.skipped && (result.deletedMessages > 0 || result.deletedThreads > 0)) {
      console.log(
        `🧹 [Chat Auto-Clean 3 Hari]: Menghapus ${result.deletedMessages} pesan & ${result.deletedThreads} thread yang lewat ${result.retentionDays} hari.`
      );
      io.to('admin-room').emit('chat:cleaned', result);
      io.emit('chat:cleaned', result);
    }
    return result;
  } catch (err) {
    console.warn('⚠️ [Chat Auto-Clean Warning]:', err.message);
    return null;
  }
}

app.get('/api/chats/threads', (req, res) => {
  try {
    const data = getAdminChatThreads({ autoClean: true });
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/chats/settings', (req, res) => {
  try {
    res.json({ success: true, settings: getChatSettings() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/chats/settings', (req, res) => {
  try {
    const { autoCleanEnabled, retentionDays } = req.body || {};
    const settings = updateChatSettings({ autoCleanEnabled, retentionDays });
    let cleanResult = null;
    if (settings.autoCleanEnabled) {
      cleanResult = purgeExpiredTransactionChats({ force: false });
      if (cleanResult && cleanResult.deletedMessages > 0) {
        io.to('admin-room').emit('chat:cleaned', cleanResult);
        io.emit('chat:cleaned', cleanResult);
      }
    }
    io.to('admin-room').emit('chat:settings_updated', settings);
    res.json({ success: true, settings, cleanResult });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/chats/user-summary', (req, res) => {
  try {
    const { userKey, email, orderIds } = req.body || {};
    const result = getUserChatSummaries({ userKey, email, orderIds });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/chats/cleanup', (req, res) => {
  try {
    const days = Number(req.body?.days) || 3;
    const result = purgeExpiredTransactionChats({ days, force: true });
    io.to('admin-room').emit('chat:cleaned', result);
    io.emit('chat:cleaned', result);
    console.log(
      `🧹 [Chat Manual Clean > ${days} Hari]: ${result.deletedMessages} pesan & ${result.deletedThreads} thread dibersihkan.`
    );
    res.json({
      success: true,
      ...result,
      settings: getChatSettings()
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/chats/:orderId', (req, res) => {
  try {
    const orderId = req.params.orderId;
    const data = getTransactionChatMessages(orderId, { autoClean: true });
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/chats/:orderId/messages', async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const body = req.body || {};
    const text = String(body.message || '').trim();
    if (!orderId || !text) {
      return res.status(400).json({ success: false, error: 'Order ID dan pesan tidak boleh kosong' });
    }

    const senderRole = body.senderRole === 'admin' ? 'admin' : 'customer';
    const recentMsgs = getRecentTransactionChatMessagesBySender(orderId, senderRole, 12);
    const secVerdict = await inspectChatMessageWithSecurityAi({
      message: text,
      senderRole,
      recentSenderMessages: recentMsgs
    });

    if (secVerdict.blocked) {
      let deletedIds = [];
      let updatedThread = null;
      if (secVerdict.deleteMessageIds?.length > 0) {
        const delRes = deleteTransactionChatMessagesByIds(orderId, secVerdict.deleteMessageIds);
        deletedIds = delRes.deletedIds;
        updatedThread = delRes.thread;
        const secPayload = {
          orderId,
          deletedIds,
          thread: updatedThread,
          reason: secVerdict.reason,
          category: secVerdict.category
        };
        io.to('admin-room').emit('chat:security_deleted', secPayload);
        collectOrderSocketRooms(orderId, updatedThread).forEach((room) => {
          io.to(room).emit('chat:security_deleted', secPayload);
        });
      }
      console.log(`🛡️ [Security AI BLOCK trx #${orderId}] (${secVerdict.detector}/${secVerdict.category}): "${text.slice(0, 40)}" | deleted=${deletedIds.length}`);
      return res.status(422).json({
        success: false,
        blockedBySecurityAi: true,
        category: secVerdict.category,
        detector: secVerdict.detector,
        reason: secVerdict.reason,
        error: secVerdict.reason,
        deletedIds,
        thread: updatedThread
      });
    }

    const saved = saveTransactionChatMessage({
      id: body.id,
      orderId,
      senderRole: body.senderRole,
      senderName: body.senderName,
      senderEmail: body.senderEmail,
      senderPicture: body.senderPicture,
      userKey: body.userKey,
      message: text,
      orderMeta: body.orderMeta || {},
      createdAt: body.createdAt,
      createdAtMs: body.createdAtMs
    });

    if (!saved) {
      return res.status(400).json({ success: false, error: 'Gagal menyimpan pesan chat' });
    }

    const payload = {
      orderId,
      message: saved.message,
      thread: saved.thread
    };

    io.to('admin-room').emit('chat:new_message', payload);
    const targetRooms = collectOrderSocketRooms(orderId, saved.thread);
    targetRooms.forEach((room) => {
      io.to(room).emit('chat:new_message', payload);
    });

    console.log(
      `💬 [Chat ${saved.message.senderRole === 'admin' ? 'Admin -> Customer' : 'Customer -> Admin'}]: #${orderId}: "${text.slice(0, 60)}"`
    );

    res.status(201).json({
      success: true,
      data: saved.message,
      thread: saved.thread
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/chats/:orderId/read', (req, res) => {
  try {
    const orderId = req.params.orderId;
    const readerRole = req.body?.readerRole === 'admin' ? 'admin' : 'customer';
    const result = markTransactionChatsAsRead(orderId, readerRole);

    const readPayload = { orderId, readerRole, ...result };
    io.to('admin-room').emit('chat:read', readPayload);
    const targetRooms = collectOrderSocketRooms(orderId);
    targetRooms.forEach((room) => {
      io.to(room).emit('chat:read', readPayload);
    });

    res.json({ success: true, ...readPayload });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/chats/:orderId', (req, res) => {
  try {
    const orderId = req.params.orderId;
    const result = deleteTransactionChatThread(orderId);
    const cleanPayload = {
      orderId,
      deletedMessages: result.deletedMessages,
      deletedThreads: 1,
      deletedOrderIds: [orderId],
      affectedOrderIds: [orderId]
    };
    io.to('admin-room').emit('chat:cleaned', cleanPayload);
    io.to(`order-${orderId}`).emit('chat:cleaned', cleanPayload);
    io.emit('chat:cleaned', cleanPayload);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 9. SELLER STORES REPOSITORY (TOKO SELLER TERDAFTAR)
// -------------------------------------------------------------------

app.get('/api/seller-stores', (req, res) => {
  try {
    const stores = getAllSellerStores();
    res.json({ success: true, count: stores.length, data: stores });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/seller-stores', (req, res) => {
  try {
    const body = req.body;
    if (!body || !body.storeName) {
      return res.status(400).json({ success: false, error: 'Store data & storeName are required' });
    }
    const saved = saveSellerStore(body);
    io.to('admin-room').emit('seller:store_updated', saved);
    io.emit('seller:store_updated', saved);
    res.status(201).json({ success: true, data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/seller-stores/:id', (req, res) => {
  try {
    deleteSellerStore(req.params.id);
    io.to('admin-room').emit('seller:store_deleted', { id: req.params.id });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Review Pendaftaran Seller Toko (Approve / Reject / Suspend / Reopen)
app.patch('/api/seller-stores/:id/review', (req, res) => {
  try {
    const storeId = req.params.id;
    const { action, reason, adminName, storeData } = req.body || {};
    if (storeData && storeData.storeName && !getSellerStoreByIdOrEmail(storeId, storeData.ownerEmail)) {
      saveSellerStore({ ...storeData, id: storeId });
    }
    const result = reviewSellerStoreInDb({ storeId, action, reason, adminName });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }
    if (action === 'approve' || action === 'reopen') {
      const storeProds = getAllSellerProducts().filter((p) => p && p.sellerId === result.store.id);
      storeProds.forEach((p) => {
        if (p.status === 'active') {
          io.to('admin-room').emit('seller:product_updated', p);
          io.emit('seller:product_updated', p);
        }
      });
    }
    io.to('admin-room').emit('seller:store_updated', result.store);
    io.emit('seller:store_updated', result.store);
    console.log(`🏪 [Seller Review]: ${result.store.storeName} -> ${result.store.status} (${action})`);
    res.json({ success: true, data: result.store });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Kurangi Saldo Dompet Seller
app.post('/api/seller-stores/:id/deduct-wallet', (req, res) => {
  try {
    const sellerId = req.params.id;
    const { ownerEmail, amount, reason, adminName, storeData } = req.body || {};
    if (storeData && storeData.storeName) {
      saveSellerStore({ ...storeData, id: sellerId });
    }
    const result = deductSellerWalletInDb({ sellerId, ownerEmail, amount, reason, adminName });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }
    io.to('admin-room').emit('user:presence_updated', result.user);
    io.emit('user:presence_updated', result.user);
    io.emit('seller:wallet_updated', {
      userId: result.user.id,
      email: result.user.email,
      newBalance: result.newBalance,
      type: 'deduct',
      amount: result.deductedAmount,
      reason: result.reason
    });
    console.log(`📉 [Seller Deduct]: ${result.store.storeName} (-Rp ${Number(amount).toLocaleString('id-ID')}) -> Saldo Rp ${Number(result.newBalance).toLocaleString('id-ID')}`);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 10. SELLER WITHDRAWALS (PENCAIRAN UANG SELLER)
// -------------------------------------------------------------------

app.get('/api/seller-withdrawals', (req, res) => {
  try {
    const list = getAllSellerWithdrawals();
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/seller-withdrawals/user/:key', (req, res) => {
  try {
    const list = getSellerWithdrawalsByUser(req.params.key);
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/seller-withdrawals', (req, res) => {
  try {
    const {
      id,
      sellerId,
      ownerEmail,
      storeData,
      amount,
      methodId,
      methodLabel,
      destinationNumber,
      destinationName,
      note
    } = req.body || {};

    if (storeData && storeData.storeName) {
      saveSellerStore(storeData);
    }

    const result = createSellerWithdrawalInDb({
      id,
      sellerId: sellerId || storeData?.id,
      ownerEmail: ownerEmail || storeData?.ownerEmail,
      amount,
      methodId,
      methodLabel,
      destinationNumber,
      destinationName,
      note
    });

    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }

    io.to('admin-room').emit('seller:withdrawal_updated', result.withdrawal);
    io.emit('seller:withdrawal_updated', result.withdrawal);
    console.log(`🏦 [Seller Withdrawal Req]: ${result.store.storeName} -> Rp ${Number(amount).toLocaleString('id-ID')} via ${result.withdrawal.methodLabel}`);
    res.status(201).json({ success: true, data: result.withdrawal, availableBalance: result.availableBalance });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/seller-withdrawals/:id', (req, res) => {
  try {
    const id = req.params.id;
    const { action, reason, adminName } = req.body || {};
    const result = processSellerWithdrawalInDb({ id, action, reason, adminName });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }

    if (result.user) {
      io.to('admin-room').emit('user:presence_updated', result.user);
      io.emit('user:presence_updated', result.user);
      io.emit('seller:wallet_updated', {
        userId: result.user.id,
        email: result.user.email,
        newBalance: result.newBalance,
        type: 'withdrawal',
        amount: result.withdrawal.amount,
        methodLabel: result.withdrawal.methodLabel
      });
    }

    io.to('admin-room').emit('seller:withdrawal_updated', result.withdrawal);
    io.emit('seller:withdrawal_updated', result.withdrawal);
    console.log(`💸 [Seller Withdrawal ${action}]: #${id} -> ${result.withdrawal.status}`);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 11. PRODUCT RATINGS (BINTANG PRODUK & KALKULASI KE PROFIL SELLER)
// -------------------------------------------------------------------

app.get('/api/product-ratings', (req, res) => {
  try {
    const list = getAllProductRatings();
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/product-ratings', (req, res) => {
  try {
    const body = req.body;
    if (!body || !body.productId) {
      return res.status(400).json({ success: false, error: 'productId is required' });
    }
    const { rating, updatedStore } = saveProductRating(body);
    io.emit('product_rating:updated', rating);
    if (updatedStore) {
      io.to('admin-room').emit('seller:store_updated', updatedStore);
      io.emit('seller:store_updated', updatedStore);
    }
    res.status(201).json({ success: true, data: rating, store: updatedStore });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 12. SELLER PRODUCTS & GOOGLE DRIVE 5TB IMAGE BRIDGE (APPS SCRIPT)
// -------------------------------------------------------------------

function extractAdminToken(req) {
  const authHeader = req.headers.authorization;
  return req.body?.token || (authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : null);
}

function requireAdminSession(req, res) {
  const token = extractAdminToken(req);
  if (!token) {
    res.status(401).json({ success: false, error: 'Token sesi admin wajib disertakan.' });
    return null;
  }
  const session = verifyAdminSessionToken(token);
  if (!session) {
    res.status(401).json({ success: false, error: 'Sesi admin tidak valid atau kedaluwarsa.' });
    return null;
  }
  return session;
}

function isValidAppsScriptExecUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return false;
  return /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+\/|macros\/)s\/[A-Za-z0-9_-]+\/exec(?:\?.*)?$/i.test(clean);
}

async function callGdriveAppsScript({ webAppUrl, secret, payload, timeoutMs = 28000 }) {
  const cleanUrl = String(webAppUrl || '').trim();
  if (!isValidAppsScriptExecUrl(cleanUrl)) {
    throw new Error('URL Google Apps Script harus berformat https://script.google.com/macros/s/.../exec');
  }

  const res = await fetch(cleanUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, secret: String(secret || '') }),
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs)
  });

  const text = await res.text();
  const trimmed = String(text || '').trim();
  if (!trimmed) {
    throw new Error(`Google Apps Script mengembalikan respons kosong (HTTP ${res.status}).`);
  }
  if (trimmed.startsWith('<') || trimmed.toLowerCase().includes('<!doctype html')) {
    throw new Error(
      'Google Apps Script membalas halaman HTML/Login. Pastikan Deploy Web App sudah diset ke Execute as: Me dan Who has access: Anyone.'
    );
  }

  let parsed = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`Respons Google Apps Script bukan JSON valid: ${trimmed.slice(0, 120)}`);
  }

  if (!parsed || parsed.success !== true) {
    throw new Error(parsed?.error || `Upload Google Drive gagal (HTTP ${res.status}).`);
  }
  return parsed;
}

function buildGdriveThumbUrl(fileId) {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(String(fileId).trim())}&sz=w1000`;
}

const GDRIVE_FIREBASE_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app/chaiz_gdrive_bridge.json';

async function syncGdriveBridgeToFirebase(settingsObj) {
  try {
    if (!settingsObj || !settingsObj.webAppUrl) return;
    await fetch(GDRIVE_FIREBASE_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webAppUrl: settingsObj.webAppUrl || '',
        secret: settingsObj.secret || '',
        targetEmail: settingsObj.targetEmail || 'chaizstore51@gmail.com',
        lastTestedAt: settingsObj.lastTestedAt || '',
        lastStatus: settingsObj.lastStatus || 'configured',
        lastFolderName: settingsObj.lastFolderName || '',
        lastOwnerEmail: settingsObj.lastOwnerEmail || '',
        lastError: settingsObj.lastError || '',
        updatedAt: new Date().toISOString()
      }),
      signal: AbortSignal.timeout(5000)
    });
  } catch (_) {}
}

async function pullGdriveBridgeFromFirebaseIfMissing() {
  try {
    const current = getGdriveSettings();
    if (current.webAppUrl) {
      await syncGdriveBridgeToFirebase(current);
      return current;
    }
    const res = await fetch(`${GDRIVE_FIREBASE_URL}?ts=${Date.now()}`, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const fb = await res.json().catch(() => null);
      if (fb && fb.webAppUrl) {
        return saveGdriveSettings(fb);
      }
    }
  } catch (_) {}
  return getGdriveSettings();
}

app.get('/api/seller-products/gdrive-status', async (req, res) => {
  try {
    const s = getPublicGdriveSettings();
    if (!s.configured) {
      const synced = await pullGdriveBridgeFromFirebaseIfMissing();
      return res.json({
        success: true,
        configured: synced.configured,
        targetEmail: synced.targetEmail,
        lastStatus: synced.lastStatus,
        lastFolderName: synced.lastFolderName
      });
    }
    res.json({
      success: true,
      configured: s.configured,
      targetEmail: s.targetEmail,
      lastStatus: s.lastStatus,
      lastFolderName: s.lastFolderName
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/gdrive-settings', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    res.json({ success: true, data: getPublicGdriveSettings() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/gdrive-settings', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    const { webAppUrl = '', secret, targetEmail } = req.body || {};
    const cleanUrl = String(webAppUrl || '').trim();
    if (cleanUrl && !isValidAppsScriptExecUrl(cleanUrl)) {
      return res.status(400).json({
        success: false,
        error: 'URL harus berbentuk https://script.google.com/macros/s/.../exec'
      });
    }
    const updated = saveGdriveSettings({
      webAppUrl: cleanUrl,
      ...(secret !== undefined ? { secret: String(secret).trim() } : {}),
      ...(targetEmail !== undefined ? { targetEmail: String(targetEmail).toLowerCase().trim() } : {}),
      lastStatus: cleanUrl ? 'configured' : 'unconfigured',
      lastError: ''
    });
    syncGdriveBridgeToFirebase(getGdriveSettings());
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/gdrive-settings/test', async (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    const current = getGdriveSettings();
    const targetUrl = String(req.body?.webAppUrl ?? current.webAppUrl ?? '').trim();
    const targetSecret = String(req.body?.secret ?? current.secret ?? '').trim();
    const expectedOwnerEmail = String(req.body?.targetEmail ?? current.targetEmail ?? 'chaizstore51@gmail.com')
      .toLowerCase()
      .trim();

    if (!targetUrl) {
      return res.status(400).json({ success: false, error: 'Masukkan Web App URL Google Apps Script terlebih dahulu.' });
    }
    if (!isValidAppsScriptExecUrl(targetUrl)) {
      return res.status(400).json({
        success: false,
        error: 'Format URL tidak valid. Gunakan link /exec hasil Deploy Web App dari script.google.com.'
      });
    }

    const pingRes = await callGdriveAppsScript({
      webAppUrl: targetUrl,
      secret: targetSecret,
      payload: { action: 'ping', expectedOwnerEmail },
      timeoutMs: 20000
    });

    const detectedEmail = String(pingRes.ownerEmail || '').toLowerCase().trim();
    if (
      expectedOwnerEmail &&
      detectedEmail.includes('@') &&
      detectedEmail !== expectedOwnerEmail
    ) {
      throw new Error(
        `Akun Google Drive yang terhubung adalah "${detectedEmail}", bukan "${expectedOwnerEmail}". Harap Deploy Apps Script dari akun ${expectedEmail}.`
      );
    }

    const saved = saveGdriveSettings({
      webAppUrl: targetUrl,
      secret: targetSecret,
      targetEmail: expectedOwnerEmail,
      lastTestedAt: new Date().toISOString(),
      lastStatus: 'connected',
      lastFolderName: pingRes.folderName || 'ChaizStore_Produk',
      lastOwnerEmail: pingRes.ownerEmail || expectedOwnerEmail,
      lastError: ''
    });

    syncGdriveBridgeToFirebase(getGdriveSettings());
    console.log(`☁️ [Google Drive Connected]: Folder "${saved.lastFolderName}" (${saved.lastOwnerEmail || 'OK'})`);
    res.json({ success: true, data: saved, ping: pingRes });
  } catch (err) {
    saveGdriveSettings({
      lastTestedAt: new Date().toISOString(),
      lastStatus: 'error',
      lastError: err.message || 'Gagal terhubung ke Google Apps Script'
    });
    res.status(400).json({ success: false, error: err.message || 'Gagal menguji koneksi Google Drive.' });
  }
});

app.post('/api/seller-products/upload-image', async (req, res) => {
  try {
    const { dataUrl, fileName, sellerId, sellerStoreName, productName } = req.body || {};
    const rawDataUrl = String(dataUrl || '').trim();
    const match = rawDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\r\n]+)$/i);
    if (!match) {
      return res.status(400).json({
        success: false,
        error: 'Format foto tidak valid. Gunakan gambar JPG, PNG, atau WEBP.'
      });
    }

    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const base64Data = match[2].replace(/\s+/g, '');
    const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
    if (estimatedBytes > 5 * 1024 * 1024) {
      return res.status(400).json({
        success: false,
        error: 'Ukuran foto setelah kompresi masih melebihi 5 MB.'
      });
    }

    let settings = getGdriveSettings();
    if (!settings.webAppUrl) {
      settings = await pullGdriveBridgeFromFirebaseIfMissing();
    }
    if (!settings.webAppUrl) {
      return res.status(400).json({
        success: false,
        code: 'GDRIVE_NOT_CONFIGURED',
        error: 'Penyimpanan Google Drive belum disetel Admin. Buka Admin Studio -> Seller Toko -> Google Drive Storage untuk menempel URL Web App Apps Script.'
      });
    }

    const ext = mimeType.split('/')[1] === 'png' ? 'png' : mimeType.split('/')[1] === 'webp' ? 'webp' : 'jpg';
    const slugBase = String(sellerStoreName || productName || fileName || sellerId || 'produk')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'produk';
    const finalFileName = `chaiz_${slugBase}_${Date.now()}.${ext}`;

    const driveRes = await callGdriveAppsScript({
      webAppUrl: settings.webAppUrl,
      secret: settings.secret,
      payload: {
        action: 'upload',
        fileName: finalFileName,
        mimeType,
        base64Data,
        expectedOwnerEmail: settings.targetEmail || 'chaizstore51@gmail.com',
        sellerId: String(sellerId || ''),
        storeName: String(sellerStoreName || '')
      }
    });

    const fileId = String(driveRes.fileId || '').trim();
    if (!fileId) {
      return res.status(502).json({ success: false, error: 'Google Drive tidak mengembalikan fileId.' });
    }

    const imageUrl = driveRes.thumbnailUrl || buildGdriveThumbUrl(fileId);
    console.log(`☁️ [GDrive Product Upload]: ${finalFileName} (${Math.round(estimatedBytes / 1024)} KB) -> ${fileId}`);

    res.status(201).json({
      success: true,
      data: {
        fileId,
        fileName: driveRes.fileName || finalFileName,
        folderName: driveRes.folderName || settings.lastFolderName || 'ChaizStore_Produk',
        imageUrl,
        proxyUrl: `/api/media/gdrive/${encodeURIComponent(fileId)}`,
        viewUrl: driveRes.viewUrl || `https://drive.google.com/file/d/${fileId}/view`,
        sizeBytes: driveRes.sizeBytes || estimatedBytes
      }
    });
  } catch (err) {
    res.status(502).json({ success: false, error: err.message || 'Gagal mengunggah foto ke Google Drive.' });
  }
});

app.get('/api/media/gdrive/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!fileId || !/^[A-Za-z0-9_-]{8,120}$/.test(fileId)) {
    return res.status(400).send('Invalid fileId');
  }
  const candidates = [
    buildGdriveThumbUrl(fileId),
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1000`,
    `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`
  ];
  for (const targetUrl of candidates) {
    try {
      const upstream = await fetch(targetUrl, {
        redirect: 'follow',
        signal: AbortSignal.timeout(12000)
      });
      const contentType = upstream.headers.get('content-type') || '';
      if (upstream.ok && contentType.toLowerCase().startsWith('image/')) {
        const buffer = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buffer);
      }
    } catch (_) {}
  }
  res.status(404).send('Image unavailable from Google Drive');
});

app.get('/api/seller-products', (req, res) => {
  try {
    const list = getAllSellerProducts();
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/seller-products', (req, res) => {
  try {
    const body = req.body;
    if (!body || !body.name || !body.sellerId) {
      return res.status(400).json({ success: false, error: 'name and sellerId are required' });
    }
    const saved = saveSellerProductInDb(body);
    io.to('admin-room').emit('seller:product_updated', saved);
    io.emit('seller:product_updated', saved);
    res.status(201).json({ success: true, data: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/seller-products/:id', (req, res) => {
  try {
    const token = extractAdminToken(req);
    const adminSess = token ? verifyAdminSessionToken(token) : null;
    const updated = updateSellerProductInDb(req.params.id, req.body || {}, {
      isAdminAction: Boolean(adminSess)
    });
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Produk seller tidak ditemukan' });
    }
    io.to('admin-room').emit('seller:product_updated', updated);
    io.emit('seller:product_updated', updated);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/seller-products/:id/moderate', (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const { action = 'review', note = '', productData = null } = req.body || {};
    if (!getSellerProductById(req.params.id) && productData && productData.sellerId && productData.name) {
      saveSellerProductInDb({ ...productData, id: req.params.id });
    }
    const updated = moderateSellerProductInDb(req.params.id, {
      action,
      note,
      adminName: adminSess.adminName || adminSess.username || 'Admin ChaizStore'
    });
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Produk seller tidak ditemukan' });
    }
    io.to('admin-room').emit('seller:product_updated', updated);
    io.emit('seller:product_updated', updated);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/seller-products/:id', async (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    const deleted = deleteSellerProductInDb(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Produk seller tidak ditemukan' });
    }
    if (deleted?.driveFileId) {
      let settings = getGdriveSettings();
    if (!settings.webAppUrl) {
      settings = await pullGdriveBridgeFromFirebaseIfMissing();
    }
      if (settings.webAppUrl) {
        callGdriveAppsScript({
          webAppUrl: settings.webAppUrl,
          secret: settings.secret,
          payload: { action: 'delete', fileId: deleted.driveFileId },
          timeoutMs: 12000
        }).catch((err) => {
          console.warn('⚠️ [GDrive Cleanup Warning]:', err.message);
        });
      }
    }
    io.to('admin-room').emit('seller:product_deleted', { id: req.params.id });
    io.emit('seller:product_deleted', { id: req.params.id });
    res.json({ success: true, deletedFileId: deleted?.driveFileId || null });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/seller-products/:id', async (req, res) => {
  try {
    const deleted = deleteSellerProductInDb(req.params.id);
    if (deleted?.driveFileId) {
      let settings = getGdriveSettings();
    if (!settings.webAppUrl) {
      settings = await pullGdriveBridgeFromFirebaseIfMissing();
    }
      if (settings.webAppUrl) {
        callGdriveAppsScript({
          webAppUrl: settings.webAppUrl,
          secret: settings.secret,
          payload: { action: 'delete', fileId: deleted.driveFileId },
          timeoutMs: 12000
        }).catch((err) => {
          console.warn('⚠️ [GDrive Cleanup Warning]:', err.message);
        });
      }
    }
    io.to('admin-room').emit('seller:product_deleted', { id: req.params.id });
    io.emit('seller:product_deleted', { id: req.params.id });
    res.json({ success: true, deletedFileId: deleted?.driveFileId || null });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 10B. SELLER INCOMING ORDERS (MANUAL / INSTANT / JOKI)
// -------------------------------------------------------------------

app.get('/api/transactions/seller/:sellerId', (req, res) => {
  try {
    const sellerId = req.params.sellerId;
    const storeName = req.query.storeName || '';
    const list = getTransactionsBySeller(sellerId, storeName);
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/seller/orders/:id/process', (req, res) => {
  try {
    const orderId = req.params.id;
    const body = req.body || {};
    const result = processSellerOrderInDb({
      orderId,
      sellerId: body.sellerId,
      mode: body.mode || 'manual',
      credentials: body.credentials || {},
      sellerNote: body.sellerNote || '',
      rejectReason: body.rejectReason || '',
      adminProofUrl: body.adminProofUrl || null
    });

    if (!result?.success) {
      return res.status(400).json(result || { success: false, error: 'Gagal memproses pesanan seller.' });
    }

    let updated = result.transaction;
    if (updated && updated.status === 'completed') {
      updated = trySettleAndEmitSellerOrder(updated);
    }

    if (updated) {
      io.to('admin-room').emit('order:updated', updated);
      const targetRooms = new Set();
      if (updated.id) targetRooms.add(`order-${updated.id}`);
      if (updated.userKey) {
        targetRooms.add(`user-${updated.userKey}`);
        targetRooms.add(`user-${String(updated.userKey).toLowerCase().trim()}`);
      }
      if (updated.userId) {
        targetRooms.add(`user-${updated.userId}`);
        targetRooms.add(`user-${String(updated.userId).toLowerCase().trim()}`);
      }
      if (updated.userEmail && updated.userEmail !== '-') {
        targetRooms.add(`user-${String(updated.userEmail).toLowerCase().trim()}`);
      }
      if (updated.customerEmail && updated.customerEmail !== '-') {
        targetRooms.add(`user-${String(updated.customerEmail).toLowerCase().trim()}`);
      }
      targetRooms.forEach((room) => io.to(room).emit('order:user_updated', updated));
      io.emit('order:updated', updated);
      io.emit('order:user_updated_global', updated);
    }

    if (result.updatedProduct) {
      io.to('admin-room').emit('seller:product_updated', result.updatedProduct);
      io.emit('seller:product_updated', result.updatedProduct);
    }

    console.log(`📦 [Seller Order ${result.mode.toUpperCase()}]: #${orderId} diproses oleh ${body.sellerId}`);
    res.json({ success: true, mode: result.mode, data: updated, transaction: updated, updatedProduct: result.updatedProduct });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 10C. DIRECT CHATME (DEVELOPER ADMIN & CUSTOMER <-> SELLER)
// -------------------------------------------------------------------

function collectDirectChatRooms(thread) {
  const rooms = new Set();
  if (!thread) return rooms;
  if (thread.threadId) rooms.add(`direct-${thread.threadId}`);
  if (thread.customerId) {
    rooms.add(`user-${thread.customerId}`);
    rooms.add(`user-${String(thread.customerId).toLowerCase().trim()}`);
  }
  if (thread.customerEmail) {
    rooms.add(`user-${String(thread.customerEmail).toLowerCase().trim()}`);
  }
  if (thread.customerUsername) {
    rooms.add(`user-${String(thread.customerUsername).toLowerCase().trim()}`);
  }
  if (thread.threadType === 'dev_admin') {
    rooms.add('admin-room');
  } else if (thread.sellerId) {
    rooms.add(`user-${thread.sellerId}`);
    rooms.add(`user-${String(thread.sellerId).toLowerCase().trim()}`);
  }
  return rooms;
}

app.get('/api/direct-chats/threads', (req, res) => {
  try {
    const isAdmin = req.query.role === 'admin';
    const threads = getDirectChatThreadsForViewer({
      userId: req.query.userId || '',
      email: req.query.email || '',
      sellerStoreId: req.query.sellerId || '',
      isAdmin
    });
    res.json({ success: true, threads });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/direct-chats/unread', (req, res) => {
  try {
    const summary = getDirectChatUnreadSummaryInDb({
      userId: req.query.userId || '',
      email: req.query.email || '',
      sellerStoreId: req.query.sellerId || ''
    });
    res.json({ success: true, ...summary });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/direct-chats/threads/open', (req, res) => {
  try {
    const thread = ensureDirectChatThreadInDb(req.body || {});
    res.json({ success: true, thread });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/direct-chats/:threadId/messages', (req, res) => {
  try {
    const data = getDirectChatMessagesInDb(req.params.threadId);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/direct-chats/:threadId/messages', async (req, res) => {
  try {
    const threadId = req.params.threadId;
    const body = req.body || {};
    const text = String(body.message || '').trim();
    if (!text) {
      return res.status(400).json({ success: false, error: 'Pesan tidak boleh kosong.' });
    }

    const senderRole = body.senderRole === 'admin' ? 'admin' : body.senderRole === 'seller' ? 'seller' : 'customer';
    const recentMsgs = getRecentDirectChatMessagesBySender(threadId, senderRole, body.senderId || '', 12);
    const secVerdict = await inspectChatMessageWithSecurityAi({
      message: text,
      senderRole,
      recentSenderMessages: recentMsgs
    });

    if (secVerdict.blocked) {
      let deletedIds = [];
      let updatedThread = null;
      if (secVerdict.deleteMessageIds?.length > 0) {
        const delRes = deleteDirectChatMessagesByIds(threadId, secVerdict.deleteMessageIds);
        deletedIds = delRes.deletedIds;
        updatedThread = delRes.thread;
        const secPayload = {
          threadId,
          deletedIds,
          thread: updatedThread,
          reason: secVerdict.reason,
          category: secVerdict.category
        };
        collectDirectChatRooms(updatedThread || { threadId, threadType: body.threadType, customerId: body.customerId, sellerId: body.sellerId }).forEach((r) => {
          io.to(r).emit('direct_chat:security_deleted', secPayload);
        });
      }
      console.log(`🛡️ [Security AI BLOCK ChatMe ${threadId}] (${secVerdict.detector}/${secVerdict.category}): "${text.slice(0, 40)}" | deleted=${deletedIds.length}`);
      return res.status(422).json({
        success: false,
        blockedBySecurityAi: true,
        category: secVerdict.category,
        detector: secVerdict.detector,
        reason: secVerdict.reason,
        error: secVerdict.reason,
        deletedIds,
        thread: updatedThread
      });
    }

    const saved = saveDirectChatMessageInDb({
      ...body,
      threadId,
      message: text
    });
    if (!saved) {
      return res.status(400).json({ success: false, error: 'Gagal menyimpan pesan.' });
    }
    const payload = {
      threadId: saved.thread.threadId,
      message: saved.message,
      thread: saved.thread
    };
    const rooms = collectDirectChatRooms(saved.thread);
    rooms.forEach((r) => io.to(r).emit('direct_chat:new_message', payload));
    console.log(`💬 [ChatMe ${saved.thread.threadType}] ${saved.message.senderRole}: "${text.slice(0, 60)}"`);
    res.status(201).json({ success: true, data: saved.message, thread: saved.thread });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/direct-chats/:threadId/read', (req, res) => {
  try {
    const result = markDirectChatReadInDb({
      threadId: req.params.threadId,
      readerRole: req.body?.readerRole || 'customer'
    });
    const rooms = collectDirectChatRooms(result.thread);
    rooms.forEach((r) => io.to(r).emit('direct_chat:read', result));
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/direct-chats/:threadId', (req, res) => {
  try {
    const result = deleteDirectChatThreadInDb(req.params.threadId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// 11. PASSWORD RESET REQUESTS (LUPA PASSWORD -> ADMIN RESET 123456)
// -------------------------------------------------------------------

app.get('/api/password-resets', (req, res) => {
  if (!requireAdminSession(req, res)) return;
  try {
    const list = getAllPasswordResetRequests();
    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/password-resets/active', (req, res) => {
  try {
    const { userId = '', email = '', username = '' } = req.query || {};
    const active = getActivePasswordResetForUser({ userId, email, username });
    res.json({ success: true, data: active });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/password-resets', (req, res) => {
  try {
    const body = req.body || {};
    const result = createPasswordResetRequestInDb(body);
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }
    io.to('admin-room').emit('password_reset:incoming', result.request);
    console.log(`🔑 [Password Reset Request]: @${result.request.username} (${result.request.accountName})`);
    res.status(201).json({ success: true, data: result.request });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/password-resets/execute', (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const {
      requestId,
      userId,
      username,
      userEmail,
      accountName,
      tempPassword = '123456'
    } = req.body || {};

    const result = executeAdminPasswordResetInDb({
      requestId,
      userId,
      username,
      userEmail,
      accountName,
      tempPassword,
      adminName: adminSess.username || 'Admin ChaizStore'
    });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }

    const publicPayload = {
      id: result.request.id,
      userId: result.user.id,
      userEmail: result.user.email,
      accountName: result.request.accountName,
      username: result.request.username,
      usernameLower: result.request.usernameLower,
      storeName: result.request.storeName || null,
      status: result.request.status,
      tempPassword: result.tempPassword,
      resetBy: result.request.resetBy,
      resetAt: result.request.resetAt,
      mustChangePassword: true
    };

    io.to('admin-room').emit('password_reset:updated', result.request);
    io.to('admin-room').emit('user:presence_updated', result.user);
    if (result.user.id) {
      io.to(`user-${result.user.id}`).emit('password_reset:completed_by_admin', publicPayload);
    }
    if (result.user.email) {
      io.to(`user-${String(result.user.email).toLowerCase().trim()}`).emit('password_reset:completed_by_admin', publicPayload);
    }
    if (result.request.usernameLower) {
      io.to(`user-${result.request.usernameLower}`).emit('password_reset:completed_by_admin', publicPayload);
    }
    io.emit('password_reset:global_notice', publicPayload);

    console.log(`🔐 [Admin Reset Password]: @${result.request.username} -> ${result.tempPassword}`);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/password-resets/:id/ack', (req, res) => {
  try {
    const { userId = '', username = '', markCompleted = false } = req.body || {};
    acknowledgePasswordResetNoticeInDb({
      id: req.params.id,
      userId,
      username,
      markCompleted: Boolean(markCompleted)
    });
    if (markCompleted) {
      io.to('admin-room').emit('password_reset:updated', { id: req.params.id, status: 'completed' });
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/password-resets/:id/reject', (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const updated = rejectPasswordResetRequestInDb({
      id: req.params.id,
      reason: req.body?.reason || 'Data tidak cocok atau pengajuan ditolak.',
      adminName: adminSess.username || 'Admin ChaizStore'
    });
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Permintaan tidak ditemukan.' });
    }
    io.to('admin-room').emit('password_reset:updated', updated);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// WHATSAPP BOT 24 JAM & STRUK OTOMATIS ENDPOINTS
// -------------------------------------------------------------------
app.get('/api/wa-bot/status', (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    res.json({ success: true, data: getWhatsappBotStatusSnapshot({ includeAiSecret: true }) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/wa-bot/activate', async (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const result = await activateWhatsappBot({
      botName: req.body?.botName || '',
      botPhone: req.body?.botPhone || ''
    });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }
    res.json({ success: true, data: { state: result.state, workerOnline: true } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/wa-bot/disconnect', async (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const result = await disconnectWhatsappBot();
    res.json({ success: true, data: { state: result.state } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/wa-bot/payment-config', async (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const incoming = req.body?.paymentConfig && typeof req.body.paymentConfig === 'object'
      ? req.body.paymentConfig
      : (req.body || {});
    const saved = await saveWhatsappPaymentConfig(incoming);
    res.json({ success: true, data: { paymentConfig: saved } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/wa-bot/payment-test', async (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const cfg = getWhatsappPaymentConfig();
    const result = await enqueueOrSendWhatsappReceipt({
      orderId: `PAYTEST-${Date.now().toString().slice(-4)}`,
      customerName: adminSess.adminName || 'Tes Payment Admin',
      phone: req.body?.phone || '',
      message: cfg.message,
      sendPaymentImage: Boolean(cfg.includeImage),
      triggerSource: 'payment_test'
    });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error || 'Gagal mengirim tes payment WhatsApp.' });
    }
    res.json({ success: true, data: result.data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/wa-bot/ai-config', async (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const incoming = req.body?.aiConfig && typeof req.body.aiConfig === 'object'
      ? req.body.aiConfig
      : (req.body || {});
    await saveWhatsappAiConfig(incoming, { ioRef: io });
    res.json({ success: true, data: { aiConfig: getWhatsappAiConfig({ includeSecret: true }) } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/wa-bot/ai-test', async (req, res) => {
  const adminSess = requireAdminSession(req, res);
  if (!adminSess) return;
  try {
    const msg = String(req.body?.message || 'cek stok gemini pro').trim();
    const result = await runAiPreviewReply(msg);
    res.json({ success: true, data: result, aiConfig: getWhatsappAiConfig({ includeSecret: false }) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/wa-bot/send', async (req, res) => {
  try {
    const token = extractAdminToken(req);
    const adminSess = token ? verifyAdminSessionToken(token) : null;
    const orderId = String(req.body?.orderId || '').trim();
    const triggerSource = String(req.body?.triggerSource || (adminSess ? 'web_fulfill' : 'instant_auto')).trim();
    let phone = req.body?.phone || '';
    let customerName = req.body?.customerName || 'Pelanggan';

    if (!adminSess) {
      if (!orderId) {
        return res.status(401).json({
          success: false,
          error: 'Akses ditolak. Diperlukan sesi admin atau ID pesanan instant sah.'
        });
      }
      let trx = getTransactionById(orderId);
      if (!trx) {
        try {
          const fbRes = await fetch(
            `https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app/transactions/${encodeURIComponent(orderId)}.json`,
            { signal: AbortSignal.timeout(4000) }
          );
          if (fbRes.ok) trx = await fbRes.json().catch(() => null);
        } catch (_) {}
      }
      const isVerifiedInstant =
        trx &&
        String(trx.status || '').toLowerCase() === 'completed' &&
        (trx.autoDelivered === true || trx.deliveryMethod === 'instant_auto');
      if (!isVerifiedInstant) {
        return res.status(401).json({
          success: false,
          error: 'Pesanan Instant terverifikasi tidak ditemukan atau belum berstatus selesai.'
        });
      }
      phone = trx.customerPhone || phone;
      customerName = trx.customerName || customerName;
    }

    const result = await enqueueOrSendWhatsappReceipt({
      orderId,
      customerName,
      phone,
      message: req.body?.message || '',
      receiptMeta: req.body?.receiptMeta || null,
      fallbackMessage: req.body?.fallbackMessage || '',
      triggerSource
    });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error || 'Gagal mengirim struk WhatsApp.' });
    }
    res.json({ success: true, data: result.data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------------
// GRANULAR PRODUCTS & GUDANG RESTOCK SYNC ENDPOINTS
// -------------------------------------------------------------------
const PRODUCTS_FIREBASE_URL = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app/products.json';

app.get('/api/products', async (req, res) => {
  try {
    let rawCloud = null;
    try {
      const fbRes = await fetch(`${PRODUCTS_FIREBASE_URL}?ts=${Date.now()}`, {
        signal: AbortSignal.timeout(5000)
      });
      if (fbRes.ok) {
        rawCloud = await fbRes.json().catch(() => null);
      }
    } catch (_) {}

    const baseList = rawCloud || getAllProductsFromDb();
    const merged = baseList && (Array.isArray(baseList) ? baseList.length > 0 : Object.keys(baseList).length > 0)
      ? mergeProductsWithCatalog(baseList)
      : [];
    if (merged.length > 0) {
      saveAllProductsInDb(merged);
    }
    res.json({ success: true, data: merged });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/products', async (req, res) => {
  try {
    const body = req.body || {};
    const mutAction = String(body.action || '').trim();
    if (!mutAction) {
      return res.status(400).json({ success: false, error: 'Aksi mutasi produk wajib diisi.' });
    }

    const token = extractAdminToken(req);
    const adminSess = token ? verifyAdminSessionToken(token) : null;
    const isOrderDeduction = mutAction === 'deduct_stock' || mutAction === 'claim_instant';

    if (!adminSess) {
      if (!isOrderDeduction || !body.orderId) {
        return res.status(401).json({
          success: false,
          error: 'Sesi admin diperlukan untuk mengubah stok & data Gudang produk.'
        });
      }
      let trx = getTransactionById(String(body.orderId).trim());
      if (!trx) {
        try {
          const fbRes = await fetch(
            `https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app/transactions/${encodeURIComponent(String(body.orderId).trim())}.json`,
            { signal: AbortSignal.timeout(4000) }
          );
          if (fbRes.ok) trx = await fbRes.json().catch(() => null);
        } catch (_) {}
      }
      if (!trx || !trx.id) {
        return res.status(401).json({
          success: false,
          error: 'Transaksi orderId tidak terverifikasi untuk pengurangan stok.'
        });
      }
    }

    let rawCloud = null;
    try {
      const fbRes = await fetch(`${PRODUCTS_FIREBASE_URL}?ts=${Date.now()}`, {
        signal: AbortSignal.timeout(5000)
      });
      if (fbRes.ok) {
        rawCloud = await fbRes.json().catch(() => null);
      }
    } catch (_) {}

    const baseList = rawCloud || getAllProductsFromDb();
    const nextCatalog = applyProductMutationOnList(baseList, body);
    saveAllProductsInDb(nextCatalog);

    let firebaseOk = false;
    try {
      const putRes = await fetch(PRODUCTS_FIREBASE_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextCatalog),
        signal: AbortSignal.timeout(8000)
      });
      firebaseOk = putRes.ok;
    } catch (_) {}

    io.emit('products:updated', nextCatalog);
    res.json({ success: true, firebaseSynced: firebaseOk, data: nextCatalog });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Start Server
server.listen(PORT, '0.0.0.0', async () => {
  console.log(`\n======================================================`);
  console.log(`🚀 CHAIZSTORE DEDICATED BACKEND SERVER RUNNING`);
  console.log(`📡 URL: http://0.0.0.0:${PORT}`);
  console.log(`⚡ WebSocket Engine: Socket.io Active`);
  console.log(`💾 Database: SQLite High-Performance WAL Storage`);
  console.log(`======================================================\n`);

  // Jalankan pembersihan chat otomatis > 3 hari saat startup & setiap 15 menit
  runScheduledChatCleanup();
  setInterval(runScheduledChatCleanup, 15 * 60 * 1000);

  // Inisialisasi WhatsApp Multi-Device Bot 24 Jam (Struk Otomatis) lebih dulu agar langsung online
  initWhatsappBotWorker(io).catch((err) => {
    console.warn('⚠️ [WA Bot Init Warning]:', err?.message || err);
  });

  // Mirror realtime perubahan products dari Firebase ke SQLite & seluruh klien Socket.io
  const startProductsCloudMirror = () => {
    const syncOnce = async () => {
      try {
        const res = await fetch(`${PRODUCTS_FIREBASE_URL}?ts=${Date.now()}`, {
          signal: AbortSignal.timeout(6000)
        });
        if (!res.ok) return;
        const raw = await res.json().catch(() => null);
        if (!raw) return;
        const merged = mergeProductsWithCatalog(raw);
        if (merged.length > 0) {
          saveAllProductsInDb(merged);
          io.emit('products:updated', merged);
        }
      } catch (_) {}
    };

    const connectSse = async () => {
      const ac = new AbortController();
      let idleTimer = null;
      const resetIdle = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => ac.abort(), 70000);
      };
      try {
        resetIdle();
        const res = await fetch(PRODUCTS_FIREBASE_URL, {
          headers: { Accept: 'text/event-stream' },
          signal: ac.signal
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buf = '';
        while (true) {
          resetIdle();
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const events = buf.split(/\r?\n\r?\n/);
          buf = events.pop() || '';
          for (const chunk of events) {
            if (chunk.includes('data:') && !chunk.includes('data: null')) {
              await syncOnce();
              break;
            }
          }
        }
      } catch (_) {
      } finally {
        if (idleTimer) clearTimeout(idleTimer);
      }
      setTimeout(connectSse, 8000);
    };
    syncOnce().catch(() => {});
    connectSse().catch(() => {});
  };
  startProductsCloudMirror();

  // Mirror realtime pulse pesanan dari Firebase ke SQLite & Socket.io agar Laptop/HP tidak pernah bentrok
  const startTransactionsCloudMirror = () => {
    const FIREBASE_BASE = 'https://chaizstore-default-rtdb.asia-southeast1.firebasedatabase.app';
    let lastPulseMs = 0;

    const syncOneOrder = async (orderId) => {
      if (!orderId) return;
      try {
        const res = await fetch(
          `${FIREBASE_BASE}/transactions/${encodeURIComponent(orderId)}.json?ts=${Date.now()}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (!res.ok) return;
        const trx = await res.json().catch(() => null);
        if (!trx || !trx.id) return;
        const existingLocal = getTransactionById(trx.id);
        const saved = existingLocal ? updateTransaction(trx.id, trx) : saveTransaction(trx);
        if (!saved) return;
        io.to('admin-room').emit('order:updated', saved);
        io.emit('order:updated', saved);
        if (saved.id) io.to(`order-${saved.id}`).emit('order:user_updated', saved);
        if (saved.userKey) io.to(`user-${saved.userKey}`).emit('order:user_updated', saved);
        if (saved.userEmail && saved.userEmail !== '-') {
          io.to(`user-${String(saved.userEmail).toLowerCase().trim()}`).emit('order:user_updated', saved);
        }
      } catch (_) {}
    };

    const syncRecentStartup = async () => {
      try {
        const res = await fetch(`${FIREBASE_BASE}/transactions.json?ts=${Date.now()}`, {
          signal: AbortSignal.timeout(8000)
        });
        if (!res.ok) return;
        const raw = await res.json().catch(() => null);
        if (!raw || typeof raw !== 'object') return;
        Object.values(raw).forEach((t) => {
          if (t && t.id) saveTransaction(t);
        });
      } catch (_) {}
    };

    const connectPulseSse = async () => {
      const ac = new AbortController();
      let idleTimer = null;
      const resetIdle = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => ac.abort(), 70000);
      };
      try {
        resetIdle();
        const res = await fetch(`${FIREBASE_BASE}/chaiz_orders_pulse.json`, {
          headers: { Accept: 'text/event-stream' },
          signal: ac.signal
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buf = '';
        while (true) {
          resetIdle();
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const events = buf.split(/\r?\n\r?\n/);
          buf = events.pop() || '';
          for (const chunk of events) {
            const dataLines = chunk
              .split(/\r?\n/)
              .filter((l) => l.startsWith('data:'))
              .map((l) => l.slice(5).trim())
              .join('\n');
            if (!dataLines || dataLines === 'null') continue;
            try {
              const parsed = JSON.parse(dataLines);
              const payload = parsed?.data;
              if (payload?.lastOrderId && Number(payload.updatedAtMs || 0) > lastPulseMs) {
                lastPulseMs = Number(payload.updatedAtMs);
                await syncOneOrder(payload.lastOrderId);
              }
            } catch (_) {}
          }
        }
      } catch (_) {
      } finally {
        if (idleTimer) clearTimeout(idleTimer);
      }
      setTimeout(connectPulseSse, 8000);
    };

    syncRecentStartup().catch(() => {});
    connectPulseSse().catch(() => {});
  };
  startTransactionsCloudMirror();

  // Sinkronkan Google Drive Bridge ke Firebase agar Vercel & localhost memakai konfigurasi sama
  try {
    await pullGdriveBridgeFromFirebaseIfMissing();
  } catch (_) {}

  // Seeding check on start (hanya jika database SQLite benar-benar kosong)
  if (
    getAllTransactions().length === 0 &&
    getAllUsers().length === 0
  ) {
    await syncFromFirebase();
  }
});
