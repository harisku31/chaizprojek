import React, { useState, useEffect } from 'react';
import {
  getCustomerReviews,
  createNewCustomerReview,
  addReplyToCustomerReview,
  listenToCustomerReviews,
  syncCustomerReviewsFromCloud,
  formatIndonesianDateTime,
  formatRelativeTimeId
} from '../utils/transactions';
import { playUserSuccessSound } from '../utils/audioNotification';
import { recordUserActivity } from '../utils/userTracker';

export default function Testimonials({
  onOpenAllReviews,
  authUser = null,
  onOpenLogin,
  onShowToast
}) {
  const [reviews, setReviews] = useState(() => getCustomerReviews());
  const [guestName, setGuestName] = useState('');
  const [commentText, setCommentText] = useState('');
  const [stars, setStars] = useState(5);
  const [category, setCategory] = useState('Komentar & Testimoni');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Per-card reply state
  const [openReplyId, setOpenReplyId] = useState(null);
  const [replyTextMap, setReplyTextMap] = useState({});
  const [replyGuestName, setReplyGuestName] = useState('');
  const [timeTick, setTimeTick] = useState(0);

  useEffect(() => {
    setReviews(getCustomerReviews());

    syncCustomerReviewsFromCloud().then((fresh) => {
      if (Array.isArray(fresh) && fresh.length > 0) {
        setReviews(fresh);
      }
    });

    const unsubscribe = listenToCustomerReviews((liveReviews) => {
      if (Array.isArray(liveReviews) && liveReviews.length > 0) {
        setReviews(liveReviews);
      }
    });

    let bc = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        bc = new BroadcastChannel('chaiz_admin_sync');
        bc.onmessage = (ev) => {
          if (ev.data?.type === 'NEW_CUSTOMER_REVIEW' || ev.data?.type === 'REVIEWS_UPDATED') {
            setReviews(getCustomerReviews());
          }
        };
      }
    } catch (e) {}

    const interval = setInterval(() => setTimeTick((t) => t + 1), 30000);

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
      if (bc) bc.close();
      clearInterval(interval);
    };
  }, []);

  const handleSubmitMainComment = (e) => {
    e.preventDefault();
    const cleanText = commentText.trim();
    const cleanName = guestName.trim();

    if (!authUser && cleanName.length < 2) {
      onShowToast?.('Masukkan nama kamu (minimal 2 huruf) atau masuk dengan akun terlebih dahulu.', 'fa-triangle-exclamation text-warning');
      return;
    }

    if (cleanText.length < 3) {
      onShowToast?.('Silakan tulis komentar minimal 3 karakter.', 'fa-triangle-exclamation text-warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = createNewCustomerReview({
        user: authUser,
        guestName: cleanName,
        stars,
        text: cleanText,
        category
      });

      setReviews((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      setCommentText('');
      setStars(5);

      if (authUser) {
        recordUserActivity(authUser, 'POST_TESTIMONIAL_COMMENT', `Mengirim komentar testimoni: "${cleanText.slice(0, 60)}"`);
      }

      try {
        playUserSuccessSound();
      } catch {}

      onShowToast?.('Komentar kamu berhasil diterbitkan & langsung bisa dibaca! ✨', 'fa-circle-check text-success');
    } catch (err) {
      onShowToast?.('Gagal mengirim komentar. Silakan coba lagi.', 'fa-triangle-exclamation text-danger');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitReply = (e, reviewId) => {
    e.preventDefault();
    const rawReply = String(replyTextMap[reviewId] || '').trim();
    const cleanGuest = replyGuestName.trim();

    if (!authUser && cleanGuest.length < 2) {
      onShowToast?.('Masukkan nama kamu atau login sebelum membalas komentar.', 'fa-triangle-exclamation text-warning');
      return;
    }

    if (rawReply.length < 2) {
      onShowToast?.('Tulis balasan komentar minimal 2 karakter.', 'fa-triangle-exclamation text-warning');
      return;
    }

    try {
      const { reviews: nextReviews } = addReplyToCustomerReview(reviewId, {
        user: authUser,
        guestName: cleanGuest,
        text: rawReply
      });
      setReviews(nextReviews);
      setReplyTextMap((prev) => ({ ...prev, [reviewId]: '' }));

      if (authUser) {
        recordUserActivity(authUser, 'REPLY_TESTIMONIAL', `Membalas komentar testimoni (${reviewId})`);
      }

      try {
        playUserSuccessSound();
      } catch {}

      onShowToast?.('Balasan komentar ditambahkan realtime!', 'fa-circle-check text-success');
    } catch (err) {
      onShowToast?.(err.message || 'Gagal mengirim balasan komentar.', 'fa-triangle-exclamation text-danger');
    }
  };

  const totalRepliesCount = reviews.reduce((acc, r) => acc + (Array.isArray(r.comments) ? r.comments.length : 0), 0);
  const displayReviews = reviews.slice(0, 6);
  const currentWibLabel = formatIndonesianDateTime(new Date());

  return (
    <section className="testimonials-section" id="testimoni" data-tick={timeTick}>
      <style>{`
        .testi-live-status-row {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          flex-wrap: wrap;
          margin-top: 10px;
        }

        .testi-status-chip {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 5px 12px;
          border-radius: 999px;
          background: rgba(16, 185, 129, 0.12);
          border: 1px solid rgba(16, 185, 129, 0.35);
          color: #059669;
          font-size: 12px;
          font-weight: 700;
        }

        [data-theme="dark"] .testi-status-chip {
          color: #34d399;
        }

        .testi-time-chip {
          background: rgba(99, 102, 241, 0.12);
          border-color: rgba(99, 102, 241, 0.32);
          color: #4f46e5;
        }

        [data-theme="dark"] .testi-time-chip {
          color: #a5b4fc;
        }

        .testi-dot-live {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #10b981;
          box-shadow: 0 0 8px #10b981;
        }

        .testi-inline-composer {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          padding: 20px 22px;
          margin-bottom: 26px;
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
        }

        [data-theme="dark"] .testi-inline-composer {
          background: #111827;
          border-color: rgba(255, 255, 255, 0.1);
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
        }

        .testi-composer-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 14px;
        }

        .testi-composer-title {
          display: flex;
          align-items: center;
          gap: 9px;
          font-size: 15.5px;
          font-weight: 800;
          color: #0f172a;
        }

        [data-theme="dark"] .testi-composer-title {
          color: #f8fafc;
        }

        .testi-composer-controls {
          display: grid;
          grid-template-columns: 1fr 1fr auto;
          gap: 10px;
          margin-bottom: 10px;
          align-items: center;
        }

        .testi-comp-input,
        .testi-comp-select,
        .testi-comp-textarea {
          width: 100%;
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          padding: 9px 12px;
          color: #0f172a;
          font-size: 13.5px;
          font-family: inherit;
          box-sizing: border-box;
        }

        [data-theme="dark"] .testi-comp-input,
        [data-theme="dark"] .testi-comp-select,
        [data-theme="dark"] .testi-comp-textarea {
          background: #0b1120;
          border-color: rgba(255, 255, 255, 0.14);
          color: #f8fafc;
        }

        .testi-comp-input:focus,
        .testi-comp-select:focus,
        .testi-comp-textarea:focus {
          outline: none;
          border-color: #6366f1;
          box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.16);
        }

        .testi-comp-textarea {
          min-height: 78px;
          resize: vertical;
        }

        .testi-star-picks {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 6px 10px;
          border-radius: 10px;
          background: #f8fafc;
          border: 1px solid #cbd5e1;
        }

        [data-theme="dark"] .testi-star-picks {
          background: #0b1120;
          border-color: rgba(255, 255, 255, 0.14);
        }

        .testi-star-pick-btn {
          background: none;
          border: none;
          padding: 2px;
          cursor: pointer;
          font-size: 16px;
          color: #cbd5e1;
          transition: transform 0.12s ease;
        }

        .testi-star-pick-btn.active {
          color: #f59e0b;
        }

        .testi-comp-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
          margin-top: 10px;
        }

        .testi-comp-submit {
          padding: 9px 18px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #4f46e5, #6366f1);
          color: #ffffff;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }

        .testi-comp-submit:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .testi-rel-pill {
          font-size: 10.5px;
          font-weight: 700;
          padding: 2px 7px;
          border-radius: 999px;
          background: rgba(16, 185, 129, 0.12);
          color: #059669;
          margin-left: 6px;
        }

        [data-theme="dark"] .testi-rel-pill {
          color: #34d399;
        }

        .testi-card-comments-box {
          margin-top: 12px;
          padding-top: 10px;
          border-top: 1px dashed #cbd5e1;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        [data-theme="dark"] .testi-card-comments-box {
          border-top-color: rgba(255, 255, 255, 0.12);
        }

        .testi-reply-preview-item {
          padding: 8px 10px;
          border-radius: 9px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          font-size: 12px;
        }

        [data-theme="dark"] .testi-reply-preview-item {
          background: rgba(15, 23, 42, 0.72);
          border-color: rgba(255, 255, 255, 0.08);
        }

        .testi-reply-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          margin-bottom: 3px;
        }

        .testi-reply-head strong {
          font-size: 11.5px;
          color: #0f172a;
        }

        [data-theme="dark"] .testi-reply-head strong {
          color: #f8fafc;
        }

        .testi-reply-head small {
          font-size: 10.5px;
          color: #64748b;
        }

        [data-theme="dark"] .testi-reply-head small {
          color: #94a3b8;
        }

        .testi-reply-body {
          margin: 0;
          color: #334155;
          line-height: 1.4;
          font-size: 12px;
        }

        [data-theme="dark"] .testi-reply-body {
          color: #cbd5e1;
        }

        .testi-reply-toggle-btn {
          background: transparent;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          padding: 5px 10px;
          font-size: 11.5px;
          font-weight: 600;
          color: #475569;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          align-self: flex-start;
        }

        [data-theme="dark"] .testi-reply-toggle-btn {
          border-color: rgba(255, 255, 255, 0.14);
          color: #cbd5e1;
        }

        .testi-reply-inline-form {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .testi-reply-input-row {
          display: flex;
          gap: 6px;
        }

        .testi-reply-send-btn {
          padding: 0 12px;
          border-radius: 8px;
          border: none;
          background: #4f46e5;
          color: #ffffff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        @media (max-width: 720px) {
          .testi-composer-controls {
            grid-template-columns: 1fr;
          }

          .testi-comp-input,
          .testi-comp-select,
          .testi-comp-textarea {
            font-size: 16px;
          }
        }
      `}</style>

      <div className="container">
        <div className="section-title text-center">
          <span className="subheading">
            <i className="fa-solid fa-star text-warning"></i> KATA MEREKA & KOMENTAR REALTIME
          </span>
          <h2>Testimoni & Komentar Pembeli</h2>
          <p>Ulasan asli dan komentar pembeli yang aktif tersimpan langsung berdasarkan tanggal &amp; waktu.</p>

          <div className="testi-live-status-row">
            <span className="testi-status-chip">
              <span className="testi-dot-live"></span>
              <span>Komentar Aktif &bull; {reviews.length} Ulasan &bull; {totalRepliesCount} Balasan</span>
            </span>
            <span className="testi-status-chip testi-time-chip">
              <i className="fa-regular fa-clock"></i>
              <span>{currentWibLabel}</span>
            </span>
          </div>
        </div>

        {/* Form Komentar Langsung di Bagian Testimoni */}
        <form className="testi-inline-composer" onSubmit={handleSubmitMainComment}>
          <div className="testi-composer-top">
            <div className="testi-composer-title">
              <i className="fa-solid fa-comments text-primary"></i>
              <span>Tulis Komentar / Testimoni Kamu</span>
            </div>

            {authUser ? (
              <span className="testi-status-chip">
                <i className="fa-solid fa-circle-check"></i>
                <span>{authUser.name || (authUser.username ? `@${authUser.username}` : 'Akun Terverifikasi')}</span>
              </span>
            ) : (
              <button
                type="button"
                className="testi-reply-toggle-btn"
                onClick={() => onOpenLogin?.()}
              >
                <i className="fa-solid fa-right-to-bracket"></i>
                <span>Masuk Akun (Opsional)</span>
              </button>
            )}
          </div>

          <div className="testi-composer-controls">
            {!authUser ? (
              <input
                type="text"
                className="testi-comp-input"
                placeholder="Ketik nama kamu..."
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                maxLength={50}
                required
              />
            ) : (
              <input
                type="text"
                className="testi-comp-input"
                value={`${authUser.name || 'Pembeli ChaizStore'}${authUser.username ? ` (@${authUser.username})` : ''}`}
                disabled
                readOnly
              />
            )}

            <select
              className="testi-comp-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="Komentar & Testimoni">Komentar & Testimoni</option>
              <option value="Akun Premium">Akun Premium</option>
              <option value="Top Up Game">Top Up Game</option>
              <option value="Pelayanan Admin & CS">Pelayanan Admin & CS</option>
              <option value="Kritik & Saran Toko">Kritik & Saran Toko</option>
            </select>

            <div className="testi-star-picks" aria-label="Pilih Rating Bintang">
              {[1, 2, 3, 4, 5].map((starNum) => (
                <button
                  key={starNum}
                  type="button"
                  className={`testi-star-pick-btn ${starNum <= stars ? 'active' : ''}`}
                  onClick={() => setStars(starNum)}
                  title={`${starNum} Bintang`}
                >
                  <i className="fa-solid fa-star"></i>
                </button>
              ))}
            </div>
          </div>

          <textarea
            className="testi-comp-textarea"
            placeholder="Tulis komentar, pengalaman belanja, atau ulasan kamu di sini (tanggal & jam aktif dicatat otomatis)..."
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            maxLength={500}
            required
          />

          <div className="testi-comp-footer">
            <small style={{ fontSize: '11.5px', color: '#64748b' }}>
              <i className="fa-regular fa-calendar-check"></i> Aktif publik otomatis dengan tanggal &amp; jam WIB saat dikirim ({commentText.length}/500)
            </small>
            <button type="submit" className="testi-comp-submit" disabled={isSubmitting}>
              <i className={`fa-solid ${isSubmitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
              <span>{isSubmitting ? 'Mengirim...' : 'Kirim Komentar'}</span>
            </button>
          </div>
        </form>

        {/* Daftar Kartu Testimoni & Balasan Komentar Terbaca */}
        <div className="testimonials-grid">
          {displayReviews.map((testi, i) => {
            const starsCount = testi.stars || 5;
            const authorName = testi.name || 'Pelanggan Chaiz';
            const authorRole = testi.category || testi.role || 'Pelanggan Setia';
            const displayDate = testi.dateTime || testi.date || 'Baru saja';
            const relLabel = formatRelativeTimeId(testi.timestamp || testi.createdAt);
            const replies = Array.isArray(testi.comments) ? testi.comments : [];
            const isReplyOpen = openReplyId === testi.id;
            const visibleReplies = isReplyOpen ? replies : replies.slice(-2);

            return (
              <div key={testi.id || i} className="testi-card">
                <div className="testi-stars" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
                  {[...Array(5)].map((_, s) => (
                    <i
                      key={s}
                      className={`fa-solid fa-star ${s < starsCount ? 'text-warning' : 'text-muted'}`}
                    ></i>
                  ))}
                  {displayDate && (
                    <span className="testi-date-tag">
                      {displayDate}
                      {relLabel && <span className="testi-rel-pill">{relLabel}</span>}
                    </span>
                  )}
                </div>

                <p className="testi-text">"{testi.text}"</p>

                <div className="testi-author">
                  <div className="author-avatar" style={{ overflow: 'hidden' }}>
                    {testi.picture ? (
                      <img src={testi.picture} alt={authorName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span>{authorName.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <div>
                    <h4>{authorName}</h4>
                    <span>{authorRole}</span>
                  </div>
                </div>

                {/* Komentar / Balasan yang Bisa Dibaca & Aktif */}
                <div className="testi-card-comments-box">
                  {visibleReplies.map((rep) => (
                    <div key={rep.id} className="testi-reply-preview-item">
                      <div className="testi-reply-head">
                        <strong>
                          <i className="fa-solid fa-reply fa-flip-horizontal" style={{ marginRight: '5px', color: '#6366f1' }}></i>
                          {rep.name}
                        </strong>
                        <small>{rep.dateTime || formatRelativeTimeId(rep.timestamp)}</small>
                      </div>
                      <p className="testi-reply-body">{rep.text}</p>
                    </div>
                  ))}

                  <button
                    type="button"
                    className="testi-reply-toggle-btn"
                    onClick={() => setOpenReplyId(isReplyOpen ? null : testi.id)}
                  >
                    <i className="fa-regular fa-comment-dots"></i>
                    <span>
                      {isReplyOpen
                        ? 'Tutup Form Balasan'
                        : replies.length > 0
                          ? `Lihat & Balas Komentar (${replies.length})`
                          : 'Tulis Balasan Komentar'}
                    </span>
                  </button>

                  {isReplyOpen && (
                    <form className="testi-reply-inline-form" onSubmit={(e) => handleSubmitReply(e, testi.id)}>
                      {!authUser && (
                        <input
                          type="text"
                          className="testi-comp-input"
                          placeholder="Nama kamu..."
                          value={replyGuestName}
                          onChange={(e) => setReplyGuestName(e.target.value)}
                          maxLength={40}
                          required
                        />
                      )}
                      <div className="testi-reply-input-row">
                        <input
                          type="text"
                          className="testi-comp-input"
                          placeholder="Tulis balasan komentar..."
                          value={replyTextMap[testi.id] || ''}
                          onChange={(e) =>
                            setReplyTextMap((prev) => ({ ...prev, [testi.id]: e.target.value }))
                          }
                          maxLength={300}
                          required
                        />
                        <button type="submit" className="testi-reply-send-btn">
                          Kirim
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Tombol Lihat Semua Testimoni & Diskusi Lengkap */}
        <div style={{ textAlign: 'center', marginTop: '32px' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onOpenAllReviews}
            style={{
              padding: '13px 32px',
              fontSize: '14.5px',
              fontWeight: 700,
              borderRadius: '30px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
              background: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)',
              border: '1px solid #c084fc',
              color: '#ffffff',
              cursor: 'pointer',
              boxShadow: '0 6px 24px rgba(124, 58, 237, 0.45)',
              transition: 'all 0.25s ease'
            }}
          >
            <i className="fa-solid fa-comments"></i>
            <span>Lihat Semua ({reviews.length}) Testimoni & Komentar Lengkap ↗</span>
          </button>
        </div>
      </div>
    </section>
  );
}
