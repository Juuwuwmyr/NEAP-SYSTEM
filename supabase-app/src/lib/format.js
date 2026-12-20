export function formatDate(value, options) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString('en-PH', options ?? { year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatDateTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString('en-PH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

export function formatRelativeTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    const seconds = Math.round((Date.now() - date.getTime()) / 1000);
    if (seconds < 60) return 'Just now';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
    const days = Math.round(hours / 24);
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    return formatDate(value, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatMoney(value) {
    const number = Number(value ?? 0);
    if (Number.isNaN(number)) return '—';
    return number.toLocaleString('en-PH', { style: 'currency', currency: 'PHP' });
}

export function initialsOf(name) {
    if (!name) return 'ST';
    return name
        .split(' ')
        .filter(Boolean)
        .map((word) => word[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();
}

// Stored audit descriptions are written by the server; a few older entries
// embed internal category tokens (e.g. "Retention policy for activity_logs
// updated."). Swap those tokens for office wording before display.
const DESCRIPTION_TOKEN_LABELS = {
    document_versions: 'document version history',
    verification_metadata: 'verification records',
    capture_sessions: 'capture session records',
    screening_assessments: 'automated screening results',
    application_records: 'application records',
    activity_logs: 'activity logs',
    notifications: 'notifications',
    documents: 'scholarship documents',
    settings: 'settings',
};

export function plainDescription(value) {
    const text = String(value ?? '');
    let out = text;
    Object.keys(DESCRIPTION_TOKEN_LABELS).forEach((token) => {
        out = out.split(token).join(DESCRIPTION_TOKEN_LABELS[token]);
    });
    return out;
}

export function humanize(value) {
    if (!value) return '—';
    return String(value)
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export const APPLICATION_STATUS = {
    draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    submitted: { label: 'Submitted', cls: 'bg-blue-50 text-blue-700 ring-blue-200' },
    under_review: { label: 'Under review', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    waitlisted: { label: 'Waitlisted', cls: 'bg-violet-50 text-violet-700 ring-violet-200' },
    rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700 ring-red-200' },
    incomplete: { label: 'Incomplete', cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
};

export const DOCUMENT_STATUS = {
    submitted: { label: 'Pending verification', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    under_verification: { label: 'Under verification', cls: 'bg-blue-50 text-blue-700 ring-blue-200' },
    verified: { label: 'Verified', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    for_correction: { label: 'For correction', cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
    rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

export const ELIGIBILITY_STATUS = {
    pending: { label: 'Pending review', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    eligible: { label: 'Eligible', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    ineligible: { label: 'Ineligible', cls: 'bg-red-50 text-red-700 ring-red-200' },
};
