import React, { useEffect, useRef, useState } from 'react';
import {
  SELLER_CATEGORIES,
  addSellerProduct,
  deriveCategoryIdFromSalesType,
  getSellerCategoryLabel,
  normalizeSellerProductCategory,
  updateSellerProduct
} from '../utils/sellerStores';
import { compressImageFile, formatRupiah, formatRupiahInput, parseRupiahDigits } from '../utils/format';
import {
  extractReadableErrorMessage,
  fetchGdrivePublicStatusInSql,
  uploadSellerProductImageToGdriveInSql
} from '../utils/sqlApi';
import ProductThumbnailImg from './ProductThumbnailImg';

function estimateDataUrlKb(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return 0;
  const idx = dataUrl.indexOf(',');
  if (idx === -1) return 0;
  return Math.max(1, Math.round(((dataUrl.length - idx - 1) * 3) / 4 / 1024));
}

/**
 * Modal Upload & Edit Produk Seller:
 * Poster Jualan (Google Drive) -> Judul -> Deskripsi -> Kategori (Akun Premium / Top Up / Joki)
 * -> Proses (Manual / Instant, disembunyikan khusus Joki) -> Harga Produk -> Upload / Simpan.
 */
export default function SellerProductFormModal({
  isOpen,
  onClose,
  userStore,
  authUser,
  productToEdit = null,
  onSuccess,
  onShowToast
}) {
  const isEditMode = Boolean(productToEdit && productToEdit.id);
  const fileInputRef = useRef(null);

  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodCategory, setProdCategory] = useState('akun_premium');
  const [prodDeliveryMode, setProdDeliveryMode] = useState('manual');
  const [prodPriceInput, setProdPriceInput] = useState('');

  // State Poster Jualan: foto baru (dataUrl) vs foto lama tersimpan di Google Drive
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoFileName, setPhotoFileName] = useState('');
  const [keptImageUrl, setKeptImageUrl] = useState('');
  const [keptDriveFileId, setKeptDriveFileId] = useState('');
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);

  const [driveStatus, setDriveStatus] = useState({
    checked: false,
    configured: false,
    lastFolderName: ''
  });
  const [isSaving, setIsSaving] = useState(false);
  const [submitStage, setSubmitStage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    if (isEditMode && productToEdit) {
      const normCat = normalizeSellerProductCategory(productToEdit.category);
      setProdName(productToEdit.name || '');
      setProdDesc(productToEdit.description || '');
      setProdCategory(normCat);
      setProdDeliveryMode(
        normCat === 'joki'
          ? 'joki_chat'
          : productToEdit.deliveryMode === 'instant'
          ? 'instant'
          : 'manual'
      );
      setProdPriceInput(formatRupiahInput(productToEdit.price || ''));
      setPhotoDataUrl('');
      setPhotoFileName('');
      setKeptImageUrl(productToEdit.imageUrl || '');
      setKeptDriveFileId(productToEdit.driveFileId || '');
    } else {
      const defaultCat = deriveCategoryIdFromSalesType(userStore?.salesType) || 'akun_premium';
      setProdName('');
      setProdDesc('');
      setProdCategory(defaultCat);
      setProdDeliveryMode(defaultCat === 'joki' ? 'joki_chat' : 'manual');
      setProdPriceInput('');
      setPhotoDataUrl('');
      setPhotoFileName('');
      setKeptImageUrl('');
      setKeptDriveFileId('');
    }

    setErrorMsg('');
    setSubmitStage('');

    fetchGdrivePublicStatusInSql()
      .then((res) => {
        if (res && res.success) {
          setDriveStatus({
            checked: true,
            configured: Boolean(res.configured),
            lastFolderName: res.lastFolderName || ''
          });
        } else {
          setDriveStatus({ checked: true, configured: false, lastFolderName: '' });
        }
      })
      .catch(() => {
        setDriveStatus({ checked: true, configured: false, lastFolderName: '' });
      });
  }, [isOpen, isEditMode, productToEdit, userStore?.salesType]);

  if (!isOpen || !userStore) return null;

  const isJokiCategory = prodCategory === 'joki';

  const handleSelectCategory = (catId) => {
    setProdCategory(catId);
    if (catId === 'joki') {
      setProdDeliveryMode('joki_chat');
    } else if (prodDeliveryMode !== 'instant' && prodDeliveryMode !== 'manual') {
      setProdDeliveryMode('manual');
    }
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Pilih file poster berformat JPG, PNG, atau WEBP.');
      return;
    }
    setErrorMsg('');
    setIsCompressingPhoto(true);
    try {
      const compressed = await compressImageFile(file, 1000, 1000, 0.78);
      if (!compressed || compressed === 'data:,') {
        setErrorMsg('Gagal memproses foto poster jualan. Coba pilih file lain.');
        return;
      }
      setPhotoDataUrl(compressed);
      setPhotoFileName(file.name || 'poster_produk.jpg');
    } catch {
      setErrorMsg('Gagal membaca file gambar poster.');
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const handleClearPhoto = () => {
    setPhotoDataUrl('');
    setPhotoFileName('');
    setKeptImageUrl('');
    setKeptDriveFileId('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg('');

    const cleanName = prodName.trim();
    const cleanDesc = prodDesc.trim();
    const priceNum = parseRupiahDigits(prodPriceInput);

    if (!cleanName) {
      setErrorMsg('Judul produk wajib diisi.');
      return;
    }
    if (!priceNum || priceNum < 1) {
      setErrorMsg('Harga produk wajib diisi minimal Rp 1.');
      return;
    }

    const sellerId = userStore.id || authUser?.id;
    const resolvedCategoryLabel = getSellerCategoryLabel(prodCategory);
    const resolvedMode = isJokiCategory
      ? 'joki_chat'
      : prodDeliveryMode === 'instant'
      ? 'instant'
      : 'manual';

    setIsSaving(true);
    try {
      let finalImageUrl = keptImageUrl;
      let finalDriveFileId = keptDriveFileId;

      if (photoDataUrl) {
        setSubmitStage('Mengunggah poster jualan ke Google Drive...');
        const uploadRes = await uploadSellerProductImageToGdriveInSql({
          dataUrl: photoDataUrl,
          fileName: photoFileName,
          sellerId,
          sellerStoreName: userStore.storeName,
          productName: cleanName
        });

        if (!uploadRes?.success || !uploadRes?.data?.fileId) {
          const msg = extractReadableErrorMessage(
            uploadRes?.error || uploadRes,
            'Gagal mengunggah poster ke Google Drive. Periksa koneksi Bridge Drive di Admin.'
          );
          setErrorMsg(msg);
          onShowToast?.(msg, 'fa-triangle-exclamation text-danger');
          return;
        }

        finalImageUrl = uploadRes.data.imageUrl || '';
        finalDriveFileId = uploadRes.data.fileId || '';
      }

      if (isEditMode && productToEdit) {
        setSubmitStage('Menyimpan perubahan produk...');
        const updated = await updateSellerProduct(productToEdit.id, {
          name: cleanName,
          description: cleanDesc || productToEdit.description || 'Produk siap dipesan bergaransi toko',
          category: prodCategory,
          categoryLabel: resolvedCategoryLabel,
          deliveryMode: resolvedMode,
          price: priceNum,
          originalPrice: Math.round(priceNum * 1.25),
          imageUrl: finalImageUrl,
          driveFileId: finalDriveFileId
        });
        onShowToast?.(
          `✅ Produk "${cleanName}" berhasil diperbarui!`,
          'fa-circle-check text-success'
        );
        onSuccess?.(updated);
      } else {
        setSubmitStage('Mengupload produk ke toko...');
        const created = await addSellerProduct(sellerId, {
          storeName: userStore.storeName,
          ownerName: userStore.ownerName || authUser?.name,
          ownerEmail: userStore.ownerEmail || authUser?.email,
          name: cleanName,
          category: prodCategory,
          categoryLabel: resolvedCategoryLabel,
          deliveryMode: resolvedMode,
          price: priceNum,
          stock: resolvedMode === 'instant' ? 0 : 1,
          description: cleanDesc || 'Produk siap dipesan bergaransi toko',
          imageUrl: finalImageUrl,
          driveFileId: finalDriveFileId
        });

        onShowToast?.(
          resolvedMode === 'instant'
            ? `🎉 "${cleanName}" terupload! Klik titik tiga (⋮) → Restock untuk mengisi stok.`
            : `🎉 Produk "${cleanName}" berhasil diupload!`,
          'fa-circle-check text-success'
        );
        onSuccess?.(created);
      }

      onClose?.();
    } catch (err) {
      const msg = extractReadableErrorMessage(err, 'Gagal menyimpan produk.');
      setErrorMsg(msg);
      onShowToast?.(msg, 'fa-circle-xmark text-danger');
    } finally {
      setIsSaving(false);
      setSubmitStage('');
    }
  };

  const photoKb = estimateDataUrlKb(photoDataUrl);
  const hasExistingRemotePhoto = !photoDataUrl && Boolean(keptImageUrl || keptDriveFileId);

  return (
    <div className="profile-modal-overlay" style={{ display: 'flex' }}>
      <div className="profile-modal-backdrop" onClick={() => !isSaving && onClose?.()}></div>
      <div className="seller-modal-card" style={{ maxWidth: '580px' }}>
        <div className="seller-modal-header">
          <div className="seller-modal-title-wrap">
            <i className={`fa-solid ${isEditMode ? 'fa-pen-to-square text-orange' : 'fa-cloud-arrow-up text-blue'}`}></i>
            <h3>{isEditMode ? 'Edit Produk Jualan' : 'Upload Produk Baru'}</h3>
          </div>
          <button
            type="button"
            className="btn-modal-close"
            onClick={() => !isSaving && onClose?.()}
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="seller-modal-body">
            {/* 1. UPLOAD FOTO POSTER JUALAN (KHUSUS GOOGLE DRIVE) */}
            <div className="seller-form-group">
              <div className="seller-drive-upload-label-row">
                <label className="seller-form-label" style={{ marginBottom: 0 }}>
                  <i className="fa-brands fa-google-drive text-cyan"></i> Foto Poster Jualan (Google Drive)
                </label>
                {driveStatus.checked && (
                  <span className={`seller-drive-pill ${driveStatus.configured ? 'is-ready' : 'is-pending'}`}>
                    <i className={`fa-solid ${driveStatus.configured ? 'fa-cloud-check' : 'fa-triangle-exclamation'}`}></i>
                    {driveStatus.configured
                      ? `Drive Aktif${driveStatus.lastFolderName ? ` (${driveStatus.lastFolderName})` : ''}`
                      : 'Drive Belum Disetel Admin'}
                  </span>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/jpg"
                style={{ display: 'none' }}
                onChange={handlePhotoChange}
              />

              {photoDataUrl ? (
                <div className="seller-photo-preview-card">
                  <img src={photoDataUrl} alt="Preview Poster Jualan" className="seller-photo-preview-img" />
                  <div className="seller-photo-preview-meta">
                    <strong>{photoFileName || 'poster_jualan.jpg'}</strong>
                    <span>
                      Poster siap ~{photoKb} KB &bull; Langsung tersimpan ke Google Drive saat diupload.
                    </span>
                    <div className="seller-photo-preview-actions">
                      <button
                        type="button"
                        className="btn-photo-mini"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isSaving}
                      >
                        <i className="fa-solid fa-rotate"></i> Ganti Poster
                      </button>
                      <button
                        type="button"
                        className="btn-photo-mini is-danger"
                        onClick={handleClearPhoto}
                        disabled={isSaving}
                      >
                        <i className="fa-solid fa-trash"></i> Hapus
                      </button>
                    </div>
                  </div>
                </div>
              ) : hasExistingRemotePhoto ? (
                <div className="seller-photo-preview-card">
                  <ProductThumbnailImg
                    image={keptImageUrl}
                    driveFileId={keptDriveFileId}
                    alt={prodName || 'Poster Produk'}
                    className="seller-photo-preview-img"
                    fallback={
                      <div className="seller-photo-preview-img" style={{ display: 'grid', placeItems: 'center' }}>
                        <i className="fa-solid fa-image text-blue"></i>
                      </div>
                    }
                  />
                  <div className="seller-photo-preview-meta">
                    <strong>Poster Tersimpan di Google Drive</strong>
                    <span>Klik &ldquo;Ganti Poster&rdquo; jika ingin mengubah gambar poster jualan ini.</span>
                    <div className="seller-photo-preview-actions">
                      <button
                        type="button"
                        className="btn-photo-mini"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isSaving}
                      >
                        <i className="fa-solid fa-rotate"></i> Ganti Poster
                      </button>
                      <button
                        type="button"
                        className="btn-photo-mini is-danger"
                        onClick={handleClearPhoto}
                        disabled={isSaving}
                      >
                        <i className="fa-solid fa-trash"></i> Hapus
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="seller-photo-dropzone"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isCompressingPhoto || isSaving}
                >
                  <i className={`fa-solid ${isCompressingPhoto ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-up'}`}></i>
                  <strong>
                    {isCompressingPhoto ? 'Mengompres poster jualan...' : 'Klik untuk Upload Poster Jualan (JPG / PNG / WEBP)'}
                  </strong>
                  <span>
                    Poster jualan dikompres otomatis &amp; langsung disimpan ke cloud Google Drive 5TB.
                  </span>
                </button>
              )}
            </div>

            {/* 2. JUDUL PRODUK */}
            <div className="seller-form-group">
              <label className="seller-form-label">Judul Produk *</label>
              <input
                type="text"
                required
                className="seller-form-input"
                placeholder="Contoh: Netflix UHD 1 Profile / Top Up 86 Diamond ML / Joki Rank Mythic"
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
              />
            </div>

            {/* 3. DESKRIPSI PRODUK */}
            <div className="seller-form-group">
              <label className="seller-form-label">Deskripsi Produk</label>
              <textarea
                className="seller-form-textarea"
                rows={3}
                placeholder="Jelaskan detail produk, durasi, garansi, atau cara pemesanan bagi pembeli..."
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
              />
            </div>

            {/* 4. KATEGORI: AKUN PREMIUM | TOP UP | JOKI */}
            <div className="seller-form-group">
              <label className="seller-form-label">Kategori Produk *</label>
              <div className="seller-cat-picker-grid">
                {SELLER_CATEGORIES.map((cat) => {
                  const isActive = prodCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`seller-cat-choice-card ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelectCategory(cat.id)}
                    >
                      <div className="cat-choice-head">
                        <i className={cat.icon}></i>
                        <strong>{cat.label}</strong>
                      </div>
                      <span>{cat.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5. PILIHAN PROSES: MANUAL / INSTANT (TIDAK ADA UNTUK JOKI) */}
            {isJokiCategory ? (
              <div className="seller-joki-special-notice">
                <div className="joki-notice-icon">
                  <i className="fa-solid fa-comments"></i>
                </div>
                <div>
                  <strong>Mode Khusus Joki (Tanpa Instant &amp; Tanpa Manual)</strong>
                  <p>
                    Kategori Joki memiliki alur khusus—tidak memakai opsi Instant maupun Manual. Informasi pesanan Joki nantinya langsung diarahkan ke fitur chatting bersama pembeli.
                  </p>
                </div>
              </div>
            ) : (
              <div className="seller-form-group">
                <label className="seller-form-label">Pilihan Proses Pengiriman *</label>
                <div className="seller-mode-picker-grid">
                  <button
                    type="button"
                    className={`seller-mode-choice-btn ${prodDeliveryMode === 'manual' ? 'active' : ''}`}
                    onClick={() => setProdDeliveryMode('manual')}
                  >
                    <div className="mode-choice-title">
                      <i className="fa-solid fa-hand-holding-heart"></i>
                      <strong>Manual</strong>
                    </div>
                    <small>Pesanan diproses manual oleh Anda setelah pembeli melakukan order.</small>
                  </button>

                  <button
                    type="button"
                    className={`seller-mode-choice-btn ${prodDeliveryMode === 'instant' ? 'active' : ''}`}
                    onClick={() => setProdDeliveryMode('instant')}
                  >
                    <div className="mode-choice-title">
                      <i className="fa-solid fa-bolt"></i>
                      <strong>Instant</strong>
                    </div>
                    <small>Stok diisi lewat menu titik tiga (⋮) &rarr; Restock untuk pengiriman kilat.</small>
                  </button>
                </div>
              </div>
            )}

            {/* 6. HARGA PRODUK */}
            <div className="seller-form-group">
              <label className="seller-form-label">Harga Produk (Rp) &bull; Bebas Nominal (Bisa &lt; Rp 500) *</label>
              <div className="rp-currency-input-wrap">
                <span className="rp-currency-prefix">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  className="seller-form-input rp-currency-field"
                  placeholder="Contoh: 300, 500, atau 15.000"
                  value={prodPriceInput}
                  onChange={(e) => setProdPriceInput(formatRupiahInput(e.target.value))}
                />
              </div>
              {(() => {
                const parsedPrice = parseRupiahDigits(prodPriceInput);
                if (!parsedPrice || parsedPrice < 1) return null;
                return (
                  <div className="seller-fee-preview-pill">
                    <i className="fa-solid fa-wallet text-emerald"></i>
                    <span>
                      Anda terima bersih <strong>{formatRupiah(parsedPrice)}</strong> masuk otomatis ke Dompet setelah pembeli scan lunas &bull; Biaya layanan payment gateway menyesuaikan otomatis saat pembayaran.
                    </span>
                  </div>
                );
              })()}
            </div>

            {!isEditMode && (
              <div className="seller-upload-hint-strip">
                <i className="fa-solid fa-ellipsis-vertical"></i>
                <span>
                  Setelah produk terupload, klik ikon <strong>titik tiga (⋮)</strong> pada kartu produk untuk memilih <strong>Edit</strong>, <strong>Restock</strong> (isi akun / kode redeem), atau <strong>Hapus</strong>.
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="seller-form-error-box">
                <i className="fa-solid fa-triangle-exclamation"></i>
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <div className="seller-modal-footer">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => onClose?.()}
              disabled={isSaving}
            >
              Batal
            </button>
            <button type="submit" className="btn-seller-submit" disabled={isSaving || isCompressingPhoto}>
              <i className={`fa-solid ${isSaving ? 'fa-spinner fa-spin' : isEditMode ? 'fa-floppy-disk' : 'fa-cloud-arrow-up'}`}></i>
              <span>
                {isSaving
                  ? submitStage || 'Memproses...'
                  : isEditMode
                  ? 'Simpan Perubahan'
                  : 'Upload Produk'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
