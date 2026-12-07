import React from 'react';

const TRUST_ITEMS = [
  {
    iconClass: 'fa-solid fa-bolt-lightning text-blue',
    boxClass: 'bg-blue-soft',
    title: 'Pengiriman Kilat 1-5 Menit',
    subtitle: 'Proses otomatis & instan siap pakai'
  },
  {
    iconClass: 'fa-solid fa-shield-halved text-success',
    boxClass: 'bg-green-soft',
    title: 'Garansi Toko 100% Aman',
    subtitle: 'Garansi anti hackback & full ganti baru'
  },
  {
    iconClass: 'fa-solid fa-wallet text-orange',
    boxClass: 'bg-orange-soft',
    title: 'Pembayaran Terlengkap',
    subtitle: 'QRIS All Payment, E-Wallet & All Bank'
  },
  {
    iconClass: 'fa-solid fa-headset text-purple',
    boxClass: 'bg-purple-soft',
    title: 'CS Live 24/7 Responsif',
    subtitle: 'Bantuan cepat jika butuh panduan'
  }
];

/**
 * TrustBarSection
 * Baris 4 kartu keunggulan layanan ChaizStore (ditampilkan di bawah kategori/katalog atas).
 */
export default function TrustBarSection() {
  return (
    <section className="itemku-trust-section" style={{ padding: '4px 0 18px 0' }}>
      <div className="container">
        <div className="itemku-trust-bar" style={{ marginTop: 0 }}>
          {TRUST_ITEMS.map((item) => (
            <div key={item.title} className="trust-card">
              <div className={`trust-icon-box ${item.boxClass}`}>
                <i className={item.iconClass}></i>
              </div>
              <div className="trust-text">
                <strong>{item.title}</strong>
                <small>{item.subtitle}</small>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
