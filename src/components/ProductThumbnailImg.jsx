import React, { useEffect, useState } from 'react';
import { getGdriveProxyFallbackSrc, resolveProductImageSrc } from '../utils/format';

/**
 * Komponen gambar produk universal dengan fallback otomatis ke proxy Google Drive lokal
 * jika browser memblokir domain drive.google.com, lalu ke placeholder ikon jika gagal total.
 */
export default function ProductThumbnailImg({
  image = '',
  driveFileId = '',
  alt = 'Foto Produk',
  className = '',
  fallback = null,
  loading = 'lazy'
}) {
  const primarySrc = resolveProductImageSrc(image, driveFileId);
  const proxySrc = getGdriveProxyFallbackSrc(image, driveFileId);

  const [currentSrc, setCurrentSrc] = useState(primarySrc);
  const [triedProxy, setTriedProxy] = useState(false);
  const [failedAll, setFailedAll] = useState(!primarySrc);

  useEffect(() => {
    setCurrentSrc(primarySrc);
    setTriedProxy(false);
    setFailedAll(!primarySrc);
  }, [primarySrc, proxySrc]);

  if (!currentSrc || failedAll) {
    return fallback;
  }

  return (
    <img
      src={currentSrc}
      alt={alt}
      className={className}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!triedProxy && proxySrc && currentSrc !== proxySrc) {
          setTriedProxy(true);
          setCurrentSrc(proxySrc);
          return;
        }
        setFailedAll(true);
      }}
    />
  );
}
