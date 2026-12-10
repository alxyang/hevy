import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { keepUpToDate } from './lib/updates';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD) keepUpToDate();

// Ask the browser not to evict our data under storage pressure.
void navigator.storage?.persist?.().catch(() => false);
