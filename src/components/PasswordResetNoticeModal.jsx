import React, { useState, useEffect } from 'react';
import { MIN_PASSWORD_LENGTH } from '../utils/userAuth';
import {
  DEFAULT_ADMIN_TEMP_PASSWORD,
  completeForcedPasswordChange
} from '../utils/passwordReset';
import { markPesananSessionUnlocked } from './OrderAuthGateModal';

/**
 * Jendela Pemberitahuan Reset Password Baru dari Admin (contoh: 123456).
 * Muncul otomatis saat Admin mereset password akun di menu Seller Toko -> Fitur Akun.
 * Seller mengetik password sementara (123456) lalu langsung mengganti ke password baru demi keamanan.
 */
export default function PasswordResetNoticeModal({
  isOpen,
  resetNotice,
  authUser = null,
  onCompleted,
  onDismissTemporarily,
  onShowToast
}) {
  const [tempPwInput, setTempPwInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [copiedTemp, setCopiedTemp] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTempPwInput('');
    setNewPassword('');
    setConfirmNewPassword('');
    setCopiedTemp(false);
    setErrorMsg('');
  }, [isOpen, resetNotice?.id, resetNotice?.resetAt]);

  if (!isOpen || !resetNotice) return null;

  const tempPwValue = resetNotice.tempPassword || DEFAULT_ADMIN_TEMP_PASSWORD;
  const targetHandle = resetNotice.username || authUser?.username || 'akun';
  const targetName = resetNotice.accountName || authUser?.name || 'Pengguna';

  const handleCopyTemp = () => {
    try {
      navigator?.clipboard?.writeText(tempPwValue);
      setCopiedTemp(true);
      setTimeout(() => setCopiedTemp(false), 2000);
    } catch {}
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const res = await completeForcedPasswordChange({
        authUser,
        resetRequest: resetNotice,
        currentTempPassword: tempPwInput,
        newPassword,
        confirmNewPassword
      });
      setIsSubmitting(false);
      if (!res.success) {
        setErrorMsg(res.message || 'Gagal memverifikasi & menyimpan password baru.');
        return;
      }

      const finalUser = res.loggedInUser || (authUser ? { ...authUser, ...res.updatedUserFields } : null);
      if (finalUser) {
        markPesananSessionUnlocked(finalUser);
      }

      onShowToast?.(
        `🔒 Password baru @${targetHandle} berhasil disimpan! Akun Anda kini aman kembali.`,
        'fa-shield-check text-success'
      );
      onCompleted?.(res);
    } catch {
      setIsSubmitting(false);
      setErrorMsg('Terjadi kendala saat memperbarui password. Silakan coba lagi.');
    }
  };

  return (
    <div className="profile-modal-overlay" style={{ display: 'flex', zIndex: 10095 }}>
      <div className="profile-modal-backdrop" onClick={() => !isSubmitting && onDismissTemporarily?.()} />
      <div className="profile-edit-modal-card pw-reset-notice-modal-card">
        <div className="modal-top-bar">
          <div className="modal-title-wrap">
            <i className="fa-solid fa-shield-halved text-cyan"></i>
            <h3>Password Di-Reset Baru Oleh Admin</h3>
          </div>
          <button
            type="button"
            className="btn-modal-close"
            onClick={() => !isSubmitting && onDismissTemporarily?.()}
            aria-label="Tutup"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="profile-edit-form">
          <div className="pw-reset-temp-banner">
            <div className="pw-reset-temp-header">
              <span className="pw-reset-temp-badge">
                <i className="fa-solid fa-key"></i> Password Baru Sementara
              </span>
              <span className="pw-reset-temp-handle">
                {targetName} (@{targetHandle})
              </span>
            </div>

            <div className="pw-reset-temp-code-row">
              <code className="pw-reset-temp-code">{tempPwValue}</code>
              <button
                type="button"
                className="btn-copy-temp-pw"
                onClick={handleCopyTemp}
              >
                <i className={`fa-solid ${copiedTemp ? 'fa-check' : 'fa-copy'}`}></i>
                <span>{copiedTemp ? 'Tersalin!' : `Salin ${tempPwValue}`}</span>
              </button>
            </div>

            <p className="pw-reset-temp-desc">
              Admin telah mereset password akun Anda menjadi <strong>{tempPwValue}</strong>. Ketik{' '}
              <strong>{tempPwValue}</strong> di bawah ini lalu segera ubah ke password baru pribadi Anda demi menjaga keamanan akun &amp; dompet.
            </p>
          </div>

          <div className="form-group-item">
            <label className="form-item-label" htmlFor="resetNoticeTempPw">
              <i className="fa-solid fa-unlock-keyhole text-warning"></i>
              <span>Ketik Password Reset Baru ({tempPwValue}) *</span>
            </label>
            <div className="input-with-icon">
              <span className="input-icon-prefix">
                <i className="fa-solid fa-key"></i>
              </span>
              <input
                id="resetNoticeTempPw"
                type="text"
                className="form-input-styled"
                placeholder={`Ketik: ${tempPwValue}`}
                value={tempPwInput}
                onChange={(e) => setTempPwInput(e.target.value)}
                required
                autoFocus
              />
            </div>
          </div>

          <div className="form-group-item">
            <label className="form-item-label" htmlFor="resetNoticeNewPw">
              <i className="fa-solid fa-lock text-cyan"></i>
              <span>Buat Password Baru Pribadi (Min. {MIN_PASSWORD_LENGTH} Karakter) *</span>
            </label>
            <div className="input-with-icon">
              <span className="input-icon-prefix">
                <i className="fa-solid fa-shield-halved"></i>
              </span>
              <input
                id="resetNoticeNewPw"
                type={showPw ? 'text' : 'password'}
                className="form-input-styled has-eye"
                placeholder={`Minimal ${MIN_PASSWORD_LENGTH} karakter`}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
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

          <div className="form-group-item">
            <label className="form-item-label" htmlFor="resetNoticeConfirmPw">
              <i className="fa-solid fa-check-double text-cyan"></i>
              <span>Ulangi Password Baru *</span>
            </label>
            <div className="input-with-icon">
              <span className="input-icon-prefix">
                <i className="fa-solid fa-lock"></i>
              </span>
              <input
                id="resetNoticeConfirmPw"
                type={showPw ? 'text' : 'password'}
                className="form-input-styled"
                placeholder="Ketik ulang password baru yang sama"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
                required
              />
            </div>
          </div>

          {errorMsg && (
            <div className="pw-auth-alert-error">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="form-actions-row" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => !isSubmitting && onDismissTemporarily?.()}
              disabled={isSubmitting}
            >
              Pakai {tempPwValue} Dulu
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-save-profile"
              style={{ flex: 1 }}
              disabled={isSubmitting}
            >
              <i className={`fa-solid ${isSubmitting ? 'fa-spinner fa-spin' : 'fa-shield-check'}`}></i>
              <span>{isSubmitting ? 'Menyimpan...' : `Simpan Password Baru & Amankan Akun`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
