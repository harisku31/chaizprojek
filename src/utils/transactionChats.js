// Shared formatting & grouping helpers for ChaizStore WhatsApp-style Transaction Chat

export const CHAT_RETENTION_DAYS = 3;

export function formatChatTimeHHMM(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

export function formatChatListTimestamp(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startMsgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startMsgDay) / 86400000);

  if (diffDays <= 0) {
    return formatChatTimeHHMM(d);
  }
  if (diffDays === 1) {
    return 'Kemarin';
  }
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

export function formatChatDateDivider(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startMsgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startMsgDay) / 86400000);

  if (diffDays <= 0) return 'Hari Ini';
  if (diffDays === 1) return 'Kemarin';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export function getDayBucketKey(dateInput) {
  const d = new Date(dateInput || Date.now());
  if (isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function groupMessagesByDate(messages = []) {
  const groups = [];
  let currentKey = null;

  (Array.isArray(messages) ? messages : []).forEach((msg) => {
    if (!msg) return;
    const key = getDayBucketKey(msg.createdAt || msg.createdAtMs);
    if (key !== currentKey) {
      currentKey = key;
      groups.push({
        type: 'date',
        key: `date-${key}-${msg.id}`,
        label: formatChatDateDivider(msg.createdAt || msg.createdAtMs)
      });
    }
    groups.push({
      type: 'message',
      key: msg.id || `msg-${msg.createdAtMs}`,
      data: msg
    });
  });

  return groups;
}

export function getOrderStatusBadgeMeta(status) {
  if (status === 'completed') {
    return { label: 'Selesai', tone: 'completed', icon: 'fa-circle-check' };
  }
  if (status === 'rejected') {
    return { label: 'Ditolak', tone: 'rejected', icon: 'fa-circle-xmark' };
  }
  return { label: 'Diproses', tone: 'processing', icon: 'fa-clock-rotate-left' };
}

export function buildOrderChatMeta(trx, authUser = null) {
  if (!trx) return {};
  return {
    userKey: trx.userKey || trx.userId || authUser?.id || null,
    userId: trx.userId || trx.userKey || authUser?.id || null,
    userEmail:
      (trx.userEmail && trx.userEmail !== '-' ? trx.userEmail : null) ||
      (trx.customerEmail && trx.customerEmail !== '-' ? trx.customerEmail : null) ||
      authUser?.email ||
      null,
    customerName: trx.customerName || authUser?.name || 'Pelanggan Chaiz',
    customerPicture: authUser?.picture || null,
    productName: trx.productName || 'Produk Digital',
    productDuration: trx.productDuration || 'Reguler',
    orderStatus: trx.status || 'processing',
    orderTotal: Number(trx.total ?? trx.price ?? 0) || 0
  };
}
