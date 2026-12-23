import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Page } from '@playwright/test';

async function dismissWhatsNew(page: Page) {
	const dialog = page.getByRole('dialog', { name: "What's New in AEGIS" });
	try {
		await dialog.waitFor({ state: 'visible', timeout: 5000 });
	} catch {
		return;
	}
	await expect(dialog).not.toContainText('Open WebUI');
	await dialog.getByRole('button', { name: "Okay, Let's Go!" }).click();
	await expect(dialog).toBeHidden();
}

test('visible branding and metadata use AEGIS', async ({ page, request }) => {
	await page.goto('http://localhost:3000/');
	await expect(page.locator('#main-content')).toBeAttached({ timeout: 60000 });
	await expect(page.locator('#sidebar-webui-name')).toHaveText('AEGIS', { timeout: 60000 });
	await expect(page).toHaveTitle(/AEGIS/);
	await dismissWhatsNew(page);
	expect(await page.locator('body').innerText()).not.toContain('Open WebUI');

	const manifest = await (await request.get('http://localhost:8080/manifest.json')).json();
	expect(manifest.name).toBe('AEGIS');
	expect(manifest.short_name).toBe('AEGIS');

	const opensearch = await (await request.get('http://localhost:3000/opensearch.xml')).text();
	expect(opensearch).toContain('<ShortName>AEGIS</ShortName>');
	expect(opensearch).toContain('<Description>Search AEGIS</Description>');

	const changelog = await (await request.get('http://localhost:8080/api/changelog')).text();
	expect(changelog).not.toContain('Open WebUI');
});

test('navigation and chat input still work', async ({ page }) => {
	await page.goto('http://localhost:3000/');
	await expect(page.locator('#sidebar-webui-name')).toHaveText('AEGIS', { timeout: 60000 });
	await dismissWhatsNew(page);

	await page.getByRole('link', { name: 'Workspace' }).first().click();
	await expect(page).toHaveURL(/\/workspace\/models\/?$/);
	await expect(page.locator('#sidebar-webui-name')).toHaveText('AEGIS');
	expect(await page.locator('body').innerText()).not.toContain('Open WebUI');

	await page.getByRole('link', { name: 'New Chat' }).first().click();
	await expect(page).toHaveURL(/\/$/);
	const input = page.locator('#chat-input');
	await expect(input).toBeVisible({ timeout: 60000 });
	await input.click();
	await page.keyboard.type('Hello AEGIS');
	await expect(input).toContainText('Hello AEGIS');
	await expect(page.locator('#send-message-button')).toBeVisible();
});

test('localized visible strings use AEGIS while preserving the license notice', async () => {
	const localesDir = join(process.cwd(), 'src/lib/i18n/locales');
	const licenseNoticeKey = 'Full license texts ship with Open WebUI and alongside each package.';
	const oldBrand = /webui/i;
	const placeholder = /\{\{[^{}]+\}\}/g;
	const locales = readdirSync(localesDir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name);
	const english = JSON.parse(readFileSync(join(localesDir, 'en-US', 'translation.json'), 'utf8'));
	const brandKeys = Object.entries(english)
		.filter(([, value]) => typeof value === 'string' && value.includes('AEGIS'))
		.map(([key]) => key);
	const optionalBrandKeys = new Set([
		'settings.admin.codeExecution.codeExecutionJupyterAuth.description',
		'settings.admin.codeExecution.codeInterpreterJupyterAuth.description',
		'Your entire contribution will go directly to the plugin developer; Open WebUI does not take any percentage. However, the chosen funding platform might have its own fees.'
	]);
	const violations: string[] = [];

	expect(locales.length).toBeGreaterThanOrEqual(64);

	for (const locale of locales) {
		const translations = JSON.parse(
			readFileSync(join(localesDir, locale, 'translation.json'), 'utf8')
		);
		if (!String(translations[licenseNoticeKey] ?? '').includes('Open WebUI')) {
			violations.push(`${locale}: license notice missing Open WebUI attribution`);
		}

		for (const [key, value] of Object.entries(translations)) {
			if (key === licenseNoticeKey || typeof value !== 'string') continue;
			if (oldBrand.test(value.replace(placeholder, '').replaceAll('WEBUI_URL', ''))) {
				violations.push(`${locale}: ${key} => ${value}`);
			}
			if (brandKeys.includes(key) && !optionalBrandKeys.has(key) && !value.includes('AEGIS')) {
				violations.push(`${locale}: ${key} is missing AEGIS => ${value}`);
			}
		}
	}

	expect(violations).toEqual([]);
});
