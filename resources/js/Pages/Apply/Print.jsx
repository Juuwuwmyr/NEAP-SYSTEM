import { useEffect, useMemo, useRef, useState } from 'react';
import StudentLayout from '@/Layouts/StudentLayout';
import { buildAffidavitPdf, buildNeapFormPdf } from '@/lib/fillPdf.mjs';

const TABS = [
    {
        key: 'neap',
        label: 'NEAP Application Form',
        file: 'NEAP-Application-Form.pdf',
        hint: 'Official application form with your personal, educational, family and service obligation details.',
    },
    {
        key: 'affidavit',
        label: 'Affidavit of Undertaking',
        file: 'Affidavit-of-Undertaking.pdf',
        hint: 'Official affidavit with your name, school, address and selected service obligation.',
    },
];

export default function Print({ application, profile, education, family, guardian, auth }) {
    const [tab, setTab] = useState('neap');
    const [urls, setUrls] = useState({ neap: null, affidavit: null });
    const [error, setError] = useState('');
    const iframeRef = useRef(null);

    const data = useMemo(
        () => ({ application, profile, education, family, guardian }),
        [application, profile, education, family, guardian],
    );

    useEffect(() => {
        let cancelled = false;
        const created = [];

        (async () => {
            try {
                const [neapBytes, affidavitBytes] = await Promise.all([
                    buildNeapFormPdf(data),
                    buildAffidavitPdf(data),
                ]);
                if (cancelled) return;

                const neapUrl = URL.createObjectURL(new Blob([neapBytes], { type: 'application/pdf' }));
                const affidavitUrl = URL.createObjectURL(new Blob([affidavitBytes], { type: 'application/pdf' }));
                created.push(neapUrl, affidavitUrl);
                setUrls({ neap: neapUrl, affidavit: affidavitUrl });
            } catch (e) {
                if (!cancelled) setError(e?.message ?? 'Unable to generate the printable forms.');
            }
        })();

        return () => {
            cancelled = true;
            created.forEach((url) => URL.revokeObjectURL(url));
        };
    }, [data]);

    const active = TABS.find((t) => t.key === tab);
    const activeUrl = urls[tab];

    function printPdf() {
        if (!activeUrl) return;
        try {
            iframeRef.current?.contentWindow?.focus();
            iframeRef.current?.contentWindow?.print();
        } catch {
            window.open(activeUrl, '_blank');
        }
    }

    return (
        <StudentLayout
            title="Print Forms"
            subtitle="Your details are placed on the official NEAP templates — review, print, or download the generated PDF."
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Form tabs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {TABS.map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            onClick={() => setTab(item.key)}
                            className={`text-left rounded-2xl border p-4 transition-all ${
                                tab === item.key
                                    ? 'border-[#0E254B]/35 bg-white shadow-sm ring-1 ring-[#0E254B]/10'
                                    : 'border-slate-200/70 bg-white/70 hover:bg-white hover:border-slate-300'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <p className="font-bold text-[#0E254B] text-sm">{item.label}</p>
                                {tab === item.key && (
                                    <span className="px-2 py-0.5 rounded-full bg-[#0E254B] text-white text-[10px] font-bold uppercase tracking-wide">
                                        Selected
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-slate-500 mt-1 leading-snug">{item.hint}</p>
                        </button>
                    ))}
                </div>

                {/* Toolbar */}
                <div className="bg-white rounded-2xl border border-slate-200/70 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0E254B] truncate">{active?.label}</p>
                        <p className="text-[11px] text-slate-400">Generated from the official /public/pdf template</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={printPdf}
                            disabled={!activeUrl}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C92A2A] text-white text-xs font-bold hover:bg-[#AD2121] disabled:opacity-50 transition-colors"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                            </svg>
                            Print
                        </button>
                        <a
                            href={activeUrl ?? '#'}
                            download={active?.file}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition-colors ${
                                activeUrl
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
                            href={activeUrl ?? '#'}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition-colors ${
                                activeUrl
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
                    {activeUrl ? (
                        <iframe
                            ref={iframeRef}
                            src={activeUrl}
                            title={active?.label}
                            className="w-full h-[75vh] min-h-[480px]"
                        />
                    ) : (
                        <div className="h-[420px] flex flex-col items-center justify-center gap-3 text-slate-400">
                            <span className="w-8 h-8 border-2 border-slate-300 border-t-[#0E254B] rounded-full animate-spin" />
                            <p className="text-sm font-medium">{error ? 'Unable to show preview.' : 'Preparing your PDF…'}</p>
                        </div>
                    )}
                </div>
            </div>
        </StudentLayout>
    );
}
