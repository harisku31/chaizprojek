import React, { useEffect, useState } from 'react';
import SellerStorePage from './SellerStorePage';
import LoginGateModal from './LoginGateModal';
import ForgotPasswordModal from './ForgotPasswordModal';
import PasswordResetNoticeModal from './PasswordResetNoticeModal';
import ToastContainer from './ToastContainer';
import { subscribeUserSocket } from '../utils/socketClient';
import { syncUserWalletBalance } from '../utils/dompet';
import { playUserSuccessSound, playUserRejectSound } from '../utils/audioNotification';
import { formatRupiah } from '../utils/format';
import {
  checkActivePasswordResetNotice,
  isResetNoticeMatch,
  listenToPasswordResetUpdates,
  acknowledgeResetNotice
} from '../utils/passwordReset';
import { playUserNoticeSound } from '../utils/audioNotification';

/**
 * Aplikasi Portal Khusus Seller (/seller • seller.html)
 * Berjalan terpisah dari storefront utama sebagai domain/halaman khusus Pendaftaran & Pusat Toko Seller.
 */
export default function SellerPortalApp() {
  const [authUser, setAuthUser] = useState(() => {
    try {
      const raw = localStorage.getItem('chaiz_auth_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('chaiz_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [forgotPasswordIntent, setForgotPasswordIntent] = useState(null);
  const [activePasswordResetNotice, setActivePasswordResetNotice] = useState(null);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('chaiz_theme', theme);
    } catch {}
  }, [theme]);

  const showToast = (message, icon = 'fa-circle-check') => {
    const safeMsg =
      typeof message === 'string'
        ? message
        : message?.message || message?.error?.message || message?.code || 'Notifikasi';
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message: safeMsg, icon }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const handleUpdateUser = (patch) => {
    setAuthUser((prev) => {
      if (!prev) return null;
      const updated = { ...prev, ...patch };
      try {
        localStorage.setItem('chaiz_auth_user', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleLoginSuccess = (loggedUser) => {
    if (!loggedUser) return;
    setAuthUser(loggedUser);
    try {
      localStorage.setItem('chaiz_auth_user', JSON.stringify(loggedUser));
    } catch {}
  };

  // Re-run reset notice check when logged out
  useEffect(() => {
    if (authUser) return undefined;
    checkActivePasswordResetNotice({ authUser: null }).then((n) => n && setActivePasswordResetNotice(n)).catch(() => {});
    const unsubGuest = subscribeUserSocket(null, {
      onPasswordResetNotice: (payload) => {
        if (isResetNoticeMatch(payload, null)) {
          playUserNoticeSound();
          setActivePasswordResetNotice(payload);
        }
      }
    });
    const unsubResetUpdates = listenToPasswordResetUpdates(() => {
      checkActivePasswordResetNotice({ authUser: null }).then((n) => n && setActivePasswordResetNotice(n)).catch(() => {});
    });
    return () => {
      unsubGuest?.();
      unsubResetUpdates?.();
    };
  }, [authUser]);

  // Realtime sync status toko, gaji & pencairan di portal Seller terpisah
  useEffect(() => {
    if (!authUser) return undefined;

    syncUserWalletBalance(authUser)
      .then((bal) => {
        if (typeof bal === 'number' && !isNaN(bal)) {
          handleUpdateUser({ chaizMoney: bal });
        }
      })
      .catch(() => {});

    checkActivePasswordResetNotice({ authUser })
      .then((notice) => {
        if (notice) {
          setActivePasswordResetNotice(notice);
        } else if (authUser?.mustChangePassword) {
          setActivePasswordResetNotice({
            id: `forced_${authUser.id}`,
            userId: authUser.id,
            userEmail: authUser.email,
            accountName: authUser.name,
            username: authUser.username,
            tempPassword: '123456',
            status: 'reset_done'
          });
        }
      })
      .catch(() => {});

    const unsubSocket = subscribeUserSocket(
      authUser
        ? {
            userKey: authUser.id,
            userId: authUser.id,
            email: authUser.email,
            username: authUser.username
          }
        : null,
      {
        onPasswordResetNotice: (payload) => {
          if (isResetNoticeMatch(payload, authUser)) {
            playUserNoticeSound();
            showToast(
              `🔑 Admin telah mereset password @${payload.username} menjadi ${payload.tempPassword || '123456'}!`,
              'fa-key text-cyan'
            );
            setActivePasswordResetNotice(payload);
          }
        },
        onSellerStoreUpdated: (updatedStore) => {
          if (!updatedStore) return;
          const myId = authUser.id || '';
          const myEmail = (authUser.email || '').toLowerCase().trim();
          const isMine =
            (myId && updatedStore.id === myId) ||
            (myEmail && String(updatedStore.ownerEmail || '').toLowerCase().trim() === myEmail);
          if (!isMine) return;
          if (updatedStore.status === 'open') {
            playUserSuccessSound();
            showToast(`🎉 Toko "${updatedStore.storeName}" resmi disetujui Admin!`, 'fa-store text-success');
          } else if (updatedStore.status === 'rejected') {
            playUserRejectSound();
            showToast(`⚠️ Pendaftaran Toko ditolak Admin: ${updatedStore.rejectionReason || 'Cek data Anda.'}`, 'fa-circle-xmark text-danger');
          }
        },
        onSellerWithdrawalUpdated: (wd) => {
          if (!wd) return;
          const myId = authUser.id || '';
          const myEmail = (authUser.email || '').toLowerCase().trim();
          const isMine =
            (myId && (wd.userId === myId || wd.sellerStoreId === myId)) ||
            (myEmail && String(wd.userEmail || '').toLowerCase().trim() === myEmail);
          if (!isMine) return;
          syncUserWalletBalance(authUser).then((bal) => {
            if (typeof bal === 'number' && !isNaN(bal)) handleUpdateUser({ chaizMoney: bal });
          }).catch(() => {});
          if (wd.status === 'approved') {
            playUserSuccessSound();
            showToast(`💸 Pencairan ${formatRupiah(wd.amount)} via ${wd.methodLabel} sudah dicairkan Admin!`, 'fa-money-bill-transfer text-success');
          } else if (wd.status === 'rejected') {
            playUserRejectSound();
            showToast(`⚠️ Pencairan ${formatRupiah(wd.amount)} ditolak: ${wd.rejectReason || ''}`, 'fa-circle-xmark text-danger');
          }
        },
        onSellerWalletUpdated: (info) => {
          if (!info) return;
          const myId = authUser.id || '';
          const myEmail = (authUser.email || '').toLowerCase().trim();
          const isMine =
            (myId && info.userId === myId) ||
            (myEmail && String(info.email || '').toLowerCase().trim() === myEmail);
          if (isMine && typeof info.newBalance === 'number') {
            handleUpdateUser({ chaizMoney: info.newBalance });
            if (info.type === 'sale_credit') {
              playUserSuccessSound();
              showToast(
                `💰 Penjualan Lunas! +${formatRupiah(info.amount)} otomatis masuk ke Dompet Seller Anda!`,
                'fa-wallet text-success'
              );
            }
          }
        },
        onDepositUpdated: (dep) => {
          if (!dep || dep.status !== 'approved') return;
          syncUserWalletBalance(authUser).then((bal) => {
            if (typeof bal === 'number' && !isNaN(bal)) handleUpdateUser({ chaizMoney: bal });
          }).catch(() => {});
        }
      }
    );

    const unsubResetUpdates = listenToPasswordResetUpdates((ev) => {
      if (ev?.type === 'PASSWORD_RESET_EXECUTED' && ev.request && isResetNoticeMatch(ev.request, authUser)) {
        setActivePasswordResetNotice(ev.request);
      } else {
        checkActivePasswordResetNotice({ authUser }).then((n) => n && setActivePasswordResetNotice(n)).catch(() => {});
      }
    });

    return () => {
      unsubSocket?.();
      unsubResetUpdates?.();
    };
  }, [authUser?.id, authUser?.email, authUser?.username]);

  const navigateBackToMainProfile = () => {
    window.location.href = '/#profile';
  };

  const navigateBackToMainStore = () => {
    window.location.href = '/';
  };

  return (
    <div className="seller-portal-standalone-shell" data-theme={theme}>
      {/* Dedicated Top Header Portal Khusus Seller */}
      <header className="seller-portal-header">
        <div className="container seller-portal-header-inner">
          <div className="seller-portal-brand">
            <img src="/chaizz.png" alt="ChaizStore" className="seller-portal-logo" />
            <div>
              <span className="seller-portal-domain-pill">
                <i className="fa-solid fa-globe"></i> PORTAL KHUSUS SELLER CHAIZSTORE
              </span>
              <strong className="seller-portal-brand-title">ChaizStore Seller Center</strong>
            </div>
          </div>

          <div className="seller-portal-header-actions">
            <button
              type="button"
              className="btn-portal-theme"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap'}
            >
              <i className={`fa-solid ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}`}></i>
              <span>{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
            </button>

            {authUser && !authUser.usernameVerified && (
              <span
                className="seller-portal-cred-pill-danger"
                title="Demi keamanan, segera daftarkan Username & Password akun Anda"
              >
                <i className="fa-solid fa-triangle-exclamation"></i>
                <span>Wajib Isi Username</span>
              </span>
            )}

            {authUser ? (
              <div className="seller-portal-user-chip">
                <i className="fa-solid fa-user-check"></i>
                <span>{authUser.name || authUser.email}</span>
              </div>
            ) : (
              <button
                type="button"
                className="btn-portal-login"
                onClick={() => setIsLoginOpen(true)}
              >
                <i className="fa-solid fa-right-to-bracket"></i>
                <span>Masuk Akun</span>
              </button>
            )}

            <button
              type="button"
              className="btn-portal-back-main"
              onClick={navigateBackToMainProfile}
            >
              <i className="fa-solid fa-arrow-left"></i>
              <span>Kembali ke Profil ChaizStore</span>
            </button>
          </div>
        </div>
      </header>

      <main className="seller-portal-main">
        <SellerStorePage
          isStandalonePortal
          authUser={authUser}
          onUpdateUser={handleUpdateUser}
          onBackToProfile={navigateBackToMainProfile}
          onBackToStore={navigateBackToMainStore}
          onOpenLogin={() => setIsLoginOpen(true)}
          onOpenSellerMarketplace={() => {
            window.location.href = '/#katalog-seller';
          }}
          onShowToast={showToast}
        />
      </main>

      <LoginGateModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        onLoginSuccess={(loggedUser) => {
          handleLoginSuccess(loggedUser);
          if (loggedUser?.mustChangePassword) {
            checkActivePasswordResetNotice({ authUser: loggedUser })
              .then((notice) => {
                setActivePasswordResetNotice(
                  notice || {
                    id: `forced_${loggedUser.id}`,
                    userId: loggedUser.id,
                    userEmail: loggedUser.email,
                    accountName: loggedUser.name,
                    username: loggedUser.username,
                    tempPassword: '123456',
                    status: 'reset_done'
                  }
                );
              })
              .catch(() => {});
          }
        }}
        onOpenForgotPassword={(uname) => setForgotPasswordIntent({ initialUsername: uname || '' })}
        onShowToast={showToast}
      />

      <ForgotPasswordModal
        isOpen={Boolean(forgotPasswordIntent)}
        onClose={() => setForgotPasswordIntent(null)}
        authUser={authUser}
        initialUsername={forgotPasswordIntent?.initialUsername || ''}
        onShowToast={showToast}
      />

      <PasswordResetNoticeModal
        isOpen={Boolean(activePasswordResetNotice)}
        resetNotice={activePasswordResetNotice}
        authUser={authUser}
        onCompleted={(res) => {
          setActivePasswordResetNotice(null);
          if (res?.loggedInUser) {
            handleLoginSuccess(res.loggedInUser);
          } else if (res?.updatedUserFields) {
            handleUpdateUser(res.updatedUserFields);
          }
        }}
        onDismissTemporarily={() => {
          if (activePasswordResetNotice) {
            acknowledgeResetNotice(activePasswordResetNotice, { authUser, markCompleted: false });
          }
          setActivePasswordResetNotice(null);
        }}
        onShowToast={showToast}
      />

      <ToastContainer toasts={toasts} />
    </div>
  );
}
