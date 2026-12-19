import { useContext, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import PanelLayout, { PanelShellContext } from './PanelLayout';
import { useAuth } from '@/context/AuthContext';
import { Icon, ICONS } from '@/components/icons';

const icon = (path) => <Icon path={path} className="h-[18px] w-[18px]" />;

const NAV = [
    { to: '/staff', label: 'Dashboard', icon: icon(ICONS.dashboard), primary: true },
    { to: '/staff/applications', label: 'Applications', icon: icon(ICONS.clipboard), primary: true },
    { to: '/staff/documents', label: 'Document Verification', shortLabel: 'Documents', icon: icon(ICONS.shield), primary: true },
    { to: '/staff/beneficiaries', label: 'Beneficiaries', icon: icon(ICONS.users), primary: true },
    { to: '/staff/releases', label: 'Releases', icon: icon(ICONS.gift) },
    { to: '/staff/service', label: 'Service', icon: icon(ICONS.heart) },
    { to: '/staff/reports', label: 'Reports', icon: icon(ICONS.chart) },
];

const ADMIN_LINK = {
    to: '/admin',
    label: 'Admin Console',
    shortLabel: 'Admin',
    icon: icon(ICONS.cog),
};

function EmbeddedHeading({ publish, title, subtitle, hideHeading }) {
    useEffect(() => {
        publish({ title, subtitle, hideHeading: Boolean(hideHeading) });
    }, [publish, title, subtitle, hideHeading]);
    return null;
}

export default function StaffLayout({ children, title, subtitle, hideHeading }) {
    const { role } = useAuth();
    const publish = useContext(PanelShellContext);
    if (publish) {
        return (
            <>
                <EmbeddedHeading publish={publish} title={title} subtitle={subtitle} hideHeading={hideHeading} />
                {children}
            </>
        );
    }
    const navItems = role === 'admin' ? [...NAV, ADMIN_LINK] : NAV;
    return (
        <PanelLayout
            portal="NEAP Staff"
            home="/staff"
            navItems={navItems}
            accent="navy"
            title={title}
            subtitle={subtitle}
            hideHeading={hideHeading}
        >
            {children ?? <Outlet />}
        </PanelLayout>
    );
}
