import React, { useState, useEffect } from 'react';
import { submitForgotPasswordRequest } from '../utils/passwordReset';
import { normalizeUsername } from '../utils/userAuth';

/**
 * Formulir Ringkas Lupa Password
 * Isi Nama / Nama Akun, @username, & Password Terakhir yang Diingat -> Klik Ajukan ->
 * Masuk otomatis ke Admin -> Menu Seller Toko (Fitur Khusus Akun: Reset Password).
 */
export default function ForgotPasswordModal({
  isOpen,
  onClose,
  authUser = null,
  initialUsername = '',
  onSubmitted,
  onShowToast
}) {
  const [accountName, setAccountName] = useState('');
  const [username, setUsername] = useState('');
  const [lastPassword, setLastPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAccountName(authUser?.name || '');
    setUsername(initialUsername || authUser?.username || '');
    setLastPassword('');
    setErrorMsg('');
  }, [isOpen, authUser?.name, authUser?.username, initialUsername]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanName = accountName.trim();
    const cleanUser = normalizeUsername(username);
    if (!cleanName || cleanName.length < 2) {
      setErrorMsg('Harap isi Nama Anda / Nama Akun.');
      return;
    }
    if (!cleanUser || cleanUser.length < 3) {
      setErrorMsg('Harap isi Username yang benar (minimal 3 karakter).');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitForgotPasswordRequest({
        accountName: cleanName,
        username: cleanUser,
        lastRememberedPassword: lastPassword.trim(),
        authUser
      });
      setIsSubmitting(false);
      if (!res.success) {
        setErrorMsg(res.message || 'Gagal mengajukan permintaan reset password.');
        return;
      }

      onShowToast?.(
        `✅ Pengajuan Lupa Password untuk @${res.request.username} terkirim ke Admin Seller Toko! Tunggu Admin mereset ke password baru.`,
        'fa-paper-plane text-success'
      );
      onSubmitted?.(res.request);
      onClose?.();
    } catch {
      setIsSubmitting(false);
      setErrorMsg('Terjadi kendala saat mengirim pengajuan. Silakan coba lagi.');
    }
  };

  return (
    <div className="profile-modal-overlay" style={{ display: 'flex', zIndex: 10090 }}>
      <div className="profile-modal-backdrop" onClick={() => !isSubmitting && onClose?.()} />
      <div className="profile-edit-modal-card forgot-pw-modal-card">
        <div className="modal-top-bar">
          <div className="modal-title-wrap">
            <i className="fa-solid fa-key text-warning"></i>
            <h3>Ajukan Lupa Password</h3>
          </div>
          <button
            type="button"
            className="btn-modal-close"
            onClick={() => !isSubmitting && onClose?.()}
            aria-label="Tutup"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="profile-edit-form">
          <div className="pw-auth-step-box">
            <i className="fa-solid fa-circle-info text-cyan" style={{ marginRight: '6px' }}></i>
            Lupa password akun Anda? Isi data singkat di bawah ini lalu klik <strong>Ajukan</strong>. Permintaan akan dikirim langsung ke halaman Admin (Seller Toko) untuk di-reset.
          </div>

          <div className="form-group-item">
            <label className="form-item-label" htmlFor="forgotPwAccountName">
              <i className="fa-solid fa-user text-cyan"></i>
              <span>Nama Akun / Nama Lengkap</span>
            </label>
            <div className="input-with-icon">
              <span className="input-icon-prefix">
                <i className="fa-solid fa-id-card"></i>
              </span>
              <input
                id="forgotPwAccountName"
                type="text"
                className="form-input-styled"
                placeholder="Nama lengkap atau nama toko/akun Anda"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group-item">
            <label className="form-item-label" htmlFor="forgotPwUsername">
              <i className="fa-solid fa-at text-cyan"></i>
              <span>Username Akun</span>
            </label>
            <div className="input-with-icon">
              <span className="input-icon-prefix">@</span>
              <input
                id="forgotPwUsername"
                type="text"
                className="form-input-styled"
                placeholder="contoh: arka_store"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group-item">
            <label className="form-item-label" htmlFor="forgotPwLastRemembered">
              <i className="fa-solid fa-clock-rotate-left text-warning"></i>
              <span>Password Terakhir yang Diingat</span>
            </label>
            <div className="input-with-icon">
              <span className="input-icon-prefix">
                <i className="fa-solid fa-lock"></i>
              </span>
              <input
                id="forgotPwLastRemembered"
                type="text"
                className="form-input-styled"
                placeholder="Ketik password lama yang diingat (atau '-' jika lupa semua)"
                value={lastPassword}
                onChange={(e) => setLastPassword(e.target.value)}
              />
            </div>
          </div>

          {errorMsg && (
            <div className="pw-auth-alert-error">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="form-actions-row">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => !isSubmitting && onClose?.()}
              disabled={isSubmitting}
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-save-profile"
              style={{ flex: 1 }}
              disabled={isSubmitting}
            >
              <i className={`fa-solid ${isSubmitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
              <span>{isSubmitting ? 'Mengirim...' : 'Ajukan Reset Password'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
