import { createClient } from 'npm:@supabase/supabase-js@2';

/**
 * E-NEAP document-vision screening.
 *
 * Called by the student capture modal right after a live frame is captured.
 * The result decides whether the SPA allows the submission:
 *
 *   accepted         live-looking photo of a physical document
 *   review_required  usable, but something (printed copy, glare, crop) needs
 *                    a human look — submission is allowed
 *   rejected         clear screen/screenshot/AI/edited capture, not a
 *                    document, or an exact duplicate — submission is blocked
 *   unavailable      no provider or provider error — submission is allowed
 *                    and NEAP Staff review it manually
 *
 * The verdict is advisory for staff and is stored with the capture session.
 * It never writes document verification fields itself.
 *
 * Required Edge Function secret:
 *   GEMINI_API_KEY   Google AI Studio key with access to the Gemini API
 * Optional:
 *   GEMINI_MODEL     defaults to gemini-2.5-flash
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
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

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
    'duplicate_document',
]);

const PROMPT = `You are a document-capture screener for a government scholarship office.
The attached image is a photo a student just took with their phone camera of a paper document.

Decide whether the image is a genuine live photo of a physical paper document, or
whether it has been faked, re-photographed from a screen, printed, or generated.

Reject (verdict "rejected") when there is clear evidence of any of these:
- The image is a photo of a screen or monitor: visible bezel, UI elements, cursor,
  reflections, pixel grid, or moiré patterns.
- The image is a screenshot, saved digital file, scanned PDF, or downloaded image
  rather than a live camera photo of paper.
- The image looks AI-generated or synthetic: impossible or melting text, diffusion
  artifacts, nonsensical stamps or seals, perfectly smooth surfaces, hallucinated text.
- The image was edited or composited: pasted regions, mismatched lighting or
  perspective, cloned areas, painted-out text.
- The image is not a document at all (no paper sheet or official document visible).

Use "review_required" when it might still be a physical original but something is
ambiguous:
- It looks like a photocopy or a print-out on coupon bond or plain paper (possible
  printed reproduction) — this alone must NOT be rejected, only flagged.
- The photo has heavy glare, a bad crop, low resolution, or the document is partly
  hidden.
- There is not enough evidence to be sure either way.

Use "accepted" only when the image looks like a live photo of a physical paper
document with no significant manipulation indicators. Perspective, rotation and the
phone's own lighting are normal and must not count against it.

Be honest: if you cannot tell, use "review_required". Never invent certainty.
Return a neutral summary of at most 40 words. Do not include the document's
personal contents in the summary.`;

const RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
        verdict: { type: 'STRING', enum: ['accepted', 'review_required', 'rejected'] },
        confidence: { type: 'NUMBER' },
        live_photo: { type: 'BOOLEAN' },
        screen_detected: { type: 'BOOLEAN' },
        ai_generated_suspected: { type: 'BOOLEAN' },
        printed_copy_suspected: { type: 'BOOLEAN' },
        edited_suspected: { type: 'BOOLEAN' },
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
                ],
            },
        },
        summary: { type: 'STRING' },
    },
    required: ['verdict', 'confidence', 'live_photo', 'screen_detected', 'ai_generated_suspected', 'printed_copy_suspected', 'edited_suspected', 'indicators', 'summary'],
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

function normalize(raw: any, duplicate: { duplicate: boolean; duplicate_count: number }) {
    const indicators = new Set<string>();
    if (Array.isArray(raw?.indicators)) {
        for (const item of raw.indicators) {
            if (typeof item === 'string' && KNOWN_INDICATORS.has(item)) indicators.add(item);
        }
    }
    if (raw?.screen_detected) indicators.add('screen_detected');
    if (raw?.ai_generated_suspected) indicators.add('ai_generated');
    if (raw?.printed_copy_suspected) indicators.add('printed_reproduction');
    if (raw?.edited_suspected) indicators.add('edited_or_composited');
    if (duplicate.duplicate) indicators.add('duplicate_document');

    const hardReject =
        duplicate.duplicate
        || Boolean(raw?.screen_detected)
        || Boolean(raw?.ai_generated_suspected)
        || Boolean(raw?.edited_suspected)
        || indicators.has('screenshot_not_photo')
        || indicators.has('not_a_document');

    let status: string = raw?.verdict === 'rejected' || raw?.verdict === 'review_required' ? raw.verdict : 'accepted';

    // A printed/coupon-bond reproduction is a concern, never an automatic block.
    if (status === 'accepted' && (raw?.printed_copy_suspected || raw?.live_photo === false)) {
        status = 'review_required';
    }
    if (
        status !== 'rejected'
        && (
            indicators.has('document_not_visible')
            || indicators.has('document_partially_cropped')
            || indicators.has('heavy_glare')
            || indicators.has('low_resolution')
            || indicators.has('printed_reproduction')
            || indicators.has('no_paper_texture')
        )
    ) {
        status = 'review_required';
    }
    if (hardReject) status = 'rejected';

    const fallback =
        status === 'rejected'
            ? 'This capture cannot be accepted as a live photo of the original document.'
            : status === 'review_required'
              ? 'NEAP Staff will review this capture before verifying it.'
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
            printed_copy_suspected: Boolean(raw?.printed_copy_suspected),
            edited_suspected: Boolean(raw?.edited_suspected),
        },
        indicators: [...indicators],
        summary: summary || fallback,
        duplicate: duplicate.duplicate,
        duplicate_count: duplicate.duplicate_count,
        checked_at: new Date().toISOString(),
    };
}

async function askGemini(apiKey: string, model: string, mimeType: string, base64: string) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(18_000),
        body: JSON.stringify({
            contents: [
                {
                    role: 'user',
                    parts: [{ text: PROMPT }, { inlineData: { mimeType, data: base64 } }],
                },
            ],
            generationConfig: {
                temperature: 0,
                topP: 0.1,
                maxOutputTokens: 2048,
                responseMimeType: 'application/json',
                responseSchema: RESPONSE_SCHEMA,
            },
        }),
    });

    if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`Gemini returned ${response.status}${detail ? `: ${detail.slice(0, 240)}` : ''}`);
    }

    const payload = await response.json();
    const parts = payload?.candidates?.[0]?.content?.parts ?? [];
    const text = parts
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

        const body = await req.json().catch(() => null);
        const applicationId = Number(body?.application_id);
        const documentType = String(body?.document_type ?? '');
        const mimeType = String(body?.mime_type ?? '');
        const rawImage = String(body?.image_base64 ?? '').trim();
        const base64 = (rawImage.startsWith('data:') && rawImage.includes(',') ? rawImage.slice(rawImage.indexOf(',') + 1) : rawImage).replace(/\s+/g, '');
        const sha256 = typeof body?.sha256 === 'string' ? body.sha256.toLowerCase() : '';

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
        const duplicate = validHash
            ? await findDuplicate(admin, sha256, applicationId, documentType, user.id)
            : { duplicate: false, duplicate_count: 0 };

        // A known-exact copy is blocked without spending a vision call.
        if (duplicate.duplicate) {
            return json({
                status: 'rejected',
                source: 'duplicate',
                model: null,
                confidence: 1,
                checks: null,
                indicators: ['duplicate_document'],
                summary: 'This exact image was already submitted on another requirement or account.',
                duplicate: true,
                duplicate_count: duplicate.duplicate_count,
                checked_at: new Date().toISOString(),
            });
        }

        const apiKey = Deno.env.get('GEMINI_API_KEY');
        const model = Deno.env.get('GEMINI_MODEL') || DEFAULT_MODEL;
        if (!apiKey) {
            return json(unavailable('Automatic screening is not configured yet. NEAP Staff will review this capture manually.', duplicate));
        }

        try {
            const raw = await askGemini(apiKey, model, mimeType, base64);
            return json({ ...normalize(raw, duplicate), model });
        } catch (visionError) {
            console.error('document-vision provider failed', visionError);
            return json(unavailable('Automatic screening could not be completed. NEAP Staff will review this capture manually.', duplicate));
        }
    } catch (error) {
        console.error('document-vision function failed', error);
        return json({ error: error?.message ?? 'Unexpected error.' }, 500);
    }
});
