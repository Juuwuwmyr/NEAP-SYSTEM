import { supabase, DOCUMENT_BUCKET } from './supabase';
import { cached, invalidateData, peekCached } from './queryCache';
import { sendPush } from './push';
import { callRpc, parseRpcError } from './rpc';
import { documentLabel } from '../constants/scholarship';
import { normalizeScholarshipBenefit, resolveScholarshipBenefit } from './scholarship';

async function run(query, label) {
    const { data, error } = await query;
    if (error) {
        // Never surface raw database diagnostics (table/column/function names)
        // in the interface — only the caller's plain-language label.
        const failure = new Error(label || 'Something went wrong. Please try again.');
        failure.code = error.code ?? null;
        failure.details = error.details ?? null;
        failure.hint = error.hint ?? null;
        failure.raw = error;
        throw failure;
    }
    return data;
}

// ── Phase 3 RPC helpers ──────────────────────────────────────────────────────

/** True when the Phase 3 RPC migration has not been applied yet. */
function rpcUnavailable(error) {
    return error?.code === 'NEAP_RPC_UNAVAILABLE';
}

/** Prerequisites that callers treat as their own error code. */
const PREREQUISITE_CODES = new Set([
    'PERIOD_CLOSED',
    'REAPPLICATION_CLOSED',
    'DOC_LOCKED',
    'SESSION_EXPIRED',
    'SESSION_USED',
    'DOC_IN_DRAFT',
    'EVALUATION_MISSING',
    'ENDORSEMENT_MISSING',
    'DOCUMENTS_NOT_VERIFIED',
    'NOT_ELIGIBLE',
    'CONFIG',
]);

/**
 * Normalise an RPC failure into an Error carrying `.code` (the NEAP code, or
 * the prerequisite name for NEAP_PREREQUISITE), `.rpcCode`, `.details` and
 * `.prerequisite` so pages can show a clear, specific message.
 */
function rpcFailure(error, fallbackMessage) {
    const parsed = parseRpcError(error);
    const prerequisite = parsed.details && typeof parsed.details === 'object'
        ? parsed.details.prerequisite ?? null
        : null;
    const code = parsed.code === 'NEAP_PREREQUISITE' && prerequisite && PREREQUISITE_CODES.has(prerequisite)
        ? prerequisite
        : parsed.code;
    const failure = new Error(parsed.message || fallbackMessage || 'Something went wrong.');
    failure.code = code;
    failure.rpcCode = parsed.code;
    failure.details = parsed.details ?? null;
    failure.prerequisite = prerequisite;
    return failure;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STUDENT_ERROR_MESSAGES = {
    PERIOD_CLOSED: 'The application period is closed. NEAP is not accepting new applications or submissions right now.',
    REAPPLICATION_CLOSED: 'Re-applications are currently closed. Please contact the NEAP Office if you believe this is a mistake.',
    SESSION_EXPIRED: 'Your capture session expired. Close this window and capture the document again.',
    SESSION_USED: 'This capture session was already used to submit a document. Capture the document again to submit a new version.',
    DOC_LOCKED: 'This document is locked because it has already been verified. Contact the NEAP Office if a correction is needed.',
    DOC_IN_DRAFT: 'Finish and submit your application before capturing documents.',
    DOCUMENTS_NOT_VERIFIED: 'All required documents must be verified first.',
    NOT_ELIGIBLE: 'Your application is not eligible for this step yet.',
    VALIDATION: 'Some of the details could not be validated. Please review them and try again.',
    DISABLED: 'Document capture is temporarily unavailable. Please try again later or contact the NEAP Office.',
    INVALID_STATE: 'This action is not available while your application is in its current status.',
    FORBIDDEN: 'Your account is not allowed to perform this action.',
    UNAUTHENTICATED: 'Your session has expired. Please sign in again.',
    CONFLICT: 'This record changed in the meantime. Refresh the page and try again.',
    NOT_FOUND: 'This record could not be found. Refresh the page and try again.',
};

/**
 * Clear, student-friendly sentence for an RPC failure (`NEAP_*` code or
 * prerequisite), for inline messages in the student panel. Falls back to the
 * error's own message, then `fallback`.
 */
export function rpcErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
    if (!error) return fallback;
    const rawCode = typeof error === 'string' ? error : (error.code ?? error.rpcCode ?? null);
    const prerequisite = typeof error === 'object' ? error.prerequisite ?? null : null;
    const code = String(rawCode ?? '').replace(/^NEAP_/, '');
    if (code && STUDENT_ERROR_MESSAGES[code]) return STUDENT_ERROR_MESSAGES[code];
    if (prerequisite && STUDENT_ERROR_MESSAGES[prerequisite]) return STUDENT_ERROR_MESSAGES[prerequisite];
    if (typeof error === 'object' && error.message) return error.message;
    return fallback;
}

function isUuid(value) {
    return typeof value === 'string' && UUID_RE.test(value.trim());
}

function normalizeScreeningRef(value) {
    if (typeof value !== 'string') return null;
    const ref = value.trim().toLowerCase();
    return UUID_RE.test(ref) ? ref : null;
}

/** Fetch a single application row, bypassing the read cache. */
async function fetchApplicationRow(applicationId) {
    const row = await run(
        supabase.from('applications').select('*').eq('id', applicationId).single(),
        'Could not load the application'
    );
    invalidateData();
    return row;
}

/** Fetch a single application document row, bypassing the read cache. */
async function fetchDocumentRow(documentId) {
    const row = await run(
        supabase.from('application_documents').select('*').eq('id', documentId).single(),
        'Could not load the document'
    );
    return row;
}

/** Archived rows are soft-hidden; rows read before the migration lack the field. */
function withoutArchived(rows) {
    return (rows ?? []).filter((row) => !row.is_archived);
}

/** PostgREST reports a column/function missing from the schema cache. */
function isArchiveSchemaError(error) {
    const message = error?.message ?? '';
    return (
        error?.code === 'PGRST204'
        || error?.code === 'PGRST202'
        || error?.code === '42703'
        || /is_archived|archived_at|admin_delete_account/i.test(message)
        || (/schema cache/i.test(message) && /column/i.test(message))
    );
}

async function setArchived(table, id, archived, label, extraValues = {}) {
    const { data, error } = await supabase
        .from(table)
        .update({ is_archived: archived, ...extraValues })
        .eq('id', id)
        .select('*');
    if (error) {
        if (isArchiveSchemaError(error)) {
            throw new Error(`${label}: this feature needs a system update before it can be used. Contact the NEAP system administrator.`);
        }
        throw new Error(`${label}. Please try again.`);
    }
    if (!data?.length) {
        throw new Error(`${label}: you do not have permission for this record.`);
    }
    return data[0];
}

export async function logActivity({ action, category, description, subjectType, subjectId, properties }) {
    // Every audited action is a write — drop cached reads before it lands.
    invalidateData();
    if (!supabase) return;
    await supabase.from('activity_logs').insert({
        action,
        category,
        description,
        subject_type: subjectType ?? null,
        subject_id: subjectId ?? null,
        properties: properties ?? null,
    });
}

export async function fetchProfile(userId) {
    return run(
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        'Could not load your profile'
    );
}

/**
 * Latest application for a student (draft or otherwise). Archived rows are
 * skipped client-side so this keeps working before the archive migration.
 */
export async function fetchLatestApplication(userId) {
    return cached(`application:latest:${userId}`, async () => {
        const rows = await run(
            supabase
                .from('applications')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
                .limit(5),
            'Could not load your application'
        );
        return withoutArchived(rows)[0] ?? null;
    });
}

/** Latest application of a specific type ('new' or 'renewal'). */
function fetchLatestOfType(userId, type) {
    return cached(`application:latest:${type}:${userId}`, async () => {
        const rows = await run(
            supabase
                .from('applications')
                .select('*')
                .eq('user_id', userId)
                .eq('application_type', type)
                .order('created_at', { ascending: false })
                .limit(5),
            'Could not load your application'
        );
        return withoutArchived(rows)[0] ?? null;
    });
}

/** Latest first-time (new) application, used for wizard progress. */
export async function fetchLatestNewApplication(userId) {
    return fetchLatestOfType(userId, 'new');
}

/** The student's approved application, if any (flags existing beneficiaries). */
export async function fetchApprovedApplication(userId) {
    return cached(`application:approved:${userId}`, async () => {
        const rows = await run(
            supabase
                .from('applications')
                .select('*')
                .eq('user_id', userId)
                .eq('status', 'approved')
                .order('reviewed_at', { ascending: false })
                .limit(20),
            'Could not check your scholarship status'
        );
        return withoutArchived(rows)[0] ?? null;
    });
}

/** Statuses that close an application for good (a new draft is needed). */
const FINAL_APPLICATION_STATUSES = ['rejected', 'approved', 'waitlisted'];

async function createApplicationLegacy(userId, applicationType = 'new') {
    const reference = await run(supabase.rpc('next_reference_no'), 'Could not create a reference number');
    const created = await run(
        supabase
            .from('applications')
            .insert({
                user_id: userId,
                application_type: applicationType,
                reference_no: reference,
                status: 'draft',
                eligibility: 'pending',
            })
            .select('*')
            .single(),
        'Could not start your application'
    );
    await logActivity({
        action: 'application.create',
        category: 'application',
        description: 'New scholarship application started.',
        subjectType: 'application',
        subjectId: created.id,
    });
    return created;
}

/**
 * Start a new draft application (create_application RPC). Falls back to the
 * legacy reference-number + insert path while the RPC migration is missing.
 */
export async function createApplication(userId, periodId = null, applicationType = 'new') {
    if (!supabase || !userId) throw new Error('You are not signed in.');
    try {
        const created = await callRpc('create_application', { p_period_id: periodId ?? null });
        if (!created?.id) throw new Error('Could not start your application.');
        invalidateData();
        return created;
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not start your application');
    }
    return createApplicationLegacy(userId, applicationType);
}

/**
 * Returns the in-progress first-time application, creating a fresh draft when
 * none is usable. NEAP has no renewal form: an approved scholar submits a
 * complete new application once the admin opens re-application for the next
 * period — until then, no new draft is created.
 */
export async function ensureApplication(userId) {
    const existing = await fetchLatestOfType(userId, 'new');
    const reusable = existing && !FINAL_APPLICATION_STATUSES.includes(existing.status);
    if (reusable) return existing;

    const approved = existing?.status === 'approved' ? existing : await fetchApprovedApplication(userId);
    if (approved) {
        const settings = await fetchSettings();
        if (settings.reapplication_open !== '1') {
            const closed = new Error('Applications for the next semester are not open yet. NEAP will announce when approved scholars can apply again.');
            closed.code = 'REAPPLICATION_CLOSED';
            throw closed;
        }
    }

    try {
        return await createApplication(userId);
    } catch (error) {
        // Period/re-application gates come back as NEAP_PREREQUISITE; the
        // helper surfaces PERIOD_CLOSED / REAPPLICATION_CLOSED as the code.
        if (error?.code === 'REAPPLICATION_CLOSED' || error?.code === 'PERIOD_CLOSED') {
            throw error;
        }
        if (error?.rpcCode === 'NEAP_CONFLICT' || error?.code === 'NEAP_CONFLICT') {
            const activeId = error?.details?.application_id;
            if (activeId) {
                const active = await run(
                    supabase.from('applications').select('*').eq('id', activeId).maybeSingle(),
                    'Could not load your application'
                );
                if (active) return active;
            }
            const latest = await fetchLatestOfType(userId, 'new');
            if (latest && !FINAL_APPLICATION_STATUSES.includes(latest.status)) return latest;
        }
        throw error;
    }
}

async function submitApplicationLegacy(applicationId, resubmit = false) {
    const updated = await run(
        supabase
            .from('applications')
            .update({ status: 'submitted', submitted_at: new Date().toISOString() })
            .eq('id', applicationId)
            .select('*')
            .single(),
        resubmit ? 'Could not resubmit the application' : 'Could not submit the application'
    );
    await logActivity({
        action: resubmit ? 'application.resubmitted' : 'application.submitted',
        category: 'application',
        description: resubmit
            ? `Application ${updated.reference_no ?? updated.id} resubmitted.`
            : `Submitted ${updated.application_type === 'renewal' ? 'renewal' : 'new'} scholarship application ${updated.reference_no ?? updated.id}.`,
        subjectType: 'application',
        subjectId: updated.id,
        properties: { reference_no: updated.reference_no, application_type: updated.application_type },
    });
    invalidateData();
    return updated;
}

/** Submit a draft application (submit_application RPC). */
export async function submitApplication(applicationId) {
    if (!supabase) throw new Error('You are not signed in.');
    if (!applicationId) throw new Error('Missing application.');
    try {
        const updated = await callRpc('submit_application', { p_application_id: applicationId });
        invalidateData();
        return updated;
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not submit the application');
    }
    return submitApplicationLegacy(applicationId, false);
}

/** Resubmit an application returned for correction (resubmit_application RPC). */
export async function resubmitApplication(applicationId) {
    if (!supabase) throw new Error('You are not signed in.');
    if (!applicationId) throw new Error('Missing application.');
    try {
        const updated = await callRpc('resubmit_application', { p_application_id: applicationId });
        invalidateData();
        return updated;
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not resubmit the application');
    }
    return submitApplicationLegacy(applicationId, true);
}

export async function fetchFullApplication(userId) {
    return cached(`profile:full:${userId}`, () =>
        Promise.all([
            run(supabase.from('applicant_profiles').select('*').eq('user_id', userId).maybeSingle()),
            run(supabase.from('educational_backgrounds').select('*').eq('user_id', userId).maybeSingle()),
            run(supabase.from('family_backgrounds').select('*').eq('user_id', userId).maybeSingle()),
            run(supabase.from('parents_guardians').select('*').eq('user_id', userId).maybeSingle()),
        ]).then(([applicant, education, family, guardian]) => ({ applicant, education, family, guardian }))
    );
}

export async function upsertOwn(table, userId, values) {
    const saved = await run(
        supabase.from(table).upsert({ ...values, user_id: userId }, { onConflict: 'user_id' }).select('*').single(),
        'Could not save your information'
    );
    invalidateData();
    return saved;
}

export async function fetchDocuments(applicationId) {
    return cached(`documents:${applicationId}`, () =>
        run(
            supabase
                .from('application_documents')
                .select('*')
                .eq('application_id', applicationId)
                .order('document_type'),
            'Could not load your documents'
        )
    );
}

export async function fetchVerifications(documentIds) {
    if (!documentIds.length) return [];
    const key = `verifications:${[...documentIds].sort().join(',')}`;
    return cached(key, () =>
        run(
            supabase
                .from('document_verifications')
                .select('*, verifier:profiles!document_verifications_verified_by_fkey(full_name)')
                .in('document_id', documentIds)
                .order('verification_date', { ascending: true }),
            'Could not load verification history'
        )
    );
}

/** Every uploaded version of the given documents, newest first. */
export async function fetchDocumentVersions(documentIds) {
    if (!documentIds?.length) return [];
    const key = `document-versions:${[...documentIds].sort().join(',')}`;
    return cached(key, () =>
        run(
            supabase
                .from('document_versions')
                .select('*')
                .in('document_id', documentIds)
                .order('version_number', { ascending: false }),
            'Could not load document versions'
        )
    );
}

export async function fetchSecurityAssessments(documentIds) {
    if (!documentIds.length) return [];
    const key = `assessments:${[...documentIds].sort().join(',')}`;
    return cached(key, () =>
        run(
            supabase
                .from('document_security_assessments')
                .select('*')
                .in('document_id', documentIds)
                .order('assessment_date', { ascending: true }),
            'Could not load document assessments'
        )
    );
}

/**
 * Capture sessions for the given documents. The student card and the staff
 * review screens read `integrity_check_results` from here — it holds the
 * device-side quality metrics and the automatic vision screening verdict.
 */
export async function fetchCaptureSessions(documentIds) {
    if (!documentIds?.length) return [];
    const key = `capture-sessions:${[...documentIds].sort().join(',')}`;
    return cached(key, () =>
        run(
            supabase
                .from('document_capture_sessions')
                .select('id, document_id, document_type, device_information, integrity_check_results, capture_started_at, capture_submitted_at')
                .in('document_id', documentIds),
            'Could not load capture screening results'
        )
    );
}

export async function fetchDocumentRequests(applicationId) {
    if (!applicationId) return [];
    return cached(`requests:${applicationId}`, () =>
        run(
            supabase
                .from('document_requests')
                .select('*')
                .eq('application_id', applicationId)
                .order('created_at', { ascending: false }),
            'Could not load document requests'
        )
    );
}

export async function signedDocumentUrl(path, options) {
    if (!path || !supabase) return null;
    const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(path, 60 * 10, options);
    if (error) return null;
    return data.signedUrl;
}

const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotateRight(value, bits) {
    return (value >>> bits) | (value << (32 - bits));
}

/**
 * Pure-JS SHA-256 for browsers/WebViews where `crypto.subtle` is missing
 * (insecure origins, old Safari, some embedded browsers). Only used as a
 * fallback; native WebCrypto runs first whenever it exists.
 */
function sha256Fallback(bytes) {
    const bitLength = bytes.length * 8;
    const total = ((bytes.length + 9 + 63) >> 6) << 6;
    const buffer = new Uint8Array(total);
    buffer.set(bytes);
    buffer[bytes.length] = 0x80;

    const view = new DataView(buffer.buffer);
    view.setUint32(total - 8, Math.floor(bitLength / 0x100000000), false);
    view.setUint32(total - 4, bitLength >>> 0, false);

    const h = new Uint32Array([
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ]);
    const w = new Uint32Array(64);

    for (let offset = 0; offset < total; offset += 64) {
        for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
        for (let i = 16; i < 64; i++) {
            const s0 = rotateRight(w[i - 15], 7) ^ rotateRight(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotateRight(w[i - 2], 17) ^ rotateRight(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }

        let a = h[0];
        let b = h[1];
        let c = h[2];
        let d = h[3];
        let e = h[4];
        let f = h[5];
        let g = h[6];
        let hh = h[7];

        for (let i = 0; i < 64; i++) {
            const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (hh + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
            const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (s0 + maj) >>> 0;

            hh = g;
            g = f;
            f = e;
            e = (d + temp1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) >>> 0;
        }

        h[0] = (h[0] + a) >>> 0;
        h[1] = (h[1] + b) >>> 0;
        h[2] = (h[2] + c) >>> 0;
        h[3] = (h[3] + d) >>> 0;
        h[4] = (h[4] + e) >>> 0;
        h[5] = (h[5] + f) >>> 0;
        h[6] = (h[6] + g) >>> 0;
        h[7] = (h[7] + hh) >>> 0;
    }

    return Array.from(h, (word) => word.toString(16).padStart(8, '0')).join('');
}

function readBlobBytes(blob) {
    if (typeof blob.arrayBuffer === 'function') {
        return blob.arrayBuffer();
    }
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error ?? new Error('The capture could not be read.'));
        reader.readAsArrayBuffer(blob);
    });
}

export async function sha256Hex(blob) {
    const buffer = await readBlobBytes(blob);
    const subtle = globalThis.crypto?.subtle;
    if (subtle) {
        try {
            const digest = await subtle.digest('SHA-256', buffer);
            return Array.from(new Uint8Array(digest))
                .map((byte) => byte.toString(16).padStart(2, '0'))
                .join('');
        } catch {
            // WebCrypto can be present but blocked (insecure origin / old WebKit).
        }
    }
    return sha256Fallback(new Uint8Array(buffer));
}

/** `crypto.randomUUID` fallback for Safari < 15.4 and older WebViews. */
export function randomId() {
    const cryptoApi = globalThis.crypto;
    if (typeof cryptoApi?.randomUUID === 'function') {
        try {
            return cryptoApi.randomUUID();
        } catch {
            // Fall through to the manual generator.
        }
    }
    const bytes = new Uint8Array(16);
    if (typeof cryptoApi?.getRandomValues === 'function') {
        cryptoApi.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function deviceInformation() {
    return {
        user_agent: navigator.userAgent,
        platform: navigator.platform ?? '',
        language: navigator.language ?? '',
        screen: `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`,
    };
}

/**
 * Start a server-issued capture session (start_capture_session RPC, D11).
 * Returns `{ session_id, token, expires_at }`, or `null` when the RPC
 * migration is not installed yet so callers can use the legacy flow.
 */
export async function startCaptureSession(applicationId, documentType, device) {
    if (!supabase) throw new Error('You are not signed in.');
    if (!applicationId) throw new Error('Missing application.');
    if (!documentType) throw new Error('Missing document type.');

    const deviceInfo = deviceInformation();
    if (device && typeof device === 'object') {
        Object.entries(device).forEach(([key, value]) => {
            if (value !== undefined && value !== null) deviceInfo[key] = value;
        });
    }

    try {
        const session = await callRpc('start_capture_session', {
            p_application_id: applicationId,
            p_document_type: documentType,
            p_device: deviceInfo,
        });
        if (!session?.token) throw new Error('Could not start a secure capture session.');
        invalidateData();
        return {
            session_id: session.session_id ?? null,
            token: session.token,
            expires_at: session.expires_at ?? null,
        };
    } catch (error) {
        if (rpcUnavailable(error)) return null;
        throw rpcFailure(error, 'Could not start a secure capture session');
    }
}

/**
 * Whitelisted advisory metrics derived from the client-side quality analysis
 * and the pre-submit screening verdict. The server only copies the known keys
 * and never treats them as proof — staff make the final decision.
 */
function buildCaptureClientMetrics({ quality, vision, capturedAt, declaredIdType }) {
    const metrics = {};
    const status = vision?.status;
    const assessed = status === 'accepted' || status === 'review_required' || status === 'rejected';

    if (assessed) {
        const suspicious = Boolean(vision?.checks?.ai_generated_suspected || vision?.checks?.edited_suspected) || status === 'rejected';
        metrics.camera_security_status = status === 'rejected'
            ? 'suspicious'
            : status === 'review_required'
                ? 'review_required'
                : 'secure_capture';
        metrics.authenticity_assessment = suspicious
            ? 'possible_manipulation'
            : status === 'review_required'
                ? 'review_required'
                : 'no_significant_indicators';
        metrics.manipulation_risk_level = suspicious ? 'medium' : status === 'accepted' ? 'none' : 'unknown';
    }

    if (quality?.status && ['passed', 'review_required', 'failed'].includes(quality.status)) {
        metrics.image_quality_status = quality.status;
    }

    if (vision) {
        metrics.status = status ?? 'unavailable';
        metrics.outcome = status ?? 'unavailable';
        metrics.summary = typeof vision.summary === 'string' ? vision.summary.slice(0, 500) : '';
        metrics.indicators = Array.isArray(vision.indicators) ? vision.indicators : [];
        metrics.source = vision.source ?? 'none';
        metrics.model = vision.model ?? null;
        metrics.checked_at = vision.checked_at ?? null;
        metrics.reason = vision.reason ?? null;
        metrics.duplicate = Boolean(vision.duplicate);
        metrics.duplicate_count = Number(vision.duplicate_count) || 0;
        if (vision.duplicate) metrics.duplicate_status = 'possible_duplicate';
        const confidence = Number.isFinite(vision.confidence) ? Math.max(0, Math.min(1, Number(vision.confidence))) : null;
        if (confidence !== null) {
            metrics.confidence = confidence;
            metrics.confidence_score = confidence;
        }
    }

    if (quality) {
        metrics.quality = {
            status: quality.status ?? null,
            brightness: quality.brightness ?? null,
            contrast: quality.contrast ?? null,
            sharpness: quality.sharpness ?? null,
            glare: quality.glare ?? null,
            indicators: quality.indicators ?? [],
        };
    }

    if (declaredIdType) metrics.declared_id_type = declaredIdType;
    if (capturedAt) metrics.captured_at = capturedAt;

    return Object.keys(metrics).length ? metrics : null;
}

async function uploadDocumentBlob(path, blob, contentType) {
    const { error: uploadError } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .upload(path, blob, { contentType, upsert: false, cacheControl: '3600' });
    if (uploadError) throw new Error('Upload failed. Check your internet connection and try again.');
}

async function removeUploadedBlob(path) {
    if (!path || !supabase) return;
    try {
        await supabase.storage.from(DOCUMENT_BUCKET).remove([path]);
    } catch {
        // Best-effort cleanup of an orphaned upload.
    }
}

/** Legacy direct-table capture path, used only before the RPC migration. */
async function persistCapturedDocumentLegacy({
    user,
    application,
    requirement,
    blob,
    sha256,
    quality,
    vision,
    capturedAt,
    declaredIdType,
    uploaded = null,
}) {
    const now = capturedAt ?? new Date().toISOString();
    const device = declaredIdType
        ? { ...deviceInformation(), declared_id_type: declaredIdType }
        : deviceInformation();

    const token = randomId();
    const session = await run(
        supabase
            .from('document_capture_sessions')
            .insert({
                token,
                user_id: user.id,
                application_id: application.id,
                document_type: requirement.key,
                status: 'started',
                capture_started_at: now,
                device_information: device,
                integrity_check_results: {
                    client_metrics: quality ?? null,
                    vision: vision ?? null,
                },
            })
            .select('*')
            .single(),
        'Could not start a secure capture session'
    );

    // Live captures arrive as WebP (JPEG fallback) — record the real format so
    // previews and downloads keep the correct MIME type.
    const contentType = uploaded?.contentType ?? (blob.type || 'image/jpeg');
    const extension = uploaded?.extension ?? (contentType === 'image/webp' ? 'webp' : 'jpg');
    const path = uploaded?.path ?? `${user.id}/${application.id}/${requirement.key}/${Date.now()}.${extension}`;
    if (!uploaded) await uploadDocumentBlob(path, blob, contentType);

    const hash = sha256 ?? (await sha256Hex(blob));

    const existing = await run(
        supabase
            .from('application_documents')
            .select('*')
            .eq('application_id', application.id)
            .eq('document_type', requirement.key)
            .maybeSingle(),
        'Could not check the existing document'
    );

    let document;
    if (existing) {
        if (existing.document_status === 'verified' || existing.locked_at) {
            throw new Error('This document is already verified and locked. Ask NEAP staff to reopen it before resubmitting.');
        }
        document = await run(
            supabase
                .from('application_documents')
                .update({
                    file_path: path,
                    file_name: path.split('/').pop(),
                    original_filename: `${requirement.key}.${extension}`,
                    file_type: contentType,
                    file_size: blob.size,
                    sha256_hash: hash,
                    capture_session_id: session.id,
                    submitted_at: now,
                    current_version: (existing.current_version ?? 1) + 1,
                })
                .eq('id', existing.id)
                .select('*')
                .single(),
            'Could not save your document'
        );
    } else {
        document = await run(
            supabase
                .from('application_documents')
                .insert({
                    application_id: application.id,
                    document_type: requirement.key,
                    submission_type: 'camera',
                    file_path: path,
                    file_name: path.split('/').pop(),
                    original_filename: `${requirement.key}.${extension}`,
                    file_type: contentType,
                    file_size: blob.size,
                    sha256_hash: hash,
                    capture_session_id: session.id,
                    submitted_at: now,
                    current_version: 1,
                })
                .select('*')
                .single(),
            'Could not save your document'
        );
    }

    await run(
        supabase.from('document_versions').insert({
            document_id: document.id,
            version_number: document.current_version,
            file_path: path,
            original_filename: `${requirement.key}.${extension}`,
            file_type: contentType,
            file_size: blob.size,
            sha256_hash: hash,
            capture_session_id: session.id,
            uploaded_by: user.id,
        }),
        'Could not record the document version'
    );

    await supabase
        .from('document_capture_sessions')
        .update({
            status: 'submitted',
            capture_submitted_at: now,
            document_id: document.id,
        })
        .eq('id', session.id);

    await logActivity({
        action: 'document.capture',
        category: 'document',
        description: `Captured ${requirement.label} with the device camera.`,
        subjectType: 'application_document',
        subjectId: document.id,
        properties: {
            document_type: requirement.key,
            sha256: hash,
            quality: quality ?? null,
            vision_status: vision?.status ?? null,
            vision: vision ?? null,
        },
    });

    return document;
}

/**
 * Store a freshly captured document.
 *
 * New flow (D11): upload the blob to Storage first, then call
 * `submit_document_version` with the server-issued capture-session token. The
 * RPC creates/updates the document, version history, screening links, session
 * consumption, notifications and audit entry in one transaction.
 *
 * When no `sessionToken` is passed a fresh session is started through
 * `startCaptureSession`; if the RPCs are not installed yet the legacy
 * direct-table path runs unchanged.
 *
 * `vision` is the pre-submit screening verdict from the document-vision Edge
 * Function. It is advisory only and kept next to the local quality metrics so
 * staff can see what the automatic check reported for this capture.
 */
export async function submitCapturedDocument({
    user,
    application,
    requirement,
    blob,
    sha256,
    quality,
    vision,
    capturedAt,
    declaredIdType,
    sessionToken,
}) {
    if (!supabase || !user || !application) throw new Error('You are not signed in.');
    const now = capturedAt ?? new Date().toISOString();

    let token = sessionToken ?? null;
    if (!token) {
        const session = await startCaptureSession(
            application.id,
            requirement.key,
            declaredIdType ? { declared_id_type: declaredIdType } : undefined
        );
        if (!session) {
            return persistCapturedDocumentLegacy({
                user, application, requirement, blob, sha256, quality, vision, capturedAt, declaredIdType,
            });
        }
        token = session.token;
    }

    // Live captures arrive as WebP (JPEG fallback) — record the real format so
    // previews and downloads keep the correct MIME type.
    const contentType = blob.type || 'image/jpeg';
    const extension = contentType === 'image/webp' ? 'webp' : 'jpg';
    const path = `${user.id}/${application.id}/${requirement.key}/${Date.now()}.${extension}`;
    await uploadDocumentBlob(path, blob, contentType);

    try {
        const hash = sha256 ?? (await sha256Hex(blob));
        const args = {
            p_session_token: token,
            p_application_id: application.id,
            p_document_type: requirement.key,
            p_file_path: path,
            p_sha256: hash,
            p_file_type: contentType,
            p_file_size: blob.size,
            p_original_filename: `${requirement.key}.${extension}`,
            p_submission_type: 'camera',
            p_client_metrics: buildCaptureClientMetrics({
                quality,
                vision,
                capturedAt: now,
                declaredIdType: declaredIdType || undefined,
            }),
        };
        const screeningRef = normalizeScreeningRef(vision?.screening_ref);
        let document;
        try {
            document = await callRpc('submit_document_version', {
                ...args,
                ...(screeningRef ? { p_screening_ref: screeningRef } : {}),
            });
        } catch (refError) {
            // Screening is advisory; if its stored reference is missing or does
            // not match the file, submit once more without it.
            if (refError?.code === 'NEAP_VALIDATION' && refError?.details?.field === 'p_screening_ref') {
                document = await callRpc('submit_document_version', args);
            } else {
                throw refError;
            }
        }
        invalidateData();
        return document;
    } catch (submitError) {
        if (rpcUnavailable(submitError)) {
            return persistCapturedDocumentLegacy({
                user,
                application,
                requirement,
                blob,
                sha256,
                quality,
                vision,
                capturedAt,
                declaredIdType,
                uploaded: { path, contentType, extension },
            });
        }
        await removeUploadedBlob(path);
        throw rpcFailure(submitError, 'Could not save your document');
    }
}

const GALLERY_MAX_BYTES = 8 * 1024 * 1024;

/** Legacy direct-table gallery path, used only before the RPC migration. */
async function persistGalleryUploadLegacy({ user, application, requirement, file, uploaded = null }) {
    const now = new Date().toISOString();
    const contentType = uploaded?.contentType ?? (file.type || 'image/jpeg');
    const extension = uploaded?.extension
        ?? (contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg');
    const path = uploaded?.path ?? `${user.id}/${application.id}/${requirement.key}/${Date.now()}.${extension}`;
    if (!uploaded) await uploadDocumentBlob(path, file, contentType);

    const hash = await sha256Hex(file);
    const originalFilename = file.name || `${requirement.key}.${extension}`;

    const existing = await run(
        supabase
            .from('application_documents')
            .select('*')
            .eq('application_id', application.id)
            .eq('document_type', requirement.key)
            .maybeSingle(),
        'Could not check the existing document'
    );

    let document;
    if (existing) {
        if (existing.document_status === 'verified' || existing.locked_at) {
            throw new Error('This document is already verified and locked. Ask NEAP staff to reopen it before replacing it.');
        }
        document = await run(
            supabase
                .from('application_documents')
                .update({
                    submission_type: 'upload',
                    file_path: path,
                    file_name: path.split('/').pop(),
                    original_filename: originalFilename,
                    file_type: contentType,
                    file_size: file.size,
                    sha256_hash: hash,
                    capture_session_id: null,
                    submitted_at: now,
                    current_version: (existing.current_version ?? 1) + 1,
                })
                .eq('id', existing.id)
                .select('*')
                .single(),
            'Could not save your document'
        );
    } else {
        document = await run(
            supabase
                .from('application_documents')
                .insert({
                    application_id: application.id,
                    document_type: requirement.key,
                    submission_type: 'upload',
                    file_path: path,
                    file_name: path.split('/').pop(),
                    original_filename: originalFilename,
                    file_type: contentType,
                    file_size: file.size,
                    sha256_hash: hash,
                    capture_session_id: null,
                    submitted_at: now,
                    current_version: 1,
                })
                .select('*')
                .single(),
            'Could not save your document'
        );
    }

    await run(
        supabase.from('document_versions').insert({
            document_id: document.id,
            version_number: document.current_version,
            file_path: path,
            original_filename: originalFilename,
            file_type: contentType,
            file_size: file.size,
            sha256_hash: hash,
            capture_session_id: null,
            uploaded_by: user.id,
        }),
        'Could not record the document version'
    );

    await logActivity({
        action: 'document.upload',
        category: 'document',
        description: `Uploaded ${requirement.label} from the phone gallery.`,
        subjectType: 'application_document',
        subjectId: document.id,
        properties: {
            document_type: requirement.key,
            sha256: hash,
            file_type: contentType,
            file_size: file.size,
        },
    });

    return document;
}

/**
 * Store a document chosen from the phone gallery (LandBank screenshot).
 * Routes through start_capture_session + submit_document_version with
 * `submission_type: 'upload'`, with the legacy path as fallback.
 */
export async function submitGalleryUpload({ user, application, requirement, file }) {
    if (!supabase || !user || !application) throw new Error('You are not signed in.');
    if (!file) throw new Error('Choose an image from your gallery first.');
    if (!file.type?.startsWith('image/')) throw new Error('Only image files (PNG or JPEG) can be uploaded.');
    if (file.size > GALLERY_MAX_BYTES) throw new Error('The image is too large. Please choose one below 8 MB.');

    const contentType = file.type || 'image/jpeg';
    const extension = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
    const originalFilename = file.name || `${requirement.key}.${extension}`;

    const session = await startCaptureSession(application.id, requirement.key);
    if (!session) {
        return persistGalleryUploadLegacy({ user, application, requirement, file });
    }

    const path = `${user.id}/${application.id}/${requirement.key}/${Date.now()}.${extension}`;
    await uploadDocumentBlob(path, file, contentType);

    try {
        const hash = await sha256Hex(file);
        const document = await callRpc('submit_document_version', {
            p_session_token: session.token,
            p_application_id: application.id,
            p_document_type: requirement.key,
            p_file_path: path,
            p_sha256: hash,
            p_file_type: contentType,
            p_file_size: file.size,
            p_original_filename: originalFilename,
            p_submission_type: 'upload',
        });
        invalidateData();
        return document;
    } catch (uploadError) {
        if (rpcUnavailable(uploadError)) {
            return persistGalleryUploadLegacy({
                user, application, requirement, file, uploaded: { path, contentType, extension },
            });
        }
        await removeUploadedBlob(path);
        throw rpcFailure(uploadError, 'Could not save your document');
    }
}

export async function fetchAnnouncements(limit) {
    return cached(`announcements:published:${limit ?? 'all'}`, async () => {
        let query = supabase
            .from('announcements')
            .select('*')
            .eq('is_published', true)
            .order('published_at', { ascending: false });
        if (limit) query = query.limit(limit);
        // RLS hides archived rows once the migration runs; this also covers
        // databases still waiting for it.
        return withoutArchived(await run(query, 'Could not load announcements'));
    });
}

export async function fetchSettings() {
    return cached('settings:map', async () => {
        const rows = await run(supabase.from('settings').select('key, value'), 'Could not load settings');
        return Object.fromEntries((rows ?? []).map((row) => [row.key, row.value]));
    });
}

/**
 * Current per-semester benefit for a track. The public RPC is the preferred
 * source once installed; the table/settings fallback keeps older databases
 * and the Laravel-era data working without exposing grant configuration.
 */
export async function fetchScholarshipBenefit(level = 'college') {
    const benefitLevel = level === 'shs' ? 'shs' : 'college';
    return cached(`scholarship-benefit:${benefitLevel}`, async () => {
        try {
            const payload = await callRpc('get_scholarship_benefit', { p_level: benefitLevel });
            return normalizeScholarshipBenefit(payload, benefitLevel);
        } catch {
            // Older installations do not have the public benefit RPC yet.
        }

        const settings = await fetchSettings();
        const [periodsResult, programsResult] = await Promise.allSettled([
            fetchProgramPeriods(),
            fetchGrantPrograms(),
        ]);
        return resolveScholarshipBenefit({
            settings,
            periods: periodsResult.status === 'fulfilled' ? periodsResult.value : [],
            programs: programsResult.status === 'fulfilled' ? programsResult.value : [],
            level: benefitLevel,
        });
    });
}

export async function fetchMyReleases(userId) {
    return cached(`releases:mine:${userId}`, async () =>
        withoutArchived(await run(
            supabase
                .from('scholarship_releases')
                .select('*')
                .eq('user_id', userId)
                .order('release_date', { ascending: false }),
            'Could not load scholarship releases'
        ))
    );
}

export async function fetchMyParticipations(userId) {
    return cached(`participations:mine:${userId}`, async () => {
        const rows = await run(
            supabase
                .from('service_participations')
                .select('*, service_activities(*)')
                .eq('user_id', userId)
                .order('created_at', { ascending: false }),
            'Could not load service obligations'
        );
        return (rows ?? []).filter((row) => !row.service_activities?.is_archived);
    });
}

// ── Staff / admin data access ────────────────────────────────────────────────

/** All applications with the student's profile attached (staff RLS). */
export async function fetchApplicationById(id) {
    return cached(`application:by-id:${id}`, () =>
        run(
            supabase
                .from('applications')
                .select('*, student:profiles!applications_user_id_fkey(id, full_name, email, student_id_no)')
                .eq('id', id)
                .maybeSingle(),
            'Could not load the application'
        )
    );
}

export async function fetchStaffApplications() {
    return cached('applications:staff-list', () =>
        run(
            supabase
                .from('applications')
                .select('*, student:profiles!applications_user_id_fkey(id, full_name, email, student_id_no)')
                .order('created_at', { ascending: false }),
            'Could not load applications'
        )
    );
}

// ── Phase 3 workflow reads (capabilities, evaluation, criteria, waitlist) ────

const FALLBACK_CAPABILITIES = [
    'application.review',
    'application.endorse',
    'application.decide',
    'application.assign',
    'application.archive',
    'document.verify',
    'document.reopen',
    'document.receive_f2f',
    'document.request',
    'beneficiary.manage',
    'release.manage',
    'service.manage',
    'report.view',
    'report.export',
    'audit.view',
    'config.manage',
    'account.manage',
];

/** Capability catalogue from the known_capabilities() RPC (static fallback). */
export async function fetchKnownCapabilities() {
    return cached('capabilities:known', async () => {
        try {
            const rows = await callRpc('known_capabilities');
            const list = (Array.isArray(rows) ? rows : [])
                .map((row) => {
                    if (typeof row === 'string') return row;
                    if (row && typeof row === 'object') return row.known_capabilities ?? Object.values(row)[0];
                    return null;
                })
                .filter(Boolean);
            return list.length ? list : [...FALLBACK_CAPABILITIES];
        } catch (error) {
            if (rpcUnavailable(error)) return [...FALLBACK_CAPABILITIES];
            throw rpcFailure(error, 'Could not load the capability catalogue');
        }
    });
}

/** Active (unrevoked) capability codes held by a profile. */
export async function fetchProfileCapabilities(profileId) {
    if (!profileId) return [];
    return cached(`capabilities:profile:${profileId}`, async () => {
        const rows = await run(
            supabase
                .from('profile_capabilities')
                .select('capability')
                .eq('profile_id', profileId)
                .is('revoked_at', null)
                .order('capability', { ascending: true }),
            'Could not load account capabilities'
        );
        return (rows ?? []).map((row) => row.capability).filter(Boolean);
    });
}

/** Active staff/admin accounts holding a capability (assignee pickers). */
export async function fetchCapableStaff(capability = 'application.review') {
    return cached(`capabilities:holders:${capability}`, async () => {
        try {
            const rows = await run(
                supabase
                    .from('profile_capabilities')
                    .select('profile_id, capability, profile:profiles!profile_capabilities_profile_id_fkey(id, full_name, role, is_active, is_archived)')
                    .eq('capability', capability)
                    .is('revoked_at', null),
                'Could not load reviewers'
            );
            const seen = new Map();
            (rows ?? []).forEach((row) => {
                const person = row.profile;
                if (!person || person.is_active === false || person.is_archived === true) return;
                if (!seen.has(person.id)) {
                    seen.set(person.id, { id: person.id, full_name: person.full_name ?? person.id, role: person.role });
                }
            });
            return [...seen.values()].sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
        } catch {
            return [];
        }
    });
}

/** Active eligibility criteria configured for a program period. */
export async function fetchEligibilityCriteria(periodId) {
    if (!periodId) return [];
    return cached(`criteria:period:${periodId}`, () =>
        run(
            supabase
                .from('eligibility_criteria')
                .select('*')
                .eq('period_id', periodId)
                .eq('is_active', true)
                .order('sort_order', { ascending: true })
                .order('id', { ascending: true }),
            'Could not load the eligibility criteria'
        )
    );
}

/** Saved evaluation reports for an application, newest first. */
export async function fetchApplicationEvaluations(applicationId) {
    if (!applicationId) return [];
    return cached(`evaluations:application:${applicationId}`, () =>
        run(
            supabase
                .from('application_evaluations')
                .select('*')
                .eq('application_id', applicationId)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false }),
            'Could not load the evaluations'
        )
    );
}

/** Recorded final decisions for an application, newest first. */
export async function fetchApplicationDecisions(applicationId) {
    if (!applicationId) return [];
    return cached(`decisions:application:${applicationId}`, () =>
        run(
            supabase
                .from('application_decisions')
                .select('*')
                .eq('application_id', applicationId)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false }),
            'Could not load the decisions'
        )
    );
}

/** Next free waitlist rank for a period (get_next_waitlist_rank RPC). */
export async function getNextWaitlistRank(periodId) {
    try {
        const result = await callRpc('get_next_waitlist_rank', { p_period_id: periodId ?? null });
        let value = Array.isArray(result) ? result[0] : result;
        if (value && typeof value === 'object') value = Object.values(value)[0];
        const parsed = Number(value);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    } catch (error) {
        if (rpcUnavailable(error)) return 1;
        throw rpcFailure(error, 'Could not load the next waitlist rank');
    }
}

export async function fetchApplicantsByUser(userIds) {
    if (!userIds.length) return {};
    const key = `applicants:${[...userIds].sort().join(',')}`;
    return cached(key, async () => {
        const rows = await run(
            supabase
                .from('applicant_profiles')
                .select('*')
                .in('user_id', userIds),
            'Could not load applicant details'
        );
        return Object.fromEntries((rows ?? []).map((row) => [row.user_id, row]));
    });
}

export async function fetchDocumentRows() {
    return cached('documents:staff-list', () =>
        run(
            supabase.from('application_documents').select('*').order('submitted_at', { ascending: false }),
            'Could not load documents'
        )
    );
}

/**
 * LandBank screenshot submissions with the review for the active file version.
 * The RPC keeps account details staff-only; the fallback still lets older
 * installations open the submitted screenshot before the migration is run.
 */
export async function fetchLandBankAccounts({ includeArchived = false } = {}) {
    return cached(`landbank-accounts:${includeArchived ? 'all' : 'active'}`, async () => {
        try {
            const rows = await callRpc('list_landbank_accounts', {
                p_period_id: null,
                p_status: null,
                p_include_archived: includeArchived,
            });
            return (rows ?? []).map((row) => ({ ...row, review_available: true }));
        } catch (error) {
            if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not load LandBank accounts.');
        }

        const [documents, applications] = await Promise.all([
            fetchDocumentRows(),
            fetchStaffApplications(),
        ]);
        const applicationById = new Map((applications ?? []).map((row) => [row.id, row]));
        return (documents ?? [])
            .filter((doc) => doc.document_type === 'landbank')
            .map((doc) => {
                const application = applicationById.get(doc.application_id) ?? null;
                const student = application?.student ?? null;
                return {
                    document_id: doc.id,
                    document_version: doc.current_version ?? 1,
                    application_id: doc.application_id,
                    user_id: application?.user_id ?? null,
                    full_name: student?.full_name ?? 'Unknown student',
                    student_id_no: student?.student_id_no ?? null,
                    email: student?.email ?? null,
                    reference_no: application?.reference_no ?? null,
                    application_status: application?.status ?? null,
                    school_year: application?.school_year ?? null,
                    semester: application?.semester ?? null,
                    period_id: application?.period_id ?? null,
                    academic_year: application?.school_year ?? null,
                    period_semester: application?.semester ?? null,
                    is_archived: Boolean(application?.is_archived),
                    file_path: doc.file_path,
                    file_type: doc.file_type,
                    original_filename: doc.original_filename ?? doc.file_name,
                    submitted_at: doc.submitted_at,
                    document_status: doc.document_status,
                    document_remarks: doc.remarks,
                    account_number: null,
                    account_name: null,
                    review_status: 'pending',
                    review_remarks: null,
                    reviewed_by: null,
                    reviewer_name: null,
                    reviewed_at: null,
                    review_available: false,
                };
            })
            .filter((row) => includeArchived || !row.is_archived);
    });
}

/** Save a staff review against the exact LandBank screenshot version. */
export async function saveLandBankAccountReview({
    documentId,
    documentVersion,
    accountNumber,
    accountName,
    reviewStatus,
    remarks,
}) {
    const saved = await callRpc('upsert_landbank_account_review', {
        p_document_id: Number(documentId),
        p_document_version: Number(documentVersion),
        p_account_number: accountNumber || null,
        p_account_name: accountName || null,
        p_review_status: reviewStatus,
        p_remarks: remarks || null,
    });
    invalidateData();
    return saved;
}

export async function fetchAllVerifications(limit = 200) {
    return cached(`verifications:all:${limit}`, () =>
        run(
            supabase
                .from('document_verifications')
                .select('*, verifier:profiles!document_verifications_verified_by_fkey(full_name)')
                .order('verification_date', { ascending: false })
                .limit(limit),
            'Could not load verification history'
        )
    );
}

/** Map a staff camera-security assessment onto the image-quality enum. */
export function qualityStatusForCamera(cameraSecurityStatus) {
    switch (cameraSecurityStatus) {
        case 'secure_capture':
            return 'passed';
        case 'review_required':
            return 'review_required';
        case 'suspicious':
            return 'failed';
        default:
            return 'unavailable';
    }
}

/** Physical documents recorded as handed in at the NEAP Office. */
export function isFaceToFaceDocument(doc) {
    return Boolean(doc) && (doc.submission_type === 'f2f' || (!doc.file_path && !doc.capture_session_id && Boolean(doc.received_at)));
}

/**
 * Record a physical document handed in at the NEAP Office (F2F) through the
 * `receive_f2f_document` RPC (which writes the audit log and notifies the
 * student). Falls back to the legacy direct-table path when the RPC migration
 * has not been applied.
 */
export async function recordDocumentReceived({ application, documentType, staffId, remarks }) {
    if (!application?.id) throw new Error('Missing application.');
    if (!staffId) throw new Error('Missing staff account.');

    const cleanedRemarks = (remarks ?? '').trim() || null;
    try {
        const saved = await callRpc('receive_f2f_document', {
            p_application_id: application.id,
            p_document_type: documentType,
            p_remarks: cleanedRemarks,
        });
        invalidateData();
        sendPush({ kind: 'document', id: saved.id });
        return saved;
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not record the document as received');
    }
    return recordDocumentReceivedLegacy({ application, documentType, staffId, remarks });
}

async function recordDocumentReceivedLegacy({ application, documentType, staffId, remarks }) {
    const existing = await run(
        supabase
            .from('application_documents')
            .select('*')
            .eq('application_id', application.id)
            .eq('document_type', documentType)
            .maybeSingle(),
        'Could not check the existing document'
    );

    if (
        existing
        && (existing.file_path
            || existing.sha256_hash
            || existing.capture_session_id
            || ['camera', 'upload'].includes(existing.submission_type))
    ) {
        throw new Error('This document was captured online. Review it from the Document Verification queue instead.');
    }
    if (existing?.document_status === 'verified' || existing?.locked_at) {
        throw new Error('This document is already verified and locked.');
    }

    const now = new Date().toISOString();
    const values = {
        submission_type: 'f2f',
        received_at: existing?.received_at ?? now,
        received_by: staffId,
        submitted_at: now,
        document_status: 'submitted',
        verification_status: 'pending',
        is_verified: false,
        verified_by: null,
        verified_at: null,
        locked_at: null,
        remarks: remarks || null,
    };

    const saved = existing
        ? await run(
            supabase.from('application_documents').update(values).eq('id', existing.id).select('*').single(),
            'Could not record the document as received'
        )
        : await run(
            supabase
                .from('application_documents')
                .insert({
                    application_id: application.id,
                    document_type: documentType,
                    current_version: 1,
                    ...values,
                })
                .select('*')
                .single(),
            'Could not record the document as received'
        );

    try {
        await run(
            supabase
                .from('document_requests')
                .update({ status: 'submitted' })
                .eq('application_id', application.id)
                .eq('document_type', documentType)
                .eq('status', 'requested'),
            'Could not update the document requests'
        );
    } catch (requestError) {
        console.warn(requestError.message);
    }

    await logActivity({
        action: 'document.received',
        category: 'document',
        description: `${documentLabel(documentType)} recorded as received at the NEAP Office.`,
        subjectType: 'application_document',
        subjectId: saved.id,
        properties: { document_type: documentType, application_id: application.id, remarks: remarks || null },
    });

    sendPush({ kind: 'document', id: saved.id });

    return saved;
}

const DOCUMENT_DECISIONS = ['verified', 'for_correction', 'rejected', 'investigation'];

/**
 * Record a staff decision on a document through `record_document_decision`
 * (the RPC updates the document, version history, requests, assessment row,
 * audit log and student notification in one transaction). Returns the updated
 * `application_documents` row, like the legacy implementation did.
 */
export async function recordDocumentDecision({
    document,
    decision,
    remarks,
    staffId,
    versionId,
    cameraSecurityStatus,
    authenticityAssessment,
}) {
    if (!document?.id) throw new Error('Select a document before recording a decision.');
    if (!DOCUMENT_DECISIONS.includes(decision)) throw new Error('Choose a verification decision.');

    const cleanedRemarks = (remarks ?? '').trim();
    if (decision === 'for_correction' && !cleanedRemarks) {
        throw new Error('Enter remarks explaining what the student must correct.');
    }
    if (decision === 'rejected' && !cleanedRemarks) {
        throw new Error('Enter the reason for rejecting this document.');
    }

    // Physical (F2F) documents skip the camera/authenticity screening fields.
    const faceToFace = isFaceToFaceDocument(document);
    const securityStatus = faceToFace ? null : cameraSecurityStatus || null;
    const authenticity = faceToFace ? null : authenticityAssessment || null;
    const checklist = securityStatus || authenticity
        ? {
            camera_security_status: securityStatus,
            authenticity_assessment: authenticity,
        }
        : null;

    try {
        await callRpc('record_document_decision', {
            p_document_id: document.id,
            p_decision: decision,
            p_remarks: cleanedRemarks || null,
            p_version_id: versionId ?? null,
            p_checklist: checklist,
        });
        invalidateData();
        const updated = await fetchDocumentRow(document.id);
        sendPush({ kind: 'document', id: updated.id });
        return updated;
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not record the verification decision');
    }

    return recordDocumentDecisionLegacy({
        document,
        decision,
        remarks,
        staffId,
        versionId,
        cameraSecurityStatus,
        authenticityAssessment,
    });
}

async function recordDocumentDecisionLegacy({
    document,
    decision,
    remarks,
    staffId,
    versionId,
    cameraSecurityStatus,
    authenticityAssessment,
}) {
    const cleanedRemarks = (remarks ?? '').trim();
    const now = new Date().toISOString();
    const faceToFace = isFaceToFaceDocument(document);
    const securityStatus = faceToFace ? null : cameraSecurityStatus;
    const authenticity = faceToFace ? null : authenticityAssessment;
    const previousStatus = document.document_status ?? (document.verification_status === 'verified' ? 'verified' : 'submitted');
    const updates = {
        verification_status: decision === 'verified' ? 'verified' : 'pending',
        document_status:
            decision === 'verified'
                ? 'verified'
                : decision === 'for_correction'
                  ? 'for_correction'
                  : 'rejected',
        is_verified: decision === 'verified',
        verified_by: staffId,
        verified_at: now,
        locked_at: decision === 'verified' ? now : null,
        remarks: cleanedRemarks || null,
    };

    if (faceToFace) {
        // A physical document was handed in, so it is received as of the decision.
        updates.received_at = document.received_at ?? now;
        updates.received_by = document.received_by ?? staffId;
    }

    if (securityStatus) {
        updates.camera_security_status = securityStatus;
        updates.image_quality_status = qualityStatusForCamera(securityStatus);
    }
    if (authenticity) {
        updates.authenticity_assessment = authenticity;
    }
    if (securityStatus || authenticity) {
        updates.last_assessed_at = now;
    }

    const updated = await run(
        supabase.from('application_documents').update(updates).eq('id', document.id).select('*').single(),
        'Could not update the document'
    );

    // Tie the decision to the uploaded version it was made on. The caller may
    // pass the version explicitly; otherwise use the document's current
    // (newest) version row. Old records may have no version rows at all.
    let resolvedVersion = null;
    try {
        if (versionId) {
            const explicit = await run(
                supabase.from('document_versions').select('id, version_number').eq('id', versionId).limit(1),
                'Could not load the document version'
            );
            resolvedVersion = explicit?.[0] ?? null;
        }
        if (!resolvedVersion) {
            const latestVersions = await run(
                supabase
                    .from('document_versions')
                    .select('id, version_number')
                    .eq('document_id', document.id)
                    .order('version_number', { ascending: false })
                    .limit(1),
                'Could not load the document version'
            );
            resolvedVersion = latestVersions?.[0] ?? null;
        }
    } catch (versionError) {
        console.warn(versionError.message);
    }
    const resolvedVersionId = resolvedVersion?.id ?? versionId ?? null;

    // Keep an append-only assessment history so staff decisions are auditable.
    // The document columns above are what the student card reads; this row
    // records the version that was assessed.
    if (securityStatus || authenticity) {
        try {
            const resolvedCamera = updated.camera_security_status ?? 'camera_verification_unavailable';
            const resolvedAuthenticity = updated.authenticity_assessment ?? 'assessment_unavailable';
            await run(
                supabase.from('document_security_assessments').insert({
                    document_id: updated.id,
                    version_id: resolvedVersionId,
                    capture_session_id: updated.capture_session_id ?? document.capture_session_id ?? null,
                    camera_security_status: resolvedCamera,
                    authenticity_assessment: resolvedAuthenticity,
                    manipulation_risk_level:
                        resolvedAuthenticity === 'possible_manipulation'
                            ? 'medium'
                            : resolvedAuthenticity === 'no_significant_indicators'
                              ? 'none'
                              : 'unknown',
                    image_quality_status: updated.image_quality_status ?? qualityStatusForCamera(resolvedCamera),
                    ocr_status: 'not_run',
                    duplicate_status: updated.duplicate_status ?? 'unavailable',
                    detected_indicators: [],
                    assessment_method: 'staff_review',
                }),
                'Could not record the security assessment'
            );
        } catch (assessmentError) {
            // The decision itself already saved; do not fail the whole action
            // because the assessment history table is unavailable.
            console.warn(assessmentError.message);
        }
    }

    await run(
        supabase.from('document_verifications').insert({
            document_id: document.id,
            version_id: resolvedVersionId,
            verified_by: staffId,
            verification_status: decision,
            verification_remarks: cleanedRemarks || null,
            verification_date: now,
        }),
        'Could not record the verification decision'
    );

    // Reflect the decision on the version row and keep older submissions
    // marked as superseded. Best-effort: until the staff update policy is
    // applied the version history UI derives statuses from
    // document_verifications instead.
    if (resolvedVersionId) {
        // document_version_status has no 'investigation' value; leave the
        // version state untouched while a case is under investigation.
        const versionStatus = decision === 'investigation' ? null : decision;
        try {
            if (versionStatus) {
                await supabase
                    .from('document_versions')
                    .update({ version_status: versionStatus })
                    .eq('id', resolvedVersionId);
            }
            if (resolvedVersion?.version_number) {
                await supabase
                    .from('document_versions')
                    .update({ version_status: 'superseded' })
                    .eq('document_id', document.id)
                    .lt('version_number', resolvedVersion.version_number)
                    .in('version_status', ['submitted', 'verified', 'for_correction', 'rejected']);
            }
        } catch (versionError) {
            console.warn(versionError.message);
        }
    }

    if (decision === 'verified') {
        try {
            await run(
                supabase
                    .from('document_requests')
                    .update({ status: 'resolved', resolved_at: now })
                    .eq('application_id', updated.application_id)
                    .eq('document_type', updated.document_type)
                    .eq('status', 'requested'),
                'Could not update the document requests'
            );
        } catch (requestError) {
            console.warn(requestError.message);
        }
    }

    await logActivity({
        action: `document.${decision}`,
        category: 'document',
        description: `${documentLabel(document.document_type)} marked ${decision.replace(/_/g, ' ')}.`,
        subjectType: 'application_document',
        subjectId: document.id,
        properties: {
            document_type: document.document_type,
            application_id: updated.application_id ?? document.application_id ?? null,
            previous_status: previousStatus,
            new_status: updates.document_status,
            version_number: updated.current_version ?? document.current_version ?? 1,
            version_id: resolvedVersionId,
            remarks: cleanedRemarks || null,
        },
    });

    sendPush({ kind: 'document', id: updated.id });

    return updated;
}

// ── Document request / waiver RPCs ───────────────────────────────────────────

/**
 * Request an additional or corrected document from the student
 * (request_document RPC — writes the audit log and notifies the student).
 */
export async function requestDocument(applicationId, documentType, message) {
    if (!applicationId) throw new Error('Missing application.');
    const cleanedMessage = String(message ?? '').trim();
    try {
        const request = await callRpc('request_document', {
            p_application_id: applicationId,
            p_document_type: documentType,
            p_message: cleanedMessage || null,
        });
        invalidateData();
        if (request?.id) sendPush({ kind: 'document_request', id: request.id });
        return request;
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not request the document');
    }

    // Legacy direct-table fallback (migrations not applied yet).
    const inserted = await run(
        supabase
            .from('document_requests')
            .insert({
                application_id: applicationId,
                document_type: documentType,
                message: cleanedMessage || null,
                status: 'requested',
            })
            .select('*')
            .single(),
        'Could not request the document'
    );
    await logActivity({
        action: 'document.request.create',
        category: 'document',
        description: `Requested ${documentLabel(documentType)} from application #${applicationId}.`,
        subjectType: 'application',
        subjectId: applicationId,
    });
    invalidateData();
    if (inserted?.id) sendPush({ kind: 'document_request', id: inserted.id });
    return inserted;
}

/** Resolve an open document request (resolve_document_request RPC). */
export async function resolveDocumentRequest(requestId, resolutionNote = null) {
    if (!requestId) throw new Error('Missing document request.');
    const note = String(resolutionNote ?? '').trim() || null;
    try {
        const request = await callRpc('resolve_document_request', {
            p_request_id: requestId,
            p_resolution_note: note,
        });
        invalidateData();
        return request;
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not resolve the document request');
    }

    const updated = await run(
        supabase
            .from('document_requests')
            .update({
                status: 'resolved',
                resolved_at: new Date().toISOString(),
                ...(note ? { resolution_note: note } : {}),
            })
            .eq('id', requestId)
            .select('*')
            .single(),
        'Could not resolve the document request'
    );
    await logActivity({
        action: 'document.request.resolve',
        category: 'document',
        description: `Resolved document request #${requestId}.`,
        subjectType: 'document_request',
        subjectId: requestId,
    });
    invalidateData();
    return updated;
}

/** Reopen a verified/locked document (reopen_document RPC, D6). */
export async function reopenDocument(documentId, reason, target = 'under_verification') {
    if (!documentId) throw new Error('Missing document.');
    const cleanedReason = String(reason ?? '').trim();
    try {
        const document = await callRpc('reopen_document', {
            p_document_id: documentId,
            p_reason: cleanedReason || null,
            p_target: target ?? 'under_verification',
        });
        invalidateData();
        sendPush({ kind: 'document', id: document?.id ?? documentId });
        return document;
    } catch (error) {
        if (rpcUnavailable(error)) {
            throw new Error('Reopening documents needs a system update before it can be used. Contact the NEAP system administrator.');
        }
        throw rpcFailure(error, 'Could not reopen the document');
    }
}

/** Grant a document requirement waiver (grant_document_waiver RPC, D3). */
export async function grantDocumentWaiver(applicationId, requirementKey, reason) {
    if (!applicationId) throw new Error('Missing application.');
    const cleanedReason = String(reason ?? '').trim();
    try {
        const waiver = await callRpc('grant_document_waiver', {
            p_application_id: applicationId,
            p_requirement_key: requirementKey,
            p_reason: cleanedReason || null,
        });
        invalidateData();
        return waiver;
    } catch (error) {
        if (rpcUnavailable(error)) {
            throw new Error(`Document waivers need a system update before they can be used. Contact the NEAP system administrator.`);
        }
        throw rpcFailure(error, 'Could not grant the document waiver');
    }
}

// ── Staff application workflow RPCs ──────────────────────────────────────────

async function legacyUpdateApplication(applicationId, values, description) {
    const updated = await run(
        supabase.from('applications').update(values).eq('id', applicationId).select('*').single(),
        'Could not update the application'
    );
    if (description) {
        await logActivity({
            action: 'application.update',
            category: 'application',
            description,
            subjectType: 'application',
            subjectId: applicationId,
            properties: values,
        });
    }
    if (values.status && ['approved', 'rejected', 'incomplete', 'waitlisted'].includes(values.status)) {
        sendPush({ kind: 'application', id: applicationId });
    }
    invalidateData();
    return updated;
}

/** Accept a submitted application for review (accept_application RPC). */
export async function acceptApplication(applicationId, assignTo = null) {
    try {
        const updated = await callRpc('accept_application', {
            p_application_id: applicationId,
            p_assign_to: assignTo ?? null,
        });
        invalidateData();
        return updated ?? (await fetchApplicationRow(applicationId));
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not accept the application');
    }
    return legacyUpdateApplication(
        applicationId,
        { status: 'under_review', ...(assignTo ? { assigned_to: assignTo, assigned_at: new Date().toISOString() } : {}) },
        'Application accepted for review.'
    );
}

/** Return an application to the student for correction (return_application_for_correction RPC). */
export async function returnApplicationForCorrection(applicationId, remarks, requestedDocumentTypes = null) {
    const cleanedRemarks = String(remarks ?? '').trim();
    try {
        const updated = await callRpc('return_application_for_correction', {
            p_application_id: applicationId,
            p_remarks: cleanedRemarks || null,
            p_requested_document_types: Array.isArray(requestedDocumentTypes) && requestedDocumentTypes.length
                ? requestedDocumentTypes
                : null,
        });
        invalidateData();
        sendPush({ kind: 'application', id: applicationId });
        return updated ?? (await fetchApplicationRow(applicationId));
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not return the application for correction');
    }
    return legacyUpdateApplication(
        applicationId,
        { status: 'incomplete', remarks: cleanedRemarks || null },
        'Application returned to the student for correction.'
    );
}

/**
 * Save an evaluation report (save_application_evaluation RPC). The RPC also
 * updates the application's eligibility, recommendation and evaluator fields;
 * the updated application row is returned (matching updateApplicationStaff).
 */
export async function saveApplicationEvaluation(applicationId, options = {}) {
    const {
        eligibility,
        recommendation,
        recommendedForApproval,
        findings = null,
        criteria = {},
    } = options;
    const resolvedRecommendation = recommendation
        ?? (recommendedForApproval ? 'recommend_approval' : 'recommend_disapproval');
    try {
        await callRpc('save_application_evaluation', {
            p_application_id: applicationId,
            p_eligibility: eligibility ?? null,
            p_recommendation: resolvedRecommendation,
            p_findings: typeof findings === 'string' ? findings : null,
            p_criteria: criteria && typeof criteria === 'object' && !Array.isArray(criteria) ? criteria : {},
        });
        return await fetchApplicationRow(applicationId);
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not save the evaluation');
    }
    return legacyUpdateApplication(
        applicationId,
        {
            eligibility: eligibility ?? 'pending',
            evaluation_remarks: typeof findings === 'string' ? findings : null,
            recommended_for_approval: resolvedRecommendation === 'recommend_approval',
        },
        'Evaluation saved.'
    );
}

async function latestEvaluationId(applicationId) {
    try {
        const rows = await run(
            supabase
                .from('application_evaluations')
                .select('id')
                .eq('application_id', applicationId)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .limit(1),
            'Could not load the evaluation'
        );
        return rows?.[0]?.id ?? null;
    } catch {
        return null;
    }
}

/** Endorse an evaluated application to the NEAP Head (endorse_application RPC). */
export async function endorseApplication(applicationId, evaluationId = null, remarks = null) {
    const resolvedEvaluationId = evaluationId ?? (await latestEvaluationId(applicationId));
    try {
        await callRpc('endorse_application', {
            p_application_id: applicationId,
            p_evaluation_id: resolvedEvaluationId,
            p_remarks: String(remarks ?? '').trim() || null,
        });
        invalidateData();
        return await fetchApplicationRow(applicationId);
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not forward the application');
    }
    return legacyUpdateApplication(
        applicationId,
        { forwarded_to_head: true, forwarded_at: new Date().toISOString() },
        'Application forwarded to the NEAP Head.'
    );
}

/**
 * Record the final application decision (record_application_decision RPC).
 * Accepts either `{ decision, remarks, waitlistRank, evaluationId }` or the
 * positional form `(applicationId, decision, remarks, waitlistRank, evaluationId)`.
 */
export async function recordApplicationDecision(
    applicationId,
    decisionOrOptions,
    remarks = null,
    waitlistRank = null,
    evaluationId = null
) {
    const options = decisionOrOptions && typeof decisionOrOptions === 'object'
        ? decisionOrOptions
        : { decision: decisionOrOptions, remarks, waitlistRank, evaluationId };
    const decision = options.decision ?? options.status ?? null;
    const decisionRemarks = options.remarks ?? null;
    const rank = options.waitlistRank ?? options.waitlist_rank ?? null;
    const evalId = options.evaluationId ?? options.evaluation_id ?? null;

    try {
        await callRpc('record_application_decision', {
            p_application_id: applicationId,
            p_decision: decision,
            p_remarks: typeof decisionRemarks === 'string' ? decisionRemarks.trim() || null : decisionRemarks,
            p_waitlist_rank: rank === '' || rank === undefined ? null : rank,
            p_evaluation_id: evalId ?? null,
        });
        invalidateData();
        if (['approved', 'rejected', 'waitlisted'].includes(decision)) {
            sendPush({ kind: 'application', id: applicationId });
        }
        return await fetchApplicationRow(applicationId);
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not record the application decision');
    }

    return legacyUpdateApplication(
        applicationId,
        {
            status: decision,
            remarks: typeof decisionRemarks === 'string' ? decisionRemarks.trim() || null : decisionRemarks,
            ...(decision === 'waitlisted' && rank !== null && rank !== undefined && rank !== '' ? { waitlist_rank: rank } : {}),
        },
        `Application status changed to ${String(decision ?? '').replace(/_/g, ' ')}.`
    );
}

/** Promote a waitlisted application to approved (promote_waitlisted_application RPC). */
export async function promoteWaitlistedApplication(applicationId, remarks = null) {
    try {
        await callRpc('promote_waitlisted_application', {
            p_application_id: applicationId,
            p_remarks: String(remarks ?? '').trim() || null,
        });
        invalidateData();
        sendPush({ kind: 'application', id: applicationId });
        return await fetchApplicationRow(applicationId);
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not promote the waitlisted application');
    }
    return legacyUpdateApplication(
        applicationId,
        { status: 'approved', waitlist_rank: null, remarks: String(remarks ?? '').trim() || null },
        'Application promoted from the waitlist.'
    );
}

/** Close a waitlisted application (close_waitlisted_application RPC). */
export async function closeWaitlistedApplication(applicationId, remarks, reason = 'rejected') {
    try {
        await callRpc('close_waitlisted_application', {
            p_application_id: applicationId,
            p_remarks: String(remarks ?? '').trim() || null,
            p_reason: reason ?? 'rejected',
        });
        invalidateData();
        sendPush({ kind: 'application', id: applicationId });
        return await fetchApplicationRow(applicationId);
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not close the waitlisted application');
    }
    return legacyUpdateApplication(
        applicationId,
        { status: reason ?? 'rejected', waitlist_rank: null, remarks: String(remarks ?? '').trim() || null },
        `Application status changed to ${String(reason ?? 'rejected').replace(/_/g, ' ')}.`
    );
}

/** Assign an application to a staff reviewer (assign_application RPC). */
export async function assignApplication(applicationId, assignee, remarks = null) {
    if (!assignee) throw new Error('Select a staff reviewer.');
    try {
        const updated = await callRpc('assign_application', {
            p_application_id: applicationId,
            p_assignee: assignee,
            p_remarks: String(remarks ?? '').trim() || null,
        });
        invalidateData();
        return updated ?? (await fetchApplicationRow(applicationId));
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not assign the application');
    }
    return legacyUpdateApplication(
        applicationId,
        { assigned_to: assignee, assigned_at: new Date().toISOString() },
        'Application assigned to a staff reviewer.'
    );
}

/**
 * Update an application as staff. Dispatches to the Phase 3 workflow RPC based
 * on the values being changed; ambiguous payloads (and environments without
 * the RPC migration) fall back to the legacy direct update.
 */
export async function updateApplicationStaff(applicationId, values, description) {
    const payload = values ?? {};
    const has = (key) => Object.prototype.hasOwnProperty.call(payload, key);
    const status = payload.status;

    // 1. Final decisions (approved / rejected / waitlisted).
    if (['approved', 'rejected', 'waitlisted'].includes(status)) {
        return recordApplicationDecision(applicationId, {
            decision: status,
            remarks: payload.remarks ?? null,
            waitlistRank: payload.waitlist_rank ?? payload.waitlistRank ?? null,
            evaluationId: payload.evaluation_id ?? payload.evaluationId ?? null,
        });
    }

    // 2. Return for correction.
    if (status === 'incomplete') {
        return returnApplicationForCorrection(
            applicationId,
            payload.remarks ?? '',
            payload.requested_document_types ?? payload.requestedDocumentTypes ?? null
        );
    }

    // 3. Endorse / forward to the NEAP Head.
    if (payload.forwarded_to_head === true) {
        return endorseApplication(
            applicationId,
            payload.evaluation_id ?? payload.evaluationId ?? null,
            payload.remarks ?? null
        );
    }

    // 4. Evaluation fields.
    if (has('eligibility') || has('recommended_for_approval') || has('evaluation_remarks') || has('recommendation')) {
        return saveApplicationEvaluation(applicationId, {
            eligibility: payload.eligibility,
            recommendation: payload.recommendation,
            recommendedForApproval: payload.recommended_for_approval,
            findings: payload.evaluation_remarks ?? payload.findings ?? payload.remarks ?? null,
            criteria: payload.criteria ?? {},
        });
    }

    // 5. Assignment.
    if (has('assigned_to') || has('assign_to') || has('assignee')) {
        const assignee = payload.assigned_to ?? payload.assign_to ?? payload.assignee;
        if (assignee) return assignApplication(applicationId, assignee, payload.remarks ?? null);
    }

    // 6. Accept for review (no remarks, reviewer stamp or bare status).
    if (status === 'under_review' && !payload.remarks) {
        const acceptOnly = ['status', 'evaluated_by', 'evaluated_at', 'assigned_to', 'assign_to', 'assignee']
            .some((key) => has(key))
            && Object.keys(payload).every((key) => ['status', 'evaluated_by', 'evaluated_at', 'assigned_to', 'assign_to', 'assignee'].includes(key));
        if (acceptOnly) {
            return acceptApplication(applicationId, payload.assigned_to ?? payload.assign_to ?? payload.assignee ?? null);
        }
    }

    // Ambiguous payload: legacy direct update.
    return legacyUpdateApplication(applicationId, payload, description);
}

/** Soft-hide an application (staff or admin), or bring it back. */
export async function setApplicationArchived(application, archived, reason) {
    const cleanedReason = String(reason ?? '').trim();
    try {
        const updated = await callRpc(archived ? 'archive_application' : 'unarchive_application', {
            p_application_id: application.id,
            p_reason: cleanedReason || (archived ? 'Archived by NEAP staff.' : 'Restored by NEAP staff.'),
        });
        invalidateData();
        return updated;
    } catch (error) {
        if (!rpcUnavailable(error)) {
            throw rpcFailure(error, archived ? 'Could not archive the application' : 'Could not restore the application');
        }
    }

    // Legacy direct-table fallback (archive migration / RPCs missing).
    const updated = await setArchived(
        'applications',
        application.id,
        archived,
        archived ? 'Could not archive the application' : 'Could not restore the application'
    );
    const student = application.student?.full_name;
    await logActivity({
        action: archived ? 'application.archive' : 'application.restore',
        category: 'application',
        description: `${archived ? 'Archived' : 'Restored'} application ${application.reference_no ?? application.id}${student ? ` of ${student}` : ''}.${cleanedReason ? ` Reason: ${cleanedReason}` : ''}`,
        subjectType: 'application',
        subjectId: application.id,
        properties: { reason: cleanedReason || null },
    });
    return updated;
}

/** Permanently delete an application row (administrators only via RLS). */
export async function deleteApplicationRow(application) {
    const { data, error } = await supabase
        .from('applications')
        .delete()
        .eq('id', application.id)
        .select('id');
    if (error) {
        throw new Error('Could not delete the application. Please try again.');
    }
    if (!data?.length) {
        throw new Error('Only administrators can permanently delete an application.');
    }
    const student = application.student?.full_name;
    await logActivity({
        action: 'application.delete',
        category: 'application',
        description: `Permanently deleted application ${application.reference_no ?? application.id}${student ? ` of ${student}` : ''}.`,
        subjectType: 'application',
        subjectId: application.id,
        properties: { user_id: application.user_id, status: application.status },
    });
}

export async function fetchRecentActivity(limit = 8) {
    return cached(`activity:recent:${limit}`, () =>
        run(
            supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(limit),
            'Could not load recent activity'
        )
    );
}

/** Planned/ongoing service activities (staff view). */
export async function fetchUpcomingActivities(limit = 4) {
    return cached(`activities:upcoming:${limit}`, async () =>
        withoutArchived(await run(
            supabase
                .from('service_activities')
                .select('*')
                .in('status', ['planned', 'ongoing'])
                .order('activity_date', { ascending: true })
                .limit(limit),
            'Could not load service activities'
        ))
    );
}

/** Releases with the student's name attached (staff view). */
export async function fetchAllReleasesWithStudent(limit = 4) {
    return cached(`releases:with-student:${limit}`, async () =>
        withoutArchived(await run(
            supabase
                .from('scholarship_releases')
                .select('*, student:profiles!scholarship_releases_user_id_fkey(full_name)')
                .order('created_at', { ascending: false })
                .limit(limit),
            'Could not load scholarship releases'
        ))
    );
}

/** Open document requests (staff view). */
export async function fetchOpenDocumentRequests() {
    return cached('requests:open', () =>
        run(
            supabase
                .from('document_requests')
                .select('*')
                .eq('status', 'requested')
                .order('created_at', { ascending: false }),
            'Could not load document requests'
        )
    );
}

// ── Participant notifications (Phase 3 notifications table) ──────────────────

/** True when the Phase 3 notifications table has not been migrated yet. */
function isMissingNotificationsError(error) {
    const code = String(error?.code ?? '');
    const message = error?.message ?? '';
    return ['42P01', 'PGRST205', 'PGRST204'].includes(code)
        || (/notifications/i.test(message) && /(does not exist|schema cache|relation)/i.test(message));
}

/**
 * The signed-in user's own in-app notifications, newest first. Throws when the
 * `notifications` table is missing so callers can fall back to the derived
 * feed. Message bodies are only returned to their owner — never logged.
 */
export async function fetchMyNotifications(userId, { limit = 50 } = {}) {
    if (!supabase || !userId) return [];
    const { data, error } = await supabase
        .from('notifications')
        .select('id, user_id, type, title, body, link, entity_type, entity_id, data, created_at, read_at, in_app')
        .eq('user_id', userId)
        .eq('in_app', true)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(limit);
    if (error) {
        if (isMissingNotificationsError(error)) throw error;
        throw new Error('Could not load your notifications. Please try again.');
    }
    return data ?? [];
}

/** Unread count for the signed-in user (`read_at is null`). */
export async function fetchUnreadNotificationCount(userId) {
    if (!supabase || !userId) return 0;
    const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('in_app', true)
        .is('read_at', null);
    if (error) throw error;
    return count ?? 0;
}

/** Mark one notification read (mark_notification_read RPC). Best-effort. */
export async function markNotificationRead(notificationId) {
    if (!notificationId) return 0;
    try {
        return await callRpc('mark_notification_read', { p_notification_id: notificationId });
    } catch {
        return 0;
    }
}

/** Mark every own notification read (or up to `throughId`). Best-effort. */
export async function markAllNotificationsRead(throughId = null) {
    try {
        return await callRpc('mark_notification_read', {
            p_all: throughId === null || throughId === undefined,
            ...(throughId !== null && throughId !== undefined ? { p_through_id: throughId } : {}),
        });
    } catch {
        return 0;
    }
}

// ── Admin data access ────────────────────────────────────────────────────────

/** Replace an account's capabilities (admin_set_capabilities RPC). */
export async function adminSetCapabilities(profileId, capabilities = [], reason) {
    const cleanedReason = String(reason ?? '').trim();
    try {
        const rows = await callRpc('admin_set_capabilities', {
            p_profile_id: profileId,
            p_capabilities: Array.isArray(capabilities) ? capabilities : [],
            p_reason: cleanedReason || null,
        });
        invalidateData();
        return rows ?? [];
    } catch (error) {
        throw rpcFailure(error, 'Could not update account capabilities');
    }
}

/** Change an account's role/capabilities (admin_promote_account RPC). */
export async function adminPromoteAccount(profileId, role, capabilities = null, reason = null) {
    try {
        const updated = await callRpc('admin_promote_account', {
            p_profile_id: profileId,
            p_role: role,
            p_capabilities: Array.isArray(capabilities) ? capabilities : null,
            p_reason: String(reason ?? '').trim() || null,
        });
        invalidateData();
        return updated;
    } catch (error) {
        throw rpcFailure(error, 'Could not update the account');
    }
}

/** Archive or restore an account (admin_archive_account RPC). */
export async function adminArchiveAccount(profileId, archived, reason) {
    const cleanedReason = String(reason ?? '').trim();
    try {
        const updated = await callRpc('admin_archive_account', {
            p_profile_id: profileId,
            p_archived: Boolean(archived),
            p_reason: cleanedReason || (archived ? 'Archived by administrator.' : 'Restored by administrator.'),
        });
        invalidateData();
        return updated;
    } catch (error) {
        throw rpcFailure(error, archived ? 'Could not archive the account' : 'Could not restore the account');
    }
}

export async function fetchAllProfiles() {
    return cached('profiles:all', () =>
        run(
            supabase.from('profiles').select('*').order('created_at', { ascending: false }),
            'Could not load user accounts'
        )
    );
}

export async function updateProfileAsAdmin(userId, values, description) {
    const updated = await run(
        supabase.from('profiles').update(values).eq('id', userId).select('*').single(),
        'Could not update the account'
    );
    if (description) {
        await logActivity({
            action: 'admin.user.update',
            category: 'admin',
            description,
            subjectType: 'profile',
            subjectId: null,
            properties: { profile_id: userId, ...values },
        });
    }
    return updated;
}

/**
 * Soft-hide an account or bring it back. Archiving also disables sign-in so
 * the account cannot land in a panel with no permissions; restoring
 * re-activates it.
 */
export async function setProfileArchived(profile, archived) {
    const updated = await setArchived(
        'profiles',
        profile.id,
        archived,
        archived ? 'Could not archive the account' : 'Could not restore the account',
        { is_active: !archived }
    );
    await logActivity({
        action: archived ? 'admin.user.archive' : 'admin.user.restore',
        category: 'admin',
        description: `${archived ? 'Archived' : 'Restored'} account ${profile.full_name} (${profile.email}).`,
        subjectType: 'profile',
        // subject_id is a bigint column; profile ids are UUIDs, so keep the
        // account reference in properties (same convention as updateProfileAsAdmin).
        subjectId: null,
        properties: { profile_id: profile.id, role: profile.role },
    });
    return updated;
}

/**
 * Permanently delete an Auth account and its linked records (admin RPC).
 * `reason` is optional for existing callers; when provided it is recorded in
 * the activity log description and properties.
 */
export async function deleteAccountAsAdmin(profile, reason) {
    const cleanedReason = String(reason ?? '').trim() || null;
    let usedTwoArg = true;
    try {
        await callRpc('admin_delete_account', { target: profile.id, p_reason: cleanedReason });
    } catch (error) {
        // Older databases only expose the one-argument overload.
        const missingOverload = rpcUnavailable(error)
            || /function .*admin_delete_account/i.test(error?.message ?? '');
        if (!missingOverload) {
            if (isArchiveSchemaError(error)) {
                throw new Error('Could not delete the account: this feature needs a system update before it can be used. Contact the NEAP system administrator.');
            }
            throw new Error('Could not delete the account. Please try again.');
        }
        try {
            await callRpc('admin_delete_account', { target: profile.id });
            usedTwoArg = false;
        } catch (fallbackError) {
            if (isArchiveSchemaError(fallbackError) || rpcUnavailable(fallbackError)) {
                throw new Error('Could not delete the account: this feature needs a system update before it can be used. Contact the NEAP system administrator.');
            }
            throw new Error('Could not delete the account. Please try again.');
        }
    }
    if (!usedTwoArg) {
        // The legacy one-argument RPC does not write an audit entry itself.
        await logActivity({
            action: 'admin.user.delete',
            category: 'admin',
            description: `Permanently deleted account ${profile.full_name} (${profile.email}).${cleanedReason ? ` Reason: ${cleanedReason}` : ''}`,
            subjectType: 'profile',
            subjectId: null,
            properties: { profile_id: profile.id, role: profile.role, reason: cleanedReason },
        });
    }
    invalidateData();
}

export async function fetchAllAnnouncements() {
    return cached('announcements:all', () =>
        run(
            supabase.from('announcements').select('*').order('created_at', { ascending: false }),
            'Could not load announcements'
        )
    );
}

export async function saveAnnouncement(values, id) {
    const payload = { ...values };
    delete payload.published_at;
    if (id) {
        // Keep the original publish date when editing; clearing it unpublishes.
        if (!values.is_published) payload.published_at = null;
    } else {
        payload.published_at = values.is_published ? new Date().toISOString() : null;
    }
    const saved = id
        ? await run(
              supabase.from('announcements').update(payload).eq('id', id).select('*').single(),
              'Could not update the announcement'
          )
        : await run(
              supabase.from('announcements').insert(payload).select('*').single(),
              'Could not publish the announcement'
          );
    await logActivity({
        action: id ? 'announcement.update' : 'announcement.create',
        category: 'announcement',
        description: `${id ? 'Updated' : 'Published'} announcement “${saved.title}”.`,
        subjectType: 'announcement',
        subjectId: saved.id,
    });
    if (!id && saved.is_published) {
        sendPush({ kind: 'announcement', id: saved.id });
    }
    return saved;
}

export async function deleteAnnouncement(announcement) {
    await run(
        supabase.from('announcements').delete().eq('id', announcement.id),
        'Could not delete the announcement'
    );
    await logActivity({
        action: 'announcement.delete',
        category: 'announcement',
        description: `Deleted announcement “${announcement.title}”.`,
        subjectType: 'announcement',
        subjectId: announcement.id,
    });
}

/** Soft-hide an announcement from the public feed, or publish it again. */
export async function setAnnouncementArchived(announcement, archived) {
    const updated = await setArchived(
        'announcements',
        announcement.id,
        archived,
        archived ? 'Could not archive the announcement' : 'Could not restore the announcement'
    );
    await logActivity({
        action: archived ? 'announcement.archive' : 'announcement.restore',
        category: 'announcement',
        description: `${archived ? 'Archived' : 'Restored'} announcement “${announcement.title}”.`,
        subjectType: 'announcement',
        subjectId: announcement.id,
    });
    return updated;
}

export async function fetchAllSettings() {
    return cached('settings:all', () =>
        run(
            supabase.from('settings').select('*').order('key'),
            'Could not load scholarship settings'
        )
    );
}

export async function saveSetting(key, value, isPublic) {
    // Award amounts belong to grant levels per program period. Keep the old
    // setting keys read-only for backward-compatible fallbacks, but never let
    // the general settings form become a second award-amount editor again.
    if (['college_benefit', 'shs_benefit'].includes(String(key))) {
        throw new Error('Benefit amounts are managed in Grant Configuration.');
    }
    const rpcValue = value === null || value === undefined ? null : String(value);
    try {
        const saved = await callRpc('set_setting', {
            p_key: key,
            p_value: rpcValue,
            ...(typeof isPublic === 'boolean' ? { p_is_public: isPublic } : {}),
        });
        invalidateData();
        return saved;
    } catch (error) {
        if (!rpcUnavailable(error)) throw rpcFailure(error, 'Could not save the setting');
    }

    // Legacy direct-table fallback (RPC migration not applied yet).
    const saved = await run(
        supabase.from('settings').upsert({ key, value }, { onConflict: 'key' }).select('*').single(),
        'Could not save the setting'
    );
    await logActivity({
        action: 'settings.update',
        category: 'admin',
        description: `Updated scholarship setting “${key}”.`,
        subjectType: 'setting',
        subjectId: null,
        properties: { key, value },
    });
    invalidateData();
    return saved;
}

export async function fetchActivityLogs({ search = '', category = '', action = '', limit = 300 } = {}) {
    const key = `activity:list:${limit}:${category}:${action}:${search}`;
    return cached(key, () => {
        let query = supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(limit);
        if (category) query = query.eq('category', category);
        if (action) query = query.eq('action', action);
        const needle = search.replace(/[,()]/g, ' ').trim();
        if (needle) query = query.or(`description.ilike.%${needle}%,user_name.ilike.%${needle}%,action.ilike.%${needle}%`);
        return run(query, 'Could not load activity logs');
    });
}

export async function fetchAllReleases() {
    return cached('releases:all', async () =>
        withoutArchived(await run(
            supabase.from('scholarship_releases').select('*').order('created_at', { ascending: false }),
            'Could not load scholarship releases'
        ))
    );
}

// ── Phase 3 staff modules: beneficiaries, grants/releases, service, reports ──
// Every mutation below goes through a single Phase 3 RPC (which logs the
// activity server-side and returns NEAP_* errors); nothing writes tables
// directly. Reads use staff RLS selects or SECURITY DEFINER report RPCs.

async function callStaffRpc(fn, args, fallback) {
    try {
        return await callRpc(fn, args);
    } catch (error) {
        throw rpcFailure(error, fallback);
    }
}

/** Program periods ordered newest first (filters and selectors). */
export async function fetchProgramPeriods() {
    return cached('periods:list', () =>
        run(
            supabase
                .from('program_periods')
                .select('*')
                .order('academic_year', { ascending: false })
                .order('semester', { ascending: true }),
            'Could not load program periods'
        )
    );
}

/** Last cached program periods, or null (synchronous — no request). */
export function peekProgramPeriods() {
    return peekCached('periods:list')?.value ?? null;
}

/** Grant programs with their nested grant levels (period → program → level). */
export async function fetchGrantPrograms() {
    return cached('grant-programs:list', () =>
        run(
            supabase
                .from('grant_programs')
                .select('*, levels:grant_levels(*)')
                .order('created_at', { ascending: true })
                .order('id', { ascending: true }),
            'Could not load grant programs'
        )
    );
}

/** Registered beneficiaries with student, period and application info (staff read). */
export async function fetchBeneficiaries() {
    return cached('beneficiaries:list', () =>
        run(
            supabase
                .from('beneficiaries')
                .select(
                    '*, student:profiles!beneficiaries_user_id_fkey(id, full_name, email, student_id_no), period:program_periods!beneficiaries_period_id_fkey(id, academic_year, semester, status), application:applications!beneficiaries_application_id_fkey(id, reference_no, application_type, school_year, semester, status, period_id)'
                )
                .order('approved_at', { ascending: false, nullsFirst: false })
                .order('id', { ascending: false }),
            'Could not load beneficiaries'
        )
    );
}

/** Approved, non-archived applications that have no beneficiary record yet. */
export async function fetchEligibleBeneficiaryApplications() {
    return cached('beneficiaries:eligible-applications', async () => {
        const [applications, beneficiaries] = await Promise.all([
            run(
                supabase
                    .from('applications')
                    .select(
                        'id, reference_no, application_type, school_year, semester, status, period_id, reviewed_at, created_at, is_archived, user_id, student:profiles!applications_user_id_fkey(id, full_name, email, student_id_no)'
                    )
                    .eq('status', 'approved')
                    .order('reviewed_at', { ascending: false, nullsFirst: false })
                    .order('id', { ascending: false }),
                'Could not load approved applications'
            ),
            run(
                supabase.from('beneficiaries').select('id, application_id, user_id, period_id'),
                'Could not load beneficiaries'
            ),
        ]);
        const usedApps = new Set((beneficiaries ?? []).map((row) => row.application_id));
        const usedUsers = new Set((beneficiaries ?? []).map((row) => `${row.user_id}:${row.period_id ?? ''}`));
        return withoutArchived(applications).filter(
            (app) => !usedApps.has(app.id) && !usedUsers.has(`${app.user_id}:${app.period_id ?? ''}`)
        );
    });
}

/** Register a beneficiary from an approved application (create_beneficiary RPC). */
export async function createBeneficiary(applicationId, level = null, remarks = null) {
    const cleanedRemarks = String(remarks ?? '').trim() || null;
    const created = await callStaffRpc(
        'create_beneficiary',
        {
            p_application_id: Number(applicationId),
            p_level: level || null,
            p_remarks: cleanedRemarks,
        },
        'Could not register the beneficiary'
    );
    invalidateData();
    return created;
}

/** Grant allocations with period and grant level info (staff read). */
export async function fetchGrantAllocations() {
    return cached('grant-allocations:list', () =>
        run(
            supabase
                .from('grant_allocations')
                .select(
                    '*, period:program_periods!grant_allocations_period_id_fkey(id, academic_year, semester, status), grant_level:grant_levels!grant_allocations_grant_level_id_fkey(id, code, label, amount, currency, program_id, program:grant_programs!grant_levels_program_id_fkey(id, level, name))'
                )
                .order('created_at', { ascending: false })
                .order('id', { ascending: false }),
            'Could not load grant allocations'
        )
    );
}

/** Cached grant allocations snapshot for instant list paint on the admin grants page. */
export function peekGrantAllocations() {
    return peekCached('grant-allocations:list')?.value ?? null;
}

/** Scholarship releases with student, beneficiary, period and grant level info. */
export async function fetchScholarshipReleasesDetailed() {
    return cached('releases:detailed', async () =>
        withoutArchived(await run(
            supabase
                .from('scholarship_releases')
                .select(
                    '*, student:profiles!scholarship_releases_user_id_fkey(id, full_name, email, student_id_no), application:applications!scholarship_releases_application_id_fkey(id, reference_no), period:program_periods!scholarship_releases_period_id_fkey(id, academic_year, semester, status), grant_level:grant_levels!scholarship_releases_grant_level_id_fkey(id, code, label, amount, program:grant_programs!grant_levels_program_id_fkey(id, level, name)), beneficiary:beneficiaries!scholarship_releases_beneficiary_id_fkey(id, level, status, period_id)'
                )
                .order('created_at', { ascending: false }),
            'Could not load scholarship releases'
        ))
    );
}

/** Create or update a grant allocation (allocate_grant RPC). */
export async function allocateGrant({
    allocationId = null,
    periodId,
    grantLevelId,
    totalAmount,
    status = 'open',
    notes = null,
} = {}) {
    const saved = await callStaffRpc(
        'allocate_grant',
        {
            p_period_id: Number(periodId),
            p_grant_level_id: Number(grantLevelId),
            p_total_amount: Number(totalAmount),
            p_status: status || 'open',
            p_notes: String(notes ?? '').trim() || null,
            p_allocation_id: allocationId ?? null,
        },
        'Could not save the grant allocation'
    );
    invalidateData();
    return saved;
}

/** Create or update a scholarship release (record_grant_release RPC). */
export async function recordGrantRelease({
    releaseId = null,
    beneficiaryId,
    grantAllocationId = null,
    amount = null,
    status = 'scheduled',
    releaseDate = null,
    notes = null,
} = {}) {
    const numericAmount =
        amount === null || amount === undefined || amount === '' ? null : Number(amount);
    const saved = await callStaffRpc(
        'record_grant_release',
        {
            p_beneficiary_id: Number(beneficiaryId),
            p_grant_allocation_id: grantAllocationId ? Number(grantAllocationId) : null,
            p_amount: numericAmount,
            p_status: status || 'scheduled',
            p_release_date: releaseDate || null,
            p_notes: String(notes ?? '').trim() || null,
            p_release_id: releaseId ?? null,
        },
        'Could not save the grant release'
    );
    invalidateData();
    return saved;
}

/**
 * Move an existing release to a new status via record_grant_release
 * (scheduled → released|cancelled, released → claimed|cancelled).
 * Cancelling requires `notes` (stored as the cancel reason).
 */
export async function transitionGrantRelease(release, status, notes = null) {
    const today = new Date().toISOString().slice(0, 10);
    return recordGrantRelease({
        releaseId: release.id,
        beneficiaryId: release.beneficiary_id,
        grantAllocationId: null,
        amount: null,
        status,
        releaseDate: status === 'released' ? release.release_date ?? today : release.release_date ?? null,
        notes,
    });
}

/** Service activities with period info (staff read, archived excluded). */
export async function fetchServiceActivities() {
    return cached('service:activities', async () =>
        withoutArchived(await run(
            supabase
                .from('service_activities')
                .select('*, period:program_periods!service_activities_period_id_fkey(id, academic_year, semester, status)')
                .order('activity_date', { ascending: false, nullsFirst: false })
                .order('id', { ascending: false }),
            'Could not load service activities'
        ))
    );
}

/** Participation records with student and application reference (staff read). */
export async function fetchServiceParticipations() {
    return cached('service:participations', () =>
        run(
            supabase
                .from('service_participations')
                .select(
                    '*, student:profiles!service_participations_user_id_fkey(id, full_name, email, student_id_no), application:applications!service_participations_application_id_fkey(id, reference_no)'
                )
                .order('created_at', { ascending: false }),
            'Could not load service participants'
        )
    );
}

/** Create or update a service activity (upsert_service_activity RPC). */
export async function saveServiceActivity({
    activityId = null,
    title,
    description = null,
    location = null,
    activityDate = null,
    obligationType = null,
    status = 'planned',
    periodId = null,
} = {}) {
    const saved = await callStaffRpc(
        'upsert_service_activity',
        {
            p_activity_id: activityId ?? null,
            p_title: String(title ?? '').trim(),
            p_description: String(description ?? '').trim() || null,
            p_location: String(location ?? '').trim() || null,
            p_activity_date: activityDate || null,
            p_obligation_type: obligationType || null,
            p_status: status || 'planned',
            p_period_id: periodId ? Number(periodId) : null,
        },
        'Could not save the service activity'
    );
    invalidateData();
    return saved;
}

/** Assign students to a service activity (assign_service_participants RPC). */
export async function assignServiceParticipants(activityId, userIds = [], applicationIds = null) {
    const ids = Array.from(new Set((userIds ?? []).filter(Boolean)));
    const rows = await callStaffRpc(
        'assign_service_participants',
        {
            p_activity_id: Number(activityId),
            p_user_ids: ids,
            p_application_ids: Array.isArray(applicationIds) && applicationIds.length ? applicationIds : null,
        },
        'Could not assign the selected participants'
    );
    invalidateData();
    return rows ?? [];
}

/** Record a participation status/remarks (record_service_participation RPC). */
export async function recordServiceParticipation(participationId, status, remarks = null) {
    const saved = await callStaffRpc(
        'record_service_participation',
        {
            p_participation_id: Number(participationId),
            p_status: status,
            p_remarks: String(remarks ?? '').trim() || null,
        },
        'Could not record the participation'
    );
    invalidateData();
    return saved;
}

/** Applications report grouped by status/barangay/year level/school type/month (report_applications RPC). */
export async function fetchReportApplications({ periodId = null, groupBy = 'status' } = {}) {
    return cached(`report:applications:${periodId ?? 'all'}:${groupBy}`, () =>
        callStaffRpc(
            'report_applications',
            { p_period_id: periodId ? Number(periodId) : null, p_group_by: groupBy || 'status' },
            'Could not load the applications report'
        )
    );
}

/** Program overview counters + grant levels (report_program_overview RPC, jsonb). */
export async function fetchReportProgramOverview(periodId = null) {
    return cached(`report:overview:${periodId ?? 'all'}`, () =>
        callStaffRpc(
            'report_program_overview',
            { p_period_id: periodId ? Number(periodId) : null },
            'Could not load the program overview'
        )
    );
}

/** Document verification summary (report_document_verification RPC). */
export async function fetchReportDocumentVerification(periodId = null) {
    return cached(`report:documents:${periodId ?? 'all'}`, () =>
        callStaffRpc(
            'report_document_verification',
            { p_period_id: periodId ? Number(periodId) : null },
            'Could not load the document verification report'
        )
    );
}

/** Beneficiaries per period/level/status (report_beneficiaries RPC). */
export async function fetchReportBeneficiaries({ periodId = null, status = null } = {}) {
    return cached(`report:beneficiaries:${periodId ?? 'all'}:${status ?? 'all'}`, () =>
        callStaffRpc(
            'report_beneficiaries',
            { p_period_id: periodId ? Number(periodId) : null, p_status: status || null },
            'Could not load the beneficiaries report'
        )
    );
}

/** Named roster of beneficiary students (report_beneficiary_roster RPC). */
export async function fetchReportBeneficiaryRoster({ periodId = null, status = null } = {}) {
    return cached(`report:beneficiary-roster:${periodId ?? 'all'}:${status ?? 'all'}`, () =>
        callStaffRpc(
            'report_beneficiary_roster',
            { p_period_id: periodId ? Number(periodId) : null, p_status: status || null },
            'Could not load the beneficiary roster'
        )
    );
}

/** Released amounts per grant level (report_releases RPC). */
export async function fetchReportReleases(periodId = null) {
    return cached(`report:releases:${periodId ?? 'all'}`, () =>
        callStaffRpc(
            'report_releases',
            { p_period_id: periodId ? Number(periodId) : null },
            'Could not load the releases report'
        )
    );
}

/** Service obligation completion per activity (report_service RPC). */
export async function fetchReportService(periodId = null) {
    return cached(`report:service:${periodId ?? 'all'}`, () =>
        callStaffRpc(
            'report_service',
            { p_period_id: periodId ? Number(periodId) : null },
            'Could not load the service report'
        )
    );
}

/** Staff activity counters (report_staff_performance RPC). */
export async function fetchReportStaffPerformance({ periodId = null, from = null, to = null } = {}) {
    return cached(`report:staff:${periodId ?? 'all'}:${from ?? ''}:${to ?? ''}`, () =>
        callStaffRpc(
            'report_staff_performance',
            {
                p_period_id: periodId ? Number(periodId) : null,
                p_from: from || null,
                p_to: to || null,
            },
            'Could not load the staff performance report'
        )
    );
}

// ── Phase 3 admin configuration console (M3 tables, M11 RPCs) ───────────────
// Reads use authenticated RLS selects; every write goes through the M11
// SECURITY DEFINER RPCs (config.manage) and clears the query cache afterwards.
// Nothing here writes tables directly. Existing exports above are untouched.

function asJsonObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function asNumberOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

/** Requirements configured for a period (all periods when omitted). */
export async function fetchPeriodRequirements(periodId = null) {
    const id = periodId ? Number(periodId) : null;
    return cached(`period-requirements:${id ?? 'all'}`, () => {
        let query = supabase.from('program_period_requirements').select('*');
        if (id != null) query = query.eq('period_id', id);
        return run(
            query.order('sort_order', { ascending: true }).order('id', { ascending: true }),
            'Could not load period requirements'
        );
    });
}

/** Last cached requirements for a period, or null (synchronous — no request). */
export function peekPeriodRequirements(periodId = null) {
    const id = periodId ? Number(periodId) : null;
    return peekCached(`period-requirements:${id ?? 'all'}`)?.value ?? null;
}

/**
 * All eligibility criteria for a period, including inactive rows (admin
 * console). The student-facing fetchEligibilityCriteria() above stays
 * active-only; this helper is the config view.
 */
export async function fetchAdminEligibilityCriteria(periodId = null) {
    const id = periodId ? Number(periodId) : null;
    return cached(`admin:criteria:${id ?? 'all'}`, () => {
        let query = supabase.from('eligibility_criteria').select('*');
        if (id != null) query = query.eq('period_id', id);
        return run(
            query.order('sort_order', { ascending: true }).order('id', { ascending: true }),
            'Could not load eligibility criteria'
        );
    });
}

/** Last cached criteria for a period, or null (synchronous — no request). */
export function peekAdminEligibilityCriteria(periodId = null) {
    const id = periodId ? Number(periodId) : null;
    return peekCached(`admin:criteria:${id ?? 'all'}`)?.value ?? null;
}

/**
 * Grant programs (including inactive) with nested levels, optionally scoped
 * to a period. The student-facing fetchGrantPrograms() above stays unscoped
 * and period-agnostic; this helper is the config view.
 */
export async function fetchAdminGrantPrograms(periodId = null) {
    const id = periodId ? Number(periodId) : null;
    return cached(`admin:grant-programs:${id ?? 'all'}`, () => {
        let query = supabase.from('grant_programs').select('*, levels:grant_levels(*)');
        if (id != null) query = query.eq('period_id', id);
        return run(
            query.order('created_at', { ascending: true }).order('id', { ascending: true }),
            'Could not load grant programs'
        );
    });
}

/** Last cached grant programs for a period, or null (synchronous — no request). */
export function peekAdminGrantPrograms(periodId = null) {
    const id = periodId ? Number(periodId) : null;
    return peekCached(`admin:grant-programs:${id ?? 'all'}`)?.value ?? null;
}

/** Grant levels for a program (all programs when omitted). */
export async function fetchGrantLevels(programId = null) {
    const id = programId ? Number(programId) : null;
    return cached(`grant-levels:${id ?? 'all'}`, () => {
        let query = supabase.from('grant_levels').select('*');
        if (id != null) query = query.eq('program_id', id);
        return run(
            query.order('sort_order', { ascending: true }).order('id', { ascending: true }),
            'Could not load grant levels'
        );
    });
}

/** Retention policy register (admin-only SELECT via RLS). */
export async function fetchRetentionPolicies() {
    return cached('retention-policies:list', () =>
        run(
            supabase
                .from('retention_policies')
                .select('*')
                .order('data_category', { ascending: true }),
            'Could not load retention policies'
        )
    );
}

/**
 * Create or update a program period (upsert_program_period RPC).
 * p_config is sent whole (RPC replaces config); callers preserve unknown keys.
 */
export async function upsertProgramPeriod({
    id = null,
    academic_year,
    semester,
    opens_at = null,
    closes_at = null,
    reapplication_opens_at = null,
    status = 'draft',
    config = {},
} = {}) {
    const saved = await callStaffRpc(
        'upsert_program_period',
        {
            p_id: id ? Number(id) : null,
            p_academic_year: academic_year ?? null,
            p_semester: semester ?? null,
            p_opens_at: opens_at || null,
            p_closes_at: closes_at || null,
            p_reapplication_opens_at: reapplication_opens_at || null,
            p_status: status || 'draft',
            p_config: asJsonObject(config),
        },
        'Could not save the program period'
    );
    invalidateData();
    return saved;
}

/** Create or update a period requirement (upsert_period_requirement RPC). */
export async function upsertPeriodRequirement({
    id = null,
    period_id,
    requirement_key,
    label,
    submission_mode = null,
    is_required = true,
    sort_order = 0,
    applicability = {},
    instructions = null,
    is_active = true,
} = {}) {
    const saved = await callStaffRpc(
        'upsert_period_requirement',
        {
            p_id: id ? Number(id) : null,
            p_period_id: period_id ? Number(period_id) : null,
            p_requirement_key: requirement_key ?? null,
            p_label: label ?? null,
            p_submission_mode: submission_mode || null,
            p_is_required: !!is_required,
            p_sort_order: asNumberOrNull(sort_order) ?? 0,
            p_applicability: asJsonObject(applicability),
            p_instructions: instructions ?? null,
            p_is_active: !!is_active,
        },
        'Could not save the period requirement'
    );
    invalidateData();
    return saved;
}

/** Create or update an eligibility criterion (upsert_eligibility_criterion RPC). */
export async function upsertEligibilityCriterion({
    id = null,
    period_id,
    code,
    label,
    description = null,
    criterion_type = 'manual',
    rule = {},
    is_required = false,
    sort_order = 0,
    is_active = true,
} = {}) {
    const saved = await callStaffRpc(
        'upsert_eligibility_criterion',
        {
            p_id: id ? Number(id) : null,
            p_period_id: period_id ? Number(period_id) : null,
            p_code: code ?? null,
            p_label: label ?? null,
            p_description: description ?? null,
            p_criterion_type: criterion_type || 'manual',
            p_rule: asJsonObject(rule),
            p_is_required: !!is_required,
            p_sort_order: asNumberOrNull(sort_order) ?? 0,
            p_is_active: !!is_active,
        },
        'Could not save the eligibility criterion'
    );
    invalidateData();
    return saved;
}

/** Create or update a grant program (upsert_grant_program RPC). */
export async function upsertGrantProgram({
    id = null,
    period_id,
    code,
    name,
    level,
    is_active = true,
} = {}) {
    const saved = await callStaffRpc(
        'upsert_grant_program',
        {
            p_id: id ? Number(id) : null,
            p_period_id: period_id ? Number(period_id) : null,
            p_code: code ?? null,
            p_name: name ?? null,
            p_level: level || null,
            p_is_active: !!is_active,
        },
        'Could not save the grant program'
    );
    invalidateData();
    return saved;
}

/** Create or update a grant level (upsert_grant_level RPC). */
export async function upsertGrantLevel({
    id = null,
    program_id,
    code,
    label,
    amount,
    currency = 'PHP',
    slots = null,
    sort_order = 0,
    is_active = true,
} = {}) {
    const saved = await callStaffRpc(
        'upsert_grant_level',
        {
            p_id: id ? Number(id) : null,
            p_program_id: program_id ? Number(program_id) : null,
            p_code: code ?? null,
            p_label: label ?? null,
            p_amount: asNumberOrNull(amount),
            p_currency: currency || 'PHP',
            p_slots: asNumberOrNull(slots),
            p_sort_order: asNumberOrNull(sort_order) ?? 0,
            p_is_active: !!is_active,
        },
        'Could not save the grant level'
    );
    invalidateData();
    return saved;
}

/**
 * Update editable retention policy fields (admin_update_retention_policy RPC).
 * p_retention_months / p_active null keeps existing; p_legal_basis_note null
 * keeps existing, blank string clears it.
 */
export async function adminUpdateRetentionPolicy(
    dataCategory,
    { retention_months = null, active = null, legal_basis_note = null } = {}
) {
    const saved = await callStaffRpc(
        'admin_update_retention_policy',
        {
            p_data_category: String(dataCategory ?? ''),
            p_retention_months: retention_months === null || retention_months === undefined || retention_months === ''
                ? null
                : Number(retention_months),
            p_active: active === null || active === undefined ? null : !!active,
            p_legal_basis_note: legal_basis_note === null || legal_basis_note === undefined ? null : String(legal_basis_note),
        },
        'Could not update the retention policy'
    );
    invalidateData();
    return saved;
}
