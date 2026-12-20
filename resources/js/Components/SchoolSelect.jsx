import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { findSchool, schoolTypeLabel, searchSchools } from '@/lib/schools';

const DEFAULT_INPUT =
    'block w-full rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm transition-colors placeholder:text-slate-400 focus:border-[#0E254B] focus:ring-[#0E254B]/20';

const DEFAULT_HINT = 'Choose from the Oriental Mindoro school list, or type your school if it is not listed.';

/**
 * School Name combobox: a text field with a dropdown list of Oriental
 * Mindoro schools (filtered as you type). Picking a listed school fills
 * its official name and reports the entry so the parent can set the
 * Public/Private type; unlisted schools can still be typed freely.
 */
export default function SchoolSelect({
    label = '',
    labelClassName = 'mb-1 block text-xs font-semibold text-slate-600',
    required = false,
    value = '',
    onChange,
    onSchoolSelect,
    maxLength = 120,
    inputClassName = '',
    className = '',
    placeholder = 'Select or type your school',
    hint = '',
    error = '',
    id,
    name = 'school_name',
}) {
    const reactId = useId().replace(/:/g, '');
    const inputId = id ?? `school-select-${reactId}`;
    const listId = `${inputId}-list`;
    const rootRef = useRef(null);
    const inputRef = useRef(null);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(-1);

    const filtered = useMemo(() => searchSchools(query), [query]);
    const match = useMemo(() => findSchool(value), [value]);

    // Close when clicking anywhere outside the field.
    useEffect(() => {
        if (!open) return undefined;
        const handlePointerDown = (event) => {
            if (rootRef.current && !rootRef.current.contains(event.target)) {
                setOpen(false);
            }
        };
        document.addEventListener('pointerdown', handlePointerDown);
        return () => document.removeEventListener('pointerdown', handlePointerDown);
    }, [open]);

    const openList = () => {
        setQuery('');
        setActiveIndex(-1);
        setOpen(true);
    };

    const selectSchool = (school) => {
        onChange?.(school.name);
        onSchoolSelect?.(school);
        setOpen(false);
        setQuery('');
        setActiveIndex(-1);
    };

    const handleChange = (event) => {
        const next = event.target.value;
        onChange?.(next);
        setQuery(next);
        setActiveIndex(-1);
        if (!open) setOpen(true);
    };

    const handleKeyDown = (event) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (!open) {
                openList();
                return;
            }
            setActiveIndex((prev) => Math.min(prev + 1, filtered.length - 1));
        } else if (event.key === 'ArrowUp') {
            if (!open) return;
            event.preventDefault();
            setActiveIndex((prev) => Math.max(prev - 1, 0));
        } else if (event.key === 'Enter') {
            if (open && activeIndex >= 0 && filtered[activeIndex]) {
                event.preventDefault();
                selectSchool(filtered[activeIndex]);
            }
        } else if (event.key === 'Escape') {
            if (open) {
                event.preventDefault();
                setOpen(false);
            }
        }
    };

    const toggleList = () => {
        if (open) {
            setOpen(false);
            return;
        }
        openList();
        inputRef.current?.focus();
    };

    const typed = String(value ?? '').trim();
    const inputStyle = inputClassName || DEFAULT_INPUT;

    return (
        <div
            ref={rootRef}
            className={`relative ${className}`}
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
            }}
        >
            {label && (
                <label htmlFor={inputId} className={labelClassName}>
                    {label}
                    {required && <span className="ml-0.5 text-red-500">*</span>}
                </label>
            )}

            <div className="relative">
                <input
                    ref={inputRef}
                    id={inputId}
                    name={name}
                    type="text"
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-autocomplete="list"
                    aria-activedescendant={open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
                    autoComplete="off"
                    value={value ?? ''}
                    maxLength={maxLength}
                    placeholder={placeholder}
                    onChange={handleChange}
                    onFocus={openList}
                    onKeyDown={handleKeyDown}
                    className={`${inputStyle} pr-10`}
                />
                <button
                    type="button"
                    tabIndex={-1}
                    aria-label={open ? 'Hide Oriental Mindoro schools' : 'Show Oriental Mindoro schools'}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={toggleList}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 transition-colors hover:text-[#0E254B]"
                >
                    <svg
                        className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                    </svg>
                </button>
            </div>

            {open && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                    <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1">
                        {filtered.length === 0 ? (
                            <li className="px-3.5 py-3 text-xs leading-relaxed text-slate-500">
                                No listed school matches “{typed || query}”. You can keep the name as typed.
                            </li>
                        ) : (
                            filtered.map((school, index) => {
                                const selected = match?.name === school.name;
                                const active = index === activeIndex;
                                return (
                                    <li
                                        key={school.name}
                                        id={`${listId}-${index}`}
                                        role="option"
                                        aria-selected={selected}
                                    >
                                        <button
                                            type="button"
                                            tabIndex={-1}
                                            onMouseDown={(event) => event.preventDefault()}
                                            onMouseEnter={() => setActiveIndex(index)}
                                            onClick={() => selectSchool(school)}
                                            className={`flex w-full items-start justify-between gap-3 px-3.5 py-2 text-left transition-colors ${
                                                active ? 'bg-[#0E254B]/[0.07]' : 'hover:bg-slate-50'
                                            }`}
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate text-[13px] font-semibold text-slate-800">
                                                    {school.name}
                                                </span>
                                                <span className="mt-0.5 block text-[11px] text-slate-500">
                                                    {school.municipality}, Oriental Mindoro · {schoolTypeLabel(school.type)} school
                                                </span>
                                            </span>
                                            {selected && (
                                                <svg
                                                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeWidth="2.5"
                                                    viewBox="0 0 24 24"
                                                    aria-hidden="true"
                                                >
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                </svg>
                                            )}
                                        </button>
                                    </li>
                                );
                            })
                        )}
                    </ul>
                    <div className="border-t border-slate-100 bg-slate-50 px-3.5 py-2 text-[10.5px] text-slate-500">
                        Oriental Mindoro schools (CHED list) — type to filter.
                    </div>
                </div>
            )}

            {error ? (
                <p className="mt-1 text-[11px] font-semibold text-red-600">{error}</p>
            ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                    {match
                        ? `${match.municipality}, Oriental Mindoro · ${schoolTypeLabel(match.type)} school`
                        : hint || DEFAULT_HINT}
                </p>
            )}
        </div>
    );
}
