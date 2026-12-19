import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { homePathFor } from '@/lib/roles';
import { BrandLogo } from '@/components/icons';
import StudentLayout from '@/layouts/StudentLayout';
import StaffLayout from '@/layouts/StaffLayout';
import AdminLayout from '@/layouts/AdminLayout';

import Landing from '@/pages/Landing';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';

import StudentDashboard from '@/pages/student/Dashboard';
import ApplicationWizard from '@/pages/student/Application';
import Requirements from '@/pages/student/Requirements';
import Tracking from '@/pages/student/Tracking';
import StudentProfile from '@/pages/student/Profile';
import Benefits from '@/pages/student/Benefits';
import Obligations from '@/pages/student/Obligations';
import Notifications from '@/pages/student/Notifications';
import Affidavit from '@/pages/student/Affidavit';
import Settings from '@/pages/student/Settings';
import PrintApplication from '@/pages/student/PrintApplication';

import StaffDashboard from '@/pages/staff/Dashboard';
import StaffApplications from '@/pages/staff/Applications';
import StaffApplicationDetail from '@/pages/staff/ApplicationDetail';
import StaffDocuments from '@/pages/staff/Documents';
import StaffBeneficiaries from '@/pages/staff/Beneficiaries';
import StaffReleases from '@/pages/staff/Releases';
import StaffService from '@/pages/staff/Service';
import StaffReports from '@/pages/staff/Reports';

import AdminDashboard from '@/pages/admin/Dashboard';
import AdminUsers from '@/pages/admin/Users';
import AdminAnnouncements from '@/pages/admin/Announcements';
import AdminSettings from '@/pages/admin/Settings';
import AdminActivityLogs from '@/pages/admin/ActivityLogs';
import AdminPeriods from '@/pages/admin/Periods';
import AdminRequirements from '@/pages/admin/Requirements';
import AdminCriteria from '@/pages/admin/Criteria';
import AdminGrants from '@/pages/admin/Grants';
import AdminRetention from '@/pages/admin/Retention';

function Splash({ message = 'Preparing your portal…' }) {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#F4F6F9]">
            <BrandLogo className="h-12 w-12 animate-pulse" />
            <p className="text-sm font-semibold text-slate-500">{message}</p>
        </div>
    );
}

function ConfigMissing() {
    return (
        <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-6">
            <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                <BrandLogo className="h-12 w-12" />
                <h1 className="mt-5 text-xl font-extrabold text-[#0E254B]">Connect your Supabase project</h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    Create <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px]">supabase-app/.env</code> from
                    <code className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px]">.env.example</code> and fill in
                    <code className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px]">VITE_SUPABASE_URL</code> and
                    <code className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px]">VITE_SUPABASE_ANON_KEY</code>.
                    Then run the migration in <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px]">supabase/migrations</code>.
                </p>
            </div>
        </div>
    );
}

function ProfilePending({ onRetry }) {
    const [timedOut, setTimedOut] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setTimedOut(true), 6000);
        return () => clearTimeout(timer);
    }, []);

    if (!timedOut) return <Splash message="Loading your account…" />;

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-6">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
                <BrandLogo className="mx-auto h-12 w-12" />
                <h1 className="mt-4 text-lg font-extrabold text-[#0E254B]">No portal access yet</h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    Your sign-in worked, but this account has no profile record in the portal, so we cannot tell which panel
                    (Student, Staff or Admin) belongs to you.
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    Ask the NEAP Office to create or activate your account profile, then try again.
                </p>
                <button
                    type="button"
                    onClick={() => {
                        setTimedOut(false);
                        Promise.resolve(onRetry?.()).finally(() => setTimeout(() => setTimedOut(true), 6000));
                    }}
                    className="mt-5 rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#143D73]"
                >
                    Try again
                </button>
            </div>
        </div>
    );
}

/**
 * Sign-in, sign-up and "forgot password" are only useful to a visitor who is
 * signed out. A signed-in account goes straight to the panel its role owns.
 */
function GuestOnly({ children }) {
    const { session, role, loading, accountDisabled, refreshProfile } = useAuth();

    if (loading) return <Splash />;
    if (accountDisabled) return <Splash message="This account has been deactivated." />;
    if (!session) return children;
    // Signed in but the profile row is missing / failed to load: never leave the
    // visitor on an endless spinner — explain it and offer a retry.
    if (!role) return <ProfilePending onRetry={refreshProfile} />;

    return <Navigate to={homePathFor(role)} replace />;
}

/**
 * The public landing and unknown URLs are for visitors only. Once an account
 * is signed in, typing "/" (or any unrelated link) returns it to the panel
 * that owns its role instead of showing the sign-in page again.
 */
function SignedInHome({ children }) {
    const { session, role, loading, accountDisabled, refreshProfile } = useAuth();

    if (loading) return <Splash />;
    if (accountDisabled) return <Splash message="This account has been deactivated." />;
    if (session && role) return <Navigate to={homePathFor(role)} replace />;
    if (session && !role) return <ProfilePending onRetry={refreshProfile} />;
    return children;
}

function ProtectedRoute({ children, allow }) {
    const { session, role, loading, profileError, accountDisabled, refreshProfile } = useAuth();

    if (loading) return <Splash />;

    if (accountDisabled) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-6">
                <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
                    <BrandLogo className="mx-auto h-12 w-12" />
                    <h1 className="mt-4 text-lg font-extrabold text-[#0E254B]">Account deactivated</h1>
                    <p className="mt-2 text-sm leading-relaxed text-slate-500">
                        This account has been deactivated by the NEAP administrator. If you believe this is a mistake, please contact
                        the NEAP Office at the Municipal Hall, Santiago, Naujan.
                    </p>
                </div>
            </div>
        );
    }

    if (!session) return <Navigate to="/" replace />;

    if (!role && profileError) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-6">
                <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-sm text-red-700">
                    <p className="font-bold">Your profile could not be loaded.</p>
                    <p className="mt-1 leading-relaxed">{profileError}</p>
                    <p className="mt-2 text-slate-500">Make sure the Supabase migration has been applied, then refresh.</p>
                </div>
            </div>
        );
    }

    // Signed in but no profile row yet — show the splash briefly, then explain
    // instead of hanging forever on a role that will never arrive.
    if (!role) return <ProfilePending onRetry={refreshProfile} />;

    const allowed = allow ?? ['student', 'staff', 'admin'];
    if (!allowed.includes(role)) {
        // Never render another role's panel — bounce straight to the panel this role owns.
        return <Navigate to={homePathFor(role)} replace />;
    }

    return children;
}

export default function App() {
    if (!isSupabaseConfigured) return <ConfigMissing />;

    return (
        <Routes>
            <Route path="/" element={<SignedInHome><Landing /></SignedInHome>} />
            <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
            <Route path="/forgot-password" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
            <Route path="/reset-password" element={<ResetPassword />} />

            {/* One routed shell per role: the header, nav and drawers stay mounted
                while only the page below the Outlet swaps, so navigation is instant. */}
            <Route element={<ProtectedRoute allow={['student']}><StudentLayout /></ProtectedRoute>}>
                <Route path="dashboard" element={<StudentDashboard />} />
                <Route path="apply" element={<ApplicationWizard />} />
                <Route path="student/requirements" element={<Requirements />} />
                <Route path="student/tracking" element={<Tracking />} />
                <Route path="student/profile" element={<StudentProfile />} />
                <Route path="student/benefits" element={<Benefits />} />
                <Route path="student/obligations" element={<Obligations />} />
                <Route path="student/notifications" element={<Notifications />} />
                <Route path="student/affidavit" element={<Affidavit />} />
                <Route path="student/settings" element={<Settings />} />
                <Route path="student/application/print" element={<PrintApplication />} />
            </Route>

            <Route element={<ProtectedRoute allow={['staff']}><StaffLayout /></ProtectedRoute>}>
                <Route path="staff" element={<StaffDashboard />} />
                <Route path="staff/applications" element={<StaffApplications />} />
                <Route path="staff/applications/:id" element={<StaffApplicationDetail />} />
                <Route path="staff/documents" element={<StaffDocuments />} />
                <Route path="staff/beneficiaries" element={<StaffBeneficiaries />} />
                <Route path="staff/releases" element={<StaffReleases />} />
                <Route path="staff/service" element={<StaffService />} />
                <Route path="staff/reports" element={<StaffReports />} />
            </Route>

            <Route element={<ProtectedRoute allow={['admin']}><AdminLayout /></ProtectedRoute>}>
                <Route path="admin" element={<AdminDashboard />} />
                <Route path="admin/periods" element={<AdminPeriods />} />
                <Route path="admin/requirements" element={<AdminRequirements />} />
                <Route path="admin/criteria" element={<AdminCriteria />} />
                <Route path="admin/grants" element={<AdminGrants />} />
                <Route path="admin/retention" element={<AdminRetention />} />
                <Route path="admin/users" element={<AdminUsers />} />
                <Route path="admin/announcements" element={<AdminAnnouncements />} />
                <Route path="admin/settings" element={<AdminSettings />} />
                <Route path="admin/activity-logs" element={<AdminActivityLogs />} />
            </Route>

            <Route path="*" element={<SignedInHome><Landing /></SignedInHome>} />
        </Routes>
    );
}
