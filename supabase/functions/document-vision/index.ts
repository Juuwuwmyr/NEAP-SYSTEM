import { createClient } from 'npm:@supabase/supabase-js@2';

/**
 * E-NEAP document-vision screening.
 *
 * Called by the student capture modal right after a live frame is captured.
 * The result decides whether the SPA allows the submission:
 *
 *   accepted         camera photo of a physical document (original, photocopied
 *                    or printed paper) or a genuine physical ID
 *   review_required  usable, but something (glare, crop, wrong document type,
 *                    expired or doubtful ID) needs a human look — submission is allowed
 *   rejected         clear screen/screenshot/AI/edited capture, not a
 *                    document, or an exact duplicate — submission is blocked
 *   unavailable      no provider or provider error — submission is allowed
 *                    and NEAP Staff review it manually
 *
 * The guardian government ID (`parent_id`) is captured front and back. That
 * mode sends two images, checks that the card is a genuine, unexpired
 * government ID, that both sides belong together, and (when known) that the
 * name matches the parent/guardian on the application — all advisory.
 *
 * The verdict is advisory for staff and is stored with the capture session.
 * It never writes document verification fields itself.
 *
 * Phase 3 additions (advisory only, never proof of fraud, never auto-approves
 * or auto-rejects a document):
 *   Quota    Each screening reserves one call in `vision_usage_daily`
 *            (service_role) against the per-user daily limit from
 *            VISION_DAILY_QUOTA (default 30). Over the limit returns HTTP 429
 *            { error, code: 'NEAP_QUOTA_EXCEEDED' } and Gemini is not called.
 *            The quota check runs before the duplicate lookup (§6.5). If the
 *            quota table/grants are not deployed yet (42P01 / PGRST205 / 42501)
 *            or the read/write fails, the check fails open with a warning so
 *            screening keeps working.
 *   Evidence After a verdict the function inserts append-only
 *            `document_screening_results` rows (source 'vision'; user_id from
 *            the caller, application_id and sha256 from the request; document_id,
 *            version_id and capture_session_id left null for
 *            submit_document_version to link) and returns the primary row's
 *            `screening_ref` uuid alongside the existing verdict fields. A
 *            failed insert (e.g. 42501 before M6 is applied) is logged and the
 *            verdict is returned without `screening_ref` — the student flow is
 *            never blocked. It never writes `application_documents`.
 *
 * Required Edge Function secrets:
 *   GEMINI_API_KEY   Google AI Studio key with access to the Gemini API
 * Optional:
 *   GEMINI_MODEL        defaults to gemini-3.5-flash-lite
 *   VISION_DAILY_QUOTA  per-user daily Gemini screening limit (default 30)
 */

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// gemini-2.5-flash was retired for new API keys ("no longer available to new
// users"); Google points new integrations at gemini-3.5-flash-lite.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const MAX_IMAGE_BYTES = 3_000_000;
// JSON body cap before parsing: two base64 images at MAX_IMAGE_BYTES are ~8 MB
// of base64 plus small JSON overhead.
const MAX_REQUEST_BYTES = 9_000_000;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
// Per-user daily Gemini screenings (docs/phase3-technical-architecture.md §6.5:
// VISION_DAILY_QUOTA is an operational parameter with its default in code).
const DEFAULT_DAILY_QUOTA = 30;

// Indicator groups used to write per-dimension advisory rows (§6.4). The
// primary ('identification') row carries every indicator; the extras break out
// the risk and capture-quality subsets when present.
const RISK_INDICATORS = new Set([
    'screen_detected',
    'screenshot_not_photo',
    'ai_generated',
    'printed_reproduction',
    'edited_or_composited',
    'no_paper_texture',
]);
const QUALITY_INDICATORS = new Set([
    'document_not_visible',
    'document_partially_cropped',
    'heavy_glare',
    'low_resolution',
]);

const KNOWN_INDICATORS = new Set([
    'screen_detected',
    'screenshot_not_photo',
    'ai_generated',
    'printed_reproduction',
    'edited_or_composited',
    'no_paper_texture',
    'document_not_visible',
    'document_partially_cropped',
    'heavy_glare',
    'low_resolution',
    'not_a_document',
    'wrong_document',
    'duplicate_document',
    'id_expired',
    'id_expiry_not_visible',
    'id_not_government_issued',
    'id_details_unreadable',
    'id_sides_mismatch',
    'id_back_missing',
    'id_name_mismatch',
    'id_type_mismatch',
]);

/**
 * Labels for the ID type the student declared in the capture modal. Keys must
 * match GOVERNMENT_ID_TYPES in supabase-app/src/constants/scholarship.js.
 */
const ID_TYPE_LABELS: Record<string, string> = {
    philsys: 'Philippine National ID (PhilSys)',
    passport: 'Philippine Passport',
    drivers_license: "Driver's License",
    umid: 'UMID',
    sss_gsis: 'SSS / GSIS ID',
    philhealth: 'PhilHealth ID',
    prc: 'PRC ID',
    voters_id: "Voter's ID",
    postal_id: 'Postal ID',
    senior_citizen: 'Senior Citizen ID',
    pwd: 'PWD ID',
    barangay_city: 'Barangay / City ID',
};

const paperPrompt = (requirementLabel: string | null) => `You are a document-capture checker for a government scholarship office.
The attached image is a photo a student just took with their phone camera. They are submitting it
for this requirement: ${requirementLabel || 'a scholarship requirement document'}.

FIRST decide whether the image actually shows a physical paper document or card at all. A document
is a real paper sheet or card with structured written content — for example a certificate, official
record, transcript, diploma, barangay certification, enrollment form, or government ID. It may be an
original, a photocopy, or a computer-printed copy. Printed and photocopied paper documents are
completely acceptable: clean laser printouts, plain coupon bond, missing stamps or letterheads, or
text that looks digitally printed are NOT reasons to reject or flag the capture, as long as the photo
shows an actual physical paper being photographed by the camera.

Reject (verdict "rejected", is_document=false) only when there is clear evidence of:
- Not a document: a person or selfie, body part, room or background, random object, blank or nearly
  blank paper, photo of a scene, app screen, meme, or anything that is not a written paper document.
- A photo of a screen, monitor or TV: visible bezel, UI elements, cursor, reflections, pixel grid,
  or moiré patterns.
- A screenshot, saved digital file, scanned PDF or downloaded image rather than a camera photo of
  physical paper (no paper edges, perspective, shadows or lighting; exact screen aspect ratio; UI chrome).
- An AI-generated or synthetic image: impossible or melting text, diffusion artifacts, nonsensical
  stamps or seals, perfectly smooth surfaces, hallucinated text.
- An edited or composited image: pasted regions, mismatched lighting or perspective, cloned areas,
  painted-out text.

Use "review_required" when it is a real document photo but something needs a closer human look:
- The document is partly cropped, mostly hidden, too dark or blurry, has heavy glare, or its text is unreadable.
- It is clearly a different kind of document than the requested requirement (set
  document_matches_requirement=false). Do not flag small wording or template differences; if unsure
  set document_matches_requirement=true.
- You are genuinely unsure whether it is a document or a photo of a screen.

Use "accepted" when the image is a clear camera photo of a physical paper document (original,
photocopied or computer-printed) that matches the requested requirement, with no manipulation indicators.
Perspective, rotation, phone lighting, shadows, slightly curled paper, punch holes and staple marks
are normal and must not count against it. Do not compare the document against an "original" — a
printed or photocopied paper copy is acceptable for paper requirements.

Be honest: if you cannot tell, use "review_required". Never invent certainty.
Return a neutral summary of at most 40 words. Do not include the document's personal contents in the summary.`;

const ID_PROMPT = `You are a document-capture screener for a government scholarship office.
The attached images are live camera photos of a government-issued ID presented by a
student's parent or guardian. The first image is the FRONT of the card. The second
image, when present, is the BACK of the same card.

Decide whether the images show a genuine, physical, currently valid government ID.

Reject (verdict "rejected") only when there is clear evidence of:
- A photo of a screen or monitor: visible bezel, UI elements, cursor, reflections,
  pixel grid, or moiré patterns.
- A screenshot, saved digital file, scanned image or downloaded image rather than a
  live camera photo of a physical card.
- An AI-generated, edited or composited image: impossible text, diffusion artifacts,
  pasted regions, mismatched lighting, cloned areas, painted-out text.
- Not an ID at all (no card or document showing a photo and identity fields).

Use "review_required" when it might still be a genuine card but something is
ambiguous or invalid:
- The ID appears expired, or the expiry date is not visible/readable. An expired ID
  is a real problem but must be flagged for staff, not auto-rejected.
- It does not look like a government-issued ID: no agency name, seal, logo or ID
  number, or a handwritten/temporary card with no security features.
- The photo, full name, or ID number is unreadable.
- The back is missing, or the front and back clearly disagree (different name,
  number, photo or agency) so they may be different cards.
- It is a photocopy or print of a card, has heavy glare, a bad crop, or low resolution.
- You cannot tell either way.

Use "accepted" only when both sides look like live photos of the same genuine,
unexpired government ID and the details agree.

Government IDs include: Philippine National ID (PhilSys), passport, driver's license,
UMID, SSS/GSIS ID, PhilHealth ID, PRC ID, voter's ID, postal ID, senior citizen ID,
PWD ID, and barangay or city-issued IDs.

If the applicant's parent or guardian names are provided below, compare the name on
the ID with them. Only flag id_name_mismatch when the name clearly matches none of
them; nicknames, married names and middle-name differences are normal. If unsure, do
not flag it.

The student also declared which ID type they are presenting, shown below. Compare the
card with that declaration. Only flag id_type_mismatch when the card clearly is a
different kind of ID; if the type is ambiguous or you are unsure, do not flag it.

Be honest: if you cannot tell, use "review_required". Never invent certainty.
Return a neutral summary of at most 40 words. Do not repeat the ID number or any
personal details in the summary.`;

const PAPER_SCHEMA = {
    type: 'OBJECT',
    properties: {
        verdict: { type: 'STRING', enum: ['accepted', 'review_required', 'rejected'] },
        confidence: { type: 'NUMBER' },
        live_photo: { type: 'BOOLEAN' },
        is_document: { type: 'BOOLEAN' },
        document_matches_requirement: { type: 'BOOLEAN' },
        screen_detected: { type: 'BOOLEAN' },
        ai_generated_suspected: { type: 'BOOLEAN' },
        edited_suspected: { type: 'BOOLEAN' },
        indicators: {
            type: 'ARRAY',
            items: {
                type: 'STRING',
                enum: [
                    'screen_detected',
                    'screenshot_not_photo',
                    'ai_generated',
                    'edited_or_composited',
                    'document_not_visible',
                    'document_partially_cropped',
                    'heavy_glare',
                    'low_resolution',
                    'not_a_document',
                    'wrong_document',
                ],
            },
        },
        summary: { type: 'STRING' },
    },
    required: ['verdict', 'confidence', 'live_photo', 'is_document', 'document_matches_requirement', 'screen_detected', 'ai_generated_suspected', 'edited_suspected', 'indicators', 'summary'],
};

const ID_SCHEMA = {
    type: 'OBJECT',
    properties: {
        verdict: { type: 'STRING', enum: ['accepted', 'review_required', 'rejected'] },
        confidence: { type: 'NUMBER' },
        live_photo: { type: 'BOOLEAN' },
        screen_detected: { type: 'BOOLEAN' },
        ai_generated_suspected: { type: 'BOOLEAN' },
        printed_copy_suspected: { type: 'BOOLEAN' },
        edited_suspected: { type: 'BOOLEAN' },
        is_government_id: { type: 'BOOLEAN' },
        id_type: { type: 'STRING' },
        id_details_readable: { type: 'BOOLEAN' },
        expiry_visible: { type: 'BOOLEAN' },
        id_expired: { type: 'BOOLEAN' },
        front_back_consistent: { type: 'BOOLEAN' },
        name_matches_applicant: { type: 'BOOLEAN' },
        indicators: {
            type: 'ARRAY',
            items: {
                type: 'STRING',
                enum: [
                    'screen_detected',
                    'screenshot_not_photo',
                    'ai_generated',
                    'printed_reproduction',
                    'edited_or_composited',
                    'no_paper_texture',
                    'document_not_visible',
                    'document_partially_cropped',
                    'heavy_glare',
                    'low_resolution',
                    'not_a_document',
                    'id_expired',
                    'id_expiry_not_visible',
                    'id_not_government_issued',
                    'id_details_unreadable',
                    'id_sides_mismatch',
                    'id_back_missing',
                    'id_name_mismatch',
                    'id_type_mismatch',
                ],
            },
        },
        summary: { type: 'STRING' },
    },
    required: [
        'verdict',
        'confidence',
        'live_photo',
        'screen_detected',
        'ai_generated_suspected',
        'printed_copy_suspected',
        'edited_suspected',
        'is_government_id',
        'id_type',
        'id_details_readable',
        'expiry_visible',
        'id_expired',
        'front_back_consistent',
        'name_matches_applicant',
        'indicators',
        'summary',
    ],
};

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function stripFences(text: string) {
    return text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

function decodeImage(value: string) {
    const raw = value.startsWith('data:') && value.includes(',') ? value.slice(value.indexOf(',') + 1) : value;
    return raw.replace(/\s+/g, '');
}

function unavailable(reason: string, duplicate = { duplicate: false, duplicate_count: 0 }) {
    return {
        status: 'unavailable',
        source: 'none',
        model: null,
        confidence: null,
        checks: null,
        indicators: [],
        summary: reason,
        duplicate: duplicate.duplicate,
        duplicate_count: duplicate.duplicate_count,
        reason,
        checked_at: new Date().toISOString(),
    };
}

/**
 * Find the same exact file on another student's submission. The student's own
 * previous captures are ignored (resubmissions and renewals legitimately reuse
 * a document), matching the Laravel assessment service.
 */
async function findDuplicate(admin: any, sha256: string, applicationId: number, documentType: string, userId: string) {
    const seen = new Map<number, { application_id: number; document_type: string; version: number }>();

    const { data: documents, error: documentError } = await admin
        .from('application_documents')
        .select('id, application_id, document_type, current_version, application:applications(user_id)')
        .eq('sha256_hash', sha256)
        .limit(25);
    if (documentError) console.error('duplicate document lookup failed', documentError.message);

    for (const document of documents ?? []) {
        if (document.application?.user_id === userId) continue;
        if (document.application_id === applicationId && document.document_type === documentType) continue;
        seen.set(document.id, {
            application_id: document.application_id,
            document_type: document.document_type,
            version: document.current_version ?? 1,
        });
    }

    const { data: versions, error: versionError } = await admin
        .from('document_versions')
        .select('id, document_id, version_number, document:application_documents(id, application_id, document_type, application:applications(user_id))')
        .eq('sha256_hash', sha256)
        .limit(25);
    if (versionError) console.error('duplicate version lookup failed', versionError.message);

    for (const version of versions ?? []) {
        const document = version.document;
        if (!document) continue;
        if (document.application?.user_id === userId) continue;
        if (document.application_id === applicationId && document.document_type === documentType) continue;
        if (seen.has(document.id)) continue;
        seen.set(document.id, {
            application_id: document.application_id,
            document_type: document.document_type,
            version: version.version_number,
        });
    }

    return { duplicate: seen.size > 0, duplicate_count: seen.size };
}

const ID_REVIEW_INDICATORS = new Set([
    'id_expired',
    'id_expiry_not_visible',
    'id_not_government_issued',
    'id_details_unreadable',
    'id_sides_mismatch',
    'id_back_missing',
    'id_name_mismatch',
    'id_type_mismatch',
]);

function normalize(raw: any, duplicate: { duplicate: boolean; duplicate_count: number }, idMode = false, declaredIdType: string | null = null) {
    const indicators = new Set<string>();
    if (Array.isArray(raw?.indicators)) {
        for (const item of raw.indicators) {
            if (typeof item !== 'string' || !KNOWN_INDICATORS.has(item)) continue;
            // Paper documents may be printed or photocopied; those flags only
            // matter for government IDs, which must be physical cards.
            if (!idMode && (item === 'printed_reproduction' || item === 'no_paper_texture')) continue;
            indicators.add(item);
        }
    }
    if (raw?.screen_detected) indicators.add('screen_detected');
    if (raw?.ai_generated_suspected) indicators.add('ai_generated');
    if (raw?.printed_copy_suspected && idMode) indicators.add('printed_reproduction');
    if (raw?.edited_suspected) indicators.add('edited_or_composited');
    if (!idMode && raw?.is_document === false) indicators.add('not_a_document');
    if (!idMode && raw?.document_matches_requirement === false) indicators.add('wrong_document');
    if (duplicate.duplicate) indicators.add('duplicate_document');

    if (idMode) {
        if (raw?.is_government_id === false) indicators.add('id_not_government_issued');
        if (raw?.id_details_readable === false) indicators.add('id_details_unreadable');
        if (raw?.expiry_visible === false) indicators.add('id_expiry_not_visible');
        if (raw?.id_expired === true) indicators.add('id_expired');
        if (raw?.front_back_consistent === false) indicators.add('id_sides_mismatch');
        if (raw?.name_matches_applicant === false) indicators.add('id_name_mismatch');
    }

    const hardReject =
        duplicate.duplicate
        || Boolean(raw?.screen_detected)
        || Boolean(raw?.ai_generated_suspected)
        || Boolean(raw?.edited_suspected)
        || indicators.has('screenshot_not_photo')
        || indicators.has('not_a_document');

    let status: string = raw?.verdict === 'rejected' || raw?.verdict === 'review_required' ? raw.verdict : 'accepted';

    // A printed/photocopied ID is a concern for ID mode; for paper documents
    // printing or photocopying is normal and must not downgrade the capture.
    if (status === 'accepted' && idMode && (raw?.printed_copy_suspected || raw?.live_photo === false)) {
        status = 'review_required';
    }
    if (
        status !== 'rejected'
        && (
            indicators.has('document_not_visible')
            || indicators.has('document_partially_cropped')
            || indicators.has('heavy_glare')
            || indicators.has('low_resolution')
            || indicators.has('wrong_document')
            || (idMode && (indicators.has('printed_reproduction') || indicators.has('no_paper_texture')))
            || [...indicators].some((item) => ID_REVIEW_INDICATORS.has(item))
        )
    ) {
        status = 'review_required';
    }
    if (hardReject) status = 'rejected';

    const fallback =
        status === 'rejected'
            ? idMode
                ? 'This capture cannot be accepted as a live photo of a genuine ID.'
                : 'This capture cannot be accepted as a live photo of the original document.'
            : status === 'review_required'
              ? 'NEAP Staff will review this capture before verifying it.'
              : idMode
                  ? 'Looks like a live photo of a genuine, unexpired government ID.'
                  : 'Looks like a live photo of a physical document.';

    const summary = typeof raw?.summary === 'string' ? raw.summary.replace(/\s+/g, ' ').trim().slice(0, 240) : '';

    return {
        status,
        source: 'gemini',
        confidence: Number.isFinite(raw?.confidence) ? clamp(Number(raw.confidence), 0, 1) : null,
        checks: {
            live_photo: Boolean(raw?.live_photo),
            screen_detected: Boolean(raw?.screen_detected),
            ai_generated_suspected: Boolean(raw?.ai_generated_suspected),
            printed_copy_suspected: idMode ? Boolean(raw?.printed_copy_suspected) : false,
            edited_suspected: Boolean(raw?.edited_suspected),
            ...(idMode
                ? {
                    is_government_id: Boolean(raw?.is_government_id),
                    id_type: typeof raw?.id_type === 'string' ? raw.id_type.slice(0, 60) : null,
                    declared_id_type: declaredIdType,
                    id_details_readable: Boolean(raw?.id_details_readable),
                    expiry_visible: Boolean(raw?.expiry_visible),
                    id_expired: Boolean(raw?.id_expired),
                    front_back_consistent: Boolean(raw?.front_back_consistent),
                    name_matches_applicant: Boolean(raw?.name_matches_applicant),
                }
                : {
                    is_document: raw?.is_document !== false,
                    document_matches_requirement: raw?.document_matches_requirement !== false,
                }),
        },
        indicators: [...indicators],
        summary: summary || fallback,
        ...(declaredIdType ? { declared_id_type: declaredIdType } : {}),
        duplicate: duplicate.duplicate,
        duplicate_count: duplicate.duplicate_count,
        checked_at: new Date().toISOString(),
    };
}

/**
 * Daily Gemini screening quota (vision_usage_daily, service_role only).
 *
 * `usage_date` is written explicitly as the UTC date so the row lookup is
 * stable regardless of database timezone. The reserved call is counted before
 * the provider is invoked; a reached limit returns { allowed: false } and the
 * caller answers 429 NEAP_QUOTA_EXCEEDED without calling Gemini.
 *
 * Fail-open: the quota is a cost control, not a gate on a student's ability to
 * submit. If the table does not exist yet (42P01 / PGRST205), service_role has
 * no grant yet (42501), or any read/write errors, the warning is logged and
 * screening proceeds.
 */
async function reserveVisionQuota(admin: any, userId: string, bytes: number, limit: number) {
    const usageDate = new Date().toISOString().slice(0, 10);
    try {
        const { data: current, error: readError } = await admin
            .from('vision_usage_daily')
            .select('calls, bytes')
            .eq('user_id', userId)
            .eq('usage_date', usageDate)
            .maybeSingle();
        if (readError) {
            console.warn('document-vision quota read skipped', readError.code ?? '', readError.message ?? '');
            return { allowed: true };
        }
        if (current) {
            const calls = Number(current.calls ?? 0);
            if (calls >= limit) return { allowed: false };
            const { error: updateError } = await admin
                .from('vision_usage_daily')
                .update({ calls: calls + 1, bytes: Number(current.bytes ?? 0) + bytes })
                .eq('user_id', userId)
                .eq('usage_date', usageDate);
            if (updateError) {
                console.warn('document-vision quota update skipped', updateError.code ?? '', updateError.message ?? '');
            }
            return { allowed: true };
        }
        const { error: insertError } = await admin
            .from('vision_usage_daily')
            .insert({ user_id: userId, usage_date: usageDate, calls: 1, bytes });
        if (insertError) {
            // 23505 means a concurrent request created today's row; the next
            // screening increments it. Anything else is logged and ignored.
            console.warn('document-vision quota insert skipped', insertError.code ?? '', insertError.message ?? '');
        }
        return { allowed: true };
    } catch (quotaError) {
        console.warn('document-vision quota check skipped', quotaError);
        return { allowed: true };
    }
}

type ScreeningDimension = {
    dimension: 'capture_quality' | 'identification' | 'duplicate' | 'risk';
    outcome: string;
    score: number | null;
    indicators: unknown;
    summary: string | null;
    model: string | null;
    raw: unknown;
};

function roundScore(value: unknown) {
    return Number.isFinite(value) ? Math.round(clamp(Number(value), 0, 1) * 10000) / 10000 : null;
}

/**
 * Persist advisory screening evidence in document_screening_results through the
 * service-role client and return the primary row's screening_ref, or null when
 * nothing could be stored.
 *
 * The primary row carries the caller-supplied screening_ref that the SPA passes
 * to submit_document_version (which links document_id / version_id /
 * capture_session_id later). Additional per-dimension rows cannot share that
 * ref because M6 enforces `unique (screening_ref)`, so they get their own
 * generated refs; they stay advisory, append-only rows tied to the same
 * user/application/sha256.
 *
 * `raw` holds the provider's JSON verdict (no PII beyond the neutral summary).
 * Only 'vision' rows are written here; client metrics and the linked duplicate
 * row are owned by submit_document_version.
 */
async function persistScreening(
    admin: any,
    input: {
        userId: string;
        applicationId: number;
        sha256: string | null;
        primary: ScreeningDimension;
        extras?: ScreeningDimension[];
    },
) {
    const primaryRef = crypto.randomUUID();
    const base = {
        user_id: input.userId,
        application_id: input.applicationId,
        sha256: input.sha256,
        source: 'vision',
    };
    const shape = (row: ScreeningDimension, screening_ref: string) => ({
        ...base,
        screening_ref,
        dimension: row.dimension,
        outcome: row.outcome,
        score: row.score,
        indicators: row.indicators,
        summary: row.summary,
        model: row.model,
        raw: row.raw,
    });
    const rows = [
        shape(input.primary, primaryRef),
        ...(input.extras ?? []).map((extra) => shape(extra, crypto.randomUUID())),
    ];

    try {
        const { error } = await admin.from('document_screening_results').insert(rows);
        if (error) {
            // Common before M6 / its service_role grant is applied: 42P01,
            // PGRST205 (unknown table) or 42501 (permission denied). The
            // verdict is still returned to the student without screening_ref.
            console.warn('document-vision screening insert skipped', error.code ?? '', error.message ?? '');
            return null;
        }
        return primaryRef;
    } catch (insertError) {
        console.warn('document-vision screening insert skipped', insertError);
        return null;
    }
}

type CaptureImage = { mimeType: string; base64: string };

async function askGemini(apiKey: string, model: string, images: CaptureImage[], idMode: boolean, ownerNames: string[], declaredTypeLabel: string | null, documentLabel: string | null) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const parts: any[] = [{ text: idMode ? ID_PROMPT : paperPrompt(documentLabel) }];
    images.forEach((image, index) => {
        if (idMode && index === 1) parts.push({ text: 'The next image is the BACK side of the same ID.' });
        parts.push({ inlineData: { mimeType: image.mimeType, data: image.base64 } });
    });
    if (idMode) {
        parts.push({
            text: ownerNames.length
                ? `Names of the applicant's parent/guardian on file: ${ownerNames.join('; ')}.
Compare the ID name with these names only to set the name_matches_applicant flag.`
                : 'No parent/guardian names are on file; set name_matches_applicant to true and do not guess.',
        });
        if (images.length < 2) {
            parts.push({ text: 'The back side was not captured; set front_back_consistent to false and add id_back_missing.' });
        }
        parts.push({
            text: declaredTypeLabel
                ? `The student declared the ID type as: ${declaredTypeLabel}. Flag id_type_mismatch only if the card clearly is a different kind of ID.`
                : 'The student did not declare an ID type; do not flag id_type_mismatch.',
        });
    }

    const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(18_000),
        body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
                temperature: 0,
                topP: 0.1,
                maxOutputTokens: 2048,
                responseMimeType: 'application/json',
                responseSchema: idMode ? ID_SCHEMA : PAPER_SCHEMA,
            },
        }),
    });

    if (!response.ok) {
        const detail = await response.text().catch(() => '');
        // Some models reject structured-output schemas they no longer support.
        // Retry once in plain JSON mode — the prompt already asks for JSON.
        if (response.status === 400) {
            const retry = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: AbortSignal.timeout(18_000),
                body: JSON.stringify({
                    contents: [{ role: 'user', parts }],
                    generationConfig: { temperature: 0, topP: 0.1, maxOutputTokens: 2048 },
                }),
            });
            if (retry.ok) return readVerdict(await retry.json());
            const retryDetail = await retry.text().catch(() => '');
            throw new Error(`Gemini returned ${retry.status}${retryDetail ? `: ${retryDetail.slice(0, 240)}` : ''}`);
        }
        throw new Error(`Gemini returned ${response.status}${detail ? `: ${detail.slice(0, 240)}` : ''}`);
    }

    return readVerdict(await response.json());
}

function readVerdict(payload: any) {
    const responseParts = payload?.candidates?.[0]?.content?.parts ?? [];
    const text = responseParts
        .filter((part: any) => typeof part?.text === 'string' && !part?.thought)
        .map((part: any) => part.text)
        .join('');

    if (!text.trim()) {
        const reason = payload?.candidates?.[0]?.finishReason ?? payload?.promptFeedback?.blockReason ?? 'empty response';
        throw new Error(`Gemini returned no verdict (${reason}).`);
    }

    try {
        return JSON.parse(stripFences(text));
    } catch {
        // Plain JSON mode sometimes wraps the object in prose; take the object.
        const match = text.match(/\{[\s\S]*\}/);
        if (match) {
            try {
                return JSON.parse(match[0]);
            } catch {
                // fall through
            }
        }
        throw new Error('Gemini returned an unreadable verdict.');
    }
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
        if (!supabaseUrl || !serviceKey || !anonKey) {
            return json({ error: 'Supabase environment is not available.' }, 500);
        }

        const authHeader = req.headers.get('Authorization') ?? '';
        const token = authHeader.replace(/^Bearer\s+/i, '').trim();
        if (!token) return json({ error: 'Unauthorized.' }, 401);

        // The caller client carries the user's own JWT for both the auth check
        // and RLS-scoped reads. With `persistSession: false` the client has no
        // stored session, so getUser() must receive the token explicitly.
        const caller = createClient(supabaseUrl, anonKey, {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false },
        });
        const {
            data: { user },
            error: authError,
        } = await caller.auth.getUser(token);
        if (authError || !user) return json({ error: 'Unauthorized.' }, 401);

        const admin = createClient(supabaseUrl, serviceKey, {
            auth: { persistSession: false, autoRefreshToken: false },
        });

        // Read the caller's own rows through RLS rather than the service role.
        // This project's service_role has no table grants, so admin reads fail
        // with 42501 "permission denied"; the ownership policy already limits
        // these selects to the signed-in account.
        // `select('*')` keeps this working whether or not the archive
        // migration (is_archived / archived_at) has been applied yet.
        const { data: profile, error: profileError } = await caller
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();

        if (profileError) {
            // Screening is advisory — a profile lookup problem must not block
            // a student whose application we can still verify below.
            console.error('document-vision profile lookup failed', profileError);
        } else if (!profile || profile.is_archived || profile.is_active === false) {
            return json({ error: 'This account cannot submit documents.' }, 403);
        }

        const declaredLength = Number(req.headers.get('content-length') ?? 0);
        if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
            return json({ error: 'The capture is too large to screen.' }, 413);
        }

        const body = await req.json().catch(() => null);
        const applicationId = Number(body?.application_id);
        const documentType = String(body?.document_type ?? '');
        const documentLabel = typeof body?.document_label === 'string'
            ? body.document_label.replace(/\s+/g, ' ').trim().slice(0, 120)
            : '';
        const mimeType = String(body?.mime_type ?? '');
        const base64 = decodeImage(String(body?.image_base64 ?? ''));
        const backMimeType = String(body?.back_mime_type ?? '');
        const backBase64 = decodeImage(String(body?.back_image_base64 ?? ''));
        const sha256 = typeof body?.sha256 === 'string' ? body.sha256.toLowerCase() : '';
        // The student picks which government ID is presented; unknown keys are
        // ignored rather than rejected so an older client still screens fine.
        const declaredKey = typeof body?.id_type_declared === 'string' ? body.id_type_declared.trim() : '';
        const declaredIdType = declaredKey && ID_TYPE_LABELS[declaredKey] ? declaredKey : null;
        // The guardian ID is captured front and back; either the document type
        // or the presence of a back image switches the provider to ID mode.
        const idMode = documentType === 'parent_id' || Boolean(backBase64);

        if (!Number.isFinite(applicationId) || applicationId <= 0) {
            return json({ error: 'A valid application is required.' }, 400);
        }
        if (!/^[a-z0-9_]{2,64}$/i.test(documentType)) {
            return json({ error: 'A valid document type is required.' }, 400);
        }
        if (!ALLOWED_MIME.has(mimeType)) {
            return json({ error: 'Only JPEG, PNG or WebP captures can be screened.' }, 400);
        }
        if (!base64 || !/^[A-Za-z0-9+/=]+$/.test(base64.slice(0, 256))) {
            return json({ error: 'The captured image is missing or malformed.' }, 400);
        }
        if (Math.floor((base64.length * 3) / 4) > MAX_IMAGE_BYTES) {
            return json({ error: 'The captured image is too large to screen.' }, 413);
        }
        if (backBase64) {
            if (!ALLOWED_MIME.has(backMimeType)) {
                return json({ error: 'The back-side capture must be JPEG, PNG or WebP.' }, 400);
            }
            if (!/^[A-Za-z0-9+/=]+$/.test(backBase64.slice(0, 256))) {
                return json({ error: 'The back-side capture is missing or malformed.' }, 400);
            }
            if (Math.floor((backBase64.length * 3) / 4) > MAX_IMAGE_BYTES) {
                return json({ error: 'The back-side capture is too large to screen.' }, 413);
            }
        }

        const { data: application, error: applicationError } = await caller
            .from('applications')
            .select('id, user_id')
            .eq('id', applicationId)
            .maybeSingle();
        if (applicationError) {
            console.error('document-vision application lookup failed', applicationError);
            return json({ error: 'The application could not be read for screening.' }, 500);
        }
        if (!application) {
            return json({ error: 'That application could not be found.' }, 404);
        }
        if (application.user_id !== user.id) {
            return json({ error: 'You can only screen documents for your own application.' }, 403);
        }

        const validHash = /^[a-f0-9]{64}$/.test(sha256);
        // Only a well-formed SHA-256 is stored on the screening rows;
        // submit_document_version matches its screening_ref against this hash.
        const screeningSha = validHash ? sha256 : null;

        const apiKey = Deno.env.get('GEMINI_API_KEY');
        const model = Deno.env.get('GEMINI_MODEL') || DEFAULT_MODEL;
        if (!apiKey) {
            return json(unavailable('Automatic screening is not configured yet. NEAP Staff will review this capture manually.'));
        }

        // Daily quota (§6.5) runs before the duplicate lookup and before any
        // Gemini call. Over the limit the provider is not called.
        const usedBytes = Math.floor((base64.length * 3) / 4) + (backBase64 ? Math.floor((backBase64.length * 3) / 4) : 0);
        const configuredQuota = Math.floor(Number(Deno.env.get('VISION_DAILY_QUOTA')));
        const dailyQuota = Number.isFinite(configuredQuota) && configuredQuota > 0 ? configuredQuota : DEFAULT_DAILY_QUOTA;
        const quota = await reserveVisionQuota(admin, user.id, usedBytes, dailyQuota);
        if (!quota.allowed) {
            return json({
                error: 'Daily screening limit reached. NEAP Staff will review this capture manually.',
                code: 'NEAP_QUOTA_EXCEEDED',
            }, 429);
        }

        const duplicate = validHash
            ? await findDuplicate(admin, sha256, applicationId, documentType, user.id)
            : { duplicate: false, duplicate_count: 0 };

        // A known-exact copy is blocked without spending a vision call.
        if (duplicate.duplicate) {
            const screeningRef = await persistScreening(admin, {
                userId: user.id,
                applicationId,
                sha256: screeningSha,
                primary: {
                    dimension: 'duplicate',
                    outcome: 'possible_duplicate',
                    score: null,
                    indicators: ['duplicate_document'],
                    summary: 'The same file was already submitted on another requirement or account. Staff will review.',
                    model: null,
                    raw: { match: 'sha256', cross_document: true, duplicate_count: duplicate.duplicate_count },
                },
            });
            return json({
                status: 'rejected',
                source: 'duplicate',
                model: null,
                confidence: 1,
                checks: null,
                indicators: ['duplicate_document'],
                summary: 'This exact image was already submitted on another requirement or account.',
                ...(declaredIdType ? { declared_id_type: declaredIdType } : {}),
                duplicate: true,
                duplicate_count: duplicate.duplicate_count,
                checked_at: new Date().toISOString(),
                ...(screeningRef ? { screening_ref: screeningRef } : {}),
            });
        }

        // In ID mode the names on file let the provider flag an ID that clearly
        // belongs to nobody declared on the application. Advisory only.
        let ownerNames: string[] = [];
        if (idMode) {
            try {
                const [{ data: family }, { data: guardian }] = await Promise.all([
                    caller.from('family_backgrounds').select('father_name, mother_name').eq('user_id', user.id).maybeSingle(),
                    caller.from('parents_guardians').select('name').eq('user_id', user.id).maybeSingle(),
                ]);
                ownerNames = [family?.father_name, family?.mother_name, guardian?.name]
                    .map((name) => (typeof name === 'string' ? name.trim() : ''))
                    .filter(Boolean)
                    .slice(0, 4);
            } catch (nameError) {
                console.error('document-vision guardian name lookup failed', nameError);
            }
        }

        try {
            const images: CaptureImage[] = [{ mimeType, base64 }];
            if (backBase64) images.push({ mimeType: backMimeType, base64: backBase64 });
            const raw = await askGemini(
                apiKey,
                model,
                images,
                idMode,
                ownerNames,
                declaredIdType ? ID_TYPE_LABELS[declaredIdType] : null,
                documentLabel || null,
            );
            const verdict = normalize(raw, duplicate, idMode, declaredIdType);

            // Advisory evidence (§6.4/§6.5). The primary 'identification' row
            // holds the full verdict; risk and capture-quality subsets are split
            // out as their own rows when present. Never official, never fraud.
            const riskIndicators = verdict.indicators.filter((item: string) => RISK_INDICATORS.has(item));
            const qualityIndicators = verdict.indicators.filter((item: string) => QUALITY_INDICATORS.has(item));
            const extras: ScreeningDimension[] = [];
            if (riskIndicators.length > 0) {
                extras.push({
                    dimension: 'risk',
                    outcome: verdict.status,
                    score: roundScore(verdict.confidence),
                    indicators: riskIndicators,
                    summary: verdict.summary,
                    model,
                    raw,
                });
            }
            if (qualityIndicators.length > 0) {
                extras.push({
                    dimension: 'capture_quality',
                    outcome: verdict.status,
                    score: roundScore(verdict.confidence),
                    indicators: qualityIndicators,
                    summary: verdict.summary,
                    model,
                    raw,
                });
            }
            const screeningRef = await persistScreening(admin, {
                userId: user.id,
                applicationId,
                sha256: screeningSha,
                primary: {
                    dimension: 'identification',
                    outcome: verdict.status,
                    score: roundScore(verdict.confidence),
                    indicators: verdict.indicators,
                    summary: verdict.summary,
                    model,
                    raw,
                },
                extras,
            });

            return json({
                ...verdict,
                model,
                ...(screeningRef ? { screening_ref: screeningRef } : {}),
            });
        } catch (visionError) {
            console.error('document-vision provider failed', visionError);
            return json(unavailable('Automatic screening could not be completed. NEAP Staff will review this capture manually.', duplicate));
        }
    } catch (error) {
        console.error('document-vision function failed', error);
        return json({ error: error?.message ?? 'Unexpected error.' }, 500);
    }
});
