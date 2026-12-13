import { visionMessages, VISION_STATUS_META } from '@/lib/documentVision';
import { governmentIdLabel } from '@/constants/scholarship';
import { StatusChip } from './ui';

const TONES = {
    accepted: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    review_required: 'border-amber-200 bg-amber-50 text-amber-800',
    rejected: 'border-red-200 bg-red-50 text-red-800',
    unavailable: 'border-slate-200 bg-slate-50 text-slate-600',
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
 * Shows what the automatic Gemini screening reported for a capture.
 * The result is advisory — staff verification is always still required.
 */
export default function DocumentScreening({ vision, compact = false, emptyLabel = '', className = '' }) {
    if (!vision?.status) {
        return emptyLabel ? (
            <p className={`rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-500 ${className}`}>
                {emptyLabel}
            </p>
        ) : null;
    }

    const tone = TONES[vision.status] ?? TONES.unavailable;
    const meta = VISION_STATUS_META[vision.status] ?? VISION_STATUS_META.unavailable;
    const lines = visionMessages(vision);
    const confidence = Number.isFinite(vision.confidence) ? `${Math.round(vision.confidence * 100)}% confidence` : null;
    const provider = vision.source === 'gemini' ? (vision.model ?? 'Gemini') : vision.source === 'duplicate' ? 'Duplicate hash match' : null;

    return (
        <div className={`rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed ${tone} ${className}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusChip label={meta.label} cls={meta.cls} />
                {!compact && (confidence || provider) && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                        {[provider, confidence].filter(Boolean).join(' · ')}
                    </span>
                )}
            </div>
            {lines.length > 0 ? (
                <div className="mt-1.5 space-y-0.5">
                    {lines.map((line) => <p key={line}>• {line}</p>)}
                </div>
            ) : (
                vision.summary && <p className="mt-1.5">{vision.summary}</p>
            )}
            {vision.declared_id_type && (
                <p className="mt-1 text-[11px] opacity-80">Declared ID type: {governmentIdLabel(vision.declared_id_type)}</p>
            )}
            {vision.checks?.id_type && (
                <p className="mt-1 text-[11px] opacity-80">Detected ID type: {vision.checks.id_type}</p>
            )}
            <p className="mt-1.5 text-[10.5px] opacity-70">Automatic check only — NEAP Staff still verify every document.</p>
        </div>
    );
}
