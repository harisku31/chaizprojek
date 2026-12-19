import React, { useState, useEffect } from 'react';
import { getActiveNotificationCount } from '../utils/transactions';

export default function QuickSettingMenu({ onSwitchTab, activeTab = 'store', authUser = null }) {
  const [notificationCount, setNotificationCount] = useState(0);

  useEffect(() => {
    const updateNotif = () => {
      setNotificationCount(getActiveNotificationCount(authUser));
    };
    updateNotif();

    let bc = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('chaiz_admin_sync');
        bc.onmessage = () => {
          updateNotif();
        };
      }
    } catch (e) {}

    const handleStorage = (e) => {
      if (e.key === 'chaiz_transactions' || (e.key && e.key.startsWith('chaiz_user_trx_'))) {
        updateNotif();
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('chaiz_trx_updated', updateNotif);
    window.addEventListener('chaiz_notifications_read', updateNotif);

    return () => {
      if (bc) bc.close();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('chaiz_trx_updated', updateNotif);
      window.removeEventListener('chaiz_notifications_read', updateNotif);
    };
  }, [authUser]);

  return (
    <button
      type="button"
      className={`floating-transaksi-btn ${activeTab === 'transaksi' ? 'active' : ''}`}
      id="floatingTransaksiBtn"
      onClick={() => onSwitchTab?.('transaksi')}
      title="Riwayat Transaksi & Akun Anda"
      aria-label="Riwayat Transaksi"
    >
      <div className="floating-pill-icon transaksi-pill-icon">
        <i className="fa-solid fa-receipt"></i>
        {notificationCount > 0 && (
          <span className="transaksi-notif-badge">{notificationCount}</span>
        )}
      </div>
      <div className="floating-pill-text">
        <span className="floating-pill-title">Pesanan</span>
        <span className="floating-pill-sub">
          {notificationCount > 0 ? `${notificationCount} Baru` : 'Proses Pesanan'}
        </span>
      </div>
    </button>
  );
}
