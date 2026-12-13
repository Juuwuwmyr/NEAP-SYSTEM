import { supabase, DOCUMENT_BUCKET } from './supabase';

async function run(query, label) {
    const { data, error } = await query;
    if (error) {
        const message = error.message ?? 'Something went wrong.';
        throw new Error(label ? `${label}: ${message}` : message);
    }
    return data;
}

export async function logActivity({ action, category, description, subjectType, subjectId, properties }) {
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

/** Latest application for a student (draft or otherwise). */
export async function fetchLatestApplication(userId) {
    return run(
        supabase
            .from('applications')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        'Could not load your application'
    );
}

/** Latest first-time (new) application, used for wizard progress. */
export async function fetchLatestNewApplication(userId) {
    return run(
        supabase
            .from('applications')
            .select('*')
            .eq('user_id', userId)
            .eq('application_type', 'new')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        'Could not load your application'
    );
}

/** The student's approved application, if any (gate for renewal). */
export async function fetchApprovedApplication(userId) {
    return run(
        supabase
            .from('applications')
            .select('*')
            .eq('user_id', userId)
            .eq('status', 'approved')
            .order('reviewed_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        'Could not check your scholarship status'
    );
}

export async function ensureApplication(userId, type = 'new') {
    const existing = await fetchLatestApplication(userId);
    if (existing && existing.status !== 'rejected') return existing;

    const reference = await run(supabase.rpc('next_reference_no'), 'Could not create a reference number');
    const created = await run(
        supabase
            .from('applications')
            .insert({
                user_id: userId,
                application_type: type,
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
        description: `${type === 'renewal' ? 'Renewal' : 'New'} scholarship application started.`,
        subjectType: 'application',
        subjectId: created.id,
    });
    return created;
}

export async function ensureRenewal(userId) {
    const { data, error } = await supabase
        .from('applications')
        .select('*')
        .eq('user_id', userId)
        .eq('application_type', 'renewal')
        .in('status', ['draft', 'submitted', 'incomplete'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return data;
    return ensureApplication(userId, 'renewal');
}

export async function fetchFullApplication(userId) {
    const [applicant, education, family, guardian] = await Promise.all([
        run(supabase.from('applicant_profiles').select('*').eq('user_id', userId).maybeSingle()),
        run(supabase.from('educational_backgrounds').select('*').eq('user_id', userId).maybeSingle()),
        run(supabase.from('family_backgrounds').select('*').eq('user_id', userId).maybeSingle()),
        run(supabase.from('parents_guardians').select('*').eq('user_id', userId).maybeSingle()),
    ]);
    return { applicant, education, family, guardian };
}

export async function upsertOwn(table, userId, values) {
    return run(
        supabase.from(table).upsert({ ...values, user_id: userId }, { onConflict: 'user_id' }).select('*').single(),
        'Could not save your information'
    );
}

export async function fetchDocuments(applicationId) {
    return run(
        supabase
            .from('application_documents')
            .select('*')
            .eq('application_id', applicationId)
            .order('document_type'),
        'Could not load your documents'
    );
}

export async function fetchVerifications(documentIds) {
    if (!documentIds.length) return [];
    return run(
        supabase
            .from('document_verifications')
            .select('*')
            .in('document_id', documentIds)
            .order('verification_date', { ascending: true }),
        'Could not load verification history'
    );
}

export async function fetchSecurityAssessments(documentIds) {
    if (!documentIds.length) return [];
    return run(
        supabase
            .from('document_security_assessments')
            .select('*')
            .in('document_id', documentIds)
            .order('assessment_date', { ascending: true }),
        'Could not load document assessments'
    );
}

export async function fetchDocumentRequests(applicationId) {
    if (!applicationId) return [];
    return run(
        supabase
            .from('document_requests')
            .select('*')
            .eq('application_id', applicationId)
            .order('created_at', { ascending: false }),
        'Could not load document requests'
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

export async function sha256Hex(blob) {
    const buffer = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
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
 */
export async function submitCapturedDocument({ user, application, requirement, blob, quality, capturedAt }) {
    if (!supabase || !user || !application) throw new Error('You are not signed in.');
    const now = capturedAt ?? new Date().toISOString();
    const device = deviceInformation();

    const token = crypto.randomUUID();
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
                integrity_check_results: quality ?? null,
            })
            .select('*')
            .single(),
        'Could not start a secure capture session'
    );

    const path = `${user.id}/${application.id}/${requirement.key}/${Date.now()}.jpg`;
    const { error: uploadError } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .upload(path, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' });
    if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

    const hash = await sha256Hex(blob);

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
                    original_filename: `${requirement.key}.jpg`,
                    file_type: 'image/jpeg',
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
                    original_filename: `${requirement.key}.jpg`,
                    file_type: 'image/jpeg',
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
            original_filename: `${requirement.key}.jpg`,
            file_type: 'image/jpeg',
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
        properties: { document_type: requirement.key, sha256: hash, quality: quality ?? null },
    });

    return document;
}

export async function fetchAnnouncements(limit) {
    let query = supabase
        .from('announcements')
        .select('*')
        .eq('is_published', true)
        .order('published_at', { ascending: false });
    if (limit) query = query.limit(limit);
    return run(query, 'Could not load announcements');
}

export async function fetchSettings() {
    const rows = await run(supabase.from('settings').select('key, value'), 'Could not load settings');
    return Object.fromEntries((rows ?? []).map((row) => [row.key, row.value]));
}

export async function fetchMyReleases(userId) {
    return run(
        supabase
            .from('scholarship_releases')
            .select('*')
            .eq('user_id', userId)
            .order('release_date', { ascending: false }),
        'Could not load scholarship releases'
    );
}

export async function fetchMyParticipations(userId) {
    return run(
        supabase
            .from('service_participations')
            .select('*, service_activities(*)')
            .eq('user_id', userId)
            .order('created_at', { ascending: false }),
        'Could not load service obligations'
    );
}

// ── Staff / admin data access ────────────────────────────────────────────────

/** All applications with the student's profile attached (staff RLS). */
export async function fetchApplicationById(id) {
    return run(
        supabase
            .from('applications')
            .select('*, student:profiles!applications_user_id_fkey(id, full_name, email, student_id_no)')
            .eq('id', id)
            .maybeSingle(),
        'Could not load the application'
    );
}

export async function fetchStaffApplications() {
    return run(
        supabase
            .from('applications')
            .select('*, student:profiles!applications_user_id_fkey(id, full_name, email, student_id_no)')
            .order('created_at', { ascending: false }),
        'Could not load applications'
    );
}

export async function fetchApplicantsByUser(userIds) {
    if (!userIds.length) return {};
    const rows = await run(
        supabase
            .from('applicant_profiles')
            .select('*')
            .in('user_id', userIds),
        'Could not load applicant details'
    );
    return Object.fromEntries((rows ?? []).map((row) => [row.user_id, row]));
}

export async function fetchDocumentRows() {
    return run(
        supabase.from('application_documents').select('*').order('submitted_at', { ascending: false }),
        'Could not load documents'
    );
}

export async function fetchAllVerifications(limit = 200) {
    return run(
        supabase
            .from('document_verifications')
            .select('*, verifier:profiles!document_verifications_verified_by_fkey(full_name)')
            .order('verification_date', { ascending: false })
            .limit(limit),
        'Could not load verification history'
    );
}

/** Record a staff decision on a document and update its status. */
export async function recordDocumentDecision({ document, decision, remarks, staffId, versionId }) {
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

    const updated = await run(
        supabase.from('application_documents').update(updates).eq('id', document.id).select('*').single(),
        'Could not update the document'
    );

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
        description: `Document ${document.document_type} marked ${decision.replace(/_/g, ' ')}.`,
        subjectType: 'application_document',
        subjectId: document.id,
        properties: { remarks: remarks || null },
    });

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
    return updated;
}

export async function fetchRecentActivity(limit = 8) {
    return run(
        supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(limit),
        'Could not load recent activity'
    );
}

/** Planned/ongoing service activities (staff view). */
export async function fetchUpcomingActivities(limit = 4) {
    return run(
        supabase
            .from('service_activities')
            .select('*')
            .in('status', ['planned', 'ongoing'])
            .order('activity_date', { ascending: true })
            .limit(limit),
        'Could not load service activities'
    );
}

/** Releases with the student's name attached (staff view). */
export async function fetchAllReleasesWithStudent(limit = 4) {
    return run(
        supabase
            .from('scholarship_releases')
            .select('*, student:profiles!scholarship_releases_user_id_fkey(full_name)')
            .order('created_at', { ascending: false })
            .limit(limit),
        'Could not load scholarship releases'
    );
}

/** Open document requests (staff view). */
export async function fetchOpenDocumentRequests() {
    return run(
        supabase
            .from('document_requests')
            .select('*')
            .eq('status', 'requested')
            .order('created_at', { ascending: false }),
        'Could not load document requests'
    );
}

// ── Admin data access ────────────────────────────────────────────────────────

export async function fetchAllProfiles() {
    return run(
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        'Could not load user accounts'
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

export async function fetchAllAnnouncements() {
    return run(
        supabase.from('announcements').select('*').order('created_at', { ascending: false }),
        'Could not load announcements'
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

export async function fetchAllSettings() {
    return run(
        supabase.from('settings').select('*').order('key'),
        'Could not load scholarship settings'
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
    let query = supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(limit);
    if (category) query = query.eq('category', category);
    if (action) query = query.eq('action', action);
    const needle = search.replace(/[,()]/g, ' ').trim();
    if (needle) query = query.or(`description.ilike.%${needle}%,user_name.ilike.%${needle}%,action.ilike.%${needle}%`);
    return run(query, 'Could not load activity logs');
}

export async function fetchAllReleases() {
    return run(
        supabase.from('scholarship_releases').select('*').order('created_at', { ascending: false }),
        'Could not load scholarship releases'
    );
}
