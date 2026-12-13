import { useContext, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import PanelLayout, { PanelShellContext } from './PanelLayout';
import { Icon, ICONS } from '@/components/icons';

const icon = (path, className = 'h-[18px] w-[18px]') => <Icon path={path} className={className} />;

const NAV = [
    { to: '/dashboard', label: 'Dashboard', icon: icon(ICONS.dashboard), primary: true },
    { to: '/apply', label: 'Scholarship Application', shortLabel: 'Application', icon: icon(ICONS.edit), primary: true },
    { to: '/student/requirements', label: 'My Requirements', shortLabel: 'Requirements', icon: icon(ICONS.folder), primary: true },
    { to: '/student/tracking', label: 'Application Tracking', shortLabel: 'Tracking', icon: icon(ICONS.list), primary: true },
    { to: '/student/renewal', label: 'Semester Renewal', shortLabel: 'Renewal', icon: icon(ICONS.refresh) },
    { to: '/student/benefits', label: 'Scholarship Benefits', shortLabel: 'Benefits', icon: icon(ICONS.gift) },
    { to: '/student/obligations', label: 'Service Obligations', shortLabel: 'Obligations', icon: icon(ICONS.heart) },
    { to: '/student/notifications', label: 'Notifications', shortLabel: 'Notifications', icon: icon(ICONS.bell) },
    { to: '/student/affidavit', label: 'Digital Affidavit', shortLabel: 'Affidavit', icon: icon(ICONS.doc) },
];

/**
 * Pages still declare <StudentLayout title=...>. Inside the routed shell that
 * becomes a no-op that publishes the heading, so the header/nav are never
 * rebuilt between navigations.
 */
function EmbeddedHeading({ publish, title, subtitle, hideHeading }) {
    useEffect(() => {
        publish({ title, subtitle, hideHeading: Boolean(hideHeading) });
    }, [publish, title, subtitle, hideHeading]);
    return null;
}

export default function StudentLayout({ children, title, subtitle, hideHeading }) {
    const publish = useContext(PanelShellContext);
    if (publish) {
        return (
            <>
                <EmbeddedHeading publish={publish} title={title} subtitle={subtitle} hideHeading={hideHeading} />
                {children}
            </>
        );
    }
    return (
        <PanelLayout portal="Student" home="/dashboard" navItems={NAV} accent="navy" title={title} subtitle={subtitle} hideHeading={hideHeading}>
            {children ?? <Outlet />}
        </PanelLayout>
    );
}
