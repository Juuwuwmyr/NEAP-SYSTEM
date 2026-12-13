export default function PageSkeleton({ rows = 3 }) {
    return (
        <div className="space-y-4" aria-busy="true" aria-label="Loading">
            <div className="h-24 animate-pulse rounded-2xl bg-slate-200/70" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                    <div key={index} className="h-20 animate-pulse rounded-2xl bg-slate-200/70" />
                ))}
            </div>
            <div className="space-y-3">
                {Array.from({ length: rows }).map((_, index) => (
                    <div key={index} className="h-28 animate-pulse rounded-2xl bg-slate-200/70" />
                ))}
            </div>
        </div>
    );
}
