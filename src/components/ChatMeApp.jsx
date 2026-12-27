import React, { useEffect, useMemo, useRef, useState } from 'react';
import LoginGateModal from './LoginGateModal';
import ForgotPasswordModal from './ForgotPasswordModal';
import ToastContainer from './ToastContainer';
import SellerIncomingOrdersPanel from './SellerIncomingOrdersPanel';
import {
  buildCustomerSellerThreadId,
  buildDevAdminThreadId,
  formatCustomerUsernameDisplay,
  getActiveApprovedSellerStore,
  loadLocalCsChatHistory,
  saveLocalCsChatHistory
} from '../utils/directChats';
import {
  fetchSellerIncomingOrdersMerged,
  getAllStoresLocal,
  getSellerPortalUrl,
  getSellerProducts,
  isValidPhotoUrl,
  listenToSellerUpdates,
  syncSellerStoresFromCloud
} from '../utils/sellerStores';
import {
  fetchDirectChatMessagesFromSql,
  fetchDirectChatThreadsFromSql,
  markDirectChatReadInSql,
  openDirectChatThreadInSql,
  sendDirectChatMessageInSql,
  syncUserToSql
} from '../utils/sqlApi';
import { getUniqueUserId, isUserBanned, recordUserLogin } from '../utils/userTracker';
import {
  subscribeDirectChatInboxSocket,
  subscribeDirectChatSocket,
  subscribeSellerOrdersSocket,
  subscribeUserSocket
} from '../utils/socketClient';
import { formatChatListTimestamp, formatChatTimeHHMM, groupMessagesByDate } from '../utils/transactionChats';
import { formatCsMarkdown } from '../utils/format';
import { playUserNoticeSound } from '../utils/audioNotification';
import { listenToFirebase } from '../utils/firebase';
import { CS_GEMINI_CONFIG } from '../data/config';
import { getDatabaseProducts } from '../utils/productDatabase';
import { buildSmartCsLocalReply } from '../utils/csSmartReply';

const DEFAULT_CS_GREETING = {
  id: 'cs_welcome',
  senderRole: 'cs_ai',
  message:
    'Halo! 👋 Selamat datang di **ChaizStore ChatMe**.\n\nAku **CS Chaiz** (Asisten AI 24/7). Kamu bisa tanya seputar akun premium, harga produk, garansi, atau cara order langsung di sini. Kalau butuh bicara langsung dengan Admin manusia, pilih kontak **Developer Admin** di sebelah kiri ya!',
  createdAt: new Date().toISOString(),
  createdAtMs: Date.now()
};

/**
 * Halaman Domain Khusus Chatting (/chat • chat.html) Bergaya WhatsApp
 * Daftar Kontak:
 *  1. CS Chaiz (Utama • AI 24/7)
 *  2. Developer Admin (Langsung ke Admin Panel ChatMe Direct)
 *  3. Kontak Customer / Toko Seller (Muncul otomatis hanya setelah ada chat; kosong jika belum ada)
 *     - Seller melihat Customer sebagai @username
 *     - Customer melihat Seller sebagai Nama Toko
 */
export default function ChatMeApp() {
  const [authUser, setAuthUser] = useState(() => {
    try {
      const raw = localStorage.getItem('chaiz_auth_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('chaiz_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [sellerStore, setSellerStore] = useState(() => getActiveApprovedSellerStore(authUser));
  const isSeller = Boolean(sellerStore);

  // Khusus Seller: Pesanan Masuk Toko (persis fitur Pesanan Masuk Admin)
  const [sellerOrders, setSellerOrders] = useState([]);
  const [sellerProducts, setSellerProducts] = useState([]);
  const [isLoadingSellerOrders, setIsLoadingSellerOrders] = useState(false);

  const [threads, setThreads] = useState([]);
  const [draftThread, setDraftThread] = useState(null);
  const [selectedKey, setSelectedKey] = useState(''); // '' | 'cs_chaiz' | 'dev_admin' | 'seller_orders' | threadId
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileInboxTab, setMobileInboxTab] = useState('all'); // 'all' | 'unread' | 'peers' | 'support'

  // Pesan ruangan aktif (Developer Admin / Customer <-> Seller)
  const [roomMessages, setRoomMessages] = useState([]);
  const [isLoadingRoom, setIsLoadingRoom] = useState(false);

  // Pesan CS Chaiz AI (selalu aktif walau tamu)
  const [csMessages, setCsMessages] = useState(() => loadLocalCsChatHistory(authUser) || [DEFAULT_CS_GREETING]);
  const [isCsTyping, setIsCsTyping] = useState(false);

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [securityAlert, setSecurityAlert] = useState('');
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [forgotPasswordIntent, setForgotPasswordIntent] = useState(null);
  const [pendingSelectAfterLogin, setPendingSelectAfterLogin] = useState(null);
  const [toasts, setToasts] = useState([]);

  const messagesContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('chaiz_theme', theme);
    } catch {}
  }, [theme]);

  const showToast = (message, icon = 'fa-circle-check') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, icon }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  // Sinkron status seller & produk toko
  useEffect(() => {
    const syncStore = () => {
      const activeStore = getActiveApprovedSellerStore(authUser);
      setSellerStore(activeStore);
      if (activeStore?.id || authUser?.id) {
        setSellerProducts(getSellerProducts(activeStore?.id || authUser.id));
      } else {
        setSellerProducts([]);
      }
    };
    syncStore();
    if (authUser) {
      syncSellerStoresFromCloud().then(syncStore).catch(() => {});
    }
    const unsub = listenToSellerUpdates(syncStore);
    return () => unsub?.();
  }, [authUser?.id, authUser?.email]);

  const refreshSellerOrders = (showLoader = false) => {
    if (!sellerStore?.id) {
      setSellerOrders([]);
      return;
    }
    if (showLoader) setIsLoadingSellerOrders(true);
    fetchSellerIncomingOrdersMerged(sellerStore.id, sellerStore.storeName || '')
      .then((list) => {
        if (Array.isArray(list)) setSellerOrders(list);
      })
      .finally(() => {
        if (showLoader) setIsLoadingSellerOrders(false);
      });
  };

  useEffect(() => {
    if (!isSeller || !sellerStore?.id) {
      setSellerOrders([]);
      if (selectedKey === 'seller_orders') setSelectedKey('');
      return undefined;
    }
    refreshSellerOrders(true);

    const isOrderForMyStore = (trx) => {
      if (!trx) return false;
      const myIds = new Set(
        [sellerStore.id, sellerStore.userId, authUser?.id].filter(Boolean).map((x) => String(x).trim())
      );
      const myName = String(sellerStore.storeName || '').trim().toLowerCase();
      return (
        (trx.sellerId && myIds.has(String(trx.sellerId).trim())) ||
        (myName && String(trx.sellerStoreName || '').trim().toLowerCase() === myName)
      );
    };

    const handleIncomingOrder = (newTrx) => {
      if (!newTrx?.id || !isOrderForMyStore(newTrx)) return;
      setSellerOrders((prev) => {
        if (prev.some((o) => o && o.id === newTrx.id)) return prev;
        playUserNoticeSound();
        showToast(`🔔 Pesanan masuk baru #${newTrx.id}: ${newTrx.productName}!`, 'fa-bell text-warning');
        return [newTrx, ...prev];
      });
    };

    const unsubSellerOrders = subscribeSellerOrdersSocket({
      onOrderIncoming: handleIncomingOrder,
      onOrderUpdated: (updated) => {
        if (!updated?.id) return;
        setSellerOrders((prev) =>
          prev.some((o) => o && o.id === updated.id)
            ? prev.map((o) => (o && o.id === updated.id ? updated : o))
            : prev
        );
      },
      onProductUpdated: () => {
        setSellerProducts(getSellerProducts(sellerStore.id));
      }
    });

    const handleCustomTrx = (e) => {
      const type = e?.detail?.type;
      const newTrx = e?.detail?.data?.newTrx || e?.detail?.newTrx;
      if (type === 'NEW_TRANSACTION' && newTrx) {
        handleIncomingOrder(newTrx);
      } else {
        refreshSellerOrders(false);
      }
    };
    window.addEventListener('chaiz_trx_updated', handleCustomTrx);

    const handleStorage = (e) => {
      if (e?.key === 'chaiz_transactions') refreshSellerOrders(false);
    };
    window.addEventListener('storage', handleStorage);

    let bc = null;
    try {
      if ('BroadcastChannel' in window) {
        bc = new BroadcastChannel('chaiz_admin_sync');
        bc.onmessage = (ev) => {
          const type = ev.data?.type;
          if (type === 'NEW_TRANSACTION') {
            const newTrx = ev.data?.data?.newTrx || ev.data?.newTrx;
            if (newTrx) handleIncomingOrder(newTrx);
            else refreshSellerOrders(false);
          } else if (type === 'TRANSACTION_FULFILLED' || type === 'TRANSACTION_REJECTED' || type === 'TRANSACTION_RATED') {
            refreshSellerOrders(false);
          }
        };
      }
    } catch {}

    const unsubFirebaseTrx = listenToFirebase('transactions', (cloudData) => {
      if (!cloudData || typeof cloudData !== 'object') return;
      const arr = (Array.isArray(cloudData) ? cloudData : Object.values(cloudData))
        .filter((t) => t && t.id && isOrderForMyStore(t))
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setSellerOrders((prev) => {
        if (prev.length > 0) {
          const prevIds = new Set(prev.map((p) => p?.id).filter(Boolean));
          const brandNew = arr.find((o) => !prevIds.has(o.id) && o.status === 'processing');
          if (brandNew) {
            playUserNoticeSound();
            showToast(`🔔 Pesanan masuk baru #${brandNew.id}: ${brandNew.productName}!`, 'fa-bell text-warning');
          }
        }
        return arr;
      });
    });

    return () => {
      unsubSellerOrders?.();
      unsubFirebaseTrx?.();
      window.removeEventListener('chaiz_trx_updated', handleCustomTrx);
      window.removeEventListener('storage', handleStorage);
      if (bc) bc.close();
    };
  }, [isSeller, sellerStore?.id, sellerStore?.userId, sellerStore?.storeName, authUser?.id]);

  // Reload riwayat CS AI ketika user berganti
  useEffect(() => {
    setCsMessages(loadLocalCsChatHistory(authUser) || [DEFAULT_CS_GREETING]);
  }, [authUser?.id]);

  // Daftarkan socket user private room agar pesan masuk realtime tanpa refresh
  useEffect(() => {
    if (!authUser) return undefined;
    const unsubUser = subscribeUserSocket({
      userKey: authUser.id,
      userId: authUser.id,
      email: authUser.email,
      username: authUser.username
    });
    return () => unsubUser?.();
  }, [authUser?.id, authUser?.email, authUser?.username]);

  const refreshThreads = () => {
    if (!authUser?.id && !authUser?.email) {
      setThreads([]);
      return;
    }
    fetchDirectChatThreadsFromSql({
      userId: authUser?.id || '',
      email: authUser?.email || '',
      sellerId: sellerStore?.id || ''
    })
      .then((res) => {
        if (res && Array.isArray(res.threads)) {
          setThreads(res.threads);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshThreads();
    if (!authUser) return undefined;
    const unsubInbox = subscribeDirectChatInboxSocket({
      onMessage: (payload) => {
        refreshThreads();
        if (payload?.message && payload.threadId !== selectedKey) {
          const senderId = String(payload.message.senderId || '');
          if (senderId && senderId !== String(authUser.id)) {
            playUserNoticeSound();
          }
        }
      },
      onRead: () => refreshThreads()
    });
    return () => unsubInbox?.();
  }, [authUser?.id, authUser?.email, sellerStore?.id, selectedKey]);

  // Baca parameter query URL (?to=cs|dev, ?seller=..., ?buyer=..., ?store=..., ?username=..., ?product=..., ?order=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const toParam = (params.get('to') || '').toLowerCase();
    const targetSellerId = params.get('seller') || '';
    const targetStoreName = params.get('store') || 'Toko Seller';
    const targetBuyerId = params.get('buyer') || '';
    const targetBuyerUsername = params.get('username') || '';
    const targetProduct = params.get('product') || '';
    const targetOrder = params.get('order') || '';

    if (toParam === 'cs') {
      setSelectedKey('cs_chaiz');
      return;
    }
    if (toParam === 'orders' && isSeller) {
      setSelectedKey('seller_orders');
      return;
    }
    if (toParam === 'dev' || toParam === 'admin') {
      if (!authUser) {
        setPendingSelectAfterLogin('dev_admin');
        setIsLoginOpen(true);
      } else {
        setSelectedKey('dev_admin');
      }
      return;
    }
    if (targetSellerId) {
      if (!authUser) {
        setPendingSelectAfterLogin(`seller:${targetSellerId}`);
        setIsLoginOpen(true);
        return;
      }
      const tid = buildCustomerSellerThreadId(authUser.id, targetSellerId);
      setDraftThread({
        threadId: tid,
        threadType: 'customer_seller',
        viewerRole: 'customer',
        customerId: authUser.id,
        customerUsername: authUser.username || '',
        customerUsernameLabel: formatCustomerUsernameDisplay(authUser.username, authUser.name),
        sellerId: targetSellerId,
        sellerStoreName: targetStoreName,
        lastProductName: targetProduct,
        lastOrderId: targetOrder,
        lastMessageAtMs: 0,
        peerUnreadCount: 0
      });
      setSelectedKey(tid);
      if (targetProduct) {
        setInputText(`Halo ${targetStoreName}, saya ingin bertanya tentang produk "${targetProduct}".`);
      }
      openDirectChatThreadInSql({
        threadId: tid,
        threadType: 'customer_seller',
        customerId: authUser.id,
        sellerId: targetSellerId,
        orderId: targetOrder,
        productName: targetProduct,
        customerHint: { name: authUser.name, username: authUser.username, email: authUser.email, picture: authUser.picture },
        sellerHint: { storeName: targetStoreName }
      }).catch(() => {});
      return;
    }
    if (targetBuyerId) {
      if (!authUser) {
        setIsLoginOpen(true);
        return;
      }
      const mySid = sellerStore?.id || authUser.id;
      const tid = buildCustomerSellerThreadId(targetBuyerId, mySid);
      const safeUname = formatCustomerUsernameDisplay(targetBuyerUsername);
      setDraftThread({
        threadId: tid,
        threadType: 'customer_seller',
        viewerRole: 'seller',
        customerId: targetBuyerId,
        customerUsername: targetBuyerUsername,
        customerUsernameLabel: safeUname,
        sellerId: mySid,
        sellerStoreName: sellerStore?.storeName || 'Toko Saya',
        lastProductName: targetProduct,
        lastOrderId: targetOrder,
        lastMessageAtMs: 0,
        peerUnreadCount: 0
      });
      setSelectedKey(tid);
      if (targetOrder) {
        setInputText(`Halo ${safeUname}, terkait pesanan #${targetOrder} (${targetProduct || 'produk'}) ada yang bisa dibantu?`);
      }
      openDirectChatThreadInSql({
        threadId: tid,
        threadType: 'customer_seller',
        customerId: targetBuyerId,
        sellerId: mySid,
        orderId: targetOrder,
        productName: targetProduct,
        customerHint: { username: targetBuyerUsername },
        sellerHint: { storeName: sellerStore?.storeName || 'Toko Saya' }
      }).catch(() => {});
    }
  }, [authUser?.id, sellerStore?.id]);

  // Thread objek aktif (selain CS Chaiz AI)
  const devThreadObj = useMemo(
    () => threads.find((t) => t.threadType === 'dev_admin') || null,
    [threads]
  );

  // Hanya tampilkan kontak Customer/Seller yang SUDAH punya pesan (lastMessageAtMs > 0), atau draft sementara jika baru dibuka via link
  const peerThreads = useMemo(() => {
    const activePeers = threads.filter((t) => t.threadType === 'customer_seller' && t.lastMessageAtMs > 0);
    if (
      draftThread &&
      draftThread.threadType === 'customer_seller' &&
      !activePeers.some((t) => t.threadId === draftThread.threadId) &&
      selectedKey === draftThread.threadId
    ) {
      return [draftThread, ...activePeers];
    }
    return activePeers;
  }, [threads, draftThread, selectedKey]);

  const filteredPeers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return peerThreads;
    return peerThreads.filter((t) => {
      const displayName =
        t.viewerRole === 'seller' ? t.customerUsernameLabel : t.sellerStoreName;
      return (
        String(displayName || '').toLowerCase().includes(q) ||
        String(t.lastMessage || '').toLowerCase().includes(q) ||
        String(t.lastProductName || '').toLowerCase().includes(q)
      );
    });
  }, [peerThreads, searchQuery]);

  const activeThreadId = useMemo(() => {
    if (selectedKey === 'dev_admin') return authUser?.id ? buildDevAdminThreadId(authUser.id) : '';
    if (!selectedKey || selectedKey === 'cs_chaiz' || selectedKey === 'seller_orders') return '';
    return selectedKey;
  }, [selectedKey, authUser?.id]);

  const activeThreadMeta = useMemo(() => {
    if (selectedKey === 'dev_admin') return devThreadObj;
    if (!selectedKey || selectedKey === 'cs_chaiz' || selectedKey === 'seller_orders') return null;
    return (
      threads.find((t) => t.threadId === selectedKey) ||
      (draftThread?.threadId === selectedKey ? draftThread : null)
    );
  }, [selectedKey, devThreadObj, threads, draftThread]);

  // Muat pesan & subscribe socket saat membuka ruangan Developer Admin / Customer-Seller
  useEffect(() => {
    if (!activeThreadId || !authUser) {
      setRoomMessages([]);
      return undefined;
    }

    const readerRole =
      selectedKey === 'dev_admin'
        ? 'customer'
        : activeThreadMeta?.viewerRole === 'seller'
        ? 'seller'
        : 'customer';

    setIsLoadingRoom(true);
    fetchDirectChatMessagesFromSql(activeThreadId)
      .then((res) => {
        if (res && Array.isArray(res.messages)) {
          setRoomMessages(res.messages);
          markDirectChatReadInSql(activeThreadId, readerRole)
            .then(() => refreshThreads())
            .catch(() => {});
        }
      })
      .finally(() => setIsLoadingRoom(false));

    const unsubRoom = subscribeDirectChatSocket(activeThreadId, {
      onMessage: (payload) => {
        const msg = payload?.message;
        if (!msg) return;
        setRoomMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.senderRole !== readerRole) {
          markDirectChatReadInSql(activeThreadId, readerRole).then(refreshThreads).catch(() => {});
        }
      },
      onRead: (payload) => {
        if (payload?.readerRole && payload.readerRole !== readerRole) {
          setRoomMessages((prev) => prev.map((m) => (m.senderRole === readerRole ? { ...m, isRead: true } : m)));
        }
      },
      onSecurityDeleted: (payload) => {
        if (Array.isArray(payload?.deletedIds) && payload.deletedIds.length > 0) {
          const delSet = new Set(payload.deletedIds);
          setRoomMessages((prev) => prev.filter((m) => !delSet.has(m.id)));
          refreshThreads();
        }
      }
    });

    setSecurityAlert('');
    if (typeof window !== 'undefined' && window.innerWidth > 768) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
    return () => unsubRoom?.();
  }, [activeThreadId, authUser?.id, selectedKey]);

  // Auto-scroll ke pesan terbaru di dalam kontainer pesan saja (tanpa menggeser header)
  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [roomMessages, csMessages, isCsTyping, selectedKey]);

  const handleSelectContact = (key) => {
    if (key === 'cs_chaiz') {
      setSelectedKey('cs_chaiz');
      return;
    }
    if (key === 'seller_orders') {
      if (!isSeller) return;
      setSelectedKey('seller_orders');
      refreshSellerOrders(true);
      return;
    }
    if (!authUser) {
      setPendingSelectAfterLogin(key);
      setIsLoginOpen(true);
      showToast('Silakan masuk akun terlebih dahulu untuk chat langsung!', 'fa-right-to-bracket text-warning');
      return;
    }
    setSelectedKey(key);
  };

  const handleOpenBuyerChatFromOrder = (order) => {
    if (!order || !sellerStore?.id) return;
    const buyerId = String(order.userId || order.userKey || '').trim();
    if (!buyerId) {
      showToast('ID akun pembeli tidak tersedia untuk transaksi ini.', 'fa-triangle-exclamation text-warning');
      return;
    }
    const tid = buildCustomerSellerThreadId(buyerId, sellerStore.id);
    const safeUname = formatCustomerUsernameDisplay(order.customerUsername, order.customerName);
    setDraftThread({
      threadId: tid,
      threadType: 'customer_seller',
      viewerRole: 'seller',
      customerId: buyerId,
      customerUsername: order.customerUsername || '',
      customerUsernameLabel: safeUname,
      sellerId: sellerStore.id,
      sellerStoreName: sellerStore.storeName || 'Toko Saya',
      lastProductName: order.productName || '',
      lastOrderId: order.id || '',
      lastMessageAtMs: 0,
      peerUnreadCount: 0
    });
    setSelectedKey(tid);
    openDirectChatThreadInSql({
      threadId: tid,
      threadType: 'customer_seller',
      customerId: buyerId,
      sellerId: sellerStore.id,
      orderId: order.id || '',
      productName: order.productName || '',
      customerHint: { username: order.customerUsername || order.customerName || '' },
      sellerHint: { storeName: sellerStore.storeName || 'Toko Saya' }
    })
      .then(() => refreshThreads())
      .catch(() => {});
  };

  const handleSendMessage = async (e) => {
    if (e) e.preventDefault();
    const text = inputText.trim();
    if (!text) return;

    // 1. Kirim ke CS Chaiz AI (dengan fallback Gemini langsung + smart local fallback seperti CsChatWidget)
    if (selectedKey === 'cs_chaiz') {
      const userMsg = {
        id: `csu_${Date.now()}`,
        senderRole: 'self',
        message: text,
        createdAt: new Date().toISOString(),
        createdAtMs: Date.now()
      };
      const nextMsgs = [...csMessages, userMsg];
      setCsMessages(nextMsgs);
      saveLocalCsChatHistory(nextMsgs, authUser);
      setInputText('');
      setIsCsTyping(true);

      const sysText = `Kamu adalah CS Chaiz AI di halaman ChatMe ChaizStore. Jawab ramah, ringkas, dalam Bahasa Indonesia. Jika pengguna ingin bicara langsung dengan Admin manusia atau lapor masalah berat/pesanan seller, sarankan membuka kontak "Developer Admin" di panel kiri ChatMe. Pengguna saat ini: ${authUser?.name || 'Tamu'} (${isSeller ? `Seller toko ${sellerStore.storeName}` : 'Pelanggan'}).`;
      const contents = nextMsgs.slice(-10).map((m) => ({
        role: m.senderRole === 'self' ? 'user' : 'model',
        parts: [{ text: m.message }]
      }));
      const payload = {
        contents,
        systemInstruction: { parts: [{ text: sysText }] },
        generationConfig: { temperature: 0.75, maxOutputTokens: 800 }
      };

      const buildLocalCsFallback = (userText) => {
        let catalogProducts = [];
        try {
          catalogProducts = getDatabaseProducts() || [];
        } catch {}
        return buildSmartCsLocalReply(userText, {
          authUser,
          isSeller,
          sellerStoreName: sellerStore?.storeName || '',
          products: catalogProducts
        });
      };

      try {
        let replyText = null;
        // 1a. Coba endpoint serverless /api/chat terlebih dahulu
        try {
          const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.reply) replyText = data.reply;
          }
        } catch {}

        // 1b. Fallback ke Gemini API langsung apabila configured di config
        if (!replyText && CS_GEMINI_CONFIG?.apiKey && Array.isArray(CS_GEMINI_CONFIG.models)) {
          for (const modelName of CS_GEMINI_CONFIG.models) {
            try {
              const url = `${CS_GEMINI_CONFIG.apiEndpoint}/${modelName}:generateContent?key=${CS_GEMINI_CONFIG.apiKey}`;
              const isGemma = modelName.startsWith('gemma');
              const reqPayload = isGemma
                ? {
                    ...payload,
                    systemInstruction: undefined,
                    contents: [
                      { role: 'user', parts: [{ text: `[Instruksi:\n${sysText}]\n\n${contents[0]?.parts?.[0]?.text || ''}` }] },
                      ...contents.slice(1)
                    ]
                  }
                : payload;
              const r = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(reqPayload)
              });
              if (r.ok) {
                const d = await r.json();
                const parts = d?.candidates?.[0]?.content?.parts || [];
                const clean = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('\n').trim();
                if (clean) {
                  replyText = clean;
                  break;
                }
              }
            } catch {}
          }
        }

        const botMsg = {
          id: `csb_${Date.now()}`,
          senderRole: 'cs_ai',
          message: replyText || buildLocalCsFallback(text),
          createdAt: new Date().toISOString(),
          createdAtMs: Date.now()
        };
        const updated = [...nextMsgs, botMsg];
        setCsMessages(updated);
        saveLocalCsChatHistory(updated, authUser);
      } finally {
        setIsCsTyping(false);
      }
      return;
    }

    // 2. Kirim ke Developer Admin atau Customer <-> Seller
    if (!authUser || !activeThreadId) {
      setIsLoginOpen(true);
      return;
    }

    const isDev = selectedKey === 'dev_admin';
    const isSellerSender = !isDev && activeThreadMeta?.viewerRole === 'seller';
    const senderRole = isSellerSender ? 'seller' : 'customer';

    setIsSending(true);
    try {
      const res = await sendDirectChatMessageInSql(activeThreadId, {
        threadType: isDev ? 'dev_admin' : 'customer_seller',
        senderRole,
        senderId: isSellerSender ? sellerStore?.id || authUser.id : authUser.id,
        senderName: isSellerSender
          ? sellerStore?.storeName || authUser.name
          : formatCustomerUsernameDisplay(authUser.username, authUser.name),
        customerId: isDev ? authUser.id : isSellerSender ? activeThreadMeta?.customerId : authUser.id,
        sellerId: isDev ? 'DEVELOPER_ADMIN' : isSellerSender ? sellerStore?.id || authUser.id : activeThreadMeta?.sellerId,
        orderId: activeThreadMeta?.lastOrderId || '',
        productName: activeThreadMeta?.lastProductName || '',
        customerHint: !isSellerSender
          ? { name: authUser.name, username: authUser.username, email: authUser.email, picture: authUser.picture }
          : { username: activeThreadMeta?.customerUsername || '' },
        sellerHint: isSellerSender
          ? { storeName: sellerStore?.storeName || 'Toko Saya' }
          : { storeName: activeThreadMeta?.sellerStoreName || 'Toko Seller' },
        message: text
      });

      if (res?.success && res?.data) {
        setSecurityAlert('');
        setInputText('');
        setRoomMessages((prev) => (prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]));
        refreshThreads();
      } else if (res?.blockedBySecurityAi) {
        const msgReason =
          res.reason || 'Security AI memblokir pesan karena mengandung kontak WhatsApp / sosmed luar.';
        setSecurityAlert(msgReason);
        setInputText('');
        if (Array.isArray(res.deletedIds) && res.deletedIds.length > 0) {
          const delSet = new Set(res.deletedIds);
          setRoomMessages((prev) => prev.filter((m) => !delSet.has(m.id)));
          refreshThreads();
        }
        showToast(`🛡️ ${msgReason}`, 'fa-shield-halved text-danger');
      } else {
        showToast(res?.error || 'Gagal mengirim pesan. Periksa koneksi internet & coba lagi.', 'fa-triangle-exclamation text-danger');
      }
    } finally {
      setIsSending(false);
    }
  };

  // Hitung label header & nama kontak
  const activeHeaderInfo = useMemo(() => {
    if (selectedKey === 'cs_chaiz') {
      return {
        title: 'CS Chaiz',
        sub: 'Asisten Resmi AI • Online 24/7',
        icon: 'fa-solid fa-headset',
        avatarClass: 'is-cs',
        isBlue: true,
        isOrange: false
      };
    }
    if (selectedKey === 'dev_admin') {
      return {
        title: 'Developer Admin',
        sub: 'Tim Admin & Pengembang Resmi ChaizStore',
        icon: 'fa-solid fa-user-shield',
        avatarImg: '/chaizz.png',
        avatarClass: 'is-dev is-logo',
        isBlue: true,
        isOrange: false
      };
    }
    if (activeThreadMeta) {
      const amSellerViewingBuyer = activeThreadMeta.viewerRole === 'seller';
      const storesMap = !amSellerViewingBuyer ? getAllStoresLocal() : null;
      const storeMeta = !amSellerViewingBuyer && activeThreadMeta.sellerId ? storesMap?.[activeThreadMeta.sellerId] : null;
      const storeLogo = !amSellerViewingBuyer && isValidPhotoUrl(storeMeta?.avatar) ? storeMeta.avatar : '';
      return {
        title: amSellerViewingBuyer
          ? activeThreadMeta.customerUsernameLabel
          : activeThreadMeta.sellerStoreName,
        sub: amSellerViewingBuyer
          ? `Pembeli${activeThreadMeta.lastOrderId ? ` • Pesanan #${activeThreadMeta.lastOrderId}` : ''}`
          : `Toko Seller${activeThreadMeta.lastProductName ? ` • ${activeThreadMeta.lastProductName}` : ''}`,
        icon: amSellerViewingBuyer ? 'fa-solid fa-user' : 'fa-solid fa-store',
        avatarImg: storeLogo,
        avatarClass: amSellerViewingBuyer ? 'is-buyer' : storeLogo ? 'is-seller is-logo' : 'is-seller',
        isBlue: amSellerViewingBuyer ? Boolean(activeThreadMeta.customerIsBlue) : Boolean(activeThreadMeta.sellerIsBlue),
        isOrange: !amSellerViewingBuyer
      };
    }
    return null;
  }, [selectedKey, activeThreadMeta]);

  const activeMessageGroups = useMemo(() => {
    const src = selectedKey === 'cs_chaiz' ? csMessages : roomMessages;
    return groupMessagesByDate(src);
  }, [selectedKey, csMessages, roomMessages]);

  const mySenderRole =
    selectedKey === 'cs_chaiz'
      ? 'self'
      : selectedKey === 'dev_admin'
      ? 'customer'
      : activeThreadMeta?.viewerRole === 'seller'
      ? 'seller'
      : 'customer';

  const pendingSellerOrdersCount = useMemo(
    () =>
      isSeller
        ? sellerOrders.filter((o) => o && o.status !== 'completed' && o.status !== 'rejected').length
        : 0,
    [isSeller, sellerOrders]
  );

  const totalDirectUnread = useMemo(() => {
    const devUnread = Number(devThreadObj?.unreadByCustomer) || 0;
    const peersUnread = peerThreads.reduce((sum, t) => sum + (Number(t?.peerUnreadCount) || 0), 0);
    return devUnread + peersUnread;
  }, [devThreadObj, peerThreads]);

  const mobileShellModeClass =
    selectedKey === 'seller_orders' && isSeller
      ? 'in-mobile-orders'
      : selectedKey
      ? 'in-mobile-room'
      : 'in-mobile-inbox';

  const lastCsMsg = csMessages[csMessages.length - 1];

  const showSupportContacts = mobileInboxTab === 'all' || mobileInboxTab === 'support' || (mobileInboxTab === 'unread' && Number(devThreadObj?.unreadByCustomer) > 0);
  const showCsContact = mobileInboxTab === 'all' || mobileInboxTab === 'support';
  const showDevContact = mobileInboxTab === 'all' || mobileInboxTab === 'support' || (mobileInboxTab === 'unread' && Number(devThreadObj?.unreadByCustomer) > 0);
  const showSellerOrdersCard = isSeller && (mobileInboxTab === 'all' || (mobileInboxTab === 'unread' && pendingSellerOrdersCount > 0));
  const displayedPeers = useMemo(() => {
    if (mobileInboxTab === 'support') return [];
    if (mobileInboxTab === 'unread') {
      return filteredPeers.filter((t) => Number(t?.peerUnreadCount) > 0);
    }
    return filteredPeers;
  }, [filteredPeers, mobileInboxTab]);

  return (
    <div className={`chatme-shell ${isSeller ? 'theme-seller-orange' : 'theme-buyer-blue'} ${mobileShellModeClass}`} data-theme={theme}>
      {/* Top Bar ChatMe */}
      <header className="chatme-topbar">
        <div className="chatme-topbar-left">
          <a href="/" className="chatme-brand-link" title="Kembali ke Toko ChaizStore">
            <img src="/chaizz.png" alt="ChaizStore" className="chatme-logo-img" />
            <div className="chatme-brand-text">
              <div className="chatme-title-row">
                <strong>ChatMe</strong>
                <span className={`chatme-role-pill ${isSeller ? 'is-orange' : 'is-blue'}`}>
                  <i className={`fa-solid ${isSeller ? 'fa-store' : 'fa-comments'}`}></i>
                  <span className="chatme-role-text">{isSeller ? `Seller • ${sellerStore.storeName}` : 'Pelanggan'}</span>
                </span>
              </div>
              <small>ChaizStore Direct Messenger</small>
            </div>
          </a>
        </div>

        <div className="chatme-topbar-right">
          {isSeller && (
            <button
              type="button"
              className={`chatme-top-btn is-seller-orders-orange ${selectedKey === 'seller_orders' ? 'is-active' : ''}`}
              onClick={() => handleSelectContact('seller_orders')}
              title="Pesanan Masuk Khusus Seller (Sama seperti fitur Pesanan Masuk Admin)"
            >
              <i className="fa-solid fa-inbox"></i>
              <span className="chatme-orange-btn-label">Pesanan Masuk</span>
              {pendingSellerOrdersCount > 0 && (
                <span className="chatme-orders-topbar-badge">{pendingSellerOrdersCount}</span>
              )}
            </button>
          )}
          <button
            type="button"
            className="chatme-top-btn"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title="Ubah Tema Terang / Gelap"
          >
            <i className={`fa-solid ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}`}></i>
          </button>
          {isSeller && (
            <a href={getSellerPortalUrl()} className="chatme-top-btn is-seller-link">
              <i className="fa-solid fa-store"></i>
              <span>Toko Saya</span>
            </a>
          )}
          {!authUser && (
            <button
              type="button"
              className="chatme-top-btn is-login-cta"
              onClick={() => setIsLoginOpen(true)}
              title="Masuk akun untuk chat langsung"
            >
              <i className="fa-solid fa-right-to-bracket"></i>
              <span>Masuk Akun</span>
            </button>
          )}
          <a href="/" className="chatme-top-btn is-home-btn">
            <i className="fa-solid fa-arrow-left"></i>
            <span>Beranda</span>
          </a>
        </div>
      </header>

      {/* Main Split WhatsApp Layout */}
      <div className={`chatme-workspace ${selectedKey ? 'has-active-room' : ''}`}>
        {/* LEFT SIDEBAR: Daftar Kontak */}
        <aside className="chatme-sidebar">
          <div className="chatme-sidebar-head">
            <div className="chatme-search-box">
              <i className="fa-solid fa-magnifying-glass"></i>
              <input
                type="text"
                placeholder={isSeller ? 'Cari @username pembeli...' : 'Cari nama toko / pesan...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="chatme-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>

            {/* Filter Tab Khusus Layar Hape (<= 768px) */}
            <div className="chatme-mobile-filter-bar" role="tablist" aria-label="Filter Kontak">
              <button
                type="button"
                className={`chatme-mfilter-pill ${mobileInboxTab === 'all' ? 'active' : ''}`}
                onClick={() => setMobileInboxTab('all')}
              >
                <span>Semua</span>
              </button>
              <button
                type="button"
                className={`chatme-mfilter-pill ${mobileInboxTab === 'unread' ? 'active' : ''}`}
                onClick={() => setMobileInboxTab('unread')}
              >
                <span>Belum Dibaca</span>
                {(totalDirectUnread + pendingSellerOrdersCount) > 0 && (
                  <strong className="chatme-mfilter-badge">{totalDirectUnread + (isSeller ? pendingSellerOrdersCount : 0)}</strong>
                )}
              </button>
              <button
                type="button"
                className={`chatme-mfilter-pill ${mobileInboxTab === 'peers' ? 'active' : ''}`}
                onClick={() => setMobileInboxTab('peers')}
              >
                <span>{isSeller ? 'Pembeli' : 'Toko Seller'}</span>
                {peerThreads.length > 0 && <strong className="chatme-mfilter-badge is-subtle">{peerThreads.length}</strong>}
              </button>
              <button
                type="button"
                className={`chatme-mfilter-pill ${mobileInboxTab === 'support' ? 'active' : ''}`}
                onClick={() => setMobileInboxTab('support')}
              >
                <span>CS &amp; Admin</span>
              </button>
            </div>
          </div>

          <div className="chatme-contact-list">
            {/* KONTAK 1 (UTAMA): CS CHAIZ */}
            {showCsContact && (
            <button
              type="button"
              className={`chatme-contact-item ${selectedKey === 'cs_chaiz' ? 'active' : ''}`}
              onClick={() => handleSelectContact('cs_chaiz')}
            >
              <div className="chatme-avatar is-cs">
                <i className="fa-solid fa-headset"></i>
                <span className="chatme-online-dot"></span>
              </div>
              <div className="chatme-contact-body">
                <div className="chatme-contact-top">
                  <span className="chatme-contact-name">
                    CS Chaiz <i className="fa-solid fa-circle-check verified-check-icon is-blue"></i>
                  </span>
                  <span className="chatme-contact-time">
                    {lastCsMsg?.createdAt ? formatChatListTimestamp(lastCsMsg.createdAt) : '24/7'}
                  </span>
                </div>
                <div className="chatme-contact-bottom">
                  <span className="chatme-contact-preview">
                    <span className="chatme-pin-tag">Utama</span> Asisten AI Online 24 Jam
                  </span>
                </div>
              </div>
            </button>
            )}

            {/* KONTAK 2: DEVELOPER ADMIN */}
            {showDevContact && (
            <button
              type="button"
              className={`chatme-contact-item ${selectedKey === 'dev_admin' ? 'active' : ''}`}
              onClick={() => handleSelectContact('dev_admin')}
            >
              <div className="chatme-avatar is-dev is-logo">
                <img src="/chaizz.png" alt="Developer Admin" className="chatme-avatar-img" />
              </div>
              <div className="chatme-contact-body">
                <div className="chatme-contact-top">
                  <span className="chatme-contact-name">
                    Developer Admin <i className="fa-solid fa-circle-check verified-check-icon is-blue"></i>
                  </span>
                  <span className="chatme-contact-time">
                    {devThreadObj?.lastMessageAt ? formatChatListTimestamp(devThreadObj.lastMessageAt) : ''}
                  </span>
                </div>
                <div className="chatme-contact-bottom">
                  <span className="chatme-contact-preview">
                    {devThreadObj?.lastMessage || 'Chat langsung dengan Admin ChaizStore'}
                  </span>
                  {devThreadObj?.unreadByCustomer > 0 && (
                    <span className="chatme-unread-pill">{devThreadObj.unreadByCustomer}</span>
                  )}
                </div>
              </div>
            </button>
            )}

            {/* KHUSUS SELLER ONLY: PESANAN MASUK WARNA OREN (SAMA SEPERTI ADMIN) */}
            {showSellerOrdersCard && (
              <button
                type="button"
                className={`chatme-contact-item is-seller-orders-item ${selectedKey === 'seller_orders' ? 'active' : ''}`}
                onClick={() => handleSelectContact('seller_orders')}
              >
                <div className="chatme-avatar is-seller-orders-orange">
                  <i className="fa-solid fa-inbox"></i>
                </div>
                <div className="chatme-contact-body">
                  <div className="chatme-contact-top">
                    <span className="chatme-contact-name">
                      Pesanan Masuk{' '}
                      <span className="chatme-seller-orders-chip">Khusus Seller</span>
                    </span>
                    {pendingSellerOrdersCount > 0 && (
                      <span className="chatme-unread-pill is-orange">{pendingSellerOrdersCount}</span>
                    )}
                  </div>
                  <div className="chatme-contact-bottom">
                    <span className="chatme-contact-preview">
                      {pendingSellerOrdersCount > 0
                        ? `${pendingSellerOrdersCount} pesanan menunggu diproses`
                        : `Kelola & kirim pesanan toko (${sellerOrders.length})`}
                    </span>
                  </div>
                </div>
              </button>
            )}

            {/* SEKSI 3: KONTAK CUSTOMER / TOKO SELLER (KOSONG SAMPAI ADA CHAT) */}
            {mobileInboxTab !== 'support' && (
              <>
                <div className="chatme-section-divider">
                  <span>{isSeller ? 'Chat Pelanggan & Toko' : 'Chat Toko Seller'}</span>
                  {displayedPeers.length > 0 && <strong>{displayedPeers.length}</strong>}
                </div>

                {displayedPeers.length === 0 ? (
                  <div className="chatme-empty-peers">
                    <i className="fa-regular fa-comments"></i>
                    <p>
                      {mobileInboxTab === 'unread'
                        ? 'Semua pesan sudah terbaca!'
                        : searchQuery
                        ? 'Tidak ada kontak yang cocok.'
                        : isSeller
                        ? 'Belum ada chat dari customer. Saat customer menghubungi toko Anda, @username mereka otomatis muncul di sini.'
                        : 'Belum ada chat dengan toko seller. Buka produk seller lalu klik "Chat Toko" untuk mulai percakapan.'}
                    </p>
                  </div>
                ) : (
                  displayedPeers.map((t) => {
                    const amSellerSide = t.viewerRole === 'seller';
                    const contactLabel = amSellerSide ? t.customerUsernameLabel : t.sellerStoreName;
                    const isBlueCheck = amSellerSide ? Boolean(t.customerIsBlue) : Boolean(t.sellerIsBlue);
                    const unread = Number(t.peerUnreadCount) || 0;
                    const peerStoreAvatar = !amSellerSide && t.sellerId ? getAllStoresLocal()?.[t.sellerId]?.avatar : '';
                    const validPeerLogo = isValidPhotoUrl(peerStoreAvatar) ? peerStoreAvatar : '';

                    return (
                      <button
                        key={t.threadId}
                        type="button"
                        className={`chatme-contact-item ${selectedKey === t.threadId ? 'active' : ''}`}
                        onClick={() => handleSelectContact(t.threadId)}
                      >
                        <div className={`chatme-avatar ${amSellerSide ? 'is-buyer' : validPeerLogo ? 'is-seller is-logo' : 'is-seller'}`}>
                          {validPeerLogo ? (
                            <img src={validPeerLogo} alt={contactLabel} className="chatme-avatar-img" referrerPolicy="no-referrer" />
                          ) : (
                            <i className={`fa-solid ${amSellerSide ? 'fa-user' : 'fa-store'}`}></i>
                          )}
                        </div>
                        <div className="chatme-contact-body">
                          <div className="chatme-contact-top">
                            <span className="chatme-contact-name">
                              {contactLabel}{' '}
                              <i
                                className={`fa-solid fa-circle-check verified-check-icon ${
                                  isBlueCheck ? 'is-blue' : 'is-green'
                                }`}
                              ></i>
                            </span>
                            <span className="chatme-contact-time">
                              {t.lastMessageAt ? formatChatListTimestamp(t.lastMessageAt) : ''}
                            </span>
                          </div>
                          <div className="chatme-contact-bottom">
                            <span className="chatme-contact-preview">
                              {t.lastMessage || (t.lastProductName ? `Tanya: ${t.lastProductName}` : 'Mulai percakapan...')}
                            </span>
                            {unread > 0 && <span className="chatme-unread-pill">{unread}</span>}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </>
            )}
          </div>
        </aside>

        {/* RIGHT PANE: Pesanan Masuk Seller OR Ruang Chat */}
        <main className="chatme-main-pane">
          {selectedKey === 'seller_orders' && isSeller ? (
            <div className="chatme-orders-workspace">
              <div className="chatme-room-header">
                <button
                  type="button"
                  className="chatme-mobile-back"
                  onClick={() => setSelectedKey('')}
                  aria-label="Kembali ke daftar kontak"
                >
                  <i className="fa-solid fa-arrow-left"></i>
                </button>
                <div className="chatme-avatar is-sm is-seller-orders-orange">
                  <i className="fa-solid fa-inbox"></i>
                </div>
                <div className="chatme-room-head-info">
                  <strong>
                    Pesanan Masuk Toko{' '}
                    <span className="chatme-seller-orders-chip">Khusus Seller</span>
                  </strong>
                  <span>Kelola &amp; kirim akun pesanan (sama seperti fitur Pesanan Masuk Admin)</span>
                </div>
                <div className="chatme-room-mobile-actions">
                  <button
                    type="button"
                    className="chatme-room-icon-btn"
                    onClick={() => refreshSellerOrders(true)}
                    title="Segarkan Pesanan"
                    aria-label="Segarkan Pesanan"
                  >
                    <i className={`fa-solid fa-arrows-rotate ${isLoadingSellerOrders ? 'fa-spin' : ''}`}></i>
                  </button>
                </div>
              </div>

              <div className="chatme-orders-scroll">
                <SellerIncomingOrdersPanel
                  sellerStore={sellerStore}
                  authUser={authUser}
                  sellerProducts={sellerProducts}
                  incomingOrders={sellerOrders}
                  isLoadingOrders={isLoadingSellerOrders}
                  onRefreshOrders={() => refreshSellerOrders(true)}
                  onOrdersChange={setSellerOrders}
                  onProductUpdated={() => setSellerProducts(getSellerProducts(sellerStore.id))}
                  onOpenBuyerChat={handleOpenBuyerChatFromOrder}
                  onShowToast={showToast}
                />
              </div>
            </div>
          ) : !selectedKey || !activeHeaderInfo ? (
            <div className="chatme-welcome-state">
              <div className={`chatme-welcome-icon ${isSeller ? 'is-orange' : 'is-blue'}`}>
                <i className="fa-solid fa-comments"></i>
              </div>
              <h2>Selamat Datang di ChatMe</h2>
              <p>
                Pilih kontak <strong>CS Chaiz</strong>, <strong>Developer Admin</strong>, atau percakapan pelanggan/toko di sebelah kiri untuk mulai chatting ala WhatsApp.
              </p>
              <div className="chatme-welcome-chips">
                <button type="button" onClick={() => handleSelectContact('cs_chaiz')}>
                  <i className="fa-solid fa-headset"></i> Chat CS Chaiz (AI)
                </button>
                <button type="button" onClick={() => handleSelectContact('dev_admin')}>
                  <i className="fa-solid fa-user-shield"></i> Chat Developer Admin
                </button>
              </div>
            </div>
          ) : (
            <div className="chatme-room">
              {/* Header Ruang Chat */}
              <div className="chatme-room-header">
                <button
                  type="button"
                  className="chatme-mobile-back"
                  onClick={() => setSelectedKey('')}
                  aria-label="Kembali ke daftar kontak"
                >
                  <i className="fa-solid fa-arrow-left"></i>
                </button>
                <div className={`chatme-avatar is-sm ${activeHeaderInfo.avatarClass}`}>
                  {activeHeaderInfo.avatarImg ? (
                    <img src={activeHeaderInfo.avatarImg} alt={activeHeaderInfo.title} className="chatme-avatar-img" />
                  ) : (
                    <i className={activeHeaderInfo.icon}></i>
                  )}
                </div>
                <div className="chatme-room-head-info">
                  <strong>
                    {activeHeaderInfo.title}{' '}
                    <i
                      className={`fa-solid fa-circle-check verified-check-icon ${
                        activeHeaderInfo.isBlue ? 'is-blue' : 'is-green'
                      }`}
                    ></i>
                  </strong>
                  <span>{activeHeaderInfo.sub}</span>
                </div>
                <div className="chatme-room-mobile-actions">
                  <button
                    type="button"
                    className="chatme-room-icon-btn"
                    onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    title="Ubah Tema"
                    aria-label="Ubah Tema"
                  >
                    <i className={`fa-solid ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}`}></i>
                  </button>
                  <a href="/" className="chatme-room-icon-btn" title="Beranda Toko" aria-label="Beranda">
                    <i className="fa-solid fa-house"></i>
                  </a>
                </div>
              </div>

              {/* Area Pesan */}
              <div className="chatme-messages-scroll" ref={messagesContainerRef}>
                {selectedKey !== 'cs_chaiz' && (
                  <div className="chatme-security-banner">
                    <i className="fa-solid fa-shield-halved"></i>
                    <span>
                      <strong>Dilindungi Security AI:</strong> Dilarang meminta/memberi WA, nomor HP, Instagram, TikTok, atau sosmed luar (termasuk dieja 1 per 1). Berbagi email akun, password, PIN, &amp; link undangan transaksi tetap diizinkan.
                    </span>
                  </div>
                )}
                {isLoadingRoom && selectedKey !== 'cs_chaiz' ? (
                  <div className="chatme-room-loading">
                    <i className="fa-solid fa-spinner fa-spin"></i> Memuat percakapan...
                  </div>
                ) : activeMessageGroups.length === 0 ? (
                  <div className="chatme-room-empty">
                    <i className="fa-regular fa-paper-plane"></i>
                    <span>Belum ada pesan. Kirim sapaan pertama untuk memulai percakapan!</span>
                  </div>
                ) : (
                  activeMessageGroups.map((item) => {
                    if (item.type === 'date') {
                      return (
                        <div key={item.key} className="chatme-date-divider">
                          <span>{item.label}</span>
                        </div>
                      );
                    }
                    const m = item.data;
                    if (!m) return null;
                    const isMine = m.senderRole === mySenderRole;
                    return (
                      <div key={item.key || m.id} className={`chatme-bubble-row ${isMine ? 'is-mine' : 'is-peer'}`}>
                        <div className={`chatme-bubble ${isMine ? 'is-mine' : 'is-peer'}`}>
                          {selectedKey === 'cs_chaiz' && !isMine ? (
                            <div
                              className="chatme-bubble-text chatme-md"
                              dangerouslySetInnerHTML={{ __html: formatCsMarkdown(m.message) }}
                            />
                          ) : (
                            <div className="chatme-bubble-text">{m.message}</div>
                          )}
                          <div className="chatme-bubble-meta">
                            <span>{formatChatTimeHHMM(m.createdAt || m.createdAtMs)}</span>
                            {isMine && selectedKey !== 'cs_chaiz' && (
                              <i
                                className={`fa-solid ${m.isRead ? 'fa-check-double is-read' : 'fa-check'}`}
                              ></i>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {selectedKey === 'cs_chaiz' && isCsTyping && (
                  <div className="chatme-bubble-row is-peer">
                    <div className="chatme-bubble is-peer chatme-typing">
                      <i className="fa-solid fa-circle-notch fa-spin"></i> CS Chaiz sedang mengetik...
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Peringatan Security AI jika pesan diblokir */}
              {securityAlert && selectedKey !== 'cs_chaiz' && (
                <div className="chatme-security-alert" role="alert">
                  <div className="chatme-security-alert-text">
                    <i className="fa-solid fa-shield-halved"></i>
                    <span><strong>Diblokir Security AI:</strong> {securityAlert}</span>
                  </div>
                  <button type="button" onClick={() => setSecurityAlert('')} aria-label="Tutup peringatan">
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
              )}

              {/* Input Kirim Pesan */}
              <form className="chatme-composer" onSubmit={handleSendMessage}>
                <textarea
                  ref={inputRef}
                  rows={1}
                  className="chatme-composer-input"
                  placeholder={`Tulis pesan ke ${activeHeaderInfo.title}...`}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  disabled={isSending || isCsTyping}
                />
                <button
                  type="submit"
                  className={`chatme-send-btn ${isSeller ? 'is-orange' : 'is-blue'}`}
                  disabled={isSending || isCsTyping || !inputText.trim()}
                  title="Kirim Pesan"
                >
                  <i className={`fa-solid ${isSending ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Bottom Navigation Khusus Layar Hape (tampil di Inbox & Pesanan Masuk Seller, disembunyikan saat mengetik di ruang chat) */}
      <nav className="chatme-mobile-bottom-nav" aria-label="Navigasi ChatMe HP">
        <button
          type="button"
          className={`chatme-mbnav-item ${!selectedKey ? 'active' : ''}`}
          onClick={() => setSelectedKey('')}
        >
          <span className="chatme-mbnav-icon">
            <i className="fa-solid fa-comments"></i>
            {totalDirectUnread > 0 && (
              <span className="chatme-mbnav-badge">{totalDirectUnread > 99 ? '99+' : totalDirectUnread}</span>
            )}
          </span>
          <span>Chat</span>
        </button>

        {isSeller ? (
          <button
            type="button"
            className={`chatme-mbnav-item is-seller-orders ${selectedKey === 'seller_orders' ? 'active' : ''}`}
            onClick={() => handleSelectContact('seller_orders')}
          >
            <span className="chatme-mbnav-icon">
              <i className="fa-solid fa-inbox"></i>
              {pendingSellerOrdersCount > 0 && (
                <span className="chatme-mbnav-badge is-orange">
                  {pendingSellerOrdersCount > 99 ? '99+' : pendingSellerOrdersCount}
                </span>
              )}
            </span>
            <span>Pesanan</span>
          </button>
        ) : (
          <button
            type="button"
            className={`chatme-mbnav-item ${selectedKey === 'cs_chaiz' ? 'active' : ''}`}
            onClick={() => handleSelectContact('cs_chaiz')}
          >
            <span className="chatme-mbnav-icon">
              <i className="fa-solid fa-headset"></i>
            </span>
            <span>CS AI</span>
          </button>
        )}

        {isSeller ? (
          <a href={getSellerPortalUrl()} className="chatme-mbnav-item">
            <span className="chatme-mbnav-icon">
              <i className="fa-solid fa-store"></i>
            </span>
            <span>Toko Saya</span>
          </a>
        ) : (
          <button
            type="button"
            className={`chatme-mbnav-item ${selectedKey === 'dev_admin' ? 'active' : ''}`}
            onClick={() => handleSelectContact('dev_admin')}
          >
            <span className="chatme-mbnav-icon">
              <i className="fa-solid fa-user-shield"></i>
              {Number(devThreadObj?.unreadByCustomer) > 0 && (
                <span className="chatme-mbnav-badge">{devThreadObj.unreadByCustomer}</span>
              )}
            </span>
            <span>Admin</span>
          </button>
        )}

        <a href="/" className="chatme-mbnav-item">
          <span className="chatme-mbnav-icon">
            <i className="fa-solid fa-house"></i>
          </span>
          <span>Beranda</span>
        </a>
      </nav>

      <LoginGateModal
        isOpen={isLoginOpen}
        onClose={() => {
          setIsLoginOpen(false);
          setPendingSelectAfterLogin(null);
        }}
        onOpenForgotPassword={(initialUsername) => {
          setIsLoginOpen(false);
          setForgotPasswordIntent({ initialUsername: initialUsername || '' });
        }}
        onLoginSuccess={(loggedUser) => {
          if (!loggedUser) return;
          const banCheck = isUserBanned(loggedUser);
          if (banCheck.isBanned) {
            showToast(
              `Akun Anda sedang dibekukan Admin: ${banCheck.reason || 'Hubungi CS Chaiz'}`,
              'fa-ban text-danger'
            );
            setIsLoginOpen(false);
            setPendingSelectAfterLogin(null);
            return;
          }

          const cleanUser = {
            ...loggedUser,
            id: loggedUser.id || getUniqueUserId(loggedUser),
            isBanned: false,
            banStatus: null
          };
          setAuthUser(cleanUser);
          try {
            localStorage.setItem('chaiz_auth_user', JSON.stringify(cleanUser));
          } catch {}

          recordUserLogin(cleanUser)
            .then((syncedRecord) => {
              if (syncedRecord && !syncedRecord.isBanned) {
                const isBlue = Boolean(
                  syncedRecord.isOfficialVerified ||
                    syncedRecord.verifiedBadge === 'blue' ||
                    cleanUser.isOfficialVerified ||
                    cleanUser.verifiedBadge === 'blue'
                );
                const merged = {
                  ...cleanUser,
                  username: syncedRecord.username || cleanUser.username,
                  usernameLower: syncedRecord.usernameLower || cleanUser.usernameLower,
                  usernameVerified: Boolean(syncedRecord.usernameVerified || cleanUser.usernameVerified),
                  isOfficialVerified: isBlue,
                  verifiedBadge: isBlue ? 'blue' : 'green',
                  mustChangePassword: Boolean(syncedRecord.mustChangePassword || cleanUser.mustChangePassword),
                  whatsapp: syncedRecord.whatsapp || cleanUser.whatsapp,
                  chaizMoney:
                    syncedRecord.chaizMoney != null ? Number(syncedRecord.chaizMoney) : cleanUser.chaizMoney
                };
                setAuthUser(merged);
                try {
                  localStorage.setItem('chaiz_auth_user', JSON.stringify(merged));
                } catch {}
              }
            })
            .catch(() => {});
          syncUserToSql(cleanUser).catch(() => {});

          setIsLoginOpen(false);
          if (pendingSelectAfterLogin === 'dev_admin') {
            setSelectedKey('dev_admin');
          } else if (typeof pendingSelectAfterLogin === 'string' && pendingSelectAfterLogin.startsWith('seller:')) {
            const targetSid = pendingSelectAfterLogin.slice('seller:'.length).trim();
            if (targetSid && cleanUser.id) {
              const tid = buildCustomerSellerThreadId(cleanUser.id, targetSid);
              const storesMap = getAllStoresLocal() || {};
              const storeMeta = storesMap[targetSid] || null;
              const storeName = storeMeta?.storeName || 'Toko Seller';
              setDraftThread({
                threadId: tid,
                threadType: 'customer_seller',
                viewerRole: 'customer',
                customerId: cleanUser.id,
                customerUsername: cleanUser.username || '',
                customerUsernameLabel: formatCustomerUsernameDisplay(cleanUser.username, cleanUser.name),
                sellerId: targetSid,
                sellerStoreName: storeName,
                lastProductName: '',
                lastOrderId: '',
                lastMessageAtMs: 0,
                peerUnreadCount: 0
              });
              setSelectedKey(tid);
              openDirectChatThreadInSql({
                threadId: tid,
                threadType: 'customer_seller',
                customerId: cleanUser.id,
                sellerId: targetSid,
                customerHint: {
                  name: cleanUser.name,
                  username: cleanUser.username,
                  email: cleanUser.email,
                  picture: cleanUser.picture
                },
                sellerHint: { storeName }
              }).catch(() => {});
            }
          }
          setPendingSelectAfterLogin(null);
        }}
        onShowToast={showToast}
      />

      <ForgotPasswordModal
        isOpen={Boolean(forgotPasswordIntent)}
        onClose={() => setForgotPasswordIntent(null)}
        authUser={authUser}
        initialUsername={forgotPasswordIntent?.initialUsername || ''}
        onShowToast={showToast}
      />

      <ToastContainer toasts={toasts} />
    </div>
  );
}
