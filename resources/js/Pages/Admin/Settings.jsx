import { Head, useForm } from '@inertiajs/react';
import AdminLayout from '@/Layouts/AdminLayout';

const inputClass = 'w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20 focus:border-[#0E254B] transition-colors';
const labelClass = 'block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5';

export default function Settings({ settings = {}, semesters = [] }) {
    const form = useForm({
        academic_year: settings.academic_year ?? '',
        semester: settings.semester ?? '1st Semester',
        application_deadline: settings.application_deadline ?? '',
        college_benefit: settings.college_benefit ?? '',
        shs_benefit: settings.shs_benefit ?? '',
        office_hours: settings.office_hours ?? '',
    });

    const submit = (e) => {
        e.preventDefault();
        if (form.processing) return;
        form.put(route('admin.settings.update'), { preserveScroll: true });
    };

    const peso = (value) => {
        const number = Number(value);
        return Number.isFinite(number)
            ? `₱${number.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : '₱—';
    };

    const deadlineText = form.data.application_deadline
        ? new Date(form.data.application_deadline).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
        : '—';

    return (
        <>
            <Head title="Scholarship Settings – E-NEAP" />
            <AdminLayout
                title="Scholarship Settings"
                subtitle="These values drive the student portal — academic year, semester, deadline and benefit amounts."
                active="settings"
            >
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start">
                    <form onSubmit={submit} className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
                        <div>
                            <h2 className="text-sm font-bold text-[#0E254B] uppercase tracking-wider">Academic Period</h2>
                            <p className="text-xs text-slate-400 mt-0.5">Shown on the student dashboard and benefits page.</p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className={labelClass}>Academic Year</label>
                                <input
                                    type="text"
                                    value={form.data.academic_year}
                                    onChange={(e) => form.setData('academic_year', e.target.value)}
                                    className={inputClass}
                                    placeholder="2026–2027"
                                />
                                {form.errors.academic_year && <p className="text-red-500 text-xs mt-1">{form.errors.academic_year}</p>}
                            </div>

                            <div>
                                <label className={labelClass}>Active Semester</label>
                                <select value={form.data.semester} onChange={(e) => form.setData('semester', e.target.value)} className={inputClass}>
                                    {semesters.map((s) => (
                                        <option key={s} value={s}>{s}</option>
                                    ))}
                                </select>
                                {form.errors.semester && <p className="text-red-500 text-xs mt-1">{form.errors.semester}</p>}
                            </div>

                            <div>
                                <label className={labelClass}>Application Deadline</label>
                                <input
                                    type="date"
                                    value={form.data.application_deadline}
                                    onChange={(e) => form.setData('application_deadline', e.target.value)}
                                    className={inputClass}
                                />
                                {form.errors.application_deadline && <p className="text-red-500 text-xs mt-1">{form.errors.application_deadline}</p>}
                            </div>

                            <div>
                                <label className={labelClass}>Office Hours</label>
                                <input
                                    type="text"
                                    value={form.data.office_hours}
                                    onChange={(e) => form.setData('office_hours', e.target.value)}
                                    className={inputClass}
                                    placeholder="Mon–Fri, 8:00 AM – 5:00 PM"
                                />
                                {form.errors.office_hours && <p className="text-red-500 text-xs mt-1">{form.errors.office_hours}</p>}
                            </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100">
                            <h2 className="text-sm font-bold text-[#0E254B] uppercase tracking-wider pt-3">Benefit Amounts</h2>
                            <p className="text-xs text-slate-400 mt-0.5">Per semester, in pesos. Used on the student benefits page.</p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className={labelClass}>College Benefit</label>
                                <div className="relative">
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">₱</span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={form.data.college_benefit}
                                        onChange={(e) => form.setData('college_benefit', e.target.value)}
                                        className={`${inputClass} pl-8`}
                                    />
                                </div>
                                {form.errors.college_benefit && <p className="text-red-500 text-xs mt-1">{form.errors.college_benefit}</p>}
                            </div>

                            <div>
                                <label className={labelClass}>Senior High School Benefit</label>
                                <div className="relative">
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">₱</span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={form.data.shs_benefit}
                                        onChange={(e) => form.setData('shs_benefit', e.target.value)}
                                        className={`${inputClass} pl-8`}
                                    />
                                </div>
                                {form.errors.shs_benefit && <p className="text-red-500 text-xs mt-1">{form.errors.shs_benefit}</p>}
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-2">
                            <p className="text-[11px] text-slate-400">Saving updates the student portal immediately.</p>
                            <button
                                type="submit"
                                disabled={form.processing}
                                className="px-6 py-2.5 rounded-xl bg-[#C92A2A] text-white text-sm font-bold hover:bg-[#AD2121] disabled:opacity-50 transition-colors shrink-0"
                            >
                                {form.processing ? 'Saving…' : 'Save Settings'}
                            </button>
                        </div>
                    </form>

                    {/* Live preview */}
                    <div className="space-y-4 lg:sticky lg:top-32">
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Student Portal Preview</p>
                            <div className="mt-3 rounded-xl bg-gradient-to-br from-[#0E254B] to-[#1b4079] text-white p-4">
                                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-blue-200/80">Naujan Educational Assistance Program</p>
                                <p className="text-lg font-extrabold mt-1 leading-tight">
                                    AY {form.data.academic_year || '—'}
                                </p>
                                <p className="text-xs text-blue-100/80 mt-0.5">{form.data.semester}</p>
                                <p className="text-xs text-blue-100/80 mt-2">Deadline: <span className="font-semibold text-white">{deadlineText}</span></p>
                            </div>

                            <div className="mt-4 space-y-2">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-slate-500">College</span>
                                    <span className="font-bold text-[#0E254B]">{peso(form.data.college_benefit)}</span>
                                </div>
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-slate-500">Senior High School</span>
                                    <span className="font-bold text-[#0E254B]">{peso(form.data.shs_benefit)}</span>
                                </div>
                                <div className="flex items-center justify-between text-sm border-t border-slate-100 pt-2">
                                    <span className="text-slate-500">Office hours</span>
                                    <span className="font-semibold text-slate-700 text-right">{form.data.office_hours || '—'}</span>
                                </div>
                            </div>
                        </div>

                        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                            <p className="text-xs font-bold text-amber-800 uppercase tracking-wide">Reminder</p>
                            <p className="text-xs text-amber-700 mt-1 leading-relaxed">
                                Requirements are submitted in person at the NEAP Office. The portal lists the checklist but does not accept online uploads.
                            </p>
                        </div>
                    </div>
                </div>
            </AdminLayout>
        </>
    );
}
