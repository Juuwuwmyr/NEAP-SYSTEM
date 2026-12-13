import { useState } from 'react';
import { Icon, ICONS } from '@/components/icons';
import { useInstallPrompt } from '@/lib/install';

const DISMISS_KEY = 'neap:ios-install-hint-dismissed';

function readDismissed() {
    try {
        return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
        return false;
    }
}

/**
 * One-line reminder for iPhone/iPad Safari, where a website has no install
 * prompt and the only path is Share → "Add to Home Screen". Renders nothing
 * on other browsers, on desktop, or once the app is running standalone, and
 * stays dismissed after the visitor closes it.
 */
export default function IosInstallHint({ variant = 'inline', className = '' }) {
    const { iosSafari, standalone } = useInstallPrompt();
    const [dismissed, setDismissed] = useState(readDismissed);

    if (!iosSafari || standalone || dismissed) return null;

    const dismiss = () => {
        setDismissed(true);
        try {
            localStorage.setItem(DISMISS_KEY, '1');
        } catch {
            // Private mode — the hint just comes back next visit.
        }
    };

    const floating = variant === 'floating';

    return (
        <div
            role="note"
            className={`${floating ? 'fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 sm:inset-x-auto sm:right-5 sm:w-[340px]' : ''} ${className}`}
        >
            <div
                className={`flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 ${
                    floating ? 'shadow-[0_16px_40px_-16px_rgba(9,26,54,0.4)]' : 'shadow-sm'
                }`}
            >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0E254B]/[0.06] text-[#0E254B]">
                    <Icon path={ICONS.shareBox} className="h-4 w-4" />
                </span>
                <p className="min-w-0 flex-1 text-[11.5px] leading-snug text-slate-600">
                    <span className="font-bold text-[#0E254B]">Install E-NEAP:</span> tap Share, then{' '}
                    <span className="font-semibold text-slate-700">“Add to Home Screen”</span>.
                </p>
                <button
                    type="button"
                    onClick={dismiss}
                    aria-label="Dismiss install hint"
                    className="shrink-0 rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                >
                    <Icon path={ICONS.x} className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
            </div>
        </div>
    );
}
