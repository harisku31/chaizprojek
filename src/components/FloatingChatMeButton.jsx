import React, { useEffect, useState } from 'react';
import { getActiveApprovedSellerStore, getChatPortalUrl } from '../utils/directChats';
import {
  fetchSellerIncomingOrdersMerged,
  listenToSellerUpdates,
  syncSellerStoresFromCloud
} from '../utils/sellerStores';
import { fetchDirectChatUnreadFromSql } from '../utils/sqlApi';
import { subscribeDirectChatInboxSocket, subscribeSellerOrdersSocket } from '../utils/socketClient';

/**
 * Tombol mengambang ChatMe + Pesanan Masuk (Oren Khusus Seller) di atas tombol Pesanan & CS Chaiz.
 * - Seller Toko terdaftar: melihat tombol OREN "Pesanan Masuk" (/chat?to=orders) & tombol OREN "ChatMe".
 * - Non-Seller: hanya melihat tombol ChatMe (non-oren) tanpa Pesanan Masuk seller.
 */
export default function FloatingChatMeButton({ authUser = null }) {
  const [sellerStore, setSellerStore] = useState(() => getActiveApprovedSellerStore(authUser));
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);

  const isSeller = Boolean(sellerStore);

  useEffect(() => {
    const syncRole = () => {
      setSellerStore(getActiveApprovedSellerStore(authUser));
    };
    syncRole();
    if (authUser) {
      syncSellerStoresFromCloud().then(syncRole).catch(() => {});
    }
    const unsub = listenToSellerUpdates(syncRole);
    window.addEventListener('storage', syncRole);
    return () => {
      unsub?.();
      window.removeEventListener('storage', syncRole);
    };
  }, [authUser?.id, authUser?.email]);

  useEffect(() => {
    if (!authUser?.id && !authUser?.email) {
      setUnreadCount(0);
      return undefined;
    }

    const refreshUnread = () => {
      fetchDirectChatUnreadFromSql({
        userId: authUser?.id || '',
        email: authUser?.email || '',
        sellerId: sellerStore?.id || ''
      })
        .then((res) => {
          if (res && typeof res.totalUnread === 'number') {
            setUnreadCount(res.totalUnread);
          }
        })
        .catch(() => {});
    };

    refreshUnread();
    const unsubSocket = subscribeDirectChatInboxSocket({
      onMessage: refreshUnread,
      onRead: refreshUnread
    });
    const timer = setInterval(refreshUnread, 25000);

    return () => {
      unsubSocket?.();
      clearInterval(timer);
    };
  }, [authUser?.id, authUser?.email, sellerStore?.id]);

  // Sinkron jumlah Pesanan Masuk yang menunggu diproses (khusus Seller)
  useEffect(() => {
    if (!isSeller || !sellerStore?.id) {
      setPendingOrdersCount(0);
      return undefined;
    }

    const refreshPendingOrders = () => {
      fetchSellerIncomingOrdersMerged(sellerStore.id, sellerStore.storeName || '')
        .then((list) => {
          if (Array.isArray(list)) {
            const pending = list.filter(
              (o) => o && o.status !== 'completed' && o.status !== 'rejected'
            ).length;
            setPendingOrdersCount(pending);
          }
        })
        .catch(() => {});
    };

    refreshPendingOrders();
    const unsubOrders = subscribeSellerOrdersSocket({
      onOrderIncoming: refreshPendingOrders,
      onOrderUpdated: refreshPendingOrders
    });
    window.addEventListener('chaiz_trx_updated', refreshPendingOrders);
    const handleStorage = (e) => {
      if (e?.key === 'chaiz_transactions') refreshPendingOrders();
    };
    window.addEventListener('storage', handleStorage);
    let bc = null;
    try {
      if ('BroadcastChannel' in window) {
        bc = new BroadcastChannel('chaiz_admin_sync');
        bc.onmessage = (ev) => {
          if (
            ev.data?.type === 'NEW_TRANSACTION' ||
            ev.data?.type === 'TRANSACTION_FULFILLED' ||
            ev.data?.type === 'TRANSACTION_REJECTED'
          ) {
            refreshPendingOrders();
          }
        };
      }
    } catch {}
    const timer = setInterval(refreshPendingOrders, 25000);

    return () => {
      unsubOrders?.();
      window.removeEventListener('chaiz_trx_updated', refreshPendingOrders);
      window.removeEventListener('storage', handleStorage);
      if (bc) bc.close();
      clearInterval(timer);
    };
  }, [isSeller, sellerStore?.id, sellerStore?.storeName]);

  return (
    <>
      {isSeller && (
        <a
          href={getChatPortalUrl({ to: 'orders' })}
          id="floatingSellerOrdersBtn"
          className="floating-seller-orders-btn"
          title={`Pesanan Masuk (${sellerStore.storeName}) — Proses Pesanan Seperti Admin`}
          aria-label="Buka Pesanan Masuk Seller"
        >
          <div className="floating-pill-icon seller-orders-pill-icon">
            <i className="fa-solid fa-inbox"></i>
            {pendingOrdersCount > 0 && (
              <span className="chatme-notif-badge">
                {pendingOrdersCount > 99 ? '99+' : pendingOrdersCount}
              </span>
            )}
          </div>
          <div className="floating-pill-text">
            <span className="floating-pill-title">Pesanan Masuk</span>
            <span className="floating-pill-sub">
              {pendingOrdersCount > 0 ? `${pendingOrdersCount} Menunggu` : 'Khusus Seller'}
            </span>
          </div>
        </a>
      )}

      <a
        href={getChatPortalUrl()}
        id="floatingChatMeBtn"
        className={`floating-chatme-btn ${isSeller ? 'is-seller-orange' : 'is-buyer-theme'}`}
        title={
          isSeller
            ? `ChatMe Seller (${sellerStore.storeName}) — Chat Pelanggan, CS Chaiz & Developer Admin`
            : 'ChatMe — Chat Toko Seller, CS Chaiz & Developer Admin'
        }
        aria-label="Buka Halaman ChatMe"
      >
        <div className="floating-pill-icon chatme-pill-icon">
          <i className="fa-solid fa-comments"></i>
          {unreadCount > 0 && (
            <span className="chatme-notif-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
          )}
        </div>
        <div className="floating-pill-text">
          <span className="floating-pill-title">ChatMe</span>
          <span className="floating-pill-sub">
            {unreadCount > 0
              ? `${unreadCount} Pesan Baru`
              : isSeller
              ? 'Chat Pembeli'
              : 'Chat Toko & CS'}
          </span>
        </div>
      </a>
    </>
  );
}
