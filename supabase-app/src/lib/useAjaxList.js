import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Cache-first list loader for panel pages (the "AJAX" feel).
 *
 * - Reads the last successful response synchronously via `peek` so a revisited
 *   page paints its rows on the very first render — no skeleton flash.
 * - Revalidates in the background through `load` (which itself is cached), so
 *   rows update in place when fresher data arrives.
 * - Switching keys keeps the previous rows only when the new key is cached;
 *   otherwise it reports `loading` so the page can show an inline loading row
 *   instead of swapping the whole screen for a skeleton.
 * - `refreshing` is true while a request is in flight with rows on screen, so
 *   the page can dim the table and show a thin progress bar.
 *
 * `load` and `peek` must be module-stable functions (they receive the key).
 */
export default function useAjaxList(key, load, peek, enabled = true) {
    const activeKey = enabled && key ? String(key) : '';
    const [state, setState] = useState(() => {
        const initial = activeKey ? peek(activeKey) : null;
        return {
            key: activeKey,
            rows: initial ?? [],
            loading: Boolean(activeKey) && initial === null,
            refreshing: false,
            error: '',
        };
    });
    const requestRef = useRef(0);
    const snapshotRef = useRef({ key: activeKey, rows: state.rows });

    const fetchRows = useCallback(
        (targetKey) => {
            const requestId = ++requestRef.current;
            const known = snapshotRef.current;
            const cachedRows = peek(targetKey);
            const rows = cachedRows !== null ? cachedRows : known.key === targetKey ? known.rows : [];
            const hasRows = cachedRows !== null || rows.length > 0;
            snapshotRef.current = { key: targetKey, rows };
            setState({ key: targetKey, rows, loading: !hasRows, refreshing: hasRows, error: '' });
            return Promise.resolve()
                .then(() => load(targetKey))
                .then((next) => {
                    if (requestId !== requestRef.current) return null;
                    const fresh = next ?? [];
                    snapshotRef.current = { key: targetKey, rows: fresh };
                    setState({ key: targetKey, rows: fresh, loading: false, refreshing: false, error: '' });
                    return fresh;
                })
                .catch((loadError) => {
                    if (requestId !== requestRef.current) return null;
                    const rawMessage = loadError?.message ?? (loadError ? String(loadError) : '');
                    const message = rawMessage || 'Something went wrong.';
                    setState((prev) => ({
                        key: targetKey,
                        rows: prev.key === targetKey ? prev.rows : [],
                        loading: false,
                        refreshing: false,
                        error: message,
                    }));
                    return null;
                });
        },
        [load, peek]
    );

    useEffect(() => {
        if (!activeKey) {
            requestRef.current += 1;
            snapshotRef.current = { key: '', rows: [] };
            setState({ key: '', rows: [], loading: false, refreshing: false, error: '' });
            return;
        }
        fetchRows(activeKey);
    }, [activeKey, fetchRows]);

    const reload = useCallback(
        () => (activeKey ? fetchRows(activeKey) : Promise.resolve(null)),
        [activeKey, fetchRows]
    );

    const synced = state.key === activeKey;
    return {
        rows: synced ? state.rows : [],
        loading: Boolean(activeKey) && (!synced || state.loading),
        refreshing: synced && state.refreshing,
        error: synced ? state.error : '',
        reload,
    };
}
