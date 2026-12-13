import { useCallback, useEffect, useRef, useState } from 'react';

const STEPS = { intro: 'intro', live: 'live', review: 'review', preview: 'preview', done: 'done' };

const DEFAULT_CORNERS = [
    { x: 0.06, y: 0.06 },
    { x: 0.94, y: 0.06 },
    { x: 0.94, y: 0.94 },
    { x: 0.06, y: 0.94 },
];

const MAX_UPLOAD_BYTES = 1_700_000;

// Live captures are stored as WebP to keep storage small. Browsers without a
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

// Browsers differ in which constraints they honour (Safari ignores many
// `ideal` values, some Android WebViews reject `facingMode` entirely), so try
// from most to least specific instead of failing outright.
const CAMERA_CONSTRAINTS = [
    { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } },
    { audio: false, video: { facingMode: { ideal: 'environment' } } },
    { audio: false, video: { facingMode: { ideal: 'user' } } },
    { audio: false, video: true },
];

const PERMISSION_ERRORS = new Set(['NotAllowedError', 'SecurityError', 'PermissionDeniedError']);

const CAMERA_ERROR_MESSAGES = {
    NotFoundError: 'No camera was found on this device. Connect a camera or open NEAP on your phone.',
    DevicesNotFoundError: 'No camera was found on this device. Connect a camera or open NEAP on your phone.',
    NotReadableError:
        'The camera is already in use by another app or browser tab. Close it, then try again.',
    TrackStartError:
        'The camera is already in use by another app or browser tab. Close it, then try again.',
    OverconstrainedError: 'This browser could not start a suitable camera. Try another browser or device.',
    ConstraintNotSatisfiedError: 'This browser could not start a suitable camera. Try another browser or device.',
    AbortError: 'The camera stopped before it could start. Please try again.',
};

function cameraErrorMessage(error) {
    if (PERMISSION_ERRORS.has(error?.name)) {
        return 'Camera permission was denied. Allow camera access for this site in your browser settings, then try again. In Brave, also allow it from the Shields panel in the address bar.';
    }
    return CAMERA_ERROR_MESSAGES[error?.name] ?? 'The camera could not be opened on this device. Try closing other apps, then try again.';
}

async function requestCameraStream() {
    let lastError = null;
    for (const constraints of CAMERA_CONSTRAINTS) {
        try {
            return await navigator.mediaDevices.getUserMedia(constraints);
        } catch (error) {
            lastError = error;
            // A hard denial will not improve with looser constraints.
            if (PERMISSION_ERRORS.has(error?.name)) throw error;
        }
    }
    throw lastError ?? new Error('The camera could not be opened on this device.');
}

function csrfToken() {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ?? '';
}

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

function dataUrlToBlob(dataUrl) {
    const [meta, encoded = ''] = dataUrl.split(',');
    const mime = /^data:([^;]+)/.exec(meta)?.[1] ?? 'image/jpeg';
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type: mime });
}

/**
 * `canvas.toBlob` is missing in some older WebKit builds and its callback can
 * occasionally never fire, so fall back to `toDataURL` in both cases.
 */
function blobFromCanvas(canvas, quality) {
    return new Promise((resolve) => {
        let settled = false;
        const finish = (blob) => {
            if (settled) return;
            settled = true;
            resolve(blob && blob.size ? blob : dataUrlToBlob(canvas.toDataURL('image/jpeg', quality)));
        };

        if (typeof canvas.toBlob !== 'function') {
            finish(null);
            return;
        }

        canvas.toBlob((blob) => {
            // Some engines silently fall back to PNG for unknown types.
            if (blob && blob.type === CAPTURE_MIME) {
                finish(blob);
                return;
            }
            canvas.toBlob((fallback) => finish(fallback), 'image/jpeg', quality);
        }, CAPTURE_MIME, quality);

        // Never leave the modal stuck because an encoding callback died.
        setTimeout(() => finish(null), 12_000);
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

export default function CameraCaptureModal({ requirement, onClose, onSubmitted }) {
    const [step, setStep] = useState(STEPS.intro);
    const [error, setError] = useState('');
    const [sessionToken, setSessionToken] = useState(null);
    const [frame, setFrame] = useState(null);
    const [corners, setCorners] = useState(DEFAULT_CORNERS);
    const [preview, setPreview] = useState(null);
    const [quality, setQuality] = useState(null);
    const [cameraReady, setCameraReady] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const videoRef = useRef(null);
    const wrapperRef = useRef(null);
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

    async function startSession() {
        const deviceInformation = JSON.stringify({
            user_agent: navigator.userAgent,
            platform: navigator.platform ?? '',
            language: navigator.language ?? '',
            screen: `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`,
        });

        const response = await fetch(route('student.documents.session'), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'X-CSRF-TOKEN': csrfToken(),
            },
            body: JSON.stringify({
                document_type: requirement.key,
                device_information: deviceInformation,
            }),
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.token) {
            throw new Error(payload?.message ?? 'A secure capture session could not be started.');
        }

        setSessionToken(payload.token);
        return payload.token;
    }

    async function openCamera() {
        setError('');
        setPreview(null);
        setQuality(null);
        setFrame(null);
        setCorners(DEFAULT_CORNERS);
        setCameraReady(false);

        if (typeof window !== 'undefined' && window.isSecureContext === false) {
            setError('Camera capture only works over a secure HTTPS connection. Open NEAP with https:// and try again.');
            return;
        }
        if (!navigator.mediaDevices?.getUserMedia) {
            setError('Camera access is not available in this browser. Camera submission requires a secure connection and a supported browser. Try Chrome, Edge, Brave, Firefox or Safari.');
            return;
        }

        try {
            const stream = await requestCameraStream();
            streamRef.current = stream;
            setStep(STEPS.live);

            if (!sessionToken) {
                startSession().catch((sessionError) => {
                    setError(sessionError.message);
                    stopCamera();
                    setStep(STEPS.intro);
                });
            }
        } catch (cameraError) {
            setError(cameraErrorMessage(cameraError));
            setStep(STEPS.intro);
        }
    }

    useEffect(() => {
        if (step !== STEPS.live || !videoRef.current || !streamRef.current) return;
        const video = videoRef.current;
        video.srcObject = streamRef.current;
        video.muted = true;
        video.setAttribute('playsinline', 'true');
        video.setAttribute('webkit-playsinline', 'true');

        let cancelled = false;
        const markReady = () => {
            if (!cancelled && video.videoWidth > 0) setCameraReady(true);
        };
        const tryPlay = () => {
            const playback = video.play();
            if (playback?.catch) playback.catch(() => {});
        };

        video.addEventListener('loadedmetadata', markReady);
        video.addEventListener('loadeddata', markReady);
        video.addEventListener('canplay', markReady);
        tryPlay();
        // iOS can delay metadata; poll briefly instead of staying black forever.
        const poll = setInterval(() => {
            if (cancelled || video.videoWidth > 0) {
                markReady();
                clearInterval(poll);
                return;
            }
            tryPlay();
        }, 700);
        const stopPoll = setTimeout(() => {
            clearInterval(poll);
            // Let the student tap capture; captureFrame reports if no frame
            // ever arrived instead of leaving the modal looking frozen.
            if (!cancelled) setCameraReady(true);
        }, 15_000);

        return () => {
            cancelled = true;
            clearInterval(poll);
            clearTimeout(stopPoll);
            video.removeEventListener('loadedmetadata', markReady);
            video.removeEventListener('loadeddata', markReady);
            video.removeEventListener('canplay', markReady);
        };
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
        if (!warpedCanvasRef.current || !sessionToken) {
            setError('The capture session is missing. Please capture the document again.');
            return;
        }

        setSubmitting(true);
        setError('');

        try {
            const blob = await encodeWithinLimit(warpedCanvasRef.current);
            if (!blob) throw new Error('The captured image could not be encoded.');

            const form = new FormData();
            form.append('image', blob, `${requirement.key}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`);
            form.append('capture_session_token', sessionToken);
            form.append('captured_at', new Date().toISOString());
            form.append('quality_metrics', JSON.stringify(quality ?? {}));
            form.append('device_information', JSON.stringify({
                user_agent: navigator.userAgent,
                platform: navigator.platform ?? '',
                screen: `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`,
            }));

            const response = await fetch(route('student.documents.capture', requirement.key), {
                method: 'POST',
                headers: { Accept: 'application/json', 'X-CSRF-TOKEN': csrfToken() },
                body: form,
            });

            const payload = await response.json().catch(() => null);
            if (!response.ok || !payload?.ok) {
                throw new Error(payload?.message ?? 'The document could not be submitted. Please try again.');
            }

            setStep(STEPS.done);
            onSubmitted?.(payload.document);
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
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-6" role="dialog" aria-modal="true" aria-label={`Capture ${requirement.label}`}>
            <div className="w-full sm:max-w-3xl bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[100dvh] sm:max-h-[92vh]">

                {/* Header */}
                <div className="shrink-0 bg-[#0E254B] text-white px-5 py-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">Secure camera capture</p>
                        <h2 className="text-base sm:text-lg font-extrabold leading-snug mt-0.5">{requirement.label}</h2>
                    </div>
                    <button
                        type="button"
                        onClick={close}
                        className="shrink-0 p-2 -mr-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors"
                        aria-label="Close"
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto">

                    {error && (
                        <div className="mx-4 sm:mx-6 mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
                            <svg className="w-4 h-4 mt-0.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 3.75h.008v.008H12v-.008ZM21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                            </svg>
                            <span className="leading-relaxed">{error}</span>
                        </div>
                    )}

                    {/* ── INTRO ── */}
                    {step === STEPS.intro && (
                        <div className="p-5 sm:p-7 space-y-5">
                            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                                {[
                                    'Only the live camera can be used — choosing an existing photo from your gallery is not allowed.',
                                    'Place the document on a flat, well-lit surface and fit all four corners inside the frame.',
                                    'After capturing, drag the four corners to the edges of the document. You can retake until the preview is clear.',
                                    'Your submission is locked after sending and will be verified by NEAP Staff.',
                                ].map((text, index) => (
                                    <div key={index} className="flex items-start gap-2.5">
                                        <span className="w-5 h-5 rounded-full bg-[#0E254B] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">{index + 1}</span>
                                        <p className="text-[13px] text-slate-600 leading-relaxed">{text}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2.5">
                                <button
                                    type="button"
                                    onClick={openCamera}
                                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors"
                                >
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
                                    </svg>
                                    Open camera
                                </button>
                                <button
                                    type="button"
                                    onClick={close}
                                    className="px-5 py-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                                >
                                    Cancel
                                </button>
                            </div>

                            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] text-amber-800 leading-relaxed">
                                <span className="font-bold">Camera not working?</span> Bring this document to the NEAP Office, Municipal Hall, Santiago, Naujan (Mon–Fri, 8:00 AM – 5:00 PM) and a staff member will assist you. You may also continue with the other steps of your application.
                            </div>
                        </div>
                    )}

                    {/* ── LIVE CAMERA ── */}
                    {step === STEPS.live && (
                        <div className="p-4 sm:p-6 space-y-4">
                            <div className="relative rounded-2xl overflow-hidden bg-slate-900">
                                <video
                                    ref={videoRef}
                                    autoPlay
                                    playsInline
                                    muted
                                    onLoadedMetadata={(event) => {
                                        if (event.currentTarget.videoWidth > 0) setCameraReady(true);
                                    }}
                                    onCanPlay={(event) => {
                                        if (event.currentTarget.videoWidth > 0) setCameraReady(true);
                                    }}
                                    onError={(event) => {
                                        if (event.currentTarget.srcObject) {
                                            setError('The camera preview could not be played in this browser. Close the capture and try again.');
                                        }
                                    }}
                                    className="w-full max-h-[52vh] object-contain bg-slate-900"
                                />
                                <div className="absolute inset-4 sm:inset-6 rounded-xl border-2 border-dashed border-white/50 pointer-events-none" />
                                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full bg-slate-950/60 px-2.5 py-1 text-[10px] font-bold text-white/85 tracking-wide">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> LIVE CAMERA
                                </div>
                                {!cameraReady && (
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
                                        <span className="rounded-full bg-slate-950/80 px-4 py-2 text-[12px] font-semibold text-white">
                                            Starting camera…
                                        </span>
                                    </div>
                                )}
                            </div>
                            <p className="text-center text-[12px] text-slate-500">
                                Fit the whole document inside the frame. Hold steady, then capture.
                            </p>
                            <div className="flex items-center justify-center gap-6 pt-1 pb-2">
                                <button type="button" onClick={close} className="text-sm font-semibold text-slate-500 hover:text-slate-700 px-3 py-2">
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={captureFrame}
                                    disabled={!cameraReady}
                                    aria-label="Capture document"
                                    className="w-18 h-18 p-1 rounded-full border-4 border-[#0E254B] active:scale-95 transition-transform disabled:opacity-50"
                                    style={{ width: 72, height: 72 }}
                                >
                                    <span className="block w-full h-full rounded-full bg-[#0E254B]" />
                                </button>
                                <span className="w-14" />
                            </div>
                        </div>
                    )}

                    {/* ── CROP ── */}
                    {step === STEPS.review && frame && (
                        <div className="p-4 sm:p-6 space-y-4">
                            <div className="flex items-center justify-between gap-3">
                                <p className="text-sm font-bold text-[#0E254B]">Adjust the document corners</p>
                                <button
                                    type="button"
                                    onClick={() => setCorners(DEFAULT_CORNERS)}
                                    className="text-[11px] font-bold text-slate-500 hover:text-[#0E254B] px-2 py-1"
                                >
                                    Reset
                                </button>
                            </div>
                            <p className="-mt-2 text-[12px] text-slate-500">Drag each purple handle to the edge of the document. Straighten the corners as best you can.</p>

                            <div className="rounded-2xl bg-slate-900 p-3 flex items-center justify-center">
                                <div
                                    ref={wrapperRef}
                                    className="relative inline-block touch-none select-none max-w-full"
                                    onPointerMove={handlePointerMove}
                                    onPointerUp={handlePointerUp}
                                    onPointerCancel={handlePointerUp}
                                >
                                    <img
                                        ref={imageRef}
                                        src={frame.dataUrl}
                                        alt="Captured document"
                                        draggable={false}
                                        className="block max-h-[48vh] w-auto max-w-full object-contain"
                                    />
                                    <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
                                        <polygon
                                            points={corners.map((corner) => `${corner.x * 100},${corner.y * 100}`).join(' ')}
                                            fill="rgba(129, 90, 244, 0.14)"
                                            stroke="#8B5CF6"
                                            strokeWidth="0.6"
                                        />
                                    </svg>
                                    {corners.map((corner, index) => (
                                        <button
                                            key={index}
                                            type="button"
                                            onPointerDown={handlePointerDown(index)}
                                            className="absolute w-7 h-7 -ml-3.5 -mt-3.5 rounded-full bg-[#8B5CF6] border-2 border-white shadow-md touch-none"
                                            style={{ left: `${corner.x * 100}%`, top: `${corner.y * 100}%` }}
                                            aria-label={`Corner ${index + 1}`}
                                        />
                                    ))}
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                                <button
                                    type="button"
                                    onClick={retake}
                                    className="flex-1 px-5 py-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                                >
                                    Retake photo
                                </button>
                                <button
                                    type="button"
                                    onClick={buildPreview}
                                    disabled={processing}
                                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors disabled:opacity-60"
                                >
                                    {processing ? (
                                        <>
                                            <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                                            Preparing…
                                        </>
                                    ) : (
                                        <>
                                            Use this capture
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                            </svg>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* ── PREVIEW ── */}
                    {step === STEPS.preview && preview && (
                        <div className="p-4 sm:p-6 space-y-4">
                            <div className="flex items-center justify-between gap-3">
                                <p className="text-sm font-bold text-[#0E254B]">Preview before submitting</p>
                                <button type="button" onClick={retake} className="text-[11px] font-bold text-[#8B5CF6] hover:underline px-2 py-1">
                                    Retake
                                </button>
                            </div>

                            <div className="rounded-2xl bg-slate-100 p-3 flex items-center justify-center">
                                <img src={preview} alt="Document preview" className="block max-h-[46vh] w-auto max-w-full object-contain rounded-lg shadow-sm" />
                            </div>

                            <div className={`rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed ${quality?.status === 'passed' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                                <p className="font-bold">
                                    {quality?.status === 'passed' ? 'Clarity check passed' : quality?.status === 'failed' ? 'Clarity check failed' : 'Clarity check needs attention'}
                                </p>
                                {warnings.length === 0 ? (
                                    <p className="mt-1">The document looks readable. Make sure all text and seals are inside the frame.</p>
                                ) : (
                                    <ul className="mt-1 space-y-1 list-disc pl-4">
                                        {warnings.map((warning) => <li key={warning}>{warning}</li>)}
                                    </ul>
                                )}
                                <p className="mt-1.5 text-[11px] opacity-70">You can still submit — NEAP Staff will review the actual file.</p>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2.5 pt-1 pb-2">
                                <button
                                    type="button"
                                    onClick={retake}
                                    disabled={submitting}
                                    className="flex-1 px-5 py-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-60"
                                >
                                    Retake
                                </button>
                                <button
                                    type="button"
                                    onClick={submitCapture}
                                    disabled={submitting || !sessionToken}
                                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors disabled:opacity-60"
                                >
                                    {submitting ? (
                                        <>
                                            <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                                            Submitting…
                                        </>
                                    ) : (
                                        <>
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.96 11.96 0 0 1 3.598 6 12 12 0 0 0 3 9.75c0 5.592 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.57-.598-3.75h-.152c-3.196 0-6.1-1.25-8.25-3.286Z" />
                                            </svg>
                                            Submit securely
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* ── DONE ── */}
                    {step === STEPS.done && (
                        <div className="p-8 sm:p-10 text-center space-y-4">
                            <span className="inline-flex w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 items-center justify-center">
                                <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                </svg>
                            </span>
                            <div>
                                <h3 className="text-lg font-extrabold text-[#0E254B]">Document submitted</h3>
                                <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
                                    Your capture is stored privately and locked from edits. It is now <strong>pending verification</strong> by NEAP Staff.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={close}
                                className="px-6 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors"
                            >
                                Back to requirements
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
