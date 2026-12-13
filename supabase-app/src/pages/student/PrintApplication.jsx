import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchDocuments, fetchFullApplication, fetchLatestApplication, signedDocumentUrl } from '@/lib/data';
import { buildAffidavitPdf, buildNeapFormPdf } from '@/lib/fillPdf.mjs';
import { Icon, ICONS } from '@/components/icons';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

const TABS = [
    {
        key: 'neap',
        label: 'NEAP Application Form',
        file: 'NEAP-Application-Form.pdf',
        hint: 'Personal, educational, family, guardian and service obligation details on the official form.',
    },
    {
        key: 'affidavit',
        label: 'Affidavit of Undertaking',
        file: 'Affidavit-of-Undertaking.pdf',
        hint: 'Your name, school, address and selected service obligation.',
    },
];

export default function PrintApplication() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [hasApplication, setHasApplication] = useState(true);
    const [tab, setTab] = useState('neap');
    const [urls, setUrls] = useState({ neap: null, affidavit: null });
    const [error, setError] = useState('');
    const iframeRef = useRef(null);

    useEffect(() => {
        let active = true;
        const created = [];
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
                    setError('Complete your personal information first so the official forms can be filled.');
                    return;
                }
                const documents = await fetchDocuments(application.id).catch(() => []);
                // PrintApplication hands fillPdf a ready-to-fetch photo URL:
                // an absolute URL stays as-is, a Storage path is signed so
                // the printable form can embed the passport photo.
                const rawPhoto = full.applicant.photo;
                const photoUrl = rawPhoto
                    ? (/^(https?:|data:)/i.test(rawPhoto) ? rawPhoto : await signedDocumentUrl(rawPhoto))
                    : null;
                const data = {
                    profile: full.applicant,
                    education: full.education ?? {},
                    family: full.family ?? {},
                    guardian: full.guardian ?? {},
                    application: { ...application, documents },
                    photoUrl,
                };
                const [neapBytes, affidavitBytes] = await Promise.all([
                    buildNeapFormPdf(data),
                    buildAffidavitPdf(data),
                ]);
                if (!active) return;
                const neapUrl = URL.createObjectURL(new Blob([neapBytes], { type: 'application/pdf' }));
                const affidavitUrl = URL.createObjectURL(new Blob([affidavitBytes], { type: 'application/pdf' }));
                created.push(neapUrl, affidavitUrl);
                setUrls({ neap: neapUrl, affidavit: affidavitUrl });
            } catch (loadError) {
                if (active) setError(loadError.message || 'Unable to generate the printable forms.');
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
            created.forEach((url) => URL.revokeObjectURL(url));
        };
    }, [user]);

    const activeTab = TABS.find((item) => item.key === tab);
    const activeUrl = urls[tab];

    const printPdf = () => {
        if (!activeUrl) return;
        try {
            iframeRef.current?.contentWindow?.focus();
            iframeRef.current?.contentWindow?.print();
        } catch {
            window.open(activeUrl, '_blank', 'noopener,noreferrer');
        }
    };

    return (
        <StudentLayout
            title="Print Forms"
            subtitle="Your details are placed on the official NEAP templates — review, print, or download the generated PDF."
        >
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                {!hasApplication && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-800">
                        Start your scholarship application first. <Link to="/apply" className="font-bold underline">Start application</Link>
                    </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {TABS.map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            onClick={() => setTab(item.key)}
                            className={`rounded-2xl border p-4 text-left transition-all ${
                                tab === item.key
                                    ? 'border-[#0E254B]/35 bg-white shadow-sm ring-1 ring-[#0E254B]/10'
                                    : 'border-slate-200/70 bg-white/70 hover:border-slate-300 hover:bg-white'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-bold text-[#0E254B]">{item.label}</p>
                                {tab === item.key && (
                                    <span className="rounded-full bg-[#0E254B] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                                        Selected
                                    </span>
                                )}
                            </div>
                            <p className="mt-1 text-xs leading-snug text-slate-500">{item.hint}</p>
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
                    <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#0E254B]">{activeTab?.label}</p>
                        <p className="text-[11px] text-slate-400">Generated from the official public/pdf template</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={printPdf}
                            disabled={!activeUrl}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C92A2A] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#AD2121] disabled:opacity-50"
                        >
                            <Icon path={ICONS.print} className="h-4 w-4" />
                            Print
                        </button>
                        <a
                            href={activeUrl ?? '#'}
                            download={activeTab?.file}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                                activeUrl ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'pointer-events-none border-slate-200 text-slate-300'
                            }`}
                        >
                            <Icon path={ICONS.download} className="h-4 w-4" />
                            Download
                        </a>
                        <a
                            href={activeUrl ?? '#'}
                            target="_blank"
                            rel="noreferrer"
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                                activeUrl ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'pointer-events-none border-slate-200 text-slate-300'
                            }`}
                        >
                            <Icon path={ICONS.eye} className="h-4 w-4" />
                            Open
                        </a>
                    </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    {loading ? (
                        <div className="h-[420px]">
                            <PageSkeleton rows={2} />
                        </div>
                    ) : activeUrl ? (
                        <iframe ref={iframeRef} src={activeUrl} title={activeTab?.label} className="h-[75vh] min-h-[480px] w-full" />
                    ) : (
                        <div className="flex h-[420px] flex-col items-center justify-center gap-3 px-6 text-center text-slate-400">
                            <Icon path={ICONS.doc} className="h-8 w-8" />
                            <p className="text-sm font-medium">The form could not be generated. Complete your profile, then try again.</p>
                        </div>
                    )}
                </div>

                <p className="text-[11.5px] leading-relaxed text-slate-400">
                    Print the application form and affidavit, sign them, and submit them in person at the NEAP Office together
                    with your other requirements.
                </p>
            </div>
        </StudentLayout>
    );
}
