import React, { useState, useEffect, useMemo, useRef } from 'react';
import { formatRupiah } from '../utils/format';
import {
  fetchTransactionChatMessages,
  sendTransactionChatMessage,
  markTransactionChatRead,
  cleanupExpiredChatsInSql,
  updateChatSettingsInSql,
  deleteTransactionChatThreadInSql,
  fetchDirectChatThreadsFromSql,
  fetchDirectChatMessagesFromSql,
  sendDirectChatMessageInSql,
  markDirectChatReadInSql
} from '../utils/sqlApi';
import { subscribeOrderChatSocket, subscribeDirectChatInboxSocket, subscribeDirectChatSocket } from '../utils/socketClient';
import {
  buildOrderChatMeta,
  formatChatListTimestamp,
  formatChatTimeHHMM,
  getOrderStatusBadgeMeta,
  groupMessagesByDate
} from '../utils/transactionChats';
import { isUserOnline } from '../utils/userTracker';

export default function AdminChatTab({
  ordersList = [],
  registeredUsers = [],
  adminSession,
  chatThreads = [],
  chatSettings = { autoCleanEnabled: true, retentionDays: 3, lastCleanedAt: null, lastCleanedCount: 0 },
  expiredMessagesCount = 0,
  selectedOrderId = null,
  onSelectOrderId,
  onRefreshThreads,
  onOpenOrderFulfill,
  onShowToast,
  isServerOnline = false
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [listMode, setListMode] = useState('chats'); // 'chats' | 'unread' | 'all_orders'
  const [messages, setMessages] = useState([]);
  const [isLoadingMsgs, setIsLoadingMsgs] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [isUpdatingSettings, setIsUpdatingSettings] = useState(false);

  // Direct ChatMe (Developer Admin) state — pelanggan & seller yang chat ke "Developer Admin" di /chat
  const [directThreads, setDirectThreads] = useState([]);
  const [selectedDirectId, setSelectedDirectId] = useState(null);
  const [directMessages, setDirectMessages] = useState([]);
  const [directInput, setDirectInput] = useState('');
  const [isSendingDirect, setIsSendingDirect] = useState(false);
  const directEndRef = useRef(null);

  const refreshDirectThreads = () => {
    fetchDirectChatThreadsFromSql({ role: 'admin' })
      .then((res) => {
        if (res && Array.isArray(res.threads)) {
          setDirectThreads(res.threads);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshDirectThreads();
    const unsubDirectInbox = subscribeDirectChatInboxSocket({
      onMessage: (payload) => {
        if (payload?.thread?.threadType === 'dev_admin') {
          refreshDirectThreads();
        }
      },
      onRead: () => refreshDirectThreads()
    });
    return () => unsubDirectInbox?.();
  }, []);

  useEffect(() => {
    if (!selectedDirectId) {
      setDirectMessages([]);
      return undefined;
    }
    fetchDirectChatMessagesFromSql(selectedDirectId)
      .then((res) => {
        if (res && Array.isArray(res.messages)) {
          setDirectMessages(res.messages);
          markDirectChatReadInSql(selectedDirectId, 'admin').then(refreshDirectThreads).catch(() => {});
        }
      })
      .catch(() => {});

    const unsubRoom = subscribeDirectChatSocket(selectedDirectId, {
      onMessage: (payload) => {
        const msg = payload?.message;
        if (!msg) return;
        setDirectMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.senderRole !== 'admin') {
          markDirectChatReadInSql(selectedDirectId, 'admin').then(refreshDirectThreads).catch(() => {});
        }
      },
      onRead: (payload) => {
        if (payload?.readerRole && payload.readerRole !== 'admin') {
          setDirectMessages((prev) => prev.map((m) => (m.senderRole === 'admin' ? { ...m, isRead: true } : m)));
        }
      },
      onSecurityDeleted: (payload) => {
        if (Array.isArray(payload?.deletedIds) && payload.deletedIds.length > 0) {
          const delSet = new Set(payload.deletedIds);
          setDirectMessages((prev) => prev.filter((m) => !delSet.has(m.id)));
          refreshDirectThreads();
        }
      }
    });
    return () => unsubRoom?.();
  }, [selectedDirectId]);

  useEffect(() => {
    if (listMode === 'direct_admin') {
      directEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [directMessages, listMode]);

  const directTotalUnread = useMemo(
    () => directThreads.reduce((sum, t) => sum + (Number(t.unreadByAdmin) || 0), 0),
    [directThreads]
  );

  const activeDirectThread = useMemo(
    () => directThreads.find((t) => t.threadId === selectedDirectId) || null,
    [directThreads, selectedDirectId]
  );

  const groupedDirectMessages = useMemo(() => groupMessagesByDate(directMessages), [directMessages]);

  const filteredDirectThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return directThreads;
    return directThreads.filter(
      (dt) =>
        String(dt.customerUsernameLabel || '').toLowerCase().includes(q) ||
        String(dt.customerDisplayName || '').toLowerCase().includes(q) ||
        String(dt.customerEmail || '').toLowerCase().includes(q) ||
        String(dt.lastMessage || '').toLowerCase().includes(q)
    );
  }, [directThreads, searchQuery]);

  const handleSendDirectReply = async (e) => {
    if (e) e.preventDefault();
    const text = directInput.trim();
    if (!text || !selectedDirectId) return;
    setIsSendingDirect(true);
    try {
      const res = await sendDirectChatMessageInSql(selectedDirectId, {
        threadType: 'dev_admin',
        senderRole: 'admin',
        senderId: 'DEVELOPER_ADMIN',
        senderName: adminSession?.adminName || 'Developer Admin',
        message: text
      });
      if (res?.success && res?.data) {
        setDirectInput('');
        setDirectMessages((prev) => (prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]));
        refreshDirectThreads();
      } else {
        onShowToast?.(res?.error || 'Gagal mengirim balasan ChatMe Direct.', 'fa-triangle-exclamation text-danger');
      }
    } finally {
      setIsSendingDirect(false);
    }
  };

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  const scrollToBottom = (smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  };

  const markReadAsAdmin = async (oid) => {
    if (!oid) return;
    const res = await markTransactionChatRead(oid, 'admin');
    if (res && res.success) {
      onRefreshThreads?.();
    }
  };

  const loadSelectedChat = async (oid, { showLoader = false } = {}) => {
    if (!oid) {
      setMessages([]);
      return;
    }
    if (showLoader) setIsLoadingMsgs(true);
    try {
      const res = await fetchTransactionChatMessages(oid);
      if (res && Array.isArray(res.messages)) {
        setMessages(res.messages);
        const hasUnread = res.messages.some((m) => m.senderRole === 'customer' && !m.isReadByAdmin);
        if (hasUnread) {
          await markReadAsAdmin(oid);
        }
      }
    } finally {
      if (showLoader) setIsLoadingMsgs(false);
    }
  };

  useEffect(() => {
    if (!selectedOrderId) {
      setMessages([]);
      return undefined;
    }

    loadSelectedChat(selectedOrderId, { showLoader: true });
    setTimeout(() => {
      textareaRef.current?.focus();
      scrollToBottom(false);
    }, 80);

    const unsubSocket = subscribeOrderChatSocket(selectedOrderId, {
      onMessage: (payload) => {
        const msg = payload?.message;
        if (!msg || payload.orderId !== selectedOrderId) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        if (msg.senderRole === 'customer') {
          markReadAsAdmin(selectedOrderId);
        }
      },
      onRead: (payload) => {
        if (!payload || payload.orderId !== selectedOrderId) return;
        if (payload.readerRole === 'customer') {
          setMessages((prev) =>
            prev.map((m) => (m.senderRole === 'admin' ? { ...m, isReadByCustomer: true } : m))
          );
        } else if (payload.readerRole === 'admin') {
          setMessages((prev) =>
            prev.map((m) => (m.senderRole === 'customer' ? { ...m, isReadByAdmin: true } : m))
          );
        }
      },
      onCleaned: (payload) => {
        if (!payload) return;
        if (
          !payload.orderId ||
          payload.orderId === selectedOrderId ||
          payload.affectedOrderIds?.includes(selectedOrderId)
        ) {
          loadSelectedChat(selectedOrderId, { showLoader: false });
        }
      },
      onSecurityDeleted: (payload) => {
        if (Array.isArray(payload?.deletedIds) && payload.deletedIds.length > 0) {
          const delSet = new Set(payload.deletedIds);
          setMessages((prev) => prev.filter((m) => !delSet.has(m.id)));
          onRefreshThreads?.();
        }
      }
    });

    return () => {
      unsubSocket?.();
    };
  }, [selectedOrderId]);

  useEffect(() => {
    if (selectedOrderId && messages.length > 0) {
      scrollToBottom(true);
    }
  }, [messages.length, selectedOrderId]);

  // Gabungkan thread chat dengan daftar transaksi terbaru untuk live online/status & mode "Semua Order"
  const threadMap = useMemo(() => {
    const map = new Map();
    (Array.isArray(chatThreads) ? chatThreads : []).forEach((t) => {
      if (t && t.orderId) map.set(t.orderId, t);
    });
    return map;
  }, [chatThreads]);

  const userLookup = useMemo(() => {
    const byId = new Map();
    const byEmail = new Map();
    (Array.isArray(registeredUsers) ? registeredUsers : []).forEach((u) => {
      if (!u) return;
      if (u.id) byId.set(u.id, u);
      if (u.userId) byId.set(u.userId, u);
      if (u.email) byEmail.set(String(u.email).toLowerCase().trim(), u);
    });
    return { byId, byEmail };
  }, [registeredUsers]);

  const enrichThreadWithLiveOrder = (threadOrOrder) => {
    const oid = threadOrOrder.orderId || threadOrOrder.id;
    const liveOrder = (ordersList || []).find((o) => o && o.id === oid) || null;
    const existingThread = threadMap.get(oid) || null;

    const uId = liveOrder?.userId || liveOrder?.userKey || existingThread?.userId || existingThread?.userKey;
    const uMail =
      (liveOrder?.userEmail && liveOrder.userEmail !== '-' ? liveOrder.userEmail : null) ||
      (liveOrder?.customerEmail && liveOrder.customerEmail !== '-' ? liveOrder.customerEmail : null) ||
      (existingThread?.userEmail && existingThread.userEmail !== '-' ? existingThread.userEmail : null);

    const matchedUser =
      (uId && userLookup.byId.get(uId)) ||
      (uMail && userLookup.byEmail.get(String(uMail).toLowerCase().trim())) ||
      null;

    const liveOnline = matchedUser ? isUserOnline(matchedUser) : Boolean(existingThread?.isOnline);

    return {
      orderId: oid,
      customerName: liveOrder?.customerName || existingThread?.customerName || matchedUser?.name || 'Pelanggan Chaiz',
      userEmail: uMail || '-',
      customerPhone: liveOrder?.customerPhone || existingThread?.customerPhone || '-',
      customerUsername: liveOrder?.customerUsername || existingThread?.customerUsername || '',
      customerPicture: matchedUser?.picture || existingThread?.customerPicture || null,
      productName: liveOrder?.productName || existingThread?.productName || 'Pesanan ChaizStore',
      productDuration: liveOrder?.productDuration || existingThread?.productDuration || 'Reguler',
      orderStatus: liveOrder?.status || existingThread?.orderStatus || 'processing',
      orderTotal: Number(liveOrder?.total ?? existingThread?.orderTotal ?? 0) || 0,
      lastMessage: existingThread?.lastMessage || '',
      lastSenderRole: existingThread?.lastSenderRole || null,
      lastMessageAt: existingThread?.lastMessageAt || liveOrder?.createdAt || null,
      lastMessageAtMs:
        Number(existingThread?.lastMessageAtMs) ||
        (liveOrder?.createdAt ? new Date(liveOrder.createdAt).getTime() : 0),
      lastMessageReadByCustomer: Boolean(existingThread?.lastMessageReadByCustomer),
      unreadByAdmin: Number(existingThread?.unreadByAdmin) || 0,
      totalMessages: Number(existingThread?.totalMessages) || 0,
      isOnline: liveOnline,
      liveOrder
    };
  };

  const sidebarItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = [];

    if (listMode === 'all_orders') {
      const seen = new Set();
      (Array.isArray(ordersList) ? ordersList : []).forEach((o) => {
        if (!o || !o.id || seen.has(o.id)) return;
        seen.add(o.id);
        list.push(enrichThreadWithLiveOrder(o));
      });
      (Array.isArray(chatThreads) ? chatThreads : []).forEach((t) => {
        if (!t || !t.orderId || seen.has(t.orderId)) return;
        seen.add(t.orderId);
        list.push(enrichThreadWithLiveOrder(t));
      });
    } else {
      list = (Array.isArray(chatThreads) ? chatThreads : []).map((t) => enrichThreadWithLiveOrder(t));
      if (listMode === 'unread') {
        list = list.filter((t) => t.unreadByAdmin > 0);
      }
    }

    if (q) {
      list = list.filter((item) => {
        return (
          String(item.orderId || '').toLowerCase().includes(q) ||
          String(item.customerName || '').toLowerCase().includes(q) ||
          String(item.userEmail || '').toLowerCase().includes(q) ||
          String(item.productName || '').toLowerCase().includes(q) ||
          String(item.lastMessage || '').toLowerCase().includes(q)
        );
      });
    }

    list.sort((a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0));
    return list;
  }, [chatThreads, ordersList, registeredUsers, listMode, searchQuery]);

  const activeThread = useMemo(() => {
    if (!selectedOrderId) return null;
    const fromThread = threadMap.get(selectedOrderId);
    const fromOrder = (ordersList || []).find((o) => o && o.id === selectedOrderId);
    return enrichThreadWithLiveOrder(fromThread || fromOrder || { orderId: selectedOrderId });
  }, [selectedOrderId, threadMap, ordersList, registeredUsers]);

  const totalUnreadCount = useMemo(
    () => (Array.isArray(chatThreads) ? chatThreads : []).reduce((s, t) => s + (Number(t?.unreadByAdmin) || 0), 0),
    [chatThreads]
  );

  const groupedMessages = useMemo(() => groupMessagesByDate(messages), [messages]);

  const handleSendReply = async (customText = null) => {
    const raw = typeof customText === 'string' ? customText : inputText;
    const text = String(raw || '').trim();
    if (!text || !selectedOrderId || isSending) return;

    setIsSending(true);
    if (typeof customText !== 'string') {
      setInputText('');
    }

    try {
      const orderMeta = activeThread?.liveOrder
        ? buildOrderChatMeta(activeThread.liveOrder)
        : {
            customerName: activeThread?.customerName,
            userEmail: activeThread?.userEmail,
            productName: activeThread?.productName,
            productDuration: activeThread?.productDuration,
            orderStatus: activeThread?.orderStatus,
            orderTotal: activeThread?.orderTotal
          };

      const res = await sendTransactionChatMessage(selectedOrderId, {
        senderRole: 'admin',
        senderName: adminSession?.adminName || adminSession?.username || 'Admin ChaizStore',
        message: text,
        orderMeta
      });

      if (res && res.success && res.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        onRefreshThreads?.();
      } else {
        if (typeof customText !== 'string') setInputText(text);
        onShowToast?.('Gagal mengirim balasan chat ke server localhost.', 'fa-circle-xmark', 'error');
      }
    } finally {
      setIsSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendReply();
    }
  };

  const handleCleanExpired3Days = async () => {
    if (isCleaning) return;
    setIsCleaning(true);
    try {
      const res = await cleanupExpiredChatsInSql(chatSettings.retentionDays || 3);
      if (res && res.success) {
        onRefreshThreads?.();
        if (selectedOrderId) {
          loadSelectedChat(selectedOrderId, { showLoader: false });
        }
        if (res.deletedMessages > 0) {
          onShowToast?.(
            `Berhasil membersihkan ${res.deletedMessages} pesan chat (${res.deletedThreads} percakapan) yang lewat ${res.retentionDays} hari!`,
            'fa-broom text-success',
            'success'
          );
        } else {
          onShowToast?.(
            `Pembersihan selesai: Tidak ada chat yang melewati batas ${res.retentionDays} hari.`,
            'fa-circle-check text-cyan',
            'info'
          );
        }
      } else {
        onShowToast?.('Gagal membersihkan chat lewat 3 hari', 'fa-circle-xmark', 'error');
      }
    } finally {
      setIsCleaning(false);
    }
  };

  const handleToggleAutoClean = async () => {
    if (isUpdatingSettings) return;
    setIsUpdatingSettings(true);
    try {
      const nextVal = !chatSettings.autoCleanEnabled;
      const res = await updateChatSettingsInSql({
        autoCleanEnabled: nextVal,
        retentionDays: chatSettings.retentionDays || 3
      });
      if (res && res.success) {
        onRefreshThreads?.();
        onShowToast?.(
          nextVal
            ? `Auto-bersih chat setiap lewat ${chatSettings.retentionDays || 3} hari DIAKTIFKAN.`
            : 'Auto-bersih chat otomatis dinonaktifkan sementara.',
          'fa-broom',
          nextVal ? 'success' : 'warning'
        );
      }
    } finally {
      setIsUpdatingSettings(false);
    }
  };

  const handleDeleteSingleThread = async () => {
    if (!selectedOrderId) return;
    if (!window.confirm(`Hapus seluruh riwayat chat untuk transaksi #${selectedOrderId}?`)) return;
    const res = await deleteTransactionChatThreadInSql(selectedOrderId);
    if (res && res.success) {
      setMessages([]);
      onSelectOrderId?.(null);
      onRefreshThreads?.();
      onShowToast?.(`Chat transaksi #${selectedOrderId} berhasil dihapus.`, 'fa-trash-can', 'info');
    }
  };

  const quickReplies = [
    'Halo kak, pesanan sedang kami proses ya, mohon ditunggu sebentar 🙏',
    'Pesanan sudah selesai dikirim! Silakan cek detail transaksi kak ✅',
    'Mohon maaf kak, boleh kirim ulang atau konfirmasi bukti pembayarannya?'
  ];

  const activeStatusMeta = activeThread ? getOrderStatusBadgeMeta(activeThread.orderStatus) : null;
  const hasActiveRoom = listMode === 'direct_admin' ? Boolean(selectedDirectId) : Boolean(selectedOrderId);

  return (
    <div className={`tab-pane-content wa-admin-chat-page ${hasActiveRoom ? 'in-mobile-chat' : ''}`}>
      {/* Header Toolbar & Kontrol Pembersihan 3 Hari */}
      <section className="wa-topbar-card">
        <div className="wa-topbar-left">
          <div className="wa-topbar-brand-icon">
            <i className="fa-solid fa-comments"></i>
          </div>
          <div>
            <div className="wa-topbar-title-row">
              <h2>Chat Transaksi Pelanggan</h2>
              <span className={`wa-conn-pill ${isServerOnline ? 'is-online' : 'is-offline'}`}>
                <span className="dot"></span>
                <span>{isServerOnline ? 'Realtime 0ms' : 'SQLite Lokal'}</span>
              </span>
            </div>
            <p>
              Pilih transaksi di kiri untuk membalas pelanggan • Otomatis dibersihkan lewat{' '}
              <strong>{chatSettings.retentionDays || 3} hari</strong>
            </p>
          </div>
        </div>

        <div className="wa-topbar-controls">
          <button
            type="button"
            className={`wa-autoclean-toggle ${chatSettings.autoCleanEnabled ? 'is-on' : 'is-off'}`}
            onClick={handleToggleAutoClean}
            disabled={isUpdatingSettings}
            title="Aktifkan/nonaktifkan pembersihan chat otomatis setiap lewat 3 hari"
          >
            <i className="fa-solid fa-clock-rotate-left"></i>
            <span>
              Auto-Bersih &gt; {chatSettings.retentionDays || 3} Hari:{' '}
              <strong>{chatSettings.autoCleanEnabled ? 'AKTIF' : 'OFF'}</strong>
            </span>
          </button>

          <button
            type="button"
            className="wa-clean-now-btn"
            onClick={handleCleanExpired3Days}
            disabled={isCleaning}
            title="Bersihkan seluruh chat yang sudah melewati 3 hari sekarang"
          >
            <i className={`fa-solid ${isCleaning ? 'fa-spinner fa-spin' : 'fa-broom'}`}></i>
            <span>{isCleaning ? 'Membersihkan...' : 'Bersihkan Chat > 3 Hari'}</span>
            {expiredMessagesCount > 0 && (
              <span className="wa-clean-badge">{expiredMessagesCount}</span>
            )}
          </button>

          <button
            type="button"
            className="wa-refresh-btn"
            onClick={() => {
              onRefreshThreads?.();
              refreshDirectThreads();
              if (selectedOrderId) loadSelectedChat(selectedOrderId, { showLoader: false });
            }}
            title="Segarkan Daftar Chat"
          >
            <i className="fa-solid fa-arrows-rotate"></i>
          </button>
        </div>
      </section>

      {/* Split Panel WhatsApp Web */}
      <section className={`wa-workspace-shell ${hasActiveRoom ? 'has-selection' : ''}`}>
        {/* KOLOM KIRI: DAFTAR CHAT PELANGGAN */}
        <aside className="wa-sidebar">
          <div className="wa-sidebar-header">
            <div className="wa-search-wrap">
              <i className="fa-solid fa-magnifying-glass"></i>
              <input
                type="text"
                placeholder="Cari pelanggan, #TRX-..., atau produk..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="wa-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>

            <div className="wa-filter-pills">
              <button
                type="button"
                className={`wa-filter-pill ${listMode === 'chats' ? 'active' : ''}`}
                onClick={() => {
                  setListMode('chats');
                  setSelectedDirectId(null);
                }}
              >
                <span>Semua Chat</span>
                {chatThreads.length > 0 && <span className="pill-num">{chatThreads.length}</span>}
              </button>
              <button
                type="button"
                className={`wa-filter-pill ${listMode === 'unread' ? 'active' : ''}`}
                onClick={() => {
                  setListMode('unread');
                  setSelectedDirectId(null);
                }}
              >
                <span>Belum Dibaca</span>
                {totalUnreadCount > 0 && <span className="pill-num is-unread">{totalUnreadCount}</span>}
              </button>
              <button
                type="button"
                className={`wa-filter-pill ${listMode === 'all_orders' ? 'active' : ''}`}
                onClick={() => {
                  setListMode('all_orders');
                  setSelectedDirectId(null);
                }}
                title="Tampilkan seluruh pesanan transaksi untuk memulai chat baru"
              >
                <span>+ Semua Order</span>
              </button>
              <button
                type="button"
                className={`wa-filter-pill ${listMode === 'direct_admin' ? 'active' : ''}`}
                onClick={() => {
                  setListMode('direct_admin');
                  onSelectOrderId?.(null);
                  refreshDirectThreads();
                }}
                title="Pesan masuk langsung ke kontak Developer Admin dari halaman ChatMe (/chat)"
              >
                <span>ChatMe Direct</span>
                {directTotalUnread > 0 && <span className="pill-num is-unread">{directTotalUnread}</span>}
              </button>
            </div>
          </div>

          <div className="wa-threads-list">
            {listMode === 'direct_admin' ? (
              filteredDirectThreads.length === 0 ? (
                <div className="wa-sidebar-empty">
                  <i className="fa-solid fa-user-shield"></i>
                  <strong>{searchQuery ? 'Kontak tidak ditemukan' : 'Belum ada pesan ke Developer Admin'}</strong>
                  <p>Pesan dari pelanggan atau seller ke kontak Developer Admin di halaman /chat akan muncul di sini.</p>
                </div>
              ) : (
                filteredDirectThreads.map((dt) => {
                  const isSel = selectedDirectId === dt.threadId;
                  const hasU = Number(dt.unreadByAdmin) > 0;
                  return (
                    <button
                      key={dt.threadId}
                      type="button"
                      className={`wa-thread-item ${isSel ? 'active' : ''} ${hasU ? 'has-unread' : ''}`}
                      onClick={() => setSelectedDirectId(dt.threadId)}
                    >
                      <div className="wa-thread-avatar">
                        <span>{(dt.customerUsernameLabel || '@').replace(/^@+/, '').charAt(0).toUpperCase() || 'U'}</span>
                      </div>
                      <div className="wa-thread-body">
                        <div className="wa-thread-top">
                          <strong className="wa-thread-name">{dt.customerUsernameLabel || dt.customerDisplayName}</strong>
                          <span className={`wa-thread-time ${hasU ? 'is-unread' : ''}`}>
                            {dt.lastMessageAt ? formatChatListTimestamp(dt.lastMessageAt) : ''}
                          </span>
                        </div>
                        <div className="wa-thread-order-row">
                          <span className="wa-thread-oid">Developer Admin</span>
                          <span className="wa-thread-prod">{dt.customerEmail || '-'}</span>
                        </div>
                        <div className="wa-thread-bottom">
                          <p className="wa-thread-preview">{dt.lastMessage || 'Percakapan ChatMe Direct'}</p>
                          {hasU && <span className="wa-unread-badge">{dt.unreadByAdmin}</span>}
                        </div>
                      </div>
                    </button>
                  );
                })
              )
            ) : sidebarItems.length === 0 ? (
              <div className="wa-sidebar-empty">
                <i className="fa-regular fa-comments"></i>
                <strong>
                  {listMode === 'unread'
                    ? 'Tidak ada pesan belum dibaca'
                    : searchQuery
                    ? 'Chat tidak ditemukan'
                    : 'Belum ada chat masuk'}
                </strong>
                <p>
                  {listMode === 'chats' && !searchQuery
                    ? 'Saat pelanggan mengirim chat dari halaman Transaksi, percakapan akan muncul di sini dengan notif angka ala WhatsApp.'
                    : 'Coba ubah kata kunci pencarian atau pilih tab "+ Semua Order".'}
                </p>
                {listMode !== 'all_orders' && (
                  <button
                    type="button"
                    className="wa-switch-orders-btn"
                    onClick={() => setListMode('all_orders')}
                  >
                    <i className="fa-solid fa-plus"></i> Pilih dari Daftar Transaksi
                  </button>
                )}
              </div>
            ) : (
              sidebarItems.map((item) => {
                const isSelected = selectedOrderId === item.orderId;
                const hasUnread = item.unreadByAdmin > 0;
                const initial = (item.customerName || 'P').trim().charAt(0).toUpperCase();
                const statusMeta = getOrderStatusBadgeMeta(item.orderStatus);

                return (
                  <button
                    key={item.orderId}
                    type="button"
                    className={`wa-thread-item ${isSelected ? 'active' : ''} ${hasUnread ? 'has-unread' : ''}`}
                    onClick={() => onSelectOrderId?.(item.orderId)}
                  >
                    <div className="wa-thread-avatar">
                      {item.customerPicture ? (
                        <img src={item.customerPicture} alt={item.customerName} referrerPolicy="no-referrer" />
                      ) : (
                        <span>{initial}</span>
                      )}
                      {item.isOnline && <span className="wa-avatar-online-dot" title="Sedang Online"></span>}
                    </div>

                    <div className="wa-thread-body">
                      <div className="wa-thread-top">
                        <strong className="wa-thread-name">{item.customerName}</strong>
                        <span className={`wa-thread-time ${hasUnread ? 'is-unread' : ''}`}>
                          {formatChatListTimestamp(item.lastMessageAt || item.lastMessageAtMs)}
                        </span>
                      </div>

                      <div className="wa-thread-order-row">
                        <span className="wa-thread-oid">#{item.orderId}</span>
                        <span className={`wa-thread-status is-${statusMeta.tone}`}>{statusMeta.label}</span>
                        <span className="wa-thread-prod">{item.productName}</span>
                      </div>

                      <div className="wa-thread-bottom">
                        <p className="wa-thread-preview">
                          {item.lastMessage ? (
                            <>
                              {item.lastSenderRole === 'admin' && (
                                <i
                                  className={`fa-solid ${
                                    item.lastMessageReadByCustomer ? 'fa-check-double is-read' : 'fa-check-double'
                                  } wa-preview-check`}
                                ></i>
                              )}
                              <span>{item.lastMessage}</span>
                            </>
                          ) : (
                            <span className="italic-empty">Klik untuk mulai chat pesanan ini...</span>
                          )}
                        </p>

                        {hasUnread && (
                          <span
                            className="wa-unread-badge"
                            title={`${item.unreadByAdmin} pesan belum dibaca`}
                          >
                            {item.unreadByAdmin > 99 ? '99+' : item.unreadByAdmin}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* KOLOM KANAN: KOSONG SAAT BELUM DIPILIH / HALAMAN CHAT SAAT DIPILIH */}
        <main className="wa-stage">
          {listMode === 'direct_admin' ? (
            !selectedDirectId || !activeDirectThread ? (
              <div className="wa-empty-stage">
                <div className="wa-empty-emblem">
                  <img
                    src="/chaizz.png"
                    alt="Developer Admin ChaizStore"
                    style={{ width: '48px', height: '48px', borderRadius: '12px', objectFit: 'cover' }}
                  />
                </div>
                <h3>ChatMe Direct • Developer Admin</h3>
                <p>Pilih pelanggan atau seller di sebelah kiri untuk membalas pesan yang masuk ke kontak Developer Admin (/chat).</p>
              </div>
            ) : (
              <div className="wa-active-chat">
                <div className="wa-stage-header">
                  <div className="wa-stage-header-left">
                    <button
                      type="button"
                      className="wa-mobile-back-btn"
                      onClick={() => setSelectedDirectId(null)}
                      title="Kembali ke Daftar ChatMe Direct"
                      aria-label="Kembali ke Daftar ChatMe Direct"
                    >
                      <i className="fa-solid fa-arrow-left"></i>
                    </button>
                    <div className="wa-stage-avatar">
                      <span>{(activeDirectThread.customerUsernameLabel || 'U').replace(/^@+/, '').charAt(0).toUpperCase()}</span>
                    </div>
                    <div className="wa-stage-user-info">
                      <div className="wa-stage-name-row">
                        <strong>{activeDirectThread.customerUsernameLabel}</strong>
                        <span className="wa-stage-oid">Developer Admin</span>
                      </div>
                      <small>
                        {activeDirectThread.customerDisplayName} • {activeDirectThread.customerEmail || '-'} • Via ChatMe (/chat)
                      </small>
                    </div>
                  </div>
                </div>

                <div className="wa-messages-canvas">
                  <div className="wa-retention-notice">
                    <i className="fa-solid fa-user-shield"></i>
                    <span>
                      Pesan langsung dari <strong>{activeDirectThread.customerUsernameLabel}</strong> ke kontak <strong>Developer Admin</strong> di ChatMe.
                    </span>
                  </div>

                  {directMessages.length === 0 ? (
                    <div className="wa-messages-empty-thread">
                      <i className="fa-regular fa-comment-dots"></i>
                      <strong>Belum ada pesan</strong>
                      <p>Kirim balasan ke {activeDirectThread.customerUsernameLabel} di bawah ini.</p>
                    </div>
                  ) : (
                    <div className="wa-messages-list">
                      {groupedDirectMessages.map((item) => {
                        if (item.type === 'date') {
                          return (
                            <div key={item.key} className="wa-date-pill">
                              <span>{item.label}</span>
                            </div>
                          );
                        }
                        const msg = item.data;
                        const isAdminMsg = msg.senderRole === 'admin';
                        return (
                          <div key={item.key} className={`wa-msg-row ${isAdminMsg ? 'is-out' : 'is-in'}`}>
                            <div className={`wa-msg-bubble ${isAdminMsg ? 'bubble-out' : 'bubble-in'}`}>
                              {!isAdminMsg && (
                                <span className="wa-msg-sender">{activeDirectThread.customerUsernameLabel}</span>
                              )}
                              <p className="wa-msg-text">{msg.message}</p>
                              <div className="wa-msg-meta">
                                <span className="wa-msg-time">{formatChatTimeHHMM(msg.createdAt || msg.createdAtMs)}</span>
                                {isAdminMsg && (
                                  <span
                                    className={`wa-msg-check ${msg.isRead ? 'is-read' : ''}`}
                                    title={msg.isRead ? 'Dibaca' : 'Terkirim'}
                                  >
                                    <i className="fa-solid fa-check-double"></i>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div ref={directEndRef} />
                    </div>
                  )}
                </div>

                <div className="wa-composer-wrap">
                  <form className="wa-composer-bar" onSubmit={handleSendDirectReply}>
                    <textarea
                      rows={1}
                      placeholder={`Balas ${activeDirectThread.customerUsernameLabel}...`}
                      value={directInput}
                      onChange={(e) => setDirectInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendDirectReply();
                        }
                      }}
                      disabled={isSendingDirect}
                    />
                    <button
                      type="submit"
                      className="wa-send-btn"
                      disabled={isSendingDirect || !directInput.trim()}
                      title="Kirim Balasan"
                    >
                      <i className={`fa-solid ${isSendingDirect ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
                    </button>
                  </form>
                </div>
              </div>
            )
          ) : !selectedOrderId || !activeThread ? (
            <div className="wa-empty-stage">
              <div className="wa-empty-emblem">
                <i className="fa-solid fa-comments"></i>
              </div>
              <h3>ChaizStore Live Chat</h3>
              <p>
                Pilih transaksi pelanggan di sebelah kiri untuk membuka percakapan dan membalas pesan secara realtime.
              </p>
              <div className="wa-empty-hints">
                <span>
                  <i className="fa-solid fa-bell"></i> Notifikasi angka otomatis muncul saat pelanggan chat
                </span>
                <span>
                  <i className="fa-solid fa-broom"></i> Chat yang lewat {chatSettings.retentionDays || 3} hari dibersihkan otomatis
                </span>
              </div>
            </div>
          ) : (
            <div className="wa-active-chat">
              {/* Chat Header */}
              <div className="wa-stage-header">
                <div className="wa-stage-header-left">
                  <button
                    type="button"
                    className="wa-mobile-back-btn"
                    onClick={() => onSelectOrderId?.(null)}
                    title="Kembali ke Daftar Chat"
                    aria-label="Kembali ke Daftar Chat"
                  >
                    <i className="fa-solid fa-arrow-left"></i>
                  </button>

                  <div className="wa-stage-avatar">
                    {activeThread.customerPicture ? (
                      <img
                        src={activeThread.customerPicture}
                        alt={activeThread.customerName}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span>{(activeThread.customerName || 'P').trim().charAt(0).toUpperCase()}</span>
                    )}
                    {activeThread.isOnline && <span className="wa-avatar-online-dot"></span>}
                  </div>

                  <div className="wa-stage-user-info">
                    <div className="wa-stage-name-row">
                      <strong>{activeThread.customerName}</strong>
                      <span className="wa-stage-oid">#{activeThread.orderId}</span>
                      {activeStatusMeta && (
                        <span className={`wa-thread-status is-${activeStatusMeta.tone}`}>
                          <i className={`fa-solid ${activeStatusMeta.icon}`}></i> {activeStatusMeta.label}
                        </span>
                      )}
                    </div>
                    <small>
                      {activeThread.isOnline ? (
                        <span className="text-online">● Online</span>
                      ) : (
                        <span>Offline</span>
                      )}{' '}
                      • {activeThread.productName} ({activeThread.productDuration}) •{' '}
                      <strong>{formatRupiah(activeThread.orderTotal)}</strong>
                    </small>
                  </div>
                </div>

                <div className="wa-stage-header-actions">
                  {activeThread.liveOrder && onOpenOrderFulfill && (
                    <button
                      type="button"
                      className="wa-header-action-btn is-primary"
                      onClick={() => onOpenOrderFulfill(activeThread.liveOrder)}
                      title="Proses pesanan / kirim akun ke pelanggan"
                    >
                      <i className="fa-solid fa-paper-plane"></i>
                      <span>Proses Pesanan</span>
                    </button>
                  )}

                  {messages.length > 0 && (
                    <button
                      type="button"
                      className="wa-header-action-btn is-danger"
                      onClick={handleDeleteSingleThread}
                      title="Hapus seluruh chat untuk transaksi ini"
                    >
                      <i className="fa-solid fa-trash-can"></i>
                      <span className="hide-sm">Hapus Chat</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Context Bar */}
              <div className="wa-stage-context-bar">
                <div className="ctx-items">
                  {activeThread.userEmail && activeThread.userEmail !== '-' && (
                    <span>
                      <i className="fa-regular fa-envelope"></i> {activeThread.userEmail}
                    </span>
                  )}
                  {activeThread.customerPhone && activeThread.customerPhone !== '-' && (
                    <span>
                      <i className="fa-brands fa-whatsapp text-success"></i> {activeThread.customerPhone}
                    </span>
                  )}
                  {activeThread.customerUsername && activeThread.customerUsername !== '-' && (
                    <span>
                      <i className="fa-solid fa-at"></i> {activeThread.customerUsername}
                    </span>
                  )}
                </div>
                <span className="ctx-retention-note">
                  <i className="fa-solid fa-broom"></i> Auto-bersih &gt; {chatSettings.retentionDays || 3} hari
                </span>
              </div>

              {/* Messages Canvas */}
              <div className="wa-messages-canvas">
                <div className="wa-retention-notice">
                  <i className="fa-solid fa-shield-halved"></i>
                  <span>
                    Percakapan transaksi <strong>#{activeThread.orderId}</strong>. Chat yang melewati{' '}
                    <strong>{chatSettings.retentionDays || 3} hari</strong> dibersihkan otomatis agar ringan &amp; rapi.
                  </span>
                </div>

                {isLoadingMsgs ? (
                  <div className="wa-messages-loading">
                    <i className="fa-solid fa-spinner fa-spin"></i>
                    <span>Memuat percakapan...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="wa-messages-empty-thread">
                    <i className="fa-regular fa-comment-dots"></i>
                    <strong>Belum ada pesan di transaksi #{activeThread.orderId}</strong>
                    <p>Anda dapat mengirim pesan pembuka atau panduan kepada pelanggan di bawah ini.</p>
                  </div>
                ) : (
                  <div className="wa-messages-list">
                    {groupedMessages.map((item) => {
                      if (item.type === 'date') {
                        return (
                          <div key={item.key} className="wa-date-pill">
                            <span>{item.label}</span>
                          </div>
                        );
                      }

                      const msg = item.data;
                      const isAdmin = msg.senderRole === 'admin';
                      return (
                        <div key={item.key} className={`wa-msg-row ${isAdmin ? 'is-out' : 'is-in'}`}>
                          <div className={`wa-msg-bubble ${isAdmin ? 'bubble-out' : 'bubble-in'}`}>
                            {!isAdmin && (
                              <span className="wa-msg-sender">{msg.senderName || activeThread.customerName}</span>
                            )}
                            <p className="wa-msg-text">{msg.message}</p>
                            <div className="wa-msg-meta">
                              <span className="wa-msg-time">
                                {formatChatTimeHHMM(msg.createdAt || msg.createdAtMs)}
                              </span>
                              {isAdmin && (
                                <span
                                  className={`wa-msg-check ${msg.isReadByCustomer ? 'is-read' : ''}`}
                                  title={msg.isReadByCustomer ? 'Dibaca pelanggan' : 'Terkirim ke pelanggan'}
                                >
                                  <i className="fa-solid fa-check-double"></i>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              {/* Quick Replies & Composer */}
              <div className="wa-composer-wrap">
                <div className="wa-quick-replies">
                  {quickReplies.map((qr, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="wa-quick-reply-chip"
                      onClick={() => handleSendReply(qr)}
                      disabled={isSending}
                    >
                      <i className="fa-solid fa-bolt"></i>
                      <span>{qr}</span>
                    </button>
                  ))}
                </div>

                <div className="wa-composer-bar">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    placeholder={`Balas ${activeThread.customerName}...`}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={isSending}
                  />
                  <button
                    type="button"
                    className="wa-send-btn"
                    onClick={() => handleSendReply()}
                    disabled={!inputText.trim() || isSending}
                    title="Kirim Balasan"
                    aria-label="Kirim Balasan"
                  >
                    <i className={`fa-solid ${isSending ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </section>
    </div>
  );
}
