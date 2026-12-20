import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Seeds a page's filter box from router state handed over by the header
 * global search: navigate(to, { state: { search: 'term', tab: 'service' } }).
 * Runs on mount and again whenever the search jumps to the same page.
 */
export function useRouteSearch(onSeed) {
    const location = useLocation();
    const key = location.key;
    const seed = location.state;
    useEffect(() => {
        if (!seed || typeof seed.search !== 'string' || !seed.search) return;
        onSeed(seed.search, seed);
        // onSeed is a fresh closure each render; re-run only on navigation.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
}
