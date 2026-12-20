/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Hanken Grotesk', 'Plus Jakarta Sans', 'DM Sans', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['Hanken Grotesk', 'Space Grotesk', 'Plus Jakarta Sans', 'sans-serif'],
        avant: ['Fraunces', 'Syne', 'serif'],
        serif: ['Fraunces', 'Georgia', 'Times New Roman', 'serif'],
        mono: ['JetBrains Mono', 'IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: 'rgb(var(--bg-canvas-rgb) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface-rgb) / <alpha-value>)',
        subtle: 'rgb(var(--bg-subtle-rgb) / <alpha-value>)',
        elevated: 'rgb(var(--bg-elevated-rgb) / <alpha-value>)',
        ink: 'rgb(var(--text-primary-rgb) / <alpha-value>)',
        secondary: 'rgb(var(--text-secondary-rgb) / <alpha-value>)',
        muted: 'rgb(var(--text-muted-rgb) / <alpha-value>)',
        amethyst: {
          DEFAULT: 'rgb(var(--brand-purple-rgb) / <alpha-value>)',
          soft: 'rgb(var(--brand-purple-soft-rgb) / <alpha-value>)',
        },
        border: {
          DEFAULT: 'rgb(var(--border-default-rgb) / <alpha-value>)',
          strong: 'rgb(var(--border-strong-rgb) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent-rgb) / <alpha-value>)',
          hover: 'rgb(var(--accent-hover-rgb) / <alpha-value>)',
          soft: 'rgb(var(--accent-soft-rgb) / <alpha-value>)',
          foreground: 'rgb(var(--accent-foreground-rgb) / <alpha-value>)',
        },
        risk: {
          low: 'rgb(var(--risk-low-rgb) / <alpha-value>)',
          'low-bg': 'rgb(var(--risk-low-bg-rgb) / <alpha-value>)',
          'low-border': 'rgb(var(--risk-low-border-rgb) / <alpha-value>)',
          moderate: 'rgb(var(--risk-moderate-rgb) / <alpha-value>)',
          'moderate-bg': 'rgb(var(--risk-moderate-bg-rgb) / <alpha-value>)',
          'moderate-border': 'rgb(var(--risk-moderate-border-rgb) / <alpha-value>)',
          high: 'rgb(var(--risk-high-rgb) / <alpha-value>)',
          'high-bg': 'rgb(var(--risk-high-bg-rgb) / <alpha-value>)',
          'high-border': 'rgb(var(--risk-high-border-rgb) / <alpha-value>)',
          critical: 'rgb(var(--risk-critical-rgb) / <alpha-value>)',
          'critical-bg': 'rgb(var(--risk-critical-bg-rgb) / <alpha-value>)',
          'critical-border': 'rgb(var(--risk-critical-border-rgb) / <alpha-value>)',
        },
      },
      boxShadow: {
        subtle: 'var(--shadow-subtle)',
        card: 'var(--shadow-card)',
        popover: 'var(--shadow-popover)',
      },
      borderRadius: {
        sm: '6px',
        md: '8px',
        lg: '10px',
        xl: '12px',
      },
    },
  },
  plugins: [],
};
