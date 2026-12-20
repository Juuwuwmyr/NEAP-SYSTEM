import { useContext, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import PanelLayout, { PanelShellContext } from './PanelLayout';
import { Icon, ICONS } from '@/components/icons';

const icon = (path) => <Icon path={path} className="h-[18px] w-[18px]" />;

// Four primary items keep the mobile bottom tabs to 4 + More and the desktop
// inline nav compact at md widths; the rest live in the More dropdown/sheet.
const NAV = [
    { to: '/admin', label: 'Dashboard', group: 'Overview', icon: icon(ICONS.dashboard), primary: true },
    { to: '/admin/periods', label: 'Program Periods', shortLabel: 'Periods', group: 'Program Setup', icon: icon(ICONS.calendar), primary: true },
    { to: '/admin/requirements', label: 'Program Requirements', shortLabel: 'Requirements', group: 'Program Setup', icon: icon(ICONS.clipboard) },
    { to: '/admin/criteria', label: 'Eligibility Criteria', shortLabel: 'Criteria', group: 'Program Setup', icon: icon(ICONS.list) },
    { to: '/admin/grants', label: 'Grant Configuration', shortLabel: 'Grants', group: 'Program Setup', icon: icon(ICONS.money) },
    { to: '/admin/users', label: 'User Accounts', shortLabel: 'Users', group: 'Administration', icon: icon(ICONS.users), primary: true },
    { to: '/admin/announcements', label: 'Announcements', group: 'Administration', icon: icon(ICONS.megaphone), primary: true },
    { to: '/admin/landbank-accounts', label: 'LandBank Accounts', shortLabel: 'LandBank', group: 'Administration', icon: icon(ICONS.money) },
    { to: '/admin/retention', label: 'Retention Policies', shortLabel: 'Retention', group: 'Records & System', icon: icon(ICONS.archive) },
    { to: '/admin/activity-logs', label: 'Activity Logs', shortLabel: 'Activity', group: 'Records & System', icon: icon(ICONS.chart) },
    { to: '/admin/settings', label: 'Scholarship Settings', shortLabel: 'Settings', group: 'Records & System', icon: icon(ICONS.cog) },
];

function EmbeddedHeading({ publish, title, subtitle, hideHeading }) {
    useEffect(() => {
        publish({ title, subtitle, hideHeading: Boolean(hideHeading) });
    }, [publish, title, subtitle, hideHeading]);
    return null;
}

export default function AdminLayout({ children, title, subtitle, hideHeading }) {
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
        <PanelLayout portal="Admin" home="/admin" navItems={NAV} accent="red" sidebar title={title} subtitle={subtitle} hideHeading={hideHeading}>
            {children ?? <Outlet />}
        </PanelLayout>
    );
}
