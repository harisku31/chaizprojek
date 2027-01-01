import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  DEFAULT_SELF_GATEWAY_CONFIG,
  validateStaticQrisString,
  buildDynamicQrisString
} from '../utils/selfGatewayCore';
import { formatRupiah } from '../utils/format';

export default function AdminGatewayTab({
  gatewayConfig = DEFAULT_SELF_GATEWAY_CONFIG,
  gatewaySessions = [],
  gatewayLogs = [],
  isLoading = false,
  isSaving = false,
  onRefresh,
  onSaveConfig,
  onConfirmSession,
  onTestWebhook,
  onShowToast
}) {
  const [mode, setMode] = useState(() => gatewayConfig?.mode || 'self_qris');
  const [merchantName, setMerchantName] = useState(() => gatewayConfig?.merchantName || '');
  const [merchantNmid, setMerchantNmid] = useState(() => gatewayConfig?.merchantNmid || '');
  const [receiverLabel, setReceiverLabel] = useState(() => gatewayConfig?.receiverLabel || '');
  const [staticQris, setStaticQris] = useState(() => gatewayConfig?.staticQris || '');
  const [uniqueCodeMin, setUniqueCodeMin] = useState(() => Number(gatewayConfig?.uniqueCodeMin) || 1);
  const [uniqueCodeMax, setUniqueCodeMax] = useState(() => Number(gatewayConfig?.uniqueCodeMax) || 299);
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(
    () => Number(gatewayConfig?.sessionTimeoutMinutes) || 6
  );
  const [showSecret, setShowSecret] = useState(false);
  const [hasEdited, setHasEdited] = useState(false);
  const [previewQrUrl, setPreviewQrUrl] = useState('');
  const [confirmingId, setConfirmingId] = useState('');

  // Test Webhook Simulator State
  const [testText, setTestText] = useState('SeaBank: Dana masuk Rp15.137 dari PEMBAYARAN QRIS');
  const [isTestingWebhook, setIsTestingWebhook] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const qrFileInputRef = useRef(null);

  useEffect(() => {
    if (hasEdited || !gatewayConfig) return;
    setMode(gatewayConfig.mode || 'self_qris');
    setMerchantName(gatewayConfig.merchantName || '');
    setMerchantNmid(gatewayConfig.merchantNmid || '');
    setReceiverLabel(gatewayConfig.receiverLabel || '');
    setStaticQris(gatewayConfig.staticQris || '');
    setUniqueCodeMin(Number(gatewayConfig.uniqueCodeMin) || 1);
    setUniqueCodeMax(Number(gatewayConfig.uniqueCodeMax) || 299);
    setSessionTimeoutMinutes(Number(gatewayConfig.sessionTimeoutMinutes) || 6);
  }, [gatewayConfig, hasEdited]);

  const qrisCheck = validateStaticQrisString(staticQris);

  useEffect(() => {
    let active = true;
    if (!qrisCheck.valid) {
      setPreviewQrUrl('');
      return undefined;
    }
    try {
      const samplePayload = buildDynamicQrisString(staticQris, 15137);
      QRCode.toDataURL(samplePayload, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 220,
        color: { dark: '#000000', light: '#ffffff' }
      })
        .then((url) => {
          if (active) setPreviewQrUrl(url);
        })
        .catch(() => {
          if (active) setPreviewQrUrl('');
        });
    } catch {
      setPreviewQrUrl('');
    }
    return () => {
      active = false;
    };
  }, [staticQris, qrisCheck.valid]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://chaizstore.online';
  const webhookUrl = `${origin}/api/gateway/webhook`;
  const webhookSecret = gatewayConfig?.webhookSecret || '';

  const copyText = async (val, label) => {
    try {
      await navigator.clipboard.writeText(String(val || ''));
      onShowToast?.(`${label} berhasil disalin!`, 'fa-copy', 'success');
    } catch {
      onShowToast?.(`Gagal menyalin ${label}.`, 'fa-triangle-exclamation', 'warning');
    }
  };

  const handleDecodeQrImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
      onShowToast?.(
        'Browser ini belum mendukung scan QR gambar otomatis. Salin teks QRIS lalu tempel ke kolom String QRIS.',
        'fa-triangle-exclamation',
        'warning'
      );
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(bitmap);
      const raw = codes?.[0]?.rawValue || '';
      if (!raw) {
        onShowToast?.('QR Code tidak terbaca pada gambar tersebut.', 'fa-triangle-exclamation', 'warning');
        return;
      }
      const check = validateStaticQrisString(raw);
      setStaticQris(raw);
      setHasEdited(true);
      if (check.valid) {
        if (check.merchantName) setMerchantName(check.merchantName);
        if (check.nmid) setMerchantNmid(check.nmid);
        onShowToast?.(`QRIS valid terbaca (${check.merchantName || 'Merchant'})! Jangan lupa klik Simpan.`, 'fa-qrcode', 'success');
      } else {
        onShowToast?.(check.error || 'QR terbaca, namun bukan standar QRIS Indonesia.', 'fa-triangle-exclamation', 'warning');
      }
    } catch (err) {
      onShowToast?.(err?.message || 'Gagal membaca gambar QRIS.', 'fa-circle-xmark', 'error');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (mode === 'self_qris' && !qrisCheck.valid) {
      onShowToast?.(qrisCheck.error || 'String QRIS belum valid.', 'fa-triangle-exclamation', 'warning');
      return;
    }
    const ok = await onSaveConfig?.({
      mode,
      merchantName,
      merchantNmid,
      receiverLabel,
      staticQris,
      uniqueCodeMin: Number(uniqueCodeMin) || 1,
      uniqueCodeMax: Number(uniqueCodeMax) || 299,
      sessionTimeoutMinutes: Number(sessionTimeoutMinutes) || 6
    });
    if (ok) setHasEdited(false);
  };

  const handleRegenerateSecret = async () => {
    const ok = await onSaveConfig?.({ regenerateSecret: true });
    if (ok) {
      onShowToast?.('Webhook Secret baru dibuat! Update juga secret di aplikasi MacroDroid HP Anda.', 'fa-key', 'info');
    }
  };

  const handleRunTestWebhook = async (applyMatch = false) => {
    setIsTestingWebhook(true);
    setTestResult(null);
    try {
      const res = await onTestWebhook?.({ text: testText, applyMatch });
      setTestResult(res || null);
      if (applyMatch && res?.matched) {
        onRefresh?.();
      }
    } finally {
      setIsTestingWebhook(false);
    }
  };

  const handleManualConfirm = async (paymentId) => {
    if (!paymentId || confirmingId) return;
    setConfirmingId(paymentId);
    try {
      await onConfirmSession?.(paymentId);
    } finally {
      setConfirmingId('');
    }
  };

  const pendingCount = (gatewaySessions || []).filter((s) => s && s.status === 'pending').length;
  const paidCount = (gatewaySessions || []).filter((s) => s && s.status === 'paid').length;

  return (
    <div className="tab-pane-content">
      {/* Header */}
      <section className="admin-welcome-bar">
        <div className="welcome-text">
          <h2>💳 ChaizPay — Payment Gateway QRIS Sendiri</h2>
          <p>
            Jalankan Payment Gateway QRIS Dinamis langsung di domain sendiri tanpa biaya potongan pihak ketiga.
            Dana masuk langsung ke <strong>SeaBank / GoPay Merchant / Shopee Partner</strong> milik Anda dengan verifikasi otomatis via kode unik &amp; webhook notifikasi HP Android.
          </p>
        </div>

        <div className="admin-quick-actions orders-quick-actions-bar">
          <span
            className={`admin-status-chip ${mode === 'self_qris' ? 'is-online' : 'is-warning'}`}
            style={{
              padding: '8px 14px',
              borderRadius: '10px',
              fontSize: '0.82rem',
              fontWeight: 700,
              background: mode === 'self_qris' ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
              border: mode === 'self_qris' ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(245, 158, 11, 0.4)',
              color: mode === 'self_qris' ? '#34d399' : '#fbbf24'
            }}
          >
            <i className="fa-solid fa-bolt"></i>{' '}
            {mode === 'self_qris' ? 'Mode Aktif: ChaizPay Self-QRIS' : 'Mode Aktif: JansPayment'}
          </span>

          <button
            type="button"
            className="admin-action-btn action-refresh-orders"
            onClick={() => onRefresh?.()}
            disabled={isLoading}
          >
            <i className={`fa-solid fa-arrows-rotate ${isLoading ? 'fa-spin' : ''}`}></i>
            <span>Refresh Sesi ({pendingCount} Pending)</span>
          </button>
        </div>
      </section>

      {/* Ringkasan Statistik Gateway */}
      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <div className="stat-icon-box" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#34d399' }}>
            <i className="fa-solid fa-qrcode"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Mode Gateway</span>
            <strong className="stat-value" style={{ fontSize: '1.05rem' }}>
              {mode === 'self_qris' ? 'QRIS Sendiri (0% Fee)' : 'JansPayment'}
            </strong>
          </div>
        </div>
        <div className="admin-stat-card">
          <div className="stat-icon-box" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>
            <i className="fa-solid fa-clock"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Tagihan Menunggu Bayar</span>
            <strong className="stat-value">{pendingCount}</strong>
          </div>
        </div>
        <div className="admin-stat-card">
          <div className="stat-icon-box" style={{ background: 'rgba(6, 182, 212, 0.15)', color: '#22d3ee' }}>
            <i className="fa-solid fa-circle-check"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">QRIS Lunas Tercatat</span>
            <strong className="stat-value">{paidCount}</strong>
          </div>
        </div>
        <div className="admin-stat-card">
          <div className="stat-icon-box" style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#a78bfa' }}>
            <i className="fa-solid fa-satellite-dish"></i>
          </div>
          <div className="stat-info">
            <span className="stat-label">Log Webhook Masuk</span>
            <strong className="stat-value">{(gatewayLogs || []).length}</strong>
          </div>
        </div>
      </div>

      {/* Grid Konfigurasi & Panduan MacroDroid */}
      <div className="chaizpay-admin-grid">
        {/* Form Konfigurasi Gateway */}
        <form onSubmit={handleSave} className="chaizpay-panel-card">
          <div className="chaizpay-panel-head">
            <h3>
              <i className="fa-solid fa-sliders text-cyan"></i> Pengaturan Merchant &amp; QRIS Dinamis
            </h3>
            <small>Ubah string QRIS ke QRIS GoPay Merchant / Shopee Partner (SeaBank) milik Anda kapan saja.</small>
          </div>

          <div className="chaizpay-form-grid">
            <div className="chaizpay-field">
              <label>Mode Payment Gateway Aktif</label>
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  setHasEdited(true);
                }}
              >
                <option value="self_qris">ChaizPay Self-QRIS (QRIS Sendiri + Kode Unik + Webhook HP)</option>
                <option value="janspayment">JansPayment (Gateway Eksternal)</option>
              </select>
            </div>

            <div className="chaizpay-field">
              <label>Batas Waktu Bayar QRIS (Menit)</label>
              <input
                type="number"
                min={3}
                max={60}
                value={sessionTimeoutMinutes}
                onChange={(e) => {
                  setSessionTimeoutMinutes(Number(e.target.value) || 6);
                  setHasEdited(true);
                }}
              />
            </div>

            <div className="chaizpay-field">
              <label>Nama Merchant Tampil</label>
              <input
                type="text"
                value={merchantName}
                onChange={(e) => {
                  setMerchantName(e.target.value);
                  setHasEdited(true);
                }}
                placeholder="CHAIZSTORE DIGITAL"
              />
            </div>

            <div className="chaizpay-field">
              <label>NMID Merchant</label>
              <input
                type="text"
                value={merchantNmid}
                onChange={(e) => {
                  setMerchantNmid(e.target.value);
                  setHasEdited(true);
                }}
                placeholder="ID1026479345864"
              />
            </div>

            <div className="chaizpay-field chaizpay-col-span-2">
              <label>Keterangan Rekening Tujuan (Referensi Admin)</label>
              <input
                type="text"
                value={receiverLabel}
                onChange={(e) => {
                  setReceiverLabel(e.target.value);
                  setHasEdited(true);
                }}
                placeholder="SeaBank: 9012 7501 8272 / GoPay Merchant"
              />
            </div>

            <div className="chaizpay-field">
              <label>Kode Unik Minimum (Rp)</label>
              <input
                type="number"
                min={1}
                max={900}
                value={uniqueCodeMin}
                onChange={(e) => {
                  setUniqueCodeMin(Number(e.target.value) || 1);
                  setHasEdited(true);
                }}
              />
            </div>

            <div className="chaizpay-field">
              <label>Kode Unik Maksimum (Rp)</label>
              <input
                type="number"
                min={20}
                max={999}
                value={uniqueCodeMax}
                onChange={(e) => {
                  setUniqueCodeMax(Number(e.target.value) || 299);
                  setHasEdited(true);
                }}
              />
            </div>

            <div className="chaizpay-field chaizpay-col-span-2">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <label style={{ margin: 0 }}>Payload String QRIS Statis Asli (EMVCo)</label>
                <div>
                  <input
                    ref={qrFileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleDecodeQrImage}
                  />
                  <button
                    type="button"
                    className="chaizpay-mini-btn"
                    onClick={() => qrFileInputRef.current?.click()}
                  >
                    <i className="fa-solid fa-image"></i> Baca dari Foto QRIS
                  </button>
                </div>
              </div>
              <textarea
                rows={3}
                value={staticQris}
                onChange={(e) => {
                  setStaticQris(e.target.value);
                  setHasEdited(true);
                }}
                placeholder="000201010211..."
                style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}
              />
              <div className={`chaizpay-qris-status ${qrisCheck.valid ? 'is-ok' : 'is-err'}`}>
                <i className={`fa-solid ${qrisCheck.valid ? 'fa-circle-check' : 'fa-triangle-exclamation'}`}></i>
                <span>
                  {qrisCheck.valid
                    ? `QRIS Valid (${qrisCheck.merchantName || merchantName} • NMID: ${qrisCheck.nmid || merchantNmid})`
                    : qrisCheck.error}
                </span>
              </div>
            </div>
          </div>

          {previewQrUrl && (
            <div className="chaizpay-preview-row">
              <img src={previewQrUrl} alt="Preview QRIS Dinamis Rp 15.137" />
              <div>
                <strong>Preview QRIS Dinamis (Tes Rp 15.137)</strong>
                <p>
                  Coba arahkan kamera aplikasi <strong>SeaBank / GoPay / DANA / BCA</strong> ke QR ini — nominal{' '}
                  <code>Rp 15.137</code> otomatis terkunci dan tidak bisa diubah pembeli.
                </p>
              </div>
            </div>
          )}

          <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button type="submit" className="btn btn-primary" disabled={isSaving}>
              <i className={`fa-solid ${isSaving ? 'fa-spinner fa-spin' : 'fa-floppy-disk'}`}></i>
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Konfigurasi Gateway'}</span>
            </button>
          </div>
        </form>

        {/* Webhook Setup & Panduan Android MacroDroid */}
        <div className="chaizpay-panel-card">
          <div className="chaizpay-panel-head">
            <h3>
              <i className="fa-solid fa-mobile-screen-button text-emerald"></i> Sambungkan HP Android (Auto-Lunas SeaBank / GoPay)
            </h3>
            <small>
              Agar pembayaran terdeteksi otomatis dalam 1–2 detik, teruskan notifikasi masuk dari aplikasi SeaBank / GoPay Merchant / Shopee Partner di HP Anda ke webhook di bawah.
            </small>
          </div>

          <div className="chaizpay-webhook-box">
            <div className="chaizpay-kv">
              <span>Webhook URL (POST):</span>
              <div className="chaizpay-copy-row">
                <code>{webhookUrl}</code>
                <button type="button" className="chaizpay-mini-btn" onClick={() => copyText(webhookUrl, 'Webhook URL')}>
                  <i className="fa-regular fa-copy"></i> Salin
                </button>
              </div>
            </div>

            <div className="chaizpay-kv">
              <span>Webhook Secret:</span>
              <div className="chaizpay-copy-row">
                <code>{showSecret ? webhookSecret : '••••••••••••••••••••••••'}</code>
                <button type="button" className="chaizpay-mini-btn" onClick={() => setShowSecret((v) => !v)}>
                  <i className={`fa-solid ${showSecret ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
                <button type="button" className="chaizpay-mini-btn" onClick={() => copyText(webhookSecret, 'Webhook Secret')}>
                  <i className="fa-regular fa-copy"></i> Salin
                </button>
                <button type="button" className="chaizpay-mini-btn is-warn" onClick={handleRegenerateSecret} disabled={isSaving}>
                  <i className="fa-solid fa-rotate"></i> Reset
                </button>
              </div>
            </div>

            <div className="chaizpay-kv">
              <span>Contoh Body JSON (MacroDroid / Tasker):</span>
              <pre className="chaizpay-code-pre">{`{
  "secret": "${showSecret ? webhookSecret : '<WEBHOOK_SECRET>'}",
  "appName": "{not_app_name}",
  "title": "{not_title}",
  "text": "{not_text}"
}`}</pre>
            </div>
          </div>

          <div className="chaizpay-guide-steps">
            <strong>Cara Setting Cepat di Android (MacroDroid - Gratis):</strong>
            <ol>
              <li>Install <strong>MacroDroid</strong> di HP Android yang login <strong>SeaBank / GoPay Merchant / Shopee Partner</strong>, aktifkan izin <em>Notification Access</em>.</li>
              <li>Buat Macro baru → <strong>Trigger:</strong> <em>Notification Received</em> → pilih aplikasi bank/merchant Anda (isi filter kata misal <code>Rp</code>).</li>
              <li><strong>Action:</strong> <em>HTTP Request (POST)</em> → masukkan URL Webhook di atas, set <em>Content Type</em> <code>application/json</code>, dan tempel JSON body di atas.</li>
              <li>Setiap ada pembeli scan QRIS, dalam 1–2 detik status pesanan langsung otomatis menjadi <strong>Lunas</strong>! (Jika HP sedang mati, Anda tetap bisa klik <strong>Konfirmasi Lunas</strong> manual di tabel bawah).</li>
            </ol>
          </div>

          {/* Simulasi Webhook */}
          <div className="chaizpay-sim-box">
            <strong>🧪 Tes Parsing &amp; Simulasi Webhook Notifikasi</strong>
            <div className="chaizpay-quick-samples">
              <button
                type="button"
                className="chaizpay-mini-btn"
                onClick={() => setTestText('SeaBank: Dana masuk Rp15.137 dari PEMBAYARAN QRIS')}
              >
                Contoh SeaBank
              </button>
              <button
                type="button"
                className="chaizpay-mini-btn"
                onClick={() => setTestText('GoPay Merchant: Pembayaran QRIS sebesar Rp 10.147 berhasil diterima')}
              >
                Contoh GoPay
              </button>
              <button
                type="button"
                className="chaizpay-mini-btn"
                onClick={() => setTestText('Shopee Partner: Anda menerima pembayaran QRIS Rp25.120')}
              >
                Contoh Shopee Partner
              </button>
            </div>
            <input
              type="text"
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              placeholder="Tempel contoh teks notifikasi masuk..."
            />
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
              <button
                type="button"
                className="chaizpay-mini-btn"
                onClick={() => handleRunTestWebhook(false)}
                disabled={isTestingWebhook}
              >
                <i className="fa-solid fa-flask"></i> Cek Baca Nominal (Dry-Run)
              </button>
              <button
                type="button"
                className="chaizpay-mini-btn is-primary"
                onClick={() => handleRunTestWebhook(true)}
                disabled={isTestingWebhook}
              >
                <i className="fa-solid fa-bolt"></i> Simulasikan Lunas ke Sesi Pending
              </button>
            </div>
            {testResult && (
              <div className={`chaizpay-test-result ${testResult.matched ? 'is-ok' : ''}`}>
                <div>
                  <strong>Terbaca:</strong> {testResult.parsed?.channel || '-'} &bull; Nominal{' '}
                  <strong>{formatRupiah(testResult.parsed?.amount || 0)}</strong>
                </div>
                <div>{testResult.message}</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabel Sesi Pembayaran QRIS */}
      <div className="admin-table-card" style={{ padding: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>
              <i className="fa-solid fa-list-check text-cyan"></i> Sesi Tagihan QRIS ChaizPay Terbaru
            </h3>
            <small style={{ color: '#94a3b8' }}>
              Jika HP Android webhook sedang offline, Anda bisa langsung klik <strong>Konfirmasi Lunas</strong> di sini setelah cek mutasi SeaBank/GoPay.
            </small>
          </div>
        </div>

        <div className="table-responsive">
          <table className="admin-orders-table">
            <thead>
              <tr>
                <th>Payment ID / Order</th>
                <th>Pelanggan</th>
                <th>Produk + Kode Unik</th>
                <th>Total Scan</th>
                <th>Status</th>
                <th>Sumber Verifikasi</th>
                <th>Aksi Admin</th>
              </tr>
            </thead>
            <tbody>
              {(!gatewaySessions || gatewaySessions.length === 0) ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#94a3b8' }}>
                    Belum ada sesi pembayaran ChaizPay Self-QRIS. Sesi akan muncul otomatis saat pembeli checkout atau top up QRIS.
                  </td>
                </tr>
              ) : (
                gatewaySessions.map((sess) => {
                  const isPaid = sess.status === 'paid';
                  const isExpired = sess.status === 'expired';
                  return (
                    <tr key={sess.paymentId}>
                      <td>
                        <div style={{ fontFamily: 'monospace', fontSize: '0.78rem', color: '#38bdf8', fontWeight: 700 }}>
                          {sess.paymentId}
                        </div>
                        <small style={{ color: '#94a3b8' }}>
                          {sess.orderId} ({sess.orderType === 'topup' ? 'Top Up Dompet' : 'Checkout Order'})
                        </small>
                      </td>
                      <td>
                        <div>{sess.customerName || 'Pelanggan'}</div>
                        <small style={{ color: '#94a3b8' }}>{sess.customerEmail || '-'}</small>
                      </td>
                      <td>
                        <div>{formatRupiah(sess.requestedAmount)}</div>
                        <small style={{ color: '#fbbf24' }}>+ Kode Unik Rp {sess.uniqueCode}</small>
                      </td>
                      <td>
                        <strong style={{ color: '#34d399' }}>{formatRupiah(sess.payableAmount)}</strong>
                      </td>
                      <td>
                        <span
                          className={`order-status-pill ${
                            isPaid ? 'status-completed' : isExpired ? 'status-rejected' : 'status-processing'
                          }`}
                        >
                          {isPaid ? 'Lunas' : isExpired ? 'Kadaluarsa' : 'Menunggu Bayar'}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontSize: '0.78rem' }}>
                          {isPaid ? (sess.matchedChannel || sess.paidSource || 'Terverifikasi') : '-'}
                        </div>
                        {sess.matchedNotificationText && (
                          <small style={{ color: '#94a3b8', display: 'block', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={sess.matchedNotificationText}>
                            {sess.matchedNotificationText}
                          </small>
                        )}
                      </td>
                      <td>
                        {!isPaid ? (
                          <button
                            type="button"
                            className="chaizpay-mini-btn is-primary"
                            onClick={() => handleManualConfirm(sess.paymentId)}
                            disabled={confirmingId === sess.paymentId}
                          >
                            <i className={`fa-solid ${confirmingId === sess.paymentId ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
                            <span>Konfirmasi Lunas</span>
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: '#34d399', fontWeight: 700 }}>
                            <i className="fa-solid fa-check-double"></i> Terbayar
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tabel Log Webhook Masuk */}
      <div className="admin-table-card" style={{ padding: '18px' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>
          <i className="fa-solid fa-wave-square text-purple"></i> Log Webhook Masuk Terbaru
        </h3>
        <div className="table-responsive">
          <table className="admin-orders-table">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Channel / App</th>
                <th>Nominal Terbaca</th>
                <th>Hasil</th>
                <th>Isi Notifikasi</th>
              </tr>
            </thead>
            <tbody>
              {(!gatewayLogs || gatewayLogs.length === 0) ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '18px', color: '#94a3b8' }}>
                    Belum ada webhook yang masuk dari HP Android.
                  </td>
                </tr>
              ) : (
                gatewayLogs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      {log.createdAt ? new Date(log.createdAt).toLocaleString('id-ID') : '-'}
                    </td>
                    <td>{log.channel || '-'}</td>
                    <td>{log.parsedAmount ? formatRupiah(log.parsedAmount) : '-'}</td>
                    <td>
                      <span className={`order-status-pill ${log.outcome === 'matched' ? 'status-completed' : log.outcome === 'unauthorized' ? 'status-rejected' : 'status-processing'}`}>
                        {log.outcome === 'matched'
                          ? `Cocok (${log.matchedPaymentId})`
                          : log.outcome === 'no_pending_match'
                          ? 'Tidak Ada Tagihan Cocok'
                          : log.outcome === 'outgoing_ignored'
                          ? 'Transfer Keluar Diabaikan'
                          : log.outcome === 'unauthorized'
                          ? 'Secret Salah'
                          : log.outcome}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.78rem', maxWidth: '340px', wordBreak: 'break-word' }}>
                      {log.rawText || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
