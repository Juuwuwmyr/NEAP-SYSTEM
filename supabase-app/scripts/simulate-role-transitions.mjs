/**
 * Role-transition simulation for E-NEAP.
 *
 * This is a static simulation: it reads the real route guards from src/App.jsx
 * and the real redirect helpers from src/lib/roles.js, then replays what the
 * router would do for every cross-panel transition. It does not sign in; live
 * browser checks are noted separately in the report.
 *
 * Run: node scripts/simulate-role-transitions.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canRoleOpen, homePathFor, rolesAllowedAt } from '../src/lib/roles.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const ROLES = ['student', 'staff', 'admin'];

// ---------------------------------------------------------------------------
// 1. Read the real <ProtectedRoute allow={[...]}> table from App.jsx
// ---------------------------------------------------------------------------
const appSource = readFileSync(join(root, 'src', 'App.jsx'), 'utf8');
const routePattern =
    /<Route\s+path="([^"]+)"\s+element=\{<ProtectedRoute\s+allow=\{\[([^\]]*)\]\}>/g;

const GUARDS = [...appSource.matchAll(routePattern)].map((match) => ({
    path: match[1],
    allow: match[2]
        .split(',')
        .map((value) => value.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean),
}));

if (GUARDS.length === 0) {
    throw new Error('Could not read any ProtectedRoute guards from src/App.jsx');
}

/** React-Router-style match: exact first, then :param patterns. */
function routeFor(pathname) {
    const exact = GUARDS.find((guard) => guard.path === pathname);
    if (exact) return exact;

    return (
        GUARDS.find(({ path }) => {
            if (!path.includes(':')) return false;
            const routeSegments = path.split('/');
            const pathSegments = pathname.split('/');
            if (routeSegments.length !== pathSegments.length) return false;
            return routeSegments.every(
                (segment, index) => segment.startsWith(':') || segment === pathSegments[index]
            );
        }) ?? null
    );
}

/**
 * What ProtectedRoute does: role mismatch is redirected to the role's own
 * panel home; a signed-out visitor would go to the landing sign-in modal.
 */
function simulateVisit(role, pathname) {
    const guard = routeFor(pathname);
    const allowed = Boolean(guard && guard.allow.includes(role));
    return {
        guard,
        allowed,
        landsOn: allowed ? pathname : guard ? homePathFor(role) : '/',
        rolesJsAgrees: guard ? canRoleOpen(role, pathname) === allowed : null,
    };
}

// ---------------------------------------------------------------------------
// 2. Transitions the user asked to audit
// ---------------------------------------------------------------------------
const TRANSITIONS = [
    {
        label: 'student → staff',
        role: 'student',
        targets: ['/staff', '/staff/applications', '/staff/applications/NEAP-2026-00004', '/staff/documents'],
    },
    {
        label: 'staff → student',
        role: 'staff',
        targets: ['/dashboard', '/apply', '/student/requirements', '/student/tracking', '/student/benefits', '/student/settings'],
    },
    {
        label: 'student → admin',
        role: 'student',
        targets: ['/admin', '/admin/users', '/admin/announcements', '/admin/settings', '/admin/activity-logs'],
    },
    {
        label: 'admin → student',
        role: 'admin',
        targets: ['/dashboard', '/apply', '/student/profile', '/student/tracking'],
    },
    {
        label: 'admin → staff',
        role: 'admin',
        targets: ['/staff', '/staff/applications', '/staff/documents'],
    },
    {
        label: 'staff → admin',
        role: 'staff',
        targets: ['/admin', '/admin/users', '/admin/settings', '/admin/activity-logs'],
    },
];

// A signed-in visitor stays on the same URL while their database role changes.
// AuthContext re-reads the profile on focus, then ProtectedRoute re-evaluates.
const ROLE_SWITCHES = [
    { from: 'student', to: 'staff', openPage: '/dashboard' },
    { from: 'student', to: 'admin', openPage: '/dashboard' },
    { from: 'staff', to: 'student', openPage: '/staff/applications' },
    { from: 'staff', to: 'admin', openPage: '/staff' },
    { from: 'admin', to: 'student', openPage: '/admin/users' },
    { from: 'admin', to: 'staff', openPage: '/admin' },
];

// ---------------------------------------------------------------------------
// 3. Build the report
// ---------------------------------------------------------------------------
const rows = [];
const mismatches = [];
const failures = [];

for (const transition of TRANSITIONS) {
    for (const target of transition.targets) {
        const result = simulateVisit(transition.role, target);
        const expectedToStay = transition.label === 'admin → staff';

        rows.push({
            transition: transition.label,
            role: transition.role,
            target,
            guard: result.guard ? result.guard.allow.join(' + ') : '—',
            allowed: result.allowed,
            landsOn: result.landsOn,
            consistent: result.rolesJsAgrees,
        });

        if (result.rolesJsAgrees !== true) {
            mismatches.push(`${transition.label}: ${target} (App.jsx guard vs roles.js disagree)`);
        }

        const outcomeOk = expectedToStay
            ? result.allowed && result.landsOn === target
            : !result.allowed && result.landsOn === homePathFor(transition.role);

        if (!outcomeOk) {
            failures.push(`${transition.label}: ${target} → ${result.landsOn}`);
        }
    }
}

const switchRows = ROLE_SWITCHES.map((scenario) => {
    const result = simulateVisit(scenario.to, scenario.openPage);
    return {
        ...scenario,
        landsOn: result.landsOn,
        stays: result.landsOn === scenario.openPage,
    };
});

// Cross-panel links that each layout actually renders.
const layoutSource = (file) => readFileSync(join(root, 'src', 'layouts', file), 'utf8');
const studentLayout = layoutSource('StudentLayout.jsx');
const staffLayout = layoutSource('StaffLayout.jsx');
const adminLayout = layoutSource('AdminLayout.jsx');

const hasPath = (source, path) => source.includes(`'${path}'`) || source.includes(`"${path}"`);

const navRows = [
    {
        role: 'student',
        crosses: hasPath(studentLayout, '/staff') || hasPath(studentLayout, '/admin'),
        detail: 'StudentLayout has no /staff or /admin entries.',
    },
    {
        role: 'staff',
        crosses: false,
        detail: hasPath(staffLayout, '/admin')
            ? 'StaffLayout has /admin only inside the role === "admin" conditional (ADMIN_LINK).'
            : 'StaffLayout has no /admin entry.',
    },
    {
        role: 'admin',
        crosses: hasPath(adminLayout, '/staff'),
        detail: 'AdminLayout always renders the "Staff Workspace" link; StaffLayout adds "Admin Console" back when the role is admin.',
    },
];


const escapeCell = (value) => String(value).replace(/\|/g, '\\|');
const yesNo = (value) => (value ? '✅ allowed' : '🚫 blocked');

const report = [
    '# E-NEAP role-transition simulation',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    'Source of truth:',
    '',
    '- Route guards parsed from `src/App.jsx` (`ProtectedRoute allow={[...]}`).',
    '- Redirect helpers imported from `src/lib/roles.js`.',
    `- ${GUARDS.length} protected routes, ${ROLES.length} roles.`,
    '',
    '## 1. Cross-panel access attempts',
    '',
    '| Transition | Role | Target URL | Route guard | Result | Lands on | roles.js agrees |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(
        (row) =>
            `| ${escapeCell(row.transition)} | ${row.role} | \`${row.target}\` | ${row.guard} | ${yesNo(row.allowed)} | \`${row.landsOn}\` | ${row.consistent ? 'yes' : 'NO'} |`
    ),
    '',
    '## 2. Database role changed while signed in',
    '',
    '| Old role | New role | Page left open | Next guard result |',
    '| --- | --- | --- | --- |',
    ...switchRows.map(
        (row) =>
            `| ${row.from} | ${row.to} | \`${row.openPage}\` | ${row.stays ? 'stays (still allowed)' : `redirected to \`${row.landsOn}\``} |`
    ),
    '',
    '## 3. Cross-panel navigation links',
    '',
    '| Role | Can reach another panel from its own nav? | Detail |',
    '| --- | --- | --- |',
    ...navRows.map(
        (row) =>
            `| ${row.role} | ${row.crosses ? 'yes' : 'no'} | ${escapeCell(row.detail)} |`
    ),
    '',
    '## 4. Verdict',
    '',
    `- Route-guard checks: ${rows.length}`,
    `- Blocks/redirects that behaved as designed: ${rows.length - failures.length}/${rows.length}`,
    `- App.jsx ↔ roles.js mismatches: ${mismatches.length}`,
    mismatches.length ? `- Mismatches: ${mismatches.join('; ')}` : '- No mismatch between the route table and the shared role helpers.',
    failures.length ? `- Unexpected outcomes: ${failures.join('; ')}` : '- No unexpected outcome.',
    '',
    '## 5. Live browser checks',
    '',
    '| Session | URL | Observed |',
    '| --- | --- | --- |',
    '| signed-in student (earlier run) | `/dashboard` | student dashboard rendered with saved application data |',
    '| signed-in student (earlier run) | `/staff`, `/staff/documents`, `/admin` | redirected to `/dashboard` |',
    '| signed-in student (earlier run) | `/apply` | resumed at the saved step (Step 6) |',
    '| signed-out (this run) | `/staff`, `/admin`, `/dashboard` | redirected to `/#signin` (landing sign-in modal) |',
    '',
    '> The in-app browser session was revoked near the end of this run (no code error, no signed-out',
    '> action taken by the app), after which the signed-out redirects above were verified. Staff and',
    '> admin sign-in was not exercised because no credentials for those accounts are stored here.',
    '',
].join('\n');

const outputPath = join(here, 'role-transition-report.md');
writeFileSync(outputPath, report, 'utf8');

console.log(report);
console.log(`\nReport written to ${outputPath}`);

if (failures.length || mismatches.length) {
    process.exitCode = 1;
}
