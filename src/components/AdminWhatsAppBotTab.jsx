import React, { useState, useEffect, useRef } from 'react';
import { normalizeIndonesianWaPhone } from '../utils/format';

export default function AdminWhatsAppBotTab({
  waBotState = {},
  waBotOutbox = [],
  isActivating = false,
  isDisconnecting = false,
  onRefresh,
  onActivate,
  onDisconnect,
  onSendTestReceipt
}) {
  const [botNameInput, setBotNameInput] = useState(
    () => waBotState.botName || 'ChaizStore Official Bot'
  );
  const [botPhoneInput, setBotPhoneInput] = useState(() => waBotState.botPhone || '');
  const [hasEditedInputs, setHasEditedInputs] = useState(false);
  const [formError, setFormError] = useState('');
  const [testPhoneInput, setTestPhoneInput] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);
  const stageRef = useRef(null);
  const shouldScrollStageRef = useRef(false);

  useEffect(() => {
    if (hasEditedInputs) return;
    if (waBotState.botName) setBotNameInput(waBotState.botName);
    if (waBotState.botPhone) setBotPhoneInput(waBotState.botPhone);
  }, [waBotState.botName, waBotState.botPhone, hasEditedInputs]);

  const status = String(waBotState.status || 'offline');
  const isConnected = status === 'connected';
  const isWaitingQr = status === 'waiting_qr' && Boolean(waBotState.qrDataUrl);
  const isConnecting = status === 'connecting' || (status === 'waiting_qr' && !waBotState.qrDataUrl);
  const isWorkerOnline = Boolean(waBotState.isWorkerOnline);
  const livePhoneCheck = normalizeIndonesianWaPhone(botPhoneInput);

  useEffect(() => {
    if (!shouldScrollStageRef.current) return;
    if (isWaitingQr || isConnected) {
      shouldScrollStageRef.current = false;
      stageRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isWaitingQr, isConnected]);

  const handleSubmitActivate = async (e) => {
    e.preventDefault();
    setFormError('');
    const cleanName = String(botNameInput || '').trim();
    if (!cleanName) {
      setFormError('Nama bot atau admin wajib diisi terlebih dahulu.');
      return;
    }
    const cleanRaw = String(botPhoneInput || '').trim();
    if (!cleanRaw.startsWith('08')) {
      setFormError('Nomor telepon WhatsApp harus diawali 08 (contoh: 081234567890).');
      return;
    }
    const norm = normalizeIndonesianWaPhone(cleanRaw);
    if (!norm.isValid) {
      setFormError('Nomor WhatsApp tidak valid. Masukkan 10–15 digit diawali 08.');
      return;
    }
    shouldScrollStageRef.current = true;
    await onActivate?.({ botName: cleanName, botPhone: norm.display08 });
  };

  const handleTestSend = async (e) => {
    e.preventDefault();
    const norm = normalizeIndonesianWaPhone(testPhoneInput || botPhoneInput);
    if (!norm.isValid) {
      setFormError('Masukkan nomor tujuan tes yang valid (awalan 08xx).');
      return;
    }
    setIsSendingTest(true);
    try {
      await onSendTestReceipt?.(norm.display08);
    } finally {
      setIsSendingTest(false);
    }
  };

  const formatDateTime = (iso) => {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="wa-bot-tab-wrap">
      {/* Header Banner */}
      <div className="wa-bot-header-card">
        <div className="wa-bot-header-left">
          <div className={`wa-bot-hero-icon ${isConnected ? 'is-online' : ''}`}>
            <i className="fa-brands fa-whatsapp"></i>
          </div>
          <div>
            <div className="wa-bot-title-row">
              <h2>Login WhatsApp — Bot Struk Otomatis</h2>
              {isConnected ? (
                <span className="wa-bot-24h-badge" data-testid="wa-bot-active-24h-badge">
                  <i className="fa-solid fa-circle-check"></i> Aktif 24 Jam
                </span>
              ) : isWaitingQr ? (
                <span className="wa-bot-status-pill is-qr">
                  <i className="fa-solid fa-qrcode"></i> Menunggu Scan QR
                </span>
              ) : isConnecting ? (
                <span className="wa-bot-status-pill is-connecting">
                  <i className="fa-solid fa-spinner fa-spin"></i> Menyiapkan QR...
                </span>
              ) : (
                <span className="wa-bot-status-pill is-offline">
                  <i className="fa-solid fa-plug-circle-xmark"></i> Belum Tersambung
                </span>
              )}
            </div>
            <p className="wa-bot-subtitle">
              Setiap pesanan <strong>Proses di Web Saja</strong> maupun pembelian <strong>Instant Auto</strong> akan
              mengirim nota struk resmi langsung ke WhatsApp pembeli secara otomatis.
            </p>
          </div>
        </div>

        <button
          type="button"
          className="wa-bot-refresh-btn"
          onClick={() => onRefresh?.()}
          title="Muat ulang status Bot WhatsApp"
        >
          <i className="fa-solid fa-rotate"></i> Refresh Status
        </button>
      </div>

      {/* Main 2-column Grid: Activation & QR / Connected Status */}
      <div className="wa-bot-grid">
        <div className="wa-bot-card">
          <div className="wa-bot-card-head">
            <h3>
              <i className="fa-solid fa-robot"></i> Aktivasi Bot WhatsApp
            </h3>
            <span className={`wa-bot-worker-dot ${isWorkerOnline ? 'online' : 'offline'}`}>
              <span className="dot"></span>
              {isWorkerOnline ? 'Server Bot Online' : 'Server Bot Offline'}
            </span>
          </div>

          <form onSubmit={handleSubmitActivate} className="wa-bot-form">
            <div className="wa-bot-field">
              <label htmlFor="wa-bot-name-input">
                <i className="fa-solid fa-signature"></i> Nama Bot / Admin
              </label>
              <input
                id="wa-bot-name-input"
                type="text"
                value={botNameInput}
                onChange={(e) => {
                  setHasEditedInputs(true);
                  setBotNameInput(e.target.value);
                  setFormError('');
                }}
                placeholder="Contoh: ChaizStore Official Bot"
                maxLength={60}
              />
            </div>

            <div className="wa-bot-field">
              <label htmlFor="wa-bot-phone-input">
                <i className="fa-solid fa-phone"></i> Nomor Telepon WhatsApp (Awali 08)
              </label>
              <input
                id="wa-bot-phone-input"
                type="tel"
                inputMode="numeric"
                value={botPhoneInput}
                onChange={(e) => {
                  setHasEditedInputs(true);
                  const cleaned = e.target.value.replace(/[^0-9+]/g, '');
                  setBotPhoneInput(cleaned);
                  setFormError('');
                }}
                placeholder="081234567890"
                maxLength={16}
              />
              {botPhoneInput && (
                <small className={`wa-bot-phone-hint ${livePhoneCheck.isValid ? 'valid' : 'warn'}`}>
                  {livePhoneCheck.isValid
                    ? `Nomor WhatsApp terdeteksi: ${livePhoneCheck.display08} (+${livePhoneCheck.intl62})`
                    : 'Gunakan nomor aktif Indonesia yang diawali 08 (10–15 digit angka).'}
                </small>
              )}
            </div>

            {formError && (
              <div className="wa-bot-alert is-error">
                <i className="fa-solid fa-triangle-exclamation"></i>
                <span>{formError}</span>
              </div>
            )}

            <button
              type="submit"
              className="wa-bot-activate-btn"
              disabled={isActivating}
            >
              {isActivating ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i> Memproses Aktivasi...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-power-off"></i> Aktifkan
                </>
              )}
            </button>
          </form>

          {/* DYNAMIC STATUS AREA RIGHT BELOW AKTIFKAN BUTTON */}
          <div className="wa-bot-stage-below" ref={stageRef}>
            {isConnected ? (
              <div className="wa-bot-connected-hero" data-testid="wa-bot-connected-card">
                <div className="wa-bot-check-circle">
                  <i className="fa-solid fa-circle-check"></i>
                </div>
                <div className="wa-bot-connected-info">
                  <div className="wa-bot-connected-title">
                    <span>Bot Tersambung</span>
                    <span className="wa-bot-24h-badge">
                      <i className="fa-solid fa-bolt"></i> Aktif 24 Jam
                    </span>
                  </div>
                  <p>
                    <strong>{waBotState.botName || botNameInput}</strong> ({waBotState.connectedNumber || waBotState.botPhone})
                    aktif penuh dan siap mengirim struk otomatis ke pembeli.
                  </p>
                  <div className="wa-bot-stats-pills">
                    <span>
                      <i className="fa-solid fa-paper-plane"></i> {Number(waBotState.sentCount || 0)} Struk Terkirim
                    </span>
                    {waBotState.connectedAt && (
                      <span>
                        <i className="fa-solid fa-clock"></i> Sejak {formatDateTime(waBotState.connectedAt)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="wa-bot-connected-actions">
                  <form onSubmit={handleTestSend} className="wa-bot-test-form">
                    <input
                      type="tel"
                      inputMode="numeric"
                      placeholder="No. WA tes (08xxx)"
                      value={testPhoneInput}
                      onChange={(e) => setTestPhoneInput(e.target.value.replace(/[^0-9+]/g, ''))}
                    />
                    <button type="submit" disabled={isSendingTest} className="wa-bot-test-btn">
                      {isSendingTest ? (
                        <i className="fa-solid fa-spinner fa-spin"></i>
                      ) : (
                        <i className="fa-solid fa-vial"></i>
                      )}{' '}
                      Tes Kirim
                    </button>
                  </form>

                  <button
                    type="button"
                    className="wa-bot-disconnect-btn"
                    onClick={() => onDisconnect?.()}
                    disabled={isDisconnecting}
                  >
                    {isDisconnecting ? (
                      <>
                        <i className="fa-solid fa-spinner fa-spin"></i> Memutus...
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-right-from-bracket"></i> Putuskan Bot
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : isWaitingQr ? (
              <div className="wa-bot-qr-box" data-testid="wa-bot-qr-box">
                <div className="wa-bot-qr-frame">
                  <img src={waBotState.qrDataUrl} alt="QR Code Login WhatsApp Bot" />
                </div>
                <div className="wa-bot-qr-guide">
                  <h4>Scan QR Code WhatsApp Sekarang</h4>
                  <ol>
                    <li>Buka aplikasi <strong>WhatsApp</strong> di HP Anda.</li>
                    <li>
                      Pilih menu <strong>Perangkat Tertaut (Linked Devices)</strong> -&gt;{' '}
                      <strong>Tautkan Perangkat</strong>.
                    </li>
                    <li>Arahkan kamera ke QR Code di atas hingga tersambung.</li>
                  </ol>
                  <p className="wa-bot-qr-note">
                    <i className="fa-solid fa-circle-check text-success"></i> Setelah berhasil discan,
                    menu otomatis berubah centang hijau <strong>Aktif 24 Jam</strong>!
                  </p>
                </div>
              </div>
            ) : isConnecting ? (
              <div className="wa-bot-loading-box">
                <i className="fa-solid fa-spinner fa-spin"></i>
                <div>
                  <strong>Menghasilkan QR Code WhatsApp Asli...</strong>
                  <p>Mohon tunggu 2–5 detik sementara mesin WhatsApp menyiapkan sesi Multi-Device.</p>
                </div>
              </div>
            ) : (
              <div className="wa-bot-worker-notice">
                <div className="wa-bot-worker-notice-head">
                  <i className="fa-solid fa-server"></i>
                  <strong>
                    {isWorkerOnline
                      ? 'Masukkan Nama Bot & Nomor 08xx lalu klik "Aktifkan"'
                      : 'Bot Worker 24 Jam (Node.js) Belum Aktif'}
                  </strong>
                </div>
                {!isWorkerOnline ? (
                  <p>
                    Domain <code>chaizstore.online</code> berjalan di Vercel Serverless yang tidak dapat menahan
                    koneksi WebSocket WhatsApp 24 jam sendirian. Untuk memunculkan QR Code asli dan menjaga bot{' '}
                    <strong>Aktif 24 Jam</strong>:
                    <br />
                    1. Jalankan <code>start-server.bat</code> (di PC/Laptop) atau jalankan{' '}
                    <code>node server/index.js</code> di VPS/Panel 24 jam.
                    <br />
                    2. Pastikan koneksi internet aktif; QR Code asli akan langsung muncul otomatis di bawah tombol{' '}
                    <strong>Aktifkan</strong>.
                  </p>
                ) : (
                  <p>
                    Server Bot sudah menyala. Klik tombol <strong>Aktifkan</strong> di atas untuk memunculkan QR Code
                    WhatsApp dan menghubungkan nomor bot toko Anda.
                  </p>
                )}
                {waBotState.errorMessage && isWorkerOnline && (
                  <div className="wa-bot-alert is-warn">
                    <i className="fa-solid fa-circle-info"></i>
                    <span>{waBotState.errorMessage}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Auto Receipt Outbox Log */}
        <div className="wa-bot-card">
          <div className="wa-bot-card-head">
            <h3>
              <i className="fa-solid fa-receipt"></i> Riwayat Struk Otomatis
            </h3>
            <span className="wa-bot-outbox-count">{waBotOutbox.length} Log</span>
          </div>

          <div className="wa-bot-auto-rules">
            <div className="wa-bot-rule-chip">
              <i className="fa-solid fa-globe"></i>
              <span>
                <strong>Proses di Web Saja</strong> -&gt; Kirim Struk Otomatis
              </span>
            </div>
            <div className="wa-bot-rule-chip">
              <i className="fa-solid fa-bolt"></i>
              <span>
                <strong>Instant Auto</strong> -&gt; Kirim Struk Otomatis
              </span>
            </div>
          </div>

          {waBotOutbox.length === 0 ? (
            <div className="wa-bot-empty-outbox">
              <i className="fa-brands fa-whatsapp"></i>
              <p>Belum ada struk otomatis yang dikirim oleh Bot.</p>
              <span>
                Begitu Bot tersambung (Aktif 24 Jam), pesanan dari menu Pesanan -&gt; Proses di Web Saja atau
                produk Instant akan tercatat pengirimannya di sini.
              </span>
            </div>
          ) : (
            <div className="wa-bot-outbox-list">
              {waBotOutbox.map((job) => {
                const st = String(job.status || 'queued');
                const sourceLabel =
                  job.triggerSource === 'instant_auto'
                    ? 'Instant Auto'
                    : job.triggerSource === 'bot_test'
                    ? 'Tes Bot'
                    : 'Proses di Web';
                return (
                  <div key={job.id} className={`wa-bot-outbox-item status-${st}`}>
                    <div className="wa-bot-outbox-top">
                      <div className="wa-bot-outbox-target">
                        <strong>{job.customerName || 'Pelanggan'}</strong>
                        <span>{job.phone || job.cleanPhone}</span>
                      </div>
                      <span className={`wa-bot-outbox-badge st-${st}`}>
                        {st === 'sent' ? (
                          <>
                            <i className="fa-solid fa-check-double"></i> Terkirim
                          </>
                        ) : st === 'failed' ? (
                          <>
                            <i className="fa-solid fa-circle-xmark"></i> Gagal
                          </>
                        ) : (
                          <>
                            <i className="fa-solid fa-clock"></i> Antrean
                          </>
                        )}
                      </span>
                    </div>
                    <div className="wa-bot-outbox-meta">
                      <span>
                        <i className="fa-solid fa-tag"></i> {sourceLabel}
                        {job.orderId ? ` • #${job.orderId}` : ''}
                        {job.hasReceiptImage && (
                          <span className="wa-bot-outbox-img-pill">
                            <i className="fa-solid fa-file-image"></i> Foto Nota
                          </span>
                        )}
                      </span>
                      <span>{formatDateTime(job.sentAt || job.createdAt)}</span>
                    </div>
                    {job.error && st !== 'sent' && (
                      <div className="wa-bot-outbox-err">{job.error}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
