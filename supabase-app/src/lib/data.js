import { supabase, DOCUMENT_BUCKET } from './supabase';
import { cached, invalidateData } from './queryCache';
import { sendPush } from './push';
import { documentLabel } from '../constants/scholarship';

async function run(query, label) {
    const { data, error } = await query;
    if (error) {
        const message = error.message ?? 'Something went wrong.';
        throw new Error(label ? `${label}: ${message}` : message);
    }
    return data;
}

/** Archived rows are soft-hidden; rows read before the migration lack the field. */
function withoutArchived(rows) {
    return (rows ?? []).filter((row) => !row.is_archived);
}

const ARCHIVE_MIGRATION = 'supabase/migrations/20261213120000_archive_and_delete.sql';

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
            throw new Error(`${label}: archive needs a database update first — run ${ARCHIVE_MIGRATION} in the Supabase SQL Editor.`);
        }
        throw new Error(`${label}: ${error.message}`);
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

/**
 * Returns the in-progress first-time application, creating a fresh draft when
 * none is usable. NEAP has no renewal form: an approved scholar submits a
 * complete new application once the admin opens re-application for the next
 * period — until then, no new draft is created.
 */
export async function ensureApplication(userId) {
    const existing = await fetchLatestOfType(userId, 'new');
    const reusable = existing && !['rejected', 'approved'].includes(existing.status);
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

    const reference = await run(supabase.rpc('next_reference_no'), 'Could not create a reference number');
    const created = await run(
        supabase
            .from('applications')
            .insert({
                user_id: userId,
                application_type: 'new',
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
                .select('*')
                .in('document_id', documentIds)
                .order('verification_date', { ascending: true }),
            'Could not load verification history'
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

export function publicDocumentUrl(path) {
    if (!path || !supabase) return null;
    return supabase.storage.from(DOCUMENT_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function signedDocumentUrl(path) {
    if (!path || !supabase) return null;
    const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(path, 60 * 10);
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
 * Store a freshly captured document: capture session → Storage upload →
 * document row (new or resubmission) → version history → audit entry.
 *
 * `vision` is the pre-submit screening verdict from the document-vision Edge
 * Function. It is kept next to the local quality metrics so staff can see
 * exactly what the automatic check reported for this capture.
 */
export async function submitCapturedDocument({ user, application, requirement, blob, sha256, quality, vision, capturedAt, declaredIdType }) {
    if (!supabase || !user || !application) throw new Error('You are not signed in.');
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
    const contentType = blob.type || 'image/jpeg';
    const extension = contentType === 'image/webp' ? 'webp' : 'jpg';
    const path = `${user.id}/${application.id}/${requirement.key}/${Date.now()}.${extension}`;
    const { error: uploadError } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .upload(path, blob, { contentType, upsert: false, cacheControl: '3600' });
    if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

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

const GALLERY_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Store a document chosen from the phone gallery (LandBank screenshot).
 * No capture session or live screening — the file is uploaded as-is with the
 * same version history and audit trail as a camera capture.
 */
export async function submitGalleryUpload({ user, application, requirement, file }) {
    if (!supabase || !user || !application) throw new Error('You are not signed in.');
    if (!file) throw new Error('Choose an image from your gallery first.');
    if (!file.type?.startsWith('image/')) throw new Error('Only image files (PNG or JPEG) can be uploaded.');
    if (file.size > GALLERY_MAX_BYTES) throw new Error('The image is too large. Please choose one below 8 MB.');

    const now = new Date().toISOString();
    const contentType = file.type || 'image/jpeg';
    const extension = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
    const path = `${user.id}/${application.id}/${requirement.key}/${Date.now()}.${extension}`;
    const { error: uploadError } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .upload(path, file, { contentType, upsert: false, cacheControl: '3600' });
    if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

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

/**
 * Record a staff decision on a document and update its status.
 * Staff also record the camera-security and authenticity results, which are
 * the two statuses the student sees on each captured requirement.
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
    const now = new Date().toISOString();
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
        remarks: remarks || null,
    };

    if (cameraSecurityStatus) {
        updates.camera_security_status = cameraSecurityStatus;
        updates.image_quality_status = qualityStatusForCamera(cameraSecurityStatus);
    }
    if (authenticityAssessment) {
        updates.authenticity_assessment = authenticityAssessment;
    }
    if (cameraSecurityStatus || authenticityAssessment) {
        updates.last_assessed_at = now;
    }

    const updated = await run(
        supabase.from('application_documents').update(updates).eq('id', document.id).select('*').single(),
        'Could not update the document'
    );

    // Keep an append-only assessment history so staff decisions are auditable.
    // The document columns above are what the student card reads; this row
    // records the version that was assessed.
    if (cameraSecurityStatus || authenticityAssessment) {
        try {
            const resolvedCamera = updated.camera_security_status ?? 'camera_verification_unavailable';
            const resolvedAuthenticity = updated.authenticity_assessment ?? 'assessment_unavailable';
            await run(
                supabase.from('document_security_assessments').insert({
                    document_id: updated.id,
                    version_id: versionId ?? null,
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
            version_id: versionId ?? null,
            verified_by: staffId,
            verification_status: decision,
            verification_remarks: remarks || null,
            verification_date: now,
        }),
        'Could not record the verification decision'
    );

    await logActivity({
        action: `document.${decision}`,
        category: 'document',
        description: `${documentLabel(document.document_type)} marked ${decision.replace(/_/g, ' ')}.`,
        subjectType: 'application_document',
        subjectId: document.id,
        properties: { remarks: remarks || null },
    });

    sendPush({ kind: 'document', id: updated.id });

    return updated;
}

/** Update application evaluation fields as staff. */
export async function updateApplicationStaff(applicationId, values, description) {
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
    if (values.status && ['approved', 'rejected', 'incomplete'].includes(values.status)) {
        sendPush({ kind: 'application', id: applicationId });
    }
    return updated;
}

/** Soft-hide an application (staff or admin), or bring it back. */
export async function setApplicationArchived(application, archived) {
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
        description: `${archived ? 'Archived' : 'Restored'} application ${application.reference_no ?? application.id}${student ? ` of ${student}` : ''}.`,
        subjectType: 'application',
        subjectId: application.id,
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
        throw new Error(`Could not delete the application: ${error.message}`);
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

// ── Admin data access ────────────────────────────────────────────────────────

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

/** Permanently delete an Auth account and its linked records (admin RPC). */
export async function deleteAccountAsAdmin(profile) {
    const { error } = await supabase.rpc('admin_delete_account', { target: profile.id });
    if (error) {
        if (isArchiveSchemaError(error)) {
            throw new Error(`Could not delete the account: run ${ARCHIVE_MIGRATION} in the Supabase SQL Editor first.`);
        }
        throw new Error(`Could not delete the account: ${error.message}`);
    }
    await logActivity({
        action: 'admin.user.delete',
        category: 'admin',
        description: `Permanently deleted account ${profile.full_name} (${profile.email}).`,
        subjectType: 'profile',
        subjectId: null,
        properties: { profile_id: profile.id, role: profile.role },
    });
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

export async function saveSetting(key, value) {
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
