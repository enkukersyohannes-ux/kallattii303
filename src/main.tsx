import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker with strict public-only cache allowlist (API routes are NetworkOnly)
registerSW({immediate: true});

createRoot(document.getElementById('root')!).render(<App />);
