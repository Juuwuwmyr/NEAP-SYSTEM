import { useEffect, useMemo, useRef, useState } from 'react';
import StudentLayout from '@/Layouts/StudentLayout';
import { buildAffidavitPdf } from '@/lib/fillPdf.mjs';

export default function Affidavit({ application, profile, education, auth }) {
    const [url, setUrl] = useState(null);
    const [error, setError] = useState('');
    const iframeRef = useRef(null);

    const data = useMemo(
        () => ({ application, profile, education }),
        [application, profile, education],
    );

    useEffect(() => {
        let cancelled = false;
        let created = null;

        (async () => {
            try {
                const bytes = await buildAffidavitPdf(data);
                if (cancelled) return;
                created = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
                setUrl(created);
            } catch (e) {
                if (!cancelled) setError(e?.message ?? 'Unable to generate the affidavit.');
            }
        })();

        return () => {
            cancelled = true;
            if (created) URL.revokeObjectURL(created);
        };
    }, [data]);

    function printPdf() {
        if (!url) return;
        try {
            iframeRef.current?.contentWindow?.focus();
            iframeRef.current?.contentWindow?.print();
        } catch {
            window.open(url, '_blank');
        }
    }

    return (
        <StudentLayout
            title="Digital Affidavit"
            subtitle="Generated from the official NEAP affidavit template — print or download it for signing and submission."
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Toolbar */}
                <div className="bg-white rounded-2xl border border-slate-200/70 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0E254B]">Affidavit of Undertaking</p>
                        <p className="text-[11px] text-slate-400">Generated from the official /public/pdf template</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={printPdf}
                            disabled={!url}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C92A2A] text-white text-xs font-bold hover:bg-[#AD2121] disabled:opacity-50 transition-colors"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                            </svg>
                            Print
                        </button>
                        <a
                            href={url ?? '#'}
                            download="Affidavit-of-Undertaking.pdf"
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition-colors ${
                                url
                                    ? 'border-slate-300 text-slate-700 hover:bg-slate-50'
                                    : 'border-slate-200 text-slate-300 pointer-events-none'
                            }`}
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M12 3v13.5m0 0 4.5-4.5M12 16.5 7.5 12" />
                            </svg>
                            Download
                        </a>
                        <a
                            href={url ?? '#'}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition-colors ${
                                url
                                    ? 'border-slate-300 text-slate-700 hover:bg-slate-50'
                                    : 'border-slate-200 text-slate-300 pointer-events-none'
                            }`}
                        >
                            Open
                        </a>
                    </div>
                </div>

                {error && (
                    <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-5 py-3 text-sm">
                        {error}
                    </div>
                )}

                {/* PDF preview */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    {url ? (
                        <iframe
                            ref={iframeRef}
                            src={url}
                            title="Affidavit of Undertaking"
                            className="w-full h-[75vh] min-h-[480px]"
                        />
                    ) : (
                        <div className="h-[420px] flex flex-col items-center justify-center gap-3 text-slate-400">
                            <span className="w-8 h-8 border-2 border-slate-300 border-t-[#0E254B] rounded-full animate-spin" />
                            <p className="text-sm font-medium">{error ? 'Unable to show preview.' : 'Preparing your affidavit…'}</p>
                        </div>
                    )}
                </div>
            </div>
        </StudentLayout>
    );
}
