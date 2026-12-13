import PanelLayout from './PanelLayout';
import { Icon, ICONS } from '@/components/icons';

const icon = (path, className = 'h-[18px] w-[18px]') => <Icon path={path} className={className} />;

const NAV = [
    { to: '/dashboard', label: 'Dashboard', icon: icon(ICONS.dashboard), primary: true },
    { to: '/apply', label: 'Scholarship Application', shortLabel: 'Application', icon: icon(ICONS.edit), primary: true },
    { to: '/student/requirements', label: 'My Requirements', shortLabel: 'Requirements', icon: icon(ICONS.folder), primary: true },
    { to: '/student/tracking', label: 'Application Tracking', shortLabel: 'Tracking', icon: icon(ICONS.list), primary: true },
    { to: '/student/renewal', label: 'Semester Renewal', shortLabel: 'Renewal', icon: icon(ICONS.refresh) },
    { to: '/student/profile', label: 'My Profile', shortLabel: 'Profile', icon: icon(ICONS.user) },
    { to: '/student/benefits', label: 'Scholarship Benefits', shortLabel: 'Benefits', icon: icon(ICONS.gift) },
    { to: '/student/obligations', label: 'Service Obligations', shortLabel: 'Obligations', icon: icon(ICONS.heart) },
    { to: '/student/notifications', label: 'Notifications', shortLabel: 'Notifications', icon: icon(ICONS.bell) },
    { to: '/student/affidavit', label: 'Digital Affidavit', shortLabel: 'Affidavit', icon: icon(ICONS.doc) },
    { to: '/student/settings', label: 'Account Settings', shortLabel: 'Settings', icon: icon(ICONS.cog) },
];

export default function StudentLayout(props) {
    return <PanelLayout portal="Student" home="/dashboard" navItems={NAV} accent="navy" {...props} />;
}
