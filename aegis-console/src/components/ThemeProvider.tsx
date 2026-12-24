import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'aegis.theme.v1';

interface ThemeContextValue {
	preference: ThemePreference;
	resolvedTheme: ResolvedTheme;
	setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemePreference(value: unknown): value is ThemePreference {
	return value === 'light' || value === 'dark' || value === 'system';
}

export function getStoredThemePreference(): ThemePreference {
	if (typeof window === 'undefined') return 'dark';
	try {
		const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
		return isThemePreference(stored) ? stored : 'dark';
	} catch {
		return 'dark';
	}
}

export function resolveThemePreference(preference: ThemePreference): ResolvedTheme {
	if (preference !== 'system') return preference;
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'dark';
	return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyThemePreference(preference: ThemePreference): ResolvedTheme {
	const resolved = resolveThemePreference(preference);
	if (typeof document !== 'undefined') {
		const root = document.documentElement;
		root.classList.toggle('dark', resolved === 'dark');
		root.style.colorScheme = resolved;
		root.dataset.theme = resolved;
	}
	return resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
	const [preference, setPreferenceState] = useState<ThemePreference>(() => getStoredThemePreference());
	const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
		resolveThemePreference(getStoredThemePreference())
	);

	useEffect(() => {
		const resolved = applyThemePreference(preference);
		setResolvedTheme(resolved);

		if (preference !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
			return;
		}
		const media = window.matchMedia('(prefers-color-scheme: dark)');
		const handleChange = () => {
			setResolvedTheme(applyThemePreference('system'));
		};
		media.addEventListener('change', handleChange);
		return () => media.removeEventListener('change', handleChange);
	}, [preference]);

	const setPreference = useCallback((next: ThemePreference) => {
		setPreferenceState(next);
		try {
			window.localStorage.setItem(THEME_STORAGE_KEY, next);
		} catch {
			// Theme still applies for this session if storage is unavailable.
		}
		const resolved = applyThemePreference(next);
		setResolvedTheme(resolved);
	}, []);

	const value = useMemo(
		() => ({ preference, resolvedTheme, setPreference }),
		[preference, resolvedTheme, setPreference]
	);

	return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
	const context = useContext(ThemeContext);
	if (!context) throw new Error('useTheme must be used within a ThemeProvider.');
	return context;
}
