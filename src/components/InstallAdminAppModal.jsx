import React, { useState, useEffect } from 'react';

export default function InstallAdminAppModal({
  isOpen,
  onClose,
  onShowToast,
  deferredPrompt: externalDeferredPrompt,
  isInstalled: externalIsInstalled,
  onClearDeferredPrompt
}) {
  const [localPrompt, setLocalPrompt] = useState(externalDeferredPrompt || null);
  const [isInstalled, setIsInstalled] = useState(Boolean(externalIsInstalled));
  const [notifPermission, setNotifPermission] = useState(() => {
    try {
      return typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    } catch {
      return 'unsupported';
    }
  });
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setLocalPrompt(externalDeferredPrompt || window.deferredAdminPwaPrompt || null);
  }, [externalDeferredPrompt, isOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    setIsInstalled(Boolean(externalIsInstalled || standalone));
  }, [externalIsInstalled, isOpen]);

  if (!isOpen) return null;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isInAppBrowser = /(Instagram|FBAN|FBAV|Line|WhatsApp|TikTok)/i.test(ua);
  const adminUrl = typeof window !== 'undefined' ? `${window.location.origin}/admin` : '/admin';
  const activePrompt = localPrompt || (typeof window !== 'undefined' ? window.deferredAdminPwaPrompt : null);

  const handleInstallNow = async () => {
    if (activePrompt) {
      try {
        activePrompt.prompt();
        const choice = await activePrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          onShowToast?.('Mengunduh & memasang aplikasi ChaizAdmin ke HP...', 'fa-arrow-down', 'success');
        }
      } catch {}
      setLocalPrompt(null);
      if (typeof window !== 'undefined') {
        window.deferredAdminPwaPrompt = null;
      }
      onClearDeferredPrompt?.();
      return;
    }

    if (isIos) {
      onShowToast?.(
        'Di iPhone Safari: ketuk ikon Bagikan (kotak + panah atas) lalu pilih "Tambah ke Layar Utama".',
        'fa-mobile-screen-button',
        'info'
      );
      return;
    }

    onShowToast?.(
      'Buka menu titik 3 di Chrome kanan atas -> pilih "Tambahkan ke Layar Utama" / "Install Aplikasi".',
      'fa-circle-info',
      'info'
    );
  };

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onShowToast?.('Browser ini belum mendukung notifikasi sistem.', 'fa-bell-slash', 'warning');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        const reg = 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration('/admin')
          : null;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification('ChaizAdmin Aktif!', {
            body: 'Notifikasi pesanan masuk & chat pelanggan siap muncul di HP Anda.',
            icon: '/admin-icon-192.png',
            badge: '/admin-icon-192.png',
            tag: 'chaizadmin-test'
          });
        } else {
          new Notification('ChaizAdmin Aktif!', {
            body: 'Notifikasi pesanan masuk & chat pelanggan siap muncul di HP Anda.',
            icon: '/admin-icon-192.png'
          });
        }
        onShowToast?.('Notifikasi sistem HP berhasil diaktifkan!', 'fa-bell', 'success');
      } else if (perm === 'denied') {
        onShowToast?.('Izin notifikasi diblokir. Aktifkan lewat Setelan Situs di browser HP.', 'fa-bell-slash', 'warning');
      }
    } catch {
      onShowToast?.('Gagal mengaktifkan notifikasi di browser ini.', 'fa-triangle-exclamation', 'warning');
    }
  };

  const handleCopyAdminLink = async () => {
    try {
      await navigator.clipboard.writeText(adminUrl);
      setCopiedLink(true);
      onShowToast?.('Link aplikasi Admin (/admin) disalin!', 'fa-copy', 'success');
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      onShowToast?.(`Salin manual link: ${adminUrl}`, 'fa-link', 'info');
    }
  };

  return (
    <div className="admin-modal-overlay admin-install-modal-overlay" style={{ zIndex: 10000 }} onClick={onClose}>
      <div
        className="admin-modal-box admin-install-modal-box"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-admin-app-title"
      >
        <div className="admin-modal-header admin-install-modal-head">
          <div className="admin-install-head-left">
            <div className="admin-install-app-icon-wrap">
              <img src="/admin-icon-192.png" alt="ChaizAdmin App Icon" />
            </div>
            <div>
              <span className="admin-install-kicker">
                <i className="fa-solid fa-shield-halved"></i> APLIKASI KHUSUS ADMIN
              </span>
              <h3 id="install-admin-app-title">Download App ChaizAdmin</h3>
              <p>Aplikasi mandiri khusus halaman Admin (/admin) untuk HP Android &amp; iPhone.</p>
            </div>
          </div>
          <button type="button" className="admin-modal-close" onClick={onClose} aria-label="Tutup">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="admin-modal-body admin-install-modal-body">
          {isInAppBrowser && (
            <div className="admin-install-alert-box">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <div>
                <strong>Dibuka dari browser dalam aplikasi (WA/IG/TikTok)</strong>
                <p>Salin link di bawah lalu buka di <strong>Google Chrome</strong> (Android) atau <strong>Safari</strong> (iPhone) agar tombol pasang app muncul.</p>
              </div>
            </div>
          )}

          <div className="admin-install-perks-grid">
            <div className="admin-install-perk-item">
              <i className="fa-solid fa-layer-group"></i>
              <div>
                <strong>Terpisah dari Toko</strong>
                <small>Ikon &amp; shortcut sendiri khusus Admin</small>
              </div>
            </div>
            <div className="admin-install-perk-item">
              <i className="fa-solid fa-bolt"></i>
              <div>
                <strong>Shortcut Cepat</strong>
                <small>Tahan ikon: Pesanan, Chat, Deposit</small>
              </div>
            </div>
            <div className="admin-install-perk-item">
              <i className="fa-solid fa-maximize"></i>
              <div>
                <strong>Layar Penuh HP</strong>
                <small>Tanpa address bar, hemat memori</small>
              </div>
            </div>
          </div>

          <button
            type="button"
            className={`admin-install-primary-btn ${isInstalled ? 'is-installed' : ''}`}
            onClick={handleInstallNow}
            disabled={isInstalled}
          >
            <i className={`fa-solid ${isInstalled ? 'fa-circle-check' : 'fa-download'}`}></i>
            <span>
              {isInstalled
                ? 'Aplikasi ChaizAdmin Sudah Terpasang di Perangkat Ini'
                : activePrompt
                ? 'Download & Pasang ChaizAdmin Sekarang'
                : isIos
                ? 'Lihat Cara Pasang di iPhone (Safari)'
                : 'Pasang ChaizAdmin ke Layar Utama HP'}
            </span>
          </button>

          <div className="admin-install-notif-card">
            <div className="admin-install-notif-info">
              <strong>
                <i className="fa-solid fa-bell text-emerald"></i> Notifikasi Pesanan &amp; Chat di HP
              </strong>
              <small>
                {notifPermission === 'granted'
                  ? 'Aktif — notifikasi pesanan & chat baru muncul di bar HP.'
                  : notifPermission === 'denied'
                  ? 'Diblokir — aktifkan lewat Setelan Izin Situs pada browser.'
                  : 'Aktifkan izin agar pesan & order baru langsung berbunyi & muncul di layar.'}
              </small>
            </div>
            <button
              type="button"
              className="admin-install-notif-btn"
              onClick={handleEnableNotifications}
            >
              <i className={`fa-solid ${notifPermission === 'granted' ? 'fa-vial-circle-check' : 'fa-bell'}`}></i>
              <span>{notifPermission === 'granted' ? 'Tes Notif' : 'Aktifkan'}</span>
            </button>
          </div>

          <div className="admin-install-guide-card">
            <div className="admin-install-guide-title">
              <i className="fa-solid fa-book-open"></i>
              <span>Panduan Pasang di HP (Gratis &amp; Instan)</span>
            </div>
            <ul>
              <li>
                <strong>Android (Chrome / Edge):</strong> Ketuk ikon titik 3 (⋮) kanan atas &rarr; pilih{' '}
                <em>"Install Aplikasi"</em> atau <em>"Tambahkan ke Layar Utama"</em> &rarr; ketuk <strong>Install</strong>.
              </li>
              <li>
                <strong>iPhone / iPad (Safari):</strong> Ketuk tombol <em>Bagikan (Share)</em> di bawah &rarr; pilih{' '}
                <em>"Tambah ke Layar Utama"</em> &rarr; beri nama <strong>ChaizAdmin</strong> &rarr; ketuk <strong>Tambah</strong>.
              </li>
            </ul>
          </div>

          <div className="admin-install-link-row">
            <code>{adminUrl}</code>
            <button type="button" onClick={handleCopyAdminLink}>
              <i className={`fa-solid ${copiedLink ? 'fa-check' : 'fa-copy'}`}></i>
              <span>{copiedLink ? 'Tersalin' : 'Salin Link'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
