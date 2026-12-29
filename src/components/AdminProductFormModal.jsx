import React, { useEffect, useRef, useState } from 'react';
import {
  formatRupiahInput,
  parseRupiahDigits,
  resolveProductImageSrc,
  resolveVideoMediaMeta,
  extractGdriveFileId
} from '../utils/format';
import {
  fetchGdrivePublicStatusInSql,
  uploadAdminMediaToGdriveInSql
} from '../utils/sqlApi';
import {
  addCustomProductToDatabase,
  updateProductDetailsInDatabase
} from '../utils/productDatabase';

const CROP_PRESETS = {
  '1:1': { label: '1:1 Kotak', width: 640, height: 640, boxRatio: '1 / 1' },
  '4:3': { label: '4:3 Standar', width: 720, height: 540, boxRatio: '4 / 3' },
  '16:9': { label: '16:9 Banner', width: 800, height: 450, boxRatio: '16 / 9' }
};

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file media.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gambar tidak dapat dimuat ke editor ukuran.'));
    img.src = src;
  });
}

async function renderCroppedImageDataUrl({
  src,
  aspect = '1:1',
  fit = 'cover',
  zoom = 1,
  offsetX = 0,
  offsetY = 0,
  rotationDeg = 0
}) {
  const preset = CROP_PRESETS[aspect] || CROP_PRESETS['1:1'];
  const img = await loadImageElement(src);
  const canvas = document.createElement('canvas');
  canvas.width = preset.width;
  canvas.height = preset.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung Canvas editor.');

  // Latar belakang netral gelap agar gambar contain tetap bersih
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rad = ((rotationDeg % 360) * Math.PI) / 180;
  const swapSides = Math.abs(rotationDeg % 180) === 90;
  const natW = swapSides ? img.height : img.width;
  const natH = swapSides ? img.width : img.height;

  const baseScale =
    fit === 'contain'
      ? Math.min(canvas.width / natW, canvas.height / natH)
      : Math.max(canvas.width / natW, canvas.height / natH);
  const finalScale = Math.max(0.2, baseScale * (Number(zoom) || 1));

  const shiftPxX = ((Number(offsetX) || 0) / 100) * (canvas.width * 0.65);
  const shiftPxY = ((Number(offsetY) || 0) / 100) * (canvas.height * 0.65);

  ctx.save();
  ctx.translate(canvas.width / 2 + shiftPxX, canvas.height / 2 + shiftPxY);
  ctx.rotate(rad);
  ctx.scale(finalScale, finalScale);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();

  const webp = canvas.toDataURL('image/webp', 0.82);
  if (webp && webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', 0.84);
}

/**
 * Modal Admin untuk Tambah Produk Baru & Edit Produk:
 * Dilengkapi Editor Crop/Passin Ukuran Foto & Upload/Link Video Promo.
 */
export default function AdminProductFormModal({
  isOpen,
  onClose,
  productToEdit = null,
  onSaved,
  onShowToast
}) {
  const isEditMode = Boolean(productToEdit && productToEdit.id);
  const photoInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const dragOriginRef = useRef(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('streaming');
  const [deliveryMode, setDeliveryMode] = useState('manual');
  const [priceInput, setPriceInput] = useState('');
  const [oldPriceInput, setOldPriceInput] = useState('');
  const [stockInput, setStockInput] = useState('10');
  const [warranty, setWarranty] = useState('1 Bulan Penuh');
  const [badge, setBadge] = useState('TERLARIS');
  const [featuresText, setFeaturesText] = useState('');
  const [durations, setDurations] = useState([
    { id: 'dur_1', name: '1 Bulan', price: '', warranty: '1 Bulan', tag: 'Reguler' }
  ]);

  // Foto & Editor Crop/Ukuran
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [croppedPhotoDataUrl, setCroppedPhotoDataUrl] = useState('');
  const [keptDriveFileId, setKeptDriveFileId] = useState('');
  const [cropAspect, setCropAspect] = useState('1:1');
  const [cropFit, setCropFit] = useState('cover');
  const [cropSourceSrc, setCropSourceSrc] = useState('');
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);
  const [cropRotation, setCropRotation] = useState(0);
  const [isApplyingCrop, setIsApplyingCrop] = useState(false);

  // Video Promo
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoFileDataUrl, setVideoFileDataUrl] = useState('');
  const [videoFileName, setVideoFileName] = useState('');
  const [videoDriveFileId, setVideoDriveFileId] = useState('');
  const [videoSizeLabel, setVideoSizeLabel] = useState('');

  const [driveConfigured, setDriveConfigured] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setStatusMessage('');
    setCropSourceSrc('');
    setVideoFileDataUrl('');
    setVideoFileName('');
    setVideoSizeLabel('');

    if (isEditMode && productToEdit) {
      setName(productToEdit.name || '');
      setCategory(productToEdit.category || 'streaming');
      setDeliveryMode(productToEdit.deliveryMode === 'instant' ? 'instant' : 'manual');
      setPriceInput(formatRupiahInput(productToEdit.currentPrice || ''));
      setOldPriceInput(productToEdit.oldPrice ? formatRupiahInput(productToEdit.oldPrice) : '');
      setStockInput(String(typeof productToEdit.stock === 'number' ? productToEdit.stock : 0));
      setWarranty(productToEdit.warranty || '1 Bulan Penuh');
      setBadge(productToEdit.badge || '');
      setFeaturesText(Array.isArray(productToEdit.features) ? productToEdit.features.join('\n') : '');
      setDurations(
        Array.isArray(productToEdit.durations) && productToEdit.durations.length > 0
          ? productToEdit.durations.map((d, idx) => ({
              id: d.id || `dur_${idx}`,
              name: d.name || '',
              price: formatRupiahInput(d.price || ''),
              warranty: d.warranty || productToEdit.warranty || '1 Bulan',
              tag: d.tag || 'Pilihan'
            }))
          : [{ id: 'dur_1', name: '1 Bulan', price: formatRupiahInput(productToEdit.currentPrice || ''), warranty: '1 Bulan', tag: 'Reguler' }]
      );
      setImageUrlInput(productToEdit.image || '');
      setCroppedPhotoDataUrl('');
      setKeptDriveFileId(productToEdit.driveFileId || '');
      setCropAspect(productToEdit.imageAspect || '1:1');
      setCropFit(productToEdit.imageFit || 'cover');
      setVideoUrlInput(productToEdit.videoUrl || '');
      setVideoDriveFileId(productToEdit.videoDriveFileId || '');
    } else {
      setName('');
      setCategory('streaming');
      setDeliveryMode('manual');
      setPriceInput('');
      setOldPriceInput('');
      setStockInput('10');
      setWarranty('1 Bulan Penuh');
      setBadge('PRODUK BARU');
      setFeaturesText('Akun legal & bergaransi penuh\nProses cepat 1-5 menit');
      setDurations([
        { id: 'dur_1', name: '1 Bulan', price: '', warranty: '1 Bulan', tag: 'Hemat' }
      ]);
      setImageUrlInput('');
      setCroppedPhotoDataUrl('');
      setKeptDriveFileId('');
      setCropAspect('1:1');
      setCropFit('cover');
      setVideoUrlInput('');
      setVideoDriveFileId('');
    }

    fetchGdrivePublicStatusInSql()
      .then((res) => setDriveConfigured(Boolean(res?.success && res?.configured)))
      .catch(() => setDriveConfigured(false));
  }, [isOpen, isEditMode, productToEdit]);

  if (!isOpen) return null;

  const activePhotoPreview = croppedPhotoDataUrl || resolveProductImageSrc(imageUrlInput, keptDriveFileId);
  const activeVideoMeta = resolveVideoMediaMeta(videoFileDataUrl || videoUrlInput, videoDriveFileId);

  const handleSelectPhotoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Pilih file foto berformat JPG, PNG, WEBP, atau GIF.');
      return;
    }
    setErrorMsg('');
    try {
      const rawUrl = await readFileAsDataUrl(file);
      setCropSourceSrc(rawUrl);
      setCropZoom(1);
      setCropOffsetX(0);
      setCropOffsetY(0);
      setCropRotation(0);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membuka gambar di editor crop.');
    }
  };

  const handleOpenCropExisting = () => {
    if (!activePhotoPreview) return;
    setErrorMsg('');
    setCropSourceSrc(activePhotoPreview);
    setCropZoom(1);
    setCropOffsetX(0);
    setCropOffsetY(0);
    setCropRotation(0);
  };

  const handleApplyCrop = async () => {
    if (!cropSourceSrc) return;
    setIsApplyingCrop(true);
    setErrorMsg('');
    try {
      const outDataUrl = await renderCroppedImageDataUrl({
        src: cropSourceSrc,
        aspect: cropAspect,
        fit: cropFit,
        zoom: cropZoom,
        offsetX: cropOffsetX,
        offsetY: cropOffsetY,
        rotationDeg: cropRotation
      });
      setCroppedPhotoDataUrl(outDataUrl);
      setImageUrlInput('');
      setKeptDriveFileId('');
      setCropSourceSrc('');
      onShowToast?.('✅ Ukuran foto berhasil dipaskan & di-crop!', 'fa-crop-simple', 'success');
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memproses crop foto (jika foto URL eksternal diblokir CORS, upload file foto dari perangkat).');
    } finally {
      setIsApplyingCrop(false);
    }
  };

  const handleSelectVideoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setErrorMsg('Pilih file video berformat MP4, WEBM, atau MOV.');
      return;
    }
    const sizeMb = file.size / (1024 * 1024);
    if (sizeMb > 3.0) {
      setErrorMsg(
        `Ukuran video ${sizeMb.toFixed(1)} MB melebihi batas upload langsung 3 MB. Upload ke Google Drive lalu tempel link Google Drive-nya di kolom URL Video.`
      );
      return;
    }
    if (!driveConfigured && file.size > 480 * 1024) {
      setErrorMsg(
        'Google Drive Storage Bridge belum disetel untuk video > 450 KB. Setel Google Drive Bridge di tab Seller Toko atau tempel link Video URL / Google Drive.'
      );
      return;
    }
    setErrorMsg('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setVideoFileDataUrl(dataUrl);
      setVideoFileName(file.name || 'promo_produk.mp4');
      setVideoUrlInput('');
      setVideoDriveFileId('');
      setVideoSizeLabel(
        file.size >= 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.max(1, Math.round(file.size / 1024))} KB`
      );
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membaca file video.');
    }
  };

  const handleAddDurationRow = () => {
    setDurations((prev) => [
      ...prev,
      { id: `dur_${Date.now()}`, name: '', price: priceInput || '', warranty, tag: 'Paket' }
    ]);
  };

  const handleRemoveDurationRow = (idx) => {
    setDurations((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleDurationChange = (idx, field, value) => {
    setDurations((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg('');

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('Nama produk wajib diisi!');
      return;
    }

    const basePrice = parseRupiahDigits(priceInput);
    const oldPrice = parseRupiahDigits(oldPriceInput);
    const parsedDurations = durations
      .filter((d) => String(d.name || '').trim())
      .map((d, idx) => {
        const p = parseRupiahDigits(d.price) || basePrice;
        return {
          id: d.id || `dur_${idx}_${Date.now()}`,
          name: String(d.name).trim(),
          price: p,
          warranty: String(d.warranty || warranty || 'Garansi Penuh').trim(),
          tag: String(d.tag || 'Pilihan').trim()
        };
      });

    if (basePrice <= 0 && parsedDurations.every((d) => d.price <= 0)) {
      setErrorMsg('Masukkan harga produk minimal Rp 1.');
      return;
    }

    setIsSaving(true);
    try {
      let finalImage = imageUrlInput.trim();
      let finalDriveFileId = keptDriveFileId || extractGdriveFileId(finalImage);

      if (croppedPhotoDataUrl) {
        if (driveConfigured) {
          setStatusMessage('Mengunggah foto ke Google Drive...');
          const up = await uploadAdminMediaToGdriveInSql({
            dataUrl: croppedPhotoDataUrl,
            fileName: `${cleanName}_foto.webp`,
            productName: cleanName,
            sellerId: 'admin_chaizstore',
            sellerStoreName: 'ChaizStore Official'
          });
          if (up?.success && up?.data?.fileId) {
            finalDriveFileId = up.data.fileId;
            finalImage = up.data.imageUrl || `/api/media/gdrive/${encodeURIComponent(finalDriveFileId)}`;
          } else {
            finalImage = croppedPhotoDataUrl;
            finalDriveFileId = '';
          }
        } else {
          finalImage = croppedPhotoDataUrl;
          finalDriveFileId = '';
        }
      }

      let finalVideoUrl = videoUrlInput.trim();
      let finalVideoDriveId = videoDriveFileId || extractGdriveFileId(finalVideoUrl);

      if (videoFileDataUrl) {
        if (driveConfigured) {
          setStatusMessage('Mengunggah video ke Google Drive...');
          const upVid = await uploadAdminMediaToGdriveInSql({
            dataUrl: videoFileDataUrl,
            fileName: videoFileName || `${cleanName}_video.mp4`,
            productName: cleanName,
            sellerId: 'admin_chaizstore',
            sellerStoreName: 'ChaizStore Official'
          });
          if (!upVid?.success || !upVid?.data?.fileId) {
            throw new Error(upVid?.error || 'Gagal mengunggah video ke Google Drive.');
          }
          finalVideoDriveId = upVid.data.fileId;
          finalVideoUrl = upVid.data.videoUrl || `/api/media/gdrive/${encodeURIComponent(finalVideoDriveId)}`;
        } else {
          finalVideoUrl = videoFileDataUrl;
          finalVideoDriveId = '';
        }
      }

      const featuresList = featuresText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      const payload = {
        name: cleanName,
        category,
        deliveryMode,
        currentPrice: basePrice || parsedDurations[0]?.price || 0,
        oldPrice: oldPrice > 0 ? oldPrice : null,
        stock: Math.max(0, parseInt(stockInput, 10) || 0),
        warranty: warranty.trim() || '1 Bulan Penuh',
        badge: badge.trim(),
        image: finalImage,
        driveFileId: finalDriveFileId,
        imageAspect: cropAspect,
        imageFit: cropFit,
        videoUrl: finalVideoUrl,
        videoDriveFileId: finalVideoDriveId,
        features: featuresList,
        durations: parsedDurations
      };

      setStatusMessage(isEditMode ? 'Menyimpan perubahan produk...' : 'Menambahkan produk ke Gudang & Katalog...');
      const result = isEditMode
        ? updateProductDetailsInDatabase(productToEdit.id, payload)
        : addCustomProductToDatabase(payload);

      const syncRes = await result?.cloudSyncPromise?.catch(() => ({ ok: false }));
      if (syncRes && syncRes.ok === false) {
        onShowToast?.(
          `⚠️ Produk "${cleanName}" tersimpan lokal, tapi gagal upload ke Cloud. Klik Sync Gudang saat online!`,
          'fa-triangle-exclamation text-warning',
          'warning'
        );
      } else {
        onShowToast?.(
          isEditMode
            ? `✅ Produk "${cleanName}" berhasil diperbarui & tersinkron ke Cloud!`
            : `✅ Produk baru "${cleanName}" berhasil ditambahkan ke Gudang & Cloud!`,
          'fa-circle-check',
          'success'
        );
      }
      onSaved?.(result.product);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan produk.');
    } finally {
      setIsSaving(false);
      setStatusMessage('');
    }
  };

  const activePreset = CROP_PRESETS[cropAspect] || CROP_PRESETS['1:1'];

  return (
    <div className="admin-modal-backdrop" onClick={onClose}>
      <div className="admin-modal-box modal-box-gudang modal-product-studio" onClick={(e) => e.stopPropagation()}>
        <div className="admin-modal-header">
          <div className="modal-title-wrap">
            <i className={`fa-solid ${isEditMode ? 'fa-pen-ruler text-warning' : 'fa-plus-circle text-emerald'}`}></i>
            <div>
              <h3>{isEditMode ? `Edit Produk: ${productToEdit.name}` : 'Tambahkan Produk Baru'}</h3>
              <span className="modal-subtitle-text">
                Upload Foto (dengan Editor Crop/Passin Ukuran) &amp; Video Promo Khusus Admin
              </span>
            </div>
          </div>
          <button type="button" className="admin-modal-close" onClick={onClose} aria-label="Tutup">
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="admin-modal-body modal-gudang-body">
            {errorMsg && (
              <div className="admin-login-alert mb-3">
                <i className="fa-solid fa-triangle-exclamation"></i>
                <span>{errorMsg}</span>
              </div>
            )}

            {/* 1. MEDIA STUDIO: FOTO (+ CROP/PASSIN UKURAN) & VIDEO UPLOAD */}
            <div className="prod-studio-media-section">
              <div className="prod-studio-col">
                <div className="studio-sec-head">
                  <strong><i className="fa-solid fa-image text-cyan"></i> Foto Produk &amp; Ukuran</strong>
                  {activePhotoPreview && !cropSourceSrc && (
                    <button
                      type="button"
                      className="btn-studio-mini"
                      onClick={handleOpenCropExisting}
                    >
                      <i className="fa-solid fa-crop-simple"></i> Passin Ukuran
                    </button>
                  )}
                </div>

                {cropSourceSrc ? (
                  <div className="cropper-studio-card">
                    <div className="cropper-head-row">
                      <span><i className="fa-solid fa-crop-simple text-emerald"></i> Editor Ukuran Foto (Geser &amp; Zoom)</span>
                      <button
                        type="button"
                        className="btn-crop-cancel"
                        onClick={() => setCropSourceSrc('')}
                      >
                        Batal
                      </button>
                    </div>

                    <div
                      className="cropper-viewport-frame"
                      style={{ aspectRatio: activePreset.boxRatio }}
                      onPointerDown={(e) => {
                        dragOriginRef.current = {
                          x: e.clientX,
                          y: e.clientY,
                          ox: cropOffsetX,
                          oy: cropOffsetY
                        };
                      }}
                      onPointerMove={(e) => {
                        if (!dragOriginRef.current) return;
                        const dx = ((e.clientX - dragOriginRef.current.x) / 220) * 100;
                        const dy = ((e.clientY - dragOriginRef.current.y) / 220) * 100;
                        setCropOffsetX(Math.max(-100, Math.min(100, Math.round(dragOriginRef.current.ox + dx))));
                        setCropOffsetY(Math.max(-100, Math.min(100, Math.round(dragOriginRef.current.oy + dy))));
                      }}
                      onPointerUp={() => { dragOriginRef.current = null; }}
                      onPointerLeave={() => { dragOriginRef.current = null; }}
                    >
                      <img
                        src={cropSourceSrc}
                        alt="Crop Preview"
                        draggable={false}
                        className="cropper-preview-img"
                        style={{
                          objectFit: cropFit,
                          transform: `translate(${cropOffsetX * 0.65}%, ${cropOffsetY * 0.65}%) rotate(${cropRotation}deg) scale(${cropZoom})`
                        }}
                      />
                      <div className="cropper-guide-grid" aria-hidden="true"></div>
                    </div>

                    <div className="cropper-controls-grid">
                      <div className="cropper-pill-row">
                        {Object.entries(CROP_PRESETS).map(([key, p]) => (
                          <button
                            key={key}
                            type="button"
                            className={`cropper-opt-btn ${cropAspect === key ? 'active' : ''}`}
                            onClick={() => setCropAspect(key)}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>

                      <div className="cropper-pill-row">
                        <button
                          type="button"
                          className={`cropper-opt-btn ${cropFit === 'cover' ? 'active' : ''}`}
                          onClick={() => setCropFit('cover')}
                        >
                          Penuh (Cover)
                        </button>
                        <button
                          type="button"
                          className={`cropper-opt-btn ${cropFit === 'contain' ? 'active' : ''}`}
                          onClick={() => setCropFit('contain')}
                        >
                          Pas Utuh (Contain)
                        </button>
                        <button
                          type="button"
                          className="cropper-opt-btn"
                          onClick={() => setCropRotation((r) => (r + 90) % 360)}
                        >
                          <i className="fa-solid fa-rotate-right"></i> 90°
                        </button>
                      </div>

                      <label className="cropper-slider-row">
                        <span>Zoom ({Math.round(cropZoom * 100)}%)</span>
                        <input
                          type="range"
                          min="0.5"
                          max="2.5"
                          step="0.05"
                          value={cropZoom}
                          onChange={(e) => setCropZoom(parseFloat(e.target.value))}
                        />
                      </label>

                      <label className="cropper-slider-row">
                        <span>Geser Kiri/Kanan</span>
                        <input
                          type="range"
                          min="-80"
                          max="80"
                          step="1"
                          value={cropOffsetX}
                          onChange={(e) => setCropOffsetX(parseInt(e.target.value, 10))}
                        />
                      </label>

                      <label className="cropper-slider-row">
                        <span>Geser Atas/Bawah</span>
                        <input
                          type="range"
                          min="-80"
                          max="80"
                          step="1"
                          value={cropOffsetY}
                          onChange={(e) => setCropOffsetY(parseInt(e.target.value, 10))}
                        />
                      </label>
                    </div>

                    <button
                      type="button"
                      className="btn-apply-crop"
                      onClick={handleApplyCrop}
                      disabled={isApplyingCrop}
                    >
                      <i className="fa-solid fa-check-circle"></i>
                      <span>{isApplyingCrop ? 'Memproses...' : 'Terapkan & Passin Foto'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="media-upload-box">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      style={{ display: 'none' }}
                      onChange={handleSelectPhotoFile}
                    />
                    {activePhotoPreview ? (
                      <div className="media-preview-thumb-wrap" style={{ aspectRatio: activePreset.boxRatio }}>
                        <img
                          src={activePhotoPreview}
                          alt="Preview Foto"
                          style={{ objectFit: cropFit }}
                        />
                      </div>
                    ) : (
                      <div className="media-empty-placeholder">
                        <i className="fa-solid fa-photo-film"></i>
                        <span>Belum ada foto produk</span>
                      </div>
                    )}

                    <div className="media-upload-btns">
                      <button
                        type="button"
                        className="btn-media-pick"
                        onClick={() => photoInputRef.current?.click()}
                      >
                        <i className="fa-solid fa-upload"></i> Upload &amp; Edit Ukuran Foto
                      </button>
                      {activePhotoPreview && (
                        <button
                          type="button"
                          className="btn-media-clear"
                          onClick={() => {
                            setCroppedPhotoDataUrl('');
                            setImageUrlInput('');
                            setKeptDriveFileId('');
                          }}
                          title="Hapus Foto"
                        >
                          <i className="fa-solid fa-trash"></i>
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      className="admin-text-input mt-2"
                      placeholder="Atau tempel URL foto / nama file public (mis. netflix.png)"
                      value={imageUrlInput}
                      onChange={(e) => {
                        setCroppedPhotoDataUrl('');
                        setImageUrlInput(e.target.value);
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="prod-studio-col">
                <div className="studio-sec-head">
                  <strong><i className="fa-solid fa-video text-emerald"></i> Video Promo Produk (Opsional)</strong>
                  {videoSizeLabel && <span className="studio-size-badge">{videoSizeLabel}</span>}
                </div>

                <div className="media-upload-box">
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    style={{ display: 'none' }}
                    onChange={handleSelectVideoFile}
                  />

                  {activeVideoMeta ? (
                    <div className="media-video-preview-wrap">
                      {activeVideoMeta.kind === 'iframe' ? (
                        <iframe
                          src={activeVideoMeta.src}
                          title="Video Preview"
                          allowFullScreen
                        />
                      ) : (
                        <video
                          src={activeVideoMeta.src}
                          controls
                          playsInline
                          muted
                        />
                      )}
                    </div>
                  ) : (
                    <div className="media-empty-placeholder">
                      <i className="fa-solid fa-clapperboard"></i>
                      <span>Upload MP4/WebM atau tempel link Video / YouTube / Drive</span>
                    </div>
                  )}

                  <div className="media-upload-btns">
                    <button
                      type="button"
                      className="btn-media-pick is-video"
                      onClick={() => videoInputRef.current?.click()}
                    >
                      <i className="fa-solid fa-film"></i> Upload Video (≤ 3 MB)
                    </button>
                    {activeVideoMeta && (
                      <button
                        type="button"
                        className="btn-media-clear"
                        onClick={() => {
                          setVideoFileDataUrl('');
                          setVideoFileName('');
                          setVideoUrlInput('');
                          setVideoDriveFileId('');
                          setVideoSizeLabel('');
                        }}
                        title="Hapus Video"
                      >
                        <i className="fa-solid fa-trash"></i>
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    className="admin-text-input mt-2"
                    placeholder="Atau tempel link Video (YouTube / Google Drive / MP4 URL)"
                    value={videoUrlInput}
                    onChange={(e) => {
                      setVideoFileDataUrl('');
                      setVideoDriveFileId('');
                      setVideoUrlInput(e.target.value);
                    }}
                  />
                </div>
              </div>
            </div>

            {/* 2. INFORMASI PRODUK */}
            <div className="add-acc-grid" style={{ marginTop: '14px' }}>
              <div className="admin-form-group">
                <label htmlFor="prodFormName">Nama Produk <span className="text-danger">*</span></label>
                <input
                  id="prodFormName"
                  type="text"
                  className="admin-text-input"
                  placeholder="contoh: Spotify Premium Family"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="prodFormCat">Kategori Produk</label>
                <select
                  id="prodFormCat"
                  className="admin-text-input"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="streaming">Streaming Video (Netflix, VIU, YouTube)</option>
                  <option value="produktivitas">Produktivitas &amp; Desain (CapCut, Canva, AM)</option>
                  <option value="ai">AI &amp; Bot (Gemini, ChatGPT, Grok)</option>
                  <option value="utility">VPN &amp; Utilitas</option>
                  <option value="topup">Top Up Game (Steam, Robux, dll.)</option>
                </select>
              </div>

              <div className="admin-form-group">
                <label htmlFor="prodFormPrice">Harga Utama (Rp) <span className="text-danger">*</span></label>
                <input
                  id="prodFormPrice"
                  type="text"
                  inputMode="numeric"
                  className="admin-text-input"
                  placeholder="15.000"
                  value={priceInput}
                  onChange={(e) => setPriceInput(formatRupiahInput(e.target.value))}
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="prodFormOldPrice">Harga Coret / Lama (Opsional)</label>
                <input
                  id="prodFormOldPrice"
                  type="text"
                  inputMode="numeric"
                  className="admin-text-input"
                  placeholder="30.000"
                  value={oldPriceInput}
                  onChange={(e) => setOldPriceInput(formatRupiahInput(e.target.value))}
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="prodFormStock">Stok Awal</label>
                <input
                  id="prodFormStock"
                  type="number"
                  min="0"
                  className="admin-text-input"
                  value={stockInput}
                  onChange={(e) => setStockInput(e.target.value)}
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="prodFormWarranty">Garansi &amp; Label Badge</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    id="prodFormWarranty"
                    type="text"
                    className="admin-text-input"
                    placeholder="1 Bulan Penuh"
                    value={warranty}
                    onChange={(e) => setWarranty(e.target.value)}
                  />
                  <input
                    type="text"
                    className="admin-text-input"
                    placeholder="Badge (BARU)"
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    style={{ maxWidth: '125px' }}
                  />
                </div>
              </div>
            </div>

            <div className="admin-form-group" style={{ marginTop: '10px' }}>
              <label>Mode Pengiriman Default:</label>
              <div className="gudang-delivery-toggle" style={{ width: 'fit-content' }}>
                <button
                  type="button"
                  className={`gudang-mode-pill ${deliveryMode !== 'instant' ? 'active-manual' : ''}`}
                  onClick={() => setDeliveryMode('manual')}
                >
                  <i className="fa-solid fa-hand"></i>
                  <span>Manual</span>
                </button>
                <button
                  type="button"
                  className={`gudang-mode-pill ${deliveryMode === 'instant' ? 'active-instant' : ''}`}
                  onClick={() => setDeliveryMode('instant')}
                >
                  <i className="fa-solid fa-bolt"></i>
                  <span>Instant</span>
                </button>
              </div>
            </div>

            {/* 3. PAKET / VARIAN DURASI */}
            <div className="prod-studio-durations-box">
              <div className="studio-sec-head">
                <strong><i className="fa-solid fa-layer-group text-warning"></i> Paket / Varian Durasi</strong>
                <button type="button" className="btn-studio-mini" onClick={handleAddDurationRow}>
                  <i className="fa-solid fa-plus"></i> Tambah Varian
                </button>
              </div>
              <div className="studio-dur-list">
                {durations.map((dur, idx) => (
                  <div key={dur.id || idx} className="studio-dur-row">
                    <input
                      type="text"
                      className="admin-text-input"
                      placeholder="Paket (mis. 7 Hari / 1 Bulan)"
                      value={dur.name}
                      onChange={(e) => handleDurationChange(idx, 'name', e.target.value)}
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      className="admin-text-input"
                      placeholder="Harga (Rp)"
                      value={dur.price}
                      onChange={(e) => handleDurationChange(idx, 'price', formatRupiahInput(e.target.value))}
                    />
                    <input
                      type="text"
                      className="admin-text-input"
                      placeholder="Tag"
                      value={dur.tag}
                      onChange={(e) => handleDurationChange(idx, 'tag', e.target.value)}
                      style={{ maxWidth: '100px' }}
                    />
                    {durations.length > 1 && (
                      <button
                        type="button"
                        className="btn-media-clear"
                        onClick={() => handleRemoveDurationRow(idx)}
                        title="Hapus varian"
                      >
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="admin-form-group" style={{ marginTop: '12px' }}>
              <label htmlFor="prodFormFeatures">Keunggulan / Deskripsi (1 poin per baris)</label>
              <textarea
                id="prodFormFeatures"
                rows={3}
                className="admin-text-input"
                placeholder="Akun legal 100%&#10;Bergaransi penuh selama durasi"
                value={featuresText}
                onChange={(e) => setFeaturesText(e.target.value)}
              />
            </div>
          </div>

          <div className="admin-modal-footer">
            <button type="button" className="btn-modal-cancel" onClick={onClose} disabled={isSaving}>
              Batal
            </button>
            <button type="submit" className="btn-add-account-submit" disabled={isSaving}>
              <i className={`fa-solid ${isSaving ? 'fa-spinner fa-spin' : 'fa-check-circle'}`}></i>
              <span>{isSaving ? (statusMessage || 'Menyimpan...') : isEditMode ? 'Simpan Perubahan Produk' : 'Simpan & Publikasikan Produk'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
