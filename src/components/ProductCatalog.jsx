import React, { useState, useEffect } from 'react';
import ProductCard from './ProductCard';
import {
  getAllActiveMarketplaceProducts,
  syncSellerStoresFromCloud,
  listenToSellerUpdates
} from '../utils/sellerStores';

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

  useEffect(() => {
    const handleUpdate = () => {
      setSellerProducts(getAllActiveMarketplaceProducts());
    };
    syncSellerStoresFromCloud().then(handleUpdate).catch(() => {});
    const unsubSeller = listenToSellerUpdates(handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      if (typeof unsubSeller === 'function') unsubSeller();
    };
  }, []);

  const categories = [
    { id: 'all', label: 'Semua Akun', icon: 'fa-solid fa-border-all' },
    { id: 'marketplace', label: 'Toko Penjual (Itemku)', icon: 'fa-solid fa-store' },
    { id: 'streaming', label: 'Streaming Video', icon: 'fa-solid fa-tv' },
    { id: 'produktivitas', label: 'Produktivitas & Desain', icon: 'fa-solid fa-pen-nib' },
    { id: 'ai', label: 'AI & Bot', icon: 'fa-solid fa-brain' },
    { id: 'utility', label: 'VPN & Utilitas', icon: 'fa-solid fa-shield-virus' }
  ];

  const formattedSellerProducts = (sellerProducts || []).map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category || 'marketplace',
    badge: `🏪 ${p.sellerStoreName || 'Toko'}`,
    currentPrice: p.price,
    oldPrice: p.originalPrice || Math.round(p.price * 1.25),
    stock: p.stock,
    description: p.description,
    features: ['Pengiriman Kilat Otomatis', 'Garansi Toko Terpercaya', `Penjual: ${p.sellerStoreName || 'Super Seller'}`],
    durations: [
      { id: '1x', name: '1 Akun / Item', price: p.price, currentPrice: p.price, stock: p.stock }
    ],
    icon: 'fa-solid fa-store',
    iconColor: '#ff5c00',
    isSellerProduct: true,
    sellerStoreName: p.sellerStoreName,
    sellerId: p.sellerId
  }));

  const allCombinedProducts = [
    ...(products || []),
    ...formattedSellerProducts
  ];

  const filteredProducts = allCombinedProducts.filter((product) => {
    if (!product) return false;
    const matchCategory =
      currentCategory === 'all' ||
      (currentCategory === 'marketplace'
        ? !!product.isSellerProduct
        : ((product.category || '').toLowerCase() === (currentCategory || '').toLowerCase()));

    const q = (searchQuery || '').toLowerCase().trim();
    if (!q) return matchCategory;

    const matchSearch =
      (product.name || '').toLowerCase().includes(q) ||
      (product.category || '').toLowerCase().includes(q) ||
      (product.badge && product.badge.toLowerCase().includes(q)) ||
      (product.priceNote && product.priceNote.toLowerCase().includes(q)) ||
      (Array.isArray(product.features) && product.features.some((f) => f && f.toLowerCase().includes(q))) ||
      (Array.isArray(product.durations) && product.durations.some(
        (d) => (d.name && d.name.toLowerCase().includes(q)) || (d.tag && d.tag.toLowerCase().includes(q))
      ));

    return matchCategory && matchSearch;
  });

  return (
    <section className="katalog-section itemku-catalog-section" id="katalog">
      <div className="container">
        {/* Marketplace Section Header */}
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

          {/* Quick Toggle Akun vs Top Up */}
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

        {/* Filter Tabs Bar (Itemku style pills) */}
        <div className="itemku-filter-bar">
          <div className="filter-pills-scroll">
            {categories.map((cat) => (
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

        {/* Search Results Info if Query active */}
        {searchQuery && (
          <div className="itemku-search-notice">
            <div className="search-notice-text">
              <i className="fa-solid fa-magnifying-glass text-blue"></i>
              <span>Hasil pencarian untuk "<strong>{searchQuery}</strong>" ({filteredProducts.length} produk ditemukan)</span>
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

        {/* Grid of Product Cards */}
        {filteredProducts.length > 0 ? (
          <div className="itemku-products-grid">
            {filteredProducts.map((product) => (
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
            <h3>Produk Tidak Ditemukan</h3>
            <p>Maaf, tidak ada produk yang cocok dengan pencarian "<strong>{searchQuery}</strong>".</p>
            <button
              type="button"
              className="btn-itemku-primary"
              onClick={onResetSearch}
            >
              Lihat Semua Produk
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
