/**
 * Tiny AJAX cache for panel data.
 *
 * Panels are a single-page app, but every page currently re-queries Supabase
 * when it mounts. This cache lets a revisited page paint immediately with the
 * last response while a short TTL keeps lists fresh. Any write (audit-logged
 * action or a mutation helper) clears the cache so the next read is current.
 */

const store = new Map();
const DEFAULT_TTL = 20_000;

/**
 * Return a cached promise/value, or run the loader and remember its result.
 * Concurrent callers share one in-flight request.
 */
export function cached(key, loader, ttl = DEFAULT_TTL) {
    const now = Date.now();
    const entry = store.get(key);

    if (entry) {
        if (entry.pending) return entry.pending;
        if (now - entry.at < ttl) return Promise.resolve(entry.value);
    }

    const pending = loader()
        .then((value) => {
            store.set(key, { value, at: Date.now(), pending: null });
            return value;
        })
        .catch((error) => {
            store.delete(key);
            throw error;
        });

    store.set(key, { ...(entry ?? {}), pending });
    return pending;
}

/** Drop cached reads after a write so the next page shows the new state. */
export function invalidateData(prefix) {
    if (!prefix) {
        store.clear();
        return;
    }
    for (const key of [...store.keys()]) {
        if (key.startsWith(prefix)) store.delete(key);
    }
}

/**
 * Synchronous peek at the last successful response (no request started).
 * Lets a page paint cached rows on its very first render — even while a
 * background revalidation is still pending — instead of flashing a skeleton.
 */
export function peekCached(key) {
    const entry = store.get(key);
    if (!entry || entry.value === undefined) return null;
    return { value: entry.value, at: entry.at };
}
