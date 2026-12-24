import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const token = (name: string) => `rgb(var(${name}) / <alpha-value>)`;

export default {
	darkMode: ['class'],
	content: ['./index.html', './src/**/*.{ts,tsx}'],
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: { '2xl': '1400px' }
		},
		extend: {
			colors: {
				border: token('--border'),
				input: token('--input'),
				ring: token('--ring'),
				background: token('--background'),
				foreground: token('--foreground'),
				primary: {
					DEFAULT: token('--primary'),
					foreground: token('--primary-foreground'),
					hover: token('--primary-hover')
				},
				secondary: {
					DEFAULT: token('--secondary'),
					foreground: token('--secondary-foreground')
				},
				destructive: {
					DEFAULT: token('--destructive'),
					foreground: token('--destructive-foreground'),
					hover: token('--destructive-hover')
				},
				muted: {
					DEFAULT: token('--muted'),
					foreground: token('--muted-foreground')
				},
				accent: {
					DEFAULT: token('--accent'),
					foreground: token('--accent-foreground')
				},
				popover: {
					DEFAULT: token('--popover'),
					foreground: token('--popover-foreground')
				},
				card: {
					DEFAULT: token('--card'),
					foreground: token('--card-foreground')
				},
				surface: token('--surface'),
				sidebar: {
					DEFAULT: token('--sidebar'),
					foreground: token('--sidebar-foreground')
				},
				canvas: token('--canvas'),
				graph: token('--graph-bg'),
				navy: token('--navy'),
				ink: token('--ink'),
				overlay: token('--overlay'),
				'on-accent': token('--on-accent'),
				success: {
					DEFAULT: token('--success'),
					fg: token('--success-fg')
				},
				info: {
					DEFAULT: token('--info'),
					fg: token('--info-fg'),
					strong: token('--info-strong'),
					'strong-hover': token('--info-strong-hover')
				},
				warning: {
					DEFAULT: token('--warning'),
					fg: token('--warning-fg'),
					contrast: token('--warning-contrast')
				},
				danger: {
					DEFAULT: token('--danger'),
					fg: token('--danger-fg')
				},
				forest: token('--success'),
				'electric-blue': token('--info'),
				amberwarn: token('--warning'),
				blockred: token('--danger'),
				slate: {
					50: token('--slate-50'),
					100: token('--slate-100'),
					200: token('--slate-200'),
					300: token('--slate-300'),
					400: token('--slate-400'),
					500: token('--slate-500'),
					600: token('--slate-600'),
					700: token('--slate-700'),
					800: token('--slate-800'),
					900: token('--slate-900'),
					950: token('--slate-950')
				}
			},
			borderRadius: {
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			fontFamily: {
				sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
				mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']
			},
			boxShadow: {
				card: 'var(--shadow-card)',
				panel: 'var(--shadow-panel)'
			},
			keyframes: {
				'accordion-down': {
					from: { height: '0' },
					to: { height: 'var(--radix-accordion-content-height)' }
				},
				'accordion-up': {
					from: { height: 'var(--radix-accordion-content-height)' },
					to: { height: '0' }
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out'
			}
		}
	},
	plugins: [animate]
} satisfies Config;
