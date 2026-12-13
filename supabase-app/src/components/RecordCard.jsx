import { ICONS, Icon } from './icons';

const ICON_PATHS = {
    tag: ICONS.tag,
    calendar: ICONS.calendar,
    clock: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    user: ICONS.user,
    users: ICONS.users,
    document: ICONS.doc,
    pin: ICONS.location,
    money: ICONS.money,
    book: 'M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25',
    check: ICONS.check,
    mail: ICONS.mail,
    id: 'M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 0 0 2.25-2.25V6.75A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25v10.5A2.25 2.25 0 0 0 4.5 19.5Zm6-10.125a1.875 1.875 0 1 1-3.75 0 1.875 1.875 0 0 1 3.75 0Zm1.294 6.336a6.721 6.721 0 0 1-3.17.789 6.721 6.721 0 0 1-3.168-.789 3.376 3.376 0 0 1 6.338 0Z',
    shield: ICONS.shield,
    briefcase: 'M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 0 0 .75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 0 0-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0 1 12 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 0 1-.673-.38m0 0A2.18 2.18 0 0 1 3 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 0 1 3.413-.387m7.5 0V5.25A2.25 2.25 0 0 0 13.5 3h-3a2.25 2.25 0 0 0-2.25 2.25v.894m7.5 0a48.667 48.667 0 0 0-7.5 0',
};

function MetaIcon({ name }) {
    return <Icon path={ICON_PATHS[name] ?? ICON_PATHS.tag} className="h-4 w-4" strokeWidth={1.6} />;
}

export function RecordCard({
    code,
    codeIcon = 'tag',
    status,
    statusClass = 'bg-emerald-50 text-emerald-700',
    title,
    subtitle,
    meta = [],
    accent = false,
    actions,
    footer,
    children,
    className = '',
}) {
    const items = meta.filter((item) => item && item.text);

    return (
        <article
            className={`rounded-2xl border bg-white p-4 shadow-[0_2px_10px_-6px_rgba(15,23,42,0.18)] ${
                accent ? 'border-amber-300 ring-1 ring-amber-200/60' : 'border-slate-200/90'
            } ${className}`}
        >
            {(code || status) && (
                <div className="flex items-start justify-between gap-3">
                    {code ? (
                        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-600 ring-1 ring-indigo-100">
                            <MetaIcon name={codeIcon} />
                            <span className="truncate font-mono tracking-tight">{code}</span>
                        </span>
                    ) : (
                        <span />
                    )}
                    {status && (
                        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${statusClass}`}>
                            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
                            {status}
                        </span>
                    )}
                </div>
            )}

            <h3 className="mt-3 break-words text-[16px] font-extrabold leading-snug text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-slate-500">{subtitle}</p>}

            {items.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-dashed border-slate-200 pt-3">
                    {items.map((item, index) => (
                        <div key={`${item.icon}-${index}`} className="flex min-w-0 items-center gap-2 text-[13px] leading-snug text-slate-500">
                            <span className="shrink-0 text-slate-400">
                                <MetaIcon name={item.icon} />
                            </span>
                            <span className="min-w-0 break-words">{item.text}</span>
                        </div>
                    ))}
                </div>
            )}

            {children}
            {footer}

            {actions && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">{actions}</div>}
        </article>
    );
}

export default RecordCard;
