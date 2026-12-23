import { test, expect } from '@playwright/test';

test('local demo opens the app without showing the login screen', async ({ page }) => {
	const demoStatuses: number[] = [];
	page.on('response', (response) => {
		if (response.url().includes('/api/v1/auths/local-demo')) demoStatuses.push(response.status());
	});

	await page.goto('http://localhost:3000/');
	await expect(page).toHaveURL('http://localhost:3000/');
	await expect(page.locator('#main-content')).toBeAttached({ timeout: 60000 });
	expect(demoStatuses).toContain(200);
});

test('logout screen keeps the normal login fallback', async ({ page }) => {
	let demoCalled = false;
	page.on('request', (request) => {
		if (request.url().includes('/api/v1/auths/local-demo')) demoCalled = true;
	});

	await page.goto('http://localhost:3000/auth?state=logout&form=signin');
	await page.waitForLoadState('networkidle');
	await expect(page).toHaveURL(/\/auth\?state=logout&form=signin/);
	expect(demoCalled).toBe(false);
});
