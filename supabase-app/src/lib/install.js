import { useCallback, useEffect, useState } from 'react';

/**
 * Installable-app state shared by every "Install app" affordance.
 *
 * Chrome/Edge/Android fire `beforeinstallprompt` once, often before React has
 * mounted, so the event is captured at module load. Safari never fires it, so
 * iOS gets step-by-step "Add to Home Screen" instructions instead.
 */

let deferredPrompt = null;
let installedThisSession = false;
const listeners = new Set();

function emit() {
    listeners.forEach((listener) => {
        try {
            listener();
        } catch {
            /* One broken listener must not block the others. */
        }
    });
}

function isStandaloneMode() {
    if (typeof window === 'undefined') return false;
    return Boolean(window.matchMedia?.('(display-mode: standalone)').matches) || window.navigator.standalone === true;
}

function isIosDevice() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    if (/iphone|ipad|ipod/i.test(ua)) return true;
    // iPadOS 13+ reports itself as desktop Safari.
    return /macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
}

// Only Safari can add a web app to the iOS home screen. Chrome, Firefox,
// Edge, Opera, the Google app and in-app browsers (Facebook, Instagram,
// Messenger, LINE) all use WebKit on iOS but have no "Add to Home Screen"
// action, so showing them Safari steps would only confuse people.
function isIosSafariUa() {
    if (typeof navigator === 'undefined') return false;
    return !/crios|fxios|edgios|opios|duckduckgo|gsa\/|fbav|fban|instagram|line\/|micromessenger/i.test(
        navigator.userAgent || '',
    );
}

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event;
        emit();
    });
    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        installedThisSession = true;
        emit();
    });
}

function snapshot() {
    const standalone = isStandaloneMode() || installedThisSession;
    const ios = isIosDevice();
    const canPrompt = Boolean(deferredPrompt);
    return {
        standalone,
        ios,
        iosSafari: ios && isIosSafariUa(),
        canPrompt,
        available: !standalone && (canPrompt || ios),
        needsIosHelp: !standalone && ios && !canPrompt,
    };
}

export function useInstallPrompt() {
    const [state, setState] = useState(snapshot);

    useEffect(() => {
        const listener = () => setState(snapshot());
        listeners.add(listener);
        listener();

        const media = window.matchMedia?.('(display-mode: standalone)');
        media?.addEventListener?.('change', listener);
        window.addEventListener('appinstalled', listener);

        return () => {
            listeners.delete(listener);
            media?.removeEventListener?.('change', listener);
            window.removeEventListener('appinstalled', listener);
        };
    }, []);

    const install = useCallback(async () => {
        if (!deferredPrompt) return 'unavailable';
        const event = deferredPrompt;
        deferredPrompt = null;
        emit();
        try {
            await event.prompt();
            const choice = await event.userChoice;
            return choice?.outcome ?? 'dismissed';
        } catch {
            return 'unavailable';
        }
    }, []);

    return { ...state, install };
}
