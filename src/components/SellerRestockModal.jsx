import React, { useEffect, useState } from 'react';
import {
  getSellerCategoryLabel,
  getSellerProcessBadgeInfo,
  normalizeSellerProductCategory,
  updateSellerProduct
} from '../utils/sellerStores';

/**
 * Modal Restock Khusus Sesuai Kategori Produk Seller:
 * - akun_premium: Nama Akun, Password, Profile, PIN (semua opsional, disertai pemberitahuan jelas)
 * - top_up: Code Redeem & Keterangan (salah satu boleh kosong; Steam pakai code redeem, ML cukup keterangan)
 * - joki: Khusus slot Joki & catatan awal (tanpa Instant/Manual, informasi diarahkan ke chatting nanti)
 */
export default function SellerRestockModal({
  isOpen,
  onClose,
  product,
  onSuccess,
  onShowToast
}) {
  const normCat = normalizeSellerProductCategory(product?.category);
  const processInfo = getSellerProcessBadgeInfo(normCat, product?.deliveryMode);

  // State Akun Premium
  const [accountName, setAccountName] = useState('');
  const [accountPass, setAccountPass] = useState('');
  const [accountProfile, setAccountProfile] = useState('');
  const [accountPin, setAccountPin] = useState('');

  // State Top Up
  const [redeemCode, setRedeemCode] = useState('');
  const [topUpNote, setTopUpNote] = useState('');
  const [topUpQty, setTopUpQty] = useState('1');

  // State Joki / Manual stok override
  const [slotStock, setSlotStock] = useState('1');
  const [jokiNote, setJokiNote] = useState('');

  const [stockItems, setStockItems] = useState([]);
  const [manualStockInput, setManualStockInput] = useState('1');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showItemSecrets, setShowItemSecrets] = useState({});

  useEffect(() => {
    if (!isOpen || !product) return;
    setAccountName('');
    setAccountPass('');
    setAccountProfile('');
    setAccountPin('');
    setRedeemCode('');
    setTopUpNote('');
    setTopUpQty('1');
    setSlotStock(String(Number(product.stock) || 1));
    setManualStockInput(String(Number(product.stock) || 0));
    setJokiNote(product.jokiNote || '');
    setStockItems(Array.isArray(product.stockItems) ? product.stockItems : []);
    setErrorMsg('');
    setShowItemSecrets({});
  }, [isOpen, product]);

  if (!isOpen || !product) return null;

  const buildMirroredCredentials = (itemsList) => {
    const first = Array.isArray(itemsList) && itemsList.length > 0 ? itemsList[0] : null;
    if (!first) {
      return { accountUser: '', accountPass: '', accountNote: '' };
    }
    if (normCat === 'top_up') {
      return {
        accountUser: first.redeemCode || '',
        accountPass: '',
        accountNote: first.note || ''
      };
    }
    const extraParts = [];
    if (first.profile) extraParts.push(`Profile: ${first.profile}`);
    if (first.pin) extraParts.push(`PIN: ${first.pin}`);
    return {
      accountUser: first.accountName || first.profile || '',
      accountPass: first.password || first.pin || '',
      accountNote: extraParts.join(' • ')
    };
  };

  const persistRestockUpdate = async ({ nextItems, nextStock, nextJokiNote, toastText }) => {
    setIsSaving(true);
    setErrorMsg('');
    try {
      const updated = await updateSellerProduct(product.id, {
        stockItems: nextItems,
        stock: Math.max(0, Number(nextStock) || 0),
        credentials: buildMirroredCredentials(nextItems),
        ...(nextJokiNote !== undefined ? { jokiNote: String(nextJokiNote || '').trim() } : {})
      });
      setStockItems(Array.isArray(updated?.stockItems) ? updated.stockItems : nextItems);
      setManualStockInput(String(updated?.stock ?? nextStock));
      onSuccess?.(updated);
      if (toastText) {
        onShowToast?.(toastText, 'fa-boxes-stacked text-success');
      }
      return updated;
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan restock produk.');
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddPremiumStock = async (e) => {
    e.preventDefault();
    const cleanName = accountName.trim();
    const cleanPass = accountPass.trim();
    const cleanProf = accountProfile.trim();
    const cleanPin = accountPin.trim();

    if (!cleanName && !cleanPass && !cleanProf && !cleanPin) {
      setErrorMsg('Isi minimal salah satu kolom (misal Nama Akun/Email, Profile, PIN, atau Password) sebelum menambah stok.');
      return;
    }

    const newItem = {
      id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'akun_premium',
      accountName: cleanName,
      password: cleanPass,
      profile: cleanProf,
      pin: cleanPin,
      addedAt: new Date().toISOString()
    };

    const nextItems = [newItem, ...stockItems];
    const nextStock =
      product.deliveryMode === 'instant'
        ? nextItems.length
        : Math.max(nextItems.length, (Number(manualStockInput) || 0) + 1);

    const saved = await persistRestockUpdate({
      nextItems,
      nextStock,
      toastText: `✅ 1 stok Akun Premium ditambahkan (Total stok: ${nextStock})`
    });

    if (saved) {
      setAccountName('');
      setAccountPass('');
      setAccountProfile('');
      setAccountPin('');
    }
  };

  const handleAddTopUpStock = async (e) => {
    e.preventDefault();
    const cleanCode = redeemCode.trim();
    const cleanNote = topUpNote.trim();
    const addQty = cleanCode ? 1 : Math.max(1, parseInt(topUpQty, 10) || 1);

    if (!cleanCode && !cleanNote) {
      setErrorMsg('Isi Code Redeem (untuk Steam/voucher) atau isi Keterangan (untuk ML/Top Up ID). Salah satu boleh dikosongkan.');
      return;
    }

    const newItem = {
      id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'top_up',
      redeemCode: cleanCode,
      note: cleanNote,
      qtyAllocated: addQty,
      addedAt: new Date().toISOString()
    };

    const nextItems = [newItem, ...stockItems];
    const currentStock = Number(manualStockInput) || 0;
    const nextStock = currentStock + addQty;

    const saved = await persistRestockUpdate({
      nextItems,
      nextStock,
      toastText: `✅ +${addQty} stok Top Up ditambahkan (Total stok: ${nextStock})`
    });

    if (saved) {
      setRedeemCode('');
      setTopUpNote('');
      setTopUpQty('1');
    }
  };

  const handleRemoveStockItem = async (itemId) => {
    const target = stockItems.find((x) => x.id === itemId);
    const nextItems = stockItems.filter((x) => x.id !== itemId);
    const decrement = Number(target?.qtyAllocated) || 1;
    const nextStock =
      normCat === 'akun_premium' && product.deliveryMode === 'instant'
        ? nextItems.length
        : Math.max(0, (Number(manualStockInput) || 0) - decrement);

    await persistRestockUpdate({
      nextItems,
      nextStock,
      toastText: `Stok unit dihapus (Sisa stok: ${nextStock})`
    });
  };

  const handleSaveManualStockNumber = async () => {
    const parsed = Math.max(0, parseInt(manualStockInput, 10) || 0);
    const saved = await persistRestockUpdate({
      nextItems: stockItems,
      nextStock: parsed,
      toastText: `✅ Jumlah stok diperbarui menjadi ${parsed}`
    });
    if (saved) onClose?.();
  };

  const handleSaveJokiRestock = async (e) => {
    e.preventDefault();
    const parsedSlot = Math.max(0, parseInt(slotStock, 10) || 0);
    const saved = await persistRestockUpdate({
      nextItems: stockItems,
      nextStock: parsedSlot,
      nextJokiNote: jokiNote,
      toastText: `✅ Slot Joki diperbarui (${parsedSlot} slot tersedia)`
    });
    if (saved) onClose?.();
  };

  return (
    <div className="profile-modal-overlay" style={{ display: 'flex' }}>
      <div className="profile-modal-backdrop" onClick={() => !isSaving && onClose?.()}></div>
      <div className="seller-modal-card" style={{ maxWidth: '600px' }}>
        <div className="seller-modal-header">
          <div className="seller-modal-title-wrap">
            <i className="fa-solid fa-boxes-stacked text-emerald"></i>
            <div>
              <h3>Restock: {product.name}</h3>
              <span className="restock-head-sub">
                {getSellerCategoryLabel(normCat)} &bull; {processInfo.label} &bull; Stok saat ini:{' '}
                <strong>{manualStockInput}</strong>
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn-modal-close"
            onClick={() => !isSaving && onClose?.()}
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="seller-modal-body">
          {/* 1. RESTOCK KATEGORI: AKUN PREMIUM */}
          {normCat === 'akun_premium' && (
            <>
              <div className="restock-info-banner">
                <i className="fa-solid fa-circle-info"></i>
                <div>
                  <strong>Pemberitahuan Pengisian Akun Premium (Opsional per Kolom)</strong>
                  <p>
                    Jika bingung apakah harus diisi semua: <strong>TIDAK wajib diisi semua</strong>. Sesuaikan dengan akun jualan Anda—misalnya akun seperti <strong>Netflix</strong> membutuhkan <strong>Profile</strong> &amp; <strong>PIN</strong>, sedangkan akun <strong>Gmail / Spotify / lainnya</strong> cukup isi <strong>Nama Akun</strong> &amp; <strong>Password</strong> saja. Jika salah satu kosong tidak masalah.
                  </p>
                </div>
              </div>

              <form onSubmit={handleAddPremiumStock} className="restock-form-box">
                <div className="restock-two-col">
                  <div className="seller-form-group">
                    <label className="seller-form-label">Nama Akun / Email (Opsional)</label>
                    <input
                      type="text"
                      className="seller-form-input"
                      placeholder="Contoh: akun@gmail.com / @user"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                    />
                  </div>
                  <div className="seller-form-group">
                    <label className="seller-form-label">Password (Opsional)</label>
                    <input
                      type="text"
                      className="seller-form-input"
                      placeholder="Password akun"
                      value={accountPass}
                      onChange={(e) => setAccountPass(e.target.value)}
                    />
                  </div>
                </div>

                <div className="restock-two-col">
                  <div className="seller-form-group">
                    <label className="seller-form-label">Profile (Opsional — mis. Netflix)</label>
                    <input
                      type="text"
                      className="seller-form-input"
                      placeholder="Contoh: Profile 2 / Merah"
                      value={accountProfile}
                      onChange={(e) => setAccountProfile(e.target.value)}
                    />
                  </div>
                  <div className="seller-form-group">
                    <label className="seller-form-label">PIN (Opsional)</label>
                    <input
                      type="text"
                      className="seller-form-input"
                      placeholder="Contoh: 1234"
                      value={accountPin}
                      onChange={(e) => setAccountPin(e.target.value)}
                    />
                  </div>
                </div>

                <button type="submit" className="btn-seller-submit" style={{ width: '100%' }} disabled={isSaving}>
                  <i className="fa-solid fa-plus"></i>
                  <span>{isSaving ? 'Menyimpan...' : 'Tambah ke Stok Akun Premium'}</span>
                </button>
              </form>
            </>
          )}

          {/* 2. RESTOCK KATEGORI: TOP UP */}
          {normCat === 'top_up' && (
            <>
              <div className="restock-info-banner is-amber">
                <i className="fa-solid fa-bolt"></i>
                <div>
                  <strong>Pemberitahuan Restock Top Up (Salah Satu Boleh Kosong)</strong>
                  <p>
                    Untuk Top Up yang memakai voucher kode seperti <strong>Steam</strong>, isi kolom <strong>Code Redeem</strong>. Untuk Top Up langsung seperti <strong>Mobile Legends (ML)</strong> yang tidak butuh kode redeem, kosongkan Code Redeem dan cukup isi <strong>Keterangan</strong> + jumlah stok saja.
                  </p>
                </div>
              </div>

              <form onSubmit={handleAddTopUpStock} className="restock-form-box">
                <div className="seller-form-group">
                  <label className="seller-form-label">Code Redeem (Opsional — mis. Steam / Gift Card)</label>
                  <input
                    type="text"
                    className="seller-form-input"
                    placeholder="Contoh: STEAM-ABCD-1234 (kosongkan jika ML / tanpa kode)"
                    value={redeemCode}
                    onChange={(e) => setRedeemCode(e.target.value)}
                  />
                </div>

                <div className="seller-form-group">
                  <label className="seller-form-label">Keterangan (Opsional)</label>
                  <textarea
                    className="seller-form-textarea"
                    rows={2}
                    placeholder="Contoh: Kirim User ID + Server ML di catatan pesanan / Region Indonesia"
                    value={topUpNote}
                    onChange={(e) => setTopUpNote(e.target.value)}
                  />
                </div>

                {!redeemCode.trim() && (
                  <div className="seller-form-group">
                    <label className="seller-form-label">Jumlah Tambah Slot Stok</label>
                    <input
                      type="number"
                      min="1"
                      max="999"
                      className="seller-form-input"
                      value={topUpQty}
                      onChange={(e) => setTopUpQty(e.target.value)}
                    />
                  </div>
                )}

                <button type="submit" className="btn-seller-submit" style={{ width: '100%' }} disabled={isSaving}>
                  <i className="fa-solid fa-plus"></i>
                  <span>{isSaving ? 'Menyimpan...' : 'Simpan Stok Top Up'}</span>
                </button>
              </form>
            </>
          )}

          {/* 3. RESTOCK KATEGORI: JOKI (KHUSUS TANPA INSTANT/MANUAL) */}
          {normCat === 'joki' && (
            <form onSubmit={handleSaveJokiRestock} className="restock-form-box">
              <div className="restock-info-banner is-purple">
                <i className="fa-solid fa-comments"></i>
                <div>
                  <strong>Kategori Khusus Joki (Tanpa Instant / Manual)</strong>
                  <p>
                    Layanan Joki tidak memiliki opsi stok Instant ataupun Manual. Informasi pengerjaan pesanan Joki nantinya akan langsung diarahkan ke fitur chatting dengan pembeli.
                  </p>
                </div>
              </div>

              <div className="seller-form-group">
                <label className="seller-form-label">Slot Antrian Joki Tersedia</label>
                <input
                  type="number"
                  min="0"
                  max="999"
                  className="seller-form-input"
                  value={slotStock}
                  onChange={(e) => setSlotStock(e.target.value)}
                />
              </div>

              <div className="seller-form-group">
                <label className="seller-form-label">Informasi / Catatan Awal Joki untuk Pembeli (Opsional)</label>
                <textarea
                  className="seller-form-textarea"
                  rows={3}
                  placeholder="Contoh: Siapkan akun & matikan verifikasi sementara, detail lanjut dibahas di chat setelah order."
                  value={jokiNote}
                  onChange={(e) => setJokiNote(e.target.value)}
                />
              </div>

              <button type="submit" className="btn-seller-submit" style={{ width: '100%' }} disabled={isSaving}>
                <i className="fa-solid fa-floppy-disk"></i>
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Slot & Info Joki'}</span>
              </button>
            </form>
          )}

          {errorMsg && (
            <div className="seller-form-error-box">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{errorMsg}</span>
            </div>
          )}

          {/* DAFTAR ITEM STOK TERSIMPAN (UNTUK AKUN PREMIUM & TOP UP) */}
          {normCat !== 'joki' && (
            <div className="restock-saved-list-section">
              <div className="restock-saved-head">
                <strong>
                  <i className="fa-solid fa-list-check"></i> Stok Tersimpan ({stockItems.length} entri)
                </strong>
                {product.deliveryMode === 'manual' && (
                  <div className="restock-manual-qty-inline">
                    <span>Atur Stok Manual:</span>
                    <input
                      type="number"
                      min="0"
                      value={manualStockInput}
                      onChange={(e) => setManualStockInput(e.target.value)}
                    />
                    <button type="button" onClick={handleSaveManualStockNumber} disabled={isSaving}>
                      Set
                    </button>
                  </div>
                )}
              </div>

              {stockItems.length === 0 ? (
                <div className="restock-empty-hint">
                  Belum ada rincian stok tersimpan. Tambahkan lewat formulir di atas.
                </div>
              ) : (
                <div className="restock-items-list">
                  {stockItems.map((item, idx) => {
                    const isShown = !!showItemSecrets[item.id];
                    return (
                      <div key={item.id} className="restock-item-row">
                        <div className="restock-item-main">
                          <span className="restock-item-num">#{idx + 1}</span>
                          {item.type === 'top_up' ? (
                            <div className="restock-item-fields">
                              {item.redeemCode && (
                                <span>
                                  <strong>Code Redeem:</strong>{' '}
                                  <code>{isShown ? item.redeemCode : `${item.redeemCode.slice(0, 4)}••••`}</code>
                                </span>
                              )}
                              {item.note && (
                                <span>
                                  <strong>Keterangan:</strong> {item.note}
                                </span>
                              )}
                              {Number(item.qtyAllocated) > 1 && (
                                <span className="restock-qty-chip">+{item.qtyAllocated} slot</span>
                              )}
                            </div>
                          ) : (
                            <div className="restock-item-fields">
                              {item.accountName && (
                                <span>
                                  <strong>Akun:</strong> {item.accountName}
                                </span>
                              )}
                              {item.password && (
                                <span>
                                  <strong>Pass:</strong> {isShown ? item.password : '••••••'}
                                </span>
                              )}
                              {item.profile && (
                                <span>
                                  <strong>Profile:</strong> {item.profile}
                                </span>
                              )}
                              {item.pin && (
                                <span>
                                  <strong>PIN:</strong> {isShown ? item.pin : '••••'}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="restock-item-actions">
                          <button
                            type="button"
                            className="btn-eye-mini"
                            onClick={() =>
                              setShowItemSecrets((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                            }
                            title={isShown ? 'Sembunyikan' : 'Lihat'}
                          >
                            <i className={`fa-solid ${isShown ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                          </button>
                          <button
                            type="button"
                            className="btn-restock-del"
                            onClick={() => handleRemoveStockItem(item.id)}
                            disabled={isSaving}
                            title="Hapus item stok"
                          >
                            <i className="fa-solid fa-trash"></i>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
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
            Selesai / Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
