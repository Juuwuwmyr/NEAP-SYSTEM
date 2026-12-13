/**
 * Single source of truth for "which panel does this role belong to".
 *
 * Every entry point (login form, landing auth modal, landing nav, route guards)
 * must use these helpers so a role can never be sent to another role's panel.
 */

export const ROLE_HOME = {
    student: '/dashboard',
    staff: '/staff',
    admin: '/admin',
};

/** Landing page of the panel that belongs to a role. Unknown/null roles fall back to the student panel. */
export function homePathFor(role) {
    return ROLE_HOME[role] ?? ROLE_HOME.student;
}

/**
 * Prefix owned by each role's panel. Panels never overlap: an admin cannot
 * open the staff or student panel, and staff/students cannot open admin.
 */
export function panelPrefixFor(role) {
    if (role === 'admin') return '/admin';
    if (role === 'staff') return '/staff';
    return '/dashboard';
}

/** Roles allowed to open a given path. Mirrors the <ProtectedRoute allow={...}> table in App.jsx. */
export function rolesAllowedAt(path) {
    if (typeof path !== 'string' || !path.startsWith('/')) return [];
    if (path === '/dashboard' || path.startsWith('/student/') || path === '/apply') return ['student'];
    if (path.startsWith('/admin')) return ['admin'];
    if (path.startsWith('/staff')) return ['staff'];
    return [];
}

/** True when this role may open this path (public paths return false; use it only for post-login redirects). */
export function canRoleOpen(role, path) {
    return rolesAllowedAt(path).includes(role);
}

/**
 * Where to send a user right after signing in: keep the deep link they were
 * trying to reach, but only if their role is actually allowed there.
 */
export function destinationAfterSignIn(role, requestedPath) {
    if (requestedPath && requestedPath !== '/login' && canRoleOpen(role, requestedPath)) {
        return requestedPath;
    }
    return homePathFor(role);
}
