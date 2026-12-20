/**
 * Higher Education Institutions (HEIs) in Oriental Mindoro — 28 schools
 * (8 public, 20 private) across the province's city and municipalities.
 *
 * Source: CHED list of Higher Education Institutions in Oriental Mindoro
 * (public school directory, retrieved 2026-12-20). Applicants who live in
 * Naujan may study in another Oriental Mindoro town, so the application
 * form suggests the whole province. The list is kept inline so the form
 * works offline; update this file when CHED publishes changes. Applicants
 * can still type a school that is not listed.
 */

export const SCHOOLS = [
    { name: 'Abada College', municipality: 'Pinamalayan', type: 'private' },
    { name: 'ACLC College of Calapan', municipality: 'Calapan City', type: 'private' },
    { name: 'Ark of the Covenant Montessori Chamber of Learning College', municipality: 'Victoria', type: 'private' },
    { name: 'Baco Community College', municipality: 'Baco', type: 'public' },
    { name: 'City College of Calapan', municipality: 'Calapan City', type: 'public' },
    { name: 'Clarendon College', municipality: 'Roxas', type: 'private' },
    { name: 'Colegio de Naujan', municipality: 'Naujan', type: 'public' },
    { name: 'Colegio de Puerto Galera', municipality: 'Puerto Galera', type: 'public' },
    { name: 'Divine Word College of Calapan', municipality: 'Calapan City', type: 'private' },
    { name: 'Eastern Mindoro College', municipality: 'Bongabong', type: 'private' },
    { name: 'EMA EMITS College Philippines', municipality: 'Pinamalayan', type: 'private' },
    { name: 'Grace Mission College', municipality: 'Socorro', type: 'private' },
    { name: 'Innovative College of Science and Technology', municipality: 'Bongabong', type: 'private' },
    { name: 'Institute of Business Science and Medical Arts', municipality: 'Pinamalayan', type: 'private' },
    { name: 'John Paul College', municipality: 'Roxas', type: 'private' },
    { name: 'Luna Goco Colleges - Calapan', municipality: 'Calapan City', type: 'private' },
    { name: 'Mina de Oro Institute of Science and Technology', municipality: 'Victoria', type: 'private' },
    { name: 'Mindoro State University - Bongabong Campus', municipality: 'Bongabong', type: 'public' },
    { name: 'Mindoro State University - Calapan City Campus', municipality: 'Calapan City', type: 'public' },
    { name: 'Mindoro State University - Main Campus', municipality: 'Victoria', type: 'public' },
    { name: 'Paradigm Colleges of Science and Technology', municipality: 'Roxas', type: 'private' },
    { name: 'Pinamalayan Maritime Foundation and Technological College', municipality: 'Pinamalayan', type: 'private' },
    { name: 'Pola Community College', municipality: 'Pola', type: 'public' },
    { name: 'Prince of Peace College', municipality: 'Puerto Galera', type: 'private' },
    { name: 'Saint Augustine Seminary', municipality: 'Calapan City', type: 'private' },
    { name: 'Southwestern College of Maritime, Business and Technology', municipality: 'Gloria', type: 'private' },
    { name: 'Southwestern Institute of Business and Technology', municipality: 'Pinamalayan', type: 'private' },
    { name: 'St. Anthony College - Calapan City', municipality: 'Calapan City', type: 'private' },
];

export const SCHOOL_TYPE_LABELS = { public: 'Public', private: 'Private' };

function normalize(value) {
    return String(value ?? '')
        .toLowerCase()
        .replace(/[.,]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Canonical school entry for a saved/typed name, or null when not listed. */
export function findSchool(value) {
    const key = normalize(value);
    if (!key) return null;
    return SCHOOLS.find((school) => normalize(school.name) === key) ?? null;
}

/**
 * Schools matching a search query (name or municipality). An empty query
 * returns the full list. Name-prefix matches are listed first.
 */
export function searchSchools(query) {
    const text = normalize(query);
    if (!text) return SCHOOLS;
    const tokens = text.split(' ').filter(Boolean);
    const matches = SCHOOLS.filter((school) => {
        const haystack = normalize(`${school.name} ${school.municipality}`);
        return tokens.every((token) => haystack.includes(token));
    });
    if (tokens.length === 1) {
        const [first] = tokens;
        return [
            ...matches.filter((school) => normalize(school.name).startsWith(first)),
            ...matches.filter((school) => !normalize(school.name).startsWith(first)),
        ];
    }
    return matches;
}

/** Display label for a school type value ('public' | 'private'). */
export function schoolTypeLabel(type) {
    const key = String(type ?? '').toLowerCase();
    return SCHOOL_TYPE_LABELS[key] ?? '';
}
