import PanelLayout from './PanelLayout';
import { useAuth } from '@/context/AuthContext';
import { Icon, ICONS } from '@/components/icons';

const icon = (path) => <Icon path={path} className="h-[18px] w-[18px]" />;

const NAV = [
    { to: '/staff', label: 'Dashboard', icon: icon(ICONS.dashboard), primary: true },
    { to: '/staff/applications', label: 'Applications', icon: icon(ICONS.clipboard), primary: true },
    { to: '/staff/documents', label: 'Document Verification', shortLabel: 'Documents', icon: icon(ICONS.shield), primary: true },
    { to: '/reset-password', label: 'Account Security', shortLabel: 'Security', icon: icon(ICONS.lock) },
];

const ADMIN_LINK = {
    to: '/admin',
    label: 'Admin Console',
    shortLabel: 'Admin',
    icon: icon(ICONS.cog),
};

export default function StaffLayout(props) {
    const { role } = useAuth();
    const navItems = role === 'admin' ? [...NAV, ADMIN_LINK] : NAV;
    return <PanelLayout portal="NEAP Staff" home="/staff" navItems={navItems} accent="navy" {...props} />;
}
