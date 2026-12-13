/* E-NEAP service worker: app-shell precache + safe runtime caching. */
// Replaced with the build timestamp by vite.config.js on every deploy so
// phones always detect the new worker.
const BUILD_STAMP = '__BUILD_STAMP__';
const VERSION = 'e-neap-v4';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const SHELL = [
    '/',
    '/index.html',
    '/manifest.webmanifest',
    '/images/logo.png',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/maskable-512.png',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(SHELL_CACHE)
            // `cache: 'reload'` skips the browser HTTP cache so a new deploy
            // never precaches yesterday's index.html.
            .then((cache) =>
                Promise.all(
                    SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => null))
                )
            )
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return; // Never touch Supabase or fonts.
    if (url.pathname === '/sw.js') return;

    // App shell: network first so a fresh deploy wins, cached shell offline.
    // `cache: 'no-store'` bypasses the HTTP cache; otherwise a phone can keep
    // returning an old index.html (and its old JS bundle) for hours.
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request, { cache: 'no-store' })
                .then((response) => {
                    const copy = response.clone();
                    caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
                    return response;
                })
                .catch(() => caches.match('/index.html').then((cached) => cached ?? caches.match('/')))
        );
        return;
    }

    // Hashed build assets and static media: serve from cache, refresh in the background.
    if (/^\/(assets|icons|images|pdf)\//.test(url.pathname)) {
        event.respondWith(
            caches.match(request).then((cached) => {
                const network = fetch(request)
                    .then((response) => {
                        if (response.ok) {
                            const copy = response.clone();
                            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
                        }
                        return response;
                    })
                    .catch(() => cached);
                return cached ?? network;
            })
        );
    }
});

// --- Background notifications -------------------------------------------------
// The Edge Function sends { title, body, url, tag }. A notification is shown
// even when every E-NEAP tab is closed; tapping it focuses or opens the app.
self.addEventListener('push', (event) => {
    let message = {};
    try {
        message = event.data ? event.data.json() : {};
    } catch {
        message = { body: event.data ? event.data.text() : '' };
    }

    const title = message.title || 'E-NEAP';
    const options = {
        body: message.body || 'You have a new update from the NEAP Office.',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: message.tag || 'e-neap-update',
        data: { url: message.url || '/' },
    };

    event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = new URL(event.notification.data?.url || '/', self.location.origin).href;

    event.waitUntil(
        (async () => {
            const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
            for (const client of windows) {
                if (client.url === target && 'focus' in client) return client.focus();
            }
            for (const client of windows) {
                if ('navigate' in client) {
                    await client.navigate(target);
                    return client.focus();
                }
            }
            return clients.openWindow(target);
        })()
    );
});
