export function Field({ label, htmlFor, hint, error, required, children, className = '' }) {
    return (
        <label htmlFor={htmlFor} className={`block ${className}`}>
            {label && (
                <span className="mb-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-[12px] font-bold text-slate-600">
                        {label}
                        {required && <span className="ml-0.5 text-red-500">*</span>}
                    </span>
                    {hint && <span className="text-[11px] font-normal text-slate-400">{hint}</span>}
                </span>
            )}
            {children}
            {error && <span className="mt-1 block text-[11px] font-semibold text-red-600">{error}</span>}
        </label>
    );
}

const baseInput =
    'block w-full rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm transition-colors placeholder:text-slate-400 focus:border-[#0E254B] focus:ring-[#0E254B]/20 disabled:bg-slate-50 disabled:text-slate-400';

export function TextInput({ className = '', ...props }) {
    return <input {...props} className={`${baseInput} ${className}`} />;
}

export function Select({ className = '', children, ...props }) {
    return (
        <select {...props} className={`${baseInput} ${className}`}>
            {children}
        </select>
    );
}

export function Textarea({ className = '', rows = 4, ...props }) {
    return <textarea rows={rows} {...props} className={`${baseInput} ${className}`} />;
}

/** Inline loading spinner for buttons and busy submit states. */
export function Spinner({ className = 'h-4 w-4', label = 'Loading' }) {
    return (
        <span role="status" aria-label={label} className="inline-flex shrink-0">
            <svg className={`${className} animate-spin motion-reduce:animate-none`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" className="opacity-25" />
                <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
        </span>
    );
}

export function PrimaryButton({ className = '', children, busy = false, ...props }) {
    return (
        <button
            {...props}
            disabled={props.disabled || busy}
            className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#0E254B] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#143D73] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        >
            {busy && <Spinner className="h-4 w-4" />}
            {children}
        </button>
    );
}

export function SecondaryButton({ className = '', children, ...props }) {
    return (
        <button
            {...props}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        >
            {children}
        </button>
    );
}

export function FormError({ children }) {
    if (!children) return null;
    return (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
            <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 3.75h.008v.008H12v-.008ZM21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
            <span className="leading-relaxed">{children}</span>
        </div>
    );
}

export function SuccessNote({ children }) {
    if (!children) return null;
    return (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-700">
            <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
            </svg>
            <span className="leading-relaxed">{children}</span>
        </div>
    );
}
