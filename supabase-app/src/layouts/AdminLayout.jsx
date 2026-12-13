import PanelLayout from './PanelLayout';
import { Icon, ICONS } from '@/components/icons';

const icon = (path) => <Icon path={path} className="h-[18px] w-[18px]" />;

const NAV = [
    { to: '/admin', label: 'Dashboard', icon: icon(ICONS.dashboard), primary: true },
    { to: '/admin/users', label: 'User Accounts', shortLabel: 'Users', icon: icon(ICONS.users), primary: true },
    { to: '/admin/announcements', label: 'Announcements', icon: icon(ICONS.megaphone), primary: true },
    { to: '/admin/activity-logs', label: 'Activity Logs', shortLabel: 'Activity', icon: icon(ICONS.chart) },
    { to: '/admin/settings', label: 'Scholarship Settings', shortLabel: 'Settings', icon: icon(ICONS.cog) },
    { to: '/reset-password', label: 'Account Security', shortLabel: 'Security', icon: icon(ICONS.lock) },
    { to: '/staff', label: 'Staff Workspace', shortLabel: 'Staff', icon: icon(ICONS.clipboard) },
];

export default function AdminLayout(props) {
    return <PanelLayout portal="Admin" home="/admin" navItems={NAV} accent="red" {...props} />;
}
