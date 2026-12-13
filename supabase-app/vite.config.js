import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
    plugins: [react()],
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
