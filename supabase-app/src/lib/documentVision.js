import { supabase } from './supabase';

/**
 * Client helper for the `document-vision` Edge Function.
 *
 * The function asks Gemini whether a live capture looks like a genuine photo
 * of a physical paper document. It also compares the SHA-256 of the capture
 * against every other submission. The verdict is advisory: a clear failure
 * blocks the SPA submit, everything else is allowed and left to staff review.
 */

const FUNCTION_NAME = 'document-vision';
const MAX_SIDE = 1280;
const REQUEST_TIMEOUT_MS = 25_000;

export const VISION_STATUS_META = {
    checking: {
        label: 'Screening capture',
        cls: 'bg-slate-100 text-slate-600 ring-slate-200',
    },
    accepted: {
        label: 'Capture accepted',
        cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    },
    review_required: {
        label: 'Needs NEAP review',
        cls: 'bg-amber-50 text-amber-700 ring-amber-200',
    },
    rejected: {
        label: 'Capture not accepted',
        cls: 'bg-red-50 text-red-700 ring-red-200',
    },
    unavailable: {
        label: 'Screening unavailable',
        cls: 'bg-slate-100 text-slate-600 ring-slate-200',
    },
};

export const VISION_INDICATOR_MESSAGES = {
    screen_detected: 'This looks like a photo of a screen, not a physical document.',
    screenshot_not_photo: 'This looks like a screenshot or a saved image instead of a live photo.',
    ai_generated: 'The image shows signs of being AI-generated or synthetic.',
    printed_reproduction: 'This looks printed or photocopied. Printed paper documents are allowed; for IDs, present the physical card — NEAP Staff will review this capture.',
    edited_or_composited: 'The image shows signs of editing or compositing.',
    no_paper_texture: 'Paper texture could not be confirmed. Make sure this is a camera photo of the actual paper, not a screen.',
    document_not_visible: 'The document is not clearly visible in the capture.',
    document_partially_cropped: 'Part of the document is cut off.',
    heavy_glare: 'Heavy glare is covering part of the document.',
    low_resolution: 'The capture resolution is too low.',
    not_a_document: 'This does not look like a document. Capture the actual paper document or ID with the camera.',
    wrong_document: 'This may not be the document requested. Check that you captured the right requirement.',
    duplicate_document: 'This exact image was already submitted on another requirement or account.',
    id_expired: 'This ID appears to be expired. Submit a currently valid ID — NEAP Staff will check the expiry during review.',
    id_expiry_not_visible: 'The expiry date could not be read. Capture the side that shows the expiry clearly.',
    id_not_government_issued: 'This does not look like a government-issued ID. Use a real ID with a photo, full name and ID number.',
    id_details_unreadable: 'The ID photo, name or ID number is not readable. Retake the side up close and in focus.',
    id_sides_mismatch: 'The front and back do not appear to belong to the same ID. Capture both sides of one card.',
    id_back_missing: 'The back side of the ID is missing. Both sides are required.',
    id_name_mismatch: 'The name on the ID does not clearly match the parent or guardian on your application.',
    id_type_mismatch: 'The ID does not match the type you selected. Choose the correct ID type, or capture the right ID.',
};

const KNOWN_STATUS = new Set(['accepted', 'review_required', 'rejected', 'unavailable']);

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function unchecked(reason) {
    return {
        status: 'unavailable',
        source: 'none',
        model: null,
        confidence: null,
        checks: null,
        indicators: [],
        summary: reason,
        duplicate: false,
        duplicate_count: 0,
        checked_at: new Date().toISOString(),
        reason,
    };
}

/** Downscale the warped capture so the vision request stays small. */
function analysisFrame(canvas) {
    const longest = Math.max(canvas.width, canvas.height, 1);
    const scale = Math.min(1, MAX_SIDE / longest);
    const width = Math.max(1, Math.round(canvas.width * scale));
    const height = Math.max(1, Math.round(canvas.height * scale));

    const frame = document.createElement('canvas');
    frame.width = width;
    frame.height = height;
    const ctx = frame.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(canvas, 0, 0, width, height);

    return {
        mimeType: 'image/jpeg',
        base64: frame.toDataURL('image/jpeg', 0.82).split(',')[1] ?? '',
        width,
        height,
    };
}

function normalize(payload) {
    const status = KNOWN_STATUS.has(payload?.status) ? payload.status : 'unavailable';
    const indicators = Array.isArray(payload?.indicators)
        ? [...new Set(payload.indicators.filter((item) => typeof item === 'string'))]
        : [];
    const confidence = Number.isFinite(payload?.confidence) ? clamp(Number(payload.confidence), 0, 1) : null;
    const summary = typeof payload?.summary === 'string' ? payload.summary.trim() : '';
    const screeningRef =
        typeof payload?.screening_ref === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.screening_ref.trim())
            ? payload.screening_ref.trim().toLowerCase()
            : null;

    return {
        status,
        source: typeof payload?.source === 'string' ? payload.source : 'none',
        model: typeof payload?.model === 'string' ? payload.model : null,
        confidence,
        checks: payload?.checks && typeof payload.checks === 'object' ? payload.checks : null,
        indicators,
        summary,
        duplicate: Boolean(payload?.duplicate),
        duplicate_count: Number(payload?.duplicate_count) || 0,
        checked_at: payload?.checked_at ?? new Date().toISOString(),
        reason: typeof payload?.reason === 'string' ? payload.reason : undefined,
        ...(screeningRef ? { screening_ref: screeningRef } : {}),
    };
}

async function readFunctionError(error) {
    const status = Number(error?.context?.status) || 0;
    try {
        const context = error?.context;
        if (context && typeof context.json === 'function') {
            const payload = await context.json();
            if (typeof payload?.error === 'string') return { status, detail: payload.error };
            if (typeof payload?.message === 'string') return { status, detail: payload.message };
        }
    } catch {
        // The response body may already be consumed or empty.
    }
    return { status, detail: '' };
}

/**
 * Turn an Edge Function failure into one actionable line. The modal shows this
 * sentence verbatim, so it must say which layer failed: deployment, the
 * account check, authentication, or the vision provider.
 */
async function errorMessage(error) {
    const manual = 'NEAP Staff will review this capture manually.';
    const { status, detail } = await readFunctionError(error);
    const short = detail.trim().slice(0, 160);

    if (status === 404 || /function not found|404/i.test(error?.message ?? '')) {
        return `Automatic screening is not deployed for this project yet. ${manual}`;
    }
    if (status === 401) {
        return `Screening could not verify your sign-in (401). Reload the page and try again. ${manual}`;
    }
    if (status === 403) {
        return short ? `${short} (403)` : `Screening refused this account (403). ${manual}`;
    }
    if (status === 400 || status === 413) {
        return short ? `${short} (${status})` : `The capture could not be screened (${status}).`;
    }
    if (status >= 500) {
        return short
            ? `Screening failed on the server (${status}): ${short}`
            : `Screening failed on the server (${status}). ${manual}`;
    }
    if (short) return `${short} ${manual}`;
    return `Automatic screening could not be reached. ${manual}`;
}

/** Readable lines for the indicators the screening returned. */
export function visionMessages(result) {
    if (!result?.indicators?.length) return [];
    return [...new Set(result.indicators.map((key) => VISION_INDICATOR_MESSAGES[key]).filter(Boolean))];
}

/** Extract the stored screening verdict from a capture session row. */
export function visionFromSession(session) {
    const results = session?.integrity_check_results;
    if (!results || typeof results !== 'object') return null;
    const vision = results.vision;
    return vision && typeof vision === 'object' && vision.status ? vision : null;
}

/**
 * Screen a capture before submit. Two-sided requirements (e.g. the guardian's
 * government ID) pass `backCanvas` as well so the provider can compare the
 * sides; the stored upload stays a single composite blob. `declaredIdType`
 * is the ID type the student picked, echoed back so it is stored with the
 * verdict even when the provider is unavailable.
 */
export async function screenDocumentCapture({ canvas, backCanvas, declaredIdType, requirement, application, sha256 }) {
    const withDeclared = (result) => (declaredIdType ? { ...result, declared_id_type: declaredIdType } : result);

    if (!supabase) {
        return withDeclared(unchecked('Automatic screening is unavailable. NEAP Staff will review this capture manually.'));
    }
    if (!application) {
        return withDeclared(unchecked('Start your scholarship application before capturing documents.'));
    }

    const frame = analysisFrame(canvas);
    if (!frame.base64) {
        return withDeclared(unchecked('The captured image could not be prepared for screening.'));
    }
    const backFrame = backCanvas ? analysisFrame(backCanvas) : null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, {
            body: {
                application_id: application.id,
                document_type: requirement.key,
                document_label: requirement.label,
                mime_type: frame.mimeType,
                image_base64: frame.base64,
                back_mime_type: backFrame?.mimeType ?? null,
                back_image_base64: backFrame?.base64 ?? null,
                id_type_declared: declaredIdType || null,
                sha256,
            },
            signal: controller.signal,
        });

        if (error) {
            return withDeclared(unchecked(await errorMessage(error)));
        }
        return withDeclared(normalize(data));
    } catch (requestError) {
        const aborted = requestError?.name === 'AbortError' || controller.signal.aborted;
        return withDeclared(
            unchecked(
                aborted
                    ? 'Screening took too long. NEAP Staff will review this capture manually.'
                    : 'Automatic screening could not be completed. NEAP Staff will review this capture manually.'
            )
        );
    } finally {
        clearTimeout(timer);
    }
}
