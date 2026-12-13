import { useState } from 'react';
import Modal from '@/components/Modal';
import { Icon, ICONS } from '@/components/icons';
import { useInstallPrompt } from '@/lib/install';

function IosInstallHelp({ open, onClose }) {
    const steps = [
        { icon: ICONS.shareBox, text: 'Tap the Share button in the Safari toolbar.' },
        { icon: ICONS.plus, text: 'Scroll down and choose “Add to Home Screen”.' },
        { icon: ICONS.check, text: 'Tap Add, then open E-NEAP from your home screen.' },
    ];
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Install E-NEAP on iPhone or iPad"
            subtitle="Add the portal to your home screen for one-tap access."
            maxWidth="max-w-md"
        >
            <ol className="space-y-3">
                {steps.map((step, index) => (
                    <li key={step.text} className="flex items-start gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0E254B]/5 text-[#0E254B]">
                            <Icon path={step.icon} className="h-4 w-4" />
                        </span>
                        <p className="pt-1 text-sm leading-relaxed text-slate-600">
                            <span className="font-bold text-[#0E254B]">{index + 1}.</span> {step.text}
                        </p>
                    </li>
                ))}
            </ol>
            <p className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-500">
                On Android, use the browser menu and tap <span className="font-semibold text-slate-700">Install app</span> (or
                “Add to Home screen”).
            </p>
            <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full rounded-xl bg-[#0E254B] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#143D73]"
            >
                Got it
            </button>
        </Modal>
    );
}

function useInstallAction() {
    const installState = useInstallPrompt();
    const [helpOpen, setHelpOpen] = useState(false);

    const trigger = async () => {
        if (installState.needsIosHelp) {
            setHelpOpen(true);
            return;
        }
        const outcome = await installState.install();
        if (outcome === 'unavailable') setHelpOpen(true);
    };

    return { ...installState, helpOpen, setHelpOpen, trigger };
}

/** Install button for the public landing page (hidden on small screens by the caller). */
export function InstallAppButton({ className = '', label = 'Install app', onClick = null }) {
    const { available, helpOpen, setHelpOpen, trigger } = useInstallAction();
    if (!available) return null;
    return (
        <>
            <button
                type="button"
                onClick={() => {
                    onClick?.();
                    trigger();
                }}
                className={className}
                aria-label={label}
            >
                <Icon path={ICONS.download} className="h-4 w-4" strokeWidth={2} />
                <span>{label}</span>
            </button>
            <IosInstallHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
        </>
    );
}

/** Install row inside the signed-in account menu. Renders nothing once installed. */
export function InstallAppMenuItem() {
    const { available, helpOpen, setHelpOpen, trigger } = useInstallAction();
    if (!available) return null;
    return (
        <>
            <button
                type="button"
                role="menuitem"
                onClick={trigger}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#0E254B]"
            >
                <Icon path={ICONS.download} className="h-[18px] w-[18px] text-slate-400" />
                Install app
            </button>
            <IosInstallHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
        </>
    );
}
