import React from 'react';

export default function ToastContainer({ toasts }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className="toast-container" id="toastContainer">
      {toasts.map(toast => {
        const safeMsg =
          typeof toast.message === 'string'
            ? toast.message
            : toast.message?.message || toast.message?.error?.message || toast.message?.code || 'Notifikasi';
        return (
          <div key={toast.id} className="toast">
            <i className={`fa-solid ${toast.icon || 'fa-circle-check'}`}></i>
            <span>{safeMsg}</span>
          </div>
        );
      })}
    </div>
  );
}
