import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '@/layouts/AdminLayout';
import { fetchSettings, rpcErrorMessage, saveSetting } from '@/lib/data';
import { SEMESTERS } from '@/constants/scholarship';
import { formatDate } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, Select, SuccessNote, TextInput } from '@/components/Form';

const KEYS = ['academic_year', 'semester', 'application_deadline', 'office_hours', 'reapplication_open'];

const EMPTY = {
    academic_year: '',
    semester: SEMESTERS[0],
    application_deadline: '',
    office_hours: '',
    reapplication_open: '0',
};

export default function AdminSettings() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [form, setForm] = useState(EMPTY);
    const [saved, setSaved] = useState(EMPTY);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const config = await fetchSettings();
                if (!active) return;
                const next = { ...EMPTY };
                KEYS.forEach((key) => {
                    if (config?.[key] !== undefined && config[key] !== null) next[key] = String(config[key]);
                });
                if (!SEMESTERS.includes(next.semester)) next.semester = SEMESTERS[0];
                setForm(next);
                setSaved(next);
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    function set(key, value) {
        setForm((prev) => ({ ...prev, [key]: value }));
        setMessage('');
    }

    async function submit(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        setMessage('');
        try {
            const changed = KEYS.filter((key) => (form[key] ?? '') !== (saved[key] ?? ''));
            if (!changed.length) {
                setMessage('No changes to save.');
                return;
            }
            for (const key of changed) {
                await saveSetting(key, form[key] || null);
            }
            setSaved({ ...form });
            setMessage(`Saved ${changed.length} setting(s). The student portal updates immediately.`);
        } catch (saveError) {
            setError(rpcErrorMessage(saveError, 'Could not save the settings. Check the values and try again.'));
        } finally {
            setSaving(false);
        }
    }

    if (loading) {
        return (
            <AdminLayout title="Scholarship Settings" subtitle="Academic period, application deadline, office hours and re-application availability.">
                <PageSkeleton rows={3} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Scholarship Settings"
            subtitle="Global academic period, application deadline, office hours and re-application availability."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

                <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-xs leading-relaxed text-blue-800">
                    <Icon path={ICONS.info} className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                        Each setting is validated on the server when saved. Rejected values are reported here, and saving
                        requires administrator permission. Benefit amounts are intentionally excluded because Grant Configuration
                        manages them per program period.
                    </span>
                </div>

                <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-3">
                    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
                        <div>
                            <h2 className="text-sm font-bold uppercase tracking-wider text-[#0E254B]">Academic period</h2>
                            <p className="mt-0.5 text-xs text-slate-400">Shown on the student dashboard, benefits page and announcements.</p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Field label="Academic year">
                                <TextInput
                                    value={form.academic_year}
                                    onChange={(event) => set('academic_year', event.target.value)}
                                    placeholder="2026–2027"
                                />
                            </Field>
                            <Field label="Active semester">
                                <Select value={form.semester} onChange={(event) => set('semester', event.target.value)}>
                                    {SEMESTERS.map((semester) => (
                                        <option key={semester} value={semester}>{semester}</option>
                                    ))}
                                </Select>
                            </Field>
                            <Field label="Application deadline">
                                <TextInput
                                    type="date"
                                    value={form.application_deadline}
                                    onChange={(event) => set('application_deadline', event.target.value)}
                                />
                            </Field>
                            <Field label="Office hours">
                                <TextInput
                                    value={form.office_hours}
                                    onChange={(event) => set('office_hours', event.target.value)}
                                    placeholder="Mon–Fri, 8:00 AM – 5:00 PM"
                                />
                            </Field>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-slate-800">Re-application for approved scholars</p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                                        When closed, approved scholars cannot start a new application and see “Applications Closed” on
                                        their dashboard. Open this when the next semester&apos;s application period begins.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={form.reapplication_open === '1'}
                                    aria-label="Allow approved scholars to re-apply"
                                    onClick={() => set('reapplication_open', form.reapplication_open === '1' ? '0' : '1')}
                                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                                        form.reapplication_open === '1' ? 'bg-emerald-500' : 'bg-slate-300'
                                    }`}
                                >
                                    <span
                                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                            form.reapplication_open === '1' ? 'translate-x-6' : 'translate-x-1'
                                        }`}
                                    />
                                </button>
                            </div>
                            <p className={`mt-2 text-[11px] font-bold ${form.reapplication_open === '1' ? 'text-emerald-700' : 'text-slate-500'}`}>
                                {form.reapplication_open === '1'
                                    ? 'Open — approved scholars may submit a new application.'
                                    : 'Closed — approved scholars cannot start a new application.'}
                            </p>
                        </div>

                        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                            <div className="flex items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-800">
                                    <Icon path={ICONS.money} className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-blue-950">Award amounts are managed in Grant Configuration</p>
                                    <p className="mt-1 text-xs leading-relaxed text-blue-800">
                                        Grant programs, per-semester amounts, slots and budget allocations are configured for each program
                                        period there. This page controls only the global academic and application settings above.
                                    </p>
                                    <Link
                                        to="/admin/grants"
                                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-blue-900 underline decoration-blue-300 underline-offset-4 hover:decoration-blue-900"
                                    >
                                        Open Grant Configuration
                                        <Icon path={ICONS.chevronRight} className="h-3.5 w-3.5" />
                                    </Link>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-[11px] text-slate-400">Saving updates the student portal immediately.</p>
                            <PrimaryButton type="submit" disabled={saving} className="shrink-0">
                                {saving ? 'Saving…' : 'Save settings'}
                            </PrimaryButton>
                        </div>
                    </form>

                    <div className="space-y-4 lg:sticky lg:top-6">
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Student portal preview</p>
                            <div className="mt-3 rounded-xl bg-gradient-to-br from-[#0E254B] to-[#1b4079] p-4 text-white">
                                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-blue-200/80">Naujan Educational Assistance Program</p>
                                <p className="mt-1 text-lg font-extrabold leading-tight">AY {form.academic_year || '—'}</p>
                                <p className="mt-0.5 text-xs text-blue-100/80">{form.semester}</p>
                                <p className="mt-2 text-xs text-blue-100/80">
                                    Deadline: <span className="font-semibold text-white">{form.application_deadline ? formatDate(form.application_deadline) : '—'}</span>
                                </p>
                            </div>

                            <div className="mt-4 space-y-2">
                                <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-2 text-sm">
                                    <span className="shrink-0 text-slate-500">Office hours</span>
                                    <span className="text-right font-semibold text-slate-700">{form.office_hours || '—'}</span>
                                </div>
                                <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-2 text-sm">
                                    <span className="shrink-0 text-slate-500">Approved re-application</span>
                                    <span className={`font-bold ${form.reapplication_open === '1' ? 'text-emerald-700' : 'text-slate-500'}`}>
                                        {form.reapplication_open === '1' ? 'Open' : 'Closed'}
                                    </span>
                                </div>
                            </div>

                            <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-400">
                                Award amounts are not stored here. Manage them per period in{' '}
                                <Link to="/admin/grants" className="font-bold text-[#0E254B] hover:underline">
                                    Grant Configuration
                                </Link>.
                            </p>
                        </div>

                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                            <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Reminder</p>
                            <p className="mt-1 text-xs leading-relaxed text-amber-700">
                                Seven requirements are captured online in My Requirements (six with the camera and the LandBank screenshot
                                from the gallery). The application form, affidavit and 2×2 ID picture are submitted in person at the NEAP
                                Office.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </AdminLayout>
    );
}
