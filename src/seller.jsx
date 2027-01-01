import React from 'react';
import ReactDOM from 'react-dom/client';
import SellerPortalApp from './components/SellerPortalApp';
import StoreClosedNotice from './components/StoreClosedNotice';
import { STORE_CLOSURE_CONFIG } from './data/config';
import './index.css';
import './utils/firebase';

const IS_SITE_CLOSED = Boolean(STORE_CLOSURE_CONFIG.websiteTemporarilyClosed);

ReactDOM.createRoot(document.getElementById('seller-root')).render(
  <React.StrictMode>
    {IS_SITE_CLOSED ? (
      <StoreClosedNotice
        browseOnlyMode={false}
        maintenanceMode={Boolean(STORE_CLOSURE_CONFIG.maintenanceMode)}
        reopeningDate={STORE_CLOSURE_CONFIG.reopenDate}
      />
    ) : (
      <SellerPortalApp />
    )}
  </React.StrictMode>
);
