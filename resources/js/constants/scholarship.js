// Shared scholarship constants for the student panel.

// Documentary requirements for a first-time (new) application.
export const DOCUMENTS = [
    { key: 'application_form',  label: 'Accomplished Application Form (with passport photo)' },
    { key: 'affidavit',         label: 'Affidavit of Undertaking' },
    { key: 'photo',             label: 'Passport-size ID picture (2x2, white background)' },
    { key: 'birth_certificate', label: 'Copy of PSA/LCR Birth Certificate' },
    { key: 'residency_cert',    label: 'Recent Certificate of Residency (issued by Punong Barangay)' },
    { key: 'parent_id',         label: "Parent's/Guardian's Government ID" },
    { key: 'enrollment_cert',   label: 'Certificate of Enrollment' },
    { key: 'good_moral',        label: 'Certificate of Good Moral Character' },
    { key: 'transcript',        label: 'Copy of Recent Transcript of Records or Grades' },
];

// Updated requirements for semester renewal, based on NEAP policy.
export const RENEWAL_DOCUMENTS = [
    { key: 'application_form', label: 'Accomplished NEAP Renewal Form' },
    { key: 'enrollment_cert',  label: 'Certificate of Enrollment (current semester)' },
    { key: 'good_moral',       label: 'Certificate of Good Moral Character' },
    { key: 'transcript',       label: 'Copy of Grades for the latest semester' },
];

export const DOCUMENT_LABELS = [...DOCUMENTS, ...RENEWAL_DOCUMENTS].reduce((map, doc) => {
    map[doc.key] = map[doc.key] ?? doc.label;
    return map;
}, {});

export function documentLabel(value, isRenewal = false) {
    if (isRenewal) {
        const renewal = RENEWAL_DOCUMENTS.find((doc) => doc.key === value);
        if (renewal) return renewal.label;
    }
    return DOCUMENT_LABELS[value] ?? value;
}

export const SEMESTERS = ['1st Semester', '2nd Semester', 'Summer'];
export const SCHOOL_YEARS = ['2025–2026', '2026–2027', '2027–2028'];

export const SERVICE_OBLIGATIONS = [
    { key: 'school_cleanup',  label: 'School/Community Clean-up' },
    { key: 'coastal_cleanup', label: 'Coastal Clean-up' },
    { key: 'tree_planting',   label: 'Tree Planting' },
];

export const SERVICE_LABELS = SERVICE_OBLIGATIONS.reduce((map, item) => {
    map[item.key] = item.label;
    return map;
}, {});

// The full NEAP application form, in the order the student fills it out.
export const APPLICATION_STEPS = [
    'Personal Information',
    'Educational Background',
    'Family Background',
    'Documentary Requirements',
    "Applicant's Declaration",
    'Review Application / Submit Application',
];
