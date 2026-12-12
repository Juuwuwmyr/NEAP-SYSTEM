import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Fill the official NEAP templates stored in /public/pdf with the
 * student's application data. The templates are never recreated —
 * values are overlaid on the existing PDF pages.
 */

const TEMPLATES = {
    neap: '/pdf/NEAP-APPLICATION-FORM.pdf',
    affidavit: '/pdf/Affidavit-of-undertaking.NEAP.revised.pdf',
};

const INK = rgb(0.04, 0.09, 0.2);

const SERVICE_LABELS = {
    school_cleanup: 'School/Community Clean-up drive',
    coastal_cleanup: 'Coastal Clean-up drive',
    tree_planting: 'Tree Planting Activity',
};

const CHECKBOX_Y = {
    application_form: 650,
    affidavit: 631,
    birth_certificate: 620,
    residency_cert: 608,
    parent_id: 589,
    enrollment_cert: 561,
    good_moral: 550,
    transcript: 530,
};

const CHAR_MAP = {
    '\u20b1': 'PHP ',
    '\u2014': '-',
    '\u2013': '-',
    '\u2019': "'",
    '\u2018': "'",
    '\u201c': '"',
    '\u201d': '"',
    '\u2022': '-',
    '\u2713': 'X',
    '\u2714': 'X',
    '\u00a0': ' ',
};

export function sanitize(value) {
    if (value === null || value === undefined) return '';
    const mapped = String(value).replace(/[\u20b1\u2014\u2013\u2019\u2018\u201c\u201d\u2022\u2713\u2714\u00a0]/g, (c) => CHAR_MAP[c] ?? '');
    return mapped.replace(/[^\t\n\r\x20-\x7e\u00a0-\u00ff]/g, '').trim();
}

function formatDate(value) {
    const d = value ? new Date(value) : new Date();
    if (Number.isNaN(d.getTime())) return sanitize(value);
    return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function formatShortDate(value) {
    const d = value ? new Date(value) : null;
    if (!d || Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Strip trailing zero decimals stored as "151.00" → "151".
function trimDecimal(value) {
    const text = sanitize(value);
    if (!text) return text;
    return text.replace(/\.0+$/, '');
}

function fitText(font, text, size, maxWidth, minSize = 5.5) {
    let value = sanitize(text);
    if (!value) return null;

    let fontSize = size;
    if (maxWidth) {
        while (fontSize > minSize && font.widthOfTextAtSize(value, fontSize) > maxWidth) {
            fontSize -= 0.25;
        }
        if (font.widthOfTextAtSize(value, fontSize) > maxWidth) {
            while (value.length > 1 && font.widthOfTextAtSize(value + '...', fontSize) > maxWidth) {
                value = value.slice(0, -1);
            }
            value = value.trimEnd() + '...';
        }
    }
    return { value, fontSize };
}

function draw(page, font, text, x, y, { size = 9, maxWidth, minSize = 5.5, color = INK } = {}) {
    const fitted = fitText(font, text, size, maxWidth, minSize);
    if (!fitted) return;
    page.drawText(fitted.value, { x, y, size: fitted.fontSize, font, color });
}

function mark(page, font, x, y, color = INK) {
    page.drawText('X', { x, y, size: 7.5, font, color });
}

function joinParts(parts, separator = ' ') {
    return parts.filter((p) => p !== null && p !== undefined && String(p).trim() !== '').join(separator);
}

function fullNameOf(profile) {
    return joinParts([profile?.given_name, profile?.middle_name, profile?.last_name]);
}

function addressParts(profile) {
    return [
        profile?.house_no,
        profile?.street_sitio,
        profile?.barangay,
        profile?.municipality,
        profile?.province,
    ].map((p) => sanitize(p));
}

function wrap(text, font, size, maxWidth) {
    const paragraphs = sanitize(text).split(/\r?\n/);
    const lines = [];
    for (const paragraph of paragraphs) {
        const words = paragraph.split(/\s+/).filter(Boolean);
        if (words.length === 0) {
            lines.push('');
            continue;
        }
        let line = '';
        for (const word of words) {
            const candidate = line ? `${line} ${word}` : word;
            if (font.widthOfTextAtSize(candidate, size) > maxWidth && line) {
                lines.push(line);
                line = word;
            } else {
                line = candidate;
            }
        }
        if (line) lines.push(line);
    }
    return lines;
}

async function loadTemplate(url) {
    const response = await fetch(url, { cache: 'force-cache' });
    if (!response.ok) throw new Error(`Unable to load PDF template: ${url}`);
    return new Uint8Array(await response.arrayBuffer());
}

export async function fillNeapForm(bytes, data) {
    const { profile = {}, education = {}, family = {}, guardian = {}, application = {} } = data ?? {};
    const doc = await PDFDocument.load(bytes);
    const page = doc.getPages()[0];
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);

    const name = fullNameOf(profile);
    const [house, street, barangay, municipality, province] = addressParts(profile);
    const address = joinParts(addressParts(profile), ', ');

    // ── Personal information ─────────────────────────────────────────────
    // Ruled-line baselines on the template: name 791.5, address 772,
    // birthday row 750.25, POB row 739, email row 727, etc. Each value is
    // drawn ~4.5pt above its line so it sits in the blank, not on it.
    draw(page, font, profile.last_name, 84, 796.5, { size: 8.5, maxWidth: 105 });
    draw(page, font, profile.given_name, 201, 796.2, { size: 8.5, maxWidth: 135 });
    draw(page, font, profile.middle_name, 347, 796.2, { size: 8.5, maxWidth: 100 });

    draw(page, font, house, 101, 776.5, { size: 7, maxWidth: 45 });
    draw(page, font, street, 151, 776.5, { size: 7, maxWidth: 51 });
    draw(page, font, barangay, 207, 776.5, { size: 7, maxWidth: 66 });
    draw(page, font, municipality, 279, 776.5, { size: 7, maxWidth: 57 });
    draw(page, font, province, 342, 776.5, { size: 7, maxWidth: 112 });

    draw(page, font, formatShortDate(profile.birthday), 72, 754.75, { size: 8, maxWidth: 50 });
    draw(page, font, profile.age, 152, 754.75, { size: 8, maxWidth: 24 });
    draw(page, font, profile.civil_status, 250, 754.75, { size: 8, maxWidth: 28 });
    draw(page, font, profile.contact_no, 349, 754.75, { size: 8, maxWidth: 76 });

    draw(page, font, profile.place_of_birth, 96, 743.5, { size: 8, maxWidth: 108 });
    draw(page, font, trimDecimal(profile.height), 249, 743.5, { size: 8, maxWidth: 72 });
    draw(page, font, trimDecimal(profile.weight), 368, 743.5, { size: 8, maxWidth: 45 });

    draw(page, font, profile.email_address, 112, 731.5, { size: 8, maxWidth: 94 });
    draw(page, font, profile.special_skills, 282, 731.5, { size: 8, maxWidth: 152 });

    // ── Educational background ───────────────────────────────────────────
    draw(page, font, education.school_name, 195, 703, { size: 8, maxWidth: 92 });
    draw(page, font, education.year_level, 398, 703, { size: 8, maxWidth: 55 });

    // Checkbox centers of "( ) Public   ( ) Private" on the School Type line.
    if (String(education.school_type ?? '').toLowerCase().startsWith('priv')) {
        mark(page, bold, 129.5, 681.5);
    } else if (education.school_type) {
        mark(page, bold, 87.5, 681.5);
    }

    draw(page, font, education.course_major, 290, 684.5, { size: 8, maxWidth: 148 });
    draw(page, font, education.academic_standing, 165, 667.25, { size: 8, maxWidth: 255 });

    // ── Essay & service obligation ───────────────────────────────────────
    draw(page, font, application.service_obligation_willing ? 'Yes' : (application.service_obligation_willing === false ? 'No' : ''), 405, 585.5, { size: 8, maxWidth: 30 });
    if (application.service_obligation_choice) {
        draw(page, font, SERVICE_LABELS[application.service_obligation_choice] ?? application.service_obligation_choice, 30, 573.4, { size: 7.5, maxWidth: 405, minSize: 6 });
    }

    // ── Parent's / Guardian's Information box ────────────────────────────
    draw(page, font, guardian.name, 32, 509.25, { size: 8, maxWidth: 126 });
    draw(page, font, guardian.relationship, 170, 509.25, { size: 8, maxWidth: 82 });
    draw(page, font, guardian.occupation, 261, 509.25, { size: 8, maxWidth: 96 });
    draw(page, font, guardian.signature || guardian.name, 367, 509.25, { size: 8, maxWidth: 70 });
    draw(page, font, guardian.contact_no, 101, 478, { size: 8, maxWidth: 134 });
    draw(page, font, guardian.address, 305, 478, { size: 8, maxWidth: 134 });

    // ── Family background ────────────────────────────────────────────────
    draw(page, font, family.father_name, 100, 448, { size: 8, maxWidth: 132 });
    draw(page, font, family.father_occupation, 295, 448, { size: 8, maxWidth: 145 });
    draw(page, font, family.mother_name, 100, 431, { size: 8, maxWidth: 132 });
    draw(page, font, family.mother_occupation, 295, 431, { size: 8, maxWidth: 145 });

    draw(page, font, family.contact_numbers, 125, 413.5, { size: 8, maxWidth: 100 });
    draw(page, font, family.address ?? address, 281, 413.5, { size: 8, maxWidth: 158 });
    draw(page, font, family.household_annual_income
        ? `Php ${Number(family.household_annual_income).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
        : '', 150, 396.5, { size: 8, maxWidth: 190 });

    const siblings = Array.isArray(family.siblings) ? family.siblings.slice(0, 4) : [];
    const siblingRows = [378, 360.75, 343.5, 326.25];
    siblings.forEach((sibling, index) => {
        const y = siblingRows[index];
        draw(page, font, sibling?.name, 80, y, { size: 7.5, maxWidth: 136 });
        draw(page, font, sibling?.age, 259, y, { size: 7.5, maxWidth: 26 });
        draw(page, font, sibling?.grade_school ?? sibling?.occupation, 360, y, { size: 7.5, maxWidth: 132 });
    });

    // ── Applicant's declaration ──────────────────────────────────────────
    draw(page, font, application.declaration_name || name, 190, 220.5, { size: 9, maxWidth: 155 });
    draw(page, font, formatDate(application.declaration_signed_at || application.submitted_at), 405, 220.5, { size: 8, maxWidth: 142 });

    // ── Documentary requirements checklist ───────────────────────────────
    const uploaded = new Set(
        (application.documents ?? []).map((d) => d.document_type ?? d.type ?? d.label).filter(Boolean),
    );
    // Each template checkbox is a 9pt "[ ]" starting at x = 465.8.
    Object.entries(CHECKBOX_Y).forEach(([key, y]) => {
        if (uploaded.has(key)) {
            page.drawText('X', { x: 469.2, y: y + 0.3, size: 5, font: bold, color: INK });
        }
    });

    // ── Essay continuation page ──────────────────────────────────────────
    if (sanitize(application.essay)) {
        const essayPage = doc.addPage([612, 936]);
        const margin = 36;
        const maxWidth = 612 - margin * 2;
        let y = 860;

        essayPage.drawText('NAUJAN EDUCATIONAL ASSISTANCE PROGRAM (NEAP)', {
            x: margin, y: 890, size: 8, font: bold, color: INK,
        });
        essayPage.drawText('Essay / Statement of Purpose', {
            x: margin, y: 872, size: 14, font: bold, color: INK,
        });
        essayPage.drawText(sanitize(`Applicant: ${name}`), {
            x: margin, y: 854, size: 9, font, color: INK,
        });
        if (application.reference_no) {
            essayPage.drawText(sanitize(`Reference No.: ${application.reference_no}`), {
                x: margin, y: 842, size: 9, font, color: INK,
            });
        }
        essayPage.drawLine({
            start: { x: margin, y: 830 }, end: { x: 612 - margin, y: 830 },
            thickness: 0.7, color: INK,
        });

        y = 810;
        for (const line of wrap(application.essay, font, 10, maxWidth)) {
            if (y < 80) break;
            if (line) {
                essayPage.drawText(line, { x: margin, y, size: 10, font, color: INK, lineHeight: 14 });
            }
            y -= 14;
        }

        if (application.service_obligation_choice) {
            const label = SERVICE_LABELS[application.service_obligation_choice] ?? application.service_obligation_choice;
            essayPage.drawText(sanitize(`Service obligation: ${label}`), {
                x: margin, y: Math.max(y - 20, 60), size: 9, font, color: INK,
            });
        }
    }

    return doc.save();
}

export async function fillAffidavit(bytes, data) {
    const { profile = {}, education = {}, application = {} } = data ?? {};
    const doc = await PDFDocument.load(bytes);
    const page = doc.getPages()[0];
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);

    const name = fullNameOf(profile);
    const residence = joinParts([profile.house_no, profile.street_sitio, profile.barangay], ', ');

    draw(page, font, name, 46, 761.5, { size: 9, maxWidth: 155 });
    draw(page, font, profile.age, 216, 761.5, { size: 8.5, maxWidth: 36 });
    draw(page, font, profile.civil_status, 320, 761.5, { size: 8, maxWidth: 46 });
    draw(page, font, residence, 488, 761.5, { size: 6.5, maxWidth: 88, minSize: 5 });

    draw(page, font, education.course_major, 131, 711.5, { size: 7.5, maxWidth: 158, minSize: 5.5 });
    draw(page, font, education.school_name, 312, 711.5, { size: 7.5, maxWidth: 145, minSize: 5.5 });

    const choice = application.service_obligation_choice;
    if (choice === 'school_cleanup') mark(page, bold, 100, 365);
    if (choice === 'coastal_cleanup') mark(page, bold, 100, 351);
    if (choice === 'tree_planting') mark(page, bold, 100, 338);

    draw(page, font, application.declaration_name || name, 366, 228.5, { size: 9.5, maxWidth: 188 });

    return doc.save();
}

export async function buildNeapFormPdf(data) {
    return fillNeapForm(await loadTemplate(TEMPLATES.neap), data);
}

export async function buildAffidavitPdf(data) {
    return fillAffidavit(await loadTemplate(TEMPLATES.affidavit), data);
}
