import React, { useState, useEffect, useRef, useMemo } from 'react';
import { formatRupiah } from '../utils/format';
import {
  fetchTransactionChatMessages,
  sendTransactionChatMessage,
  markTransactionChatRead
} from '../utils/sqlApi';
import { subscribeOrderChatSocket } from '../utils/socketClient';
import {
  buildOrderChatMeta,
  formatChatTimeHHMM,
  getOrderStatusBadgeMeta,
  groupMessagesByDate
} from '../utils/transactionChats';
import { playUserNoticeSound } from '../utils/audioNotification';

export default function TransactionChatModal({
  isOpen,
  onClose,
  onBackToDetail,
  transaction,
  authUser,
  onMessagesRead,
  onShowToast
}) {
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [retentionDays, setRetentionDays] = useState(3);
  const [autoCleanEnabled, setAutoCleanEnabled] = useState(true);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const orderId = transaction?.id || null;

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (isOpen && orderId) {
      window.__chaizActiveCustomerChatOrderId = orderId;
      return () => {
        if (window.__chaizActiveCustomerChatOrderId === orderId) {
          window.__chaizActiveCustomerChatOrderId = null;
        }
      };
    }
    return undefined;
  }, [isOpen, orderId]);

  const scrollToBottom = (smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  };

  const markAsReadNow = async (targetOrderId) => {
    if (!targetOrderId) return;
    const res = await markTransactionChatRead(targetOrderId, 'customer');
    if (res && res.success) {
      onMessagesRead?.(targetOrderId);
      window.dispatchEvent(
        new CustomEvent('chaiz_chat_updated', {
          detail: { type: 'READ', orderId: targetOrderId, readerRole: 'customer' }
        })
      );
    }
  };

  const loadMessages = async ({ showLoader = false } = {}) => {
    if (!orderId) return;
    if (showLoader) setIsLoading(true);
    try {
      const res = await fetchTransactionChatMessages(orderId);
      if (res && Array.isArray(res.messages)) {
        setMessages(res.messages);
        if (res.settings) {
          setRetentionDays(Number(res.settings.retentionDays) || 3);
          setAutoCleanEnabled(Boolean(res.settings.autoCleanEnabled));
        }
        const hasUnreadFromAdmin = res.messages.some(
          (m) => m.senderRole === 'admin' && !m.isReadByCustomer
        );
        if (hasUnreadFromAdmin) {
          await markAsReadNow(orderId);
        } else {
          onMessagesRead?.(orderId);
        }
      }
    } finally {
      if (showLoader) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !orderId) return undefined;

    loadMessages({ showLoader: true });
    setTimeout(() => {
      textareaRef.current?.focus();
      scrollToBottom(false);
    }, 120);

    const unsubSocket = subscribeOrderChatSocket(orderId, {
      onMessage: (payload) => {
        const msg = payload?.message;
        if (!msg || payload.orderId !== orderId) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        if (msg.senderRole === 'admin') {
          playUserNoticeSound();
          markAsReadNow(orderId);
        }
      },
      onRead: (payload) => {
        if (!payload || payload.orderId !== orderId) return;
        if (payload.readerRole === 'admin') {
          setMessages((prev) =>
            prev.map((m) => (m.senderRole === 'customer' ? { ...m, isReadByAdmin: true } : m))
          );
        } else if (payload.readerRole === 'customer') {
          setMessages((prev) =>
            prev.map((m) => (m.senderRole === 'admin' ? { ...m, isReadByCustomer: true } : m))
          );
        }
      },
      onCleaned: (payload) => {
        if (!payload) return;
        if (!payload.orderId || payload.orderId === orderId || payload.affectedOrderIds?.includes(orderId)) {
          loadMessages({ showLoader: false });
        }
      },
      onSecurityDeleted: (payload) => {
        if (Array.isArray(payload?.deletedIds) && payload.deletedIds.length > 0) {
          const delSet = new Set(payload.deletedIds);
          setMessages((prev) => prev.filter((m) => !delSet.has(m.id)));
        }
      }
    });

    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadMessages({ showLoader: false });
    }, 12000);

    return () => {
      unsubSocket?.();
      clearInterval(pollInterval);
    };
  }, [isOpen, orderId]);

  useEffect(() => {
    if (isOpen && messages.length > 0) {
      scrollToBottom(true);
    }
  }, [messages.length, isOpen]);

  const groupedItems = useMemo(() => groupMessagesByDate(messages), [messages]);

  if (!isOpen || !transaction) return null;

  const statusMeta = getOrderStatusBadgeMeta(transaction.status);

  const starterChips =
    transaction.status === 'completed'
      ? [
          'Halo Admin, saya mau tanya cara pakai akun ini kak',
          'Kak, akunnya ada kendala / minta bantuan garansi'
        ]
      : transaction.status === 'rejected'
      ? [
          `Halo Admin, kenapa pesanan #${transaction.id} ditolak ya?`,
          'Saya mau konfirmasi ulang pembayaran pesanan ini kak'
        ]
      : [
          `Halo Admin, pesanan #${transaction.id} sudah diproses belum ya?`,
          'Saya sudah transfer & kirim bukti, mohon dicek ya min 🙏',
          'Estimasi prosesnya berapa lama kak?'
        ];

  const handleSend = async (customText = null) => {
    const rawText = typeof customText === 'string' ? customText : inputText;
    const text = String(rawText || '').trim();
    if (!text || isSending || !orderId) return;

    setIsSending(true);
    if (typeof customText !== 'string') {
      setInputText('');
    }

    try {
      const payload = {
        senderRole: 'customer',
        senderName: authUser?.name || transaction.customerName || 'Pelanggan Chaiz',
        senderEmail: authUser?.email || transaction.userEmail || transaction.customerEmail || null,
        senderPicture: authUser?.picture || null,
        userKey: authUser?.id || transaction.userKey || transaction.userId || null,
        message: text,
        orderMeta: buildOrderChatMeta(transaction, authUser)
      };

      const res = await sendTransactionChatMessage(orderId, payload);
      if (res && res.success && res.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        window.dispatchEvent(
          new CustomEvent('chaiz_chat_updated', {
            detail: { type: 'SENT', orderId, message: res.data }
          })
        );
      } else if (res?.blockedBySecurityAi) {
        if (Array.isArray(res.deletedIds) && res.deletedIds.length > 0) {
          const delSet = new Set(res.deletedIds);
          setMessages((prev) => prev.filter((m) => !delSet.has(m.id)));
        }
        onShowToast?.(
          `🛡️ ${res.reason || 'Security AI memblokir kontak WhatsApp / sosmed luar.'}`,
          'fa-shield-halved text-danger'
        );
      } else {
        if (typeof customText !== 'string') setInputText(text);
        onShowToast?.(
          res?.error || 'Gagal mengirim pesan ke server. Pastikan koneksi internet & server aktif.',
          'fa-triangle-exclamation text-warning'
        );
      }
    } finally {
      setIsSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div
      className="modal-overlay active trx-chat-overlay"
      id="transactionChatModal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box modal-box-redesign trx-chat-modal-box">
        {/* Header ala WhatsApp */}
        <div className="trx-chat-header">
          <div className="trx-chat-header-left">
            {onBackToDetail && (
              <button
                type="button"
                className="trx-chat-icon-btn"
                onClick={() => onBackToDetail(transaction)}
                title="Kembali ke Detail Transaksi"
                aria-label="Kembali ke Detail Transaksi"
              >
                <i className="fa-solid fa-arrow-left"></i>
              </button>
            )}
            <div className="trx-chat-avatar-wrap">
              <img src="/chaizz.png" alt="Admin ChaizStore" className="trx-chat-avatar-img" />
              <span className="trx-chat-online-dot" title="Admin Online"></span>
            </div>
            <div className="trx-chat-header-meta">
              <div className="trx-chat-title-row">
                <h3>Admin ChaizStore</h3>
                <span className="trx-chat-live-pill">
                  <i className="fa-solid fa-bolt"></i> Live Chat
                </span>
              </div>
              <p className="trx-chat-sub">
                <span className="trx-chat-order-code">#{transaction.id}</span>
                <span>•</span>
                <span className="trx-chat-prod-ellipsis">{transaction.productName}</span>
              </p>
            </div>
          </div>

          <div className="trx-chat-header-right">
            <span className={`trx-chat-status-pill is-${statusMeta.tone}`}>
              <i className={`fa-solid ${statusMeta.icon}`}></i>
              <span>{statusMeta.label}</span>
            </span>
            <button
              type="button"
              className="trx-chat-icon-btn close-btn"
              onClick={onClose}
              title="Tutup Chat"
              aria-label="Tutup Chat"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>

        {/* Strip Konteks Pesanan & Retensi 3 Hari */}
        <div className="trx-chat-context-strip">
          <div className="ctx-left">
            <span>
              <i className="fa-solid fa-tag text-cyan"></i> {transaction.productDuration || 'Reguler'}
            </span>
            <span>•</span>
            <strong>{formatRupiah(transaction.total)}</strong>
          </div>
          <div className="ctx-right" title="Pesan chat yang sudah lewat 3 hari akan dibersihkan otomatis">
            <i className="fa-solid fa-broom"></i>
            <span>
              {autoCleanEnabled
                ? `Auto-bersih lewat ${retentionDays} hari`
                : `Retensi ${retentionDays} hari`}
            </span>
          </div>
        </div>

        {/* Body Pesan Chat */}
        <div className="trx-chat-messages-area">
          <div className="trx-chat-security-banner">
            <i className="fa-solid fa-shield-halved"></i>
            <span>
              Chat khusus pesanan <strong>#{transaction.id}</strong>. Pesan yang melewati{' '}
              <strong>{retentionDays} hari</strong> akan dibersihkan otomatis oleh sistem.
            </span>
          </div>

          {isLoading ? (
            <div className="trx-chat-loading">
              <i className="fa-solid fa-spinner fa-spin"></i>
              <span>Memuat riwayat percakapan...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="trx-chat-empty-prompt">
              <div className="empty-chat-badge-icon">
                <i className="fa-solid fa-comments"></i>
              </div>
              <h4>Mulai Chat dengan Admin</h4>
              <p>
                Tanyakan proses pesanan, kirim konfirmasi, atau minta bantuan akun langsung ke Admin ChaizStore untuk transaksi <strong>#{transaction.id}</strong>.
              </p>
              <div className="trx-chat-starter-chips">
                {starterChips.map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="trx-chat-starter-chip"
                    onClick={() => handleSend(chip)}
                  >
                    <i className="fa-regular fa-paper-plane"></i>
                    <span>{chip}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="trx-chat-timeline">
              {groupedItems.map((item) => {
                if (item.type === 'date') {
                  return (
                    <div key={item.key} className="trx-chat-date-divider">
                      <span>{item.label}</span>
                    </div>
                  );
                }

                const msg = item.data;
                const isMine = msg.senderRole === 'customer';
                return (
                  <div
                    key={item.key}
                    className={`trx-chat-bubble-row ${isMine ? 'is-outgoing' : 'is-incoming'}`}
                  >
                    <div className={`trx-chat-bubble ${isMine ? 'bubble-out' : 'bubble-in'}`}>
                      {!isMine && (
                        <span className="bubble-sender-label">
                          <i className="fa-solid fa-headset"></i> {msg.senderName || 'Admin ChaizStore'}
                        </span>
                      )}
                      <p className="bubble-text">{msg.message}</p>
                      <div className="bubble-meta">
                        <span className="bubble-time">{formatChatTimeHHMM(msg.createdAt || msg.createdAtMs)}</span>
                        {isMine && (
                          <span
                            className={`bubble-check ${msg.isReadByAdmin ? 'is-read' : ''}`}
                            title={msg.isReadByAdmin ? 'Dibaca Admin' : 'Terkirim ke Admin'}
                          >
                            <i className={`fa-solid ${msg.isReadByAdmin ? 'fa-check-double' : 'fa-check'}`}></i>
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

        {/* Input Composer */}
        <div className="trx-chat-composer">
          <textarea
            ref={textareaRef}
            className="trx-chat-input"
            rows={1}
            placeholder="Ketik pesan untuk Admin ChaizStore..."
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isSending}
          />
          <button
            type="button"
            className="trx-chat-send-btn"
            onClick={() => handleSend()}
            disabled={!inputText.trim() || isSending}
            title="Kirim Pesan"
            aria-label="Kirim Pesan"
          >
            <i className={`fa-solid ${isSending ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
          </button>
        </div>
      </div>
    </div>
  );
}
