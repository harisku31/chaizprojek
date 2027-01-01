// ===================================================================
// CHAIZSTORE HIGH-PERFORMANCE SQL DATABASE ENGINE
// Powered by Node.js 24 Native SQLite (ACID, Zero-Config, Unlimited Speed)
// ===================================================================

import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
import crypto from 'node:crypto';
import { calculateSellerAdminFeeBreakdown } from '../src/utils/feeAlgorithm.js';
import {
  DEFAULT_SELF_GATEWAY_CONFIG,
  sanitizeSelfGatewayConfig,
  validateStaticQrisString,
  buildDynamicQrisString,
  pickAvailableUniquePayableAmount,
  parseNotificationPaymentInfo,
  timingSafeSecretMatch
} from '../src/utils/selfGatewayCore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const dataDir = join(__dirname, 'data');
if (!existsSync(dataDir)) {
  mkdirSync(dataDir, { recursive: true });
}

const dbPath = join(dataDir, 'chaizstore.db');
export const db = new DatabaseSync(dbPath);

// Enable WAL mode & foreign keys for maximum throughput & 60fps performance
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Initialize Tables Schema
db.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    productId TEXT,
    userId TEXT,
    userKey TEXT,
    userEmail TEXT,
    customerUsername TEXT,
    customerName TEXT,
    customerEmail TEXT,
    customerPhone TEXT,
    productName TEXT NOT NULL,
    productDuration TEXT,
    productCategory TEXT,
    price REAL DEFAULT 0,
    qty INTEGER DEFAULT 1,
    total REAL DEFAULT 0,
    paymentMethod TEXT,
    paymentStatus TEXT DEFAULT 'Pending',
    isGatewayPaid INTEGER DEFAULT 0,
    gatewayKey TEXT,
    proofUrl TEXT,
    proofFileName TEXT,
    proofSize TEXT,
    proofUploadedAt TEXT,
    proofExpiresAt TEXT,
    proofExpired INTEGER DEFAULT 0,
    proofDeletedReason TEXT,
    warrantyPeriod TEXT,
    status TEXT DEFAULT 'processing',
    credentials TEXT, -- JSON string: { account, password, username, pin, profile, code }
    adminNote TEXT,
    rejectReason TEXT,
    rejectedAt TEXT,
    deliveryMethod TEXT DEFAULT 'web',
    customerNote TEXT,
    processedAt TEXT,
    rating INTEGER,
    isRead INTEGER DEFAULT 0,
    voucherCode TEXT,
    voucherDiscount REAL DEFAULT 0,
    voucherName TEXT,
    voucherDescription TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS registered_users (
    id TEXT PRIMARY KEY,
    name TEXT,
    email TEXT,
    picture TEXT,
    sessionStatus TEXT DEFAULT 'logged_in',
    lastHeartbeat INTEGER,
    firstLoginTime TEXT,
    lastActiveTime TEXT,
    loginCount INTEGER DEFAULT 1,
    activitiesCount INTEGER DEFAULT 0,
    deviceType TEXT,
    os TEXT,
    isMobile INTEGER DEFAULT 0,
    browser TEXT,
    banStatus TEXT, -- JSON string
    lastActivitySummary TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    userId TEXT,
    userName TEXT,
    userEmail TEXT,
    actionType TEXT,
    description TEXT,
    device TEXT,
    ipAddress TEXT,
    timestamp TEXT
  );

  CREATE TABLE IF NOT EXISTS permanent_visits (
    id TEXT PRIMARY KEY,
    userId TEXT,
    name TEXT,
    email TEXT,
    firstVisitedAt TEXT,
    lastActiveAt TEXT,
    totalVisitsCount INTEGER DEFAULT 1,
    device TEXT,
    isMobile INTEGER DEFAULT 0,
    os TEXT,
    browser TEXT,
    currentActivity TEXT,
    banStatus TEXT, -- JSON
    activityHistory TEXT, -- JSON
    lastHeartbeat INTEGER
  );

  CREATE TABLE IF NOT EXISTS deposits (
    id TEXT PRIMARY KEY,
    userId TEXT,
    userKey TEXT,
    userName TEXT,
    userEmail TEXT,
    userPhone TEXT,
    userPicture TEXT,
    amount REAL DEFAULT 0,
    creditedAmount REAL DEFAULT 0,
    totalPaid REAL DEFAULT 0,
    taxAmount REAL DEFAULT 100,
    paymentMethod TEXT,
    isGatewayPaid INTEGER DEFAULT 0,
    paymentId TEXT,
    proofImage TEXT,
    proofUrl TEXT,
    customerNote TEXT,
    status TEXT DEFAULT 'pending',
    adminNote TEXT,
    rejectionReason TEXT,
    approvedAt TEXT,
    approvedBy TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_trx_userEmail ON transactions (userEmail);
  CREATE INDEX IF NOT EXISTS idx_trx_userId ON transactions (userId);
  CREATE INDEX IF NOT EXISTS idx_trx_status ON transactions (status);
  CREATE INDEX IF NOT EXISTS idx_users_email ON registered_users (email);
  CREATE INDEX IF NOT EXISTS idx_dep_userEmail ON deposits (userEmail);
  CREATE INDEX IF NOT EXISTS idx_dep_userId ON deposits (userId);
  CREATE INDEX IF NOT EXISTS idx_dep_status ON deposits (status);

  CREATE TABLE IF NOT EXISTS admin_auth (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    passwordHash TEXT NOT NULL,
    salt TEXT NOT NULL,
    pinHash TEXT,
    pinSalt TEXT,
    adminName TEXT DEFAULT 'Owner ChaizStore',
    failedAttempts INTEGER DEFAULT 0,
    lockedUntil INTEGER DEFAULT 0,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS admin_pin_challenges (
    token TEXT PRIMARY KEY,
    adminId TEXT NOT NULL,
    username TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    token TEXT PRIMARY KEY,
    adminId TEXT NOT NULL,
    username TEXT NOT NULL,
    adminName TEXT,
    expiresAt INTEGER NOT NULL,
    createdAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_admin_user ON admin_auth (username);
  CREATE INDEX IF NOT EXISTS idx_admin_token ON admin_sessions (token);

  CREATE TABLE IF NOT EXISTS vouchers (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    discountAmount REAL NOT NULL DEFAULT 0,
    hasMinPurchase INTEGER DEFAULT 0,
    minPurchaseAmount REAL DEFAULT 0,
    type TEXT DEFAULT 'discount',
    isSingleUse INTEGER DEFAULT 1,
    isUsed INTEGER DEFAULT 0,
    usedAt TEXT,
    usedBy TEXT,
    usedOrder TEXT,
    isActive INTEGER DEFAULT 1,
    badge TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers (code);

  CREATE TABLE IF NOT EXISTS data_backups (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    reason TEXT DEFAULT 'manual',
    createdBy TEXT DEFAULT 'Admin ChaizStore',
    statsJson TEXT,
    payloadJson TEXT NOT NULL,
    createdAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_backups_createdAt ON data_backups (createdAt);

  CREATE TABLE IF NOT EXISTS products_catalog (
    id TEXT PRIMARY KEY,
    sortOrder INTEGER DEFAULT 0,
    dataJson TEXT NOT NULL,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS transaction_chats (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    senderRole TEXT NOT NULL,
    senderName TEXT,
    senderEmail TEXT,
    senderPicture TEXT,
    userKey TEXT,
    message TEXT NOT NULL,
    isReadByAdmin INTEGER DEFAULT 0,
    isReadByCustomer INTEGER DEFAULT 0,
    createdAt TEXT NOT NULL,
    createdAtMs INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_trx_chats_orderId ON transaction_chats (orderId);
  CREATE INDEX IF NOT EXISTS idx_trx_chats_createdAtMs ON transaction_chats (createdAtMs);

  CREATE TABLE IF NOT EXISTS transaction_chat_threads (
    orderId TEXT PRIMARY KEY,
    userKey TEXT,
    userId TEXT,
    userEmail TEXT,
    customerName TEXT,
    customerPicture TEXT,
    productName TEXT,
    productDuration TEXT,
    orderStatus TEXT,
    orderTotal REAL DEFAULT 0,
    lastMessage TEXT,
    lastSenderRole TEXT,
    lastMessageAt TEXT,
    lastMessageAtMs INTEGER DEFAULT 0,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_trx_chat_threads_lastMs ON transaction_chat_threads (lastMessageAtMs);

  CREATE TABLE IF NOT EXISTS chat_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS direct_chat_threads (
    threadId TEXT PRIMARY KEY,
    threadType TEXT NOT NULL, -- 'dev_admin' | 'customer_seller'
    customerId TEXT,
    customerUsername TEXT,
    customerDisplayName TEXT,
    customerEmail TEXT,
    customerPicture TEXT,
    customerIsBlue INTEGER DEFAULT 0,
    sellerId TEXT,
    sellerStoreName TEXT,
    sellerStoreHandle TEXT,
    sellerPicture TEXT,
    sellerIsBlue INTEGER DEFAULT 0,
    lastOrderId TEXT,
    lastProductName TEXT,
    lastMessage TEXT,
    lastSenderRole TEXT,
    lastSenderId TEXT,
    lastMessageAt TEXT,
    lastMessageAtMs INTEGER DEFAULT 0,
    unreadByCustomer INTEGER DEFAULT 0,
    unreadBySeller INTEGER DEFAULT 0,
    unreadByAdmin INTEGER DEFAULT 0,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_direct_threads_lastMs ON direct_chat_threads (lastMessageAtMs);
  CREATE INDEX IF NOT EXISTS idx_direct_threads_customer ON direct_chat_threads (customerId);
  CREATE INDEX IF NOT EXISTS idx_direct_threads_seller ON direct_chat_threads (sellerId);

  CREATE TABLE IF NOT EXISTS direct_chats (
    id TEXT PRIMARY KEY,
    threadId TEXT NOT NULL,
    senderRole TEXT NOT NULL, -- 'customer' | 'seller' | 'admin'
    senderId TEXT,
    senderName TEXT,
    senderLabel TEXT,
    message TEXT NOT NULL,
    isRead INTEGER DEFAULT 0,
    createdAt TEXT NOT NULL,
    createdAtMs INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_direct_chats_thread ON direct_chats (threadId, createdAtMs);

  CREATE TABLE IF NOT EXISTS seller_stores (
    id TEXT PRIMARY KEY,
    storeName TEXT NOT NULL,
    slug TEXT,
    slogan TEXT,
    phone TEXT,
    mainCategory TEXT,
    categoryLabel TEXT,
    city TEXT,
    ownerName TEXT,
    ownerUsername TEXT,
    ownerEmail TEXT,
    avatar TEXT,
    isVerified INTEGER DEFAULT 1,
    agreedTermsAt TEXT,
    termsVersion TEXT,
    level TEXT DEFAULT 'Super Seller',
    rating REAL DEFAULT 5.0,
    totalReviews INTEGER DEFAULT 0,
    totalSales INTEGER DEFAULT 0,
    status TEXT DEFAULT 'open',
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_seller_stores_ownerEmail ON seller_stores (ownerEmail);
  CREATE INDEX IF NOT EXISTS idx_seller_stores_status ON seller_stores (status);

  CREATE TABLE IF NOT EXISTS seller_withdrawals (
    id TEXT PRIMARY KEY,
    sellerStoreId TEXT NOT NULL,
    sellerStoreName TEXT,
    userId TEXT,
    userEmail TEXT,
    userName TEXT,
    amount REAL NOT NULL DEFAULT 0,
    methodId TEXT NOT NULL,
    methodLabel TEXT NOT NULL,
    destinationNumber TEXT NOT NULL,
    destinationName TEXT,
    note TEXT,
    status TEXT DEFAULT 'pending',
    rejectReason TEXT,
    processedBy TEXT,
    processedAt TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_seller_withdrawals_store ON seller_withdrawals (sellerStoreId);
  CREATE INDEX IF NOT EXISTS idx_seller_withdrawals_status ON seller_withdrawals (status);

  CREATE TABLE IF NOT EXISTS product_ratings (
    id TEXT PRIMARY KEY,
    productId TEXT NOT NULL,
    productName TEXT,
    sellerId TEXT,
    sellerStoreName TEXT,
    orderId TEXT,
    userId TEXT,
    userName TEXT,
    userEmail TEXT,
    stars INTEGER NOT NULL DEFAULT 5,
    comment TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_prod_ratings_productId ON product_ratings (productId);
  CREATE INDEX IF NOT EXISTS idx_prod_ratings_sellerId ON product_ratings (sellerId);

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS seller_products (
    id TEXT PRIMARY KEY,
    sellerId TEXT NOT NULL,
    sellerStoreName TEXT,
    sellerName TEXT,
    sellerEmail TEXT,
    name TEXT NOT NULL,
    category TEXT,
    categoryLabel TEXT,
    price REAL DEFAULT 0,
    originalPrice REAL DEFAULT 0,
    stock INTEGER DEFAULT 1,
    description TEXT,
    credentialsJson TEXT,
    badge TEXT,
    imageUrl TEXT,
    driveFileId TEXT,
    status TEXT DEFAULT 'active',
    salesCount INTEGER DEFAULT 0,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_seller_products_sellerId ON seller_products (sellerId);
  CREATE INDEX IF NOT EXISTS idx_seller_products_status ON seller_products (status);

  CREATE TABLE IF NOT EXISTS password_reset_requests (
    id TEXT PRIMARY KEY,
    userId TEXT,
    userEmail TEXT,
    accountName TEXT NOT NULL,
    username TEXT NOT NULL,
    usernameLower TEXT,
    lastRememberedPassword TEXT,
    storeId TEXT,
    storeName TEXT,
    status TEXT DEFAULT 'pending',
    tempPassword TEXT,
    resetBy TEXT,
    resetAt TEXT,
    completedAt TEXT,
    noticeSeen INTEGER DEFAULT 0,
    note TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_pw_reset_username ON password_reset_requests (usernameLower);
  CREATE INDEX IF NOT EXISTS idx_pw_reset_status ON password_reset_requests (status);
`);

// Seed default Google Drive bridge settings keys (optional .env overrides take precedence at runtime)
try {
  const nowIso = new Date().toISOString();
  const seedAppSetting = db.prepare(`
    INSERT INTO app_settings (key, value, updatedAt)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO NOTHING
  `);
  seedAppSetting.run('gdriveWebAppUrl', '', nowIso);
  seedAppSetting.run('gdriveSecret', 'chaizstore-gdrive-bridge-2026', nowIso);
  seedAppSetting.run('gdriveTargetEmail', 'chaizstore51@gmail.com', nowIso);
  seedAppSetting.run('gdriveLastTestedAt', '', nowIso);
  seedAppSetting.run('gdriveLastStatus', 'unconfigured', nowIso);
  seedAppSetting.run('gdriveLastFolderName', '', nowIso);
  seedAppSetting.run('gdriveLastOwnerEmail', '', nowIso);
  seedAppSetting.run('gdriveLastError', '', nowIso);
} catch (_) {}

// Seed default 3-day auto-cleanup chat settings
try {
  const nowIso = new Date().toISOString();
  const seedSetting = db.prepare(`
    INSERT INTO chat_settings (key, value, updatedAt)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO NOTHING
  `);
  seedSetting.run('autoCleanEnabled', 'true', nowIso);
  seedSetting.run('retentionDays', '3', nowIso);
  seedSetting.run('lastCleanedAt', '', nowIso);
  seedSetting.run('lastCleanedCount', '0', nowIso);
} catch (_) {}

// Migrasi aman kolom voucher & seller attribution pada database SQLite yang sudah ada sebelumnya
for (const colDef of [
  'voucherCode TEXT',
  'voucherDiscount REAL DEFAULT 0',
  'voucherName TEXT',
  'voucherDescription TEXT',
  'sellerId TEXT',
  'sellerStoreName TEXT'
]) {
  try {
    db.exec(`ALTER TABLE transactions ADD COLUMN ${colDef};`);
  } catch (_) {}
}

// Migrasi aman kolom username verification & password auth pada registered_users
for (const colDef of [
  'username TEXT',
  'usernameLower TEXT',
  'usernameVerified INTEGER DEFAULT 0',
  'passwordSalt TEXT',
  'passwordHash TEXT',
  'passwordUpdatedAt TEXT',
  'whatsapp TEXT',
  'chaizMoney REAL DEFAULT 0',
  'isOfficialVerified INTEGER DEFAULT 0',
  "verifiedBadge TEXT DEFAULT 'green'",
  'mustChangePassword INTEGER DEFAULT 0',
  'passwordResetAt TEXT'
]) {
  try {
    db.exec(`ALTER TABLE registered_users ADD COLUMN ${colDef};`);
  } catch (_) {}
}

// Migrasi aman kolom metadata gateway / gaji seller pada deposits
for (const colDef of [
  'gateway TEXT',
  'depositType TEXT',
  'sellerStoreId TEXT',
  'sellerStoreName TEXT'
]) {
  try {
    db.exec(`ALTER TABLE deposits ADD COLUMN ${colDef};`);
  } catch (_) {}
}

// Migrasi aman kolom anti-penipuan, metode pencairan & review admin pada seller_stores
for (const colDef of [
  'fullNameLegal TEXT',
  'identityType TEXT',
  'identityLastDigits TEXT',
  'identityPhotoUrl TEXT',
  'socialLink TEXT',
  'payoutMethodId TEXT',
  'payoutMethodLabel TEXT',
  'payoutAccountNumber TEXT',
  'payoutAccountName TEXT',
  'warrantyPolicy TEXT',
  'antiFraudAgreementAt TEXT',
  'rejectionReason TEXT',
  'reviewedAt TEXT',
  'reviewedBy TEXT',
  'salesType TEXT',
  'displayName TEXT',
  'backupContact TEXT',
  'stockSource TEXT',
  'experienceDesc TEXT',
  'operatingHours TEXT',
  'payoutBankBranch TEXT',
  'policiesReadCount INTEGER DEFAULT 0',
  'digitalSignatureName TEXT'
]) {
  try {
    db.exec(`ALTER TABLE seller_stores ADD COLUMN ${colDef};`);
  } catch (_) {}
}

// Migrasi aman kolom kategori, proses manual/instant, restock & moderasi admin pada seller_products
for (const colDef of [
  "deliveryMode TEXT DEFAULT 'manual'",
  'stockItemsJson TEXT',
  'jokiNote TEXT',
  'moderationNote TEXT',
  'moderatedBy TEXT',
  'moderatedAt TEXT'
]) {
  try {
    db.exec(`ALTER TABLE seller_products ADD COLUMN ${colDef};`);
  } catch (_) {}
}

// Inisialisasi kredensial admin dari environment variables server privat (.env)
// Password dan username TIDAK PERNAH ditulis dalam kode program.
try {
  const existingAdmin = db.prepare('SELECT id FROM admin_auth LIMIT 1').get();
  const envUser = process.env.ADMIN_USERNAME || process.env.ADMIN_INITIAL_USERNAME;
  const envPass = process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD;

  if (!existingAdmin && envUser && envPass) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(String(envPass).trim(), salt, 100000, 64, 'sha512').toString('hex');
    const initPin = String(process.env.ADMIN_PIN || '110903').trim();
    const pSalt = crypto.randomBytes(16).toString('hex');
    const pHash = crypto.pbkdf2Sync(initPin, pSalt, 100000, 64, 'sha512').toString('hex');
    db.prepare(`
      INSERT INTO admin_auth (id, username, passwordHash, salt, pinHash, pinSalt, adminName, failedAttempts, lockedUntil, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
    `).run(
      'admin_root',
      String(envUser).trim(),
      hash,
      salt,
      pHash,
      pSalt,
      process.env.ADMIN_NAME || 'Owner ChaizStore',
      new Date().toISOString(),
      new Date().toISOString()
    );
    console.log('🔒 [Database Auth]: Admin credentials + hashed PIN initialized securely from server environment.');
  }

  // Migrasi aman kolom pinHash & pinSalt pada tabel admin_auth lama
  const existingAdmCols = db.prepare('PRAGMA table_info(admin_auth)').all().map((c) => c.name);
  if (!existingAdmCols.includes('pinHash')) {
    try { db.exec('ALTER TABLE admin_auth ADD COLUMN pinHash TEXT;'); } catch (_) {}
  }
  if (!existingAdmCols.includes('pinSalt')) {
    try { db.exec('ALTER TABLE admin_auth ADD COLUMN pinSalt TEXT;'); } catch (_) {}
  }
  const admNeedingPin = db.prepare("SELECT id FROM admin_auth WHERE pinHash IS NULL OR pinHash = ''").all();
  if (admNeedingPin.length > 0) {
    const fallbackPin = String(process.env.ADMIN_PIN || '110903').trim();
    admNeedingPin.forEach((adm) => {
      const pSalt = crypto.randomBytes(16).toString('hex');
      const pHash = crypto.pbkdf2Sync(fallbackPin, pSalt, 100000, 64, 'sha512').toString('hex');
      db.prepare('UPDATE admin_auth SET pinHash = ?, pinSalt = ? WHERE id = ?').run(pHash, pSalt, adm.id);
    });
  }
} catch (e) {
  console.error('[SQLite Admin Auth Init Error]:', e);
}

// Auto Migration: Ensure columns exist in existing SQLite database
try {
  const existingTrxCols = db.prepare('PRAGMA table_info(transactions)').all().map((c) => c.name);
  const ensureTrxCol = (col, typeDef) => {
    if (!existingTrxCols.includes(col)) {
      try {
        db.exec(`ALTER TABLE transactions ADD COLUMN ${col} ${typeDef};`);
      } catch (_) {}
    }
  };
  ensureTrxCol('paymentStatus', "TEXT DEFAULT 'Pending'");
  ensureTrxCol('isGatewayPaid', 'INTEGER DEFAULT 0');
  ensureTrxCol('gatewayKey', 'TEXT');
  ensureTrxCol('rejectReason', 'TEXT');
  ensureTrxCol('rejectedAt', 'TEXT');
  ensureTrxCol('deliveryMethod', "TEXT DEFAULT 'web'");
  ensureTrxCol('customerNote', 'TEXT');
  ensureTrxCol('sellerId', 'TEXT');
  ensureTrxCol('sellerStoreName', 'TEXT');
  ensureTrxCol('adminFee', 'REAL DEFAULT 0');
  ensureTrxCol('gatewayFeeEstimate', 'REAL DEFAULT 0');
  ensureTrxCol('ownerProfit', 'REAL DEFAULT 0');
  ensureTrxCol('sellerPayoutAmount', 'REAL DEFAULT 0');
  ensureTrxCol('sellerSettled', 'INTEGER DEFAULT 0');
  ensureTrxCol('sellerSettledAt', 'TEXT');
  ensureTrxCol('sellerSettlementDepositId', 'TEXT');
  ensureTrxCol('processedBy', 'TEXT');
  ensureTrxCol('adminProofUrl', 'TEXT');
  ensureTrxCol('refunded', 'INTEGER DEFAULT 0');
  ensureTrxCol('refundAmount', 'REAL DEFAULT 0');
  ensureTrxCol('refundMethod', 'TEXT');
  ensureTrxCol('refundNote', 'TEXT');
  ensureTrxCol('refundedAt', 'TEXT');
  ensureTrxCol('refundedBy', 'TEXT');
} catch (migErr) {
  console.warn('⚠️ [Migration Warning]:', migErr.message);
}

console.log('✅ [Database Engine]: SQLite Relational Database Connected at', dbPath);

// ===================================================================
// TRANSACTION REPOSITORY FUNCTIONS
// ===================================================================

export function getAllTransactions() {
  const stmt = db.prepare('SELECT * FROM transactions ORDER BY createdAt DESC');
  const rows = stmt.all();
  return rows.map(formatTrxRow);
}

export function getTransactionsByUser(userKeyOrEmail) {
  if (!userKeyOrEmail) return [];
  const clean = userKeyOrEmail.toLowerCase().trim();
  const stmt = db.prepare(`
    SELECT * FROM transactions 
    WHERE userId = ? OR userKey = ? OR LOWER(TRIM(COALESCE(userEmail, ''))) = ? OR LOWER(TRIM(COALESCE(customerEmail, ''))) = ? OR id = ?
    ORDER BY createdAt DESC
  `);
  const rows = stmt.all(userKeyOrEmail, userKeyOrEmail, clean, clean, userKeyOrEmail);
  return rows.map(formatTrxRow);
}

export function getTransactionById(id) {
  const stmt = db.prepare('SELECT * FROM transactions WHERE id = ?');
  const row = stmt.get(id);
  return row ? formatTrxRow(row) : null;
}

export function saveTransaction(trx) {
  if (!trx) return null;
  const now = new Date().toISOString();
  const id = trx.id || `TRX-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;
  const credsStr = typeof trx.credentials === 'object' ? JSON.stringify(trx.credentials) : (trx.credentials || '{}');

  const baseLinePrice = Math.max(0, Math.round(Number(trx.price || 0) * (Number(trx.qty) || 1)));
  const isSellerTrx = Boolean(trx.sellerId);
  const resolvedSellerPayout = isSellerTrx
    ? (trx.sellerPayoutAmount !== undefined && trx.sellerPayoutAmount !== null
        ? Math.max(0, Math.round(Number(trx.sellerPayoutAmount) || 0))
        : baseLinePrice)
    : 0;
  const feeData = isSellerTrx && resolvedSellerPayout > 0
    ? calculateSellerAdminFeeBreakdown(resolvedSellerPayout)
    : { adminFee: 0, estimatedGatewayFee: 0, estimatedOwnerProfit: 0 };
  const resolvedAdminFee =
    trx.adminFee !== undefined && trx.adminFee !== null
      ? Math.max(0, Math.round(Number(trx.adminFee) || 0))
      : feeData.adminFee;
  const resolvedGwFeeEst =
    trx.gatewayFeeEstimate !== undefined && trx.gatewayFeeEstimate !== null
      ? Math.max(0, Math.round(Number(trx.gatewayFeeEstimate) || 0))
      : feeData.estimatedGatewayFee;
  const resolvedOwnerProfit =
    trx.ownerProfit !== undefined && trx.ownerProfit !== null
      ? Math.max(0, Math.round(Number(trx.ownerProfit) || 0))
      : Math.max(0, resolvedAdminFee - resolvedGwFeeEst);

  const stmt = db.prepare(`
    INSERT INTO transactions (
      id, productId, userId, userKey, userEmail, customerUsername, customerName,
      customerEmail, customerPhone, productName, productDuration, productCategory,
      price, qty, total, paymentMethod, paymentStatus, isGatewayPaid, gatewayKey,
      proofUrl, proofFileName, proofSize, proofUploadedAt, proofExpiresAt, proofExpired, proofDeletedReason,
      warrantyPeriod, status, credentials, adminNote, rejectReason, rejectedAt,
      deliveryMethod, customerNote, processedAt, rating, isRead,
      voucherCode, voucherDiscount, voucherName, voucherDescription,
      sellerId, sellerStoreName,
      adminFee, gatewayFeeEstimate, ownerProfit, sellerPayoutAmount,
      sellerSettled, sellerSettledAt, sellerSettlementDepositId,
      processedBy, adminProofUrl,
      refunded, refundAmount, refundMethod, refundNote, refundedAt, refundedBy,
      createdAt, updatedAt
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?
    )
    ON CONFLICT(id) DO UPDATE SET
      productId = COALESCE(excluded.productId, transactions.productId),
      userId = COALESCE(excluded.userId, transactions.userId),
      userKey = COALESCE(excluded.userKey, transactions.userKey),
      userEmail = COALESCE(excluded.userEmail, transactions.userEmail),
      customerUsername = COALESCE(excluded.customerUsername, transactions.customerUsername),
      customerName = COALESCE(excluded.customerName, transactions.customerName),
      customerEmail = COALESCE(excluded.customerEmail, transactions.customerEmail),
      customerPhone = COALESCE(excluded.customerPhone, transactions.customerPhone),
      productName = COALESCE(excluded.productName, transactions.productName),
      productDuration = COALESCE(excluded.productDuration, transactions.productDuration),
      productCategory = COALESCE(excluded.productCategory, transactions.productCategory),
      price = COALESCE(excluded.price, transactions.price),
      qty = COALESCE(excluded.qty, transactions.qty),
      total = COALESCE(excluded.total, transactions.total),
      paymentMethod = COALESCE(excluded.paymentMethod, transactions.paymentMethod),
      paymentStatus = COALESCE(excluded.paymentStatus, transactions.paymentStatus),
      isGatewayPaid = COALESCE(excluded.isGatewayPaid, transactions.isGatewayPaid),
      gatewayKey = COALESCE(excluded.gatewayKey, transactions.gatewayKey),
      proofUrl = excluded.proofUrl,
      proofFileName = COALESCE(excluded.proofFileName, transactions.proofFileName),
      proofSize = COALESCE(excluded.proofSize, transactions.proofSize),
      proofExpired = COALESCE(excluded.proofExpired, transactions.proofExpired),
      proofDeletedReason = COALESCE(excluded.proofDeletedReason, transactions.proofDeletedReason),
      warrantyPeriod = COALESCE(excluded.warrantyPeriod, transactions.warrantyPeriod),
      status = excluded.status,
      credentials = excluded.credentials,
      adminNote = excluded.adminNote,
      rejectReason = excluded.rejectReason,
      rejectedAt = excluded.rejectedAt,
      deliveryMethod = COALESCE(excluded.deliveryMethod, transactions.deliveryMethod),
      customerNote = COALESCE(excluded.customerNote, transactions.customerNote),
      processedAt = COALESCE(excluded.processedAt, transactions.processedAt),
      rating = COALESCE(excluded.rating, transactions.rating),
      isRead = COALESCE(excluded.isRead, transactions.isRead),
      voucherCode = COALESCE(excluded.voucherCode, transactions.voucherCode),
      voucherDiscount = COALESCE(excluded.voucherDiscount, transactions.voucherDiscount),
      voucherName = COALESCE(excluded.voucherName, transactions.voucherName),
      voucherDescription = COALESCE(excluded.voucherDescription, transactions.voucherDescription),
      sellerId = COALESCE(excluded.sellerId, transactions.sellerId),
      sellerStoreName = COALESCE(excluded.sellerStoreName, transactions.sellerStoreName),
      adminFee = COALESCE(NULLIF(excluded.adminFee, 0), transactions.adminFee),
      gatewayFeeEstimate = COALESCE(NULLIF(excluded.gatewayFeeEstimate, 0), transactions.gatewayFeeEstimate),
      ownerProfit = COALESCE(NULLIF(excluded.ownerProfit, 0), transactions.ownerProfit),
      sellerPayoutAmount = COALESCE(NULLIF(excluded.sellerPayoutAmount, 0), transactions.sellerPayoutAmount),
      sellerSettled = CASE WHEN COALESCE(transactions.sellerSettled, 0) = 1 THEN 1 ELSE excluded.sellerSettled END,
      sellerSettledAt = COALESCE(transactions.sellerSettledAt, excluded.sellerSettledAt),
      sellerSettlementDepositId = COALESCE(transactions.sellerSettlementDepositId, excluded.sellerSettlementDepositId),
      processedBy = COALESCE(excluded.processedBy, transactions.processedBy),
      adminProofUrl = COALESCE(excluded.adminProofUrl, transactions.adminProofUrl),
      refunded = CASE WHEN COALESCE(transactions.refunded, 0) = 1 THEN 1 ELSE excluded.refunded END,
      refundAmount = CASE WHEN excluded.refundAmount > 0 THEN excluded.refundAmount ELSE transactions.refundAmount END,
      refundMethod = COALESCE(excluded.refundMethod, transactions.refundMethod),
      refundNote = COALESCE(excluded.refundNote, transactions.refundNote),
      refundedAt = COALESCE(excluded.refundedAt, transactions.refundedAt),
      refundedBy = COALESCE(excluded.refundedBy, transactions.refundedBy),
      updatedAt = excluded.updatedAt
  `);

  stmt.run(
    id,
    trx.productId || null,
    trx.userId || trx.userKey || null,
    trx.userKey || trx.userId || null,
    trx.userEmail || null,
    trx.customerUsername || '',
    trx.customerName || 'Pelanggan Chaiz',
    trx.customerEmail || '-',
    trx.customerPhone || '-',
    trx.productName || 'Produk Digital',
    trx.productDuration || 'Reguler',
    trx.productCategory || 'Akun Premium',
    trx.price || 0,
    trx.qty || 1,
    trx.total !== undefined && trx.total !== null ? trx.total : (trx.price ? trx.price * (trx.qty || 1) : 0),
    trx.paymentMethod || 'QRIS Instant',
    trx.paymentStatus || (trx.status === 'completed' ? 'Lunas' : 'Pending'),
    trx.isGatewayPaid ? 1 : 0,
    trx.gatewayKey || null,
    trx.proofUrl || null,
    trx.proofFileName || null,
    trx.proofSize || null,
    trx.proofUploadedAt || trx.createdAt || now,
    trx.proofExpiresAt || null,
    trx.proofExpired ? 1 : 0,
    trx.proofDeletedReason || null,
    trx.warrantyPeriod || 'Garansi Penuh',
    trx.status || 'processing',
    credsStr,
    trx.adminNote || '',
    trx.rejectReason || null,
    trx.rejectedAt || null,
    trx.deliveryMethod || 'web',
    trx.customerNote || '',
    trx.processedAt || null,
    trx.rating || null,
    trx.isRead ? 1 : 0,
    trx.voucherCode || null,
    Number(trx.voucherDiscount) || 0,
    trx.voucherName || null,
    trx.voucherDescription || null,
    trx.sellerId || null,
    trx.sellerStoreName || null,
    resolvedAdminFee,
    resolvedGwFeeEst,
    resolvedOwnerProfit,
    resolvedSellerPayout,
    trx.sellerSettled ? 1 : 0,
    trx.sellerSettledAt || null,
    trx.sellerSettlementDepositId || null,
    trx.processedBy || null,
    trx.adminProofUrl || null,
    trx.refunded ? 1 : 0,
    Number(trx.refundAmount) || 0,
    trx.refundMethod || null,
    trx.refundNote || null,
    trx.refundedAt || null,
    trx.refundedBy || null,
    trx.createdAt || now,
    now
  );

  return getTransactionById(id);
}

export function updateTransaction(id, patch) {
  const existing = getTransactionById(id);
  if (!existing) return null;

  const merged = { ...existing, ...patch, updatedAt: new Date().toISOString() };
  return saveTransaction(merged);
}

export function deleteTransaction(id) {
  const stmt = db.prepare('DELETE FROM transactions WHERE id = ?');
  stmt.run(id);
  return true;
}

export function clearTransactions() {
  db.exec('DELETE FROM transactions');
  return true;
}

function formatTrxRow(row) {
  let credentials = {};
  try {
    credentials = row.credentials ? JSON.parse(row.credentials) : {};
  } catch {
    credentials = {};
  }

  return {
    ...row,
    price: Number(row.price) || 0,
    qty: Number(row.qty) || 1,
    total: Number(row.total) || 0,
    isGatewayPaid: Boolean(row.isGatewayPaid),
    proofExpired: Boolean(row.proofExpired),
    isRead: Boolean(row.isRead),
    credentials,
    paymentStatus: row.paymentStatus || (row.status === 'completed' ? 'Lunas' : 'Pending'),
    rejectReason: row.rejectReason || null,
    rejectedAt: row.rejectedAt || null,
    deliveryMethod: row.deliveryMethod || 'web',
    customerNote: row.customerNote || '',
    voucherCode: row.voucherCode || null,
    voucherDiscount: Number(row.voucherDiscount) || 0,
    voucherName: row.voucherName || null,
    voucherDescription: row.voucherDescription || null,
    adminFee: Number(row.adminFee) || 0,
    gatewayFeeEstimate: Number(row.gatewayFeeEstimate) || 0,
    ownerProfit: Number(row.ownerProfit) || 0,
    sellerPayoutAmount: Number(row.sellerPayoutAmount) || 0,
    sellerSettled: Boolean(row.sellerSettled),
    sellerSettledAt: row.sellerSettledAt || null,
    sellerSettlementDepositId: row.sellerSettlementDepositId || null,
    processedBy: row.processedBy || null,
    adminProofUrl: row.adminProofUrl || null,
    refunded: Boolean(row.refunded),
    refundAmount: Number(row.refundAmount) || 0,
    refundMethod: row.refundMethod || null,
    refundNote: row.refundNote || null,
    refundedAt: row.refundedAt || null,
    refundedBy: row.refundedBy || null
  };
}

export function refundOrderInDb({
  orderId,
  amount = null,
  refundMethod = 'dompet',
  note = '',
  adminName = 'Admin ChaizStore'
}) {
  if (!orderId) return { success: false, error: 'ID pesanan wajib diisi.' };
  const trx = getTransactionById(String(orderId).trim());
  if (!trx) {
    return { success: false, error: 'Pesanan tidak ditemukan di database.' };
  }

  const defaultAmt = Math.max(0, Math.floor(Number(trx.total ?? trx.price ?? 0) || 0));
  const numAmount = amount != null && amount !== '' ? Math.max(0, Math.floor(Number(amount) || 0)) : defaultAmt;
  if (numAmount <= 0) {
    return { success: false, error: 'Nominal refund harus lebih dari Rp 0.' };
  }

  const cleanEmail = String(trx.userEmail || (trx.customerEmail && trx.customerEmail !== '-' ? trx.customerEmail : '') || '')
    .toLowerCase()
    .trim();
  const cleanHandle = String(trx.customerUsername || '').trim().replace(/^@+/, '').toLowerCase();
  const lookupUserId = trx.userId || trx.userKey || null;

  let existingUser = lookupUserId ? getUserById(lookupUserId) : null;
  if (!existingUser && cleanEmail) {
    existingUser = db
      .prepare("SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1")
      .get(cleanEmail);
    if (existingUser) existingUser = formatUserRow(existingUser);
  }
  if (!existingUser && cleanHandle) {
    existingUser = db
      .prepare("SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(usernameLower, username, ''))) = ? LIMIT 1")
      .get(cleanHandle);
    if (existingUser) existingUser = formatUserRow(existingUser);
  }

  const nowIso = new Date().toISOString();
  const cleanMethod = refundMethod === 'manual' ? 'manual' : 'dompet';
  let updatedUser = existingUser || null;
  let savedDeposit = null;
  let previousBalance = Number(existingUser?.chaizMoney) || 0;
  let newBalance = previousBalance;

  if (cleanMethod === 'dompet') {
    const resolvedUid =
      existingUser?.id ||
      lookupUserId ||
      (cleanEmail ? `usr_${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}` : null);
    if (!resolvedUid) {
      return {
        success: false,
        error: 'Akun pembeli tidak terhubung dengan ID/Email terdaftar. Gunakan metode Refund Manual.'
      };
    }
    previousBalance = Number(existingUser?.chaizMoney) || 0;
    newBalance = previousBalance + numAmount;

    updatedUser = saveUser({
      ...(existingUser || {}),
      id: resolvedUid,
      name: existingUser?.name || trx.customerName || 'Pelanggan ChaizStore',
      email: existingUser?.email || cleanEmail || null,
      username: existingUser?.username || (cleanHandle || null),
      whatsapp: existingUser?.whatsapp || (trx.customerPhone && trx.customerPhone !== '-' ? trx.customerPhone : null),
      chaizMoney: newBalance,
      lastActiveTime: nowIso,
      lastActivitySummary: `Menerima Refund Pesanan #${trx.id} sebesar Rp ${numAmount.toLocaleString('id-ID')}`
    });

    const depId = `DEP-REFUND-${trx.id}-${Date.now().toString().slice(-4)}`;
    savedDeposit = saveDeposit({
      id: depId,
      userId: updatedUser.id,
      userKey: updatedUser.id,
      userName: updatedUser.name || trx.customerName || 'Pelanggan ChaizStore',
      userEmail: updatedUser.email || cleanEmail || '',
      userPhone: updatedUser.whatsapp || trx.customerPhone || '',
      userPicture: updatedUser.picture || null,
      amount: numAmount,
      creditedAmount: numAmount,
      totalPaid: numAmount,
      taxAmount: 0,
      paymentMethod: 'Refund Pesanan',
      gateway: 'order_refund',
      depositType: 'order_refund',
      isGatewayPaid: true,
      paymentId: `REFUND-${trx.id}`,
      proofImage: null,
      proofUrl: 'ORDER_REFUND',
      customerNote: note || `Refund pesanan #${trx.id} (${trx.productName || 'Pesanan'})`,
      adminNote: `Refund ke Dompet oleh ${adminName} (Pesanan #${trx.id})`,
      status: 'approved',
      approvedAt: nowIso,
      approvedBy: adminName,
      createdAt: nowIso,
      updatedAt: nowIso
    });
  }

  const finalNote =
    String(note || '').trim() ||
    (cleanMethod === 'dompet'
      ? `Dana Rp ${numAmount.toLocaleString('id-ID')} sudah di-refund ke Saldo Dompet Anda.`
      : `Dana Rp ${numAmount.toLocaleString('id-ID')} sudah di-refund secara manual oleh Admin.`);

  const updatedTrx = updateTransaction(trx.id, {
    status: trx.status === 'processing' ? 'rejected' : trx.status,
    rejectReason: trx.rejectReason || finalNote,
    rejectedAt: trx.rejectedAt || (trx.status === 'processing' ? nowIso : trx.rejectedAt),
    refunded: true,
    refundAmount: numAmount,
    refundMethod: cleanMethod,
    refundNote: finalNote,
    refundedAt: nowIso,
    refundedBy: adminName,
    adminNote: finalNote,
    isRead: false
  });

  return {
    success: true,
    transaction: updatedTrx,
    user: updatedUser,
    deposit: savedDeposit,
    previousBalance,
    newBalance
  };
}

// ===================================================================
// REGISTERED USERS REPOSITORY
// ===================================================================

export function getAllUsers() {
  const stmt = db.prepare('SELECT * FROM registered_users ORDER BY lastActiveTime DESC');
  const rows = stmt.all();
  return rows.map(formatUserRow);
}

export function getUserById(id) {
  const stmt = db.prepare('SELECT * FROM registered_users WHERE id = ?');
  const row = stmt.get(id);
  return row ? formatUserRow(row) : null;
}

export function saveUser(u) {
  if (!u || (!u.id && !u.userId)) return null;
  const id = u.id || u.userId;
  const existing = getUserById(id);
  const merged = existing ? { ...existing, ...u } : u;

  const now = new Date().toISOString();
  const banStr = typeof merged.banStatus === 'object' ? JSON.stringify(merged.banStatus) : (merged.banStatus || null);
  const explicitOfficial = u.isOfficialVerified !== undefined || u.verifiedBadge !== undefined;
  const isOfficialVerifiedVal = explicitOfficial
    ? (u.isOfficialVerified === true || u.isOfficialVerified === 1 || String(u.verifiedBadge || '').toLowerCase() === 'blue' ? 1 : 0)
    : (existing?.isOfficialVerified || existing?.verifiedBadge === 'blue' ? 1 : 0);
  const verifiedBadgeVal = isOfficialVerifiedVal === 1 ? 'blue' : 'green';
  const explicitMustChange = u.mustChangePassword !== undefined;
  const mustChangeVal = explicitMustChange
    ? (u.mustChangePassword ? 1 : 0)
    : (existing?.mustChangePassword ? 1 : 0);
  const passwordResetAtVal = u.passwordResetAt !== undefined ? (u.passwordResetAt || null) : (existing?.passwordResetAt || null);

  const stmt = db.prepare(`
    INSERT INTO registered_users (
      id, name, email, picture, sessionStatus, lastHeartbeat,
      firstLoginTime, lastActiveTime, loginCount, activitiesCount,
      deviceType, os, isMobile, browser, banStatus, lastActivitySummary,
      username, usernameLower, usernameVerified, passwordSalt, passwordHash, passwordUpdatedAt,
      whatsapp, chaizMoney, isOfficialVerified, verifiedBadge,
      mustChangePassword, passwordResetAt,
      createdAt, updatedAt
    ) VALUES (
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?,
      ?, ?
    )
    ON CONFLICT(id) DO UPDATE SET
      name = COALESCE(excluded.name, registered_users.name),
      email = COALESCE(excluded.email, registered_users.email),
      picture = COALESCE(excluded.picture, registered_users.picture),
      sessionStatus = COALESCE(excluded.sessionStatus, registered_users.sessionStatus),
      lastHeartbeat = COALESCE(excluded.lastHeartbeat, registered_users.lastHeartbeat),
      lastActiveTime = COALESCE(excluded.lastActiveTime, registered_users.lastActiveTime),
      loginCount = COALESCE(excluded.loginCount, registered_users.loginCount),
      activitiesCount = COALESCE(excluded.activitiesCount, registered_users.activitiesCount),
      deviceType = COALESCE(excluded.deviceType, registered_users.deviceType),
      os = COALESCE(excluded.os, registered_users.os),
      isMobile = COALESCE(excluded.isMobile, registered_users.isMobile),
      browser = COALESCE(excluded.browser, registered_users.browser),
      banStatus = excluded.banStatus,
      lastActivitySummary = COALESCE(excluded.lastActivitySummary, registered_users.lastActivitySummary),
      username = COALESCE(excluded.username, registered_users.username),
      usernameLower = COALESCE(excluded.usernameLower, registered_users.usernameLower),
      usernameVerified = CASE WHEN excluded.usernameVerified = 1 THEN 1 ELSE COALESCE(registered_users.usernameVerified, 0) END,
      passwordSalt = COALESCE(excluded.passwordSalt, registered_users.passwordSalt),
      passwordHash = COALESCE(excluded.passwordHash, registered_users.passwordHash),
      passwordUpdatedAt = COALESCE(excluded.passwordUpdatedAt, registered_users.passwordUpdatedAt),
      whatsapp = COALESCE(excluded.whatsapp, registered_users.whatsapp),
      chaizMoney = COALESCE(excluded.chaizMoney, registered_users.chaizMoney),
      isOfficialVerified = excluded.isOfficialVerified,
      verifiedBadge = excluded.verifiedBadge,
      mustChangePassword = excluded.mustChangePassword,
      passwordResetAt = excluded.passwordResetAt,
      updatedAt = excluded.updatedAt
  `);

  stmt.run(
    id,
    merged.name || 'Pengguna Chaiz',
    merged.email || null,
    merged.picture || null,
    merged.sessionStatus || 'logged_in',
    merged.lastHeartbeat || Date.now(),
    merged.firstLoginTime || now,
    merged.lastActiveTime || now,
    merged.loginCount || 1,
    merged.activitiesCount || 0,
    merged.deviceType || 'Laptop / PC Desktop',
    merged.os || 'Windows',
    merged.isMobile ? 1 : 0,
    merged.browser || 'Google Chrome',
    banStr,
    merged.lastActivitySummary || 'Login ke toko',
    merged.username || null,
    merged.usernameLower || (merged.username ? String(merged.username).toLowerCase() : null),
    merged.usernameVerified ? 1 : 0,
    merged.passwordSalt || null,
    merged.passwordHash || null,
    merged.passwordUpdatedAt || null,
    merged.whatsapp || merged.phone || null,
    merged.chaizMoney != null ? Number(merged.chaizMoney) || 0 : 0,
    isOfficialVerifiedVal,
    verifiedBadgeVal,
    mustChangeVal,
    passwordResetAtVal,
    merged.createdAt || now,
    now
  );

  return getUserById(id);
}

export function getUserByUsername(rawUsername) {
  const clean = String(rawUsername || '').trim().replace(/^@+/, '').toLowerCase();
  if (!clean) return null;
  const row = db.prepare(`
    SELECT * FROM registered_users
    WHERE LOWER(TRIM(COALESCE(usernameLower, username, ''))) = ?
      AND COALESCE(passwordHash, '') != ''
      AND COALESCE(passwordSalt, '') != ''
    LIMIT 1
  `).get(clean);
  return row ? formatUserRow(row) : null;
}

export function deleteUser(id) {
  const stmt = db.prepare('DELETE FROM registered_users WHERE id = ?');
  stmt.run(id);
  return true;
}

function formatUserRow(row) {
  let banStatus = null;
  try {
    banStatus = row.banStatus ? JSON.parse(row.banStatus) : null;
  } catch {}

  const isOfficialVerified = Boolean(row.isOfficialVerified) || String(row.verifiedBadge || '').toLowerCase() === 'blue';

  return {
    ...row,
    isMobile: Boolean(row.isMobile),
    usernameVerified: Boolean(row.usernameVerified),
    isOfficialVerified,
    verifiedBadge: isOfficialVerified ? 'blue' : 'green',
    mustChangePassword: Boolean(row.mustChangePassword),
    passwordResetAt: row.passwordResetAt || null,
    chaizMoney: Number(row.chaizMoney) || 0,
    loginCount: Number(row.loginCount) || 1,
    activitiesCount: Number(row.activitiesCount) || 0,
    lastHeartbeat: Number(row.lastHeartbeat) || 0,
    banStatus
  };
}

// ===================================================================
// ACTIVITIES & VISITS REPOSITORY
// ===================================================================

export function getAllActivities(limit = 100) {
  const stmt = db.prepare('SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT ?');
  return stmt.all(limit);
}

export function saveActivity(act) {
  const now = new Date().toISOString();
  const id = act.id || `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

  const stmt = db.prepare(`
    INSERT INTO activity_logs (id, userId, userName, userEmail, actionType, description, device, ipAddress, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `);

  stmt.run(
    id,
    act.userId || null,
    act.userName || 'Pengguna',
    act.userEmail || '-',
    act.actionType || 'ACTIVITY',
    act.description || '',
    act.device || 'Web Browser',
    act.ipAddress || '127.0.0.1',
    act.timestamp || now
  );

  return { ...act, id };
}

export function getAllVisits() {
  const stmt = db.prepare('SELECT * FROM permanent_visits ORDER BY lastActiveAt DESC');
  const rows = stmt.all();
  return rows.map((r) => {
    let banStatus = null;
    let activityHistory = [];
    try { banStatus = r.banStatus ? JSON.parse(r.banStatus) : null; } catch {}
    try { activityHistory = r.activityHistory ? JSON.parse(r.activityHistory) : []; } catch {}
    return {
      ...r,
      isMobile: Boolean(r.isMobile),
      totalVisitsCount: Number(r.totalVisitsCount) || 1,
      lastHeartbeat: Number(r.lastHeartbeat) || 0,
      banStatus,
      activityHistory
    };
  });
}

export function saveVisit(v) {
  const id = v.id || v.userId;
  if (!id) return null;

  const now = new Date().toISOString();
  const banStr = typeof v.banStatus === 'object' ? JSON.stringify(v.banStatus) : (v.banStatus || null);
  const actHistStr = Array.isArray(v.activityHistory) ? JSON.stringify(v.activityHistory) : '[]';

  const stmt = db.prepare(`
    INSERT INTO permanent_visits (
      id, userId, name, email, firstVisitedAt, lastActiveAt, totalVisitsCount,
      device, isMobile, os, browser, currentActivity, banStatus, activityHistory, lastHeartbeat
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?
    )
    ON CONFLICT(id) DO UPDATE SET
      name = COALESCE(excluded.name, permanent_visits.name),
      email = COALESCE(excluded.email, permanent_visits.email),
      lastActiveAt = excluded.lastActiveAt,
      totalVisitsCount = excluded.totalVisitsCount,
      device = COALESCE(excluded.device, permanent_visits.device),
      isMobile = excluded.isMobile,
      os = COALESCE(excluded.os, permanent_visits.os),
      browser = COALESCE(excluded.browser, permanent_visits.browser),
      currentActivity = COALESCE(excluded.currentActivity, permanent_visits.currentActivity),
      banStatus = COALESCE(excluded.banStatus, permanent_visits.banStatus),
      activityHistory = COALESCE(excluded.activityHistory, permanent_visits.activityHistory),
      lastHeartbeat = excluded.lastHeartbeat
  `);

  stmt.run(
    id,
    v.userId || id,
    v.name || 'Pengunjung',
    v.email || '-',
    v.firstVisitedAt || now,
    v.lastActiveAt || now,
    v.totalVisitsCount || 1,
    v.device || 'Laptop / PC Desktop',
    v.isMobile ? 1 : 0,
    v.os || 'Windows',
    v.browser || 'Google Chrome',
    v.currentActivity || 'Mengunjungi Toko',
    banStr,
    actHistStr,
    v.lastHeartbeat || Date.now()
  );

  return v;
}

// ===================================================================
// DEPOSIT REPOSITORY FUNCTIONS (DOMPET)
// ===================================================================

function formatDepositRow(r) {
  if (!r) return null;
  return {
    ...r,
    amount: Number(r.amount) || 0,
    creditedAmount: Number(r.creditedAmount) || Number(r.amount) || 0,
    totalPaid: Number(r.totalPaid) || Number(r.amount) || 0,
    taxAmount: r.taxAmount !== undefined && r.taxAmount !== null ? Number(r.taxAmount) : 100,
    isGatewayPaid: Boolean(r.isGatewayPaid),
    gateway: r.gateway || null,
    depositType: r.depositType || 'topup',
    sellerStoreId: r.sellerStoreId || null,
    sellerStoreName: r.sellerStoreName || null
  };
}

export function getAllDeposits() {
  const stmt = db.prepare('SELECT * FROM deposits ORDER BY createdAt DESC');
  const rows = stmt.all();
  return rows.map(formatDepositRow);
}

export function getDepositsByUser(userEmailOrId) {
  if (!userEmailOrId) return [];
  const clean = String(userEmailOrId).toLowerCase().trim();
  const stmt = db.prepare(`
    SELECT * FROM deposits
    WHERE LOWER(userEmail) = ? OR userId = ? OR userKey = ?
    ORDER BY createdAt DESC
  `);
  const rows = stmt.all(clean, clean, clean);
  return rows.map(formatDepositRow);
}

export function getDepositById(id) {
  if (!id) return null;
  const stmt = db.prepare('SELECT * FROM deposits WHERE id = ? LIMIT 1');
  const row = stmt.get(id);
  return row ? formatDepositRow(row) : null;
}

export function saveDeposit(d) {
  const now = new Date().toISOString();
  const id = d.id || `DEP-${Date.now().toString().slice(-6)}`;

  const stmt = db.prepare(`
    INSERT INTO deposits (
      id, userId, userKey, userName, userEmail, userPhone, userPicture,
      amount, creditedAmount, totalPaid, taxAmount, paymentMethod, isGatewayPaid,
      paymentId, proofImage, proofUrl, customerNote, status, adminNote,
      rejectionReason, approvedAt, approvedBy, gateway, depositType, sellerStoreId, sellerStoreName,
      createdAt, updatedAt
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?
    )
    ON CONFLICT(id) DO UPDATE SET
      userName = COALESCE(excluded.userName, deposits.userName),
      userPhone = COALESCE(excluded.userPhone, deposits.userPhone),
      amount = COALESCE(excluded.amount, deposits.amount),
      creditedAmount = COALESCE(excluded.creditedAmount, deposits.creditedAmount),
      totalPaid = COALESCE(excluded.totalPaid, deposits.totalPaid),
      taxAmount = COALESCE(excluded.taxAmount, deposits.taxAmount),
      paymentMethod = COALESCE(excluded.paymentMethod, deposits.paymentMethod),
      isGatewayPaid = COALESCE(excluded.isGatewayPaid, deposits.isGatewayPaid),
      paymentId = COALESCE(excluded.paymentId, deposits.paymentId),
      proofImage = COALESCE(excluded.proofImage, deposits.proofImage),
      proofUrl = COALESCE(excluded.proofUrl, deposits.proofUrl),
      customerNote = COALESCE(excluded.customerNote, deposits.customerNote),
      status = excluded.status,
      adminNote = COALESCE(excluded.adminNote, deposits.adminNote),
      rejectionReason = COALESCE(excluded.rejectionReason, deposits.rejectionReason),
      approvedAt = COALESCE(excluded.approvedAt, deposits.approvedAt),
      approvedBy = COALESCE(excluded.approvedBy, deposits.approvedBy),
      gateway = COALESCE(excluded.gateway, deposits.gateway),
      depositType = COALESCE(excluded.depositType, deposits.depositType),
      sellerStoreId = COALESCE(excluded.sellerStoreId, deposits.sellerStoreId),
      sellerStoreName = COALESCE(excluded.sellerStoreName, deposits.sellerStoreName),
      updatedAt = excluded.updatedAt
  `);

  stmt.run(
    id,
    d.userId || id,
    d.userKey || d.userId || id,
    d.userName || 'Pengguna',
    (d.userEmail || '').toLowerCase().trim(),
    d.userPhone || '',
    d.userPicture || null,
    Number(d.amount) || 0,
    Number(d.creditedAmount) || Number(d.amount) || 0,
    Number(d.totalPaid) || Number(d.amount) || 0,
    d.taxAmount !== undefined && d.taxAmount !== null ? Number(d.taxAmount) : 100,
    d.paymentMethod || 'JansPayment Gateway (Realtime QRIS)',
    d.isGatewayPaid ? 1 : 0,
    d.paymentId || '',
    d.proofImage || null,
    d.proofUrl || null,
    d.customerNote || '',
    d.status || 'pending',
    d.adminNote || '',
    d.rejectionReason || null,
    d.approvedAt || null,
    d.approvedBy || null,
    d.gateway || null,
    d.depositType || 'topup',
    d.sellerStoreId || null,
    d.sellerStoreName || null,
    d.createdAt || now,
    now
  );

  return getDepositById(id);
}

export function updateDeposit(id, patch) {
  const existing = getDepositById(id);
  if (!existing) return null;

  const updated = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString()
  };

  saveDeposit(updated);
  return getDepositById(id);
}

export function deleteDeposit(id) {
  const stmt = db.prepare('DELETE FROM deposits WHERE id = ?');
  stmt.run(id);
  return true;
}

export function clearDeposits() {
  db.exec('DELETE FROM deposits');
  return true;
}

// ===================================================================
// ADMIN SQL DATABASE AUTHENTICATION & SESSION MANAGEMENT
// Cryptographic PBKDF2 Hashing (100k rounds, SHA-512) & Brute-Force Shield
// ===================================================================

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(String(password), String(salt), 100000, 64, 'sha512').toString('hex');
}

function isValidAdminPinFormat(pin) {
  return /^\d{6,8}$/.test(String(pin || '').trim());
}

function verifyPbkdf2Match(inputValue, storedHash, storedSalt) {
  if (!storedHash || !storedSalt || inputValue === undefined || inputValue === null) return false;
  try {
    const testHash = hashPassword(inputValue, storedSalt);
    const bufA = Buffer.from(testHash, 'hex');
    const bufB = Buffer.from(storedHash, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

function issueAdminSessionRow(row) {
  const now = Date.now();
  const token = 'adm_sess_' + crypto.randomBytes(32).toString('hex');
  const expiresAt = now + 30 * 24 * 3600 * 1000;
  db.prepare(`
    INSERT INTO admin_sessions (token, adminId, username, adminName, expiresAt, createdAt)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(token, row.id, row.username, row.adminName || 'Owner ChaizStore', expiresAt, new Date().toISOString());
  return token;
}

function registerFailedAttempt(row) {
  const now = Date.now();
  const newAttempts = (row.failedAttempts || 0) + 1;
  const lockTime = newAttempts >= 5 ? now + 5 * 60 * 1000 : 0;
  db.prepare('UPDATE admin_auth SET failedAttempts = ?, lockedUntil = ? WHERE id = ?').run(newAttempts, lockTime, row.id);
}

export function verifyAdminLogin(username, password, pin = '') {
  const cleanUser = String(username || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM admin_auth WHERE LOWER(username) = ?').get(cleanUser);
  if (!row) {
    return { success: false, reason: 'Kredensial admin tidak valid!' };
  }

  const now = Date.now();
  if (row.lockedUntil && row.lockedUntil > now) {
    const remainingSecs = Math.ceil((row.lockedUntil - now) / 1000);
    return {
      success: false,
      reason: `Akun admin terkunci sementara karena percobaan gagal berulang. Coba lagi dalam ${remainingSecs} detik.`
    };
  }

  if (!verifyPbkdf2Match(password, row.passwordHash, row.salt)) {
    registerFailedAttempt(row);
    return { success: false, reason: 'Username atau password admin salah! Periksa kembali huruf besar/kecil.' };
  }

  const cleanPin = String(pin || '').trim();
  if (!cleanPin) {
    const challengeToken = 'adm_pin_' + crypto.randomBytes(24).toString('hex');
    const expiresAt = now + 5 * 60 * 1000;
    db.prepare('DELETE FROM admin_pin_challenges WHERE expiresAt <= ? OR adminId = ?').run(now, row.id);
    db.prepare(`
      INSERT INTO admin_pin_challenges (token, adminId, username, expiresAt, createdAt)
      VALUES (?, ?, ?, ?, ?)
    `).run(challengeToken, row.id, row.username, expiresAt, new Date().toISOString());

    return {
      success: true,
      requiresPin: true,
      challengeToken,
      admin: {
        username: row.username,
        adminName: row.adminName || 'Owner ChaizStore'
      }
    };
  }

  if (!isValidAdminPinFormat(cleanPin)) {
    return { success: false, reason: 'PIN Admin wajib terdiri dari 6 sampai 8 digit angka!' };
  }

  if (!verifyPbkdf2Match(cleanPin, row.pinHash, row.pinSalt)) {
    registerFailedAttempt(row);
    return { success: false, reason: 'PIN Keamanan salah!' };
  }

  db.prepare('UPDATE admin_auth SET failedAttempts = 0, lockedUntil = 0 WHERE id = ?').run(row.id);
  const token = issueAdminSessionRow(row);

  return {
    success: true,
    requiresPin: false,
    token,
    admin: {
      username: row.username,
      adminName: row.adminName || 'Owner ChaizStore'
    }
  };
}

export function verifyAdminPinStep(challengeToken, pin) {
  const cleanToken = String(challengeToken || '').trim();
  const cleanPin = String(pin || '').trim();
  const now = Date.now();
  const ch = db.prepare('SELECT * FROM admin_pin_challenges WHERE token = ? AND expiresAt > ?').get(cleanToken, now);
  if (!ch) {
    return { success: false, reason: 'Sesi verifikasi PIN sudah kedaluwarsa. Masukkan username & password kembali.' };
  }

  const row = db.prepare('SELECT * FROM admin_auth WHERE id = ?').get(ch.adminId);
  if (!row) {
    return { success: false, reason: 'Akun admin tidak ditemukan.' };
  }

  if (row.lockedUntil && row.lockedUntil > now) {
    const remainingSecs = Math.ceil((row.lockedUntil - now) / 1000);
    return {
      success: false,
      reason: `Akun terkunci sementara. Coba lagi dalam ${remainingSecs} detik.`
    };
  }

  if (!isValidAdminPinFormat(cleanPin)) {
    return { success: false, reason: 'PIN Keamanan wajib minimal 6 digit dan maksimal 8 digit angka!' };
  }

  if (!verifyPbkdf2Match(cleanPin, row.pinHash, row.pinSalt)) {
    registerFailedAttempt(row);
    return { success: false, reason: 'PIN Keamanan salah! Periksa kembali 6–8 digit PIN Anda.' };
  }

  db.prepare('DELETE FROM admin_pin_challenges WHERE token = ?').run(cleanToken);
  db.prepare('UPDATE admin_auth SET failedAttempts = 0, lockedUntil = 0 WHERE id = ?').run(row.id);
  const token = issueAdminSessionRow(row);

  return {
    success: true,
    token,
    admin: {
      username: row.username,
      adminName: row.adminName || 'Owner ChaizStore'
    }
  };
}

export function updateAdminPinInDb(token, oldPin, newPin) {
  const session = verifyAdminSessionToken(token);
  if (!session) {
    return { success: false, reason: 'Sesi admin tidak valid atau sudah kedaluwarsa. Silakan login kembali.' };
  }

  const row = db.prepare('SELECT * FROM admin_auth WHERE LOWER(username) = ?').get(session.username.toLowerCase());
  if (!row) {
    return { success: false, reason: 'Data admin tidak ditemukan di database server!' };
  }

  if (!verifyPbkdf2Match(String(oldPin || '').trim(), row.pinHash, row.pinSalt)) {
    return { success: false, reason: 'PIN saat ini tidak sesuai!' };
  }

  const cleanNewPin = String(newPin || '').trim();
  if (!isValidAdminPinFormat(cleanNewPin)) {
    return { success: false, reason: 'PIN baru wajib minimal 6 digit dan maksimal 8 digit angka!' };
  }

  const newPinSalt = crypto.randomBytes(16).toString('hex');
  const newPinHash = hashPassword(cleanNewPin, newPinSalt);

  db.prepare('UPDATE admin_auth SET pinHash = ?, pinSalt = ?, updatedAt = ? WHERE id = ?').run(
    newPinHash,
    newPinSalt,
    new Date().toISOString(),
    row.id
  );

  return {
    success: true,
    admin: {
      username: row.username,
      adminName: row.adminName
    }
  };
}

export function verifyAdminSessionToken(token) {
  if (!token) return null;
  const cleanToken = String(token).trim();
  const now = Date.now();
  const row = db.prepare('SELECT * FROM admin_sessions WHERE token = ? AND expiresAt > ?').get(cleanToken, now);
  if (!row) return null;
  return {
    valid: true,
    token: row.token,
    username: row.username,
    adminName: row.adminName
  };
}

export function deleteAdminSession(token) {
  if (!token) return;
  db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(String(token).trim());
}

export function updateAdminPasswordInDb(token, oldPassword, newUsername, newPassword) {
  const session = verifyAdminSessionToken(token);
  if (!session) {
    return { success: false, reason: 'Sesi admin tidak valid atau sudah kedaluwarsa. Silakan login kembali.' };
  }

  const row = db.prepare('SELECT * FROM admin_auth WHERE LOWER(username) = ?').get(session.username.toLowerCase());
  if (!row) {
    return { success: false, reason: 'Data admin tidak ditemukan di database server!' };
  }

  const testHash = hashPassword(oldPassword, row.salt);
  let isMatch = false;
  try {
    isMatch = crypto.timingSafeEqual(Buffer.from(testHash, 'hex'), Buffer.from(row.passwordHash, 'hex'));
  } catch (_) {
    isMatch = false;
  }

  if (!isMatch) {
    return { success: false, reason: 'Password lama tidak sesuai!' };
  }

  if (!newPassword || newPassword.length < 6) {
    return { success: false, reason: 'Password baru minimal harus 6 karakter!' };
  }

  const newSalt = crypto.randomBytes(16).toString('hex');
  const newHash = hashPassword(newPassword, newSalt);
  const finalUsername = (newUsername || row.username).trim();

  db.prepare(`
    UPDATE admin_auth
    SET username = ?, passwordHash = ?, salt = ?, updatedAt = ?
    WHERE id = ?
  `).run(finalUsername, newHash, newSalt, new Date().toISOString(), row.id);

  db.prepare('UPDATE admin_sessions SET username = ? WHERE adminId = ?').run(finalUsername, row.id);

  return {
    success: true,
    admin: {
      username: finalUsername,
      adminName: row.adminName
    }
  };
}

// ===================================================================
// VOUCHERS REPOSITORY (GUDANG VOUCHER 1X PAKAI LANGSUNG HANGUS)
// ===================================================================

function formatVoucherRow(row) {
  if (!row) return null;
  const isUsed = Boolean(row.isUsed);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description || '',
    discountAmount: Number(row.discountAmount) || 0,
    hasMinPurchase: Boolean(row.hasMinPurchase),
    minPurchaseAmount: Number(row.minPurchaseAmount) || 0,
    type: row.type || 'discount',
    isSingleUse: row.isSingleUse !== 0,
    isUsed,
    usedAt: row.usedAt || null,
    usedBy: row.usedBy || null,
    usedOrder: row.usedOrder || null,
    isActive: isUsed ? false : Boolean(row.isActive),
    badge: row.badge || `Diskon Rp ${(Number(row.discountAmount) || 0).toLocaleString('id-ID')}`,
    createdAt: row.createdAt || null,
    updatedAt: row.updatedAt || null
  };
}

export function getAllVouchers() {
  const rows = db.prepare('SELECT * FROM vouchers ORDER BY createdAt DESC').all();
  return rows.map(formatVoucherRow);
}

export function getVoucherByIdOrCode(idOrCode) {
  if (!idOrCode) return null;
  const raw = String(idOrCode).trim();
  const cleanCode = raw.toUpperCase().replace(/\s+/g, '');
  const row = db.prepare('SELECT * FROM vouchers WHERE id = ? OR UPPER(code) = ? LIMIT 1').get(raw, cleanCode);
  return formatVoucherRow(row);
}

export function saveVoucher(v) {
  if (!v || !v.code) return null;
  const cleanCode = String(v.code).trim().toUpperCase().replace(/\s+/g, '');
  if (!cleanCode) return null;

  const now = new Date().toISOString();
  const existingByCode = db.prepare('SELECT * FROM vouchers WHERE UPPER(code) = ? LIMIT 1').get(cleanCode);
  const existingById = v.id ? db.prepare('SELECT * FROM vouchers WHERE id = ? LIMIT 1').get(v.id) : null;
  const existing = existingById || existingByCode;

  // Replace stale code record if Admin explicitly re-issued the same code with a new ID
  if (existingByCode && v.id && existingByCode.id !== v.id && !v.preserveExisting) {
    db.prepare('DELETE FROM vouchers WHERE id = ?').run(existingByCode.id);
  }

  const id = v.id || existing?.id || `vch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const isUsed = v.isUsed !== undefined ? Boolean(v.isUsed) : Boolean(existing?.isUsed);
  const isActive = isUsed ? false : (v.isActive !== undefined ? Boolean(v.isActive) : (existing ? Boolean(existing.isActive) : true));
  const discountAmount = Number(v.discountAmount ?? existing?.discountAmount) || 0;
  const hasMinPurchase = v.hasMinPurchase !== undefined ? Boolean(v.hasMinPurchase) : Boolean(existing?.hasMinPurchase);
  const minPurchaseAmount = hasMinPurchase ? (Number(v.minPurchaseAmount ?? existing?.minPurchaseAmount) || 20000) : 0;

  db.prepare(`
    INSERT INTO vouchers (
      id, code, name, description, discountAmount, hasMinPurchase, minPurchaseAmount,
      type, isSingleUse, isUsed, usedAt, usedBy, usedOrder, isActive, badge, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      code = excluded.code,
      name = excluded.name,
      description = excluded.description,
      discountAmount = excluded.discountAmount,
      hasMinPurchase = excluded.hasMinPurchase,
      minPurchaseAmount = excluded.minPurchaseAmount,
      type = excluded.type,
      isSingleUse = excluded.isSingleUse,
      isUsed = CASE WHEN vouchers.isUsed = 1 AND excluded.isUsed = 0 AND excluded.createdAt = vouchers.createdAt THEN 1 ELSE excluded.isUsed END,
      usedAt = COALESCE(excluded.usedAt, vouchers.usedAt),
      usedBy = COALESCE(excluded.usedBy, vouchers.usedBy),
      usedOrder = COALESCE(excluded.usedOrder, vouchers.usedOrder),
      isActive = CASE WHEN vouchers.isUsed = 1 AND excluded.isUsed = 0 AND excluded.createdAt = vouchers.createdAt THEN 0 ELSE excluded.isActive END,
      badge = excluded.badge,
      updatedAt = excluded.updatedAt
  `).run(
    id,
    cleanCode,
    String(v.name || existing?.name || `Diskon Rp ${discountAmount.toLocaleString('id-ID')}`).trim(),
    String(v.description ?? existing?.description ?? '').trim(),
    discountAmount,
    hasMinPurchase ? 1 : 0,
    minPurchaseAmount,
    v.type || existing?.type || 'discount',
    v.isSingleUse === false ? 0 : 1,
    isUsed ? 1 : 0,
    v.usedAt || existing?.usedAt || null,
    v.usedBy || existing?.usedBy || null,
    v.usedOrder || existing?.usedOrder || null,
    isActive ? 1 : 0,
    v.badge || existing?.badge || `Diskon Rp ${discountAmount.toLocaleString('id-ID')}`,
    v.createdAt || existing?.createdAt || now,
    now
  );

  return getVoucherByIdOrCode(id);
}

export function redeemVoucherAtomic(idOrCode, userEmail = 'Pelanggan', orderId = '') {
  if (!idOrCode) return { success: false, reason: 'INVALID_CODE' };
  const existing = getVoucherByIdOrCode(idOrCode);
  if (!existing) {
    return { success: false, reason: 'NOT_FOUND' };
  }
  if (existing.isUsed) {
    return { success: false, reason: 'ALREADY_USED', voucher: existing };
  }
  if (existing.isActive === false) {
    return { success: false, reason: 'INACTIVE', voucher: existing };
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE vouchers
    SET isUsed = 1, isActive = 0, usedAt = ?, usedBy = ?, usedOrder = ?, updatedAt = ?
    WHERE id = ?
  `).run(now, userEmail || 'Pelanggan', orderId || '', now, existing.id);

  return {
    success: true,
    voucher: getVoucherByIdOrCode(existing.id)
  };
}

export function toggleVoucherActiveInDb(idOrCode) {
  const existing = getVoucherByIdOrCode(idOrCode);
  if (!existing) return null;
  if (existing.isUsed) return existing; // 1x pakai hangus tidak bisa diaktifkan lagi

  const now = new Date().toISOString();
  const nextActive = existing.isActive ? 0 : 1;
  db.prepare('UPDATE vouchers SET isActive = ?, updatedAt = ? WHERE id = ?').run(nextActive, now, existing.id);
  return getVoucherByIdOrCode(existing.id);
}

export function deleteVoucherInDb(idOrCode) {
  if (!idOrCode) return false;
  const raw = String(idOrCode).trim();
  const cleanCode = raw.toUpperCase().replace(/\s+/g, '');
  const info = db.prepare('DELETE FROM vouchers WHERE id = ? OR UPPER(code) = ?').run(raw, cleanCode);
  return info.changes > 0;
}

export function clearUsedVouchersInDb() {
  const info = db.prepare('DELETE FROM vouchers WHERE isUsed = 1').run();
  return info.changes;
}

// ===================================================================
// DATA BACKUPS & RESTORE REPOSITORY (ANTI-HILANG SAAT RESET DATA)
// ===================================================================

function formatBackupMeta(row) {
  if (!row) return null;
  let stats = {};
  try {
    stats = row.statsJson ? JSON.parse(row.statsJson) : {};
  } catch {
    stats = {};
  }
  return {
    id: row.id,
    label: row.label,
    reason: row.reason || 'manual',
    createdBy: row.createdBy || 'Admin ChaizStore',
    stats,
    createdAt: row.createdAt
  };
}

export function getAllBackupsMeta() {
  const rows = db.prepare('SELECT id, label, reason, createdBy, statsJson, createdAt FROM data_backups ORDER BY createdAt DESC LIMIT 50').all();
  return rows.map(formatBackupMeta);
}

export function getBackupSnapshotById(id) {
  if (!id) return null;
  const row = db.prepare('SELECT * FROM data_backups WHERE id = ?').get(String(id));
  if (!row) return null;
  let data = {};
  try {
    data = row.payloadJson ? JSON.parse(row.payloadJson) : {};
  } catch {
    data = {};
  }
  return {
    ...formatBackupMeta(row),
    data
  };
}

export function saveBackupSnapshot({ id, label, reason = 'manual', createdBy = 'Admin ChaizStore', stats = {}, data = {}, createdAt }) {
  const finalId = id || `BKP-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const finalCreatedAt = createdAt || new Date().toISOString();
  const payloadStr = JSON.stringify(data || {});
  const statsStr = JSON.stringify(stats || {});

  db.prepare(`
    INSERT INTO data_backups (id, label, reason, createdBy, statsJson, payloadJson, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      label = excluded.label,
      reason = excluded.reason,
      createdBy = excluded.createdBy,
      statsJson = excluded.statsJson,
      payloadJson = excluded.payloadJson,
      createdAt = excluded.createdAt
  `).run(finalId, String(label || 'Backup Data ChaizStore'), String(reason), String(createdBy), statsStr, payloadStr, finalCreatedAt);

  return getBackupSnapshotById(finalId);
}

export function deleteBackupSnapshotById(id) {
  if (!id) return false;
  const info = db.prepare('DELETE FROM data_backups WHERE id = ?').run(String(id));
  return info.changes > 0;
}

export function restoreDataIntoDb(payload = {}) {
  const data = payload?.data || payload || {};
  const counts = {
    users: 0,
    transactions: 0,
    deposits: 0,
    vouchers: 0,
    activities: 0,
    visits: 0
  };

  if (Array.isArray(data.registered_users)) {
    data.registered_users.forEach((u) => {
      if (u && (u.id || u.userId)) {
        saveUser(u);
        counts.users++;
      }
    });
  }
  if (Array.isArray(data.transactions)) {
    data.transactions.forEach((t) => {
      if (t && t.id) {
        saveTransaction(t);
        counts.transactions++;
      }
    });
  }
  if (Array.isArray(data.deposits)) {
    data.deposits.forEach((d) => {
      if (d && d.id) {
        saveDeposit(d);
        counts.deposits++;
      }
    });
  }
  if (Array.isArray(data.vouchers)) {
    data.vouchers.forEach((v) => {
      if (v && v.code) {
        saveVoucher({ ...v, preserveExisting: true });
        counts.vouchers++;
      }
    });
  }
  if (Array.isArray(data.activity_logs)) {
    data.activity_logs.forEach((a) => {
      if (a && a.id) {
        saveActivity(a);
        counts.activities++;
      }
    });
  }
  if (Array.isArray(data.permanent_visits)) {
    data.permanent_visits.forEach((v) => {
      if (v && (v.id || v.userId)) {
        saveVisit(v);
        counts.visits++;
      }
    });
  }

  return counts;
}

// ===================================================================
// TRANSACTION LIVE CHAT REPOSITORY (WHATSAPP-STYLE + 3-DAY AUTO CLEAN)
// ===================================================================

export const CHAT_RETENTION_DAYS_DEFAULT = 3;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function formatChatMessageRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    orderId: row.orderId,
    senderRole: row.senderRole === 'admin' ? 'admin' : 'customer',
    senderName: row.senderName || (row.senderRole === 'admin' ? 'Admin ChaizStore' : 'Pelanggan'),
    senderEmail: row.senderEmail || null,
    senderPicture: row.senderPicture || null,
    userKey: row.userKey || null,
    message: row.message || '',
    isReadByAdmin: Boolean(row.isReadByAdmin),
    isReadByCustomer: Boolean(row.isReadByCustomer),
    createdAt: row.createdAt,
    createdAtMs: Number(row.createdAtMs) || new Date(row.createdAt || 0).getTime() || Date.now()
  };
}

export function getChatSettings() {
  const rows = db.prepare('SELECT key, value, updatedAt FROM chat_settings').all();
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const retentionDays = Math.max(1, Number(map.get('retentionDays')) || CHAT_RETENTION_DAYS_DEFAULT);
  return {
    autoCleanEnabled: map.get('autoCleanEnabled') !== 'false',
    retentionDays,
    lastCleanedAt: map.get('lastCleanedAt') || null,
    lastCleanedCount: Number(map.get('lastCleanedCount')) || 0
  };
}

export function updateChatSettings({ autoCleanEnabled, retentionDays } = {}) {
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO chat_settings (key, value, updatedAt)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
  `);
  if (typeof autoCleanEnabled === 'boolean') {
    upsert.run('autoCleanEnabled', autoCleanEnabled ? 'true' : 'false', now);
  }
  if (retentionDays !== undefined && retentionDays !== null) {
    const cleanDays = Math.max(1, Math.min(30, Math.round(Number(retentionDays) || CHAT_RETENTION_DAYS_DEFAULT)));
    upsert.run('retentionDays', String(cleanDays), now);
  }
  return getChatSettings();
}

function setChatSettingRaw(key, value) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO chat_settings (key, value, updatedAt)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
  `).run(String(key), String(value ?? ''), now);
}

/**
 * Bersihkan pesan chat yang usianya sudah melewati N hari (default 3 hari / 72 jam).
 * Jika force = false, hanya berjalan bila autoCleanEnabled = true.
 */
export function purgeExpiredTransactionChats({ days, force = false } = {}) {
  const settings = getChatSettings();
  if (!force && !settings.autoCleanEnabled) {
    return {
      deletedMessages: 0,
      deletedThreads: 0,
      deletedOrderIds: [],
      skipped: true,
      retentionDays: settings.retentionDays
    };
  }

  const retentionDays = Math.max(1, Number(days) || settings.retentionDays || CHAT_RETENTION_DAYS_DEFAULT);
  const cutoffMs = Date.now() - retentionDays * MS_PER_DAY;
  const cutoffIso = new Date(cutoffMs).toISOString();
  const cleanedAt = new Date().toISOString();

  const expiredRows = db
    .prepare('SELECT DISTINCT orderId FROM transaction_chats WHERE createdAtMs <= ?')
    .all(cutoffMs);
  const affectedOrderIds = expiredRows.map((r) => r.orderId).filter(Boolean);

  const deleteMsgsInfo = db
    .prepare('DELETE FROM transaction_chats WHERE createdAtMs <= ?')
    .run(cutoffMs);
  const deletedMessages = Number(deleteMsgsInfo.changes) || 0;

  let deletedThreads = 0;
  const deletedOrderIds = [];

  if (affectedOrderIds.length > 0 || deletedMessages > 0) {
    const emptyThreads = db
      .prepare('SELECT orderId FROM transaction_chat_threads WHERE orderId NOT IN (SELECT DISTINCT orderId FROM transaction_chats)')
      .all();
    emptyThreads.forEach((t) => {
      if (t.orderId) deletedOrderIds.push(t.orderId);
    });

    const delThreadsInfo = db
      .prepare('DELETE FROM transaction_chat_threads WHERE orderId NOT IN (SELECT DISTINCT orderId FROM transaction_chats)')
      .run();
    deletedThreads = Number(delThreadsInfo.changes) || 0;

    // Refresh lastMessage untuk thread yang masih memiliki pesan baru (< 3 hari)
    for (const orderId of affectedOrderIds) {
      if (deletedOrderIds.includes(orderId)) continue;
      const latest = db
        .prepare('SELECT * FROM transaction_chats WHERE orderId = ? ORDER BY createdAtMs DESC LIMIT 1')
        .get(orderId);
      if (latest) {
        db.prepare(`
          UPDATE transaction_chat_threads
          SET lastMessage = ?, lastSenderRole = ?, lastMessageAt = ?, lastMessageAtMs = ?, updatedAt = ?
          WHERE orderId = ?
        `).run(latest.message, latest.senderRole, latest.createdAt, latest.createdAtMs, cleanedAt, orderId);
      }
    }
  }

  if (deletedMessages > 0 || force) {
    setChatSettingRaw('lastCleanedAt', cleanedAt);
    setChatSettingRaw('lastCleanedCount', String(deletedMessages));
  }

  return {
    deletedMessages,
    deletedThreads,
    deletedOrderIds,
    affectedOrderIds,
    cutoffIso,
    cleanedAt,
    retentionDays,
    skipped: false
  };
}

function buildEnrichedChatThread(orderId, threadRow = null, trxRow = null) {
  const trx = trxRow || getTransactionById(orderId);
  const t = threadRow || {};

  const resolvedEmail =
    (trx?.userEmail && trx.userEmail !== '-' ? trx.userEmail : null) ||
    (trx?.customerEmail && trx.customerEmail !== '-' ? trx.customerEmail : null) ||
    (t.userEmail && t.userEmail !== '-' ? t.userEmail : null) ||
    null;

  let userRec = null;
  if (trx?.userId || t.userId || t.userKey) {
    const uid = trx?.userId || t.userId || t.userKey;
    userRec = db.prepare('SELECT id, name, email, picture, sessionStatus, lastHeartbeat, banStatus FROM registered_users WHERE id = ? LIMIT 1').get(uid);
  }
  if (!userRec && resolvedEmail) {
    userRec = db
      .prepare(
        `SELECT id, name, email, picture, sessionStatus, lastHeartbeat, banStatus FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1`
      )
      .get(resolvedEmail.toLowerCase().trim());
  }

  const stats = db.prepare(`
    SELECT
      COUNT(*) AS totalMessages,
      SUM(CASE WHEN senderRole = 'customer' AND isReadByAdmin = 0 THEN 1 ELSE 0 END) AS unreadByAdmin,
      SUM(CASE WHEN senderRole = 'admin' AND isReadByCustomer = 0 THEN 1 ELSE 0 END) AS unreadByCustomer,
      MIN(createdAtMs) AS oldestMessageAtMs
    FROM transaction_chats
    WHERE orderId = ?
  `).get(orderId);

  const settings = getChatSettings();
  const cutoffMs = Date.now() - settings.retentionDays * MS_PER_DAY;
  const expiredRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM transaction_chats WHERE orderId = ? AND createdAtMs <= ?')
    .get(orderId, cutoffMs);

  const lastMsg = db
    .prepare('SELECT * FROM transaction_chats WHERE orderId = ? ORDER BY createdAtMs DESC LIMIT 1')
    .get(orderId);

  let isBanned = false;
  try {
    const ban = userRec?.banStatus ? JSON.parse(userRec.banStatus) : null;
    isBanned = Boolean(ban?.isBanned);
  } catch {}

  const lastHb = Number(userRec?.lastHeartbeat) || 0;
  const isOnline = Boolean(userRec && userRec.sessionStatus !== 'logged_out' && !isBanned && (Date.now() - lastHb) < 40000);
  const oldestMs = Number(stats?.oldestMessageAtMs) || 0;

  return {
    orderId,
    userKey: trx?.userKey || trx?.userId || t.userKey || t.userId || userRec?.id || null,
    userId: trx?.userId || trx?.userKey || t.userId || t.userKey || userRec?.id || null,
    userEmail: resolvedEmail || '-',
    customerName: trx?.customerName || t.customerName || userRec?.name || 'Pelanggan Chaiz',
    customerPhone: trx?.customerPhone || '-',
    customerUsername: trx?.customerUsername || '',
    customerPicture: userRec?.picture || t.customerPicture || null,
    productName: trx?.productName || t.productName || 'Pesanan ChaizStore',
    productDuration: trx?.productDuration || t.productDuration || 'Reguler',
    orderStatus: trx?.status || t.orderStatus || 'processing',
    orderTotal: Number(trx?.total ?? t.orderTotal ?? 0) || 0,
    orderCreatedAt: trx?.createdAt || null,
    isOnline,
    lastMessage: lastMsg?.message ?? t.lastMessage ?? '',
    lastSenderRole: lastMsg?.senderRole ?? t.lastSenderRole ?? null,
    lastMessageAt: lastMsg?.createdAt ?? t.lastMessageAt ?? null,
    lastMessageAtMs: Number(lastMsg?.createdAtMs ?? t.lastMessageAtMs ?? 0) || 0,
    lastMessageReadByCustomer: lastMsg ? Boolean(lastMsg.isReadByCustomer) : false,
    totalMessages: Number(stats?.totalMessages) || 0,
    unreadByAdmin: Number(stats?.unreadByAdmin) || 0,
    unreadByCustomer: Number(stats?.unreadByCustomer) || 0,
    expiredMessagesCount: Number(expiredRow?.cnt) || 0,
    oldestMessageAtMs: oldestMs,
    expiresAtMs: oldestMs > 0 ? oldestMs + settings.retentionDays * MS_PER_DAY : null
  };
}

export function getTransactionChatMessages(orderId, { autoClean = true } = {}) {
  if (!orderId) return { orderId: '', messages: [], thread: null, settings: getChatSettings() };
  if (autoClean) {
    purgeExpiredTransactionChats({ force: false });
  }
  const rows = db
    .prepare('SELECT * FROM transaction_chats WHERE orderId = ? ORDER BY createdAtMs ASC, id ASC')
    .all(String(orderId));
  const threadRow = db
    .prepare('SELECT * FROM transaction_chat_threads WHERE orderId = ? LIMIT 1')
    .get(String(orderId));
  const thread = buildEnrichedChatThread(String(orderId), threadRow);

  return {
    orderId: String(orderId),
    messages: rows.map(formatChatMessageRow),
    thread,
    settings: getChatSettings()
  };
}

export function saveTransactionChatMessage({
  id,
  orderId,
  senderRole = 'customer',
  senderName,
  senderEmail,
  senderPicture,
  userKey,
  message,
  orderMeta = {},
  createdAt,
  createdAtMs
}) {
  if (!orderId || !String(message || '').trim()) return null;

  const cleanOrderId = String(orderId).trim();
  const cleanRole = senderRole === 'admin' ? 'admin' : 'customer';
  const cleanText = String(message).trim();
  const msgMs = Number(createdAtMs) || (createdAt ? new Date(createdAt).getTime() : Date.now()) || Date.now();
  const msgIso = createdAt || new Date(msgMs).toISOString();
  const msgId = id || `MSG-${msgMs}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const trx = getTransactionById(cleanOrderId);
  const existingThread = db
    .prepare('SELECT * FROM transaction_chat_threads WHERE orderId = ? LIMIT 1')
    .get(cleanOrderId);

  const resolvedUserKey =
    userKey ||
    trx?.userKey ||
    trx?.userId ||
    orderMeta?.userKey ||
    orderMeta?.userId ||
    existingThread?.userKey ||
    null;

  const resolvedEmail =
    (cleanRole === 'customer' ? senderEmail : null) ||
    (trx?.userEmail && trx.userEmail !== '-' ? trx.userEmail : null) ||
    (trx?.customerEmail && trx.customerEmail !== '-' ? trx.customerEmail : null) ||
    (orderMeta?.userEmail && orderMeta.userEmail !== '-' ? orderMeta.userEmail : null) ||
    (orderMeta?.customerEmail && orderMeta.customerEmail !== '-' ? orderMeta.customerEmail : null) ||
    existingThread?.userEmail ||
    null;

  const resolvedCustomerName =
    (cleanRole === 'customer' ? senderName : null) ||
    trx?.customerName ||
    orderMeta?.customerName ||
    existingThread?.customerName ||
    'Pelanggan Chaiz';

  const resolvedCustomerPicture =
    (cleanRole === 'customer' ? senderPicture : null) ||
    orderMeta?.customerPicture ||
    existingThread?.customerPicture ||
    null;

  const resolvedProductName =
    trx?.productName || orderMeta?.productName || existingThread?.productName || 'Pesanan ChaizStore';
  const resolvedDuration =
    trx?.productDuration || orderMeta?.productDuration || existingThread?.productDuration || 'Reguler';
  const resolvedStatus =
    trx?.status || orderMeta?.orderStatus || orderMeta?.status || existingThread?.orderStatus || 'processing';
  const resolvedTotal =
    Number(trx?.total ?? orderMeta?.orderTotal ?? orderMeta?.total ?? existingThread?.orderTotal ?? 0) || 0;

  const isReadByAdmin = cleanRole === 'admin' ? 1 : 0;
  const isReadByCustomer = cleanRole === 'customer' ? 1 : 0;

  db.prepare(`
    INSERT INTO transaction_chats (
      id, orderId, senderRole, senderName, senderEmail, senderPicture, userKey,
      message, isReadByAdmin, isReadByCustomer, createdAt, createdAtMs
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    msgId,
    cleanOrderId,
    cleanRole,
    senderName || (cleanRole === 'admin' ? 'Admin ChaizStore' : resolvedCustomerName),
    senderEmail || resolvedEmail || null,
    senderPicture || resolvedCustomerPicture || null,
    resolvedUserKey,
    cleanText,
    isReadByAdmin,
    isReadByCustomer,
    msgIso,
    msgMs
  );

  db.prepare(`
    INSERT INTO transaction_chat_threads (
      orderId, userKey, userId, userEmail, customerName, customerPicture,
      productName, productDuration, orderStatus, orderTotal,
      lastMessage, lastSenderRole, lastMessageAt, lastMessageAtMs, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(orderId) DO UPDATE SET
      userKey = COALESCE(excluded.userKey, transaction_chat_threads.userKey),
      userId = COALESCE(excluded.userId, transaction_chat_threads.userId),
      userEmail = COALESCE(excluded.userEmail, transaction_chat_threads.userEmail),
      customerName = COALESCE(excluded.customerName, transaction_chat_threads.customerName),
      customerPicture = COALESCE(excluded.customerPicture, transaction_chat_threads.customerPicture),
      productName = COALESCE(excluded.productName, transaction_chat_threads.productName),
      productDuration = COALESCE(excluded.productDuration, transaction_chat_threads.productDuration),
      orderStatus = COALESCE(excluded.orderStatus, transaction_chat_threads.orderStatus),
      orderTotal = CASE WHEN excluded.orderTotal > 0 THEN excluded.orderTotal ELSE transaction_chat_threads.orderTotal END,
      lastMessage = excluded.lastMessage,
      lastSenderRole = excluded.lastSenderRole,
      lastMessageAt = excluded.lastMessageAt,
      lastMessageAtMs = excluded.lastMessageAtMs,
      updatedAt = excluded.updatedAt
  `).run(
    cleanOrderId,
    resolvedUserKey,
    trx?.userId || orderMeta?.userId || resolvedUserKey,
    resolvedEmail,
    resolvedCustomerName,
    resolvedCustomerPicture,
    resolvedProductName,
    resolvedDuration,
    resolvedStatus,
    resolvedTotal,
    cleanText,
    cleanRole,
    msgIso,
    msgMs,
    msgIso
  );

  const savedRow = db.prepare('SELECT * FROM transaction_chats WHERE id = ?').get(msgId);
  const threadRow = db.prepare('SELECT * FROM transaction_chat_threads WHERE orderId = ?').get(cleanOrderId);

  return {
    message: formatChatMessageRow(savedRow),
    thread: buildEnrichedChatThread(cleanOrderId, threadRow, trx)
  };
}

export function markTransactionChatsAsRead(orderId, readerRole = 'admin') {
  if (!orderId) return { updatedCount: 0, unreadByAdmin: 0, unreadByCustomer: 0 };
  const cleanOrderId = String(orderId).trim();

  let info = { changes: 0 };
  if (readerRole === 'admin') {
    info = db
      .prepare("UPDATE transaction_chats SET isReadByAdmin = 1 WHERE orderId = ? AND senderRole = 'customer' AND isReadByAdmin = 0")
      .run(cleanOrderId);
  } else {
    info = db
      .prepare("UPDATE transaction_chats SET isReadByCustomer = 1 WHERE orderId = ? AND senderRole = 'admin' AND isReadByCustomer = 0")
      .run(cleanOrderId);
  }

  const stats = db.prepare(`
    SELECT
      SUM(CASE WHEN senderRole = 'customer' AND isReadByAdmin = 0 THEN 1 ELSE 0 END) AS unreadByAdmin,
      SUM(CASE WHEN senderRole = 'admin' AND isReadByCustomer = 0 THEN 1 ELSE 0 END) AS unreadByCustomer
    FROM transaction_chats
    WHERE orderId = ?
  `).get(cleanOrderId);

  return {
    updatedCount: Number(info.changes) || 0,
    unreadByAdmin: Number(stats?.unreadByAdmin) || 0,
    unreadByCustomer: Number(stats?.unreadByCustomer) || 0
  };
}

export function getAdminChatThreads({ autoClean = true } = {}) {
  if (autoClean) {
    purgeExpiredTransactionChats({ force: false });
  }
  const rows = db
    .prepare('SELECT * FROM transaction_chat_threads ORDER BY lastMessageAtMs DESC')
    .all();

  const threads = rows.map((r) => buildEnrichedChatThread(r.orderId, r));
  const settings = getChatSettings();
  const cutoffMs = Date.now() - settings.retentionDays * MS_PER_DAY;
  const expiredStats = db
    .prepare('SELECT COUNT(*) AS cnt FROM transaction_chats WHERE createdAtMs <= ?')
    .get(cutoffMs);

  const totalUnread = threads.reduce((acc, t) => acc + (t.unreadByAdmin || 0), 0);

  return {
    threads,
    totalUnread,
    expiredMessagesCount: Number(expiredStats?.cnt) || 0,
    settings
  };
}

export function getUserChatSummaries({ userKey, email, orderIds = [] } = {}) {
  purgeExpiredTransactionChats({ force: false });

  const matchedOrderIds = new Set(
    (Array.isArray(orderIds) ? orderIds : []).map((x) => String(x || '').trim()).filter(Boolean)
  );

  if (userKey || email) {
    const cleanKey = userKey ? String(userKey).trim() : '';
    const cleanEmail = email ? String(email).toLowerCase().trim() : '';

    const trxRows = db.prepare(`
      SELECT id FROM transactions
      WHERE (? != '' AND (userId = ? OR userKey = ?))
         OR (? != '' AND (LOWER(TRIM(COALESCE(userEmail, ''))) = ? OR LOWER(TRIM(COALESCE(customerEmail, ''))) = ?))
    `).all(cleanKey, cleanKey, cleanKey, cleanEmail, cleanEmail, cleanEmail);
    trxRows.forEach((r) => r?.id && matchedOrderIds.add(r.id));

    const threadRows = db.prepare(`
      SELECT orderId FROM transaction_chat_threads
      WHERE (? != '' AND (userKey = ? OR userId = ?))
         OR (? != '' AND LOWER(TRIM(COALESCE(userEmail, ''))) = ?)
    `).all(cleanKey, cleanKey, cleanKey, cleanEmail, cleanEmail);
    threadRows.forEach((r) => r?.orderId && matchedOrderIds.add(r.orderId));
  }

  const summaries = {};
  let totalUnread = 0;

  matchedOrderIds.forEach((oid) => {
    const stats = db.prepare(`
      SELECT
        COUNT(*) AS totalMessages,
        SUM(CASE WHEN senderRole = 'admin' AND isReadByCustomer = 0 THEN 1 ELSE 0 END) AS unreadCount
      FROM transaction_chats
      WHERE orderId = ?
    `).get(oid);

    const totalMessages = Number(stats?.totalMessages) || 0;
    const unreadCount = Number(stats?.unreadCount) || 0;

    if (totalMessages > 0) {
      const lastMsg = db
        .prepare('SELECT message, senderRole, createdAt, createdAtMs FROM transaction_chats WHERE orderId = ? ORDER BY createdAtMs DESC LIMIT 1')
        .get(oid);
      summaries[oid] = {
        orderId: oid,
        totalMessages,
        unreadCount,
        lastMessage: lastMsg?.message || '',
        lastSenderRole: lastMsg?.senderRole || null,
        lastMessageAt: lastMsg?.createdAt || null,
        lastMessageAtMs: Number(lastMsg?.createdAtMs) || 0
      };
      totalUnread += unreadCount;
    }
  });

  return {
    summaries,
    totalUnread,
    settings: getChatSettings()
  };
}

export function deleteTransactionChatThread(orderId) {
  if (!orderId) return { deletedMessages: 0 };
  const cleanOrderId = String(orderId).trim();
  const info = db.prepare('DELETE FROM transaction_chats WHERE orderId = ?').run(cleanOrderId);
  db.prepare('DELETE FROM transaction_chat_threads WHERE orderId = ?').run(cleanOrderId);
  return { deletedMessages: Number(info.changes) || 0 };
}

export function getRecentTransactionChatMessagesBySender(orderId, senderRole = 'customer', limit = 12) {
  const cleanOrderId = String(orderId || '').trim();
  if (!cleanOrderId) return [];
  const rows = db
    .prepare(
      `SELECT id, orderId, senderRole, message, createdAt, createdAtMs
       FROM transaction_chats
       WHERE orderId = ? AND senderRole = ?
       ORDER BY createdAtMs DESC, rowid DESC
       LIMIT ?`
    )
    .all(cleanOrderId, senderRole, Math.max(1, Math.min(20, Number(limit) || 12)));
  return rows.reverse();
}

export function deleteTransactionChatMessagesByIds(orderId, messageIds = []) {
  const cleanOrderId = String(orderId || '').trim();
  const ids = (Array.isArray(messageIds) ? messageIds : []).filter(Boolean).map(String);
  if (!cleanOrderId || ids.length === 0) return { deletedIds: [], thread: null };

  const delStmt = db.prepare('DELETE FROM transaction_chats WHERE orderId = ? AND id = ?');
  const deletedIds = [];
  for (const id of ids) {
    const res = delStmt.run(cleanOrderId, id);
    if (Number(res?.changes || 0) > 0) deletedIds.push(id);
  }

  const latest = db
    .prepare(
      `SELECT * FROM transaction_chats WHERE orderId = ? ORDER BY createdAtMs DESC, rowid DESC LIMIT 1`
    )
    .get(cleanOrderId);
  const nowIso = new Date().toISOString();
  if (latest) {
    db.prepare(
      `UPDATE transaction_chat_threads
       SET lastMessage = ?, lastSenderRole = ?, lastMessageAt = ?, lastMessageAtMs = ?, updatedAt = ?
       WHERE orderId = ?`
    ).run(
      String(latest.message || '').slice(0, 300),
      latest.senderRole || '',
      latest.createdAt || nowIso,
      Number(latest.createdAtMs) || 0,
      nowIso,
      cleanOrderId
    );
  } else {
    db.prepare(
      `UPDATE transaction_chat_threads
       SET lastMessage = '', lastSenderRole = '', lastMessageAt = '', lastMessageAtMs = 0, updatedAt = ?
       WHERE orderId = ?`
    ).run(nowIso, cleanOrderId);
  }
  const thread = db.prepare('SELECT * FROM transaction_chat_threads WHERE orderId = ?').get(cleanOrderId) || null;
  return { deletedIds, thread };
}

// ===================================================================
// SELLER STORES & PAYROLL (TOKO SELLER & GAJI DOMPET)
// ===================================================================

function sanitizePhotoUrl(val) {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'data:,') return null;
  return trimmed;
}

function formatSellerStoreRow(r) {
  if (!r) return null;
  return {
    ...r,
    avatar: sanitizePhotoUrl(r.avatar) || '',
    identityPhotoUrl: sanitizePhotoUrl(r.identityPhotoUrl),
    isVerified: Boolean(r.isVerified),
    rejectionReason: r.rejectionReason || '',
    rating: Number(r.rating) || 5.0,
    totalReviews: Number(r.totalReviews) || 0,
    totalSales: Number(r.totalSales) || 0
  };
}

export function getAllSellerStores() {
  const rows = db.prepare('SELECT * FROM seller_stores ORDER BY createdAt DESC').all();
  return rows.map(formatSellerStoreRow);
}

export function getSellerStoreByIdOrEmail(id, email) {
  const cleanId = id ? String(id).trim() : '';
  const cleanEmail = email ? String(email).toLowerCase().trim() : '';
  if (!cleanId && !cleanEmail) return null;

  const row = db.prepare(`
    SELECT * FROM seller_stores
    WHERE (? != '' AND id = ?)
       OR (? != '' AND LOWER(TRIM(COALESCE(ownerEmail, ''))) = ?)
    LIMIT 1
  `).get(cleanId, cleanId, cleanEmail, cleanEmail);

  return row ? formatSellerStoreRow(row) : null;
}

export function saveSellerStore(s) {
  if (!s || (!s.id && !s.ownerEmail)) return null;
  const now = new Date().toISOString();
  const id = s.id || `seller_${String(s.ownerEmail).toLowerCase().trim().replace(/[^a-z0-9]/g, '_')}`;
  const existing = getSellerStoreByIdOrEmail(id, s.ownerEmail);
  const merged = existing ? { ...existing, ...s, id } : { ...s, id };
  const resolvedStatus = merged.status || 'pending';
  if (resolvedStatus === 'open' && s.rejectionReason === undefined) {
    merged.rejectionReason = '';
  }
  const resolvedVerified =
    merged.isVerified !== undefined
      ? Boolean(merged.isVerified)
      : resolvedStatus === 'open' || resolvedStatus === 'closed';

  const stmt = db.prepare(`
    INSERT INTO seller_stores (
      id, storeName, slug, slogan, phone, mainCategory, categoryLabel, city,
      ownerName, ownerUsername, ownerEmail, avatar, isVerified, agreedTermsAt,
      termsVersion, level, rating, totalReviews, totalSales, status,
      fullNameLegal, identityType, identityLastDigits, identityPhotoUrl, socialLink,
      payoutMethodId, payoutMethodLabel, payoutAccountNumber, payoutAccountName,
      warrantyPolicy, antiFraudAgreementAt, rejectionReason, reviewedAt, reviewedBy,
      salesType, displayName, backupContact, stockSource, experienceDesc,
      operatingHours, payoutBankBranch, policiesReadCount, digitalSignatureName,
      createdAt, updatedAt
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?
    )
    ON CONFLICT(id) DO UPDATE SET
      storeName = COALESCE(excluded.storeName, seller_stores.storeName),
      slug = COALESCE(excluded.slug, seller_stores.slug),
      slogan = COALESCE(excluded.slogan, seller_stores.slogan),
      phone = COALESCE(excluded.phone, seller_stores.phone),
      mainCategory = COALESCE(excluded.mainCategory, seller_stores.mainCategory),
      categoryLabel = COALESCE(excluded.categoryLabel, seller_stores.categoryLabel),
      city = COALESCE(excluded.city, seller_stores.city),
      ownerName = COALESCE(excluded.ownerName, seller_stores.ownerName),
      ownerUsername = COALESCE(excluded.ownerUsername, seller_stores.ownerUsername),
      ownerEmail = COALESCE(excluded.ownerEmail, seller_stores.ownerEmail),
      avatar = COALESCE(excluded.avatar, seller_stores.avatar),
      isVerified = excluded.isVerified,
      agreedTermsAt = COALESCE(excluded.agreedTermsAt, seller_stores.agreedTermsAt),
      termsVersion = COALESCE(excluded.termsVersion, seller_stores.termsVersion),
      level = COALESCE(excluded.level, seller_stores.level),
      rating = COALESCE(excluded.rating, seller_stores.rating),
      totalReviews = COALESCE(excluded.totalReviews, seller_stores.totalReviews),
      totalSales = COALESCE(excluded.totalSales, seller_stores.totalSales),
      status = COALESCE(excluded.status, seller_stores.status),
      fullNameLegal = COALESCE(excluded.fullNameLegal, seller_stores.fullNameLegal),
      identityType = COALESCE(excluded.identityType, seller_stores.identityType),
      identityLastDigits = COALESCE(excluded.identityLastDigits, seller_stores.identityLastDigits),
      identityPhotoUrl = COALESCE(excluded.identityPhotoUrl, seller_stores.identityPhotoUrl),
      socialLink = COALESCE(excluded.socialLink, seller_stores.socialLink),
      payoutMethodId = COALESCE(excluded.payoutMethodId, seller_stores.payoutMethodId),
      payoutMethodLabel = COALESCE(excluded.payoutMethodLabel, seller_stores.payoutMethodLabel),
      payoutAccountNumber = COALESCE(excluded.payoutAccountNumber, seller_stores.payoutAccountNumber),
      payoutAccountName = COALESCE(excluded.payoutAccountName, seller_stores.payoutAccountName),
      warrantyPolicy = COALESCE(excluded.warrantyPolicy, seller_stores.warrantyPolicy),
      antiFraudAgreementAt = COALESCE(excluded.antiFraudAgreementAt, seller_stores.antiFraudAgreementAt),
      rejectionReason = excluded.rejectionReason,
      reviewedAt = COALESCE(excluded.reviewedAt, seller_stores.reviewedAt),
      reviewedBy = COALESCE(excluded.reviewedBy, seller_stores.reviewedBy),
      salesType = COALESCE(excluded.salesType, seller_stores.salesType),
      displayName = COALESCE(excluded.displayName, seller_stores.displayName),
      backupContact = COALESCE(excluded.backupContact, seller_stores.backupContact),
      stockSource = COALESCE(excluded.stockSource, seller_stores.stockSource),
      experienceDesc = COALESCE(excluded.experienceDesc, seller_stores.experienceDesc),
      operatingHours = COALESCE(excluded.operatingHours, seller_stores.operatingHours),
      payoutBankBranch = COALESCE(excluded.payoutBankBranch, seller_stores.payoutBankBranch),
      policiesReadCount = COALESCE(excluded.policiesReadCount, seller_stores.policiesReadCount),
      digitalSignatureName = COALESCE(excluded.digitalSignatureName, seller_stores.digitalSignatureName),
      updatedAt = excluded.updatedAt
  `);

  stmt.run(
    id,
    merged.storeName || 'Toko Seller ChaizStore',
    merged.slug || null,
    merged.slogan || null,
    merged.phone || '',
    merged.mainCategory || 'custom',
    merged.salesType || merged.categoryLabel || 'Produk Digital',
    merged.city || '',
    merged.ownerName || 'Seller ChaizStore',
    merged.ownerUsername || '',
    (merged.ownerEmail || '').toLowerCase().trim(),
    s.avatar === '' ? '' : sanitizePhotoUrl(merged.avatar),
    resolvedVerified ? 1 : 0,
    merged.agreedTermsAt || now,
    merged.termsVersion || '2026.2',
    merged.level || 'Super Seller',
    Number(merged.rating) || 5.0,
    Number(merged.totalReviews) || 0,
    Number(merged.totalSales) || 0,
    resolvedStatus,
    merged.fullNameLegal || merged.ownerName || null,
    merged.identityType || 'KTP',
    merged.identityLastDigits || null,
    sanitizePhotoUrl(merged.identityPhotoUrl),
    merged.socialLink || null,
    merged.payoutMethodId || null,
    merged.payoutMethodLabel || null,
    merged.payoutAccountNumber || null,
    merged.payoutAccountName || null,
    merged.warrantyPolicy || null,
    merged.antiFraudAgreementAt || merged.agreedTermsAt || now,
    merged.rejectionReason || null,
    merged.reviewedAt || null,
    merged.reviewedBy || null,
    merged.salesType || merged.categoryLabel || null,
    merged.displayName || null,
    merged.backupContact || null,
    merged.stockSource || null,
    merged.experienceDesc || null,
    merged.operatingHours || null,
    merged.payoutBankBranch || null,
    Number(merged.policiesReadCount) || 0,
    merged.digitalSignatureName || null,
    merged.createdAt || now,
    merged.updatedAt || now
  );

  return getSellerStoreByIdOrEmail(id, merged.ownerEmail);
}

export function deleteSellerStore(id) {
  if (!id) return false;
  db.prepare('DELETE FROM seller_stores WHERE id = ?').run(String(id).trim());
  return true;
}

export function reviewSellerStoreInDb({
  storeId,
  action,
  reason = null,
  adminName = 'Admin ChaizStore'
}) {
  const existing = getSellerStoreByIdOrEmail(storeId, null);
  if (!existing) {
    return { success: false, error: 'Data pendaftaran toko seller tidak ditemukan.' };
  }

  const nowIso = new Date().toISOString();
  let nextStatus = 'rejected';
  let nextVerified = false;
  let nextReason = reason || 'Data verifikasi belum lengkap / belum sesuai ketentuan anti-penipuan.';

  if (action === 'approve' || action === 'reopen') {
    nextStatus = 'open';
    nextVerified = true;
    nextReason = '';
  } else if (action === 'suspend') {
    nextStatus = 'closed';
    nextVerified = true;
    nextReason = reason || 'Penjualan toko diblokir sementara / dalam peninjauan oleh Admin.';
  } else if (action === 'review_hold') {
    nextStatus = 'closed';
    nextVerified = true;
    nextReason = reason || 'Toko dan daftar produk sedang ditinjau oleh Admin.';
  }

  const updated = saveSellerStore({
    ...existing,
    status: nextStatus,
    isVerified: nextVerified,
    rejectionReason: nextReason,
    reviewedAt: nowIso,
    reviewedBy: adminName,
    updatedAt: nowIso
  });

  if (action === 'approve' || action === 'reopen') {
    const cleanOwnerEmail = String(updated?.ownerEmail || existing.ownerEmail || '').toLowerCase().trim();
    db.prepare(`
      UPDATE seller_products
      SET status = 'active', moderationNote = '', moderatedBy = '', moderatedAt = '', updatedAt = ?
      WHERE status = 'under_review'
        AND (sellerId = ? OR (? != '' AND LOWER(TRIM(COALESCE(sellerEmail, ''))) = ?))
    `).run(nowIso, updated?.id || existing.id, cleanOwnerEmail, cleanOwnerEmail);
  }

  return { success: true, store: updated };
}

export function paySellerSalaryInDb({
  sellerId,
  ownerEmail,
  amount,
  salaryNote = 'Pembayaran Gaji Seller Toko',
  adminName = 'Admin ChaizStore',
  depositId = null
}) {
  const numAmount = Math.floor(Number(amount) || 0);
  if (numAmount < 1) {
    return { success: false, error: 'Nominal gaji harus lebih dari Rp 0' };
  }

  const verifiedStore = getSellerStoreByIdOrEmail(sellerId, ownerEmail);
  if (!verifiedStore || (verifiedStore.status !== 'open' && verifiedStore.status !== 'closed')) {
    return {
      success: false,
      error: 'Akun ini belum disetujui sebagai Seller Toko aktif. Hanya akun Seller Toko terverifikasi yang dapat menerima gaji.'
    };
  }

  const targetEmail = (verifiedStore.ownerEmail || ownerEmail || '').toLowerCase().trim();
  const existingUser =
    getUserById(verifiedStore.id) ||
    (targetEmail
      ? db.prepare("SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1").get(targetEmail)
      : null);

  const prevBalance = Number(existingUser?.chaizMoney) || 0;
  const newBalance = prevBalance + numAmount;
  const nowIso = new Date().toISOString();

  const updatedUser = saveUser({
    ...(existingUser || {}),
    id: existingUser?.id || verifiedStore.id,
    name: existingUser?.name || verifiedStore.ownerName || verifiedStore.storeName,
    email: existingUser?.email || targetEmail || null,
    username: existingUser?.username || verifiedStore.ownerUsername || null,
    whatsapp: existingUser?.whatsapp || verifiedStore.phone || null,
    picture: existingUser?.picture || verifiedStore.avatar || null,
    chaizMoney: newBalance,
    lastActiveTime: nowIso,
    lastActivitySummary: `Menerima gaji Seller Toko (${verifiedStore.storeName}) Rp ${numAmount.toLocaleString('id-ID')}`
  });

  const depId = depositId || `DEP-GAJI-${Date.now().toString().slice(-6)}`;
  const savedDeposit = saveDeposit({
    id: depId,
    userId: updatedUser.id,
    userKey: updatedUser.id,
    userName: updatedUser.name || verifiedStore.ownerName || verifiedStore.storeName,
    userEmail: updatedUser.email || targetEmail,
    userPhone: updatedUser.whatsapp || verifiedStore.phone || '',
    userPicture: updatedUser.picture || verifiedStore.avatar || null,
    amount: numAmount,
    creditedAmount: numAmount,
    totalPaid: numAmount,
    taxAmount: 0,
    paymentMethod: 'Gaji Seller Toko',
    gateway: 'seller_salary',
    depositType: 'seller_salary',
    sellerStoreId: verifiedStore.id,
    sellerStoreName: verifiedStore.storeName,
    isGatewayPaid: true,
    paymentId: `GAJI-${verifiedStore.id}`,
    proofImage: null,
    proofUrl: 'SELLER_SALARY_PAYOUT',
    customerNote: `${salaryNote || 'Gaji Seller Toko'} • Toko: ${verifiedStore.storeName}`,
    adminNote: `Pembayaran gaji khusus Seller Toko "${verifiedStore.storeName}" oleh ${adminName}`,
    status: 'approved',
    approvedAt: nowIso,
    approvedBy: adminName,
    createdAt: nowIso,
    updatedAt: nowIso
  });

  return {
    success: true,
    store: verifiedStore,
    user: updatedUser,
    deposit: savedDeposit,
    previousBalance: prevBalance,
    newBalance
  };
}

export function deductSellerWalletInDb({
  sellerId,
  ownerEmail,
  amount,
  reason = 'Pengurangan saldo oleh Admin',
  adminName = 'Admin ChaizStore'
}) {
  const numAmount = Math.floor(Number(amount) || 0);
  if (numAmount < 1) {
    return { success: false, error: 'Nominal pengurangan saldo harus lebih dari Rp 0.' };
  }

  const verifiedStore = getSellerStoreByIdOrEmail(sellerId, ownerEmail);
  if (!verifiedStore || (verifiedStore.status !== 'open' && verifiedStore.status !== 'closed')) {
    return { success: false, error: 'Akun seller aktif tidak ditemukan.' };
  }

  const targetEmail = (verifiedStore.ownerEmail || ownerEmail || '').toLowerCase().trim();
  const existingUser =
    getUserById(verifiedStore.id) ||
    (targetEmail
      ? db.prepare("SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1").get(targetEmail)
      : null);

  const prevBalance = Number(existingUser?.chaizMoney) || 0;
  if (prevBalance < numAmount) {
    return {
      success: false,
      error: `Saldo Dompet seller hanya Rp ${prevBalance.toLocaleString('id-ID')}, tidak bisa dikurangi Rp ${numAmount.toLocaleString('id-ID')}.`
    };
  }

  const newBalance = prevBalance - numAmount;
  const nowIso = new Date().toISOString();

  const updatedUser = saveUser({
    ...(existingUser || {}),
    id: existingUser?.id || verifiedStore.id,
    name: existingUser?.name || verifiedStore.ownerName || verifiedStore.storeName,
    email: existingUser?.email || targetEmail || null,
    username: existingUser?.username || verifiedStore.ownerUsername || null,
    whatsapp: existingUser?.whatsapp || verifiedStore.phone || null,
    picture: existingUser?.picture || verifiedStore.avatar || null,
    chaizMoney: newBalance,
    lastActiveTime: nowIso,
    lastActivitySummary: `Saldo Dompet dikurangi Rp ${numAmount.toLocaleString('id-ID')} (${reason || 'Admin'})`
  });

  return {
    success: true,
    store: verifiedStore,
    user: updatedUser,
    previousBalance: prevBalance,
    newBalance,
    deductedAmount: numAmount,
    reason,
    adminName
  };
}

// ===================================================================
// SELLER WITHDRAWALS (PENCAIRAN UANG SELLER)
// ===================================================================

function formatWithdrawalRow(r) {
  if (!r) return null;
  return {
    ...r,
    amount: Number(r.amount) || 0
  };
}

export function getAllSellerWithdrawals() {
  const rows = db.prepare('SELECT * FROM seller_withdrawals ORDER BY createdAt DESC').all();
  return rows.map(formatWithdrawalRow);
}

export function getSellerWithdrawalsByUser(userIdOrEmail) {
  if (!userIdOrEmail) return [];
  const clean = String(userIdOrEmail).toLowerCase().trim();
  const rows = db.prepare(`
    SELECT * FROM seller_withdrawals
    WHERE sellerStoreId = ? OR userId = ? OR LOWER(TRIM(COALESCE(userEmail, ''))) = ?
    ORDER BY createdAt DESC
  `).all(String(userIdOrEmail).trim(), String(userIdOrEmail).trim(), clean);
  return rows.map(formatWithdrawalRow);
}

export function getSellerWithdrawalById(id) {
  if (!id) return null;
  const row = db.prepare('SELECT * FROM seller_withdrawals WHERE id = ? LIMIT 1').get(String(id).trim());
  return formatWithdrawalRow(row);
}

export function saveSellerWithdrawalRow(w) {
  if (!w || !w.sellerStoreId) return null;
  const now = new Date().toISOString();
  const id = w.id || `WD-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

  db.prepare(`
    INSERT INTO seller_withdrawals (
      id, sellerStoreId, sellerStoreName, userId, userEmail, userName,
      amount, methodId, methodLabel, destinationNumber, destinationName,
      note, status, rejectReason, processedBy, processedAt, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      rejectReason = excluded.rejectReason,
      processedBy = COALESCE(excluded.processedBy, seller_withdrawals.processedBy),
      processedAt = COALESCE(excluded.processedAt, seller_withdrawals.processedAt),
      note = COALESCE(excluded.note, seller_withdrawals.note),
      updatedAt = excluded.updatedAt
  `).run(
    id,
    w.sellerStoreId,
    w.sellerStoreName || 'Toko Seller',
    w.userId || w.sellerStoreId,
    (w.userEmail || '').toLowerCase().trim(),
    w.userName || 'Seller ChaizStore',
    Math.floor(Number(w.amount) || 0),
    w.methodId || 'ewallet_dana',
    w.methodLabel || 'DANA (E-Wallet)',
    w.destinationNumber || '',
    w.destinationName || '',
    w.note || '',
    w.status || 'pending',
    w.rejectReason || null,
    w.processedBy || null,
    w.processedAt || null,
    w.createdAt || now,
    w.updatedAt || now
  );

  return getSellerWithdrawalById(id);
}

export function createSellerWithdrawalInDb({
  id,
  sellerId,
  ownerEmail,
  amount,
  methodId,
  methodLabel,
  destinationNumber,
  destinationName,
  note = ''
}) {
  const numAmount = Math.floor(Number(amount) || 0);
  if (numAmount < 1000) {
    return { success: false, error: 'Minimal pencairan uang adalah Rp 1.000.' };
  }
  if (!destinationNumber || String(destinationNumber).trim().length < 5) {
    return { success: false, error: 'Nomor rekening / E-Wallet tujuan wajib diisi dengan benar.' };
  }

  const verifiedStore = getSellerStoreByIdOrEmail(sellerId, ownerEmail);
  if (!verifiedStore || (verifiedStore.status !== 'open' && verifiedStore.status !== 'closed')) {
    return { success: false, error: 'Hanya Seller Toko yang sudah disetujui Admin yang dapat mengajukan pencairan uang.' };
  }

  const targetEmail = (verifiedStore.ownerEmail || ownerEmail || '').toLowerCase().trim();
  const existingUser =
    getUserById(verifiedStore.id) ||
    (targetEmail
      ? db.prepare("SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1").get(targetEmail)
      : null);

  const currentBalance = Number(existingUser?.chaizMoney) || 0;
  const pendingRows = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS totalPending
    FROM seller_withdrawals
    WHERE sellerStoreId = ? AND status = 'pending'
  `).get(verifiedStore.id);
  const pendingSum = Number(pendingRows?.totalPending) || 0;
  const availableBalance = Math.max(0, currentBalance - pendingSum);

  if (availableBalance < numAmount) {
    return {
      success: false,
      error: `Saldo tersedia untuk ditarik hanya Rp ${availableBalance.toLocaleString('id-ID')} (Saldo Dompet: Rp ${currentBalance.toLocaleString('id-ID')}, Pending Pencairan: Rp ${pendingSum.toLocaleString('id-ID')}).`
    };
  }

  const saved = saveSellerWithdrawalRow({
    id,
    sellerStoreId: verifiedStore.id,
    sellerStoreName: verifiedStore.storeName,
    userId: existingUser?.id || verifiedStore.id,
    userEmail: existingUser?.email || targetEmail,
    userName: existingUser?.name || verifiedStore.ownerName || verifiedStore.storeName,
    amount: numAmount,
    methodId: methodId || verifiedStore.payoutMethodId || 'ewallet_dana',
    methodLabel: methodLabel || verifiedStore.payoutMethodLabel || 'DANA (E-Wallet)',
    destinationNumber: String(destinationNumber).trim(),
    destinationName: String(destinationName || verifiedStore.payoutAccountName || verifiedStore.ownerName || '').trim(),
    note: String(note || '').trim(),
    status: 'pending'
  });

  return {
    success: true,
    withdrawal: saved,
    store: verifiedStore,
    currentBalance,
    availableBalance: availableBalance - numAmount
  };
}

export function processSellerWithdrawalInDb({
  id,
  action,
  reason = '',
  adminName = 'Admin ChaizStore'
}) {
  const wd = getSellerWithdrawalById(id);
  if (!wd) {
    return { success: false, error: 'Data pengajuan pencairan uang tidak ditemukan.' };
  }
  if (wd.status !== 'pending') {
    return { success: false, error: `Pengajuan ini sudah berstatus "${wd.status}".` };
  }

  const nowIso = new Date().toISOString();
  if (action === 'reject') {
    const updated = saveSellerWithdrawalRow({
      ...wd,
      status: 'rejected',
      rejectReason: reason || 'Pengajuan pencairan ditolak Admin.',
      processedBy: adminName,
      processedAt: nowIso,
      updatedAt: nowIso
    });
    return { success: true, withdrawal: updated };
  }

  const targetEmail = (wd.userEmail || '').toLowerCase().trim();
  const existingUser =
    getUserById(wd.userId || wd.sellerStoreId) ||
    (targetEmail
      ? db.prepare("SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1").get(targetEmail)
      : null);

  const prevBalance = Number(existingUser?.chaizMoney) || 0;
  if (prevBalance < wd.amount) {
    return {
      success: false,
      error: `Saldo Dompet seller saat ini (Rp ${prevBalance.toLocaleString('id-ID')}) kurang dari nominal pencairan (Rp ${wd.amount.toLocaleString('id-ID')}).`
    };
  }

  const newBalance = prevBalance - wd.amount;
  const updatedUser = saveUser({
    ...(existingUser || {}),
    id: existingUser?.id || wd.userId || wd.sellerStoreId,
    name: existingUser?.name || wd.userName,
    email: existingUser?.email || targetEmail || null,
    chaizMoney: newBalance,
    lastActiveTime: nowIso,
    lastActivitySummary: `Pencairan Uang Seller Rp ${wd.amount.toLocaleString('id-ID')} via ${wd.methodLabel} dicairkan`
  });

  const updated = saveSellerWithdrawalRow({
    ...wd,
    status: 'approved',
    rejectReason: null,
    processedBy: adminName,
    processedAt: nowIso,
    updatedAt: nowIso
  });

  return {
    success: true,
    withdrawal: updated,
    user: updatedUser,
    previousBalance: prevBalance,
    newBalance
  };
}

// ===================================================================
// PRODUCT RATINGS & SELLER PROFILE AGGREGATION
// ===================================================================

export function getAllProductRatings() {
  const rows = db.prepare('SELECT * FROM product_ratings ORDER BY createdAt DESC').all();
  return rows.map((r) => ({
    ...r,
    stars: Math.max(1, Math.min(5, Number(r.stars) || 5))
  }));
}

export function saveProductRating(r) {
  if (!r || !r.productId) return { rating: null, updatedStore: null };
  const now = new Date().toISOString();
  const id = r.id || (r.orderId ? `pr_order_${r.orderId}` : `pr_${Date.now()}_${Math.floor(Math.random() * 10000)}`);
  const stars = Math.max(1, Math.min(5, Math.round(Number(r.stars) || 5)));

  // Rating bersifat permanen dan tidak akan dihapus/ditimpa ulang jika orderId atau id sudah pernah dinilai
  if (r.orderId) {
    const existingByOrder = db
      .prepare('SELECT * FROM product_ratings WHERE orderId = ? OR id = ? LIMIT 1')
      .get(String(r.orderId), id);
    if (existingByOrder) {
      const storeObj = r.sellerId ? getSellerStoreByIdOrEmail(String(r.sellerId), null) : null;
      return { rating: existingByOrder, updatedStore: storeObj, alreadyExists: true };
    }
  }

  db.prepare(`
    INSERT INTO product_ratings (
      id, productId, productName, sellerId, sellerStoreName, orderId,
      userId, userName, userEmail, stars, comment, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `).run(
    id,
    String(r.productId),
    r.productName || 'Produk ChaizStore',
    r.sellerId || null,
    r.sellerStoreName || null,
    r.orderId || null,
    r.userId || null,
    r.userName || 'Pelanggan ChaizStore',
    r.userEmail ? String(r.userEmail).toLowerCase().trim() : null,
    stars,
    String(r.comment || '').trim(),
    r.createdAt || now,
    now
  );

  const savedRating = db.prepare('SELECT * FROM product_ratings WHERE id = ?').get(id);
  let updatedStore = null;

  if (r.sellerId) {
    const sellerRatings = db
      .prepare('SELECT stars FROM product_ratings WHERE sellerId = ?')
      .all(String(r.sellerId));
    if (sellerRatings.length > 0) {
      const totalReviews = sellerRatings.length;
      const sum = sellerRatings.reduce((acc, row) => acc + (Number(row.stars) || 5), 0);
      const avg = Math.round((sum / totalReviews) * 10) / 10;
      db.prepare(`
        UPDATE seller_stores
        SET rating = ?, totalReviews = ?, updatedAt = ?
        WHERE id = ?
      `).run(avg, totalReviews, now, String(r.sellerId));
      updatedStore = getSellerStoreByIdOrEmail(String(r.sellerId), null);
    }
  }

  return { rating: savedRating, updatedStore };
}

// ===================================================================
// GOOGLE DRIVE BRIDGE SETTINGS & SELLER PRODUCTS SQLITE STORAGE
// ===================================================================

export function getGdriveSettings() {
  const rows = db.prepare('SELECT key, value, updatedAt FROM app_settings WHERE key LIKE ?').all('gdrive%');
  const map = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  const envUrl = String(process.env.GDRIVE_WEBAPP_URL || '').trim();
  const envSecret = String(process.env.GDRIVE_WEBAPP_SECRET || '').trim();
  const envTargetEmail = String(process.env.GDRIVE_TARGET_EMAIL || '').toLowerCase().trim();
  const webAppUrl = envUrl || String(map.gdriveWebAppUrl || '').trim();
  const secret = envSecret || String(map.gdriveSecret || 'chaizstore-gdrive-bridge-2026').trim();
  const targetEmail = envTargetEmail || String(map.gdriveTargetEmail || 'chaizstore51@gmail.com').toLowerCase().trim();

  return {
    webAppUrl,
    secret,
    targetEmail,
    isFromEnv: Boolean(envUrl),
    configured: Boolean(webAppUrl),
    lastTestedAt: map.gdriveLastTestedAt || '',
    lastStatus: webAppUrl ? (map.gdriveLastStatus || 'configured') : 'unconfigured',
    lastFolderName: map.gdriveLastFolderName || '',
    lastOwnerEmail: map.gdriveLastOwnerEmail || '',
    lastError: map.gdriveLastError || ''
  };
}

export function getPublicGdriveSettings() {
  const full = getGdriveSettings();
  return {
    webAppUrl: full.webAppUrl,
    secret: full.secret,
    targetEmail: full.targetEmail,
    isFromEnv: full.isFromEnv,
    configured: full.configured,
    lastTestedAt: full.lastTestedAt,
    lastStatus: full.lastStatus,
    lastFolderName: full.lastFolderName,
    lastOwnerEmail: full.lastOwnerEmail,
    lastError: full.lastError
  };
}

export function saveGdriveSettings(updates = {}) {
  const nowIso = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO app_settings (key, value, updatedAt)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updatedAt = excluded.updatedAt
  `);

  const allowedMap = {
    webAppUrl: 'gdriveWebAppUrl',
    secret: 'gdriveSecret',
    targetEmail: 'gdriveTargetEmail',
    lastTestedAt: 'gdriveLastTestedAt',
    lastStatus: 'gdriveLastStatus',
    lastFolderName: 'gdriveLastFolderName',
    lastOwnerEmail: 'gdriveLastOwnerEmail',
    lastError: 'gdriveLastError'
  };

  for (const [prop, dbKey] of Object.entries(allowedMap)) {
    if (updates[prop] !== undefined) {
      upsert.run(dbKey, String(updates[prop] ?? '').trim(), nowIso);
    }
  }
  return getPublicGdriveSettings();
}

function formatSellerProductRow(row) {
  if (!row) return null;
  let credentials = { accountUser: '', accountPass: '', accountNote: '' };
  let stockItems = [];
  try {
    if (row.credentialsJson) {
      credentials = { ...credentials, ...JSON.parse(row.credentialsJson) };
    }
  } catch {}
  try {
    if (row.stockItemsJson) {
      const parsed = JSON.parse(row.stockItemsJson);
      if (Array.isArray(parsed)) stockItems = parsed;
    }
  } catch {}
  const cat = row.category || 'akun_premium';
  const rawMode = row.deliveryMode || (cat === 'joki' ? 'joki_chat' : 'manual');
  return {
    id: row.id,
    sellerId: row.sellerId,
    sellerStoreName: row.sellerStoreName || 'Toko Chaiz',
    sellerName: row.sellerName || 'Penjual',
    sellerEmail: row.sellerEmail || '',
    name: row.name,
    category: cat,
    categoryLabel: row.categoryLabel || 'Akun Premium',
    deliveryMode: cat === 'joki' ? 'joki_chat' : rawMode,
    price: Number(row.price) || 0,
    originalPrice: Number(row.originalPrice) || Math.round((Number(row.price) || 0) * 1.25),
    stock: Number(row.stock) || 0,
    description: row.description || '',
    credentials,
    stockItems,
    jokiNote: row.jokiNote || '',
    badge: row.badge || 'Garansi Toko',
    imageUrl: row.imageUrl || '',
    driveFileId: row.driveFileId || '',
    status: row.status || 'active',
    moderationNote: row.moderationNote || '',
    moderatedBy: row.moderatedBy || '',
    moderatedAt: row.moderatedAt || '',
    salesCount: Number(row.salesCount) || 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export function getAllSellerProducts() {
  const rows = db.prepare('SELECT * FROM seller_products ORDER BY createdAt DESC').all();
  return rows.map(formatSellerProductRow);
}

export function getSellerProductById(id) {
  if (!id) return null;
  const row = db.prepare('SELECT * FROM seller_products WHERE id = ? LIMIT 1').get(String(id));
  return formatSellerProductRow(row);
}

function sanitizeProductImageUrlForDb(rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return '';
  // Jangan simpan raw data:image/ base64 ke database SQLite agar database tetap ringan
  if (val.startsWith('data:image/')) return '';
  return val;
}

export function saveSellerProductInDb(product) {
  if (!product || !product.name || !product.sellerId) return null;
  const now = new Date().toISOString();
  const id = String(product.id || `dagangan_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`);
  const existing = getSellerProductById(id);

  const credentialsJson = JSON.stringify({
    accountUser: String(product.credentials?.accountUser || existing?.credentials?.accountUser || ''),
    accountPass: String(product.credentials?.accountPass || existing?.credentials?.accountPass || ''),
    accountNote: String(product.credentials?.accountNote || existing?.credentials?.accountNote || '')
  });

  const resolvedCategory = String(product.category || existing?.category || 'akun_premium');
  const resolvedDeliveryMode =
    resolvedCategory === 'joki'
      ? 'joki_chat'
      : String(product.deliveryMode || existing?.deliveryMode || 'manual');
  const stockItemsArray = Array.isArray(product.stockItems)
    ? product.stockItems
    : Array.isArray(existing?.stockItems)
    ? existing.stockItems
    : [];
  const stockItemsJson = JSON.stringify(stockItemsArray);
  const jokiNote = String(product.jokiNote ?? existing?.jokiNote ?? '').trim();

  const cleanImageUrl = sanitizeProductImageUrlForDb(
    product.imageUrl !== undefined ? product.imageUrl : existing?.imageUrl
  );
  const cleanDriveFileId = String(
    product.driveFileId !== undefined ? product.driveFileId : existing?.driveFileId || ''
  ).trim();
  const priceNum = Number(product.price ?? existing?.price ?? 0) || 0;
  const origNum = Number(product.originalPrice ?? existing?.originalPrice ?? Math.round(priceNum * 1.25)) || 0;

  db.prepare(`
    INSERT INTO seller_products (
      id, sellerId, sellerStoreName, sellerName, sellerEmail,
      name, category, categoryLabel, deliveryMode, price, originalPrice, stock,
      description, credentialsJson, stockItemsJson, jokiNote, badge, imageUrl, driveFileId,
      status, moderationNote, moderatedBy, moderatedAt, salesCount, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      sellerStoreName = COALESCE(excluded.sellerStoreName, seller_products.sellerStoreName),
      sellerName = COALESCE(excluded.sellerName, seller_products.sellerName),
      sellerEmail = COALESCE(excluded.sellerEmail, seller_products.sellerEmail),
      name = excluded.name,
      category = excluded.category,
      categoryLabel = excluded.categoryLabel,
      deliveryMode = excluded.deliveryMode,
      price = excluded.price,
      originalPrice = excluded.originalPrice,
      stock = excluded.stock,
      description = excluded.description,
      credentialsJson = excluded.credentialsJson,
      stockItemsJson = excluded.stockItemsJson,
      jokiNote = excluded.jokiNote,
      badge = excluded.badge,
      imageUrl = excluded.imageUrl,
      driveFileId = excluded.driveFileId,
      status = excluded.status,
      moderationNote = excluded.moderationNote,
      moderatedBy = excluded.moderatedBy,
      moderatedAt = excluded.moderatedAt,
      salesCount = excluded.salesCount,
      updatedAt = excluded.updatedAt
  `).run(
    id,
    String(product.sellerId),
    String(product.sellerStoreName || existing?.sellerStoreName || 'Toko Chaiz'),
    String(product.sellerName || existing?.sellerName || 'Penjual'),
    String(product.sellerEmail || existing?.sellerEmail || ''),
    String(product.name).trim(),
    resolvedCategory,
    String(product.categoryLabel || existing?.categoryLabel || 'Akun Premium'),
    resolvedDeliveryMode,
    priceNum,
    origNum,
    Math.max(0, Number(product.stock ?? existing?.stock ?? 1) || 0),
    String(product.description ?? existing?.description ?? '').trim(),
    credentialsJson,
    stockItemsJson,
    jokiNote,
    String(product.badge || existing?.badge || 'Garansi Toko'),
    cleanImageUrl,
    cleanDriveFileId,
    String(product.status || existing?.status || 'active'),
    String(product.moderationNote ?? existing?.moderationNote ?? '').trim(),
    String(product.moderatedBy ?? existing?.moderatedBy ?? '').trim(),
    String(product.moderatedAt ?? existing?.moderatedAt ?? '').trim(),
    Number(product.salesCount ?? existing?.salesCount ?? 0) || 0,
    product.createdAt || existing?.createdAt || now,
    now
  );

  return getSellerProductById(id);
}

export function updateSellerProductInDb(id, partial = {}, { isAdminAction = false } = {}) {
  const existing = getSellerProductById(id);
  if (!existing) return null;
  const existingModerated = existing.status === 'blocked' || existing.status === 'under_review';
  const resolvedPartialStatus =
    existingModerated && !isAdminAction ? existing.status : (partial.status ?? existing.status);
  return saveSellerProductInDb({
    ...existing,
    ...partial,
    status: resolvedPartialStatus,
    id: existing.id,
    sellerId: existing.sellerId,
    credentials: partial.credentials ? { ...existing.credentials, ...partial.credentials } : existing.credentials
  });
}

export function moderateSellerProductInDb(id, { action = 'review', note = '', adminName = 'Admin ChaizStore' } = {}) {
  const existing = getSellerProductById(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  let nextStatus = 'under_review';
  let defaultNote = 'Produk sedang ditinjau sementara oleh Admin.';
  if (action === 'block' || action === 'blocked') {
    nextStatus = 'blocked';
    defaultNote = 'Penjualan produk diblokir sementara oleh Admin.';
  } else if (action === 'activate' || action === 'active' || action === 'approve') {
    nextStatus = 'active';
    defaultNote = '';
  }

  return saveSellerProductInDb({
    ...existing,
    status: nextStatus,
    moderationNote: nextStatus === 'active' ? '' : String(note || '').trim() || defaultNote,
    moderatedBy: nextStatus === 'active' ? '' : String(adminName || 'Admin ChaizStore'),
    moderatedAt: nextStatus === 'active' ? '' : now
  });
}

export function deleteSellerProductInDb(id) {
  if (!id) return null;
  const existing = getSellerProductById(id);
  db.prepare('DELETE FROM seller_products WHERE id = ?').run(String(id));
  return existing;
}

// ===================================================================
// PASSWORD RESET REQUESTS (LUPA PASSWORD -> ADMIN RESET 123456)
// ===================================================================

function formatPasswordResetRow(row) {
  if (!row) return null;
  return {
    ...row,
    noticeSeen: Boolean(row.noticeSeen)
  };
}

export function hashPasswordCompatible(plainPassword, salt = crypto.randomBytes(16).toString('hex')) {
  const passwordHash = crypto
    .createHash('sha256')
    .update(`${salt}:${String(plainPassword)}`, 'utf8')
    .digest('hex');
  return { passwordSalt: salt, passwordHash };
}

export function getAllPasswordResetRequests() {
  const rows = db.prepare('SELECT * FROM password_reset_requests ORDER BY createdAt DESC').all();
  return rows.map(formatPasswordResetRow);
}

export function getPasswordResetRequestById(id) {
  if (!id) return null;
  const row = db.prepare('SELECT * FROM password_reset_requests WHERE id = ?').get(String(id));
  return formatPasswordResetRow(row);
}

export function getActivePasswordResetForUser({ userId = '', email = '', username = '' } = {}) {
  const cleanId = String(userId || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanHandle = String(username || '').trim().replace(/^@+/, '').toLowerCase();
  const rows = db
    .prepare(
      `SELECT id, userId, userEmail, accountName, username, usernameLower, storeId, storeName,
              status, tempPassword, resetBy, resetAt, completedAt, noticeSeen, note, createdAt, updatedAt
       FROM password_reset_requests
       WHERE status = 'reset_done' AND COALESCE(noticeSeen, 0) = 0
       ORDER BY resetAt DESC, updatedAt DESC`
    )
    .all();

  const match = rows.find((r) => {
    if (cleanId && r.userId && r.userId === cleanId) return true;
    if (cleanEmail && r.userEmail && String(r.userEmail).toLowerCase().trim() === cleanEmail) return true;
    if (cleanHandle && r.usernameLower && String(r.usernameLower).toLowerCase().trim() === cleanHandle) return true;
    return false;
  });
  return formatPasswordResetRow(match || null);
}

function findUserAndStoreForReset({ userId = '', username = '', userEmail = '' } = {}) {
  const cleanId = String(userId || '').trim();
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  const cleanHandle = String(username || '').trim().replace(/^@+/, '').toLowerCase();

  let matchedUser = null;
  if (cleanId) {
    matchedUser = getUserById(cleanId);
  }
  if (!matchedUser && cleanHandle) {
    const byHandle = db
      .prepare(`SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(usernameLower, username, ''))) = ? LIMIT 1`)
      .get(cleanHandle);
    if (byHandle) matchedUser = formatUserRow(byHandle);
  }
  if (!matchedUser && cleanEmail) {
    const byEmail = db
      .prepare(`SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1`)
      .get(cleanEmail);
    if (byEmail) matchedUser = formatUserRow(byEmail);
  }

  let matchedStore = null;
  const targetUserId = matchedUser?.id || cleanId;
  const targetEmail = (matchedUser?.email || cleanEmail || '').toLowerCase().trim();
  if (targetUserId) {
    matchedStore = db.prepare('SELECT id, storeName, ownerEmail, ownerName FROM seller_stores WHERE id = ? LIMIT 1').get(targetUserId) || null;
  }
  if (!matchedStore && targetEmail) {
    matchedStore =
      db.prepare(`SELECT id, storeName, ownerEmail, ownerName FROM seller_stores WHERE LOWER(TRIM(COALESCE(ownerEmail, ''))) = ? LIMIT 1`).get(targetEmail) ||
      null;
  }

  return { matchedUser, matchedStore };
}

export function createPasswordResetRequestInDb({
  id,
  userId = '',
  userEmail = '',
  accountName,
  username,
  lastRememberedPassword = '',
  storeId = '',
  storeName = '',
  note = ''
}) {
  const cleanUsername = String(username || '').trim().replace(/^@+/, '');
  const cleanLower = cleanUsername.toLowerCase();
  const cleanName = String(accountName || '').trim() || cleanUsername || 'Pengguna';
  if (!cleanUsername || cleanUsername.length < 3) {
    return { success: false, error: 'Username minimal 3 karakter.' };
  }

  const { matchedUser, matchedStore } = findUserAndStoreForReset({ userId, username: cleanLower, userEmail });
  const now = new Date().toISOString();
  const reqId = id || `pwr_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  db.prepare(`
    INSERT INTO password_reset_requests (
      id, userId, userEmail, accountName, username, usernameLower,
      lastRememberedPassword, storeId, storeName,
      status, tempPassword, resetBy, resetAt, completedAt, noticeSeen, note,
      createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, NULL, 0, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      accountName = excluded.accountName,
      username = excluded.username,
      usernameLower = excluded.usernameLower,
      lastRememberedPassword = excluded.lastRememberedPassword,
      updatedAt = excluded.updatedAt
  `).run(
    reqId,
    matchedUser?.id || userId || null,
    matchedUser?.email || userEmail || matchedStore?.ownerEmail || null,
    cleanName,
    cleanUsername,
    cleanLower,
    String(lastRememberedPassword || '').trim(),
    matchedStore?.id || storeId || null,
    matchedStore?.storeName || storeName || null,
    String(note || '').trim() || null,
    now,
    now
  );

  return { success: true, request: getPasswordResetRequestById(reqId) };
}

export function executeAdminPasswordResetInDb({
  requestId = '',
  userId = '',
  username = '',
  userEmail = '',
  accountName = '',
  tempPassword = '123456',
  adminName = 'Admin ChaizStore'
}) {
  const cleanTemp = String(tempPassword || '123456').trim() || '123456';
  const existingReq = requestId ? getPasswordResetRequestById(requestId) : null;

  const lookupUsername = username || existingReq?.username || '';
  const lookupUserId = userId || existingReq?.userId || '';
  const lookupEmail = userEmail || existingReq?.userEmail || '';
  const { matchedUser, matchedStore } = findUserAndStoreForReset({
    userId: lookupUserId,
    username: lookupUsername,
    userEmail: lookupEmail
  });

  const cleanHandle = String(lookupUsername || matchedUser?.username || '').trim().replace(/^@+/, '');
  const cleanHandleLower = cleanHandle.toLowerCase();
  if (!matchedUser && !cleanHandleLower && !lookupUserId && !lookupEmail) {
    return { success: false, error: 'Akun atau username target tidak ditemukan.' };
  }

  const targetId = matchedUser?.id || lookupUserId || (cleanHandleLower ? `usr_${cleanHandleLower}` : `usr_${Date.now()}`);
  const finalUsername = matchedUser?.username || cleanHandle || cleanHandleLower || `user_${targetId.slice(-5)}`;
  const finalUsernameLower = finalUsername.toLowerCase();
  const { passwordSalt, passwordHash } = hashPasswordCompatible(cleanTemp);
  const now = new Date().toISOString();

  const updatedUser = saveUser({
    ...(matchedUser || {}),
    id: targetId,
    name: matchedUser?.name || accountName || existingReq?.accountName || matchedStore?.ownerName || finalUsername,
    email: matchedUser?.email || lookupEmail || matchedStore?.ownerEmail || `${finalUsernameLower}@chaizstore.id`,
    username: finalUsername,
    usernameLower: finalUsernameLower,
    usernameVerified: true,
    passwordSalt,
    passwordHash,
    passwordUpdatedAt: now,
    mustChangePassword: true,
    passwordResetAt: now
  });

  const finalReqId = existingReq?.id || `pwr_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  db.prepare(`
    INSERT INTO password_reset_requests (
      id, userId, userEmail, accountName, username, usernameLower,
      lastRememberedPassword, storeId, storeName,
      status, tempPassword, resetBy, resetAt, completedAt, noticeSeen, note,
      createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'reset_done', ?, ?, ?, NULL, 0, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      userId = COALESCE(excluded.userId, password_reset_requests.userId),
      userEmail = COALESCE(excluded.userEmail, password_reset_requests.userEmail),
      username = COALESCE(excluded.username, password_reset_requests.username),
      usernameLower = COALESCE(excluded.usernameLower, password_reset_requests.usernameLower),
      storeId = COALESCE(excluded.storeId, password_reset_requests.storeId),
      storeName = COALESCE(excluded.storeName, password_reset_requests.storeName),
      status = 'reset_done',
      tempPassword = excluded.tempPassword,
      resetBy = excluded.resetBy,
      resetAt = excluded.resetAt,
      noticeSeen = 0,
      note = COALESCE(excluded.note, password_reset_requests.note),
      updatedAt = excluded.updatedAt
  `).run(
    finalReqId,
    updatedUser.id,
    updatedUser.email || null,
    existingReq?.accountName || updatedUser.name || finalUsername,
    finalUsername,
    finalUsernameLower,
    existingReq?.lastRememberedPassword || '-',
    matchedStore?.id || existingReq?.storeId || null,
    matchedStore?.storeName || existingReq?.storeName || null,
    cleanTemp,
    adminName,
    now,
    existingReq ? null : 'Reset langsung oleh Admin dari menu Seller Toko',
    existingReq?.createdAt || now,
    now
  );

  // Also clear noticeSeen on older reset_done requests for same user so only latest prompt stays active cleanly
  db.prepare(`
    UPDATE password_reset_requests
    SET noticeSeen = 1, updatedAt = ?
    WHERE id != ? AND status = 'reset_done'
      AND (userId = ? OR LOWER(TRIM(COALESCE(usernameLower, ''))) = ?)
  `).run(now, finalReqId, updatedUser.id, finalUsernameLower);

  return {
    success: true,
    tempPassword: cleanTemp,
    request: getPasswordResetRequestById(finalReqId),
    user: updatedUser
  };
}

export function acknowledgePasswordResetNoticeInDb({ id = '', userId = '', username = '', markCompleted = false } = {}) {
  const now = new Date().toISOString();
  const cleanHandle = String(username || '').trim().replace(/^@+/, '').toLowerCase();

  if (id) {
    if (markCompleted) {
      db.prepare(`
        UPDATE password_reset_requests
        SET status = 'completed', noticeSeen = 1, completedAt = ?, updatedAt = ?
        WHERE id = ?
      `).run(now, now, String(id));
    } else {
      db.prepare(`
        UPDATE password_reset_requests
        SET noticeSeen = 1, updatedAt = ?
        WHERE id = ?
      `).run(now, String(id));
    }
  }

  if (userId || cleanHandle) {
    if (markCompleted) {
      db.prepare(`
        UPDATE password_reset_requests
        SET status = 'completed', noticeSeen = 1, completedAt = COALESCE(completedAt, ?), updatedAt = ?
        WHERE status = 'reset_done'
          AND ((? != '' AND userId = ?) OR (? != '' AND LOWER(TRIM(COALESCE(usernameLower, ''))) = ?))
      `).run(now, now, userId || '', userId || '', cleanHandle, cleanHandle);
    }
  }

  return true;
}

export function rejectPasswordResetRequestInDb({ id, reason = 'Data verifikasi belum cocok.', adminName = 'Admin ChaizStore' }) {
  if (!id) return null;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE password_reset_requests
    SET status = 'rejected', resetBy = ?, note = ?, noticeSeen = 1, updatedAt = ?
    WHERE id = ?
  `).run(adminName, String(reason || '').trim(), now, String(id));
  return getPasswordResetRequestById(id);
}

// ===================================================================
// AUTOMATIC SELLER WALLET SETTLEMENT ON VERIFIED PAYMENT SCAN
// ===================================================================

export function settleSellerOrderEarningsInDb(trxIdOrObj) {
  const trxId = typeof trxIdOrObj === 'string' ? trxIdOrObj : trxIdOrObj?.id;
  if (!trxId) return { settled: false, reason: 'Transaction ID required' };

  const trx = getTransactionById(trxId);
  if (!trx) return { settled: false, reason: 'Transaction not found' };
  if (!trx.sellerId) return { settled: false, reason: 'Not a seller order' };
  if (trx.status === 'rejected') return { settled: false, reason: 'Order rejected' };
  if (trx.sellerSettled) return { settled: false, reason: 'Already settled' };

  const isPaid =
    Boolean(trx.isGatewayPaid) ||
    String(trx.paymentStatus || '').toLowerCase().includes('lunas') ||
    trx.status === 'completed';
  if (!isPaid) {
    return { settled: false, reason: 'Payment not settled yet' };
  }

  const payout = Math.round(
    Number(trx.sellerPayoutAmount || (Number(trx.price || 0) * (Number(trx.qty) || 1))) || 0
  );
  if (payout <= 0) return { settled: false, reason: 'Zero payout' };

  const nowIso = new Date().toISOString();
  const depId = `SALE-${trx.id}`;

  // Atomic claim so repeated calls / network retries NEVER double-credit seller wallet
  const claim = db
    .prepare(
      `UPDATE transactions
       SET sellerSettled = 1,
           sellerSettledAt = ?,
           sellerSettlementDepositId = ?,
           updatedAt = ?
       WHERE id = ? AND COALESCE(sellerSettled, 0) = 0`
    )
    .run(nowIso, depId, nowIso, trx.id);

  if (Number(claim?.changes || 0) === 0) {
    return { settled: false, reason: 'Already claimed concurrently' };
  }

  const store = getSellerStoreByIdOrEmail(trx.sellerId, '') || null;
  const targetEmail = (store?.ownerEmail || '').toLowerCase().trim();
  const existingUser =
    getUserById(trx.sellerId) ||
    (store?.id ? getUserById(store.id) : null) ||
    (targetEmail
      ? formatUserRow(
          db.prepare("SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1").get(targetEmail)
        )
      : null);

  const prevBalance = Number(existingUser?.chaizMoney) || 0;
  const newBalance = prevBalance + payout;

  const updatedSellerUser = saveUser({
    ...(existingUser || {}),
    id: existingUser?.id || store?.id || trx.sellerId,
    name: existingUser?.name || store?.ownerName || trx.sellerStoreName || 'Seller ChaizStore',
    email: existingUser?.email || targetEmail || null,
    username: existingUser?.username || store?.ownerUsername || null,
    whatsapp: existingUser?.whatsapp || store?.phone || null,
    picture: existingUser?.picture || store?.avatar || null,
    chaizMoney: newBalance,
    lastActiveTime: nowIso,
    lastActivitySummary: `Penjualan Lunas (${trx.productName}) +Rp ${payout.toLocaleString('id-ID')} masuk ke Dompet`
  });

  const savedDeposit = saveDeposit({
    id: depId,
    userId: updatedSellerUser.id,
    userKey: updatedSellerUser.id,
    userName: updatedSellerUser.name,
    userEmail: updatedSellerUser.email || targetEmail || '-',
    userPhone: updatedSellerUser.whatsapp || '',
    userPicture: updatedSellerUser.picture || null,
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
    proofImage: null,
    proofUrl: 'SELLER_SALE_SETTLED',
    customerNote: `Penjualan #${trx.id}: ${trx.productName} (${trx.qty}x) • Pembeli: ${trx.customerName || 'Pelanggan'}`,
    adminNote: `Dana penjualan masuk otomatis 100% ke Dompet Seller Rp ${payout.toLocaleString('id-ID')}.`,
    status: 'approved',
    approvedAt: nowIso,
    approvedBy: 'Sistem Auto-Settlement ChaizStore',
    createdAt: nowIso,
    updatedAt: nowIso
  });

  return {
    settled: true,
    amount: payout,
    previousBalance: prevBalance,
    newBalance,
    sellerUser: updatedSellerUser,
    deposit: savedDeposit,
    transaction: getTransactionById(trx.id)
  };
}

// ===================================================================
// SELLER INCOMING ORDERS & ATOMIC MANUAL / INSTANT PROCESSING
// ===================================================================

export function getTransactionsBySeller(sellerId, storeName = '') {
  const cleanId = String(sellerId || '').trim();
  const cleanStore = String(storeName || '').trim().toLowerCase();
  if (!cleanId && !cleanStore) return [];

  const all = db
    .prepare('SELECT * FROM transactions WHERE sellerId IS NOT NULL OR sellerStoreName IS NOT NULL ORDER BY createdAt DESC')
    .all()
    .map(formatTrxRow);

  const matchedStoreIds = new Set();
  if (cleanId) matchedStoreIds.add(cleanId);
  try {
    const stores = getAllSellerStores();
    stores.forEach((st) => {
      if (!st) return;
      if (cleanId && (st.id === cleanId || st.userId === cleanId || st.ownerEmail === cleanId)) {
        matchedStoreIds.add(st.id);
        if (st.userId) matchedStoreIds.add(st.userId);
      } else if (cleanStore && String(st.storeName || '').trim().toLowerCase() === cleanStore) {
        matchedStoreIds.add(st.id);
      }
    });
  } catch (_) {}

  return all.filter((trx) => {
    if (!trx) return false;
    if (trx.sellerId && matchedStoreIds.has(String(trx.sellerId).trim())) return true;
    if (cleanStore && String(trx.sellerStoreName || '').trim().toLowerCase() === cleanStore) return true;
    return false;
  });
}

export function processSellerOrderInDb({
  orderId,
  sellerId,
  mode = 'manual',
  credentials = {},
  sellerNote = '',
  rejectReason = '',
  adminProofUrl = null
} = {}) {
  if (!orderId || !sellerId) {
    return { success: false, error: 'Order ID dan Seller ID wajib diisi.' };
  }

  const trx = getTransactionById(orderId);
  if (!trx) {
    return { success: false, error: 'Pesanan tidak ditemukan.' };
  }

  const cleanSellerId = String(sellerId).trim();
  const store = getSellerStoreByIdOrEmail(cleanSellerId, '') || null;
  const ownsOrder =
    String(trx.sellerId || '').trim() === cleanSellerId ||
    (store?.id && String(trx.sellerId || '').trim() === String(store.id).trim()) ||
    (store?.storeName &&
      String(trx.sellerStoreName || '').trim().toLowerCase() === String(store.storeName).trim().toLowerCase());

  if (!ownsOrder) {
    return { success: false, error: 'Anda tidak memiliki akses untuk memproses pesanan toko lain.' };
  }

  const nowIso = new Date().toISOString();
  const storeLabel = store?.storeName || trx.sellerStoreName || 'Seller ChaizStore';

  if (mode === 'reject') {
    const cleanReason = String(rejectReason || 'Pesanan tidak dapat diproses oleh penjual').trim();
    const updatedTrx = updateTransaction(orderId, {
      status: 'rejected',
      rejectReason: cleanReason,
      rejectedAt: nowIso,
      processedBy: storeLabel,
      isRead: false
    });
    return { success: true, mode: 'reject', transaction: updatedTrx, updatedProduct: null };
  }

  const matchedProduct = trx.productId ? getSellerProductById(trx.productId) : null;
  const orderQty = Math.max(1, Number(trx.qty) || 1);
  let nextCredentials = {};
  let updatedProduct = null;
  let deliveryMethod = 'seller_manual';

  if (mode === 'instant') {
    if (!matchedProduct) {
      return {
        success: false,
        code: 'PRODUCT_NOT_FOUND',
        error: 'Produk terkait tidak ditemukan di gudang seller. Silakan gunakan Proses Manual.'
      };
    }

    const currentItems = Array.isArray(matchedProduct.stockItems) ? matchedProduct.stockItems : [];
    if (currentItems.length === 0) {
      return {
        success: false,
        code: 'NO_STOCK_ITEM',
        error: 'Stok kredensial instan kosong! Silakan Restock dulu di menu Kelola Dagangan atau kirim lewat Proses Manual.'
      };
    }

    const popped = currentItems[0];
    const remainingItems = currentItems.slice(1);
    const normCat = String(matchedProduct.category || '').toLowerCase();

    if (normCat.includes('top')) {
      nextCredentials = {
        account: popped.redeemCode || '',
        code: popped.redeemCode || '',
        password: '',
        profile: '',
        pin: '',
        username: '',
        note: popped.note || ''
      };
    } else {
      nextCredentials = {
        account: popped.accountName || popped.account || popped.email || '',
        password: popped.password || '',
        profile: popped.profile || '',
        pin: popped.pin || '',
        username: popped.username || popped.accountName || '',
        code: popped.redeemCode || '',
        note: popped.note || ''
      };
    }

    const nextMirroredCreds = remainingItems[0]
      ? normCat.includes('top')
        ? { accountUser: remainingItems[0].redeemCode || '', accountPass: '', accountNote: remainingItems[0].note || '' }
        : {
            accountUser: remainingItems[0].accountName || remainingItems[0].profile || '',
            accountPass: remainingItems[0].password || remainingItems[0].pin || '',
            accountNote: [
              remainingItems[0].profile ? `Profile: ${remainingItems[0].profile}` : '',
              remainingItems[0].pin ? `PIN: ${remainingItems[0].pin}` : ''
            ]
              .filter(Boolean)
              .join(' • ')
          }
      : { accountUser: '', accountPass: '', accountNote: '' };

    const nextStock =
      remainingItems.length > 0 || normCat.includes('akun')
        ? remainingItems.length
        : Math.max(0, (Number(matchedProduct.stock) || 0) - orderQty);

    updatedProduct = updateSellerProductInDb(matchedProduct.id, {
      stockItems: remainingItems,
      stock: nextStock,
      credentials: nextMirroredCreds,
      salesCount: (Number(matchedProduct.salesCount) || 0) + orderQty
    });
    deliveryMethod = 'seller_instant';
  } else {
    nextCredentials = {
      account: String(credentials?.account || credentials?.email || '').trim(),
      password: String(credentials?.password || '').trim(),
      username: String(credentials?.username || '').trim(),
      profile: String(credentials?.profile || '').trim(),
      pin: String(credentials?.pin || '').trim(),
      code: String(credentials?.code || credentials?.redeemCode || '').trim()
    };

    if (matchedProduct) {
      const nextStock = Math.max(0, (Number(matchedProduct.stock) || 0) - orderQty);
      updatedProduct = updateSellerProductInDb(matchedProduct.id, {
        stock: nextStock,
        salesCount: (Number(matchedProduct.salesCount) || 0) + orderQty
      });
    }
    deliveryMethod = String(trx.productCategory || '').toLowerCase().includes('joki')
      ? 'seller_joki'
      : 'seller_manual';
  }

  const finalNote =
    String(sellerNote || '').trim() ||
    (mode === 'instant'
      ? `Pesanan diproses INSTAN oleh toko ${storeLabel}. Silakan cek data pesanan Anda!`
      : `Pesanan telah diproses oleh toko ${storeLabel}. Terima kasih sudah berbelanja!`);

  const cleanProofUrl = sanitizePhotoUrl(adminProofUrl);
  const updatedTrx = updateTransaction(orderId, {
    status: 'completed',
    paymentStatus: 'Lunas',
    isGatewayPaid: true,
    deliveryMethod,
    credentials: nextCredentials,
    adminNote: finalNote,
    ...(cleanProofUrl ? { adminProofUrl: cleanProofUrl } : {}),
    processedBy: storeLabel,
    processedAt: nowIso,
    isRead: false
  });

  return {
    success: true,
    mode,
    transaction: updatedTrx,
    updatedProduct
  };
}

// ===================================================================
// DIRECT CHATME (CS CHAIZ / DEVELOPER ADMIN / CUSTOMER <-> SELLER)
// ===================================================================

function sanitizeChatHandle(raw) {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

export function buildDirectChatThreadId({ threadType = 'customer_seller', customerId = '', sellerId = '', userId = '' } = {}) {
  if (threadType === 'dev_admin') {
    const cleanU = String(userId || customerId || '').trim();
    return `dev_${cleanU}`;
  }
  const cleanC = String(customerId || '').trim();
  const cleanS = String(sellerId || '').trim();
  return `p2p_${cleanC}__${cleanS}`;
}

function resolveUserProfileMeta(userIdOrEmail) {
  const clean = String(userIdOrEmail || '').trim();
  if (!clean) return null;
  let u = getUserById(clean);
  if (!u && clean.includes('@')) {
    const row = db
      .prepare("SELECT * FROM registered_users WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1")
      .get(clean.toLowerCase());
    u = formatUserRow(row);
  }
  return u || null;
}

function resolveSellerStoreMeta(sellerIdOrStoreId) {
  const clean = String(sellerIdOrStoreId || '').trim();
  if (!clean) return null;
  return getSellerStoreByIdOrEmail(clean, '') || null;
}

function formatDirectThreadRow(row) {
  if (!row) return null;
  const userObj = row.customerId ? resolveUserProfileMeta(row.customerId) : null;
  const storeObj = row.sellerId ? resolveSellerStoreMeta(row.sellerId) : null;

  const rawUsername = userObj?.username || row.customerUsername || '';
  const cleanUsername = sanitizeChatHandle(rawUsername);
  const safeUsernameLabel = cleanUsername
    ? `@${cleanUsername}`
    : row.customerDisplayName
    ? `@${sanitizeChatHandle(row.customerDisplayName) || 'pelanggan'}`
    : '@pelanggan';

  const resolvedStoreName = storeObj?.storeName || row.sellerStoreName || 'Toko Seller';
  const resolvedSellerIsBlue = Boolean(
    row.sellerIsBlue || storeObj?.isOfficialVerified || storeObj?.verifiedBadge === 'blue'
  );
  const resolvedCustomerIsBlue = Boolean(
    row.customerIsBlue || userObj?.isOfficialVerified || userObj?.verifiedBadge === 'blue'
  );

  return {
    ...row,
    customerUsername: cleanUsername || '',
    customerUsernameLabel: safeUsernameLabel,
    customerDisplayName: row.customerDisplayName || userObj?.name || safeUsernameLabel,
    customerPicture: userObj?.picture || row.customerPicture || null,
    customerIsBlue: resolvedCustomerIsBlue,
    sellerStoreName: resolvedStoreName,
    sellerStoreHandle: storeObj?.storeHandle || row.sellerStoreHandle || '',
    sellerPicture: storeObj?.avatar || row.sellerPicture || null,
    sellerIsBlue: resolvedSellerIsBlue,
    unreadByCustomer: Number(row.unreadByCustomer) || 0,
    unreadBySeller: Number(row.unreadBySeller) || 0,
    unreadByAdmin: Number(row.unreadByAdmin) || 0,
    lastMessageAtMs: Number(row.lastMessageAtMs) || 0
  };
}

function formatDirectChatRow(row) {
  if (!row) return null;
  return {
    ...row,
    isRead: Boolean(row.isRead),
    createdAtMs: Number(row.createdAtMs) || 0
  };
}

export function ensureDirectChatThreadInDb({
  threadId = '',
  threadType = 'customer_seller',
  customerId = '',
  sellerId = '',
  userId = '',
  orderId = '',
  productName = '',
  customerHint = {},
  sellerHint = {}
} = {}) {
  const cleanType = threadType === 'dev_admin' || String(threadId).startsWith('dev_') ? 'dev_admin' : 'customer_seller';
  const effectiveCustomerId = String(customerId || userId || '').trim();
  const effectiveSellerId = cleanType === 'dev_admin' ? 'DEVELOPER_ADMIN' : String(sellerId || '').trim();

  const resolvedThreadId =
    String(threadId || '').trim() ||
    buildDirectChatThreadId({
      threadType: cleanType,
      customerId: effectiveCustomerId,
      sellerId: effectiveSellerId,
      userId: effectiveCustomerId
    });

  const existing = db.prepare('SELECT * FROM direct_chat_threads WHERE threadId = ?').get(resolvedThreadId);
  const custObj = resolveUserProfileMeta(effectiveCustomerId || existing?.customerId || '');
  const storeObj = cleanType === 'customer_seller' ? resolveSellerStoreMeta(effectiveSellerId || existing?.sellerId || '') : null;

  const custUsername = sanitizeChatHandle(
    custObj?.username || customerHint?.username || existing?.customerUsername || ''
  );
  const custDisplay = String(
    custObj?.name || customerHint?.name || existing?.customerDisplayName || (custUsername ? `@${custUsername}` : 'Pelanggan')
  ).trim();
  const custEmail = String(custObj?.email || customerHint?.email || existing?.customerEmail || '').trim().toLowerCase();
  const custPic = custObj?.picture || customerHint?.picture || existing?.customerPicture || null;
  const custIsBlue = Boolean(
    custObj?.isOfficialVerified || custObj?.verifiedBadge === 'blue' || existing?.customerIsBlue
  )
    ? 1
    : 0;

  const storeName =
    cleanType === 'dev_admin'
      ? 'Developer Admin'
      : String(storeObj?.storeName || sellerHint?.storeName || existing?.sellerStoreName || 'Toko Seller').trim();
  const storeHandle =
    cleanType === 'dev_admin'
      ? 'admin_chaizstore'
      : sanitizeChatHandle(storeObj?.storeHandle || sellerHint?.storeHandle || existing?.sellerStoreHandle || '');
  const storePic = storeObj?.avatar || sellerHint?.picture || existing?.sellerPicture || null;
  const storeIsBlue =
    cleanType === 'dev_admin' ||
    Boolean(storeObj?.isOfficialVerified || storeObj?.verifiedBadge === 'blue' || existing?.sellerIsBlue)
      ? 1
      : 0;

  const nowIso = new Date().toISOString();

  if (existing) {
    db.prepare(`
      UPDATE direct_chat_threads
      SET customerUsername = COALESCE(NULLIF(?, ''), customerUsername),
          customerDisplayName = COALESCE(NULLIF(?, ''), customerDisplayName),
          customerEmail = COALESCE(NULLIF(?, ''), customerEmail),
          customerPicture = COALESCE(?, customerPicture),
          customerIsBlue = ?,
          sellerStoreName = COALESCE(NULLIF(?, ''), sellerStoreName),
          sellerStoreHandle = COALESCE(NULLIF(?, ''), sellerStoreHandle),
          sellerPicture = COALESCE(?, sellerPicture),
          sellerIsBlue = ?,
          lastOrderId = COALESCE(NULLIF(?, ''), lastOrderId),
          lastProductName = COALESCE(NULLIF(?, ''), lastProductName),
          updatedAt = ?
      WHERE threadId = ?
    `).run(
      custUsername,
      custDisplay,
      custEmail,
      custPic,
      custIsBlue,
      storeName,
      storeHandle,
      storePic,
      storeIsBlue,
      String(orderId || '').trim(),
      String(productName || '').trim(),
      nowIso,
      resolvedThreadId
    );
  } else {
    db.prepare(`
      INSERT INTO direct_chat_threads (
        threadId, threadType,
        customerId, customerUsername, customerDisplayName, customerEmail, customerPicture, customerIsBlue,
        sellerId, sellerStoreName, sellerStoreHandle, sellerPicture, sellerIsBlue,
        lastOrderId, lastProductName,
        lastMessage, lastSenderRole, lastSenderId, lastMessageAt, lastMessageAtMs,
        unreadByCustomer, unreadBySeller, unreadByAdmin,
        createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', '', 0, 0, 0, 0, ?, ?)
    `).run(
      resolvedThreadId,
      cleanType,
      effectiveCustomerId,
      custUsername,
      custDisplay,
      custEmail,
      custPic,
      custIsBlue,
      storeObj?.id || effectiveSellerId,
      storeName,
      storeHandle,
      storePic,
      storeIsBlue,
      String(orderId || '').trim(),
      String(productName || '').trim(),
      nowIso,
      nowIso
    );
  }

  return formatDirectThreadRow(
    db.prepare('SELECT * FROM direct_chat_threads WHERE threadId = ?').get(resolvedThreadId)
  );
}

export function saveDirectChatMessageInDb({
  id,
  threadId = '',
  threadType = 'customer_seller',
  senderRole = 'customer',
  senderId = '',
  senderName = '',
  message = '',
  customerId = '',
  sellerId = '',
  orderId = '',
  productName = '',
  customerHint = {},
  sellerHint = {}
} = {}) {
  const cleanText = String(message || '').trim();
  if (!cleanText) return null;

  const thread = ensureDirectChatThreadInDb({
    threadId,
    threadType,
    customerId,
    sellerId,
    userId: customerId || senderId,
    orderId,
    productName,
    customerHint,
    sellerHint
  });
  if (!thread) return null;

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const msgId = id || `dmsg_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;

  const cleanRole =
    senderRole === 'admin' ? 'admin' : senderRole === 'seller' ? 'seller' : 'customer';

  const senderLabel =
    cleanRole === 'admin'
      ? 'Developer Admin'
      : cleanRole === 'seller'
      ? thread.sellerStoreName
      : thread.customerUsernameLabel;

  db.prepare(`
    INSERT INTO direct_chats (
      id, threadId, senderRole, senderId, senderName, senderLabel, message, isRead, createdAt, createdAtMs
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    msgId,
    thread.threadId,
    cleanRole,
    String(senderId || '').trim(),
    String(senderName || senderLabel).trim(),
    senderLabel,
    cleanText,
    nowIso,
    nowMs
  );

  // Increment unread counter strictly for the recipient side
  const incCust = cleanRole === 'customer' ? 0 : 1;
  const incSeller = cleanRole === 'seller' || thread.threadType === 'dev_admin' ? 0 : 1;
  const incAdmin = cleanRole === 'admin' || thread.threadType !== 'dev_admin' ? 0 : 1;

  db.prepare(`
    UPDATE direct_chat_threads
    SET lastMessage = ?,
        lastSenderRole = ?,
        lastSenderId = ?,
        lastMessageAt = ?,
        lastMessageAtMs = ?,
        unreadByCustomer = COALESCE(unreadByCustomer, 0) + ?,
        unreadBySeller = COALESCE(unreadBySeller, 0) + ?,
        unreadByAdmin = COALESCE(unreadByAdmin, 0) + ?,
        updatedAt = ?
    WHERE threadId = ?
  `).run(
    cleanText.slice(0, 300),
    cleanRole,
    String(senderId || '').trim(),
    nowIso,
    nowMs,
    incCust,
    incSeller,
    incAdmin,
    nowIso,
    thread.threadId
  );

  const savedMsg = formatDirectChatRow(db.prepare('SELECT * FROM direct_chats WHERE id = ?').get(msgId));
  const updatedThread = formatDirectThreadRow(
    db.prepare('SELECT * FROM direct_chat_threads WHERE threadId = ?').get(thread.threadId)
  );

  return { message: savedMsg, thread: updatedThread };
}

export function getDirectChatMessagesInDb(threadId) {
  const cleanId = String(threadId || '').trim();
  if (!cleanId) return { thread: null, messages: [] };
  const thread = formatDirectThreadRow(
    db.prepare('SELECT * FROM direct_chat_threads WHERE threadId = ?').get(cleanId)
  );
  const messages = db
    .prepare('SELECT * FROM direct_chats WHERE threadId = ? ORDER BY createdAtMs ASC, rowid ASC')
    .all(cleanId)
    .map(formatDirectChatRow);
  return { thread, messages };
}

export function getDirectChatThreadsForViewer({
  userId = '',
  email = '',
  sellerStoreId = '',
  isAdmin = false
} = {}) {
  const allRows = db
    .prepare('SELECT * FROM direct_chat_threads WHERE lastMessageAtMs > 0 ORDER BY lastMessageAtMs DESC')
    .all()
    .map(formatDirectThreadRow);

  if (isAdmin) {
    return allRows.filter((t) => t.threadType === 'dev_admin');
  }

  const cleanUid = String(userId || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const sellerIds = new Set();
  if (sellerStoreId) sellerIds.add(String(sellerStoreId).trim());
  if (cleanUid) {
    const ownedStore = getSellerStoreByIdOrEmail(cleanUid, cleanEmail);
    if (ownedStore?.id) sellerIds.add(String(ownedStore.id).trim());
    sellerIds.add(cleanUid);
  }

  return allRows
    .filter((t) => {
      if (t.threadType === 'dev_admin') {
        return (
          (cleanUid && t.customerId === cleanUid) ||
          (cleanEmail && String(t.customerEmail || '').toLowerCase() === cleanEmail)
        );
      }
      const isBuyerSide =
        (cleanUid && t.customerId === cleanUid) ||
        (cleanEmail && String(t.customerEmail || '').toLowerCase() === cleanEmail);
      const isSellerSide = t.sellerId && sellerIds.has(String(t.sellerId).trim());
      return isBuyerSide || isSellerSide;
    })
    .map((t) => {
      if (t.threadType === 'dev_admin') {
        return { ...t, viewerRole: 'customer', peerUnreadCount: t.unreadByCustomer };
      }
      const isSellerSide =
        t.sellerId &&
        sellerIds.has(String(t.sellerId).trim()) &&
        t.customerId !== cleanUid;
      if (isSellerSide) {
        return { ...t, viewerRole: 'seller', peerUnreadCount: t.unreadBySeller };
      }
      return { ...t, viewerRole: 'customer', peerUnreadCount: t.unreadByCustomer };
    });
}

export function markDirectChatReadInDb({ threadId, readerRole = 'customer' } = {}) {
  const cleanId = String(threadId || '').trim();
  if (!cleanId) return { updated: 0 };

  const role = readerRole === 'admin' ? 'admin' : readerRole === 'seller' ? 'seller' : 'customer';
  const col =
    role === 'admin'
      ? 'unreadByAdmin'
      : role === 'seller'
      ? 'unreadBySeller'
      : 'unreadByCustomer';

  db.prepare(`UPDATE direct_chat_threads SET ${col} = 0 WHERE threadId = ?`).run(cleanId);
  const res = db
    .prepare('UPDATE direct_chats SET isRead = 1 WHERE threadId = ? AND senderRole != ? AND isRead = 0')
    .run(cleanId, role);

  return {
    threadId: cleanId,
    readerRole: role,
    updated: Number(res?.changes || 0),
    thread: formatDirectThreadRow(db.prepare('SELECT * FROM direct_chat_threads WHERE threadId = ?').get(cleanId))
  };
}

export function getDirectChatUnreadSummaryInDb({ userId = '', email = '', sellerStoreId = '' } = {}) {
  const threads = getDirectChatThreadsForViewer({ userId, email, sellerStoreId, isAdmin: false });
  const totalUnread = threads.reduce((sum, t) => sum + (Number(t.peerUnreadCount) || 0), 0);
  const devThread = threads.find((t) => t.threadType === 'dev_admin');
  return {
    totalUnread,
    devUnread: Number(devThread?.unreadByCustomer || 0),
    peerThreadsCount: threads.filter((t) => t.threadType === 'customer_seller').length
  };
}

export function deleteDirectChatThreadInDb(threadId) {
  const cleanId = String(threadId || '').trim();
  if (!cleanId) return { deletedMessages: 0 };
  const msgDel = db.prepare('DELETE FROM direct_chats WHERE threadId = ?').run(cleanId);
  db.prepare('DELETE FROM direct_chat_threads WHERE threadId = ?').run(cleanId);
  return { deletedMessages: Number(msgDel?.changes || 0) };
}

export function getRecentDirectChatMessagesBySender(threadId, senderRole, senderId = '', limit = 12) {
  const cleanId = String(threadId || '').trim();
  if (!cleanId) return [];
  const lim = Math.max(1, Math.min(20, Number(limit) || 12));
  const rows = senderId
    ? db
        .prepare(
          `SELECT id, threadId, senderRole, senderId, message, createdAt, createdAtMs
           FROM direct_chats
           WHERE threadId = ? AND senderRole = ? AND senderId = ?
           ORDER BY createdAtMs DESC, rowid DESC
           LIMIT ?`
        )
        .all(cleanId, senderRole, String(senderId).trim(), lim)
    : db
        .prepare(
          `SELECT id, threadId, senderRole, senderId, message, createdAt, createdAtMs
           FROM direct_chats
           WHERE threadId = ? AND senderRole = ?
           ORDER BY createdAtMs DESC, rowid DESC
           LIMIT ?`
        )
        .all(cleanId, senderRole, lim);
  return rows.reverse();
}

export function deleteDirectChatMessagesByIds(threadId, messageIds = []) {
  const cleanId = String(threadId || '').trim();
  const ids = (Array.isArray(messageIds) ? messageIds : []).filter(Boolean).map(String);
  if (!cleanId || ids.length === 0) return { deletedIds: [], thread: null };

  const delStmt = db.prepare('DELETE FROM direct_chats WHERE threadId = ? AND id = ?');
  const deletedIds = [];
  for (const id of ids) {
    const res = delStmt.run(cleanId, id);
    if (Number(res?.changes || 0) > 0) deletedIds.push(id);
  }

  // Hitung ulang preview dan unread count agar thread tetap sinkron 100%
  const latest = db
    .prepare('SELECT * FROM direct_chats WHERE threadId = ? ORDER BY createdAtMs DESC, rowid DESC LIMIT 1')
    .get(cleanId);
  const unreadCust = Number(
    db.prepare("SELECT COUNT(*) as c FROM direct_chats WHERE threadId = ? AND senderRole != 'customer' AND isRead = 0").get(cleanId)?.c || 0
  );
  const unreadSeller = Number(
    db.prepare("SELECT COUNT(*) as c FROM direct_chats WHERE threadId = ? AND senderRole = 'customer' AND isRead = 0").get(cleanId)?.c || 0
  );
  const unreadAdmin = Number(
    db.prepare("SELECT COUNT(*) as c FROM direct_chats WHERE threadId = ? AND senderRole != 'admin' AND isRead = 0").get(cleanId)?.c || 0
  );

  const curThread = db.prepare('SELECT * FROM direct_chat_threads WHERE threadId = ?').get(cleanId);
  const nowIso = new Date().toISOString();
  if (latest) {
    db.prepare(`
      UPDATE direct_chat_threads
      SET lastMessage = ?, lastSenderRole = ?, lastSenderId = ?, lastMessageAt = ?, lastMessageAtMs = ?,
          unreadByCustomer = ?, unreadBySeller = ?, unreadByAdmin = ?, updatedAt = ?
      WHERE threadId = ?
    `).run(
      String(latest.message || '').slice(0, 300),
      latest.senderRole || '',
      latest.senderId || '',
      latest.createdAt || nowIso,
      Number(latest.createdAtMs) || 0,
      unreadCust,
      curThread?.threadType === 'dev_admin' ? 0 : unreadSeller,
      curThread?.threadType === 'dev_admin' ? unreadAdmin : 0,
      nowIso,
      cleanId
    );
  } else {
    db.prepare(`
      UPDATE direct_chat_threads
      SET lastMessage = '', lastSenderRole = '', lastSenderId = '', lastMessageAt = '', lastMessageAtMs = 0,
          unreadByCustomer = 0, unreadBySeller = 0, unreadByAdmin = 0, updatedAt = ?
      WHERE threadId = ?
    `).run(nowIso, cleanId);
  }

  return {
    deletedIds,
    thread: formatDirectThreadRow(db.prepare('SELECT * FROM direct_chat_threads WHERE threadId = ?').get(cleanId))
  };
}

// ===================================================================
// PRODUCTS & VAULT WAREHOUSE CATALOG STORAGE (SQLITE)
// ===================================================================

export function getAllProductsFromDb() {
  try {
    const rows = db.prepare('SELECT dataJson FROM products_catalog ORDER BY sortOrder ASC, rowid ASC').all();
    return rows
      .map((r) => {
        try {
          return JSON.parse(r.dataJson);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function saveAllProductsInDb(productsList) {
  const safeList = Array.isArray(productsList) ? productsList.filter((p) => p && p.id) : [];
  const nowIso = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE;');
    db.prepare('DELETE FROM products_catalog').run();
    const stmt = db.prepare(
      'INSERT INTO products_catalog (id, sortOrder, dataJson, updatedAt) VALUES (?, ?, ?, ?)'
    );
    safeList.forEach((prod, idx) => {
      stmt.run(String(prod.id), idx, JSON.stringify(prod), nowIso);
    });
    db.exec('COMMIT;');
    return true;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch (_) {}
    throw err;
  }
}

// ===================================================================
// CHAIZPAY SELF-HOSTED QRIS PAYMENT GATEWAY STORAGE (SQLITE)
// ===================================================================

db.exec(`
  CREATE TABLE IF NOT EXISTS gateway_payments (
    paymentId TEXT PRIMARY KEY,
    orderId TEXT,
    provider TEXT DEFAULT 'ChaizPay Self-QRIS',
    mode TEXT DEFAULT 'self_qris',
    requestedAmount INTEGER DEFAULT 0,
    creditAmount INTEGER DEFAULT 0,
    uniqueCode INTEGER DEFAULT 0,
    payableAmount INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',
    qrString TEXT,
    note TEXT,
    customerName TEXT,
    customerEmail TEXT,
    orderType TEXT DEFAULT 'order',
    metaJson TEXT,
    paidSource TEXT,
    matchedNotificationText TEXT,
    matchedChannel TEXT,
    expiresAt TEXT,
    expiresAtMs INTEGER DEFAULT 0,
    paidAt TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_gw_pay_status_exp ON gateway_payments (status, expiresAtMs);
  CREATE INDEX IF NOT EXISTS idx_gw_pay_amt_status ON gateway_payments (payableAmount, status);

  CREATE TABLE IF NOT EXISTS gateway_webhook_logs (
    id TEXT PRIMARY KEY,
    channel TEXT,
    parsedAmount INTEGER DEFAULT 0,
    rawText TEXT,
    matchedPaymentId TEXT,
    matchedOrderId TEXT,
    outcome TEXT,
    sourceIp TEXT,
    createdAt TEXT
  );
`);

function formatGatewayPaymentRow(row) {
  if (!row) return null;
  let meta = null;
  if (row.metaJson) {
    try {
      meta = JSON.parse(row.metaJson);
    } catch {
      meta = null;
    }
  }
  return {
    paymentId: row.paymentId,
    orderId: row.orderId || '',
    provider: row.provider || 'ChaizPay Self-QRIS',
    mode: row.mode || 'self_qris',
    requestedAmount: Number(row.requestedAmount) || 0,
    creditAmount: Number(row.creditAmount) || 0,
    uniqueCode: Number(row.uniqueCode) || 0,
    payableAmount: Number(row.payableAmount) || 0,
    amount: Number(row.payableAmount) || 0,
    status: row.status || 'pending',
    paid: row.status === 'paid',
    expired: row.status === 'expired',
    cancelled: row.status === 'cancelled',
    qrString: row.qrString || '',
    note: row.note || '',
    customerName: row.customerName || '',
    customerEmail: row.customerEmail || '',
    orderType: row.orderType || 'order',
    meta,
    paidSource: row.paidSource || '',
    matchedNotificationText: row.matchedNotificationText || '',
    matchedChannel: row.matchedChannel || '',
    expiresAt: row.expiresAt || '',
    expiresAtMs: Number(row.expiresAtMs) || 0,
    paidAt: row.paidAt || '',
    createdAt: row.createdAt || '',
    updatedAt: row.updatedAt || ''
  };
}

export function getSelfGatewayConfig({ includeSecret = true } = {}) {
  let stored = {};
  try {
    const row = db.prepare("SELECT value, updatedAt FROM app_settings WHERE key = 'self_gateway_config'").get();
    if (row?.value) {
      stored = JSON.parse(row.value);
    }
  } catch {
    stored = {};
  }

  const envSecret = String(process.env.SELF_GATEWAY_WEBHOOK_SECRET || '').trim();
  const merged = {
    ...DEFAULT_SELF_GATEWAY_CONFIG,
    ...(stored && typeof stored === 'object' ? stored : {}),
    ...(envSecret ? { webhookSecret: envSecret } : {})
  };
  return sanitizeSelfGatewayConfig(merged, DEFAULT_SELF_GATEWAY_CONFIG, { includeSecret });
}

export function saveSelfGatewayConfig(updates = {}) {
  const current = getSelfGatewayConfig({ includeSecret: true });
  const incoming = updates && typeof updates === 'object' ? { ...updates } : {};

  if (incoming.staticQris !== undefined && String(incoming.staticQris || '').trim()) {
    const check = validateStaticQrisString(incoming.staticQris);
    if (!check.valid) {
      return { success: false, error: check.error || 'Format QRIS tidak valid.' };
    }
  }

  if (incoming.regenerateSecret) {
    incoming.webhookSecret = `chz_gw_${crypto.randomBytes(14).toString('hex')}`;
    delete incoming.regenerateSecret;
  }

  const next = sanitizeSelfGatewayConfig(
    { ...incoming, updatedAt: new Date().toISOString() },
    current,
    { includeSecret: true }
  );

  db.prepare(`
    INSERT INTO app_settings (key, value, updatedAt)
    VALUES ('self_gateway_config', ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
  `).run(JSON.stringify(next), next.updatedAt);

  return { success: true, config: next };
}

function expireStaleGatewayPayments(nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  db.prepare(`
    UPDATE gateway_payments
    SET status = 'expired', updatedAt = ?
    WHERE status = 'pending' AND expiresAtMs > 0 AND expiresAtMs <= ?
  `).run(nowIso, nowMs);
}

export function createSelfGatewaySession({
  orderId,
  amount,
  creditAmount = null,
  note = '',
  customerName = '',
  customerEmail = '',
  orderType = 'order',
  meta = null
} = {}) {
  const cfg = getSelfGatewayConfig({ includeSecret: true });
  const cleanRequested = Math.max(1, Math.round(Number(amount) || 1));
  const cleanCredit = Math.max(1, Math.round(Number(creditAmount ?? cleanRequested) || cleanRequested));
  const nowMs = Date.now();
  const timeoutMinutes = Math.max(3, Math.min(60, Number(cfg.sessionTimeoutMinutes) || 6));
  const timeoutMs = timeoutMinutes * 60 * 1000;
  const expiresAtMs = nowMs + timeoutMs;
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(expiresAtMs).toISOString();

  try {
    db.exec('BEGIN IMMEDIATE;');
    expireStaleGatewayPayments(nowMs);

    const activeRows = db
      .prepare("SELECT payableAmount FROM gateway_payments WHERE status = 'pending' AND expiresAtMs > ?")
      .all(nowMs);
    const activeAmounts = activeRows.map((r) => Number(r.payableAmount) || 0);

    const minCode = orderType === 'topup' ? Math.max(101, Number(cfg.uniqueCodeMin) || 1) : (Number(cfg.uniqueCodeMin) || 1);
    const maxCode = Math.max(minCode + 50, Number(cfg.uniqueCodeMax) || 299);

    const { uniqueCode, payableAmount } = pickAvailableUniquePayableAmount({
      baseAmount: cleanRequested,
      activePendingAmounts: activeAmounts,
      minCode,
      maxCode
    });

    const qrString = buildDynamicQrisString(cfg.staticQris, payableAmount);
    const paymentId = `CHZGW-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    db.prepare(`
      INSERT INTO gateway_payments (
        paymentId, orderId, provider, mode, requestedAmount, creditAmount, uniqueCode, payableAmount,
        status, qrString, note, customerName, customerEmail, orderType, metaJson,
        expiresAt, expiresAtMs, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      paymentId,
      String(orderId || paymentId),
      'ChaizPay Self-QRIS',
      'self_qris',
      cleanRequested,
      cleanCredit,
      uniqueCode,
      payableAmount,
      qrString,
      String(note || ''),
      String(customerName || ''),
      String(customerEmail || ''),
      String(orderType || 'order'),
      meta ? JSON.stringify(meta) : null,
      expiresAt,
      expiresAtMs,
      nowIso,
      nowIso
    );

    db.exec('COMMIT;');
    const createdRow = db.prepare('SELECT * FROM gateway_payments WHERE paymentId = ?').get(paymentId);
    return {
      session: formatGatewayPaymentRow(createdRow),
      config: sanitizeSelfGatewayConfig(cfg, cfg, { includeSecret: false }),
      timeoutSeconds: Math.round(timeoutMs / 1000)
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch (_) {}
    throw err;
  }
}

export function getSelfGatewaySession(paymentId) {
  const cleanId = String(paymentId || '').trim();
  if (!cleanId) return null;
  const nowMs = Date.now();
  const row = db.prepare('SELECT * FROM gateway_payments WHERE paymentId = ?').get(cleanId);
  if (!row) return null;
  if (row.status === 'pending' && Number(row.expiresAtMs || 0) > 0 && Number(row.expiresAtMs) <= nowMs) {
    const nowIso = new Date(nowMs).toISOString();
    db.prepare("UPDATE gateway_payments SET status = 'expired', updatedAt = ? WHERE paymentId = ? AND status = 'pending'").run(
      nowIso,
      cleanId
    );
    return formatGatewayPaymentRow(db.prepare('SELECT * FROM gateway_payments WHERE paymentId = ?').get(cleanId));
  }
  return formatGatewayPaymentRow(row);
}

export function confirmSelfGatewaySession({
  paymentId,
  paidSource = 'admin_manual',
  matchedNotificationText = '',
  matchedChannel = 'Admin Manual'
} = {}) {
  const cleanId = String(paymentId || '').trim();
  if (!cleanId) return { success: false, error: 'paymentId wajib diisi.' };

  const nowIso = new Date().toISOString();
  const existing = db.prepare('SELECT * FROM gateway_payments WHERE paymentId = ?').get(cleanId);
  if (!existing) {
    return { success: false, error: 'Sesi QRIS tidak ditemukan.' };
  }
  if (existing.status === 'paid') {
    return { success: true, alreadyPaid: true, payment: formatGatewayPaymentRow(existing) };
  }

  db.prepare(`
    UPDATE gateway_payments
    SET status = 'paid', paidAt = ?, updatedAt = ?, paidSource = ?,
        matchedNotificationText = ?, matchedChannel = ?
    WHERE paymentId = ?
  `).run(
    nowIso,
    nowIso,
    String(paidSource || 'admin_manual'),
    String(matchedNotificationText || ''),
    String(matchedChannel || 'Admin Manual'),
    cleanId
  );

  const updated = db.prepare('SELECT * FROM gateway_payments WHERE paymentId = ?').get(cleanId);
  return { success: true, alreadyPaid: false, payment: formatGatewayPaymentRow(updated) };
}

export function recordGatewayWebhookLog({
  channel = '',
  parsedAmount = 0,
  rawText = '',
  matchedPaymentId = '',
  matchedOrderId = '',
  outcome = '',
  sourceIp = ''
} = {}) {
  const id = `GWLOG-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO gateway_webhook_logs (
      id, channel, parsedAmount, rawText, matchedPaymentId, matchedOrderId, outcome, sourceIp, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(channel || '').slice(0, 64),
    Math.round(Number(parsedAmount) || 0),
    String(rawText || '').slice(0, 600),
    String(matchedPaymentId || ''),
    String(matchedOrderId || ''),
    String(outcome || ''),
    String(sourceIp || '').slice(0, 64),
    nowIso
  );
  return id;
}

export function processSelfGatewayWebhook({
  secret = '',
  amount = null,
  text = '',
  message = '',
  title = '',
  body = '',
  appName = '',
  packageName = '',
  paymentId = '',
  ref = '',
  sourceIp = '',
  dryRun = false
} = {}) {
  const cfg = getSelfGatewayConfig({ includeSecret: true });
  if (!dryRun && !timingSafeSecretMatch(secret, cfg.webhookSecret)) {
    recordGatewayWebhookLog({
      channel: appName || 'Unknown',
      parsedAmount: Number(amount) || 0,
      rawText: [title, body, text, message].filter(Boolean).join(' '),
      outcome: 'unauthorized',
      sourceIp
    });
    return { success: false, statusCode: 401, error: 'Webhook secret tidak valid.' };
  }

  const parsed = parseNotificationPaymentInfo({ amount, text, message, title, body, appName, packageName });
  if (parsed.isOutgoing) {
    if (!dryRun) {
      recordGatewayWebhookLog({
        channel: parsed.channel,
        parsedAmount: 0,
        rawText: parsed.rawText,
        outcome: 'outgoing_ignored',
        sourceIp
      });
    }
    return { success: true, statusCode: 200, matched: false, ignored: true, parsed, message: 'Notifikasi transfer keluar diabaikan.' };
  }

  const nowMs = Date.now();
  const graceWindowMs = 30 * 60 * 1000;
  let candidate = null;

  const cleanPid = String(paymentId || '').trim();
  const cleanRef = String(ref || '').trim();
  if (cleanPid) {
    candidate = db.prepare("SELECT * FROM gateway_payments WHERE paymentId = ? AND status IN ('pending', 'expired')").get(cleanPid);
  } else if (cleanRef) {
    candidate = db.prepare("SELECT * FROM gateway_payments WHERE orderId = ? AND status IN ('pending', 'expired') ORDER BY createdAt DESC LIMIT 1").get(cleanRef);
  }

  if (!candidate && parsed.amounts.length > 0) {
    const placeholders = parsed.amounts.map(() => '?').join(', ');
    candidate =
      db.prepare(
        `SELECT * FROM gateway_payments WHERE payableAmount IN (${placeholders}) AND status = 'pending' AND expiresAtMs > ? ORDER BY createdAt DESC LIMIT 1`
      ).get(...parsed.amounts, nowMs) ||
      db.prepare(
        `SELECT * FROM gateway_payments WHERE payableAmount IN (${placeholders}) AND status IN ('pending', 'expired') AND expiresAtMs > ? ORDER BY createdAt DESC LIMIT 1`
      ).get(...parsed.amounts, nowMs - graceWindowMs);
  }

  if (dryRun) {
    return {
      success: true,
      statusCode: 200,
      dryRun: true,
      matched: Boolean(candidate),
      parsed,
      payment: formatGatewayPaymentRow(candidate),
      message: candidate
        ? `Cocok dengan sesi ${candidate.paymentId} (Rp ${Number(candidate.payableAmount).toLocaleString('id-ID')})`
        : parsed.amount > 0
        ? `Nominal Rp ${parsed.amount.toLocaleString('id-ID')} terbaca dari teks (${parsed.channel}), namun belum ada tagihan pending dengan nominal tersebut.`
        : 'Nominal Rupiah tidak ditemukan pada teks notifikasi.'
    };
  }

  if (!candidate) {
    recordGatewayWebhookLog({
      channel: parsed.channel,
      parsedAmount: parsed.amount,
      rawText: parsed.rawText,
      outcome: parsed.amount > 0 ? 'no_pending_match' : 'bad_payload',
      sourceIp
    });
    return {
      success: true,
      statusCode: 200,
      matched: false,
      parsed,
      message: parsed.amount > 0
        ? `Nominal Rp ${parsed.amount.toLocaleString('id-ID')} tercatat di log, tidak ada sesi pending yang cocok.`
        : 'Teks tidak mengandung nominal rupiah yang valid.'
    };
  }

  const confirmed = confirmSelfGatewaySession({
    paymentId: candidate.paymentId,
    paidSource: 'android_webhook',
    matchedNotificationText: parsed.rawText,
    matchedChannel: parsed.channel
  });

  recordGatewayWebhookLog({
    channel: parsed.channel,
    parsedAmount: candidate.payableAmount,
    rawText: parsed.rawText,
    matchedPaymentId: candidate.paymentId,
    matchedOrderId: candidate.orderId,
    outcome: 'matched',
    sourceIp
  });

  return {
    success: true,
    statusCode: 200,
    matched: true,
    payment: confirmed.payment,
    parsed
  };
}

export function listSelfGatewaySessions(limit = 50) {
  expireStaleGatewayPayments(Date.now());
  const rows = db
    .prepare('SELECT * FROM gateway_payments ORDER BY createdAt DESC LIMIT ?')
    .all(Math.max(1, Math.min(200, Number(limit) || 50)));
  return rows.map(formatGatewayPaymentRow);
}

export function listSelfGatewayWebhookLogs(limit = 40) {
  return db
    .prepare('SELECT * FROM gateway_webhook_logs ORDER BY createdAt DESC LIMIT ?')
    .all(Math.max(1, Math.min(100, Number(limit) || 40)));
}
