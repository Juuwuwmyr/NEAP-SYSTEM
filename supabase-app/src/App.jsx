import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { BrandLogo } from '@/components/icons';

import Landing from '@/pages/Landing';
import Login from '@/pages/Login';
import Register from '@/pages/Register';

import StudentDashboard from '@/pages/student/Dashboard';
import ApplicationWizard from '@/pages/student/Application';
import Requirements from '@/pages/student/Requirements';
import Tracking from '@/pages/student/Tracking';
import Renewal from '@/pages/student/Renewal';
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

import AdminDashboard from '@/pages/admin/Dashboard';
import AdminUsers from '@/pages/admin/Users';
import AdminAnnouncements from '@/pages/admin/Announcements';
import AdminSettings from '@/pages/admin/Settings';
import AdminActivityLogs from '@/pages/admin/ActivityLogs';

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

function ProtectedRoute({ children, allow }) {
    const { session, role, loading, profileError, accountDisabled } = useAuth();
    const location = useLocation();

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

    if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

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

    if (!role) return <Splash message="Loading your account…" />;

    const allowed = allow ?? ['student', 'staff', 'admin'];
    if (!allowed.includes(role)) {
        const home = role === 'admin' ? '/admin' : role === 'staff' ? '/staff' : '/dashboard';
        return <Navigate to={home} replace />;
    }

    return children;
}

export default function App() {
    if (!isSupabaseConfigured) return <ConfigMissing />;

    return (
        <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            <Route path="/dashboard" element={<ProtectedRoute allow={['student']}><StudentDashboard /></ProtectedRoute>} />
            <Route path="/apply" element={<ProtectedRoute allow={['student']}><ApplicationWizard /></ProtectedRoute>} />
            <Route path="/student/requirements" element={<ProtectedRoute allow={['student']}><Requirements /></ProtectedRoute>} />
            <Route path="/student/tracking" element={<ProtectedRoute allow={['student']}><Tracking /></ProtectedRoute>} />
            <Route path="/student/renewal" element={<ProtectedRoute allow={['student']}><Renewal /></ProtectedRoute>} />
            <Route path="/student/profile" element={<ProtectedRoute allow={['student']}><StudentProfile /></ProtectedRoute>} />
            <Route path="/student/benefits" element={<ProtectedRoute allow={['student']}><Benefits /></ProtectedRoute>} />
            <Route path="/student/obligations" element={<ProtectedRoute allow={['student']}><Obligations /></ProtectedRoute>} />
            <Route path="/student/notifications" element={<ProtectedRoute allow={['student']}><Notifications /></ProtectedRoute>} />
            <Route path="/student/affidavit" element={<ProtectedRoute allow={['student']}><Affidavit /></ProtectedRoute>} />
            <Route path="/student/settings" element={<ProtectedRoute allow={['student']}><Settings /></ProtectedRoute>} />
            <Route path="/student/application/print" element={<ProtectedRoute allow={['student']}><PrintApplication /></ProtectedRoute>} />

            <Route path="/staff" element={<ProtectedRoute allow={['staff', 'admin']}><StaffDashboard /></ProtectedRoute>} />
            <Route path="/staff/applications" element={<ProtectedRoute allow={['staff', 'admin']}><StaffApplications /></ProtectedRoute>} />
            <Route path="/staff/applications/:id" element={<ProtectedRoute allow={['staff', 'admin']}><StaffApplicationDetail /></ProtectedRoute>} />
            <Route path="/staff/documents" element={<ProtectedRoute allow={['staff', 'admin']}><StaffDocuments /></ProtectedRoute>} />

            <Route path="/admin" element={<ProtectedRoute allow={['admin']}><AdminDashboard /></ProtectedRoute>} />
            <Route path="/admin/users" element={<ProtectedRoute allow={['admin']}><AdminUsers /></ProtectedRoute>} />
            <Route path="/admin/announcements" element={<ProtectedRoute allow={['admin']}><AdminAnnouncements /></ProtectedRoute>} />
            <Route path="/admin/settings" element={<ProtectedRoute allow={['admin']}><AdminSettings /></ProtectedRoute>} />
            <Route path="/admin/activity-logs" element={<ProtectedRoute allow={['admin']}><AdminActivityLogs /></ProtectedRoute>} />

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}
