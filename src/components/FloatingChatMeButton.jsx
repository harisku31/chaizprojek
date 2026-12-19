import React, { useEffect, useState } from 'react';
import { getActiveApprovedSellerStore, getChatPortalUrl } from '../utils/directChats';
import { listenToSellerUpdates, syncSellerStoresFromCloud } from '../utils/sellerStores';
import { fetchDirectChatUnreadFromSql } from '../utils/sqlApi';
import { subscribeDirectChatInboxSocket } from '../utils/socketClient';

/**
 * Tombol mengambang ChatMe di atas tombol Pesanan & CS Chaiz.
 * - Jika akun adalah Seller Toko terdaftar -> WARNA OREN (khas Seller).
 * - Jika akun bukan Seller -> WARNA NON-OREN (Indigo / Biru-Ungu).
 * Saat diklik, berpindah ke halaman/domain khusus chatting (/chat).
 */
export default function FloatingChatMeButton({ authUser = null }) {
  const [sellerStore, setSellerStore] = useState(() => getActiveApprovedSellerStore(authUser));
  const [unreadCount, setUnreadCount] = useState(0);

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

  return (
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
  );
}
