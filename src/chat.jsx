import React from 'react';
import ReactDOM from 'react-dom/client';
import ChatMeApp from './components/ChatMeApp';
import StoreClosedNotice from './components/StoreClosedNotice';
import { STORE_CLOSURE_CONFIG } from './data/config';
import './index.css';
import './itemku.css';
import './chat.css';

class ChatMeErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            background: '#0f172a',
            color: '#f8fafc',
            fontFamily: "'Inter', sans-serif",
            textAlign: 'center'
          }}
        >
          <div style={{ maxWidth: '420px', background: '#1e293b', padding: '28px', borderRadius: '16px', border: '1px solid rgba(148,163,184,0.2)' }}>
            <h2 style={{ margin: '0 0 10px' }}>ChatMe Perlu Dimuat Ulang</h2>
            <p style={{ margin: '0 0 16px', fontSize: '0.88rem', color: '#cbd5e1' }}>
              {this.state.error?.message || 'Terjadi kendala tampilan sementara.'}
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{ padding: '10px 18px', borderRadius: '10px', border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
              >
                Muat Ulang
              </button>
              <a
                href="/"
                style={{ padding: '10px 18px', borderRadius: '10px', border: '1px solid #475569', color: '#e2e8f0', textDecoration: 'none', fontWeight: 700 }}
              >
                Kembali ke Beranda
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const IS_SITE_CLOSED = Boolean(STORE_CLOSURE_CONFIG.websiteTemporarilyClosed);

ReactDOM.createRoot(document.getElementById('chat-root')).render(
  <React.StrictMode>
    {IS_SITE_CLOSED ? (
      <StoreClosedNotice
        browseOnlyMode={false}
        maintenanceMode={Boolean(STORE_CLOSURE_CONFIG.maintenanceMode)}
        reopeningDate={STORE_CLOSURE_CONFIG.reopenDate}
      />
    ) : (
      <ChatMeErrorBoundary>
        <ChatMeApp />
      </ChatMeErrorBoundary>
    )}
  </React.StrictMode>
);
