// Skeleton placeholders shown while the next Inertia page is loading.
// Shapes mirror the three panels: stat grids, record lists, detail pages, forms.

function Block({ className = '' }) {
    return <div className={`rounded-lg bg-slate-200/80 ${className}`} />;
}

function Panel({ className = '', children }) {
    return (
        <div className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
            {children}
        </div>
    );
}

function DashboardSkeleton() {
    return (
        <div className="animate-pulse space-y-6">
            <div className="stat-strip grid grid-cols-2 gap-4 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                    <Panel key={i} className="p-5">
                        <div className="flex items-center justify-between">
                            <Block className="h-3 w-20" />
                            <Block className="h-8 w-8 rounded-xl" />
                        </div>
                        <Block className="mt-4 h-7 w-16" />
                        <Block className="mt-2 h-2.5 w-24" />
                    </Panel>
                ))}
            </div>

            <div className="grid gap-6 xl:grid-cols-3">
                <Panel className="xl:col-span-2">
                    <div className="border-b border-slate-100 px-5 py-4">
                        <Block className="h-3.5 w-36" />
                    </div>
                    <div className="divide-y divide-slate-100">
                        {[0, 1, 2, 3, 4].map((i) => (
                            <div key={i} className="flex items-center gap-3 px-5 py-4">
                                <Block className="h-9 w-9 shrink-0 rounded-full" />
                                <div className="min-w-0 flex-1 space-y-2">
                                    <Block className="h-3 w-2/5" />
                                    <Block className="h-2.5 w-1/4" />
                                </div>
                                <Block className="h-6 w-16 rounded-full" />
                            </div>
                        ))}
                    </div>
                </Panel>

                <Panel>
                    <div className="border-b border-slate-100 px-5 py-4">
                        <Block className="h-3.5 w-28" />
                    </div>
                    <div className="space-y-5 p-5">
                        {[0, 1, 2, 3].map((i) => (
                            <div key={i} className="space-y-2">
                                <Block className="h-2.5 w-16" />
                                <Block className="h-8 w-24" />
                            </div>
                        ))}
                    </div>
                </Panel>
            </div>
        </div>
    );
}

function ListSkeleton() {
    return (
        <div className="animate-pulse space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <div className="flex h-10 w-full max-w-md items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
                    <Block className="h-4 w-4 rounded-full" />
                    <Block className="h-2.5 w-32" />
                </div>
                <Block className="h-10 w-28 rounded-xl bg-white" />
            </div>

            <div className="space-y-3">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                    <Panel key={i} className="p-4 sm:p-5">
                        <div className="flex items-start gap-3 sm:gap-4">
                            <Block className="h-10 w-10 shrink-0 rounded-full" />
                            <div className="min-w-0 flex-1 space-y-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Block className="h-3.5 w-2/5 max-w-[220px]" />
                                    <Block className="h-5 w-16 rounded-full" />
                                </div>
                                <Block className="h-2.5 w-3/5 max-w-[320px]" />
                                <Block className="h-2.5 w-2/5 max-w-[240px]" />
                            </div>
                            <Block className="hidden h-8 w-20 rounded-lg sm:block" />
                        </div>
                    </Panel>
                ))}
            </div>
        </div>
    );
}

function DetailSkeleton() {
    return (
        <div className="animate-pulse space-y-6">
            <Panel className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-2.5">
                        <Block className="h-3 w-24" />
                        <Block className="h-5 w-56" />
                        <Block className="h-2.5 w-40" />
                    </div>
                    <div className="flex gap-2">
                        <Block className="h-8 w-24 rounded-full" />
                        <Block className="h-8 w-20 rounded-lg" />
                    </div>
                </div>
            </Panel>

            <div className="grid gap-6 xl:grid-cols-3">
                <div className="space-y-6 xl:col-span-2">
                    {[0, 1].map((i) => (
                        <Panel key={i}>
                            <div className="border-b border-slate-100 px-5 py-4">
                                <Block className="h-3.5 w-32" />
                            </div>
                            <div className="grid grid-cols-2 gap-5 p-5">
                                {[0, 1, 2, 3, 4, 5].map((j) => (
                                    <div key={j} className="space-y-2">
                                        <Block className="h-2.5 w-16" />
                                        <Block className="h-3.5 w-3/4" />
                                    </div>
                                ))}
                            </div>
                        </Panel>
                    ))}
                </div>

                <div className="space-y-6">
                    {[0, 1].map((i) => (
                        <Panel key={i}>
                            <div className="border-b border-slate-100 px-5 py-4">
                                <Block className="h-3.5 w-24" />
                            </div>
                            <div className="space-y-3 p-5">
                                {[0, 1, 2].map((j) => (
                                    <div key={j} className="flex items-center justify-between gap-3">
                                        <Block className="h-2.5 w-20" />
                                        <Block className="h-2.5 w-16" />
                                    </div>
                                ))}
                            </div>
                        </Panel>
                    ))}
                </div>
            </div>
        </div>
    );
}

function FormSkeleton() {
    return (
        <div className="animate-pulse space-y-6">
            <Panel>
                <div className="border-b border-slate-100 px-5 py-4">
                    <Block className="h-3.5 w-40" />
                </div>
                <div className="grid gap-5 p-5 sm:grid-cols-2">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                        <div key={i} className="space-y-2">
                            <Block className="h-2.5 w-24" />
                            <Block className="h-10 w-full rounded-xl" />
                        </div>
                    ))}
                    <div className="space-y-2 sm:col-span-2">
                        <Block className="h-2.5 w-20" />
                        <Block className="h-24 w-full rounded-xl" />
                    </div>
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
                    <Block className="h-9 w-24 rounded-xl" />
                    <Block className="h-9 w-32 rounded-xl" />
                </div>
            </Panel>

            <Panel className="p-5">
                <div className="flex items-center justify-between">
                    <div className="space-y-2">
                        <Block className="h-3 w-28" />
                        <Block className="h-2.5 w-44" />
                    </div>
                    <Block className="h-8 w-24 rounded-lg" />
                </div>
            </Panel>
        </div>
    );
}

export default function PageSkeleton({ variant = 'list' }) {
    const body = {
        dashboard: <DashboardSkeleton />,
        list: <ListSkeleton />,
        detail: <DetailSkeleton />,
        form: <FormSkeleton />,
    }[variant] ?? <ListSkeleton />;

    return <div aria-hidden="true">{body}</div>;
}
