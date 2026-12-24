import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	THEME_STORAGE_KEY,
	applyThemePreference,
	getStoredThemePreference,
	resolveThemePreference
} from '../ThemeProvider';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('theme preference', () => {
	it('uses a valid stored preference and falls back to dark', () => {
		const getItem = vi.fn(() => 'light');
		vi.stubGlobal('window', { localStorage: { getItem } });
		expect(getStoredThemePreference()).toBe('light');
		expect(getItem).toHaveBeenCalledWith(THEME_STORAGE_KEY);

		vi.stubGlobal('window', { localStorage: { getItem: () => null } });
		expect(getStoredThemePreference()).toBe('dark');

		vi.stubGlobal('window', { localStorage: { getItem: () => 'neon' } });
		expect(getStoredThemePreference()).toBe('dark');

		vi.stubGlobal('window', {
			localStorage: {
				getItem: () => {
					throw new Error('blocked');
				}
			}
		});
		expect(getStoredThemePreference()).toBe('dark');
	});

	it('resolves system against prefers-color-scheme and keeps explicit choices', () => {
		vi.stubGlobal('window', {
			matchMedia: vi.fn(() => ({ matches: true }))
		});
		expect(resolveThemePreference('system')).toBe('dark');
		expect(resolveThemePreference('light')).toBe('light');

		vi.stubGlobal('window', {
			matchMedia: vi.fn(() => ({ matches: false }))
		});
		expect(resolveThemePreference('system')).toBe('light');
		expect(resolveThemePreference('dark')).toBe('dark');
	});

	it('toggles the dark class and color scheme on the document root', () => {
		const classes = new Set<string>();
		const root = {
			classList: {
				toggle: (name: string, force: boolean) => (force ? classes.add(name) : classes.delete(name))
			},
			style: { colorScheme: '' },
			dataset: {} as Record<string, string>
		};
		vi.stubGlobal('document', { documentElement: root });

		expect(applyThemePreference('dark')).toBe('dark');
		expect(classes.has('dark')).toBe(true);
		expect(root.style.colorScheme).toBe('dark');
		expect(root.dataset.theme).toBe('dark');

		expect(applyThemePreference('light')).toBe('light');
		expect(classes.has('dark')).toBe(false);
		expect(root.style.colorScheme).toBe('light');
		expect(root.dataset.theme).toBe('light');
	});
});
