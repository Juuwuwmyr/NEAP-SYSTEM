import { visionMessages, VISION_STATUS_META } from '@/lib/documentVision';
import { governmentIdLabel } from '@/constants/scholarship';

const TONES = {
    accepted: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    review_required: 'border-amber-200 bg-amber-50 text-amber-800',
    rejected: 'border-red-200 bg-red-50 text-red-800',
    unavailable: 'border-slate-200 bg-slate-50 text-slate-600',
};

const PRELIMINARY_SUGGESTIONS = {
    accepted: 'No major capture concerns were noted. Confirm the document details before recording your decision.',
    review_required: 'A closer manual review is suggested. Inspect the capture carefully before recording your decision.',
    rejected: 'Significant capture concerns were noted. Inspect the capture carefully before recording your decision.',
    unavailable: 'Automated assistance was not available for this capture. Review the file manually.',
};

/** Chip props for the automatic screening status of a capture session. */
export function visionChip(vision) {
    return VISION_STATUS_META[vision?.status] ?? VISION_STATUS_META.unavailable;
}

/**
 * Suggested staff verification defaults based on the automatic screening.
 * A value the staff already recorded on the document always wins.
 */
export function screeningDefaults(vision, doc) {
    const status = vision?.status;
    const assessedCamera =
        doc?.camera_security_status && doc.camera_security_status !== 'camera_verification_unavailable'
            ? doc.camera_security_status
            : null;
    const assessedAuthenticity =
        doc?.authenticity_assessment && doc.authenticity_assessment !== 'assessment_unavailable'
            ? doc.authenticity_assessment
            : null;

    const camera =
        assessedCamera ??
        (status === 'rejected' ? 'suspicious' : status === 'review_required' ? 'review_required' : 'secure_capture');

    const suspicious = Boolean(vision?.checks?.ai_generated_suspected || vision?.checks?.edited_suspected) || status === 'rejected';
    const authenticity =
        assessedAuthenticity ??
        (suspicious ? 'possible_manipulation' : status === 'review_required' ? 'review_required' : 'no_significant_indicators');

    return { camera, authenticity };
}

/**
 * "Automated Document Assistance" — a plain-language summary of what the
 * automatic screening noticed on a capture. Presented strictly as a
 * preliminary suggestion: staff review the document and record the final
 * verification decision themselves.
 */
export default function DocumentScreening({ vision, compact = false, emptyLabel = '', className = '' }) {
    if (!vision?.status) {
        return emptyLabel ? (
            <div className={`rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-500 ${className}`}>
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">Automated Document Assistance</p>
                <p className="mt-1">{emptyLabel}</p>
            </div>
        ) : null;
    }

    const tone = TONES[vision.status] ?? TONES.unavailable;
    const issues = visionMessages(vision);
    const possibleType =
        typeof vision.checks?.id_type === 'string' && vision.checks.id_type.trim() ? vision.checks.id_type.trim() : null;
    const declaredType = vision.declared_id_type ? governmentIdLabel(vision.declared_id_type) : null;
    const suggestion = PRELIMINARY_SUGGESTIONS[vision.status] ?? PRELIMINARY_SUGGESTIONS.unavailable;

    return (
        <section className={`rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed ${tone} ${className}`} aria-label="Automated Document Assistance">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider">Automated Document Assistance</h3>
                <span className="rounded-full border border-black/10 bg-white/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                    Preliminary suggestion
                </span>
            </div>

            <p className="mt-1.5 font-medium">{suggestion}</p>

            {(possibleType || declaredType) && (
                <dl className="mt-2 grid gap-1.5 border-t border-black/10 pt-2 text-[11.5px] sm:grid-cols-2">
                    {possibleType && (
                        <div>
                            <dt className="text-[10.5px] font-semibold uppercase tracking-wider opacity-70">Possible document type</dt>
                            <dd className="font-medium">{possibleType}</dd>
                        </div>
                    )}
                    {declaredType && (
                        <div>
                            <dt className="text-[10.5px] font-semibold uppercase tracking-wider opacity-70">Declared ID type</dt>
                            <dd className="font-medium">{declaredType}</dd>
                        </div>
                    )}
                </dl>
            )}

            {issues.length > 0 && (
                <div className="mt-2 border-t border-black/10 pt-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider opacity-70">Detected issues to check</p>
                    <ul className="mt-1 space-y-0.5">
                        {issues.map((line) => (
                            <li key={line}>• {line}</li>
                        ))}
                    </ul>
                </div>
            )}

            <p className="mt-2 text-[10.5px] leading-snug opacity-75">
                {compact
                    ? 'Preliminary only — NEAP staff review every document and record the final decision.'
                    : 'These results are preliminary suggestions only. NEAP staff review the document and record the final verification decision.'}
            </p>
        </section>
    );
}
