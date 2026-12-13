import { useCallback, useEffect, useRef, useState } from 'react';
import { submitCapturedDocument } from '@/lib/data';
import { useAuth } from '@/context/AuthContext';
import { FormError } from './Form';
import { Icon, ICONS } from './icons';

const STEPS = { intro: 'intro', live: 'live', review: 'review', preview: 'preview', done: 'done' };

const DEFAULT_CORNERS = [
    { x: 0.06, y: 0.06 },
    { x: 0.94, y: 0.06 },
    { x: 0.94, y: 0.94 },
    { x: 0.06, y: 0.94 },
];

const MAX_UPLOAD_BYTES = 1_700_000;

// Live captures are stored as WebP to keep Storage small. Browsers without a
// WebP encoder fall back to JPEG automatically.
const WEBP_SUPPORTED = (() => {
    try {
        const probe = document.createElement('canvas');
        probe.width = 1;
        probe.height = 1;
        return probe.toDataURL('image/webp').startsWith('data:image/webp');
    } catch {
        return false;
    }
})();

const CAPTURE_MIME = WEBP_SUPPORTED ? 'image/webp' : 'image/jpeg';

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

/* Solve an n×n linear system with Gaussian elimination. */
function solveLinear(matrix, vector) {
    const n = vector.length;
    const a = matrix.map((row) => row.slice());
    const b = vector.slice();

    for (let col = 0; col < n; col++) {
        let pivot = col;
        for (let row = col + 1; row < n; row++) {
            if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
        }
        if (Math.abs(a[pivot][col]) < 1e-12) return null;
        [a[col], a[pivot]] = [a[pivot], a[col]];
        [b[col], b[pivot]] = [b[pivot], b[col]];

        for (let row = col + 1; row < n; row++) {
            const factor = a[row][col] / a[col][col];
            if (!factor) continue;
            for (let k = col; k < n; k++) a[row][k] -= factor * a[col][k];
            b[row] -= factor * b[col];
        }
    }

    const x = new Array(n).fill(0);
    for (let row = n - 1; row >= 0; row--) {
        let sum = b[row];
        for (let k = row + 1; k < n; k++) sum -= a[row][k] * x[k];
        x[row] = sum / a[row][row];
    }
    return x;
}

/* Map the destination rectangle onto the source quad. */
function rectToQuadHomography(width, height, quad) {
    const dest = [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height },
    ];
    const matrix = [];
    const vector = [];

    for (let i = 0; i < 4; i++) {
        const { x, y } = dest[i];
        const { x: u, y: v } = quad[i];
        matrix.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
        vector.push(u);
        matrix.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
        vector.push(v);
    }

    return solveLinear(matrix, vector);
}

function analyseCanvas(canvas) {
    const targetWidth = Math.min(260, canvas.width);
    const targetHeight = Math.max(1, Math.round(canvas.height * (targetWidth / canvas.width)));
    const sample = document.createElement('canvas');
    sample.width = targetWidth;
    sample.height = targetHeight;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, targetWidth, targetHeight);
    const { data } = ctx.getImageData(0, 0, targetWidth, targetHeight);

    const luma = new Float32Array(targetWidth * targetHeight);
    let sum = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const value = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        luma[p] = value;
        sum += value;
    }

    const count = luma.length;
    const mean = sum / Math.max(count, 1);
    let variance = 0;
    for (let i = 0; i < count; i++) variance += (luma[i] - mean) ** 2;
    const contrast = Math.sqrt(variance / Math.max(count, 1));

    let lapSum = 0;
    let lapCount = 0;
    for (let y = 1; y < targetHeight - 1; y++) {
        for (let x = 1; x < targetWidth - 1; x++) {
            const idx = y * targetWidth + x;
            const lap = 4 * luma[idx] - luma[idx - targetWidth] - luma[idx + targetWidth] - luma[idx - 1] - luma[idx + 1];
            lapSum += Math.abs(lap);
            lapCount++;
        }
    }
    const sharpness = lapCount ? lapSum / lapCount : 0;

    const indicators = [];
    if (mean < 45) indicators.push('low_brightness');
    else if (mean > 230) indicators.push('overexposed');
    if (contrast < 18) indicators.push('low_contrast');
    if (sharpness < 4) indicators.push('possible_blur');

    return {
        status: indicators.length === 0 ? 'passed' : mean < 20 ? 'failed' : 'review_required',
        brightness: Math.round(mean),
        contrast: Math.round(contrast),
        sharpness: Math.round(sharpness),
        indicators,
    };
}

function blobFromCanvas(canvas, quality) {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => {
            // Some engines silently fall back to PNG for unknown types.
            if (blob && blob.type === CAPTURE_MIME) {
                resolve(blob);
                return;
            }
            canvas.toBlob(resolve, 'image/jpeg', quality);
        }, CAPTURE_MIME, quality);
    });
}

async function encodeWithinLimit(canvas) {
    let source = canvas;

    for (const scale of [1, 0.85, 0.7]) {
        if (scale !== 1) {
            const scaled = document.createElement('canvas');
            scaled.width = Math.round(canvas.width * scale);
            scaled.height = Math.round(canvas.height * scale);
            const ctx = scaled.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, scaled.width, scaled.height);
            ctx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
            source = scaled;
        }

        for (let quality = 0.9; quality >= 0.5; quality -= 0.1) {
            const blob = await blobFromCanvas(source, quality);
            if (blob && blob.size <= MAX_UPLOAD_BYTES) return blob;
        }
    }

    return blobFromCanvas(source, 0.5);
}

function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = dataUrl;
    });
}

const QUALITY_MESSAGES = {
    low_brightness: 'Too dark — move somewhere brighter or turn on a light.',
    overexposed: 'Too bright or glaring — avoid direct light on the document.',
    low_contrast: 'Low contrast — place the document on a plain surface.',
    possible_blur: 'Looks blurry — hold the phone steady and tap to focus.',
};

export default function CameraCaptureModal({ requirement, application, onClose, onSubmitted }) {
    const { user } = useAuth();
    const [step, setStep] = useState(STEPS.intro);
    const [error, setError] = useState('');
    const [frame, setFrame] = useState(null);
    const [corners, setCorners] = useState(DEFAULT_CORNERS);
    const [preview, setPreview] = useState(null);
    const [quality, setQuality] = useState(null);
    const [processing, setProcessing] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const videoRef = useRef(null);
    const imageRef = useRef(null);
    const streamRef = useRef(null);
    const warpedCanvasRef = useRef(null);
    const dragIndex = useRef(null);

    const stopCamera = useCallback(() => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
    }, []);

    useEffect(() => () => stopCamera(), [stopCamera]);

    // Lock page scroll while the capture overlay is open.
    useEffect(() => {
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previous;
        };
    }, []);

    async function openCamera() {
        setError('');
        setPreview(null);
        setQuality(null);
        setFrame(null);
        setCorners(DEFAULT_CORNERS);
        warpedCanvasRef.current = null;

        if (!navigator.mediaDevices?.getUserMedia) {
            setError('Camera access is not available in this browser. Camera submission requires HTTPS and a supported browser.');
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                },
            });

            streamRef.current = stream;
            setStep(STEPS.live);
        } catch (cameraError) {
            const denied = cameraError?.name === 'NotAllowedError' || cameraError?.name === 'SecurityError';
            setError(
                denied
                    ? 'Camera permission was denied. Allow camera access in your browser settings, then try again.'
                    : 'The camera could not be opened on this device.'
            );
            setStep(STEPS.intro);
        }
    }

    useEffect(() => {
        if (step !== STEPS.live || !videoRef.current || !streamRef.current) return;
        const video = videoRef.current;
        video.srcObject = streamRef.current;
        video.play().catch(() => {});
    }, [step]);

    function captureFrame() {
        const video = videoRef.current;
        if (!video || !video.videoWidth) {
            setError('The camera is still starting. Please wait a moment and try again.');
            return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);

        setFrame({
            dataUrl: canvas.toDataURL('image/jpeg', 0.95),
            width: canvas.width,
            height: canvas.height,
        });
        setCorners(DEFAULT_CORNERS);
        stopCamera();
        setStep(STEPS.review);
    }

    function handlePointerDown(index) {
        return (event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture?.(event.pointerId);
            dragIndex.current = index;
        };
    }

    function handlePointerMove(event) {
        if (dragIndex.current === null) return;
        const rect = imageRef.current?.getBoundingClientRect();
        if (!rect) return;

        const x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
        const y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
        const index = dragIndex.current;
        setCorners((previous) => previous.map((corner, i) => (i === index ? { x, y } : corner)));
    }

    function handlePointerUp() {
        dragIndex.current = null;
    }

    async function buildPreview() {
        if (!frame) return;
        setProcessing(true);
        setError('');

        try {
            const image = await loadImage(frame.dataUrl);
            const quad = corners.map((corner) => ({
                x: corner.x * frame.width,
                y: corner.y * frame.height,
            }));

            const quadWidth = (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) / 2;
            const quadHeight = (distance(quad[0], quad[3]) + distance(quad[1], quad[2])) / 2;

            let outWidth = clamp(Math.round(quadWidth), 900, 1600);
            let outHeight = Math.round(outWidth * (quadHeight / Math.max(quadWidth, 1)));
            if (outHeight > 2200) {
                outWidth = Math.round(outWidth * (2200 / outHeight));
                outHeight = 2200;
            }

            const canvas = document.createElement('canvas');
            canvas.width = outWidth;
            canvas.height = outHeight;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outWidth, outHeight);

            const homography = rectToQuadHomography(outWidth, outHeight, quad);
            if (!homography) throw new Error('The selected area could not be adjusted. Move the corners and try again.');

            const sourceCanvas = document.createElement('canvas');
            sourceCanvas.width = frame.width;
            sourceCanvas.height = frame.height;
            const sourceCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
            sourceCtx.drawImage(image, 0, 0);
            const sourceData = sourceCtx.getImageData(0, 0, frame.width, frame.height).data;

            const output = ctx.getImageData(0, 0, outWidth, outHeight);
            const out = output.data;
            out.fill(255);

            const [h0, h1, h2, h3, h4, h5, h6, h7] = homography;

            for (let y = 0; y < outHeight; y++) {
                const hy = h7 * y + 1;
                const rowOffset = y * outWidth * 4;
                for (let x = 0; x < outWidth; x++) {
                    const denominator = h6 * x + hy;
                    if (denominator === 0) continue;
                    const u = (h0 * x + h1 * y + h2) / denominator;
                    const v = (h3 * x + h4 * y + h5) / denominator;
                    if (u < 0 || v < 0 || u >= frame.width || v >= frame.height) continue;

                    const sx = u | 0;
                    const sy = v | 0;
                    const sourceIndex = (sy * frame.width + sx) * 4;
                    const targetIndex = rowOffset + x * 4;
                    out[targetIndex] = sourceData[sourceIndex];
                    out[targetIndex + 1] = sourceData[sourceIndex + 1];
                    out[targetIndex + 2] = sourceData[sourceIndex + 2];
                    out[targetIndex + 3] = 255;
                }
            }

            ctx.putImageData(output, 0, 0);
            warpedCanvasRef.current = canvas;
            setQuality(analyseCanvas(canvas));
            setPreview(canvas.toDataURL('image/jpeg', 0.9));
            setStep(STEPS.preview);
        } catch (previewError) {
            setError(previewError.message ?? 'The preview could not be prepared.');
        } finally {
            setProcessing(false);
        }
    }

    async function submitCapture() {
        if (!warpedCanvasRef.current) {
            setError('The capture is missing. Please capture the document again.');
            return;
        }
        if (!application) {
            setError('Start your scholarship application before capturing documents.');
            return;
        }

        setSubmitting(true);
        setError('');

        try {
            const blob = await encodeWithinLimit(warpedCanvasRef.current);
            if (!blob) throw new Error('The captured image could not be encoded.');

            const document = await submitCapturedDocument({
                user,
                application,
                requirement,
                blob,
                quality,
                capturedAt: new Date().toISOString(),
            });

            setStep(STEPS.done);
            onSubmitted?.(document);
        } catch (submitError) {
            setError(submitError.message ?? 'The document could not be submitted.');
        } finally {
            setSubmitting(false);
        }
    }

    function retake() {
        warpedCanvasRef.current = null;
        setPreview(null);
        setQuality(null);
        openCamera();
    }

    function close() {
        stopCamera();
        onClose?.();
    }

    const warnings = (quality?.indicators ?? []).map((key) => QUALITY_MESSAGES[key]).filter(Boolean);

    return (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={`Capture ${requirement.label}`}>
            <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[92vh] sm:max-w-3xl sm:rounded-3xl">
                <div className="flex shrink-0 items-start justify-between gap-3 bg-[#0E254B] px-5 py-4 text-white">
                    <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">Secure camera capture</p>
                        <h2 className="mt-0.5 text-base font-extrabold leading-snug sm:text-lg">{requirement.label}</h2>
                    </div>
                    <button type="button" onClick={close} className="-mr-1 shrink-0 rounded-lg p-2 text-white/60 transition-colors hover:bg-white/10 hover:text-white" aria-label="Close">
                        <Icon path={ICONS.x} className="h-5 w-5" strokeWidth={2} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto">
                    {error && (
                        <div className="mx-4 mt-4 sm:mx-6">
                            <FormError>{error}</FormError>
                        </div>
                    )}

                    {step === STEPS.intro && (
                        <div className="space-y-5 p-5 sm:p-7">
                            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                                {[
                                    'Only the live camera can be used — choosing a photo from your gallery is not allowed.',
                                    'Place the document on a flat, well-lit surface and fit all four corners inside the frame.',
                                    'After capturing, drag the four corners to the edges of the document. Retake until the preview is clear.',
                                    'Submissions are stored privately and verified by NEAP Staff. Verified documents are locked.',
                                ].map((line, index) => (
                                    <div key={index} className="flex items-start gap-2.5">
                                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0E254B] text-[10px] font-bold text-white">{index + 1}</span>
                                        <p className="text-[13px] leading-relaxed text-slate-600">{line}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-[12px] leading-relaxed text-blue-700">
                                {requirement.description}
                                {requirement.instructions && <span className="mt-1 block text-blue-600/80">{requirement.instructions}</span>}
                            </div>

                            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                <button type="button" onClick={close} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                    Cancel
                                </button>
                                <button type="button" onClick={openCamera} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73]">
                                    <Icon path={ICONS.camera} className="h-4 w-4" />
                                    Open camera
                                </button>
                            </div>
                        </div>
                    )}

                    {step === STEPS.live && (
                        <div className="bg-black">
                            <div className="relative">
                                <video ref={videoRef} playsInline muted autoPlay className="max-h-[60dvh] w-full object-contain" />
                                <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-white/70" />
                            </div>
                            <div className="flex items-center justify-between gap-3 bg-slate-950 px-5 py-4">
                                <p className="text-[12px] leading-snug text-white/60">Fill the frame with the document and keep it steady.</p>
                                <button type="button" onClick={captureFrame} className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#0E254B] hover:bg-slate-100">
                                    <Icon path={ICONS.camera} className="h-4 w-4" />
                                    Capture
                                </button>
                            </div>
                        </div>
                    )}

                    {step === STEPS.review && frame && (
                        <div className="p-4 sm:p-6">
                            <p className="mb-3 text-[12px] leading-relaxed text-slate-500">
                                Drag each corner to the edges of the document. Everything outside the shape is cropped out.
                            </p>
                            <div
                                className="relative mx-auto select-none overflow-hidden rounded-xl bg-slate-900"
                                onPointerMove={handlePointerMove}
                                onPointerUp={handlePointerUp}
                                onPointerCancel={handlePointerUp}
                            >
                                <img ref={imageRef} src={frame.dataUrl} alt="Captured document" className="block max-h-[58dvh] w-full object-contain" draggable={false} />
                                <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                                    <polygon
                                        points={corners.map((corner) => `${corner.x * 100},${corner.y * 100}`).join(' ')}
                                        fill="rgba(44,107,168,0.18)"
                                        stroke="#60A5FA"
                                        strokeWidth="0.6"
                                    />
                                </svg>
                                {corners.map((corner, index) => (
                                    <button
                                        key={index}
                                        type="button"
                                        onPointerDown={handlePointerDown(index)}
                                        style={{ left: `${corner.x * 100}%`, top: `${corner.y * 100}%` }}
                                        className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-white bg-[#2C6BA8] shadow-lg"
                                        aria-label={`Corner ${index + 1}`}
                                    />
                                ))}
                            </div>

                            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                <button type="button" onClick={openCamera} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                    Retake photo
                                </button>
                                <button type="button" onClick={buildPreview} disabled={processing} className="rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73] disabled:opacity-60">
                                    {processing ? 'Adjusting…' : 'Use this photo'}
                                </button>
                            </div>
                        </div>
                    )}

                    {step === STEPS.preview && preview && (
                        <div className="p-4 sm:p-6">
                            <img src={preview} alt="Document preview" className="mx-auto block max-h-[50dvh] rounded-xl border border-slate-200 bg-white object-contain" />

                            {warnings.length > 0 ? (
                                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] leading-relaxed text-amber-800">
                                    {warnings.map((warning) => (
                                        <p key={warning}>• {warning}</p>
                                    ))}
                                    <p className="mt-1 text-amber-700/80">You can still submit, but NEAP Staff may ask for a clearer capture.</p>
                                </div>
                            ) : (
                                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-[12px] font-semibold text-emerald-700">
                                    Image quality looks good — brightness and sharpness checks passed.
                                </div>
                            )}

                            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                <button type="button" onClick={retake} disabled={submitting} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">
                                    Retake
                                </button>
                                <button type="button" onClick={submitCapture} disabled={submitting} className="rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73] disabled:opacity-60">
                                    {submitting ? 'Submitting securely…' : 'Submit document'}
                                </button>
                            </div>
                        </div>
                    )}

                    {step === STEPS.done && (
                        <div className="p-8 text-center">
                            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white">
                                <Icon path={ICONS.check} className="h-7 w-7" strokeWidth={2.5} />
                            </span>
                            <h3 className="mt-4 text-lg font-extrabold text-slate-900">Document submitted</h3>
                            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
                                {requirement.label} was stored securely and is now waiting for NEAP Staff verification. This submission is locked while under review.
                            </p>
                            <button type="button" onClick={close} className="mt-6 rounded-xl bg-[#0E254B] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#143D73]">
                                Done
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
