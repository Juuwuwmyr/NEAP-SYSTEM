import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Give every production build a unique sw.js so installed phones detect the
// new deploy, take control and reload — instead of needing "clear data".
function stampServiceWorker() {
    return {
        name: 'stamp-service-worker',
        apply: 'build',
        closeBundle() {
            const file = path.resolve(__dirname, 'dist/sw.js');
            try {
                const source = readFileSync(file, 'utf8').replace('__BUILD_STAMP__', new Date().toISOString());
                writeFileSync(file, source);
            } catch {
                /* The app still builds if the worker file is missing. */
            }
        },
    };
}

export default defineConfig({
    plugins: [react(), stampServiceWorker()],
    resolve: {
        alias: {
            '@': path.resolve(__dirname, 'src'),
        },
    },
    server: {
        host: '0.0.0.0',
        port: 5174,
    },
    // Keep the bundle runnable on older Safari/WebViews that still visit the
    // portal (Safari 13+/iOS 13+), on top of current Chrome, Edge, Brave and
    // Firefox releases.
    build: {
        target: ['es2019', 'safari13'],
    },
});
