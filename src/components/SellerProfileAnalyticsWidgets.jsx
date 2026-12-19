import React, { useMemo, useState } from 'react';
import { formatRupiah } from '../utils/format';
import { buildProfileFinanceChartData, getSellerProfileRatingSummary } from '../utils/sellerRatings';

/**
 * Render 5 bintang dengan dukungan bintang penuh, setengah, dan kosong
 */
export function StarDisplayRow({ score = 0, sizeClass = '' }) {
  const safeScore = Math.max(0, Math.min(5, Number(score) || 0));
  return (
    <span className={`star-display-row ${sizeClass}`} aria-label={`Rating ${safeScore.toFixed(1)} dari 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        if (safeScore >= n - 0.2) {
          return <i key={n} className="fa-solid fa-star star-filled"></i>;
        }
        if (safeScore >= n - 0.7) {
          return <i key={n} className="fa-solid fa-star-half-stroke star-filled"></i>;
        }
        return <i key={n} className="fa-regular fa-star star-empty"></i>;
      })}
    </span>
  );
}

/**
 * Widget Rating 2 Kelas Khusus Seller:
 * - Kelas 1: Rating Profil (Gaya Google Maps / Play Store 1-5 Bintang + Grafik Garis Bar)
 * - Kelas 2: Rating Setiap Produk Toko (Semua produk bagus & jelek dikalkulasikan otomatis ke Profil)
 */
export function SellerTwoClassRatingSection({
  store,
  sellerProducts = [],
  ratingsEntries = null,
  compact = false
}) {
  const summary = useMemo(() => {
    if (!store) return null;
    return getSellerProfileRatingSummary(store.id, {
      sellerProducts,
      store,
      allEntries: ratingsEntries
    });
  }, [store, sellerProducts, ratingsEntries]);

  if (!summary) return null;

  const { profile, perProductRatings, recentReviews } = summary;
  const displayScore = profile.totalReviews > 0 ? profile.average.toFixed(1) : '0.0';

  return (
    <div className={`seller-two-class-ratings ${compact ? 'is-compact' : ''}`}>
      {/* KELAS 1: RATING PROFIL (GOOGLE MAPS / PLAY STORE STYLE) */}
      <div className="rating-class-card class-profile-card">
        <div className="rating-card-head">
          <div>
            <span className="rating-class-pill">KELAS 1 &bull; RATING PROFIL SELLER</span>
            <h4>Rating Toko (Model Google Maps &amp; Play Store)</h4>
            <p>
              Gabungan otomatis seluruh penilaian bintang <strong>1★–5★</strong> (bagus &amp; buruk) dari semua produk toko Anda.
            </p>
          </div>
          <div className="rating-sentiment-chips">
            <span className="sentiment-pill is-good">
              <i className="fa-solid fa-thumbs-up"></i> Bagus (4–5★): {profile.goodCount}
            </span>
            <span className="sentiment-pill is-bad">
              <i className="fa-solid fa-thumbs-down"></i> Kurang (1–2★): {profile.badCount}
            </span>
          </div>
        </div>

        <div className="gmaps-rating-layout">
          {/* Skor Besar Kiri */}
          <div className="gmaps-score-summary">
            <div className="gmaps-big-number">{displayScore}</div>
            <StarDisplayRow score={profile.average} sizeClass="is-lg" />
            <span className="gmaps-total-reviews">
              {profile.totalReviews > 0
                ? `${profile.totalReviews} ulasan dari ${perProductRatings.length} produk`
                : 'Belum ada ulasan pembeli'}
            </span>
          </div>

          {/* Grafik Garis Batang 5..1 Bintang Kanan */}
          <div className="gmaps-bars-column">
            {profile.bars.map((bar) => (
              <div key={bar.star} className="gmaps-bar-row">
                <span className="gmaps-bar-label">
                  {bar.star} <i className="fa-solid fa-star"></i>
                </span>
                <div className="gmaps-bar-track" title={`${bar.count} ulasan bintang ${bar.star} (${bar.percent}%)`}>
                  <div
                    className={`gmaps-bar-fill ${
                      bar.star >= 4 ? 'bar-good' : bar.star === 3 ? 'bar-mid' : 'bar-bad'
                    }`}
                    style={{ width: `${bar.percent}%` }}
                  />
                </div>
                <span className="gmaps-bar-count">{bar.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* KELAS 2: RATING SETIAP PRODUK (DIKALKULASIKAN KE PROFIL) */}
      <div className="rating-class-card class-products-card">
        <div className="rating-card-head">
          <div>
            <span className="rating-class-pill is-product">KELAS 2 &bull; RATING PRODUK TOKO</span>
            <h4>Bintang Semua Produk ({perProductRatings.length} Produk)</h4>
            <p>
              Setiap produk menampilkan rating bintangnya masing-masing dan ikut mengkalkulasi skor profil toko di atas.
            </p>
          </div>
        </div>

        {perProductRatings.length === 0 ? (
          <div className="rating-products-empty">
            <i className="fa-solid fa-star-half-stroke"></i>
            <p>Belum ada produk dagangan. Tambahkan produk agar pembeli bisa memberi rating 1★–5★ yang terakumulasi ke profil toko.</p>
          </div>
        ) : (
          <div className="product-ratings-breakdown-grid">
            {perProductRatings.map((item) => (
              <div key={item.productId} className={`prod-rating-row-card tone-${item.tone}`}>
                <div className="prod-rating-top">
                  <div className="prod-rating-info">
                    <strong>{item.productName}</strong>
                    {item.price > 0 && <small>{formatRupiah(item.price)}</small>}
                  </div>
                  <span className={`prod-tone-badge tone-${item.tone}`}>{item.badgeText}</span>
                </div>

                <div className="prod-rating-score-line">
                  <StarDisplayRow score={item.average} sizeClass="is-sm" />
                  <strong className="prod-avg-num">
                    {item.totalReviews > 0 ? item.average.toFixed(1) : '0.0'}
                  </strong>
                  <span className="prod-count-meta">
                    ({item.totalReviews} ulasan &bull; 👍 {item.goodCount} / 👎 {item.badCount})
                  </span>
                </div>

                {item.recentReviews[0]?.comment && (
                  <p className="prod-latest-review">
                    &ldquo;{item.recentReviews[0].comment}&rdquo; &mdash; <span>{item.recentReviews[0].userName}</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {recentReviews.length > 0 && (
          <div className="seller-recent-reviews-strip">
            <span className="recent-reviews-label">Ulasan Terbaru Masuk ke Profil:</span>
            <div className="recent-reviews-pills">
              {recentReviews.slice(0, 4).map((rev) => (
                <div key={rev.id} className="recent-review-mini">
                  <span className={`mini-star-tag ${rev.stars >= 4 ? 'good' : rev.stars === 3 ? 'mid' : 'bad'}`}>
                    {rev.stars}★
                  </span>
                  <div className="mini-rev-body">
                    <strong>{rev.productName}</strong>
                    <span>{rev.comment}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Grafik Khusus Keuangan di Profil: Pemasukan Uang, Pengeluaran Uang, & Pencairan Uang
 */
export function ProfileFinanceChartCard({
  deposits = [],
  orders = [],
  withdrawals = [],
  sellerSalesOrders = [],
  title = 'Grafik Pemasukan, Pengeluaran & Pencairan Uang'
}) {
  const [period, setPeriod] = useState('7d'); // '7d' | '30d' | 'all'
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const chartData = useMemo(
    () =>
      buildProfileFinanceChartData({
        deposits,
        orders,
        withdrawals,
        sellerSalesOrders,
        period
      }),
    [deposits, orders, withdrawals, sellerSalesOrders, period]
  );

  const { totals, buckets, maxBarValue } = chartData;
  const activeBucket =
    hoveredIdx !== null && buckets[hoveredIdx]
      ? buckets[hoveredIdx]
      : buckets[buckets.length - 1] || null;

  return (
    <section className="profile-finance-chart-card">
      <div className="finance-chart-header">
        <div>
          <span className="finance-chart-kicker">
            <i className="fa-solid fa-chart-column"></i> LAPORAN KEUANGAN PROFIL REALTIME
          </span>
          <h3>{title}</h3>
          <p>Pantau perbandingan pemasukan dompet/gaji, pengeluaran belanja, dan pencairan dana Anda.</p>
        </div>

        <div className="finance-period-pills">
          {[
            { id: '7d', label: '7 Hari' },
            { id: '30d', label: '30 Hari' },
            { id: 'all', label: '6 Bulan' }
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`finance-period-btn ${period === opt.id ? 'active' : ''}`}
              onClick={() => {
                setPeriod(opt.id);
                setHoveredIdx(null);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Ringkasan Nominal Keuangan */}
      <div className="finance-kpi-strip">
        <div className="finance-kpi-box is-income">
          <div className="kpi-head">
            <span className="kpi-dot dot-income"></span>
            <span>Pemasukan Uang</span>
          </div>
          <strong>{formatRupiah(totals.income)}</strong>
          <small>
            Gaji {formatRupiah(totals.salaryIncome)} &bull; TopUp {formatRupiah(totals.topupIncome)}
            {totals.salesIncome > 0 ? ` • Jualan ${formatRupiah(totals.salesIncome)}` : ''}
          </small>
        </div>

        <div className="finance-kpi-box is-expense">
          <div className="kpi-head">
            <span className="kpi-dot dot-expense"></span>
            <span>Pengeluaran Uang</span>
          </div>
          <strong>{formatRupiah(totals.expense)}</strong>
          <small>Total transaksi pembelian &amp; pembayaran pesanan</small>
        </div>

        <div className="finance-kpi-box is-withdrawal">
          <div className="kpi-head">
            <span className="kpi-dot dot-withdrawal"></span>
            <span>Pencairan Uang</span>
          </div>
          <strong>{formatRupiah(totals.withdrawal)}</strong>
          <small>
            Cair {formatRupiah(totals.approvedWithdrawal)} &bull; Pending {formatRupiah(totals.pendingWithdrawal)}
          </small>
        </div>
      </div>

      {/* Batang Grafik 3 Seri */}
      <div className="finance-bars-stage">
        <div className="finance-stage-legend">
          <span><i className="kpi-dot dot-income"></i> Pemasukan</span>
          <span><i className="kpi-dot dot-expense"></i> Pengeluaran</span>
          <span><i className="kpi-dot dot-withdrawal"></i> Pencairan</span>
          {activeBucket && (
            <span className="finance-hover-readout">
              <strong>{activeBucket.fullLabel}:</strong> Masuk {formatRupiah(activeBucket.income)} &bull; Keluar {formatRupiah(activeBucket.expense)} &bull; Cair {formatRupiah(activeBucket.withdrawal)}
            </span>
          )}
        </div>

        <div className="finance-bars-grid">
          {buckets.map((bk, idx) => {
            const hIncome = bk.income > 0 ? Math.max(8, Math.round((bk.income / maxBarValue) * 100)) : 2;
            const hExpense = bk.expense > 0 ? Math.max(8, Math.round((bk.expense / maxBarValue) * 100)) : 2;
            const hWd = bk.withdrawal > 0 ? Math.max(8, Math.round((bk.withdrawal / maxBarValue) * 100)) : 2;

            return (
              <div
                key={bk.label + idx}
                className={`finance-bucket-col ${hoveredIdx === idx ? 'is-hovered' : ''}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
              >
                <div className="finance-bar-pair">
                  <div
                    className="fbar fbar-income"
                    style={{ height: `${hIncome}%` }}
                    title={`Pemasukan: ${formatRupiah(bk.income)}`}
                  />
                  <div
                    className="fbar fbar-expense"
                    style={{ height: `${hExpense}%` }}
                    title={`Pengeluaran: ${formatRupiah(bk.expense)}`}
                  />
                  <div
                    className="fbar fbar-withdrawal"
                    style={{ height: `${hWd}%` }}
                    title={`Pencairan: ${formatRupiah(bk.withdrawal)}`}
                  />
                </div>
                <span className="finance-bucket-label">{bk.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
