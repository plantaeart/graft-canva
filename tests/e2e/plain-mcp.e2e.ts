import { expect, test } from '@playwright/test';
import { AUTH, CANVA_MCP_ID, login, openModule, send } from './helpers.ts';

type McpRow = { id: string; name: string; signedIn: boolean; graft?: { name: string; approval: string } };

test('T-CANVA-E2E-001 the Graft’s Canva server is listed read-only under the Graft with Sign in, a chat cannot load the Graft before sign-in, and nothing signs in by itself', async ({ page, request }) => {
	await login(page);

	// Listed under its Graft with the label of afe.yaml, not signed in; it cannot be edited or removed (it changes in the Graft only).
	const rows = async () => ((await (await request.get('/api/connections', { headers: AUTH })).json()) as { mcps: McpRow[] }).mcps;
	// The Graft's servers are read when AFE has loaded it, a moment after the page.
	await expect.poll(async () => (await rows()).map((m) => m.id), { timeout: 60_000 }).toContain(CANVA_MCP_ID);
	expect((await rows()).find((m) => m.id === CANVA_MCP_ID)).toMatchObject({ name: 'Canva', signedIn: false, graft: { name: 'Canva' } });
	const patch = await request.patch('/api/connections/mcp', { headers: AUTH, data: { id: CANVA_MCP_ID, scope: 'user', name: 'Mine' } });
	expect(patch.status()).toBe(404);
	const gone = await request.delete(`/api/connections/mcp?id=${encodeURIComponent(CANVA_MCP_ID)}&scope=user`, { headers: AUTH });
	expect(gone.status()).toBe(404);

	// In the MCP module: a card under the Graft, to sign in to, with no key slot to fill.
	await openModule(page, 'MCP & API keys');
	const region = page.getByRole('region', { name: 'MCP & API keys' });
	await region.getByRole('tab', { name: /MCP servers/ }).click();
	await expect(region.getByRole('heading', { name: 'From Graft Canva' })).toBeVisible();
	await expect(region.getByText('Canva', { exact: true }).first()).toBeVisible();
	await expect(region.getByRole('button', { name: 'Sign in' })).toBeVisible();

	// The Graft requires the Canva server: before sign-in a chat cannot load it, says why, and nothing signs in by itself.
	const created = await request.post('/api/sessions', { headers: AUTH, data: { grafts: ['graft-canva'] } });
	const { sessionId } = (await created.json()) as { sessionId: string };
	await page.goto(`/?s=${sessionId}`);
	await send(page, 'mcplist');
	await expect(page.getByRole('alert').filter({ hasText: /needs its canva server to be ready/ })).toBeVisible();
	expect((await rows()).find((m) => m.id === CANVA_MCP_ID)?.signedIn).toBe(false);
});
