import { expect, type Page } from '@playwright/test';

export const TOKEN = 'e2e';
export const AUTH = { authorization: `Bearer ${TOKEN}` };
/** The id AFE gives the Graft's Canva server: graft:<graft id>:<name in .mcp.json>. */
export const CANVA_MCP_ID = 'graft:graft-canva:canva';

export async function login(page: Page) {
	await page.goto(`/?token=${TOKEN}`);
	await expect(page.getByRole('heading', { name: 'Got a crazy idea?' })).toBeVisible();
}

export async function send(page: Page, text: string) {
	await page.getByRole('textbox', { name: 'Message' }).fill(text);
	await page.getByRole('textbox', { name: 'Message' }).press('Enter');
}

/** Open a module's page from the sidebar's Modules menu. */
export async function openModule(page: Page, name: string) {
	const nav = page.getByRole('navigation', { name: 'Chats' });
	await nav.getByRole('button', { name: 'Modules', exact: true }).click();
	await nav.getByRole('dialog', { name: 'Modules', exact: true }).getByRole('button', { name, exact: true }).click();
}
