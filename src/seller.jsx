import React from 'react';
import ReactDOM from 'react-dom/client';
import SellerPortalApp from './components/SellerPortalApp';
import './index.css';
import './utils/firebase';

ReactDOM.createRoot(document.getElementById('seller-root')).render(
  <React.StrictMode>
    <SellerPortalApp />
  </React.StrictMode>
);
