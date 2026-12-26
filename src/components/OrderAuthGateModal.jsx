import React, { useState, useEffect } from 'react';
import {
  MIN_PASSWORD_LENGTH,
  PESANAN_UNLOCK_DURATION_MS,
  normalizeUsername,
  loginWithUsernameCredentials,
  setupUsernamePasswordVerification,
  verifyCurrentUserPassword,
  getAccountVerificationBadgeInfo
} from '../utils/userAuth';

const SESSION_UNLOCK_PREFIX = 'chaiz_pesanan_unlocked_';
const LOCAL_UNLOCK_PREFIX = 'chaiz_pesanan_unlock_24h_';

function getUnlockStorageKey(authUser, prefix = LOCAL_UNLOCK_PREFIX) {
  const userKey = authUser?.id || authUser?.userId || authUser?.email || 'user';
  return `${prefix}${String(userKey).toLowerCase().trim()}`;
}

export function getPesananUnlockRemainingMs(authUser) {
  if (!authUser) return 0;
  try {
    const key = getUnlockStorageKey(authUser, LOCAL_UNLOCK_PREFIX);
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    const expiresAt = Number(parsed?.expiresAt || 0);
    if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
      localStorage.removeItem(key);
      return 0;
    }
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      localStorage.removeItem(key);
      return 0;
    }
    return remaining;
  } catch {
    return 0;
  }
}

export function isPesananSessionUnlocked(authUser) {
  return getPesananUnlockRemainingMs(authUser) > 0;
}

export function markPesananSessionUnlocked(authUser) {
  if (!authUser) return;
  try {
    const key = getUnlockStorageKey(authUser, LOCAL_UNLOCK_PREFIX);
    const now = Date.now();
    localStorage.setItem(
      key,
      JSON.stringify({
        unlockedAt: now,
        expiresAt: now + PESANAN_UNLOCK_DURATION_MS
      })
    );
  } catch {}
}

export function clearPesananSessionUnlock(authUser = null) {
  try {
    if (authUser) {
      const localKey = getUnlockStorageKey(authUser, LOCAL_UNLOCK_PREFIX);
      localStorage.removeItem(localKey);
      const legacyKey = SESSION_UNLOCK_PREFIX + (authUser.id || authUser.email || 'user');
      sessionStorage.removeItem(legacyKey);
      return;
    }
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LOCAL_UNLOCK_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(SESSION_UNLOCK_PREFIX)) {
        sessionStorage.removeItem(k);
      }
    }
  } catch {}
}

/**
 * Gerbang Keamanan Pesanan & Verifikasi Username/Password Wajib Profil
 * - Mode 1 ('login'): Saat belum masuk akun / Gmail tidak tersedia, masuk memakai Username & Password
 * - Mode 2 ('setup'): Akun Gmail belum mendaftarkan Username & Password wajib di Profil -> daftarkan sekarang
 * - Mode 3 ('verify'): Saat klik Pesanan / Proses Pesanan -> masukkan Username & Password untuk membuka akses
 */
export default function OrderAuthGateModal({
  isOpen,
  onClose,
  authUser,
  intentLabel = 'Pesanan & Proses Pesanan',
  onLoginSuccess,
  onUpdateUser,
  onUnlocked,
  onSwitchToGoogleLogin,
  onGoToProfileSetup,
  onOpenForgotPassword,
  onShowToast
}) {
  const mode = !authUser ? 'login' : !authUser.usernameVerified ? 'setup' : 'verify';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setPassword('');
      setConfirmPassword('');
      setErrorMsg('');
      setShowPw(false);
      return;
    }
    if (mode === 'setup' && authUser) {
      setUsername(
        authUser.username ||
          (authUser.name ? authUser.name.toLowerCase().replace(/[^a-z0-9]/g, '_') : '')
      );
    } else if (mode === 'verify' && authUser?.username) {
      setUsername(authUser.username);
    } else {
      setUsername('');
    }
    setPassword('');
    setConfirmPassword('');
    setErrorMsg('');
  }, [isOpen, mode, authUser?.id, authUser?.username]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanUser = normalizeUsername(username);
    if (!cleanUser || cleanUser.length < 3) {
      setErrorMsg('Username minimal 3 karakter (huruf, angka, _ . -).');
      return;
    }
    if (!password) {
      setErrorMsg('Password wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await loginWithUsernameCredentials(cleanUser, password);
        setIsSubmitting(false);
        if (!res.matched || !res.user) {
          setErrorMsg(res.message || 'Username atau password salah.');
          return;
        }
        if (res.banned) {
          onLoginSuccess?.(res.user);
          onClose?.();
          return;
        }
        markPesananSessionUnlocked(res.user);
        onLoginSuccess?.(res.user);
        onShowToast?.(
          `✅ Berhasil masuk @${res.user.username || cleanUser}! Akses ${intentLabel} terbuka 24 jam tanpa minta password lagi.`,
          'fa-shield-check text-success'
        );
        onUnlocked?.(res.user);
        onClose?.();
        return;
      }

      if (mode === 'setup') {
        const res = await setupUsernamePasswordVerification(authUser, {
          username: cleanUser,
          password,
          confirmPassword
        });
        setIsSubmitting(false);
        if (!res.success) {
          setErrorMsg(res.message || 'Gagal mendaftarkan username & password.');
          return;
        }
        const nextUser = { ...authUser, ...res.updatedUserFields };
        onUpdateUser?.(res.updatedUserFields);
        markPesananSessionUnlocked(nextUser);
        onShowToast?.(
          `🔒 Username @${res.updatedUserFields.username} & password tersimpan! Akses ${intentLabel} aktif 24 jam.`,
          'fa-shield-check text-success'
        );
        onUnlocked?.(nextUser);
        onClose?.();
        return;
      }

      // Mode 'verify': cocokkan username akun aktif + verifikasi passwordnya
      const expectedLower = normalizeUsername(authUser.usernameLower || authUser.username || '').toLowerCase();
      if (expectedLower && cleanUser.toLowerCase() !== expectedLower) {
        setIsSubmitting(false);
        setErrorMsg(`Username harus sesuai akun Anda saat ini (@${authUser.username}).`);
        return;
      }

      const check = await verifyCurrentUserPassword(authUser, password);
      setIsSubmitting(false);
      if (!check.valid) {
        setErrorMsg(check.message || 'Password salah! Periksa kembali password Anda.');
        return;
      }

      markPesananSessionUnlocked(authUser);
      onShowToast?.(
        `🔓 Verifikasi berhasil! Password tidak akan diminta lagi selama 24 jam.`,
        'fa-circle-check text-success'
      );
      onUnlocked?.(authUser);
      onClose?.();
    } catch {
      setIsSubmitting(false);
      setErrorMsg('Terjadi kendala saat memverifikasi akun. Silakan coba lagi.');
    }
  };

  return (
    <div className="profile-modal-overlay" style={{ display: 'flex' }}>
      <div className="profile-modal-backdrop" onClick={() => !isSubmitting && onClose?.()} />
      <div className="profile-edit-modal-card order-auth-gate-card">
        <div className="modal-top-bar">
          <div className="modal-title-wrap">
            <i className="fa-solid fa-user-lock text-cyan"></i>
            <h3>
              {mode === 'login'
                ? 'Masuk Username & Password (Seller)'
                : mode === 'setup'
                ? 'Wajib Daftar Username & Password Seller'
                : 'Konfirmasi Akses Seller'}
            </h3>
          </div>
          <button
            type="button"
            className="btn-modal-close"
            onClick={() => !isSubmitting && onClose?.()}
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="profile-edit-form">
          {authUser && (() => {
            const badge = getAccountVerificationBadgeInfo(authUser);
            return (
              <div className={`order-gate-account-card ${badge.badgeClass}`}>
                <div className="order-gate-account-left">
                  {authUser.picture ? (
                    <img
                      src={authUser.picture}
                      alt={badge.displayName}
                      className="order-gate-account-avatar"
                      referrerPolicy="no-referrer"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                  ) : (
                    <div className="order-gate-account-avatar-fallback">
                      {badge.displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="order-gate-account-meta">
                    <div className="order-gate-account-name-row">
                      <strong>{badge.displayName}</strong>
                      <i
                        className={`${badge.iconClass} verified-check-icon ${badge.isBlueVerified ? 'is-blue' : 'is-green'}`}
                        title={badge.title}
                      ></i>
                      <span className={`verified-tier-pill ${badge.isBlueVerified ? 'is-blue' : 'is-green'}`}>
                        {badge.label}
                      </span>
                    </div>
                    <small>
                      {badge.handle ? `${badge.handle} • ` : ''}
                      {authUser.email || 'Akun ChaizStore'}
                    </small>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="pw-auth-step-box">
            <i className="fa-solid fa-shield-halved text-cyan" style={{ marginRight: '6px' }}></i>
            {mode === 'login' ? (
              <>
                Masukkan <strong>@username &amp; password</strong> akun Anda untuk membuka halaman &amp; memproses{' '}
                <strong>{intentLabel}</strong> (tetap bisa masuk walau Gmail tidak ada). Setelah masuk, tidak diminta password lagi selama <strong>24 jam</strong>.
              </>
            ) : mode === 'setup' ? (
              <>
                Akun Gmail Anda <strong>wajib mendaftarkan Username &amp; Password</strong> di Profil sebelum dapat membuka atau memproses{' '}
                <strong>{intentLabel}</strong>.
              </>
            ) : (
              <>
                Masukkan <strong>@username &amp; password</strong> Anda untuk memverifikasi dan melanjutkan{' '}
                <strong>{intentLabel}</strong>. Setelah terverifikasi, password <strong>tidak diminta lagi selama 24 jam</strong> dan muncul kembali setelah 24 jam.
              </>
            )}
          </div>

          <div className="form-group-item">
            <label className="form-item-label" htmlFor="orderGateUsername">
              <i className="fa-solid fa-at text-cyan"></i>
              <span>Username</span>
            </label>
            <div className="input-with-icon">
              <span className="input-icon-prefix">@</span>
              <input
                id="orderGateUsername"
                type="text"
                className="form-input-styled"
                placeholder="Contoh: chaiz_user"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoFocus={mode !== 'verify'}
                required
              />
            </div>
          </div>

          <div className="form-group-item">
            <div className="form-label-with-link">
              <label className="form-item-label" htmlFor="orderGatePassword">
                <i className="fa-solid fa-lock text-cyan"></i>
                <span>
                  {mode === 'setup' ? `Buat Password (Min. ${MIN_PASSWORD_LENGTH} Karakter)` : 'Password'}
                </span>
              </label>
              {mode !== 'setup' && (
                <button
                  type="button"
                  className="btn-forgot-pw-link"
                  onClick={() => onOpenForgotPassword?.(username || authUser?.username || '')}
                >
                  <i className="fa-solid fa-circle-question"></i> Lupa Password?
                </button>
              )}
            </div>
            <div className="input-with-icon">
              <span className="input-icon-prefix">
                <i className="fa-solid fa-key"></i>
              </span>
              <input
                id="orderGatePassword"
                type={showPw ? 'text' : 'password'}
                className="form-input-styled has-eye"
                placeholder={mode === 'setup' ? `Minimal ${MIN_PASSWORD_LENGTH} karakter` : 'Masukkan password Anda'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                minLength={mode === 'setup' ? MIN_PASSWORD_LENGTH : 1}
                autoFocus={mode === 'verify'}
                required
              />
              <button
                type="button"
                className="pw-eye-toggle-btn"
                onClick={() => setShowPw(!showPw)}
                aria-label="Lihat Password"
              >
                <i className={showPw ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye'}></i>
              </button>
            </div>
          </div>

          {mode === 'setup' && (
            <div className="form-group-item">
              <label className="form-item-label" htmlFor="orderGateConfirmPassword">
                <i className="fa-solid fa-check-double text-cyan"></i>
                <span>Ulangi Password</span>
              </label>
              <div className="input-with-icon">
                <span className="input-icon-prefix">
                  <i className="fa-solid fa-lock"></i>
                </span>
                <input
                  id="orderGateConfirmPassword"
                  type={showPw ? 'text' : 'password'}
                  className="form-input-styled"
                  placeholder="Ketik ulang password yang sama"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  required
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="pw-auth-alert-error">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="form-actions-row" style={{ flexWrap: 'wrap' }}>
            {mode === 'login' && onSwitchToGoogleLogin && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  onClose?.();
                  onSwitchToGoogleLogin();
                }}
              >
                <i className="fa-brands fa-google text-danger"></i> Login Google
              </button>
            )}
            {mode === 'setup' && onGoToProfileSetup && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  onClose?.();
                  onGoToProfileSetup();
                }}
              >
                Buka Halaman Profil
              </button>
            )}
            <button
              type="submit"
              className="btn btn-primary btn-save-profile"
              style={{ flex: 1 }}
              disabled={isSubmitting}
            >
              <i className={`fa-solid ${isSubmitting ? 'fa-spinner fa-spin' : 'fa-unlock-keyhole'}`}></i>
              <span>
                {isSubmitting
                  ? 'Memproses...'
                  : mode === 'login'
                  ? 'Masuk & Buka Pesanan'
                  : mode === 'setup'
                  ? 'Simpan & Lanjut Pesanan'
                  : 'Verifikasi & Proses Pesanan'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
