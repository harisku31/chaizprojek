import React, { useEffect, useMemo, useRef, useState } from 'react';
import ProductCard from './ProductCard';
import {
  formatMarketplaceSellerProducts,
  loadRecentSearches,
  removeRecentSearch,
  saveRecentSearch,
  searchMarketplaceCatalog,
  SEARCH_CATEGORY_TABS,
  SEARCH_POPULAR_TERMS
} from '../utils/marketplaceSearch';
import {
  getAllActiveMarketplaceProducts,
  getAllRegisteredStoresList,
  getSellerPortalUrl,
  listenToSellerUpdates,
  syncSellerStoresFromCloud
} from '../utils/sellerStores';
import {
  getAllCombinedRatingEntries,
  getProductRatingSummary,
  listenToProductRatings,
  syncProductRatingsFromCloud
} from '../utils/sellerRatings';

export default function SearchResultsPage({
  products = [],
  searchQuery = '',
  onSearchChange,
  onResetSearch,
  onBackToStore,
  onOpenProductModal,
  onOpenSteamMenu,
  onSwitchTab,
  onShowToast,
  highlightedProductId,
  searchScrollNonce = 0
}) {
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'admin' | 'seller'
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('relevant');
  const [readyOnly, setReadyOnly] = useState(false);
  const [instantOnly, setInstantOnly] = useState(false);
  const [recentSearches, setRecentSearches] = useState(() => loadRecentSearches());
  const [sellerRev, setSellerRev] = useState(0);
  const [revealTick, setRevealTick] = useState(0);
  const resultsTargetRef = useRef(null);

  const triggerScrollAndReveal = () => {
    setRevealTick((t) => t + 1);
    setTimeout(() => {
      if (resultsTargetRef.current) {
        resultsTargetRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 90);
  };

  useEffect(() => {
    if (searchScrollNonce > 0) {
      triggerScrollAndReveal();
    }
  }, [searchScrollNonce]);

  useEffect(() => {
    const refreshSeller = () => setSellerRev((r) => r + 1);
    const refreshRatings = () => setSellerRev((r) => r + 1);
    const syncRecent = () => setRecentSearches(loadRecentSearches());
    syncSellerStoresFromCloud().then(refreshSeller).catch(() => {});
    syncProductRatingsFromCloud().then(refreshRatings).catch(() => {});
    const unsubSeller = listenToSellerUpdates(refreshSeller);
    const unsubRatings = listenToProductRatings(refreshRatings);
    window.addEventListener('storage', refreshSeller);
    window.addEventListener('chaiz_recent_searches_updated', syncRecent);
    return () => {
      window.removeEventListener('storage', refreshSeller);
      window.removeEventListener('chaiz_recent_searches_updated', syncRecent);
      if (typeof unsubSeller === 'function') unsubSeller();
      if (typeof unsubRatings === 'function') unsubRatings();
    };
  }, []);

  const allCombinedRatings = useMemo(() => {
    void sellerRev;
    return getAllCombinedRatingEntries();
  }, [sellerRev]);

  const rawSellerProducts = useMemo(() => {
    void sellerRev;
    return getAllActiveMarketplaceProducts();
  }, [sellerRev]);

  const formattedSellerProducts = useMemo(() => {
    return formatMarketplaceSellerProducts(rawSellerProducts, allCombinedRatings, getProductRatingSummary);
  }, [rawSellerProducts, allCombinedRatings]);

  const activeStores = useMemo(() => {
    void sellerRev;
    return getAllRegisteredStoresList({ includeAllStatuses: false });
  }, [sellerRev]);

  const searchResult = useMemo(
    () =>
      searchMarketplaceCatalog({
        officialProducts: (products || []).map((prod) => ({
          ...prod,
          ratingSummary: getProductRatingSummary(prod.id, allCombinedRatings)
        })),
        sellerProducts: formattedSellerProducts,
        stores: activeStores,
        query: searchQuery,
        sourceFilter,
        categoryFilter,
        sortBy,
        readyOnly,
        instantOnly
      }),
    [
      products,
      allCombinedRatings,
      formattedSellerProducts,
      activeStores,
      searchQuery,
      sourceFilter,
      categoryFilter,
      sortBy,
      readyOnly,
      instantOnly
    ]
  );

  const cleanQuery = String(searchQuery || '').trim();
  const hasAnyActiveFilter =
    Boolean(cleanQuery) ||
    categoryFilter !== 'all' ||
    sourceFilter !== 'all' ||
    readyOnly ||
    instantOnly ||
    sortBy !== 'relevant';

  const handleResetAllFilters = () => {
    setSourceFilter('all');
    setCategoryFilter('all');
    setSortBy('relevant');
    setReadyOnly(false);
    setInstantOnly(false);
    onResetSearch?.();
  };

  const handlePickKeyword = (kw, isAlreadyActive = false) => {
    const nextQ = isAlreadyActive ? '' : kw;
    if (nextQ) {
      saveRecentSearch(nextQ);
      window.dispatchEvent(new Event('chaiz_recent_searches_updated'));
    }
    onSearchChange?.(nextQ);
    if (nextQ) triggerScrollAndReveal();
  };

  return (
    <section className="itemku-search-page" id="pencarian">
      <div className="container">
        {/* Header Pencarian Ala Itemku (Tanpa Kotak Input Ganda — memakai Search Bar Tunggal di Navbar) */}
        <div className="itemku-search-hero-card is-upgraded">
          <div className="itemku-search-breadcrumb-row">
            <div className="itemku-search-title-group">
              <button
                type="button"
                className="btn-search-back-home"
                onClick={onBackToStore}
              >
                <i className="fa-solid fa-arrow-left"></i>
                <span>Beranda</span>
              </button>
              <div className="itemku-search-heading-copy">
                <div className="itemku-search-title-with-pill">
                  <h1 className="itemku-search-main-heading">
                    {cleanQuery ? (
                      <>Hasil Pencarian: &ldquo;<span>{cleanQuery}</span>&rdquo;</>
                    ) : (
                      <>Jelajahi Produk Resmi Admin &amp; Seller</>
                    )}
                  </h1>
                  <span className="search-hero-live-count">
                    {searchResult.visibleItems.length} Produk
                  </span>
                </div>
                <p className="itemku-search-sub-copy">
                  Ketik di kolom pencarian atas lalu tekan <strong>Cari / Enter</strong> atau pilih kata kunci cepat di bawah.
                </p>
              </div>
            </div>

            <div className="itemku-search-right-meta">
              <button
                type="button"
                className="btn-mobile-edit-search"
                onClick={() => window.dispatchEvent(new Event('chaiz_open_mobile_search'))}
              >
                <i className="fa-solid fa-magnifying-glass"></i>
                <span>Ubah Kata Kunci</span>
              </button>
              <div className="itemku-search-scope-pills">
                <span className="scope-badge scope-admin">
                  <i className="fa-solid fa-shield-halved"></i> Admin Resmi
                </span>
                <span className="scope-badge scope-seller">
                  <i className="fa-solid fa-store"></i> Seller Aktif
                </span>
              </div>
              {hasAnyActiveFilter && (
                <button
                  type="button"
                  className="btn-search-reset-all"
                  onClick={handleResetAllFilters}
                >
                  <i className="fa-solid fa-rotate-left"></i>
                  <span>Reset Filter</span>
                </button>
              )}
            </div>
          </div>

          {/* Riwayat Terakhir & Pencarian Populer Chips */}
          {recentSearches.length > 0 && (
            <div className="itemku-search-popular-row is-recent-row">
              <span className="search-popular-label">
                <i className="fa-solid fa-clock-rotate-left text-cyan"></i> Terakhir Dicari:
              </span>
              <div className="search-popular-chips">
                {recentSearches.map((term) => {
                  const isActive = cleanQuery.toLowerCase() === term.toLowerCase();
                  return (
                    <div key={`rec-${term}`} className={`search-recent-pill-box ${isActive ? 'active' : ''}`}>
                      <button
                        type="button"
                        className="search-recent-pill-btn"
                        onClick={() => handlePickKeyword(term, isActive)}
                      >
                        <span>{term}</span>
                      </button>
                      <button
                        type="button"
                        className="search-recent-pill-x"
                        title="Hapus dari riwayat"
                        onClick={() => {
                          removeRecentSearch(term);
                          window.dispatchEvent(new Event('chaiz_recent_searches_updated'));
                        }}
                      >
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="itemku-search-popular-row">
            <span className="search-popular-label">
              <i className="fa-solid fa-fire text-orange"></i> Pencarian Populer:
            </span>
            <div className="search-popular-chips">
              {SEARCH_POPULAR_TERMS.map((term) => {
                const isActive = cleanQuery.toLowerCase() === term.query.toLowerCase();
                return (
                  <button
                    key={term.query}
                    type="button"
                    className={`search-popular-chip ${isActive ? 'active' : ''}`}
                    onClick={() => handlePickKeyword(term.query, isActive)}
                  >
                    <i className={term.icon}></i>
                    <span>{term.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Source Switcher Tabs + Quick Toggles + Sort */}
        <div className="itemku-search-controls-panel">
          <div className="search-source-tabs">
            <button
              type="button"
              className={`search-source-tab ${sourceFilter === 'all' ? 'active' : ''}`}
              onClick={() => {
                setSourceFilter('all');
                triggerScrollAndReveal();
              }}
            >
              <i className="fa-solid fa-layer-group"></i>
              <span>Semua Hasil</span>
              <span className="search-tab-count">{searchResult.totalCount}</span>
            </button>
            <button
              type="button"
              className={`search-source-tab ${sourceFilter === 'admin' ? 'active' : ''}`}
              onClick={() => {
                setSourceFilter('admin');
                triggerScrollAndReveal();
              }}
            >
              <i className="fa-solid fa-circle-check text-blue"></i>
              <span>Katalog Resmi Admin</span>
              <span className="search-tab-count">{searchResult.officialItems.length}</span>
            </button>
            <button
              type="button"
              className={`search-source-tab is-seller-tab ${sourceFilter === 'seller' ? 'active' : ''}`}
              onClick={() => {
                setSourceFilter('seller');
                triggerScrollAndReveal();
              }}
            >
              <i className="fa-solid fa-shop text-emerald"></i>
              <span>Produk Seller</span>
              <span className="search-tab-count">{searchResult.sellerItems.length}</span>
            </button>
          </div>

          <div className="search-right-controls">
            <div className="search-quick-toggles">
              <button
                type="button"
                className={`search-toggle-chip ${readyOnly ? 'active' : ''}`}
                onClick={() => {
                  setReadyOnly((v) => !v);
                  triggerScrollAndReveal();
                }}
              >
                <i className="fa-solid fa-box-check"></i>
                <span>Stok Ready</span>
              </button>
              <button
                type="button"
                className={`search-toggle-chip is-instant ${instantOnly ? 'active' : ''}`}
                onClick={() => {
                  setInstantOnly((v) => !v);
                  triggerScrollAndReveal();
                }}
              >
                <i className="fa-solid fa-bolt"></i>
                <span>Instan</span>
              </button>
            </div>

            <div className="search-sort-wrap">
              <label htmlFor="searchSortSelect" className="search-sort-label">
                <i className="fa-solid fa-arrow-up-wide-short"></i> Urutkan:
              </label>
              <select
                id="searchSortSelect"
                className="search-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="relevant">Paling Relevan</option>
                <option value="price_asc">Harga Termurah</option>
                <option value="price_desc">Harga Tertinggi</option>
                <option value="rating_desc">Rating Tertinggi</option>
                <option value="newest">Terbaru</option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Pills dengan Counter Live */}
        <div className="itemku-search-cat-bar">
          {SEARCH_CATEGORY_TABS.map((cat) => {
            const catCount = searchResult.categoryCounts?.[cat.id] ?? 0;
            return (
              <button
                key={cat.id}
                type="button"
                className={`filter-pill-item ${categoryFilter === cat.id ? 'active' : ''} ${
                  catCount === 0 && cat.id !== 'all' ? 'is-zero' : ''
                }`}
                onClick={() => {
                  setCategoryFilter(cat.id);
                  triggerScrollAndReveal();
                }}
              >
                <i className={cat.icon}></i>
                <span>{cat.label}</span>
                <span className="search-cat-badge">{catCount}</span>
              </button>
            );
          })}
        </div>

        {/* TARGET AUTO-SCROLL + ANIMASI TUJUAN PENCARIAN */}
        <div
          id="searchResultsTarget"
          ref={resultsTargetRef}
          key={revealTick}
          className={`itemku-search-results-section ${revealTick > 0 ? 'itemku-search-animate-in' : ''}`}
        >
          {/* Search Status Summary */}
          <div className={`itemku-search-summary-bar ${revealTick > 0 ? 'is-spotlight' : ''}`}>
            <div className="summary-text-left">
              <i className="fa-solid fa-bullseye text-cyan" style={{ marginRight: '7px' }}></i>
              {cleanQuery ? (
                <span>
                  Ditemukan <strong>{searchResult.visibleItems.length}</strong> produk untuk{' '}
                  &ldquo;<strong>{cleanQuery}</strong>&rdquo;
                </span>
              ) : (
                <span>
                  Menampilkan <strong>{searchResult.visibleItems.length}</strong> produk siap beli (Admin Resmi &amp; Seller)
                </span>
              )}
            </div>
            <span className="summary-breakdown-pills">
              Resmi Admin: <strong>{searchResult.officialItems.length}</strong> • Seller:{' '}
              <strong>{searchResult.sellerItems.length}</strong>
            </span>
          </div>

          {/* Matching Official Game Top-Up Portals */}
          {searchResult.matchingGamePortals.length > 0 && (
            <div className="itemku-search-portals-section">
              <div className="search-subsection-head">
                <i className="fa-solid fa-bolt text-cyan"></i>
                <span>Portal Top Up Game Resmi Admin</span>
              </div>
              <div className="itemku-search-portals-grid">
                {searchResult.matchingGamePortals.map((portal) => (
                  <button
                    key={portal.id}
                    type="button"
                    className="itemku-search-portal-card"
                    onClick={() => onSwitchTab?.(portal.tab)}
                  >
                    <div className="portal-card-icon" style={{ background: portal.accent }}>
                      <i className={portal.fallbackIcon}></i>
                    </div>
                    <div className="portal-card-info">
                      <div className="portal-card-title-row">
                        <strong>{portal.shortName}</strong>
                        <i className="fa-solid fa-circle-check seller-check-blue" title="Resmi Admin"></i>
                      </div>
                      <span className="portal-card-sub">{portal.priceNote}</span>
                    </div>
                    <span className="portal-card-cta">
                      Buka <i className="fa-solid fa-chevron-right"></i>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matching Seller Stores (Hanya Nama Toko, Logo Toko, Centang, & Tipe Dagangan — Privasi Terjaga) */}
          {searchResult.matchingStores.length > 0 && sourceFilter !== 'admin' && (
            <div className="itemku-search-stores-section">
              <div className="search-subsection-head">
                <i className="fa-solid fa-store text-emerald"></i>
                <span>Toko Seller Cocok ({searchResult.matchingStores.length})</span>
              </div>
              <div className="itemku-search-stores-grid">
                {searchResult.matchingStores.map((store) => (
                  <div key={store.sellerId} className="itemku-search-store-chip">
                    <div className="store-chip-avatar">
                      {store.storeAvatar ? (
                        <img
                          src={store.storeAvatar}
                          alt={store.storeName}
                          className="store-chip-avatar-img"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        store.storeName ? store.storeName.charAt(0).toUpperCase() : 'S'
                      )}
                    </div>
                    <div className="store-chip-meta">
                      <div className="store-chip-name-row">
                        <strong>{store.storeName}</strong>
                        <i
                          className={`fa-solid fa-circle-check ${
                            store.isOfficialVerified || store.verifiedBadge === 'blue'
                              ? 'seller-check-blue'
                              : 'seller-check-green'
                          }`}
                        ></i>
                      </div>
                      <span className="store-chip-sub">
                        {store.salesType || 'Digital Store'}
                        {Number(store.totalReviews) > 0
                          ? ` • ★ ${Number(store.rating || 5).toFixed(1)}`
                          : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-store-chip-filter"
                      onClick={() => {
                        onSearchChange?.(store.storeName);
                        setSourceFilter('seller');
                        triggerScrollAndReveal();
                      }}
                    >
                      Lihat Produk
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Main Products Grid */}
          {searchResult.visibleItems.length > 0 ? (
            <div className="itemku-products-grid itemku-search-results-grid">
              {searchResult.visibleItems.map((product) => (
                <ProductCard
                  key={`${product.isSellerProduct ? 'seller' : 'admin'}-${product.id}`}
                  product={product}
                  onOpenModal={onOpenProductModal}
                  onShowToast={onShowToast}
                  isHighlighted={highlightedProductId === product.id}
                  onOpenSteamMenu={onOpenSteamMenu}
                />
              ))}
            </div>
          ) : (
            <div className="itemku-empty-state itemku-search-empty">
              <div className="empty-state-icon">
                <i className="fa-solid fa-magnifying-glass"></i>
              </div>
              <h3>Produk Tidak Ditemukan</h3>
              <p>
                Tidak ada produk dari Katalog Resmi Admin maupun Seller untuk kata kunci &ldquo;
                <strong>{cleanQuery || categoryFilter}</strong>&rdquo;. Coba kata kunci lain seperti{' '}
                <strong>Netflix</strong>, <strong>Canva</strong>, <strong>Robux</strong>,{' '}
                <strong>MLBB</strong>, atau <strong>Joki</strong>.
              </p>
              <div className="search-empty-actions">
                <button
                  type="button"
                  className="btn-itemku-primary"
                  onClick={handleResetAllFilters}
                >
                  <i className="fa-solid fa-rotate-left"></i> Tampilkan Semua Produk
                </button>
                <button
                  type="button"
                  className="btn-search-back-outline"
                  onClick={() => {
                    window.location.href = getSellerPortalUrl();
                  }}
                >
                  <i className="fa-solid fa-store"></i> Buka Portal Seller
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
