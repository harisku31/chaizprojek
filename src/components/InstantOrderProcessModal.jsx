import React, { useState, useEffect } from 'react';

export default function InstantOrderProcessModal({
  isOpen,
  orders = [],
  onCheckOrder,
  onClose
}) {
  const [phase, setPhase] = useState('processing'); // 'processing' | 'delivered'

  useEffect(() => {
    if (!isOpen) {
      setPhase('processing');
      return undefined;
    }
    setPhase('processing');
    const timer = setTimeout(() => {
      setPhase('delivered');
    }, 1400);
    return () => clearTimeout(timer);
  }, [isOpen, orders]);

  if (!isOpen || !Array.isArray(orders) || orders.length === 0) return null;

  const primaryOrder = orders[0];
  const totalQty = orders.reduce((sum, o) => sum + (Number(o?.qty) || 1), 0);
  const firstCredEmail = primaryOrder?.credentials?.account || '';

  return (
    <div
      className="instant-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="instant-order-modal-title"
    >
      <div className="instant-modal-backdrop" onClick={phase === 'delivered' ? onClose : undefined} />
      <div className={`instant-modal-card phase-${phase}`}>
        {phase === 'delivered' && (
          <button
            type="button"
            className="instant-modal-close"
            onClick={onClose}
            aria-label="Tutup"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        )}

        {phase === 'processing' ? (
          <div className="instant-phase-body">
            <div className="instant-orb-loading">
              <div className="instant-orb-ring"></div>
              <i className="fa-solid fa-bolt"></i>
            </div>
            <span className="instant-pill-tag is-loading">
              <i className="fa-solid fa-circle-notch fa-spin"></i> PROSES INSTANT OTOMATIS
            </span>
            <h3 id="instant-order-modal-title" className="instant-title">
              Memproses &amp; Mengirim Pesanan...
            </h3>
            <p className="instant-subtitle">
              Pembayaran berhasil! Sistem ChaizStore sedang mengambil akun premium dari Gudang Vault dan mengirimkannya ke akunmu.
            </p>
            <div className="instant-progress-track">
              <div className="instant-progress-bar"></div>
            </div>
          </div>
        ) : (
          <div className="instant-phase-body">
            <div className="instant-orb-success">
              <i className="fa-solid fa-circle-check"></i>
            </div>
            <span className="instant-pill-tag is-ready">
              <i className="fa-solid fa-bolt"></i> PENGIRIMAN INSTANT SELESAI
            </span>
            <h3 id="instant-order-modal-title" className="instant-title">
              Pesanan Sudah Dikirim!
            </h3>
            <p className="instant-subtitle">
              Hore! <strong>{primaryOrder.productName}</strong> ({totalQty} akun) sudah otomatis masuk dan siap langsung kamu gunakan.
            </p>

            <div className="instant-order-summary">
              <div className="instant-summary-row">
                <span>ID Pesanan</span>
                <strong className="font-mono">#{primaryOrder.id}</strong>
              </div>
              <div className="instant-summary-row">
                <span>Produk</span>
                <strong>{primaryOrder.productName}</strong>
              </div>
              {firstCredEmail && (
                <div className="instant-summary-row">
                  <span>Akun Terkirim</span>
                  <strong className="text-emerald">{firstCredEmail}</strong>
                </div>
              )}
              <div className="instant-summary-row">
                <span>Status</span>
                <strong className="text-emerald">Terkirim Otomatis (Selesai)</strong>
              </div>
            </div>

            <div className="instant-actions">
              <button
                type="button"
                className="btn-instant-check-order"
                onClick={() => onCheckOrder?.(primaryOrder)}
              >
                <i className="fa-solid fa-box-open"></i>
                <span>Cek Pesanan Kamu</span>
                <i className="fa-solid fa-arrow-right"></i>
              </button>
              <button
                type="button"
                className="btn-instant-close-text"
                onClick={onClose}
              >
                Nanti Saja
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
