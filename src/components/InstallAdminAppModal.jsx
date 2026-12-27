import React, { useState, useEffect, useRef } from 'react';

export default function InstallAdminAppModal({
  isOpen,
  onClose,
  onShowToast,
  deferredPrompt: externalDeferredPrompt,
  isInstalled: externalIsInstalled,
  onClearDeferredPrompt,
  apkReady: externalApkReady,
  onRefreshApkStatus
}) {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser = /(Instagram|FBAN|FBAV|Line|WhatsApp|TikTok|\bwv\b)/i.test(ua);

  const [activeTab, setActiveTab] = useState(() => (isIos ? 'pwa' : 'apk'));
  const [localPrompt, setLocalPrompt] = useState(() =>
    externalDeferredPrompt || (typeof window !== 'undefined' ? window.deferredAdminPwaPrompt || null : null)
  );
  const [isInstalled, setIsInstalled] = useState(Boolean(externalIsInstalled));
  const [apkStatus, setApkStatus] = useState(() => (externalApkReady ? 'ready' : 'checking')); // 'checking' | 'ready' | 'building'
  const [swState, setSwState] = useState('checking');
  const [inlineNotice, setInlineNotice] = useState(null);
  const [highlightGuide, setHighlightGuide] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() => {
    try {
      return typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    } catch {
      return 'unsupported';
    }
  });
  const [copiedLink, setCopiedLink] = useState(false);
  const guideCardRef = useRef(null);
  const noticeRef = useRef(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pathname =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
      ? window.location.pathname
      : '/admin';
  const adminUrl = origin ? `${origin}${pathname}` : '/admin';
  const hostAndPath = typeof window !== 'undefined' ? `${window.location.host}${pathname}` : '';
  const chromeIntentUrl =
    isAndroid && hostAndPath
      ? `intent://${hostAndPath}#Intent;scheme=${window.location.protocol.replace(':', '') || 'https'};package=com.android.chrome;end`
      : '';

  const checkApkFile = async (showNotice = false) => {
    setApkStatus('checking');
    try {
      const res = await fetch('/ChaizAdmin.apk', { method: 'HEAD', cache: 'no-store' });
      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !contentType.includes('text/html')) {
        setApkStatus('ready');
        onRefreshApkStatus?.(true);
        if (showNotice) {
          setInlineNotice({
            tone: 'success',
            title: 'File ChaizAdmin.apk Siap Di-download!',
            message: 'Tekan tombol Download ChaizAdmin.apk di atas untuk langsung mengunduh installer ke HP.'
          });
        }
        return true;
      }
    } catch {}
    setApkStatus('building');
    onRefreshApkStatus?.(false);
    if (showNotice) {
      setInlineNotice({
        tone: 'info',
        title: 'File .APK Masih Dalam Proses Build di GitHub Actions',
        message: 'Proses build otomatis memakan waktu ±1-2 menit setelah update. Coba tekan Cek Lagi sebentar lagi atau pakai tab Pasang via Browser (PWA).'
      });
    }
    return false;
  };

  useEffect(() => {
    const syncPrompt = (ev) => {
      const candidate = ev?.detail || externalDeferredPrompt || window.deferredAdminPwaPrompt || null;
      if (candidate) setLocalPrompt(candidate);
    };
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      window.deferredAdminPwaPrompt = e;
      setLocalPrompt(e);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setLocalPrompt(null);
      setInlineNotice({
        tone: 'success',
        title: 'ChaizAdmin Berhasil Terpasang!',
        message: 'Ikon ChaizAdmin sudah ditambahkan ke layar utama HP Anda.'
      });
    };

    syncPrompt();
    window.addEventListener('chaiz-admin-bip', syncPrompt);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    window.addEventListener('chaiz-admin-installed', handleInstalled);

    return () => {
      window.removeEventListener('chaiz-admin-bip', syncPrompt);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      window.removeEventListener('chaiz-admin-installed', handleInstalled);
    };
  }, [externalDeferredPrompt, isOpen]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return undefined;
    setInlineNotice(null);
    setHighlightGuide(false);
    checkApkFile(false);

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    setIsInstalled(Boolean(externalIsInstalled || standalone));

    if (!('serviceWorker' in navigator)) {
      setSwState('unsupported');
      return undefined;
    }

    let cancelled = false;
    const inspectSw = async () => {
      try {
        const ctrlUrl = navigator.serviceWorker.controller?.scriptURL || '';
        const reg = await navigator.serviceWorker.getRegistration('/admin');
        if (ctrlUrl && ctrlUrl.includes('/sw.js') && !ctrlUrl.includes('/admin-sw.js')) {
          if (!cancelled) setSwState('root-conflict');
          return;
        }
        if (reg && (reg.active || reg.waiting || reg.installing)) {
          if (!cancelled) setSwState(ctrlUrl.includes('admin-sw.js') || reg.active ? 'ready' : 'registering');
          return;
        }
        if (window.location.port !== '3000' && window.location.port !== '5173') {
          await navigator.serviceWorker.register('/admin-sw.js', {
            scope: '/admin',
            updateViaCache: 'none'
          });
        }
        if (!cancelled) setSwState('registering');
      } catch {
        if (!cancelled) setSwState('registering');
      }
    };
    inspectSw();
    return () => {
      cancelled = true;
    };
  }, [isOpen, externalIsInstalled]);

  if (!isOpen) return null;

  const activePrompt = localPrompt || externalDeferredPrompt || (typeof window !== 'undefined' ? window.deferredAdminPwaPrompt : null);

  const revealFallbackGuide = (notice) => {
    setInlineNotice(notice);
    setHighlightGuide(true);
    setTimeout(() => {
      noticeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      guideCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleApkDownloadClick = () => {
    try {
      if (origin && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(adminUrl).catch(() => {});
      }
    } catch {}
    setInlineNotice({
      tone: 'success',
      title: 'Mengunduh File ChaizAdmin.apk...',
      message: 'Buka file ChaizAdmin.apk dari bilah unduhan HP lalu tekan Install. Link halaman Admin Anda juga disalin ke clipboard jika dibutuhkan saat membuka pertama kali.'
    });
    onShowToast?.('Mengunduh ChaizAdmin.apk ke perangkat Anda...', 'fa-download', 'success');
  };

  const handleInstallNow = async () => {
    if (activePrompt) {
      try {
        await activePrompt.prompt();
        const choice = await activePrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setInlineNotice({
            tone: 'success',
            title: 'Mengunduh & Memasang ChaizAdmin...',
            message: 'Tunggu beberapa detik, ikon ChaizAdmin sedang dibuat di layar utama HP Anda.'
          });
          onShowToast?.('Mengunduh & memasang aplikasi ChaizAdmin ke HP...', 'fa-arrow-down', 'success');
        } else {
          setInlineNotice({
            tone: 'info',
            title: 'Pemasangan Dibatalkan',
            message: 'Anda dapat mencoba tab File APK (.APK) atau ketuk titik 3 browser.'
          });
        }
      } catch {
        revealFallbackGuide({
          tone: 'warning',
          title: 'Popup Browser Tidak Muncul Otomatis',
          message: 'Gunakan tab Download File APK (.APK) di sebelah atau ikuti panduan menu browser di bawah.'
        });
      }
      setLocalPrompt(null);
      if (typeof window !== 'undefined') {
        window.deferredAdminPwaPrompt = null;
      }
      onClearDeferredPrompt?.();
      return;
    }

    if (isInAppBrowser) {
      revealFallbackGuide({
        tone: 'warning',
        title: 'Browser WhatsApp / Sosmed Membatasi Install Otomatis',
        message: isAndroid
          ? 'Ketuk tombol "Buka di Google Chrome" di bawah, atau download File APK (.APK) di tab sebelah.'
          : 'Salin link /admin di bawah lalu buka lewat Safari atau Google Chrome.'
      });
      return;
    }

    if (isIos) {
      const iosMsg = 'Di iPhone/iPad (Safari): ketuk tombol Bagikan (kotak + panah atas), lalu pilih "Tambah ke Layar Utama" -> Tambah.';
      revealFallbackGuide({
        tone: 'info',
        title: 'Cara Pasang ChaizAdmin di iPhone / iPad',
        message: iosMsg
      });
      onShowToast?.(iosMsg, 'fa-mobile-screen-button', 'info');
      return;
    }

    const chromeMsg =
      'Jika aplikasi toko utama ChaizStore sudah terpasang di HP, Chrome menahan popup otomatis kedua. Gunakan tab Download File APK (.APK) atau ketuk titik 3 Chrome -> Tambahkan ke layar utama.';
    revealFallbackGuide({
      tone: 'info',
      title: 'Gunakan File APK (.APK) atau Menu Browser Chrome',
      message: chromeMsg
    });
    onShowToast?.(chromeMsg, 'fa-circle-info', 'info');
  };

  const handleRepairAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const r of regs) {
          if (r.active?.scriptURL?.endsWith('/sw.js')) {
            await r.update().catch(() => {});
          }
        }
        await navigator.serviceWorker.register('/admin-sw.js', {
          scope: '/admin',
          updateViaCache: 'none'
        });
      }
      window.location.reload();
    } catch {
      window.location.reload();
    }
  };

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      const msg = 'Browser ini belum mendukung notifikasi sistem.';
      setInlineNotice({ tone: 'warning', title: 'Tidak Didukung', message: msg });
      onShowToast?.(msg, 'fa-bell-slash', 'warning');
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
        onShowToast?.('Izin notifikasi diblokir. Aktifkan lewat Setelan Izin Situs di browser HP.', 'fa-bell-slash', 'warning');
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
          {/* Tab Switcher: Download APK Android vs Pasang Browser (PWA) */}
          <div className="admin-install-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'apk'}
              className={`admin-install-tab-btn ${activeTab === 'apk' ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTab('apk');
                setInlineNotice(null);
              }}
            >
              <i className="fa-brands fa-android"></i>
              <span>File APK (.APK)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pwa'}
              className={`admin-install-tab-btn ${activeTab === 'pwa' ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTab('pwa');
                setInlineNotice(null);
              }}
            >
              <i className="fa-solid fa-mobile-screen-button"></i>
              <span>Pasang Browser (PWA)</span>
            </button>
          </div>

          <div className="admin-install-perks-grid">
            <div className="admin-install-perk-item">
              <i className="fa-solid fa-layer-group"></i>
              <div>
                <strong>Terpisah dari Toko</strong>
                <small>Ikon &amp; aplikasi khusus Admin</small>
              </div>
            </div>
            <div className="admin-install-perk-item">
              <i className="fa-solid fa-bolt"></i>
              <div>
                <strong>Fullscreen Admin</strong>
                <small>Tanpa address bar, cepat &amp; ringan</small>
              </div>
            </div>
            <div className="admin-install-perk-item">
              <i className="fa-solid fa-volume-high"></i>
              <div>
                <strong>Bel &amp; Notif Realtime</strong>
                <small>Order masuk &amp; chat langsung bunyi</small>
              </div>
            </div>
          </div>

          {activeTab === 'apk' && (
            <>
              {apkStatus === 'ready' ? (
                <a
                  href="/ChaizAdmin.apk"
                  download="ChaizAdmin.apk"
                  onClick={handleApkDownloadClick}
                  className="admin-install-primary-btn"
                >
                  <i className="fa-solid fa-file-arrow-down"></i>
                  <span>Download ChaizAdmin.apk Sekarang</span>
                </a>
              ) : (
                <button
                  type="button"
                  className="admin-install-primary-btn"
                  onClick={() => checkApkFile(true)}
                  disabled={apkStatus === 'checking'}
                >
                  <i className={`fa-solid ${apkStatus === 'checking' ? 'fa-spinner fa-spin' : 'fa-arrows-rotate'}`}></i>
                  <span>
                    {apkStatus === 'checking'
                      ? 'Mengecek File ChaizAdmin.apk...'
                      : 'Cek & Download ChaizAdmin.apk'}
                  </span>
                </button>
              )}

              <div className="admin-install-guide-card">
                <div className="admin-install-guide-title">
                  <i className="fa-brands fa-android text-emerald"></i>
                  <span>Cara Install File ChaizAdmin.apk di HP Android</span>
                </div>
                <ul>
                  <li>
                    Tekan <strong>Download ChaizAdmin.apk Sekarang</strong> — file otomatis ter-download ke folder <em>Download</em> HP Anda.
                  </li>
                  <li>
                    Buka file tersebut lalu pilih <strong>Install</strong> (jika diminta Chrome, izinkan <em>"Pasang dari sumber ini"</em>).
                  </li>
                  <li>
                    Aplikasi <strong>ChaizAdmin</strong> berdiri sendiri dan tidak bentrok meski aplikasi <strong>ChaizStore</strong> sudah terpasang di HP yang sama.
                  </li>
                </ul>
              </div>
            </>
          )}

          {activeTab === 'pwa' && (
            <>
              {isInAppBrowser && (
                <div className="admin-install-alert-box">
                  <i className="fa-solid fa-triangle-exclamation"></i>
                  <div>
                    <strong>Dibuka dari browser dalam aplikasi (WA/IG/TikTok)</strong>
                    <p>Gunakan tab <strong>File APK (.APK)</strong> atau buka halaman ini di Google Chrome / Safari.</p>
                    {chromeIntentUrl && (
                      <a href={chromeIntentUrl} className="admin-install-open-chrome-btn">
                        <i className="fa-brands fa-chrome"></i>
                        <span>Buka di Google Chrome Sekarang</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

              {swState === 'root-conflict' && !isInstalled && (
                <div className="admin-install-alert-box">
                  <i className="fa-solid fa-arrows-rotate"></i>
                  <div>
                    <strong>Engine ChaizAdmin Perlu Disegarkan 1x</strong>
                    <p>Browser masih memakai cache halaman toko lama. Tekan tombol di bawah agar installer ChaizAdmin aktif.</p>
                    <button
                      type="button"
                      className="admin-install-sw-fix-btn"
                      onClick={handleRepairAndReload}
                    >
                      <i className="fa-solid fa-bolt"></i>
                      <span>Aktifkan Installer &amp; Muat Ulang</span>
                    </button>
                  </div>
                </div>
              )}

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
                    ? 'Pasang ChaizAdmin Sekarang'
                    : isIos
                    ? 'Cara Pasang di iPhone (Safari)'
                    : 'Pasang ChaizAdmin via Chrome'}
                </span>
              </button>

              {inlineNotice && (
                <div ref={noticeRef} className={`admin-install-inline-notice is-${inlineNotice.tone || 'info'}`}>
                  <i
                    className={`fa-solid ${
                      inlineNotice.tone === 'success'
                        ? 'fa-circle-check'
                        : inlineNotice.tone === 'warning'
                        ? 'fa-triangle-exclamation'
                        : 'fa-circle-info'
                    }`}
                  ></i>
                  <div>
                    <strong>{inlineNotice.title}</strong>
                    <p>{inlineNotice.message}</p>
                  </div>
                </div>
              )}

              <div
                ref={guideCardRef}
                className={`admin-install-guide-card ${highlightGuide ? 'is-highlighted' : ''}`}
              >
                <div className="admin-install-guide-title">
                  <i className="fa-solid fa-book-open"></i>
                  <span>Panduan Pasang di HP (iPhone &amp; Android)</span>
                </div>
                <ul>
                  <li>
                    <strong>Android (Chrome / Edge):</strong> Ketuk ikon titik 3 (⋮) kanan atas &rarr; pilih{' '}
                    <em>"Install aplikasi"</em> atau <em>"Tambahkan ke layar utama"</em> &rarr; ketuk <strong>Install</strong>.
                  </li>
                  <li>
                    <strong>iPhone / iPad (Safari):</strong> Ketuk tombol <em>Bagikan (Share)</em> di bawah &rarr; pilih{' '}
                    <em>"Tambah ke Layar Utama"</em> &rarr; beri nama <strong>ChaizAdmin</strong> &rarr; ketuk <strong>Tambah</strong>.
                  </li>
                </ul>
              </div>
            </>
          )}

          {activeTab === 'apk' && inlineNotice && (
            <div ref={noticeRef} className={`admin-install-inline-notice is-${inlineNotice.tone || 'info'}`}>
              <i
                className={`fa-solid ${
                  inlineNotice.tone === 'success'
                    ? 'fa-circle-check'
                    : inlineNotice.tone === 'warning'
                    ? 'fa-triangle-exclamation'
                    : 'fa-circle-info'
                }`}
              ></i>
              <div>
                <strong>{inlineNotice.title}</strong>
                <p>{inlineNotice.message}</p>
              </div>
            </div>
          )}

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
