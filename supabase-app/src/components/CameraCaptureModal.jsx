import { useCallback, useEffect, useRef, useState } from 'react';
import { rpcErrorMessage, sha256Hex, startCaptureSession, submitCapturedDocument } from '@/lib/data';
import { screenDocumentCapture, visionMessages } from '@/lib/documentVision';
import { GOVERNMENT_ID_TYPES } from '@/constants/scholarship';
import { useAuth } from '@/context/AuthContext';
import { FormError, Spinner } from './Form';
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

/** Capture-session failures that a fresh server session can recover from. */
function isSessionError(error) {
    const codes = [error?.code, error?.rpcCode, error?.prerequisite];
    return codes.some((code) => code === 'SESSION_EXPIRED' || code === 'SESSION_USED' || code === 'NEAP_SESSION_EXPIRED' || code === 'NEAP_SESSION_USED');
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
    let brightCount = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const value = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        luma[p] = value;
        sum += value;
        if (value >= 246) brightCount++;
    }

    const count = luma.length;
    const mean = sum / Math.max(count, 1);
    const glareRatio = brightCount / Math.max(count, 1);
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
    if (glareRatio > 0.18 && mean <= 245) indicators.push('glare');
    if (contrast < 18) indicators.push('low_contrast');
    if (sharpness < 4) indicators.push('possible_blur');

    const severe = mean < 20 || mean > 245 || sharpness < 1.5;

    return {
        status: indicators.length === 0 ? 'passed' : severe ? 'failed' : 'review_required',
        brightness: Math.round(mean),
        contrast: Math.round(contrast),
        sharpness: Math.round(sharpness),
        glare: Math.round(glareRatio * 100),
        indicators,
    };
}

/**
 * Lightweight guidance for the live viewfinder: samples a small frame and
 * reports lighting, glare and steadiness so the hint can update in place.
 */
function sampleLiveQuality(video) {
    try {
        if (!video || !video.videoWidth || !video.videoHeight) return null;
        const width = 120;
        const height = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * width));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);

        const luma = new Float32Array(width * height);
        let sum = 0;
        let bright = 0;
        let count = 0;
        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
            const value = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            luma[p] = value;
            sum += value;
            if (value >= 246) bright++;
            count++;
        }
        const mean = sum / Math.max(count, 1);
        const brightRatio = bright / Math.max(count, 1);

        let lapSum = 0;
        let lapCount = 0;
        for (let y = 1; y < height - 1; y++) {
            for (let x = 1; x < width - 1; x++) {
                const idx = y * width + x;
                const lap = 4 * luma[idx] - luma[idx - width] - luma[idx + width] - luma[idx - 1] - luma[idx + 1];
                lapSum += Math.abs(lap);
                lapCount++;
            }
        }
        const sharpness = lapCount ? lapSum / lapCount : 0;
        return { mean, brightRatio, sharpness };
    } catch {
        return null;
    }
}

/**
 * Look for a bright document against a darker background and suggest corners.
 * This is only a starting point — the student can still drag every corner.
 */
function detectDocumentCorners(canvas) {
    try {
        const width = 80;
        const height = Math.max(1, Math.round((canvas.height / canvas.width) * width));
        const sample = document.createElement('canvas');
        sample.width = width;
        sample.height = height;
        const ctx = sample.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(canvas, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);

        const luma = new Float32Array(width * height);
        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
            luma[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }

        const borderX = Math.max(1, Math.round(width * 0.06));
        const borderY = Math.max(1, Math.round(height * 0.06));
        let borderSum = 0;
        let borderCount = 0;
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (x < borderX || x >= width - borderX || y < borderY || y >= height - borderY) {
                    borderSum += luma[y * width + x];
                    borderCount++;
                }
            }
        }
        const borderMean = borderSum / Math.max(borderCount, 1);

        const cx0 = Math.round(width * 0.3);
        const cx1 = Math.round(width * 0.7);
        const cy0 = Math.round(height * 0.3);
        const cy1 = Math.round(height * 0.7);
        let centerSum = 0;
        let centerCount = 0;
        for (let y = cy0; y < cy1; y++) {
            for (let x = cx0; x < cx1; x++) {
                centerSum += luma[y * width + x];
                centerCount++;
            }
        }
        const centerMean = centerSum / Math.max(centerCount, 1);
        if (centerMean - borderMean < 14) return null;

        const threshold = borderMean + (centerMean - borderMean) * 0.45;
        const colCount = new Uint16Array(width);
        const rowCount = new Uint16Array(height);
        let maskCount = 0;
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (luma[y * width + x] >= threshold) {
                    colCount[x]++;
                    rowCount[y]++;
                    maskCount++;
                }
            }
        }
        const areaRatio = maskCount / (width * height);
        if (areaRatio < 0.12 || areaRatio > 0.97) return null;

        const minCol = Math.max(1, Math.round(height * 0.18));
        const minRow = Math.max(1, Math.round(width * 0.18));
        let left = 0;
        let right = width - 1;
        let top = 0;
        let bottom = height - 1;
        while (left < width && colCount[left] < minCol) left++;
        while (right > left && colCount[right] < minCol) right--;
        while (top < height && rowCount[top] < minRow) top++;
        while (bottom > top && rowCount[bottom] < minRow) bottom--;
        if (right - left < width * 0.2 || bottom - top < height * 0.2) return null;

        const pad = 0.01;
        const x0 = clamp(left / width - pad, 0, 1);
        const y0 = clamp(top / height - pad, 0, 1);
        const x1 = clamp((right + 1) / width + pad, 0, 1);
        const y1 = clamp((bottom + 1) / height + pad, 0, 1);
        const touchesEdge = left <= 1 || top <= 1 || right >= width - 2 || bottom >= height - 2;

        return {
            corners: [
                { x: x0, y: y0 },
                { x: x1, y: y0 },
                { x: x1, y: y1 },
                { x: x0, y: y1 },
            ],
            touchesEdge,
        };
    } catch {
        return null;
    }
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

        // Never leave the modal stuck on "Screening" because a callback died.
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

/**
 * Warp the area inside the four dragged corners into an upright rectangle.
 * Returns the canvas at print-friendly resolution (900–1600px wide).
 */
async function warpFrame(frame, corners) {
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
    return canvas;
}

/**
 * Stack the two sides of a card into one upload image (front on top). The
 * provider still receives both sides separately so it can compare them.
 */
function composeSides(front, back) {
    const gapFor = (width) => Math.max(12, Math.round(width * 0.01));
    const heightFor = (width) =>
        Math.round(front.height * (width / front.width)) + Math.round(back.height * (width / back.width)) + gapFor(width);

    let width = Math.min(1600, Math.max(front.width, back.width, 900));
    // Keep unusually tall cards (for example a portrait back side) within a
    // sensible upload height without dropping below a readable width.
    const MAX_TOTAL_HEIGHT = 2600;
    if (heightFor(width) > MAX_TOTAL_HEIGHT) {
        width = Math.max(600, Math.floor(width * (MAX_TOTAL_HEIGHT / heightFor(width))));
    }

    const frontHeight = Math.round(front.height * (width / front.width));
    const backHeight = Math.round(back.height * (width / back.width));
    const gap = gapFor(width);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = frontHeight + backHeight + gap;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(front, 0, 0, width, frontHeight);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, frontHeight, width, gap);
    ctx.drawImage(back, 0, frontHeight + gap, width, backHeight);
    return canvas;
}

const QUALITY_MESSAGES = {
    low_brightness: 'Too dark — move somewhere brighter or turn on a light.',
    overexposed: 'Too bright — avoid direct light on the document.',
    glare: 'Glare is covering part of the document — tilt the phone or move away from direct light.',
    low_contrast: 'Low contrast — place the document on a plain surface.',
    possible_blur: 'Looks blurry — hold the phone steady and tap to focus.',
};

const SCREENING_TONES = {
    accepted: {
        box: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        title: 'text-emerald-900',
        label: 'Photo looks good',
        note: 'You can submit now. NEAP Staff still verify every document.',
    },
    review_required: {
        box: 'border-amber-200 bg-amber-50 text-amber-800',
        title: 'text-amber-900',
        label: 'This photo needs a closer look',
        note: 'You can submit now — NEAP Staff will review it carefully. Retake if you want a clearer photo.',
    },
    rejected: {
        box: 'border-red-200 bg-red-50 text-red-800',
        title: 'text-red-900',
        label: 'This photo cannot be submitted',
        note: 'Retake with the camera. Use the physical paper document or ID — screenshots, photos of screens and edited or generated images are not accepted. Printed or photocopied paper is fine.',
    },
    unavailable: {
        box: 'border-slate-200 bg-slate-50 text-slate-600',
        title: 'text-slate-700',
        label: 'Automatic check unavailable',
        note: 'You can still submit. NEAP Staff will review this photo manually.',
    },
};

function ScreeningPanel({ result }) {
    if (!result || result.status === 'checking') return null;

    const tone = SCREENING_TONES[result.status] ?? SCREENING_TONES.unavailable;
    const lines = visionMessages(result);

    return (
        <div className={`mt-3 rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed ${tone.box}`} aria-live="polite">
            <p className={`font-bold ${tone.title}`}>{tone.label}</p>
            {lines.length > 0 ? (
                <div className="mt-1 space-y-0.5">
                    {lines.map((line) => <p key={line}>• {line}</p>)}
                </div>
            ) : (
                result.summary && <p className="mt-0.5">{result.summary}</p>
            )}
            <p className="mt-1.5 text-[11px] opacity-80">{tone.note}</p>
        </div>
    );
}

export default function CameraCaptureModal({ requirement, application, onClose, onSubmitted }) {
    const { user } = useAuth();
    const twoSided = requirement.sides === 2;
    const [step, setStep] = useState(STEPS.intro);
    const [error, setError] = useState('');
    const [frame, setFrame] = useState(null);
    const [side, setSide] = useState('front');
    const [idType, setIdType] = useState('');
    const [frontPreview, setFrontPreview] = useState(null);
    const [corners, setCorners] = useState(DEFAULT_CORNERS);
    const [preview, setPreview] = useState(null);
    const [quality, setQuality] = useState(null);
    const [screening, setScreening] = useState(null);
    const [cameraReady, setCameraReady] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [edgeWarning, setEdgeWarning] = useState('');
    const [liveHint, setLiveHint] = useState('');
    const [focusPoint, setFocusPoint] = useState(null);

    const videoRef = useRef(null);
    const imageRef = useRef(null);
    const streamRef = useRef(null);
    const warpedCanvasRef = useRef(null);
    const frontCanvasRef = useRef(null);
    const dragIndex = useRef(null);
    const previewMetaRef = useRef(null);
    const screenRequest = useRef(0);
    const focusTimer = useRef(null);
    const sessionRef = useRef(null);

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

    /**
     * Ask the server for a fresh capture session (start_capture_session RPC)
     * before the camera opens. The token is handed to submit_document_version
     * on submission. Returns false when the session cannot be started so the
     * student sees the reason inline instead of a camera that cannot submit.
     */
    async function beginSession() {
        sessionRef.current = null;
        if (!application?.id) return true;
        try {
            const started = await startCaptureSession(
                application.id,
                requirement.key,
                twoSided && idType ? { declared_id_type: idType } : undefined
            );
            if (started?.token) {
                sessionRef.current = { token: started.token, expires_at: started.expires_at ?? null };
            }
            return true;
        } catch (sessionError) {
            setError(rpcErrorMessage(sessionError, 'Could not start a secure capture session. Please try again.'));
            setStep(STEPS.intro);
            return false;
        }
    }

    // Lock page scroll while the capture overlay is open.
    useEffect(() => {
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previous;
        };
    }, []);

    /**
     * Open the live camera without discarding an already captured side. Used
     * for the second side of a two-sided requirement.
     */
    async function startCamera() {
        setError('');
        setCameraReady(false);

        if (typeof window !== 'undefined' && window.isSecureContext === false) {
            setError('Camera capture only works over a secure HTTPS connection. Open NEAP with https:// and try again.');
            setStep(STEPS.intro);
            return false;
        }
        if (!navigator.mediaDevices?.getUserMedia) {
            setError('Camera access is not available in this browser. Camera submission requires HTTPS and a supported browser. Try Chrome, Edge, Brave, Firefox or Safari.');
            setStep(STEPS.intro);
            return false;
        }

        try {
            const stream = await requestCameraStream();
            streamRef.current = stream;
            // Ask phones that support it to keep focus continuous while the
            // student moves the document. Ignored on browsers that can't.
            try {
                const track = stream.getVideoTracks?.()[0];
                const capabilities = track?.getCapabilities?.();
                if (capabilities?.focusMode?.includes?.('continuous')) {
                    await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
                }
            } catch {
                /* Focus control is optional. */
            }
            setStep(STEPS.live);
            return true;
        } catch (cameraError) {
            setError(cameraErrorMessage(cameraError));
            setStep(STEPS.intro);
            return false;
        }
    }

    async function openCamera() {
        setPreview(null);
        setQuality(null);
        setScreening(null);
        setFrame(null);
        setSide('front');
        setFrontPreview(null);
        setCorners(DEFAULT_CORNERS);
        setEdgeWarning('');
        setFocusPoint(null);
        setLiveHint('');
        frontCanvasRef.current = null;
        warpedCanvasRef.current = null;
        previewMetaRef.current = null;
        screenRequest.current += 1;
        if (await beginSession()) await startCamera();
    }

    /** Reopen the camera for the next side or a retake with a fresh session. */
    async function resumeCamera() {
        if (await beginSession()) await startCamera();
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
            // Let the student tap Capture; captureFrame reports if no frame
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

    // Update a short guidance hint while the live view is open.
    useEffect(() => {
        if (step !== STEPS.live || !cameraReady) {
            setLiveHint('');
            return undefined;
        }
        const update = () => {
            const metrics = sampleLiveQuality(videoRef.current);
            let hint = twoSided
                ? side === 'front'
                    ? 'Front side: fit all four corners inside the frame.'
                    : 'Back side: fit all four corners inside the frame.'
                : 'Fit the whole document inside the frame — all four corners visible.';
            if (metrics) {
                if (metrics.mean < 55) hint = 'Improve lighting — move somewhere brighter.';
                else if (metrics.mean > 228) hint = 'Too bright — avoid direct light on the document.';
                else if (metrics.brightRatio > 0.22) hint = 'Avoid glare — tilt the phone or move away from direct light.';
                else if (metrics.sharpness < 1.6) hint = 'Hold your phone steady and tap to focus.';
            }
            setLiveHint(hint);
        };
        update();
        const timer = setInterval(update, 700);
        return () => clearInterval(timer);
    }, [step, cameraReady, side, twoSided]);

    useEffect(() => () => {
        if (focusTimer.current) clearTimeout(focusTimer.current);
    }, []);

    async function handleFocusTap(event) {
        const rect = event.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        setFocusPoint({
            x: ((event.clientX - rect.left) / rect.width) * 100,
            y: ((event.clientY - rect.top) / rect.height) * 100,
        });
        if (focusTimer.current) clearTimeout(focusTimer.current);
        focusTimer.current = setTimeout(() => setFocusPoint(null), 900);

        const track = streamRef.current?.getVideoTracks?.()[0];
        if (!track?.applyConstraints) return;
        try {
            const capabilities = track.getCapabilities?.();
            if (capabilities?.focusMode?.includes?.('continuous')) {
                await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
            }
        } catch {
            /* Tap-to-focus is optional on many phones. */
        }
    }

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

        // Suggest a crop around the detected document; the student can still
        // drag every corner on the next step.
        const detected = detectDocumentCorners(canvas);
        setFrame({
            dataUrl: canvas.toDataURL('image/jpeg', 0.95),
            width: canvas.width,
            height: canvas.height,
        });
        setCorners(detected?.corners ?? DEFAULT_CORNERS);
        setEdgeWarning(
            detected?.touchesEdge
                ? 'The document may be cut off at the edge of the photo — retake if you cannot see all four corners.'
                : '',
        );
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

    /**
     * Prepare the exact upload blob once, then screen it before the student
     * can submit. The same blob and hash are reused by submitCapture so the
     * duplicate check matches the file that is actually stored. For a
     * two-sided ID the upload is the composite, while the provider receives
     * the front and back separately.
     */
    async function runScreening({ uploadCanvas, frontCanvas, backCanvas = null, declaredIdType = '' }) {
        const requestId = screenRequest.current + 1;
        screenRequest.current = requestId;
        previewMetaRef.current = null;
        setScreening({ status: 'checking' });

        try {
            const blob = await encodeWithinLimit(uploadCanvas);
            if (requestId !== screenRequest.current) return;
            if (!blob) throw new Error('The captured image could not be encoded.');

            const hash = await sha256Hex(blob);
            if (requestId !== screenRequest.current) return;
            previewMetaRef.current = { blob, sha256: hash };

            // Selfies of a guardian holding an ID are not screenable by the
            // document-vision model — let the student submit without waiting.
            if (requirement.skipScreening) {
                setScreening({
                    status: 'accepted',
                    indicators: [],
                    summary: 'You can submit now. NEAP Staff will review this photo manually.',
                    duplicate: false,
                });
                return;
            }

            const result = await screenDocumentCapture({ canvas: frontCanvas, backCanvas, declaredIdType, requirement, application, sha256: hash });
            if (requestId !== screenRequest.current) return;
            setScreening(result);
        } catch (screenError) {
            if (requestId !== screenRequest.current) return;
            setScreening({
                status: 'unavailable',
                indicators: [],
                summary: screenError.message ?? 'Screening could not be completed.',
                duplicate: false,
            });
        }
    }

    async function buildPreview() {
        if (!frame) return;
        setProcessing(true);
        setError('');

        try {
            const warped = await warpFrame(frame, corners);

            // Two-sided requirements: keep the front, reopen the camera and
            // capture the back before screening and submitting once.
            if (twoSided && side === 'front') {
                frontCanvasRef.current = warped;
                setFrontPreview(warped.toDataURL('image/jpeg', 0.85));
                setFrame(null);
                setCorners(DEFAULT_CORNERS);
                setEdgeWarning('');
                setSide('back');
                await resumeCamera();
                return;
            }

            const backCanvas = twoSided ? warped : null;
            const finalCanvas = twoSided && frontCanvasRef.current ? composeSides(frontCanvasRef.current, warped) : warped;

            warpedCanvasRef.current = finalCanvas;
            setQuality(analyseCanvas(finalCanvas));
            setPreview(finalCanvas.toDataURL('image/jpeg', 0.9));
            setStep(STEPS.preview);
            runScreening({
                uploadCanvas: finalCanvas,
                frontCanvas: twoSided && frontCanvasRef.current ? frontCanvasRef.current : finalCanvas,
                backCanvas,
                declaredIdType: twoSided ? idType : '',
            });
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
        if (!screening || screening.status === 'checking') {
            setError('Wait for the photo check to finish, then submit again.');
            return;
        }
        if (screening.status === 'rejected') {
            setError('This photo was not accepted. Retake the document with the camera.');
            return;
        }
        if (quality?.status === 'failed') {
            setError('Retake the photo — it did not pass the basic quality check.');
            return;
        }

        setSubmitting(true);
        setError('');

        try {
            let blob = previewMetaRef.current?.blob;
            let hash = previewMetaRef.current?.sha256;
            if (!blob) {
                blob = await encodeWithinLimit(warpedCanvasRef.current);
                if (!blob) throw new Error('The captured image could not be encoded.');
            }
            if (!hash) hash = await sha256Hex(blob);

            const payload = {
                user,
                application,
                requirement,
                blob,
                sha256: hash,
                quality,
                vision: screening,
                capturedAt: new Date().toISOString(),
                declaredIdType: twoSided ? idType : '',
            };

            let document;
            try {
                document = await submitCapturedDocument({ ...payload, sessionToken: sessionRef.current?.token });
            } catch (firstError) {
                if (!isSessionError(firstError)) throw firstError;
                // The capture session expired or was already consumed. Start a
                // fresh server session and submit once more.
                const fresh = await startCaptureSession(
                    application.id,
                    requirement.key,
                    twoSided && idType ? { declared_id_type: idType } : undefined
                );
                if (!fresh?.token) throw firstError;
                sessionRef.current = { token: fresh.token, expires_at: fresh.expires_at ?? null };
                document = await submitCapturedDocument({ ...payload, sessionToken: fresh.token });
            }

            setStep(STEPS.done);
            onSubmitted?.(document);
        } catch (submitError) {
            setError(rpcErrorMessage(submitError, 'The document could not be submitted. Please try again.'));
        } finally {
            setSubmitting(false);
        }
    }

    /** Retake only the back side; the captured front is kept. */
    function retakeCurrentSide() {
        if (twoSided && side === 'back' && frontCanvasRef.current) {
            setFrame(null);
            setCorners(DEFAULT_CORNERS);
            setEdgeWarning('');
            setError('');
            resumeCamera();
            return;
        }
        retake();
    }

    function retake() {
        openCamera();
    }

    function close() {
        stopCamera();
        onClose?.();
    }

    const warnings = (quality?.indicators ?? []).map((key) => QUALITY_MESSAGES[key]).filter(Boolean);
    const screeningPending = !screening || screening.status === 'checking';
    const screeningBlocked = screening?.status === 'rejected';
    const qualityFailed = quality?.status === 'failed';
    const mustRetake = screeningBlocked || qualityFailed;
    const idTypeMissing = twoSided && !idType;

    return (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={`Capture ${requirement.label}`}>
            <div className="flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[92vh] sm:max-w-3xl sm:rounded-3xl">
                <div className="flex shrink-0 items-start justify-between gap-3 bg-[#0E254B] px-5 py-4 text-white">
                    <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">Live camera</p>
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
                                {(twoSided
                                    ? [
                                        'Use the live camera — photos from your gallery are not accepted.',
                                        'This ID takes two steps: capture the front first, then the back of the same card.',
                                        'Place it on a flat, well-lit surface and keep all four corners inside the frame.',
                                        'Check the photo, adjust the crop if needed, then submit.',
                                        'NEAP Staff verify every submission before it is marked Verified.',
                                    ]
                                    : [
                                        'Use the live camera — photos from your gallery are not accepted.',
                                        'Place the document on a flat, well-lit surface and keep all four corners inside the frame.',
                                        'Check the photo, adjust the crop if needed, then submit.',
                                        'NEAP Staff verify every submission before it is marked Verified.',
                                    ]).map((line, index) => (
                                    <div key={index} className="flex items-start gap-2.5">
                                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0E254B] text-[10px] font-bold text-white">{index + 1}</span>
                                        <p className="text-[13px] leading-relaxed text-slate-600">{line}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-[12px] leading-relaxed text-blue-700">
                                {requirement.description}
                                {requirement.instructions && (
                                    <details className="mt-1.5">
                                        <summary className="cursor-pointer text-[11.5px] font-semibold text-blue-700/90">
                                            {twoSided ? 'Accepted IDs and photo tips' : 'How to prepare'}
                                        </summary>
                                        <p className="mt-1 text-[11.5px] leading-relaxed text-blue-600/90">{requirement.instructions}</p>
                                    </details>
                                )}
                            </div>

                            {twoSided && (
                                <label className="block">
                                    <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">ID to present</span>
                                    <select
                                        value={idType}
                                        onChange={(event) => setIdType(event.target.value)}
                                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 focus:border-[#2C6BA8] focus:outline-none focus:ring-2 focus:ring-[#2C6BA8]/20"
                                    >
                                        <option value="">Select the ID type</option>
                                        {GOVERNMENT_ID_TYPES.map((type) => (
                                            <option key={type.key} value={type.key}>{type.label}</option>
                                        ))}
                                    </select>
                                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                                        Required — the automatic check and NEAP Staff use this to confirm the ID.
                                    </p>
                                </label>
                            )}

                            {twoSided && frontPreview && (
                                <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3">
                                    <img src={frontPreview} alt="Captured front side" className="h-16 w-auto rounded-lg border border-emerald-200 bg-white object-contain" />
                                    <div className="min-w-0">
                                        <p className="text-[12px] font-bold text-emerald-800">Front side captured</p>
                                        <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-700">Now capture the back of the same ID — the side with the signature, barcode or expiry.</p>
                                    </div>
                                </div>
                            )}

                            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                <button type="button" onClick={close} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                    Cancel
                                </button>
                                {twoSided && frontPreview && (
                                    <button type="button" onClick={openCamera} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                        Start over
                                    </button>
                                )}
                                <button type="button" onClick={twoSided && frontPreview ? resumeCamera : openCamera} disabled={idTypeMissing} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73] disabled:cursor-not-allowed disabled:opacity-60">
                                    <Icon path={ICONS.camera} className="h-4 w-4" />
                                    {twoSided && frontPreview ? 'Capture back side' : 'Open camera'}
                                </button>
                            </div>
                        </div>
                    )}

                    {step === STEPS.live && (
                        <div className="bg-black">
                            <div className="relative">
                                <video
                                    ref={videoRef}
                                    playsInline
                                    muted
                                    autoPlay
                                    onClick={handleFocusTap}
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
                                    className="max-h-[60dvh] w-full bg-black object-contain"
                                />
                                <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-white/50" />
                                <div className="pointer-events-none absolute left-6 top-6 h-8 w-8 rounded-tl-lg border-l-[3px] border-t-[3px] border-white/90" />
                                <div className="pointer-events-none absolute right-6 top-6 h-8 w-8 rounded-tr-lg border-r-[3px] border-t-[3px] border-white/90" />
                                <div className="pointer-events-none absolute bottom-6 left-6 h-8 w-8 rounded-bl-lg border-b-[3px] border-l-[3px] border-white/90" />
                                <div className="pointer-events-none absolute bottom-6 right-6 h-8 w-8 rounded-br-lg border-b-[3px] border-r-[3px] border-white/90" />
                                {focusPoint && (
                                    <span
                                        className="pointer-events-none absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-amber-300 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                                        style={{ left: `${focusPoint.x}%`, top: `${focusPoint.y}%` }}
                                        aria-hidden
                                    />
                                )}
                                {twoSided && (
                                    <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
                                        <span className={`rounded-full px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] shadow-lg ${side === 'front' ? 'bg-white text-[#0E254B]' : 'bg-amber-400 text-amber-950'}`}>
                                            {side === 'front' ? 'Front side' : 'Back side'}
                                        </span>
                                    </div>
                                )}
                                {liveHint && cameraReady && (
                                    <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
                                        <span className="rounded-full bg-slate-950/80 px-3.5 py-1.5 text-center text-[11.5px] font-semibold leading-snug text-white shadow-lg backdrop-blur-sm" aria-live="polite">
                                            {liveHint}
                                        </span>
                                    </div>
                                )}
                                {!cameraReady && (
                                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
                                        <span className="inline-flex items-center gap-2 rounded-full bg-slate-900/80 px-4 py-2 text-[12px] font-semibold text-white">
                                            <Spinner className="h-4 w-4 text-white" />
                                            Starting camera…
                                        </span>
                                    </div>
                                )}
                            </div>
                            <div className="flex flex-col items-center gap-2 bg-slate-950 px-5 pb-5 pt-3">
                                <button
                                    type="button"
                                    onClick={captureFrame}
                                    disabled={!cameraReady}
                                    aria-label={twoSided ? (side === 'front' ? 'Capture front side' : 'Capture back side') : 'Capture document'}
                                    className="group relative flex h-[68px] w-[68px] items-center justify-center rounded-full transition-transform active:scale-95 disabled:opacity-50"
                                >
                                    <span className="absolute inset-0 rounded-full border-[3px] border-white/60" />
                                    <span className="h-[52px] w-[52px] rounded-full bg-white shadow-lg transition-colors group-hover:bg-slate-100" />
                                    <Icon path={ICONS.camera} className="absolute h-5 w-5 text-[#0E254B]" />
                                </button>
                                <p className="text-center text-[11.5px] font-semibold text-white/65">
                                    {twoSided ? (side === 'front' ? 'Tap to capture the front side' : 'Tap to capture the back side') : 'Tap to capture'}
                                </p>
                            </div>
                        </div>
                    )}

                    {step === STEPS.review && frame && (
                        <div className="p-4 sm:p-6">
                            <p className="mb-3 text-[12px] leading-relaxed text-slate-500">
                                {twoSided
                                    ? `Check the outline on the ${side} side. Drag any corner if it needs adjusting — everything outside the shape is cropped out.`
                                    : 'Check the outline around the document. Drag any corner if it needs adjusting — everything outside the shape is cropped out.'}
                            </p>
                            {edgeWarning && (
                                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-amber-800" role="status">
                                    {edgeWarning}
                                </div>
                            )}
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
                                        className="absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-white bg-[#2C6BA8] shadow-lg"
                                        aria-label={`Corner ${index + 1}`}
                                    />
                                ))}
                            </div>

                            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                <button type="button" onClick={retakeCurrentSide} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                    Retake {twoSided ? `${side} photo` : 'photo'}
                                </button>
                                <button type="button" onClick={buildPreview} disabled={processing} className="rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73] disabled:opacity-60">
                                    {processing ? 'Adjusting…' : 'Use this photo'}
                                </button>
                            </div>
                        </div>
                    )}

                    {step === STEPS.preview && preview && (
                        <div className="p-4 sm:p-6">
                            <img src={preview} alt={twoSided ? 'Front and back preview' : 'Document preview'} className="mx-auto block max-h-[50dvh] rounded-xl border border-slate-200 bg-white object-contain" />
                            {twoSided && (
                                <p className="mt-2 text-center text-[11px] leading-relaxed text-slate-400">Front (top) and back (bottom) are submitted together as one secure capture.</p>
                            )}

                            {screening?.status === 'checking' && (
                                <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600" aria-live="polite">
                                    <Spinner className="mt-0.5 h-4 w-4 shrink-0 text-[#0E254B]" />
                                    <span>Checking your photo…</span>
                                </div>
                            )}
                            <ScreeningPanel result={screening} />

                            {qualityFailed ? (
                                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[12px] leading-relaxed text-red-800" role="alert">
                                    <p className="font-bold text-red-900">This photo is not clear enough to submit</p>
                                    {warnings.length > 0 && (
                                        <div className="mt-1 space-y-0.5">
                                            {warnings.map((warning) => (
                                                <p key={warning}>• {warning}</p>
                                            ))}
                                        </div>
                                    )}
                                    <p className="mt-1.5 text-[11px] opacity-80">Retake the photo: steady the phone, improve lighting and keep the whole document in frame.</p>
                                </div>
                            ) : warnings.length > 0 ? (
                                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] leading-relaxed text-amber-800">
                                    {warnings.map((warning) => (
                                        <p key={warning}>• {warning}</p>
                                    ))}
                                    <p className="mt-1 text-[11px] text-amber-700/80">You can retake for a clearer photo, or submit it — NEAP Staff will review it.</p>
                                </div>
                            ) : (
                                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-[12px] font-semibold text-emerald-700">
                                    Photo looks clear — brightness, sharpness and glare checks passed.
                                </div>
                            )}

                            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                <button
                                    type="button"
                                    onClick={retake}
                                    disabled={submitting}
                                    className={
                                        mustRetake
                                            ? 'rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73] disabled:opacity-60'
                                            : 'rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60'
                                    }
                                >
                                    {mustRetake ? 'Retake with camera' : 'Retake'}
                                </button>
                                {!mustRetake && (
                                    <button
                                        type="button"
                                        onClick={submitCapture}
                                        disabled={submitting || screeningPending}
                                        className="rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73] disabled:opacity-60"
                                    >
                                        {submitting ? 'Submitting…' : screeningPending ? 'Checking…' : 'Submit document'}
                                    </button>
                                )}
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
                                {requirement.label} was stored securely and is now waiting for NEAP Staff verification. You can still replace it until it is verified.
                            </p>
                            {requirement.key === 'parent_id' && (
                                <p className="mx-auto mt-2 max-w-sm text-[12px] leading-relaxed text-slate-500">
                                    Next: Step 3 — selfie of your parent or guardian holding the ID.
                                </p>
                            )}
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
