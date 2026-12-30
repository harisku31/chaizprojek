import React, { useState, useEffect, useRef } from 'react';
import { normalizeIndonesianWaPhone, compressImageFile } from '../utils/format';
import {
  DEFAULT_PAYMENT_CONFIG,
  DEFAULT_PAYMENT_IMAGE_URL,
  DEFAULT_PAYMENT_KEYWORDS,
  DEFAULT_PAYMENT_MESSAGE,
  parsePaymentKeywords
} from '../utils/waPaymentConfig';
import { DEFAULT_WA_AI_CONFIG, WA_AI_MODEL_OPTIONS } from '../utils/waAiConfig';

export default function AdminWhatsAppBotTab({
  waBotState = {},
  waBotOutbox = [],
  waPaymentConfig = DEFAULT_PAYMENT_CONFIG,
  waAiConfig = DEFAULT_WA_AI_CONFIG,
  isActivating = false,
  isDisconnecting = false,
  isSavingPayment = false,
  isSavingAi = false,
  onRefresh,
  onActivate,
  onDisconnect,
  onSendTestReceipt,
  onSavePaymentConfig,
  onSendPaymentTest,
  onSaveAiConfig,
  onTestAiReply
}) {
  const [botNameInput, setBotNameInput] = useState(
    () => waBotState.botName || 'ChaizStore Official Bot'
  );
  const [botPhoneInput, setBotPhoneInput] = useState(() => waBotState.botPhone || '');
  const [hasEditedInputs, setHasEditedInputs] = useState(false);
  const [formError, setFormError] = useState('');
  const [testPhoneInput, setTestPhoneInput] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);

  // Auto-Reply Payment ("pay" / "payment") state
  const [payEnabled, setPayEnabled] = useState(() => waPaymentConfig?.enabled !== false);
  const [payScope, setPayScope] = useState(() => waPaymentConfig?.scope || 'all');
  const [payReplyToSelf, setPayReplyToSelf] = useState(() => waPaymentConfig?.replyToSelf !== false);
  const [payIncludeImage, setPayIncludeImage] = useState(() => waPaymentConfig?.includeImage !== false);
  const [payKeywordsText, setPayKeywordsText] = useState(() =>
    (waPaymentConfig?.keywords || DEFAULT_PAYMENT_KEYWORDS).join(', ')
  );
  const [payMessage, setPayMessage] = useState(
    () => waPaymentConfig?.message || DEFAULT_PAYMENT_MESSAGE
  );
  const [payImageDataUrl, setPayImageDataUrl] = useState(() => waPaymentConfig?.imageDataUrl || '');
  const [hasEditedPayment, setHasEditedPayment] = useState(false);
  const [payFormError, setPayFormError] = useState('');
  const [payTestPhone, setPayTestPhone] = useState('');
  const [isSendingPayTest, setIsSendingPayTest] = useState(false);

  // AI Bot CS & Kasir Otomatis state
  const [aiEnabled, setAiEnabled] = useState(() => waAiConfig?.enabled !== false);
  const [aiScope, setAiScope] = useState(() => waAiConfig?.scope || 'all');
  const [aiFollowupDelaySec, setAiFollowupDelaySec] = useState(() =>
    Number(waAiConfig?.followupDelaySec || 10)
  );
  const [aiQrisExpiryMinutes, setAiQrisExpiryMinutes] = useState(() =>
    Number(waAiConfig?.qrisExpiryMinutes || 10)
  );
  const [aiPrimaryModel, setAiPrimaryModel] = useState(
    () => waAiConfig?.primaryModel || 'gemini-flash-lite-latest'
  );
  const [aiApiKeyInput, setAiApiKeyInput] = useState(() => waAiConfig?.apiKey || '');
  const [showAiApiKey, setShowAiApiKey] = useState(true);
  const [hasEditedAi, setHasEditedAi] = useState(false);
  const [aiFormError, setAiFormError] = useState('');
  const [aiTestQuery, setAiTestQuery] = useState('gemini pro 1 bulan sisa berapa?');
  const [aiTestOutput, setAiTestOutput] = useState(null);
  const [isTestingAi, setIsTestingAi] = useState(false);

  const stageRef = useRef(null);
  const shouldScrollStageRef = useRef(false);
  const payFileInputRef = useRef(null);

  useEffect(() => {
    if (hasEditedAi || !waAiConfig) return;
    setAiEnabled(waAiConfig.enabled !== false);
    setAiScope(waAiConfig.scope || 'all');
    setAiFollowupDelaySec(Number(waAiConfig.followupDelaySec || 10));
    setAiQrisExpiryMinutes(Number(waAiConfig.qrisExpiryMinutes || 10));
    setAiPrimaryModel(waAiConfig.primaryModel || 'gemini-flash-lite-latest');
    if (waAiConfig.apiKey !== undefined) {
      setAiApiKeyInput(waAiConfig.apiKey || '');
    }
  }, [waAiConfig, hasEditedAi]);

  useEffect(() => {
    if (hasEditedPayment || !waPaymentConfig) return;
    setPayEnabled(waPaymentConfig.enabled !== false);
    setPayScope(waPaymentConfig.scope || 'all');
    setPayReplyToSelf(waPaymentConfig.replyToSelf !== false);
    setPayIncludeImage(waPaymentConfig.includeImage !== false);
    setPayKeywordsText((waPaymentConfig.keywords || DEFAULT_PAYMENT_KEYWORDS).join(', '));
    setPayMessage(waPaymentConfig.message || DEFAULT_PAYMENT_MESSAGE);
    setPayImageDataUrl(waPaymentConfig.imageDataUrl || '');
  }, [waPaymentConfig, hasEditedPayment]);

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

  const handleUploadPaymentImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type?.startsWith('image/')) {
      setPayFormError('Pilih file gambar (JPG, PNG, atau WebP) untuk foto QRIS / Payment.');
      return;
    }
    setPayFormError('');
    const compressed = await compressImageFile(file, 1080, 1440, 0.85);
    if (compressed) {
      setHasEditedPayment(true);
      setPayImageDataUrl(compressed);
      setPayIncludeImage(true);
    } else {
      setPayFormError('Gagal membaca gambar yang dipilih. Coba file lain.');
    }
  };

  const buildPaymentPayload = () => ({
    enabled: Boolean(payEnabled),
    scope: payScope,
    replyToSelf: Boolean(payReplyToSelf),
    includeImage: Boolean(payIncludeImage),
    keywords: parsePaymentKeywords(payKeywordsText),
    message: String(payMessage || '').trim() || DEFAULT_PAYMENT_MESSAGE,
    imageDataUrl: payImageDataUrl || ''
  });

  const handleSavePaymentForm = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    setPayFormError('');
    const kws = parsePaymentKeywords(payKeywordsText);
    if (kws.length === 0) {
      setPayFormError('Minimal masukkan 1 kata kunci pemicu (misal: pay, payment).');
      return;
    }
    if (!String(payMessage || '').trim()) {
      setPayFormError('Pesan Payment tidak boleh kosong.');
      return;
    }
    const ok = await onSavePaymentConfig?.(buildPaymentPayload());
    if (ok !== false) {
      setHasEditedPayment(false);
    }
  };

  const handleTestPaymentSend = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    setPayFormError('');
    const norm = normalizeIndonesianWaPhone(payTestPhone || testPhoneInput || botPhoneInput);
    if (!norm.isValid) {
      setPayFormError('Masukkan nomor WhatsApp tujuan tes yang valid (awalan 08xx).');
      return;
    }
    setIsSendingPayTest(true);
    try {
      if (hasEditedPayment && onSavePaymentConfig) {
        const savedOk = await onSavePaymentConfig(buildPaymentPayload());
        if (savedOk !== false) setHasEditedPayment(false);
      }
      await onSendPaymentTest?.(norm.display08);
    } finally {
      setIsSendingPayTest(false);
    }
  };

  const handleSaveAiForm = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    setAiFormError('');
    const typedKey = aiApiKeyInput.trim();
    const shouldUpdateKey = Boolean(typedKey && typedKey !== String(waAiConfig?.apiKey || '').trim());
    const payload = {
      enabled: Boolean(aiEnabled),
      scope: aiScope,
      followupDelaySec: Math.min(60, Math.max(5, Number(aiFollowupDelaySec) || 10)),
      qrisExpiryMinutes: Math.min(30, Math.max(3, Number(aiQrisExpiryMinutes) || 10)),
      primaryModel: aiPrimaryModel,
      ...(shouldUpdateKey ? { apiKey: typedKey } : {})
    };
    const ok = await onSaveAiConfig?.(payload);
    if (ok !== false) {
      setHasEditedAi(false);
    }
  };

  const handleTestAiPreview = async () => {
    const q = String(aiTestQuery || '').trim();
    if (!q) return;
    setIsTestingAi(true);
    try {
      const res = await onTestAiReply?.(q);
      if (res?.success && res?.data) {
        setAiTestOutput(res.data);
      } else {
        setAiFormError(res?.error || 'Gagal menjalankan tes AI.');
      }
    } finally {
      setIsTestingAi(false);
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
                <strong>Proses di Web Saja</strong> -&gt; Kirim Nota Saja (Gmail &amp; No. HP)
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
                    ? 'Instant Auto (Nota)'
                    : job.triggerSource === 'wa_fulfill_account'
                    ? 'Kirim Akun WA'
                    : job.triggerSource === 'wa_fulfill_nota'
                    ? 'Kirim Nota WA'
                    : job.triggerSource === 'bot_test'
                    ? 'Tes Bot'
                    : job.triggerSource === 'payment_test'
                    ? 'Tes Payment'
                    : job.triggerSource === 'auto_payment_group'
                    ? 'Auto Payment (Grup)'
                    : job.triggerSource === 'auto_payment_private'
                    ? 'Auto Payment (Pribadi)'
                    : job.triggerSource === 'ai_bot_order'
                    ? 'AI Kasir Bot'
                    : 'Proses di Web (Nota)';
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

      {/* AUTO-REPLY PAYMENT ("pay" / "payment") SECTION */}
      <div className="wa-bot-card wa-pay-card" data-testid="wa-pay-auto-card">
        <div className="wa-pay-header">
          <div className="wa-pay-header-left">
            <div className="wa-pay-icon">
              <i className="fa-solid fa-qrcode"></i>
            </div>
            <div>
              <div className="wa-pay-title-row">
                <h3>Auto-Reply Payment (Grup &amp; Pribadi)</h3>
                <span className={`wa-pay-status-badge ${payEnabled ? 'is-active' : 'is-paused'}`}>
                  <i className={`fa-solid ${payEnabled ? 'fa-bolt' : 'fa-pause'}`}></i>
                  {payEnabled
                    ? `Aktif (${payScope === 'group' ? 'Hanya Grup' : payScope === 'private' ? 'Hanya Pribadi' : 'Grup & Pribadi'})`
                    : 'Nonaktif'}
                </span>
              </div>
              <p className="wa-pay-sub">
                Setiap ada yang mengetik <strong>pay</strong> atau <strong>payment</strong> di Grup WA maupun Chat
                Pribadi, Bot otomatis membalas <strong>Foto QRIS + Teks Payment ChaizStore</strong> di bawah ini.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={payEnabled}
            data-testid="wa-pay-enable-toggle"
            className={`wa-pay-toggle-btn ${payEnabled ? 'is-on' : 'is-off'}`}
            onClick={() => {
              setHasEditedPayment(true);
              setPayEnabled((v) => !v);
            }}
          >
            <span className="wa-pay-toggle-knob"></span>
            <span>{payEnabled ? 'AKTIF' : 'MATI'}</span>
          </button>
        </div>

        <form onSubmit={handleSavePaymentForm} className="wa-pay-form">
          <div className="wa-pay-controls-row">
            <div className="wa-bot-field">
              <label>
                <i className="fa-solid fa-comments"></i> Target Balas Otomatis
              </label>
              <div className="wa-pay-scope-group">
                {[
                  { id: 'all', label: 'Grup & Pribadi', icon: 'fa-users' },
                  { id: 'group', label: 'Hanya Grup', icon: 'fa-user-group' },
                  { id: 'private', label: 'Hanya Pribadi', icon: 'fa-user' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`wa-pay-scope-btn ${payScope === opt.id ? 'active' : ''}`}
                    onClick={() => {
                      setHasEditedPayment(true);
                      setPayScope(opt.id);
                    }}
                  >
                    <i className={`fa-solid ${opt.icon}`}></i> {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="wa-bot-field">
              <label htmlFor="wa-pay-keywords-input">
                <i className="fa-solid fa-key"></i> Kata Kunci Pemicu (pisahkan dengan koma)
              </label>
              <input
                id="wa-pay-keywords-input"
                type="text"
                value={payKeywordsText}
                onChange={(e) => {
                  setHasEditedPayment(true);
                  setPayKeywordsText(e.target.value);
                  setPayFormError('');
                }}
                placeholder="pay, payment"
              />
              <small className="wa-pay-hint">
                Aman anti salah kirim: kata seperti &ldquo;gopay&rdquo; atau &ldquo;paypal&rdquo; tidak memicu kata &ldquo;pay&rdquo;.
              </small>
            </div>
          </div>

          <label className="wa-pay-checkbox-line">
            <input
              type="checkbox"
              checked={payReplyToSelf}
              onChange={(e) => {
                setHasEditedPayment(true);
                setPayReplyToSelf(e.target.checked);
              }}
            />
            <span>
              <strong>Balas juga saat nomor Admin sendiri mengetik kata kunci</strong> (berguna saat Anda sendiri mengetik{' '}
              <code>pay</code> / <code>payment</code> di grup atau chat pelanggan)
            </span>
          </label>

          <div className="wa-pay-content-grid">
            {/* Left: Foto QRIS / Payment */}
            <div className="wa-pay-media-box">
              <div className="wa-pay-box-head">
                <span>
                  <i className="fa-solid fa-image"></i> Foto QRIS / Payment
                </span>
                <label className="wa-pay-mini-check">
                  <input
                    type="checkbox"
                    checked={payIncludeImage}
                    onChange={(e) => {
                      setHasEditedPayment(true);
                      setPayIncludeImage(e.target.checked);
                    }}
                  />
                  <span>Kirim Foto</span>
                </label>
              </div>

              <div className={`wa-pay-img-frame ${!payIncludeImage ? 'is-disabled' : ''}`}>
                <img
                  src={payImageDataUrl || DEFAULT_PAYMENT_IMAGE_URL}
                  alt="Foto QRIS Payment ChaizStore"
                  data-testid="wa-pay-qris-preview"
                />
                {!payIncludeImage && (
                  <div className="wa-pay-img-off-overlay">Foto dinonaktifkan (kirim teks saja)</div>
                )}
              </div>

              <div className="wa-pay-media-btns">
                <input
                  ref={payFileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleUploadPaymentImage}
                />
                <button
                  type="button"
                  className="wa-pay-secondary-btn"
                  onClick={() => payFileInputRef.current?.click()}
                >
                  <i className="fa-solid fa-upload"></i> Ganti Foto
                </button>
                <button
                  type="button"
                  className="wa-pay-secondary-btn"
                  onClick={() => {
                    setHasEditedPayment(true);
                    setPayImageDataUrl('');
                    setPayIncludeImage(true);
                  }}
                >
                  <i className="fa-solid fa-rotate-left"></i> Foto QRIS Bawaan
                </button>
              </div>
            </div>

            {/* Right: Pesan Teks Payment */}
            <div className="wa-pay-text-box">
              <div className="wa-pay-box-head">
                <label htmlFor="wa-pay-message-input">
                  <i className="fa-solid fa-align-left"></i> Pesan Teks Payment (Caption Foto)
                </label>
                <button
                  type="button"
                  className="wa-pay-reset-link"
                  onClick={() => {
                    setHasEditedPayment(true);
                    setPayMessage(DEFAULT_PAYMENT_MESSAGE);
                    setPayKeywordsText(DEFAULT_PAYMENT_KEYWORDS.join(', '));
                  }}
                >
                  Reset Teks Default
                </button>
              </div>

              <textarea
                id="wa-pay-message-input"
                className="wa-pay-textarea"
                rows={13}
                value={payMessage}
                onChange={(e) => {
                  setHasEditedPayment(true);
                  setPayMessage(e.target.value);
                  setPayFormError('');
                }}
                placeholder={DEFAULT_PAYMENT_MESSAGE}
              />
            </div>
          </div>

          {payFormError && (
            <div className="wa-bot-alert is-error">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{payFormError}</span>
            </div>
          )}

          <div className="wa-pay-footer-actions">
            <button
              type="submit"
              className="wa-pay-save-btn"
              disabled={isSavingPayment}
              data-testid="wa-pay-save-btn"
            >
              {isSavingPayment ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i> Menyimpan...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-floppy-disk"></i> Simpan Pengaturan Auto-Payment
                </>
              )}
            </button>

            <div className="wa-pay-test-group">
              <input
                type="tel"
                inputMode="numeric"
                placeholder="No. WA tes payment (08xxx)"
                value={payTestPhone}
                onChange={(e) => setPayTestPhone(e.target.value.replace(/[^0-9+]/g, ''))}
                data-testid="wa-pay-test-phone"
              />
              <button
                type="button"
                className="wa-bot-test-btn"
                disabled={isSendingPayTest || isSavingPayment}
                onClick={handleTestPaymentSend}
                data-testid="wa-pay-test-btn"
              >
                {isSendingPayTest ? (
                  <i className="fa-solid fa-spinner fa-spin"></i>
                ) : (
                  <i className="fa-solid fa-paper-plane"></i>
                )}{' '}
                Tes Kirim Payment
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* AI BOT CS & TRANSAKSI OTOMATIS (GEMINI AI + GUDANG + QRIS GATEWAY) */}
      <div className="wa-bot-card wa-ai-card" data-testid="wa-ai-bot-card">
        <div className="wa-pay-header">
          <div className="wa-pay-header-left">
            <div className="wa-ai-icon">
              <i className="fa-solid fa-wand-magic-sparkles"></i>
            </div>
            <div>
              <div className="wa-pay-title-row">
                <h3>AI Bot CS &amp; Kasir Otomatis (Gemini AI)</h3>
                <span className={`wa-pay-status-badge ${aiEnabled ? 'is-active' : 'is-paused'}`}>
                  <i className={`fa-solid ${aiEnabled ? 'fa-brain' : 'fa-pause'}`}></i>
                  {aiEnabled
                    ? waAiConfig?.hasApiKey
                      ? `Aktif (${waAiConfig.apiKeyMasked || 'API Siap'})`
                      : 'Aktif (Butuh API Key)'
                    : 'Nonaktif'}
                </span>
                <span className="wa-ai-privacy-badge">
                  <i className="fa-solid fa-shield-halved"></i> Dilarang Transaksi di Grup
                </span>
              </div>
              <p className="wa-pay-sub">
                Menjawab cek restock &amp; sisa durasi Gudang real-time, menunggu {aiFollowupDelaySec} detik lalu tanya
                &ldquo;Mau beli?&rdquo;, otomatis pindah ke Chat Pribadi (DM) untuk mengirim QRIS Gateway ({aiQrisExpiryMinutes}{' '}
                menit), hapus QRIS saat lunas, kirim akun &amp; Foto Nota (Instant) atau teruskan ke Admin (Manual), lalu
                tutup obrolan dengan sopan.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={aiEnabled}
            data-testid="wa-ai-enable-toggle"
            className={`wa-pay-toggle-btn ${aiEnabled ? 'is-on' : 'is-off'}`}
            onClick={() => {
              setHasEditedAi(true);
              setAiEnabled((v) => !v);
            }}
          >
            <span className="wa-pay-toggle-knob"></span>
            <span>{aiEnabled ? 'AKTIF' : 'MATI'}</span>
          </button>
        </div>

        <div className="wa-ai-steps-strip">
          <div className="wa-ai-step-pill">
            <span>1</span> Cek Gudang Live (Durasi &amp; Sisa)
          </div>
          <div className="wa-ai-step-pill">
            <span>2</span> Jeda {aiFollowupDelaySec}d Tanya Mau Beli
          </div>
          <div className="wa-ai-step-pill">
            <span>3</span> Grup Pindah ke Chat Pribadi (DM)
          </div>
          <div className="wa-ai-step-pill">
            <span>4</span> QRIS {aiQrisExpiryMinutes}m -&gt; Lunas Hapus -&gt; Nota + Akun
          </div>
        </div>

        <form onSubmit={handleSaveAiForm} className="wa-pay-form">
          <div className="wa-pay-controls-row">
            <div className="wa-bot-field">
              <label>
                <i className="fa-solid fa-layer-group"></i> Jangkauan AI Bot
              </label>
              <div className="wa-pay-scope-group">
                {[
                  { id: 'all', label: 'Grup & Pribadi', icon: 'fa-users' },
                  { id: 'private', label: 'Hanya Pribadi', icon: 'fa-user' },
                  { id: 'group', label: 'Hanya Grup', icon: 'fa-user-group' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`wa-pay-scope-btn ${aiScope === opt.id ? 'active' : ''}`}
                    onClick={() => {
                      setHasEditedAi(true);
                      setAiScope(opt.id);
                    }}
                  >
                    <i className={`fa-solid ${opt.icon}`}></i> {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="wa-bot-field">
              <label htmlFor="wa-ai-model-select">
                <i className="fa-solid fa-microchip"></i> Model Gemini AI Utama
              </label>
              <select
                id="wa-ai-model-select"
                className="wa-ai-select"
                value={aiPrimaryModel}
                onChange={(e) => {
                  setHasEditedAi(true);
                  setAiPrimaryModel(e.target.value);
                }}
              >
                {WA_AI_MODEL_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="wa-ai-triple-row">
            <div className="wa-bot-field">
              <label htmlFor="wa-ai-delay-input">
                <i className="fa-solid fa-stopwatch"></i> Tunggu Tanya Beli (Detik)
              </label>
              <input
                id="wa-ai-delay-input"
                type="number"
                min={5}
                max={60}
                value={aiFollowupDelaySec}
                onChange={(e) => {
                  setHasEditedAi(true);
                  setAiFollowupDelaySec(e.target.value);
                }}
              />
            </div>

            <div className="wa-bot-field">
              <label htmlFor="wa-ai-qris-input">
                <i className="fa-solid fa-clock"></i> Estimasi QRIS Gateway (Menit)
              </label>
              <input
                id="wa-ai-qris-input"
                type="number"
                min={3}
                max={30}
                value={aiQrisExpiryMinutes}
                onChange={(e) => {
                  setHasEditedAi(true);
                  setAiQrisExpiryMinutes(e.target.value);
                }}
              />
            </div>

            <div className="wa-bot-field">
              <label htmlFor="wa-ai-apikey-input">
                <i className="fa-solid fa-key"></i> Gemini API Key{' '}
                {waAiConfig?.hasApiKey && (
                  <span className="wa-ai-key-badge">Terpasang ({waAiConfig.apiKeyMasked})</span>
                )}
              </label>
              <div className="wa-ai-key-input-wrap">
                <input
                  id="wa-ai-apikey-input"
                  type={showAiApiKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={aiApiKeyInput}
                  onChange={(e) => {
                    setHasEditedAi(true);
                    setAiApiKeyInput(e.target.value);
                  }}
                  placeholder={
                    waAiConfig?.hasApiKey
                      ? 'Biarkan kosong atau tempel API Key untuk sinkron Cloud'
                      : 'Tempel Gemini API Key di sini...'
                  }
                />
                <button
                  type="button"
                  className="wa-ai-eye-btn"
                  onClick={() => setShowAiApiKey((v) => !v)}
                  title={showAiApiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                >
                  <i className={`fa-solid ${showAiApiKey ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>
          </div>

          {aiFormError && (
            <div className="wa-bot-alert is-error">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{aiFormError}</span>
            </div>
          )}

          <div className="wa-pay-footer-actions">
            <button
              type="submit"
              className="wa-pay-save-btn"
              disabled={isSavingAi}
              data-testid="wa-ai-save-btn"
            >
              {isSavingAi ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i> Menyimpan...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-floppy-disk"></i> Simpan Pengaturan AI Bot
                </>
              )}
            </button>

            <div className="wa-pay-test-group">
              <input
                type="text"
                placeholder="Tes tanya AI (mis: gemini pro)"
                value={aiTestQuery}
                onChange={(e) => setAiTestQuery(e.target.value)}
                data-testid="wa-ai-test-input"
              />
              <button
                type="button"
                className="wa-bot-test-btn"
                disabled={isTestingAi}
                onClick={handleTestAiPreview}
                data-testid="wa-ai-test-btn"
              >
                {isTestingAi ? (
                  <i className="fa-solid fa-spinner fa-spin"></i>
                ) : (
                  <i className="fa-solid fa-vial"></i>
                )}{' '}
                Tes Jawaban AI
              </button>
            </div>
          </div>

          {aiTestOutput?.reply && (
            <div className="wa-ai-test-result" data-testid="wa-ai-test-output">
              <div className="wa-ai-test-head">
                <span>
                  <i className="fa-solid fa-robot"></i> Simulasi Jawaban AI ({aiTestOutput.modelUsed || 'AI'})
                </span>
              </div>
              <pre>{aiTestOutput.reply}</pre>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
