import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register offline-capable service worker so Lighthouse loads without cell service
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
