import {
    fetchActivityLogs,
    fetchAllAnnouncements,
    fetchAllProfiles,
    fetchBeneficiaries,
    fetchDocumentRows,
    fetchGrantPrograms,
    fetchProgramPeriods,
    fetchServiceActivities,
    fetchStaffApplications,
} from './data';
import { documentLabel, SERVICE_OBLIGATIONS } from '../constants/scholarship';
import { formatDate, formatDateTime, formatMoney, humanize } from './format';

const MAX_PER_GROUP = 5;

const APPLICATION_STATUS = {
    draft: 'Draft',
    submitted: 'Submitted',
    under_review: 'Under Review',
    waitlisted: 'Waitlisted',
    approved: 'Approved',
    rejected: 'Rejected',
    incomplete: 'Incomplete',
};

const text = (value) => String(value ?? '').toLowerCase();

function includes(needle, ...values) {
    return values.some((value) => text(value).includes(needle));
}

function snippet(value, max = 84) {
    const str = String(value ?? '').replace(/\s+/g, ' ').trim();
    return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

function safeList(promise) {
    return promise.catch(() => []);
}

function studentName(application) {
    return application?.student?.full_name ?? 'Unknown applicant';
}

function obligationLabel(value) {
    return SERVICE_OBLIGATIONS.find((item) => item.key === value)?.label ?? humanize(value);
}

/**
 * Searches portal records for the header global search box. Modules (the nav
 * links) are matched separately by PanelLayout; this returns record groups
 * for every feature the signed-in role can see, using the same cached reads
 * as the destination pages. Every call is wrapped so one unavailable table
 * never blanks the rest of the results.
 */
export async function searchPortalData(role, rawQuery) {
    const needle = rawQuery.trim().toLowerCase();
    if (needle.length < 2) return [];

    const isAdmin = role === 'admin';
    const isStaff = role === 'staff';
    if (!isAdmin && !isStaff) return [];

    const [applications, ...rest] = await Promise.all([
        safeList(fetchStaffApplications()),
        ...(isAdmin
            ? [
                  safeList(fetchAllProfiles()),
                  safeList(fetchAllAnnouncements()),
                  safeList(fetchGrantPrograms()),
                  safeList(fetchProgramPeriods()),
                  safeList(fetchActivityLogs({ limit: 200 })),
              ]
            : [
                  safeList(fetchDocumentRows()),
                  safeList(fetchBeneficiaries()),
                  safeList(fetchServiceActivities()),
              ]),
    ]);

    const sections = [];

    // Applications are visible to both office roles: staff open the detail
    // page; admins land on User Accounts filtered to the applicant.
    const applicationItems = applications
        .filter((app) =>
            includes(
                needle,
                app.reference_no,
                app.student?.full_name,
                app.student?.email,
                app.student?.student_id_no,
                APPLICATION_STATUS[app.status],
                app.status
            )
        )
        .slice(0, MAX_PER_GROUP)
        .map((app) => {
            const label = studentName(app);
            const statusLabel = APPLICATION_STATUS[app.status] ?? humanize(app.status);
            if (isStaff) {
                return {
                    id: `application-${app.id}`,
                    group: 'Applications',
                    icon: 'clipboard',
                    label,
                    sublabel: `${app.reference_no ?? 'No reference'} · ${statusLabel}`,
                    to: `/staff/applications/${app.id}`,
                };
            }
            return {
                id: `application-${app.id}`,
                group: 'Applications',
                icon: 'clipboard',
                label,
                sublabel: `Application · ${app.reference_no ?? '—'} · ${statusLabel}`,
                to: '/admin/users',
                state: { search: app.student?.full_name ?? '' },
            };
        });
    sections.push({ group: 'Applications', items: applicationItems });

    if (isAdmin) {
        const [profiles, announcements, programs, periods, logs] = rest;

        sections.push({
            group: 'User Accounts',
            items: profiles
                .filter((person) =>
                    includes(needle, person.full_name, person.email, person.student_id_no, humanize(person.role))
                )
                .slice(0, MAX_PER_GROUP)
                .map((person) => ({
                    id: `user-${person.id}`,
                    group: 'User Accounts',
                    icon: 'users',
                    label: person.full_name || person.email || 'Account',
                    sublabel: [
                        humanize(person.role),
                        person.student_id_no,
                        person.email,
                        person.is_archived ? 'Archived' : null,
                    ]
                        .filter(Boolean)
                        .join(' · '),
                    to: '/admin/users',
                    state: { search: person.full_name || person.email || '' },
                })),
        });

        sections.push({
            group: 'Announcements',
            items: announcements
                .filter((item) => includes(needle, item.title, item.body, item.category))
                .slice(0, MAX_PER_GROUP)
                .map((item) => ({
                    id: `announcement-${item.id}`,
                    group: 'Announcements',
                    icon: 'megaphone',
                    label: item.title || 'Announcement',
                    sublabel: `${item.is_published ? 'Published' : 'Draft'}${item.is_archived ? ' · Archived' : ''} · ${formatDate(item.published_at ?? item.created_at)}`,
                    to: '/admin/announcements',
                    state: { search: item.title || '' },
                })),
        });

        const grantItems = [];
        programs.forEach((program) => {
            if (includes(needle, program.name, program.code, program.level, program.description)) {
                grantItems.push({
                    id: `program-${program.id}`,
                    group: 'Grant Configuration',
                    icon: 'money',
                    label: program.name || program.code || 'Grant program',
                    sublabel: `${humanize(program.level)} grant program${program.is_active === false ? ' · Inactive' : ''}`,
                    to: '/admin/grants',
                });
                return;
            }
            const level = (program.levels ?? []).find((entry) =>
                includes(needle, entry.label, entry.code, entry.level)
            );
            if (level) {
                grantItems.push({
                    id: `grant-level-${level.id}`,
                    group: 'Grant Configuration',
                    icon: 'money',
                    label: level.label || level.code || 'Grant level',
                    sublabel: `${program.name ?? 'Grant program'} · ${formatMoney(level.amount)}`,
                    to: '/admin/grants',
                });
            }
        });
        sections.push({ group: 'Grant Configuration', items: grantItems.slice(0, MAX_PER_GROUP) });

        sections.push({
            group: 'Program Periods',
            items: periods
                .filter((period) => includes(needle, period.academic_year, period.semester, period.status))
                .slice(0, MAX_PER_GROUP)
                .map((period) => ({
                    id: `period-${period.id}`,
                    group: 'Program Periods',
                    icon: 'calendar',
                    label: `AY ${period.academic_year ?? '—'} · ${period.semester ?? '—'}`,
                    sublabel: `Program period · ${humanize(period.status || 'draft')}`,
                    to: '/admin/periods',
                })),
        });

        sections.push({
            group: 'Activity Logs',
            items: logs
                .filter((entry) =>
                    includes(needle, entry.description, entry.user_name, entry.action, entry.category)
                )
                .slice(0, MAX_PER_GROUP)
                .map((entry) => ({
                    id: `log-${entry.id}`,
                    group: 'Activity Logs',
                    icon: 'chart',
                    label: snippet(entry.description) || entry.action || 'Activity entry',
                    sublabel: `${entry.action ?? entry.category ?? 'Activity'} · ${formatDateTime(entry.created_at)}`,
                    to: '/admin/activity-logs',
                    state: { search: rawQuery.trim() },
                })),
        });
    } else {
        const [documents, beneficiaries, activities] = rest;
        const applicationById = new Map(applications.map((app) => [app.id, app]));

        sections.push({
            group: 'Documents',
            items: documents
                .map((doc) => {
                    const app = applicationById.get(doc.application_id);
                    return {
                        doc,
                        app,
                        label: documentLabel(doc.document_type, app?.application_type === 'renewal'),
                    };
                })
                .filter(({ doc, app, label }) =>
                    includes(needle, label, studentName(app), app?.reference_no, doc.document_status)
                )
                .slice(0, MAX_PER_GROUP)
                .map(({ doc, app, label }) => ({
                    id: `document-${doc.id}`,
                    group: 'Documents',
                    icon: 'shield',
                    label: `${label} — ${studentName(app)}`,
                    sublabel: `Document · ${humanize(doc.document_status || 'pending')} · ${app?.reference_no ?? '—'}`,
                    to: '/staff/documents',
                    state: { search: app?.reference_no || app?.student?.full_name || '' },
                })),
        });

        sections.push({
            group: 'Beneficiaries',
            items: beneficiaries
                .filter((row) =>
                    includes(
                        needle,
                        row.student?.full_name,
                        row.student?.student_id_no,
                        row.application?.reference_no,
                        row.remarks,
                        row.level,
                        row.status
                    )
                )
                .slice(0, MAX_PER_GROUP)
                .map((row) => ({
                    id: `beneficiary-${row.id}`,
                    group: 'Beneficiaries',
                    icon: 'users',
                    label: row.student?.full_name || 'Beneficiary',
                    sublabel: `Beneficiary · ${row.level === 'shs' ? 'SHS' : humanize(row.level || 'college')} · ${humanize(row.status || 'active')}`,
                    to: '/staff/beneficiaries',
                    state: { search: row.student?.full_name || row.student?.student_id_no || '' },
                })),
        });

        sections.push({
            group: 'Service Activities',
            items: activities
                .filter((activity) =>
                    includes(
                        needle,
                        activity.title,
                        activity.location,
                        activity.description,
                        obligationLabel(activity.obligation_type),
                        activity.status
                    )
                )
                .slice(0, MAX_PER_GROUP)
                .map((activity) => ({
                    id: `service-${activity.id}`,
                    group: 'Service Activities',
                    icon: 'heart',
                    label: activity.title || 'Service activity',
                    sublabel: `Service activity · ${activity.location ? `${activity.location} · ` : ''}${humanize(activity.status || 'planned')}`,
                    to: '/staff/service',
                    state: { search: activity.title || '' },
                })),
        });
    }

    return sections.filter((section) => section.items.length > 0);
}
