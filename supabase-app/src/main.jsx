import { BrowserRouter } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AuthProvider } from '@/context/AuthContext';
import './index.css';

// Windows-only white theme. The panel stylesheet keys off this attribute so
// phones, macOS and Linux keep the original dark-banner design.
(function detectWindows() {
    const platform = navigator.userAgentData?.platform || navigator.platform || '';
    const agent = navigator.userAgent || '';
    if (/^win/i.test(platform) || /\bwindows\b/i.test(agent)) {
        document.documentElement.dataset.os = 'windows';
    }
})();

createRoot(document.getElementById('root')).render(
    <BrowserRouter>
        <AuthProvider>
            <App />
        </AuthProvider>
    </BrowserRouter>
);

// Installable phone experience. Only in production — a dev service worker
// would keep serving stale chunks while Vite is hot-reloading.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    // If a previous version was already controlling the page, a new deploy
    // should reload it automatically instead of waiting for a cache clear.
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;
        reloading = true;
        window.location.reload();
    });

    window.addEventListener('load', () => {
        navigator.serviceWorker
            .register('/sw.js', { updateViaCache: 'none' })
            .then((registration) => {
                // Re-check for a new deploy whenever the installed app resumes.
                const check = () => {
                    if (document.visibilityState === 'visible') registration.update().catch(() => {});
                };
                document.addEventListener('visibilitychange', check);
                window.addEventListener('focus', check);
            })
            .catch(() => {
                /* Offline install is a bonus; never block sign-in on it. */
            });
    });
}
