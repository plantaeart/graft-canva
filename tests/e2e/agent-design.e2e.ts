import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { login, openModule, send } from './helpers.ts';

// A scripted engine (tests/fixtures/canva-agent.ts) plays the agent over the fake Canva server (tests/fixtures/fake-canva-mcp.ts).
const calls = (): string[] =>
	(() => {
		try {
			return readFileSync(process.env.CANVA_E2E_LOG!, 'utf8');
		} catch {
			return '';
		}
	})()
		.split('\n')
		.filter(Boolean)
		.map((line) => (JSON.parse(line) as { tool: string }).tool);

const cards = (page: Page) => page.getByRole('group', { name: /Fake design dg-/ });

test('T-CANVA-E2E-002 the user answers the questions, confirms the brief, picks a candidate and asks for a change, and sees a design card each time', async ({ page }) => {
	await login(page);
	const before = calls().length;

	// Clickable questions first: nothing is called on Canva's server while the brief is not confirmed.
	await send(page, 'ask two');
	const form = page.getByRole('group', { name: 'Question' });
	const next = form.getByRole('button', { name: 'Next' });
	await expect(form.getByText('Color', { exact: true })).toBeVisible();
	await next.click();
	await form.getByRole('radio', { name: 'Large' }).click();
	await next.click();
	await form.getByRole('button', { name: 'Send answers' }).click();
	await expect(page.getByText(/answered:.*large/)).toBeVisible();
	expect(calls()).toHaveLength(before);

	// The brief is confirmed: candidates come back and nobody picked one, so no design (no card) exists yet.
	await send(page, 'Confirm the brief');
	await expect(page.getByText(/Which one do you want\?/)).toBeVisible();
	expect(calls().slice(before)).toEqual(['generate-design']);
	await expect(cards(page)).toHaveCount(0);

	// The user picks the second candidate: the design is created and shown as a card.
	await send(page, 'I pick candidate 2');
	await expect(cards(page)).toHaveCount(1);
	const created = cards(page).first();
	await expect(created.getByRole('heading', { name: 'Fake design dg-2' })).toBeVisible();
	await expect(created.getByText('Created', { exact: true })).toBeVisible();
	await expect(created.getByRole('link', { name: 'Open in Canva' })).toHaveAttribute('href', /^https:\/\/www\.canva\.com\/d\/DAFFAKE\d+_EDIT$/);
	await expect(created.getByRole('button', { name: 'Resize' })).toBeEnabled();

	// A change the user asks for: the transaction runs, then a second card says Edited.
	await send(page, 'Use this headline: Spring is here');
	await expect(cards(page)).toHaveCount(2);
	await expect(cards(page).nth(1).getByText('Edited', { exact: true })).toBeVisible();
	await expect(cards(page).nth(1).getByRole('button', { name: 'Resize' })).toBeEnabled();
	expect(calls().slice(before)).toEqual([
		'generate-design',
		'create-design-from-candidate',
		'start-editing-transaction',
		'perform-editing-operations',
		'commit-editing-transaction'
	]);

	// Refine on the latest card sends its message as the user.
	await cards(page).nth(1).getByRole('button', { name: 'Change colours' }).click();
	await expect(page.getByText(/Change the colours of my Canva design "Fake design dg-2"/).first()).toBeVisible();
	await expect(cards(page).nth(1).getByRole('button', { name: 'Resize' })).toBeDisabled();
});

test('T-CANVA-E2E-003 a design the agent recorded shows in the Designs list and is still there after a reload', async ({ page }) => {
	await login(page);
	await send(page, 'Confirm the brief');
	await expect(page.getByText(/Which one do you want\?/)).toBeVisible();
	await send(page, 'I pick candidate 1');
	await expect(cards(page).first().getByRole('heading', { name: 'Fake design dg-1' })).toBeVisible();

	await openModule(page, 'Designs');
	const list = page.getByRole('list', { name: 'Designs' });
	await expect(list.getByRole('heading', { name: 'Fake design dg-1' })).toBeVisible();
	await expect(list.getByRole('link', { name: 'Open in Canva' }).first()).toHaveAttribute('href', /^https:\/\/www\.canva\.com\/d\//);
	// With a record there is no setup notice.
	await expect(page.getByText('Turn on the Canva server and sign in')).toHaveCount(0);

	await page.reload();
	await openModule(page, 'Designs');
	await expect(page.getByRole('list', { name: 'Designs' }).getByRole('heading', { name: 'Fake design dg-1' })).toBeVisible();

	// Delete removes the record only; the list is empty of it afterwards.
	const row = page.getByRole('listitem').filter({ hasText: 'Fake design dg-1' }).first();
	await row.getByRole('button', { name: 'Delete' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByRole('listitem').filter({ hasText: 'Fake design dg-1' })).toHaveCount(0);
});
