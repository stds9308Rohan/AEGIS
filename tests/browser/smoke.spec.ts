import { test, expect } from '@playwright/test';

test('local test page opens and responds', async ({ page }) => {
	await page.setContent('<!doctype html><html><body><h1 id="status">ok</h1></body></html>');
	await expect(page.locator('#status')).toHaveText('ok');
	await expect(page).toHaveTitle('');
});
