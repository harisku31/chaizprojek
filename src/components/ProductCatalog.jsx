import React, { useState, useEffect, useMemo } from 'react';
import ProductCard from './ProductCard';
import {
  getAllActiveMarketplaceProducts,
  getSellerPortalUrl,
  syncSellerStoresFromCloud,
  listenToSellerUpdates
} from '../utils/sellerStores';
import {
  getAllCombinedRatingEntries,
  getProductRatingSummary,
  syncProductRatingsFromCloud,
  listenToProductRatings
} from '../utils/sellerRatings';
import { formatMarketplaceSellerProducts, matchesMarketplaceQuery } from '../utils/marketplaceSearch';

export default function ProductCatalog({
  products,
  currentCategory,
  onCategoryChange,
  searchQuery,
  onResetSearch,
  onOpenProductModal,
  onShowToast,
  highlightedProductId,
  onOpenSteamMenu,
  activeTab = 'store',
  onSwitchTab
}) {
  const [sellerProducts, setSellerProducts] = useState(() => {
    try {
      return getAllActiveMarketplaceProducts();
    } catch {
      return [];
    }
  });
  const [sellerCategory, setSellerCategory] = useState('all');
  const [ratingsTick, setRatingsTick] = useState(0);

  useEffect(() => {
    const handleUpdate = () => {
      setSellerProducts(getAllActiveMarketplaceProducts());
      setRatingsTick((t) => t + 1);
    };
    const handleRatingUpdate = () => setRatingsTick((t) => t + 1);
    syncSellerStoresFromCloud().then(handleUpdate).catch(() => {});
    syncProductRatingsFromCloud().then(handleRatingUpdate).catch(() => {});
    const unsubSeller = listenToSellerUpdates(handleUpdate);
    const unsubRatings = listenToProductRatings(handleRatingUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      if (typeof unsubSeller === 'function') unsubSeller();
      if (typeof unsubRatings === 'function') unsubRatings();
    };
  }, []);

  // Kategori Katalog Resmi ChaizStore
  const officialCategories = [
    { id: 'all', label: 'Semua Akun', icon: 'fa-solid fa-border-all' },
    { id: 'streaming', label: 'Streaming Video', icon: 'fa-solid fa-tv' },
    { id: 'produktivitas', label: 'Produktivitas & Desain', icon: 'fa-solid fa-pen-nib' },
    { id: 'ai', label: 'AI & Bot', icon: 'fa-solid fa-brain' },
    { id: 'utility', label: 'VPN & Utilitas', icon: 'fa-solid fa-shield-virus' }
  ];

  // Kategori Khusus Katalog Seller (Bagian Bawah)
  const sellerFilterCategories = [
    { id: 'all', label: 'Semua Seller', icon: 'fa-solid fa-store' },
    { id: 'akun_premium', label: 'Akun Premium', icon: 'fa-solid fa-crown' },
    { id: 'top_up', label: 'Top Up', icon: 'fa-solid fa-bolt' },
    { id: 'joki', label: 'Joki', icon: 'fa-solid fa-gamepad' }
  ];

  const allCombinedRatings = useMemo(() => getAllCombinedRatingEntries(), [ratingsTick]);

  // 1. Produk Katalog Resmi (eksklusif Akun Premium & Produk Custom; Top Up bawaan ditangani menu TopUp)
  const officialCatalogProducts = (products || [])
    .filter((prod) => prod && !prod.isTopUpService)
    .map((prod) => ({
      ...prod,
      ratingSummary: getProductRatingSummary(prod.id, allCombinedRatings)
    }));

  const filteredOfficialProducts = officialCatalogProducts.filter((product) => {
    if (!product) return false;
    const prodCat = (product.category || '').toLowerCase();
    const selCat = (currentCategory || '').toLowerCase();
    const matchCategory = currentCategory === 'all' || prodCat === selCat;
    return matchCategory && matchesMarketplaceQuery(product, searchQuery);
  });

  // 2. Produk Khusus Seller (Bagian terpisah tepat di bawah Katalog Resmi)
  const formattedSellerProducts = formatMarketplaceSellerProducts(
    sellerProducts,
    allCombinedRatings,
    getProductRatingSummary
  );

  const filteredSellerProducts = formattedSellerProducts.filter((product) => {
    if (!product) return false;
    const matchCat = sellerCategory === 'all' || product.category === sellerCategory;
    return matchCat && matchesMarketplaceQuery(product, searchQuery);
  });

  return (
    <>
      {/* BAGIAN 1: KATALOG RESMI CHAIZSTORE */}
      <section className="katalog-section itemku-catalog-section" id="katalog">
        <div className="container">
          <div className="itemku-catalog-header">
            <div className="catalog-header-left">
              <div className="catalog-title-badge">
                <i className="fa-solid fa-store text-blue"></i>
                <span>KATALOG RESMI</span>
              </div>
              <h2 className="catalog-main-title">
                Pilihan Akun Premium & Digital Goods
              </h2>
              <p className="catalog-subtitle">
                Pilih akun favoritmu dengan harga termurah, legal 100% dan bergaransi penuh selama pemakaian.
              </p>
            </div>

            <div className="catalog-service-switcher">
              <button
                type="button"
                className={`switcher-tab ${activeTab === 'store' ? 'active' : ''}`}
                onClick={() => onSwitchTab?.('store')}
              >
                <i className="fa-solid fa-crown"></i>
                <span>Akun Premium</span>
              </button>
              <button
                type="button"
                className={`switcher-tab ${activeTab === 'topup' ? 'active' : ''}`}
                onClick={() => onSwitchTab?.('topup')}
              >
                <i className="fa-solid fa-bolt"></i>
                <span>Top Up Kilat</span>
                <span className="switcher-mini-tag">HOT</span>
              </button>
            </div>
          </div>

          <div className="itemku-filter-bar">
            <div className="filter-pills-scroll">
              {officialCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`filter-pill-item ${currentCategory === cat.id ? 'active' : ''}`}
                  onClick={() => {
                    onCategoryChange(cat.id);
                    if (searchQuery) onResetSearch();
                  }}
                >
                  <i className={cat.icon}></i>
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          {searchQuery && (
            <div className="itemku-search-notice">
              <div className="search-notice-text">
                <i className="fa-solid fa-magnifying-glass text-blue"></i>
                <span>
                  Hasil pencarian untuk &ldquo;<strong>{searchQuery}</strong>&rdquo; ({filteredOfficialProducts.length} produk resmi, {filteredSellerProducts.length} produk seller)
                </span>
              </div>
              <button
                type="button"
                className="btn-reset-search"
                onClick={onResetSearch}
              >
                <i className="fa-solid fa-xmark"></i> Hapus Filter
              </button>
            </div>
          )}

          {filteredOfficialProducts.length > 0 ? (
            <div className="itemku-products-grid">
              {filteredOfficialProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenModal={onOpenProductModal}
                  onShowToast={onShowToast}
                  isHighlighted={highlightedProductId === product.id}
                  onOpenSteamMenu={onOpenSteamMenu}
                />
              ))}
            </div>
          ) : (
            <div className="itemku-empty-state">
              <div className="empty-state-icon">
                <i className="fa-solid fa-box-open"></i>
              </div>
              <h3>Produk Resmi Tidak Ditemukan</h3>
              <p>Maaf, tidak ada produk resmi yang cocok dengan pencarian &ldquo;<strong>{searchQuery}</strong>&rdquo;.</p>
              <button
                type="button"
                className="btn-itemku-primary"
                onClick={onResetSearch}
              >
                Lihat Semua Produk Resmi
              </button>
            </div>
          )}
        </div>
      </section>

      {/* BAGIAN 2: KATALOG KHUSUS SELLER (DI BAWAH KATALOG RESMI) */}
      <section className="katalog-section itemku-catalog-section seller-catalog-section" id="katalog-seller">
        <div className="container">
          <div className="itemku-catalog-header seller-catalog-header">
            <div className="catalog-header-left">
              <div className="catalog-title-badge is-seller-badge">
                <i className="fa-solid fa-shop"></i>
                <span>KATALOG KHUSUS SELLER</span>
              </div>
              <h2 className="catalog-main-title">
                Produk Pilihan Dari Seller ChaizStore
              </h2>
              <p className="catalog-subtitle">
                Jelajahi Akun Premium, Top Up, dan Jasa Joki langsung dari toko seller terverifikasi ChaizStore.
              </p>
            </div>

            <div className="seller-catalog-head-actions">
              <span className="seller-catalog-count-pill">
                <i className="fa-solid fa-cubes"></i> {filteredSellerProducts.length} Produk Seller
              </span>
              <button
                type="button"
                className="btn-seller-catalog-portal"
                onClick={() => {
                  window.location.href = getSellerPortalUrl();
                }}
              >
                <i className="fa-solid fa-store"></i>
                <span>Mulai Jualan / Kelola Toko</span>
              </button>
            </div>
          </div>

          <div className="itemku-filter-bar">
            <div className="filter-pills-scroll">
              {sellerFilterCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`filter-pill-item ${sellerCategory === cat.id ? 'active' : ''}`}
                  onClick={() => setSellerCategory(cat.id)}
                >
                  <i className={cat.icon}></i>
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          {filteredSellerProducts.length > 0 ? (
            <div className="itemku-products-grid">
              {filteredSellerProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onOpenModal={onOpenProductModal}
                  onShowToast={onShowToast}
                  isHighlighted={highlightedProductId === product.id}
                  onOpenSteamMenu={onOpenSteamMenu}
                />
              ))}
            </div>
          ) : (
            <div className="itemku-empty-state">
              <div className="empty-state-icon">
                <i className="fa-solid fa-store"></i>
              </div>
              <h3>Belum Ada Produk Seller di Kategori Ini</h3>
              <p>
                {searchQuery
                  ? `Tidak ada produk seller yang cocok dengan "${searchQuery}".`
                  : 'Produk yang diupload seller terdaftar dengan stok aktif akan otomatis tampil di sini.'}
              </p>
              {sellerCategory !== 'all' || searchQuery ? (
                <button
                  type="button"
                  className="btn-itemku-primary"
                  onClick={() => {
                    setSellerCategory('all');
                    if (searchQuery) onResetSearch();
                  }}
                >
                  Tampilkan Semua Produk Seller
                </button>
              ) : null}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
