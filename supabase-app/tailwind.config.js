import forms from '@tailwindcss/forms';

/** @type {import('tailwindcss').Config} */
export default {
    content: ['./index.html', './src/**/*.{js,jsx}'],
    theme: {
        extend: {
            fontFamily: {
                sans: ['Figtree', 'Inter', 'system-ui', 'sans-serif'],
            },
            colors: {
                neap: {
                    navy: '#0E254B',
                    blue: '#143D73',
                    light: '#2C6BA8',
                },
            },
        },
    },
    plugins: [forms],
};
