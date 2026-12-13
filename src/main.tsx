import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/index.css';
import { clearLegacyStorage } from './fresh/legacy-cleanup';

// The user requested a fresh installation; clear only the retired application's
// browser keys for the current origin, leaving unrelated site storage intact.
try { clearLegacyStorage(window.localStorage); } catch (error) { console.warn('Legacy browser data could not be cleared:', error); }

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
