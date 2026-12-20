const BENEFIT_LEVELS = new Set(['college', 'shs']);

function normalizeLevel(level) {
    const value = String(level ?? 'college').trim().toLowerCase();
    return BENEFIT_LEVELS.has(value) ? value : 'college';
}

function amountOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
}

function normalizePeriodText(value) {
    return String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/[–—]/g, '-')
        .replace(/\s+/g, ' ');
}

function sortedActiveLevels(program) {
    return [...(program?.levels ?? [])]
        .filter((level) => level.is_active !== false)
        .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || (Number(a.id) || 0) - (Number(b.id) || 0));
}

function periodMatchesSettings(period, settings) {
    if (!period || !settings) return false;
    const year = normalizePeriodText(settings.academic_year);
    const semester = normalizePeriodText(settings.semester);
    const periodYear = normalizePeriodText(period.academic_year);
    const periodSemester = normalizePeriodText(period.semester);
    if (!year || periodYear !== year) return false;
    return !semester || periodSemester === semester;
}

function emptyBenefit(level, extra = {}) {
    return {
        amount: null,
        currency: 'PHP',
        label: null,
        programName: null,
        academicYear: extra.academicYear ?? null,
        semester: extra.semester ?? null,
        periodId: extra.periodId ?? null,
        level,
        source: 'grant',
        configured: false,
    };
}

/** Normalize the safe public RPC payload without exposing configuration records. */
export function normalizeScholarshipBenefit(payload, requestedLevel = 'college') {
    const level = normalizeLevel(payload?.level || requestedLevel);
    const amount = amountOrNull(payload?.amount);
    return {
        amount,
        currency: String(payload?.currency ?? 'PHP').trim().toUpperCase() || 'PHP',
        label: payload?.label ?? null,
        programName: payload?.program_name ?? null,
        academicYear: payload?.academic_year ?? null,
        semester: payload?.semester ?? null,
        periodId: payload?.period_id ?? null,
        level,
        source: 'grant',
        configured: amount !== null,
    };
}

/**
 * Resolve the applicable benefit from period → program → first active level.
 * The legacy setting is used only when grant configuration is not available
 * yet, so older installations keep working without a second editable source.
 */
export function resolveScholarshipBenefit({
    settings = {},
    periods = [],
    programs = [],
    periodId = null,
    level = 'college',
} = {}) {
    const normalizedLevel = normalizeLevel(level);
    const periodRows = Array.isArray(periods) ? periods : [];
    const programRows = Array.isArray(programs) ? programs : [];

    let period = null;
    if (periodId !== null && periodId !== undefined && periodId !== '') {
        period = periodRows.find((row) => String(row.id) === String(periodId)) ?? null;
    }
    if (!period) {
        period = periodRows.find((row) => row.status === 'open')
            ?? periodRows.find((row) => periodMatchesSettings(row, settings))
            ?? periodRows[0]
            ?? null;
    }

    if (period) {
        const periodPrograms = programRows.filter((row) => String(row.period_id) === String(period.id));
        if (periodPrograms.length > 0) {
            const program = periodPrograms.find((row) => row.level === normalizedLevel && row.is_active !== false)
                ?? null;
            const context = {
                academicYear: period.academic_year,
                semester: period.semester,
                periodId: period.id,
            };
            if (!program) return emptyBenefit(normalizedLevel, context);

            const grantLevel = sortedActiveLevels(program)[0] ?? null;
            if (!grantLevel) return emptyBenefit(normalizedLevel, context);

            return {
                amount: amountOrNull(grantLevel.amount),
                currency: String(grantLevel.currency ?? 'PHP').trim().toUpperCase() || 'PHP',
                label: grantLevel.label ?? null,
                programName: program.name ?? null,
                ...context,
                level: normalizedLevel,
                source: 'grant',
                configured: amountOrNull(grantLevel.amount) !== null,
            };
        }
    }

    const legacyValue = normalizedLevel === 'shs' ? settings.shs_benefit : settings.college_benefit;
    const legacyAmount = amountOrNull(legacyValue);
    return {
        amount: legacyAmount,
        currency: 'PHP',
        label: null,
        programName: null,
        academicYear: period?.academic_year ?? settings.academic_year ?? null,
        semester: period?.semester ?? settings.semester ?? null,
        periodId: period?.id ?? null,
        level: normalizedLevel,
        source: 'legacy',
        configured: false,
    };
}

export function formatBenefitAmount(value, currency = 'PHP') {
    const amount = amountOrNull(value);
    if (amount === null) return '—';
    const code = String(currency ?? 'PHP').trim().toUpperCase() || 'PHP';
    try {
        return amount.toLocaleString('en-PH', {
            style: 'currency',
            currency: code,
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    } catch {
        return `${code} ${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
}
