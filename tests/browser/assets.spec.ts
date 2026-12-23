import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test';

const FRONTEND = 'http://localhost:3000';
const BACKEND = 'http://localhost:8080';

type PngInfo = {
	width: number;
	height: number;
	colorType: number;
	size: number;
};

async function getPng(response: APIResponse): Promise<PngInfo> {
	expect(response.status()).toBe(200);
	expect(response.headers()['content-type']).toContain('image/png');
	const body = await response.body();
	expect(body.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
	expect(body.subarray(12, 16).toString('ascii')).toBe('IHDR');
	return {
		width: body.readUInt32BE(16),
		height: body.readUInt32BE(20),
		colorType: body[25],
		size: body.length
	};
}

async function expectPng(
	request: APIRequestContext,
	url: string,
	width: number,
	height: number,
	colorType: number
): Promise<void> {
	const info = await getPng(await request.get(url));
	expect(info, url).toMatchObject({ width, height, colorType });
	expect(info.size, url).toBeGreaterThan(1000);
}

test('AEGIS brand assets are installed across frontend and backend', async ({ request }) => {
	await expectPng(request, `${FRONTEND}/static/favicon.png`, 512, 512, 6);
	await expectPng(request, `${FRONTEND}/favicon.png`, 512, 512, 6);
	await expectPng(request, `${FRONTEND}/static/favicon-96x96.png`, 96, 96, 6);
	await expectPng(request, `${FRONTEND}/static/apple-touch-icon.png`, 180, 180, 2);
	await expectPng(request, `${FRONTEND}/static/logo.png`, 500, 500, 2);
	await expectPng(request, `${FRONTEND}/static/splash.png`, 500, 500, 6);
	await expectPng(request, `${FRONTEND}/static/splash-dark.png`, 500, 500, 6);
	await expectPng(request, `${FRONTEND}/static/web-app-manifest-192x192.png`, 192, 192, 2);
	await expectPng(request, `${FRONTEND}/static/web-app-manifest-512x512.png`, 512, 512, 2);

	const icoResponse = await request.get(`${FRONTEND}/static/favicon.ico`);
	expect(icoResponse.status()).toBe(200);
	const ico = await icoResponse.body();
	expect(ico.subarray(0, 4).toString('hex')).toBe('00000100');
	expect(ico.readUInt16LE(4)).toBeGreaterThanOrEqual(4);

	const svgResponse = await request.get(`${FRONTEND}/static/favicon.svg`);
	expect(svgResponse.status()).toBe(200);
	expect(svgResponse.headers()['content-type']).toContain('image/svg+xml');
	const svg = await svgResponse.text();
	expect(svg).toContain('width="500" height="500"');
	expect(svg).toContain('data:image/png;base64,');

	const manifest = await (await request.get(`${BACKEND}/manifest.json`)).json();
	expect(manifest.name).toBe('AEGIS');
	expect(manifest.short_name).toBe('AEGIS');
	for (const icon of manifest.icons) {
		await expectPng(request, `${BACKEND}${icon.src}`, 500, 500, 2);
	}

	const siteManifest = await (await request.get(`${FRONTEND}/static/site.webmanifest`)).json();
	expect(siteManifest.name).toBe('AEGIS');
	expect(siteManifest.short_name).toBe('AEGIS');
	for (const icon of siteManifest.icons) {
		await expectPng(
			request,
			`${FRONTEND}${icon.src}`,
			Number(icon.sizes.split('x')[0]),
			Number(icon.sizes.split('x')[0]),
			2
		);
	}

	await expectPng(request, `${BACKEND}/static/logo.png`, 500, 500, 2);
	await expectPng(request, `${BACKEND}/static/favicon.png`, 512, 512, 6);
	await expectPng(request, `${BACKEND}/static/swagger-ui/favicon.png`, 144, 144, 6);
});

test('AEGIS splash screen renders the light and dark brand assets before clearing', async ({
	page
}) => {
	let holdConfig = true;
	await page.route('**/api/config**', async (route) => {
		if (holdConfig) {
			await new Promise((resolve) => setTimeout(resolve, 1500));
		}
		await route.continue();
	});

	const splashLogo = page.locator('#splash-screen #logo');
	const naturalWidth = () =>
		splashLogo.evaluate((image) => {
			const img = image as HTMLImageElement;
			return img.complete ? img.naturalWidth : 0;
		});

	await page.goto(`${FRONTEND}/`, { waitUntil: 'domcontentloaded' });
	await expect(splashLogo).toBeVisible();
	await expect(splashLogo).toHaveAttribute('src', '/static/splash.png');
	await expect.poll(naturalWidth).toBe(500);
	await expect(page.locator('#main-content')).toBeAttached({ timeout: 60000 });
	await expect(page.locator('#splash-screen')).toHaveCount(0);

	holdConfig = false;
	await page.evaluate(() => localStorage.setItem('theme', 'dark'));
	holdConfig = true;
	await page.reload({ waitUntil: 'domcontentloaded' });
	await expect(splashLogo).toBeVisible();
	await expect(splashLogo).toHaveAttribute('src', '/static/splash-dark.png');
	await expect.poll(naturalWidth).toBe(500);
	await expect(page.locator('#main-content')).toBeAttached({ timeout: 60000 });
	await expect(page.locator('#splash-screen')).toHaveCount(0);
});
