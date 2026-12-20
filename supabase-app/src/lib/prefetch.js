import {
    fetchActivityLogs,
    fetchAdminEligibilityCriteria,
    fetchAdminGrantPrograms,
    fetchAllAnnouncements,
    fetchGrantAllocations,
    fetchAllProfiles,
    fetchKnownCapabilities,
    fetchPeriodRequirements,
    fetchProgramPeriods,
    fetchRetentionPolicies,
    fetchSettings,
    fetchStaffApplications,
} from './data';

/**
 * Route → data prefetch registry for the Windows desktop sidebar.
 *
 * Hovering or focusing a sidebar link warms the same queryCache keys the page
 * reads on mount, so the click lands on rows that are already in memory and
 * the page paints without a loading state.
 */

function defaultPeriodId(periods) {
    const list = Array.isArray(periods) ? periods : [];
    const open = list.find((period) => period.status === 'open');
    const first = open ?? list[0];
    return first ? String(first.id) : '';
}

async function prefetchPeriodRows(loadRows) {
    const periods = await fetchProgramPeriods();
    const id = defaultPeriodId(periods);
    return id ? loadRows(id) : periods;
}

const ROUTES = {
    '/admin/periods': () => fetchProgramPeriods(),
    '/admin/requirements': () => prefetchPeriodRows(fetchPeriodRequirements),
    '/admin/criteria': () => prefetchPeriodRows(fetchAdminEligibilityCriteria),
    '/admin/grants': () => Promise.all([prefetchPeriodRows(fetchAdminGrantPrograms), fetchGrantAllocations()]),
    '/admin/users': () => Promise.all([fetchAllProfiles(), fetchStaffApplications(), fetchKnownCapabilities().catch(() => [])]),
    '/admin/announcements': () => fetchAllAnnouncements(),
    '/admin/retention': () => fetchRetentionPolicies(),
    '/admin/activity-logs': () => fetchActivityLogs({ limit: 500 }),
    '/admin/settings': () => fetchSettings(),
};

const recent = new Map();
const THROTTLE_MS = 2500;

/** Fire-and-forget warm-up for a known panel route (no-op elsewhere). */
export function prefetchRoute(path) {
    const run = ROUTES[path];
    if (!run) return;
    const now = Date.now();
    if (now - (recent.get(path) ?? 0) < THROTTLE_MS) return;
    recent.set(path, now);
    Promise.resolve()
        .then(run)
        .catch(() => {});
}
