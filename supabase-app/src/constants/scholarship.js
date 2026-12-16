// Shared scholarship constants for the NEAP portal.

export const DOCUMENTS = [
    { key: 'application_form', label: 'Accomplished Application Form (with passport photo)' },
    { key: 'affidavit', label: 'Affidavit of Undertaking' },
    { key: 'photo', label: 'Passport-size ID picture (2x2, white background)' },
    { key: 'birth_certificate', label: 'Copy of PSA/LCR Birth Certificate' },
    { key: 'residency_cert', label: 'Recent Certificate of Residency (issued by Punong Barangay)' },
    { key: 'parent_id', label: "Parent's/Guardian's Government-Issued ID (front, back, and selfie with the ID)" },
    { key: 'guardian_selfie', label: 'Guardian ID Selfie (step 3 of the guardian ID)' },
    { key: 'enrollment_cert', label: 'Certificate of Enrollment' },
    { key: 'good_moral', label: 'Certificate of Good Moral Character' },
    { key: 'transcript', label: 'Copy of Recent Transcript of Records or Grades' },
    { key: 'landbank', label: 'LandBank Account Screenshot (college requirement)' },
];

export const RENEWAL_DOCUMENTS = [
    { key: 'application_form', label: 'Accomplished NEAP Renewal Form' },
    { key: 'enrollment_cert', label: 'Certificate of Enrollment (current semester)' },
    { key: 'good_moral', label: 'Certificate of Good Moral Character' },
    { key: 'transcript', label: 'Copy of Grades for the latest semester' },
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
    { key: 'school_cleanup', label: 'School/Community Clean-up' },
    { key: 'coastal_cleanup', label: 'Coastal Clean-up' },
    { key: 'tree_planting', label: 'Tree Planting' },
];

export const SERVICE_LABELS = SERVICE_OBLIGATIONS.reduce((map, item) => {
    map[item.key] = item.label;
    return map;
}, {});

export const APPLICATION_STEPS = [
    'Personal Information',
    'Educational Background',
    'Family & Financial Background',
    'Documentary Requirements',
    "Applicant's Declaration",
    'Review & Submit Application',
];

// Documents captured online for each application type. application_form and
// affidavit stay physical (filled from the official PDF templates).
export const ONLINE_REQUIREMENTS = {
    birth_certificate: {
        label: 'PSA/LCR Birth Certificate',
        description: 'Copy of your PSA or Local Civil Registrar birth certificate.',
        instructions: 'Capture the complete certificate with all four corners visible, including your full name and birth information.',
    },
    residency_cert: {
        label: 'Certificate of Residency',
        description: 'Recent certificate issued by the Punong Barangay.',
        instructions: 'Must be recently issued. Your name, address, issuing barangay and issue date must be visible.',
    },
    enrollment_cert: {
        label: 'Certificate of Enrollment',
        description: 'Proof that you are currently enrolled.',
        instructions: 'Your name, school, course or grade level and academic period must be readable.',
    },
    good_moral: {
        label: 'Certificate of Good Moral Character',
        description: 'Certificate issued by your school.',
        instructions: 'Your name, school and issuing authority must be visible.',
    },
    transcript: {
        label: 'Transcript of Records / Grades',
        description: 'Recent academic records — required for renewals.',
        instructions: 'Use the most recent records. Your name, school, period and grades must be readable.',
    },
    parent_id: {
        label: "Parent's/Guardian's Government-Issued ID",
        description: "Front and back of the ID, then a selfie of your parent or guardian holding the same ID — three steps in one flow.",
        instructions: 'Select the ID type first, then use a real, unexpired card (Philippine National ID/PhilSys, passport, driver\'s license, UMID, SSS/GSIS, PhilHealth, PRC, voter\'s, postal or senior citizen ID). Step 1: capture the front. Step 2: capture the back. Step 3: take a selfie of your parent or guardian holding the front of the ID beside their face.',
        sides: 2,
    },
    guardian_selfie: {
        label: 'Guardian ID Selfie (step 3)',
        description: 'Step 3 of the guardian ID: your parent or guardian holding the same valid ID beside their face.',
        instructions: 'Have your parent or guardian hold the front of the valid ID beside their face. Both the face and the ID details must be readable in the photo.',
        skipScreening: true,
    },
    landbank: {
        label: 'LandBank Account Screenshot',
        description: 'Screenshot of your LandBank account showing your account name and number — required for college applicants.',
        instructions: 'Open your LandBank app or online banking and take a clear screenshot showing your account name and account number. Upload the image from your gallery.',
        via: 'gallery',
    },
};

export function onlineKeysFor(isRenewal) {
    return isRenewal
        ? ['birth_certificate', 'residency_cert', 'enrollment_cert', 'good_moral', 'transcript']
        : ['birth_certificate', 'residency_cert', 'enrollment_cert', 'good_moral', 'parent_id', 'guardian_selfie', 'landbank'];
}

// Accepted government IDs for the parent/guardian requirement. The student
// picks one before capturing; the automatic screening and NEAP Staff use it.
export const GOVERNMENT_ID_TYPES = [
    { key: 'philsys', label: 'Philippine National ID (PhilSys)' },
    { key: 'passport', label: 'Philippine Passport' },
    { key: 'drivers_license', label: "Driver's License" },
    { key: 'umid', label: 'UMID' },
    { key: 'sss_gsis', label: 'SSS / GSIS ID' },
    { key: 'philhealth', label: 'PhilHealth ID' },
    { key: 'prc', label: 'PRC ID' },
    { key: 'voters_id', label: "Voter's ID" },
    { key: 'postal_id', label: 'Postal ID' },
    { key: 'senior_citizen', label: 'Senior Citizen ID' },
    { key: 'pwd', label: 'PWD ID' },
    { key: 'barangay_city', label: 'Barangay / City ID' },
];

export const GOVERNMENT_ID_LABELS = GOVERNMENT_ID_TYPES.reduce((map, item) => {
    map[item.key] = item.label;
    return map;
}, {});

export function governmentIdLabel(key) {
    return GOVERNMENT_ID_LABELS[key] ?? key;
}

export const PHYSICAL_REQUIREMENTS = [
    { key: 'application_form', label: 'Accomplished Application Form (distributed by NEAP Staff)' },
    { key: 'affidavit', label: 'Affidavit of Undertaking (distributed by NEAP Staff)' },
    { key: 'photo', label: 'Passport-size ID picture (2x2, white background)' },
];
