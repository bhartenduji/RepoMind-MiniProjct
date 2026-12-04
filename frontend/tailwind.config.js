/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        workspace: Object.fromEntries(
          ['canvas','surface','raised','ink','secondary','accent','line','active','success','error','warning']
            .map(role => [role, 'var(--ui-' + role + ')'])
        ),
        tealPrimary: 'var(--teal)', tealDeep: 'var(--deep)', mint: 'var(--mint)', aqua: 'var(--aqua)', ink: 'var(--ink)', muted: 'var(--muted)', surface: 'var(--surface)', success: 'var(--success)', warning: 'var(--warning)', danger: 'var(--danger)', info: 'var(--info)',
        repomind: {
          bg: '#F7F8FC',
          surface: '#FFFFFF',
          glass: 'rgba(255, 255, 255, 0.82)',
          border: 'rgba(226, 232, 240, 0.85)',
          'border-strong': '#CBD5E1',
          text: '#1E2238',
          'text-muted': '#64748B',
          primary: '#4F46E5', // Strong Indigo CTA
          'primary-hover': '#4338CA',
          sky: '#38BDF8',
          mint: '#10B981',
          peach: '#FB923C',
          lavender: '#A855F7',
          rose: '#F43F5E',
        },
        slate: {
          50: '#f8fafc',
          100: '#f1f5f9',
          200: '#e2e8f0',
          300: '#cbd5e1',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
          950: '#020617',
        },
      },
      fontFamily: {
        display: ['Plus Jakarta Sans', 'Space Grotesk', 'Inter', 'sans-serif'],
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        '2xl': '20px',
        '3xl': '24px',
        '4xl': '28px',
      },
      boxShadow: {
        panel: 'var(--shadow)',
        'glass': '0 8px 32px 0 rgba(31, 38, 135, 0.06)',
        'glass-hover': '0 14px 40px 0 rgba(99, 102, 241, 0.12)',
        'soft-sm': '0 2px 8px 0 rgba(0, 0, 0, 0.04)',
        'soft-md': '0 6px 20px -2px rgba(15, 23, 42, 0.06)',
        'soft-lg': '0 12px 30px -4px rgba(15, 23, 42, 0.08)',
        'soft-xl': '0 20px 45px -8px rgba(99, 102, 241, 0.14)',
        'clean-card': '0 1px 3px 0 rgba(0, 0, 0, 0.03), 0 8px 24px -4px rgba(0, 0, 0, 0.04)',
        'clean-card-hover': '0 4px 16px 0 rgba(99, 102, 241, 0.08), 0 16px 36px -6px rgba(0, 0, 0, 0.06)',
        'glow-primary': '0 0 25px -4px rgba(79, 70, 229, 0.35)',
      },
      animation: {
        'float-slow': 'floatSlow 6s ease-in-out infinite',
        'pulse-subtle': 'pulseSubtle 4s ease-in-out infinite',
        'spin-slow': 'spinSlow 20s linear infinite',
      },
      keyframes: {
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        pulseSubtle: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.75' },
        },
        spinSlow: {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' },
        },
      },
    },
  },
  plugins: [],
}
