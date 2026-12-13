import { useEffect, useState } from 'react';
import Modal from '@/components/Modal';
import { signedDocumentUrl } from '@/lib/data';

/**
 * Floating preview for a student-submitted capture. Keeps staff inside the
 * panel instead of sending them to a new tab, and loads the private file
 * through a short-lived signed URL.
 */
export default function DocumentPreviewModal({ open, onClose, document, title, subtitle }) {
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;

        if (!open || !document?.file_path) {
            setUrl('');
            setError('');
            setLoading(false);
            return undefined;
        }

        setUrl('');
        setError('');
        setLoading(true);

        signedDocumentUrl(document.file_path)
            .then((signed) => {
                if (!active) return;
                if (signed) setUrl(signed);
                else setError('The file could not be opened. It may have expired or been moved.');
            })
            .catch((openError) => {
                if (active) setError(openError.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [open, document?.id, document?.file_path]);

    const isPdf = Boolean(
        String(document?.file_type ?? '').toLowerCase().includes('pdf') || /\.pdf(\?|$)/i.test(url)
    );

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={title ?? 'Document preview'}
            subtitle={subtitle}
            maxWidth="max-w-3xl"
        >
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                {loading ? (
                    <div className="flex h-64 animate-pulse items-center justify-center text-xs font-semibold text-slate-400">
                        Loading preview…
                    </div>
                ) : error ? (
                    <div className="flex h-40 items-center justify-center px-6 text-center text-sm text-red-600">{error}</div>
                ) : url ? (
                    isPdf ? (
                        <iframe title={title ?? 'Document preview'} src={url} className="h-[68dvh] w-full bg-white" />
                    ) : (
                        <img
                            src={url}
                            alt={title ? `${title} preview` : 'Submitted document'}
                            className="mx-auto max-h-[68dvh] w-auto max-w-full object-contain"
                        />
                    )
                ) : (
                    <div className="flex h-40 items-center justify-center px-6 text-center text-sm text-slate-400">
                        No file captured for this document.
                    </div>
                )}
            </div>
            <p className="mt-3 text-center text-[11px] text-slate-400">
                Private file shown through a time-limited link. Close this window when you are done.
            </p>
        </Modal>
    );
}
