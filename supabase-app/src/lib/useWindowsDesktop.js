import { useEffect, useState } from 'react';

/**
 * True only on Windows at desktop widths (>= 768px) — the same gate that
 * switches the admin/staff panels to the sidebar office shell (PanelLayout).
 * Phones, tablets and other operating systems keep the regular layout, so a
 * page can render an institutional table here and its card list everywhere
 * else without changing what it shows below 768px.
 */
export default function useWindowsDesktop() {
    const [windowsDesktop, setWindowsDesktop] = useState(
        () =>
            typeof window !== 'undefined' &&
            document.documentElement.dataset.os === 'windows' &&
            window.matchMedia('(min-width: 768px)').matches
    );

    useEffect(() => {
        if (typeof window === 'undefined' || document.documentElement.dataset.os !== 'windows') return undefined;
        const query = window.matchMedia('(min-width: 768px)');
        const update = () => setWindowsDesktop(query.matches);
        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);

    return windowsDesktop;
}
