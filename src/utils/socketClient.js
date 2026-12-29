// ===================================================================
// CHAIZSTORE REALTIME WEBSOCKET CLIENT (SOCKET.IO)
// Provides instant 0ms event notifications for Admin and Users
// Unlimited scale, eliminates browser TCP socket exhaustion
// ===================================================================

import { io } from 'socket.io-client';
import { getSqlApiBaseUrl } from './sqlApi.js';

let socketInstance = null;
let isConnected = false;

export function getSocket() {
  if (typeof window === 'undefined') return null;

  if (!socketInstance) {
    const serverUrl = getSqlApiBaseUrl().replace(/\/api\/?$/, '');
    
    socketInstance = io(serverUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000,
      autoConnect: true
    });

    socketInstance.on('connect', () => {
      isConnected = true;
      console.log('⚡ [Socket.io]: Connected to ChaizStore Dedicated Server (ID:', socketInstance.id, ')');
      window.dispatchEvent(new CustomEvent('chaiz_server_status', { detail: { online: true, id: socketInstance.id } }));
    });

    socketInstance.on('disconnect', (reason) => {
      isConnected = false;
      console.warn('⚠️ [Socket.io]: Disconnected from server. Reason:', reason);
      window.dispatchEvent(new CustomEvent('chaiz_server_status', { detail: { online: false, reason } }));
    });

    socketInstance.on('connect_error', (err) => {
      // Background retry, no crash
    });
  }

  return socketInstance;
}

export function isSocketConnected() {
  return isConnected && !!socketInstance?.connected;
}

/**
 * Hubungkan Admin ke Sinyal WebSocket Khusus Pesanan Masuk (Sub-10ms Bel Chime)
 */
export function subscribeAdminSocket({
  onIncomingOrder,
  onOrderUpdated,
  onOrdersCleared,
  onPresenceUpdated,
  onBanChanged,
  onIncomingDeposit,
  onDepositUpdated,
  onVoucherUsed,
  onVoucherUpdated,
  onVouchersSynced,
  onChatMessage,
  onChatRead,
  onChatCleaned,
  onChatSettingsUpdated,
  onSellerStoreUpdated,
  onSellerWithdrawalUpdated,
  onSellerWalletUpdated,
  onPasswordResetIncoming,
  onPasswordResetUpdated,
  onWaBotStatus,
  onProductsUpdated
}) {
  const socket = getSocket();
  if (!socket) return () => {};

  // Daftarkan socket ini sebagai admin di server
  if (socket.connected) {
    socket.emit('admin:register');
  } else {
    socket.once('connect', () => {
      socket.emit('admin:register');
    });
  }

  const incomingHandler = (payload) => {
    if (typeof onIncomingOrder === 'function') {
      onIncomingOrder(payload);
    }
  };

  const updateHandler = (order) => {
    if (typeof onOrderUpdated === 'function') {
      onOrderUpdated(order);
    }
  };

  const clearHandler = () => {
    if (typeof onOrdersCleared === 'function') {
      onOrdersCleared();
    }
  };

  const presenceHandler = (user) => {
    if (typeof onPresenceUpdated === 'function') {
      onPresenceUpdated(user);
    }
  };

  const banHandler = (user) => {
    if (typeof onBanChanged === 'function') {
      onBanChanged(user);
    }
  };

  const depositIncomingHandler = (payload) => {
    if (typeof onIncomingDeposit === 'function') {
      onIncomingDeposit(payload);
    }
  };

  const depositUpdateHandler = (deposit) => {
    if (typeof onDepositUpdated === 'function') {
      onDepositUpdated(deposit);
    }
  };

  const voucherUsedHandler = (voucher) => {
    if (typeof onVoucherUsed === 'function') {
      onVoucherUsed(voucher);
    }
  };

  const voucherUpdatedHandler = (voucher) => {
    if (typeof onVoucherUpdated === 'function') {
      onVoucherUpdated(voucher);
    }
  };

  const vouchersSyncedHandler = (vouchers) => {
    if (typeof onVouchersSynced === 'function') {
      onVouchersSynced(vouchers);
    }
  };

  const chatMessageHandler = (payload) => {
    if (typeof onChatMessage === 'function') {
      onChatMessage(payload);
    }
  };

  const chatReadHandler = (payload) => {
    if (typeof onChatRead === 'function') {
      onChatRead(payload);
    }
  };

  const chatCleanedHandler = (payload) => {
    if (typeof onChatCleaned === 'function') {
      onChatCleaned(payload);
    }
  };

  const chatSettingsHandler = (payload) => {
    if (typeof onChatSettingsUpdated === 'function') {
      onChatSettingsUpdated(payload);
    }
  };

  const sellerStoreHandler = (store) => {
    if (typeof onSellerStoreUpdated === 'function' && store) {
      onSellerStoreUpdated(store);
    }
  };

  const sellerWithdrawalHandler = (wd) => {
    if (typeof onSellerWithdrawalUpdated === 'function' && wd) {
      onSellerWithdrawalUpdated(wd);
    }
  };

  const sellerWalletHandler = (info) => {
    if (typeof onSellerWalletUpdated === 'function' && info) {
      onSellerWalletUpdated(info);
    }
  };

  const passwordResetIncomingHandler = (reqObj) => {
    if (typeof onPasswordResetIncoming === 'function' && reqObj) {
      onPasswordResetIncoming(reqObj);
    }
  };

  const passwordResetUpdatedHandler = (reqObj) => {
    if (typeof onPasswordResetUpdated === 'function' && reqObj) {
      onPasswordResetUpdated(reqObj);
    }
  };

  const waBotStatusHandler = (payload) => {
    if (typeof onWaBotStatus === 'function' && payload) {
      onWaBotStatus(payload);
    }
  };

  const productsUpdatedHandler = (products) => {
    if (typeof onProductsUpdated === 'function' && Array.isArray(products)) {
      onProductsUpdated(products);
    }
  };

  socket.on('order:incoming', incomingHandler);
  socket.on('order:updated', updateHandler);
  socket.on('orders:cleared', clearHandler);
  socket.on('user:presence_updated', presenceHandler);
  socket.on('user:banned_changed', banHandler);
  socket.on('deposit:incoming', depositIncomingHandler);
  socket.on('deposit:updated', depositUpdateHandler);
  socket.on('voucher:used', voucherUsedHandler);
  socket.on('voucher:updated', voucherUpdatedHandler);
  socket.on('vouchers:updated', vouchersSyncedHandler);
  socket.on('chat:new_message', chatMessageHandler);
  socket.on('chat:read', chatReadHandler);
  socket.on('chat:cleaned', chatCleanedHandler);
  socket.on('chat:settings_updated', chatSettingsHandler);
  socket.on('seller:store_updated', sellerStoreHandler);
  socket.on('seller:withdrawal_updated', sellerWithdrawalHandler);
  socket.on('seller:wallet_updated', sellerWalletHandler);
  socket.on('password_reset:incoming', passwordResetIncomingHandler);
  socket.on('password_reset:updated', passwordResetUpdatedHandler);
  socket.on('wa_bot:status', waBotStatusHandler);
  socket.on('products:updated', productsUpdatedHandler);

  return () => {
    socket.off('order:incoming', incomingHandler);
    socket.off('order:updated', updateHandler);
    socket.off('orders:cleared', clearHandler);
    socket.off('user:presence_updated', presenceHandler);
    socket.off('user:banned_changed', banHandler);
    socket.off('deposit:incoming', depositIncomingHandler);
    socket.off('deposit:updated', depositUpdateHandler);
    socket.off('voucher:used', voucherUsedHandler);
    socket.off('voucher:updated', voucherUpdatedHandler);
    socket.off('vouchers:updated', vouchersSyncedHandler);
    socket.off('chat:new_message', chatMessageHandler);
    socket.off('chat:read', chatReadHandler);
    socket.off('chat:cleaned', chatCleanedHandler);
    socket.off('chat:settings_updated', chatSettingsHandler);
    socket.off('seller:store_updated', sellerStoreHandler);
    socket.off('seller:withdrawal_updated', sellerWithdrawalHandler);
    socket.off('seller:wallet_updated', sellerWalletHandler);
    socket.off('password_reset:incoming', passwordResetIncomingHandler);
    socket.off('password_reset:updated', passwordResetUpdatedHandler);
    socket.off('wa_bot:status', waBotStatusHandler);
    socket.off('products:updated', productsUpdatedHandler);
  };
}

/**
 * Langganan realtime update gudang/stok produk via WebSocket untuk semua perangkat
 */
export function subscribeProductsSocket({ onProductsUpdated } = {}) {
  const socket = getSocket();
  if (!socket) return () => {};

  const handler = (products) => {
    if (typeof onProductsUpdated === 'function' && Array.isArray(products)) {
      onProductsUpdated(products);
    }
  };
  socket.on('products:updated', handler);
  return () => {
    socket.off('products:updated', handler);
  };
}

/**
 * Langganan realtime update voucher untuk storefront pembeli
 */
export function subscribeVouchersSocket({ onVouchersSynced, onVoucherUpdated } = {}) {
  const socket = getSocket();
  if (!socket) return () => {};

  const syncedHandler = (vouchers) => {
    if (typeof onVouchersSynced === 'function' && Array.isArray(vouchers)) {
      onVouchersSynced(vouchers);
    }
  };
  const updatedHandler = (voucher) => {
    if (typeof onVoucherUpdated === 'function' && voucher) {
      onVoucherUpdated(voucher);
    }
  };

  socket.on('vouchers:updated', syncedHandler);
  socket.on('voucher:updated', updatedHandler);
  socket.on('voucher:used', updatedHandler);

  return () => {
    socket.off('vouchers:updated', syncedHandler);
    socket.off('voucher:updated', updatedHandler);
    socket.off('voucher:used', updatedHandler);
  };
}

/**
 * Hubungkan Pembeli ke Sinyal WebSocket Privat (Pengiriman Akun & Update Status)
 * Mendukung string userKey maupun objek { userKey, userId, email, orderIds }
 */
export function subscribeUserSocket(
  userOrKey,
  {
    onOrderUpdated,
    onBanUpdated,
    onDepositUpdated,
    onChatMessage,
    onChatRead,
    onChatCleaned,
    onSellerStoreUpdated,
    onSellerWithdrawalUpdated,
    onSellerWalletUpdated,
    onProductRatingUpdated,
    onSellerProductUpdated,
    onSellerProductDeleted,
    onVerifyBadgeUpdated,
    onPasswordResetNotice
  } = {}
) {
  const socket = getSocket();
  if (!socket) return () => {};

  const register = () => {
    if (userOrKey) {
      socket.emit('user:register', userOrKey);
    }
  };

  if (socket.connected) {
    register();
  } else {
    socket.once('connect', register);
  }

  const updateHandler = (order) => {
    if (typeof onOrderUpdated === 'function' && order) {
      onOrderUpdated(order);
    }
  };

  const banHandler = (banStatus) => {
    if (typeof onBanUpdated === 'function') {
      onBanUpdated(banStatus);
    }
  };

  const depositHandler = (deposit) => {
    if (typeof onDepositUpdated === 'function' && deposit) {
      onDepositUpdated(deposit);
    }
  };

  const chatMessageHandler = (payload) => {
    if (typeof onChatMessage === 'function' && payload) {
      onChatMessage(payload);
    }
  };

  const chatReadHandler = (payload) => {
    if (typeof onChatRead === 'function' && payload) {
      onChatRead(payload);
    }
  };

  const chatCleanedHandler = (payload) => {
    if (typeof onChatCleaned === 'function' && payload) {
      onChatCleaned(payload);
    }
  };

  const sellerStoreHandler = (store) => {
    if (typeof onSellerStoreUpdated === 'function' && store) {
      onSellerStoreUpdated(store);
    }
  };

  const sellerWithdrawalHandler = (wd) => {
    if (typeof onSellerWithdrawalUpdated === 'function' && wd) {
      onSellerWithdrawalUpdated(wd);
    }
  };

  const sellerWalletHandler = (info) => {
    if (typeof onSellerWalletUpdated === 'function' && info) {
      onSellerWalletUpdated(info);
    }
  };

  const passwordResetIncomingHandler = (reqObj) => {
    if (typeof onPasswordResetIncoming === 'function' && reqObj) {
      onPasswordResetIncoming(reqObj);
    }
  };

  const passwordResetUpdatedHandler = (reqObj) => {
    if (typeof onPasswordResetUpdated === 'function' && reqObj) {
      onPasswordResetUpdated(reqObj);
    }
  };

  const waBotStatusHandler = (payload) => {
    if (typeof onWaBotStatus === 'function' && payload) {
      onWaBotStatus(payload);
    }
  };

  const productsUpdatedHandler = (products) => {
    if (typeof onProductsUpdated === 'function' && Array.isArray(products)) {
      onProductsUpdated(products);
    }
  };

  const ratingHandler = (rating) => {
    if (typeof onProductRatingUpdated === 'function' && rating) {
      onProductRatingUpdated(rating);
    }
  };

  const sellerProductHandler = (prod) => {
    if (typeof onSellerProductUpdated === 'function' && prod) {
      onSellerProductUpdated(prod);
    }
  };

  const sellerProductDeletedHandler = (payload) => {
    if (typeof onSellerProductDeleted === 'function' && payload) {
      onSellerProductDeleted(payload);
    }
  };

  const verifyBadgeHandler = (payload) => {
    if (typeof onVerifyBadgeUpdated === 'function' && payload) {
      onVerifyBadgeUpdated(payload);
    }
  };

  const passwordResetNoticeHandler = (payload) => {
    if (typeof onPasswordResetNotice === 'function' && payload) {
      onPasswordResetNotice(payload);
    }
  };

  socket.on('order:user_updated', updateHandler);
  socket.on('order:user_updated_global', updateHandler);
  socket.on('order:updated', updateHandler);
  socket.on('user:ban_status_updated', banHandler);
  socket.on('deposit:user_updated', depositHandler);
  socket.on('deposit:user_updated_global', depositHandler);
  socket.on('chat:new_message', chatMessageHandler);
  socket.on('chat:read', chatReadHandler);
  socket.on('chat:cleaned', chatCleanedHandler);
  socket.on('seller:store_updated', sellerStoreHandler);
  socket.on('seller:withdrawal_updated', sellerWithdrawalHandler);
  socket.on('seller:wallet_updated', sellerWalletHandler);
  socket.on('product_rating:updated', ratingHandler);
  socket.on('seller:product_updated', sellerProductHandler);
  socket.on('seller:product_deleted', sellerProductDeletedHandler);
  socket.on('user:verify_badge_updated', verifyBadgeHandler);
  socket.on('password_reset:completed_by_admin', passwordResetNoticeHandler);
  socket.on('password_reset:global_notice', passwordResetNoticeHandler);

  return () => {
    socket.off('order:user_updated', updateHandler);
    socket.off('order:user_updated_global', updateHandler);
    socket.off('order:updated', updateHandler);
    socket.off('user:ban_status_updated', banHandler);
    socket.off('deposit:user_updated', depositHandler);
    socket.off('deposit:user_updated_global', depositHandler);
    socket.off('chat:new_message', chatMessageHandler);
    socket.off('chat:read', chatReadHandler);
    socket.off('chat:cleaned', chatCleanedHandler);
    socket.off('seller:store_updated', sellerStoreHandler);
    socket.off('seller:withdrawal_updated', sellerWithdrawalHandler);
    socket.off('seller:wallet_updated', sellerWalletHandler);
    socket.off('product_rating:updated', ratingHandler);
    socket.off('seller:product_updated', sellerProductHandler);
    socket.off('seller:product_deleted', sellerProductDeletedHandler);
    socket.off('user:verify_badge_updated', verifyBadgeHandler);
    socket.off('password_reset:completed_by_admin', passwordResetNoticeHandler);
    socket.off('password_reset:global_notice', passwordResetNoticeHandler);
  };
}

/**
 * Langganan realtime khusus room chat 1 pesanan transaksi
 */
export function subscribeOrderChatSocket(orderId, { onMessage, onRead, onCleaned, onSecurityDeleted } = {}) {
  if (!orderId) return () => {};
  const socket = getSocket();
  if (!socket) return () => {};

  const joinRoom = () => {
    socket.emit('chat:join', orderId);
  };
  if (socket.connected) {
    joinRoom();
  }
  socket.on('connect', joinRoom);

  const msgHandler = (payload) => {
    if (payload && payload.orderId === orderId && typeof onMessage === 'function') {
      onMessage(payload);
    }
  };
  const readHandler = (payload) => {
    if (payload && payload.orderId === orderId && typeof onRead === 'function') {
      onRead(payload);
    }
  };
  const cleanHandler = (payload) => {
    if (typeof onCleaned === 'function') {
      onCleaned(payload);
    }
  };
  const secDelHandler = (payload) => {
    if (payload && payload.orderId === orderId && typeof onSecurityDeleted === 'function') {
      onSecurityDeleted(payload);
    }
  };

  socket.on('chat:new_message', msgHandler);
  socket.on('chat:read', readHandler);
  socket.on('chat:cleaned', cleanHandler);
  socket.on('chat:security_deleted', secDelHandler);

  return () => {
    socket.off('connect', joinRoom);
    socket.off('chat:new_message', msgHandler);
    socket.off('chat:read', readHandler);
    socket.off('chat:cleaned', cleanHandler);
    socket.off('chat:security_deleted', secDelHandler);
    if (socket.connected) {
      socket.emit('chat:leave', orderId);
    }
  };
}

/**
 * Pelanggan melacak nomor pesanan spesifik via socket (Guest maupun Member)
 */
export function trackOrderSocket(orderId) {
  if (!orderId) return;
  const socket = getSocket();
  if (!socket) return;
  if (socket.connected) {
    socket.emit('order:track', orderId);
  } else {
    socket.once('connect', () => {
      socket.emit('order:track', orderId);
    });
  }
}

/**
 * Langganan realtime khusus room ChatMe Direct (CS / Developer Admin / Customer <-> Seller)
 */
export function subscribeDirectChatSocket(threadId, { onMessage, onRead, onSecurityDeleted } = {}) {
  if (!threadId) return () => {};
  const socket = getSocket();
  if (!socket) return () => {};

  const joinRoom = () => socket.emit('direct_chat:join', threadId);
  if (socket.connected) joinRoom();
  socket.on('connect', joinRoom);

  const msgHandler = (payload) => {
    if (payload && payload.threadId === threadId && typeof onMessage === 'function') {
      onMessage(payload);
    }
  };
  const readHandler = (payload) => {
    if (payload && payload.threadId === threadId && typeof onRead === 'function') {
      onRead(payload);
    }
  };
  const secDelHandler = (payload) => {
    if (payload && payload.threadId === threadId && typeof onSecurityDeleted === 'function') {
      onSecurityDeleted(payload);
    }
  };

  socket.on('direct_chat:new_message', msgHandler);
  socket.on('direct_chat:read', readHandler);
  socket.on('direct_chat:security_deleted', secDelHandler);

  return () => {
    socket.off('connect', joinRoom);
    socket.off('direct_chat:new_message', msgHandler);
    socket.off('direct_chat:read', readHandler);
    socket.off('direct_chat:security_deleted', secDelHandler);
    if (socket.connected) socket.emit('direct_chat:leave', threadId);
  };
}

/**
 * Langganan realtime seluruh inbox ChatMe milik pengguna / seller / admin
 */
export function subscribeDirectChatInboxSocket({ onMessage, onRead, onSecurityDeleted } = {}) {
  const socket = getSocket();
  if (!socket) return () => {};

  const msgHandler = (payload) => {
    if (payload && typeof onMessage === 'function') onMessage(payload);
  };
  const readHandler = (payload) => {
    if (payload && typeof onRead === 'function') onRead(payload);
  };
  const secDelHandler = (payload) => {
    if (payload && typeof onSecurityDeleted === 'function') onSecurityDeleted(payload);
  };

  socket.on('direct_chat:new_message', msgHandler);
  socket.on('direct_chat:read', readHandler);
  socket.on('direct_chat:security_deleted', secDelHandler);

  return () => {
    socket.off('direct_chat:new_message', msgHandler);
    socket.off('direct_chat:read', readHandler);
    socket.off('direct_chat:security_deleted', secDelHandler);
  };
}

/**
 * Langganan realtime pesanan masuk seller & pembaruan stok produk
 */
export function subscribeSellerOrdersSocket({ onOrderIncoming, onOrderUpdated, onProductUpdated } = {}) {
  const socket = getSocket();
  if (!socket) return () => {};

  const incHandler = (payload) => {
    const trx = payload?.newTrx || payload;
    if (trx && typeof onOrderIncoming === 'function') onOrderIncoming(trx);
  };
  const updHandler = (payload) => {
    if (payload && typeof onOrderUpdated === 'function') onOrderUpdated(payload);
  };
  const prodHandler = (payload) => {
    if (payload && typeof onProductUpdated === 'function') onProductUpdated(payload);
  };

  socket.on('seller:order_incoming', incHandler);
  socket.on('order:incoming', incHandler);
  socket.on('order:updated', updHandler);
  socket.on('seller:product_updated', prodHandler);

  return () => {
    socket.off('seller:order_incoming', incHandler);
    socket.off('order:incoming', incHandler);
    socket.off('order:updated', updHandler);
    socket.off('seller:product_updated', prodHandler);
  };
}
