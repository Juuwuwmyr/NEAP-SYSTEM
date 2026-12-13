import { useEffect, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import { fetchSettings, saveSetting } from '@/lib/data';
import { SEMESTERS } from '@/constants/scholarship';
import { formatDate, formatMoney } from '@/lib/format';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, Select, SuccessNote, TextInput } from '@/components/Form';

const KEYS = ['academic_year', 'semester', 'application_deadline', 'college_benefit', 'shs_benefit', 'office_hours'];

const EMPTY = {
    academic_year: '',
    semester: SEMESTERS[0],
    application_deadline: '',
    college_benefit: '',
    shs_benefit: '',
    office_hours: '',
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
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    if (loading) {
        return (
            <AdminLayout title="Scholarship Settings" subtitle="Academic period, deadline and benefit amounts.">
                <PageSkeleton rows={3} />
            </AdminLayout>
        );
    }

    const peso = (value) => {
        const number = Number(value);
        return Number.isFinite(number) && value !== '' ? formatMoney(number) : '₱—';
    };

    return (
        <AdminLayout
            title="Scholarship Settings"
            subtitle="These values drive the student portal — academic year, semester, deadline and benefit amounts."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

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

                        <div className="border-t border-slate-100 pt-4">
                            <h2 className="text-sm font-bold uppercase tracking-wider text-[#0E254B]">Benefit amounts</h2>
                            <p className="mt-0.5 text-xs text-slate-400">Per semester, in pesos. Used on the student benefits page.</p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Field label="College benefit">
                                <div className="relative">
                                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">₱</span>
                                    <TextInput
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={form.college_benefit}
                                        onChange={(event) => set('college_benefit', event.target.value)}
                                        className="pl-8"
                                    />
                                </div>
                            </Field>
                            <Field label="Senior High School benefit">
                                <div className="relative">
                                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">₱</span>
                                    <TextInput
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={form.shs_benefit}
                                        onChange={(event) => set('shs_benefit', event.target.value)}
                                        className="pl-8"
                                    />
                                </div>
                            </Field>
                        </div>

                        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-[11px] text-slate-400">Saving updates the student portal immediately.</p>
                            <PrimaryButton type="submit" disabled={saving} className="shrink-0">
                                {saving ? 'Saving…' : 'Save settings'}
                            </PrimaryButton>
                        </div>
                    </form>

                    <div className="space-y-4 lg:sticky lg:top-32">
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
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-slate-500">College</span>
                                    <span className="font-bold text-[#0E254B]">{peso(form.college_benefit)}</span>
                                </div>
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-slate-500">Senior High School</span>
                                    <span className="font-bold text-[#0E254B]">{peso(form.shs_benefit)}</span>
                                </div>
                                <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-2 text-sm">
                                    <span className="shrink-0 text-slate-500">Office hours</span>
                                    <span className="text-right font-semibold text-slate-700">{form.office_hours || '—'}</span>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                            <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Reminder</p>
                            <p className="mt-1 text-xs leading-relaxed text-amber-700">
                                Only 5 requirements are captured in the portal. The accomplished application form and affidavit are still
                                filled from the official PDF templates and submitted in person.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </AdminLayout>
    );
}
