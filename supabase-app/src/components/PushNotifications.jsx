import { useAuth } from '@/context/AuthContext';
import { useInstallPrompt } from '@/lib/install';
import { usePushNotifications } from '@/lib/push';
import { Spinner } from '@/components/Form';
import { InstallAppButton } from '@/components/InstallApp';
import { Icon, ICONS } from '@/components/icons';

/**
 * Background-alert setting shown in the notifications panel and on the
 * student Notifications page. Permission must be requested from a click,
 * which this button provides.
 */
export default function PushNotificationsCard({ className = '' }) {
    const { user, profile, role } = useAuth();
    const { ios, standalone } = useInstallPrompt();
    const push = usePushNotifications(user?.id, profile?.role ?? role);
    const needsInstall = ios && !standalone;

    if (!push.supported || !push.configured) return null;

    const shell = `rounded-2xl border p-4 ${className}`;

    if (needsInstall) {
        return (
            <div className={`${shell} border-amber-200 bg-amber-50/70`}>
                <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                        <Icon path={ICONS.bell} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-bold text-amber-900">Install E-NEAP to get alerts on iPhone</p>
                        <p className="mt-0.5 text-[12px] leading-relaxed text-amber-800/80">
                            iOS delivers background notifications only to apps added to the Home Screen. Add E-NEAP first, open it
                            from the Home Screen, then turn notifications on here.
                        </p>
                        <InstallAppButton
                            className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[12px] font-bold text-amber-900 transition-colors hover:bg-amber-100"
                            label="How to install"
                        />
                    </div>
                </div>
            </div>
        );
    }

    if (push.permission === 'denied') {
        return (
            <div className={`${shell} border-slate-200 bg-slate-50`}>
                <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-500">
                        <Icon path={ICONS.bell} className="h-4 w-4" />
                    </span>
                    <div>
                        <p className="text-[13px] font-bold text-slate-700">Notifications are blocked</p>
                        <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
                            Allow notifications for this site in your browser settings, then reload E-NEAP.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    if (push.subscribed) {
        return (
            <div className={`${shell} border-emerald-200 bg-emerald-50/70`}>
                <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                        <Icon path={ICONS.check} className="h-4 w-4" strokeWidth={2.2} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-bold text-emerald-900">Background alerts are on</p>
                        <p className="text-[12px] leading-relaxed text-emerald-800/70">
                            You will be notified about announcements and updates even when the app is closed.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={push.disable}
                        disabled={push.busy}
                        className="shrink-0 rounded-lg border border-emerald-300 px-3 py-1.5 text-[11.5px] font-bold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-60"
                    >
                        {push.busy ? 'Turning off…' : 'Turn off'}
                    </button>
                </div>
                {push.error && <p className="mt-2 text-[11.5px] font-semibold text-red-600">{push.error}</p>}
            </div>
        );
    }

    return (
        <div className={`${shell} border-[#0E254B]/15 bg-[#0E254B]/[0.03]`}>
            <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0E254B] text-white">
                    <Icon path={ICONS.bell} className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold text-[#0E254B]">Get alerts even when the app is closed</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
                        Turn on push notifications for announcements, document requests and application updates on this phone.
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            push.enable().catch(() => {});
                        }}
                        disabled={push.busy}
                        className="mt-2.5 inline-flex items-center gap-2 rounded-lg bg-[#0E254B] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {push.busy && <Spinner className="h-3.5 w-3.5" />}
                        {push.busy ? 'Turning on…' : 'Turn on notifications'}
                    </button>
                    {push.error && <p className="mt-2 text-[11.5px] font-semibold text-red-600">{push.error}</p>}
                </div>
            </div>
        </div>
    );
}
