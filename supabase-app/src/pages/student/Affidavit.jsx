import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchFullApplication, fetchLatestApplication } from '@/lib/data';
import { buildAffidavitPdf } from '@/lib/fillPdf.mjs';
import { Icon, ICONS } from '@/components/icons';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

export default function Affidavit() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [url, setUrl] = useState(null);
    const [error, setError] = useState('');
    const [hasApplication, setHasApplication] = useState(true);
    const iframeRef = useRef(null);

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [application, full] = await Promise.all([
                    fetchLatestApplication(user.id),
                    fetchFullApplication(user.id),
                ]);
                if (!active) return;
                setHasApplication(Boolean(application));
                if (!application || !full.applicant) {
                    setError('Complete your personal information first so the affidavit can be filled.');
                    return;
                }
                const bytes = await buildAffidavitPdf({
                    profile: full.applicant,
                    education: full.education ?? {},
                    application,
                });
                if (!active) return;
                const blob = new Blob([bytes], { type: 'application/pdf' });
                setUrl((previous) => {
                    if (previous) URL.revokeObjectURL(previous);
                    return URL.createObjectURL(blob);
                });
            } catch (loadError) {
                if (active) setError(loadError.message || 'Unable to generate the affidavit.');
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user]);

    const printPdf = () => {
        if (!url) return;
        try {
            iframeRef.current?.contentWindow?.focus();
            iframeRef.current?.contentWindow?.print();
        } catch {
            window.open(url, '_blank', 'noopener,noreferrer');
        }
    };

    return (
        <StudentLayout
            title="Digital Affidavit"
            subtitle="Generated from the official NEAP affidavit template — print it for signing and submission."
        >
            <div className="w-full space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0E254B]">Affidavit of Undertaking</p>
                        <p className="text-[11px] text-slate-400">Filled from the official public/pdf template</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={printPdf}
                            disabled={!url}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C92A2A] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#AD2121] disabled:opacity-50"
                        >
                            <Icon path={ICONS.print} className="h-4 w-4" />
                            Print
                        </button>
                        <a
                            href={url ?? '#'}
                            download="Affidavit-of-Undertaking.pdf"
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                                url ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'pointer-events-none border-slate-200 text-slate-300'
                            }`}
                        >
                            <Icon path={ICONS.download} className="h-4 w-4" />
                            Download
                        </a>
                        <a
                            href={url ?? '#'}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                                url ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'pointer-events-none border-slate-200 text-slate-300'
                            }`}
                        >
                            Open
                        </a>
                    </div>
                </div>

                <FormError>{error}</FormError>

                {!hasApplication && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-800">
                        Start your scholarship application first. <Link to="/apply" className="font-bold underline">Start application</Link>
                    </div>
                )}

                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    {loading ? (
                        <div className="h-[420px]">
                            <PageSkeleton rows={2} />
                        </div>
                    ) : url ? (
                        <iframe ref={iframeRef} src={url} title="Affidavit of Undertaking" className="h-[75vh] min-h-[480px] w-full" />
                    ) : (
                        <div className="flex h-[420px] flex-col items-center justify-center gap-3 px-6 text-center text-slate-400">
                            <Icon path={ICONS.doc} className="h-8 w-8" />
                            <p className="text-sm font-medium">The affidavit could not be generated. Complete your profile, then try again.</p>
                        </div>
                    )}
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                        <Icon path={ICONS.alert} className="h-[18px] w-[18px]" />
                    </span>
                    <p className="text-[13px] leading-relaxed text-amber-800">
                        Print this affidavit, sign it by hand, and submit it in person at the NEAP Office together with the
                        accomplished application form.
                    </p>
                </div>
            </div>
        </StudentLayout>
    );
}
