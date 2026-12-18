/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#050505', 900: '#0a0a0b', 800: '#111113', 700: '#19191c', 600: '#242428', 500: '#35353b' },
        bone: { DEFAULT: '#f4f1ec', dim: '#a9a6a1', mute: '#6d6b68' },
        blood: { DEFAULT: '#e1251b', bright: '#ff3b2f', deep: '#8f130d' },
      },
      fontFamily: {
        display: ['"Anton"', '"Bebas Neue"', 'Impact', '"Arial Narrow Bold"', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      letterSpacing: { stencil: '0.18em' },
    },
  },
  plugins: [],
};
