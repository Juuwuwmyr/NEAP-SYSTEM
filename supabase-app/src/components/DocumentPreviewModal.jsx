import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Modal from '@/components/Modal';
import { Icon, ICONS } from '@/components/icons';
import { signedDocumentUrl } from '@/lib/data';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

const TOOL_BTN =
    'inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B] disabled:cursor-not-allowed disabled:opacity-40';
const TOOL_BTN_DARK =
    'inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-1.5 text-[11px] font-bold text-slate-200 transition-colors hover:border-white/40 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40';

/**
 * Document viewer used by staff and student previews: signed-URL loading,
 * zoom, rotate, fullscreen, download and open-in-new-tab for images, and
 * open/download/fullscreen for PDFs. The image is laid out at its displayed
 * size so panning a zoomed or rotated document scrolls inside a single area.
 */
export function DocumentViewer({
    filePath,
    fileType = '',
    fileName = '',
    title = 'Document',
    className = '',
    heightClass = 'h-[52dvh] min-h-[260px] sm:h-[62dvh]',
    emptyLabel = 'No file was captured for this document.',
}) {
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [zoom, setZoom] = useState(1);
    const [rotation, setRotation] = useState(0);
    const [fullscreen, setFullscreen] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [natural, setNatural] = useState({ w: 0, h: 0 });
    const [box, setBox] = useState({ w: 0, h: 0 });
    const viewportRef = useRef(null);

    useEffect(() => {
        let active = true;
        setUrl('');
        setError('');
        setNatural({ w: 0, h: 0 });
        setZoom(1);
        setRotation(0);
        setFullscreen(false);

        if (!filePath) {
            setLoading(false);
            return () => {
                active = false;
            };
        }

        setLoading(true);
        signedDocumentUrl(filePath)
            .then((signed) => {
                if (!active) return;
                if (signed) setUrl(signed);
                else setError('The file could not be opened. It may have expired or been moved.');
            })
            .catch((openError) => {
                if (active) setError(openError.message ?? 'The file could not be opened.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [filePath]);

    const isPdf = useMemo(
        () => Boolean(String(fileType ?? '').toLowerCase().includes('pdf') || /\.pdf(\?|$)/i.test(url)),
        [fileType, url]
    );

    // Measure the image before laying it out so zoom and rotation keep the
    // document centered and scrollable instead of clipped.
    useEffect(() => {
        if (!url || isPdf) return undefined;
        let active = true;
        const image = new Image();
        image.onload = () => {
            if (active) setNatural({ w: image.naturalWidth || 1, h: image.naturalHeight || 1 });
        };
        image.onerror = () => {
            if (active) setError('The image could not be loaded. It may have expired or been moved.');
        };
        image.src = url;
        return () => {
            active = false;
        };
    }, [url, isPdf]);

    useEffect(() => {
        const node = viewportRef.current;
        if (!node) return undefined;
        const measure = () => setBox({ w: node.clientWidth, h: node.clientHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
    }, [url, isPdf, fullscreen, natural.w]);

    useEffect(() => {
        if (!fullscreen) return undefined;
        // Capture phase so Escape leaves fullscreen without closing the modal.
        const onKey = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                setFullscreen(false);
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => {
            window.removeEventListener('keydown', onKey, true);
        };
    }, [fullscreen]);

    const zoomOut = () => setZoom((value) => Math.max(MIN_ZOOM, Math.round((value - ZOOM_STEP) * 100) / 100));
    const zoomIn = () => setZoom((value) => Math.min(MAX_ZOOM, Math.round((value + ZOOM_STEP) * 100) / 100));
    const resetView = () => {
        setZoom(1);
        setRotation(0);
    };
    const rotate = (delta) => setRotation((value) => (value + delta + 360) % 360);

    const handleDownload = useCallback(async () => {
        if (!filePath || downloading) return;
        setDownloading(true);
        const name = fileName || filePath.split('/').pop() || 'document';
        try {
            const signed = await signedDocumentUrl(filePath, { download: name });
            const target = signed ?? url;
            if (!target) throw new Error('Download link unavailable.');
            const link = window.document.createElement('a');
            link.href = target;
            link.download = name;
            link.rel = 'noopener';
            link.target = '_blank';
            window.document.body.appendChild(link);
            link.click();
            link.remove();
        } catch {
            if (url) window.open(url, '_blank', 'noopener');
        } finally {
            setDownloading(false);
        }
    }, [filePath, fileName, url, downloading]);

    const swapped = rotation % 180 !== 0;
    const baseW = natural.w || 1;
    const baseH = natural.h || 1;
    const availableW = Math.max(box.w - 24, 1);
    const availableH = Math.max(box.h - 24, 1);
    const fit =
        natural.w && natural.h
            ? Math.min(availableW / (swapped ? baseH : baseW), availableH / (swapped ? baseW : baseH))
            : 1;
    const imageW = baseW * fit * zoom;
    const imageH = baseH * fit * zoom;
    const stageW = swapped ? imageH : imageW;
    const stageH = swapped ? imageW : imageH;

    const dark = fullscreen;
    const toolBtn = dark ? TOOL_BTN_DARK : TOOL_BTN;
    const hasFile = Boolean(filePath);
    const showImage = Boolean(url) && !error && !loading && !isPdf && natural.w > 0;

    let body;
    if (!hasFile) {
        body = (
            <div className={`flex items-center justify-center px-6 text-center text-sm text-slate-400 ${fullscreen ? 'flex-1' : heightClass}`}>
                {emptyLabel}
            </div>
        );
    } else if (loading) {
        body = (
            <div className={`flex animate-pulse items-center justify-center text-xs font-semibold text-slate-400 ${fullscreen ? 'flex-1' : heightClass}`}>
                Loading document…
            </div>
        );
    } else if (error) {
        body = (
            <div className={`flex items-center justify-center px-6 text-center text-sm text-red-600 ${fullscreen ? 'flex-1' : heightClass}`}>
                {error}
            </div>
        );
    } else if (isPdf) {
        body = (
            <iframe
                title={`${title} preview`}
                src={url}
                className={`w-full bg-white ${fullscreen ? 'min-h-0 flex-1' : heightClass}`}
            />
        );
    } else if (showImage) {
        body = (
            <div
                ref={viewportRef}
                className={`relative ${fullscreen ? 'min-h-0 flex-1' : heightClass} ${
                    zoom > 1 ? 'overflow-auto' : 'overflow-hidden'
                } ${dark ? 'bg-slate-900' : 'bg-slate-100'}`}
            >
                <div className="flex min-h-full min-w-full items-center justify-center p-3">
                    <div className="relative shrink-0" style={{ width: stageW, height: stageH }}>
                        <img
                            src={url}
                            alt={`${title} preview`}
                            draggable={false}
                            className="absolute left-1/2 top-1/2 max-w-none select-none"
                            style={{
                                width: imageW,
                                height: imageH,
                                transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                                transformOrigin: 'center center',
                            }}
                        />
                    </div>
                </div>
            </div>
        );
    } else {
        body = (
            <div className={`flex items-center justify-center text-xs font-semibold text-slate-400 ${fullscreen ? 'flex-1' : heightClass}`}>
                Preparing document…
            </div>
        );
    }

    return (
        <div
            className={
                fullscreen
                    ? 'fixed inset-0 z-[80] flex flex-col bg-slate-950'
                    : `flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${className}`
            }
            role="group"
            aria-label={`${title} viewer`}
        >
            {url && !error && !loading && (
                <div
                    className={`flex flex-wrap items-center justify-between gap-1.5 border-b px-2.5 py-2 ${
                        dark ? 'border-white/10 bg-slate-900' : 'border-slate-200 bg-white'
                    }`}
                >
                    <div className="flex flex-wrap items-center gap-1">
                        {!isPdf && (
                            <>
                                <button type="button" onClick={zoomOut} disabled={zoom <= MIN_ZOOM} className={toolBtn} aria-label="Zoom out" title="Zoom out">
                                    <Icon path={ICONS.minus} className="h-4 w-4" strokeWidth={2} />
                                </button>
                                <span className={`min-w-[46px] text-center text-[11px] font-bold tabular-nums ${dark ? 'text-slate-200' : 'text-slate-600'}`}>
                                    {Math.round(zoom * 100)}%
                                </span>
                                <button type="button" onClick={zoomIn} disabled={zoom >= MAX_ZOOM} className={toolBtn} aria-label="Zoom in" title="Zoom in">
                                    <Icon path={ICONS.plus} className="h-4 w-4" strokeWidth={2} />
                                </button>
                                <button type="button" onClick={resetView} className={toolBtn} aria-label="Reset zoom and rotation" title="Reset view">
                                    Fit
                                </button>
                                <span className={`mx-0.5 h-5 w-px ${dark ? 'bg-white/15' : 'bg-slate-200'}`} aria-hidden="true" />
                                <button type="button" onClick={() => rotate(-90)} className={toolBtn} aria-label="Rotate left" title="Rotate left">
                                    <Icon path={ICONS.rotateLeft} className="h-4 w-4" strokeWidth={2} />
                                </button>
                                <button type="button" onClick={() => rotate(90)} className={toolBtn} aria-label="Rotate right" title="Rotate right">
                                    <Icon path={ICONS.rotateRight} className="h-4 w-4" strokeWidth={2} />
                                </button>
                            </>
                        )}
                    </div>
                    <div className="flex items-center gap-1">
                        <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className={toolBtn}
                            aria-label="Open in new tab"
                            title="Open in new tab"
                        >
                            <Icon path={ICONS.shareBox} className="h-4 w-4" strokeWidth={2} />
                        </a>
                        <button
                            type="button"
                            onClick={handleDownload}
                            disabled={downloading}
                            className={toolBtn}
                            aria-label="Download document"
                            title="Download"
                        >
                            <Icon path={ICONS.download} className="h-4 w-4" strokeWidth={2} />
                            <span className="hidden sm:inline">{downloading ? '…' : 'Download'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setFullscreen((value) => !value)}
                            className={toolBtn}
                            aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                            title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                        >
                            <Icon path={fullscreen ? ICONS.collapse : ICONS.expand} className="h-4 w-4" strokeWidth={2} />
                        </button>
                    </div>
                </div>
            )}
            {body}
        </div>
    );
}

/**
 * Floating preview for a submitted document. Keeps staff inside the panel
 * instead of sending them to a new tab, and loads the private file through a
 * short-lived signed URL. The viewer adds zoom, rotate, fullscreen and
 * download controls around the file.
 */
export default function DocumentPreviewModal({ open, onClose, document, title, subtitle, actions, meta }) {
    const isImageOrPdf = Boolean(document?.file_path);
    return (
        <Modal
            open={open}
            onClose={onClose}
            title={title ?? 'Document preview'}
            subtitle={subtitle}
            maxWidth="max-w-4xl"
        >
            {meta?.length > 0 && (
                <dl className="mb-3 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 sm:grid-cols-2">
                    {meta.map((item) => (
                        <div key={item.label} className="min-w-0">
                            <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{item.label}</dt>
                            <dd className="truncate text-[12px] font-semibold text-slate-700">{item.value ?? '—'}</dd>
                        </div>
                    ))}
                </dl>
            )}
            <DocumentViewer
                filePath={document?.file_path}
                fileType={document?.file_type}
                fileName={document?.original_filename ?? document?.file_name}
                title={title ?? 'Document preview'}
                heightClass="h-[52dvh] min-h-[260px] sm:h-[62dvh]"
            />
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-center text-[11px] leading-relaxed text-slate-400 sm:text-left">
                    {isImageOrPdf
                        ? 'Private file shown through a time-limited link. Close this window when you are done.'
                        : 'No file was captured for this document.'}
                </p>
                {actions && <div className="flex shrink-0 justify-center gap-2">{actions}</div>}
            </div>
        </Modal>
    );
}
