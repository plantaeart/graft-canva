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

const cards = (page: Page) => page.getByRole('group', { name: /poster/ });

test('T-CANVA-E2E-002 the user answers the questions, confirms the brief, saves the draft and asks for a change, and sees a design card each time', async ({ page }) => {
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

	// The brief is confirmed: a draft is composed, nothing is generated, and with nothing saved no card exists yet.
	await send(page, 'Confirm the brief of Spring poster');
	await expect(page.getByText(/Do you want to save it\?/)).toBeVisible();
	const draft = ['import_design_from_url', 'read_design', 'edit_design', 'edit_design', 'merge_designs', 'read_design', 'edit_design', 'edit_design'];
	expect(calls().slice(before)).toEqual(draft);
	await expect(cards(page)).toHaveCount(0);

	// The user saves the draft: the design is shown as a card.
	await send(page, 'Save it');
	await expect(cards(page)).toHaveCount(1);
	const created = cards(page).first();
	await expect(created.getByRole('heading', { name: 'Spring poster' })).toBeVisible();
	await expect(created.getByText('Created', { exact: true })).toBeVisible();
	await expect(created.getByRole('link', { name: 'Open in Canva' })).toHaveAttribute('href', /^https:\/\/www\.canva\.com\/d\/DAFFAKE_\d+_EDIT$/);
	await expect(created.getByRole('button', { name: 'Resize' })).toBeEnabled();

	// A change the user asks for: the transaction runs, then a second card says Edited.
	await send(page, 'Use this headline: Spring is here');
	await expect(cards(page)).toHaveCount(2);
	await expect(cards(page).nth(1).getByText('Edited', { exact: true })).toBeVisible();
	await expect(cards(page).nth(1).getByRole('button', { name: 'Resize' })).toBeEnabled();
	expect(calls().slice(before)).toEqual([...draft, 'edit_design', 'read_design', 'edit_design', 'edit_design']);

	// Refine on the latest card sends its message as the user.
	await cards(page).nth(1).getByRole('button', { name: 'Change colours' }).click();
	await expect(page.getByText(/Change the colours of my Canva design "Spring poster"/).first()).toBeVisible();
	await expect(cards(page).nth(1).getByRole('button', { name: 'Resize' })).toBeDisabled();
});

test('T-CANVA-E2E-003 a design the agent recorded shows in the Designs list and is still there after a reload', async ({ page }) => {
	await login(page);
	await send(page, 'Confirm the brief of Autumn poster');
	await expect(page.getByText(/Do you want to save it\?/)).toBeVisible();
	await send(page, 'Save it');
	await expect(cards(page).first().getByRole('heading', { name: 'Autumn poster' })).toBeVisible();

	await openModule(page, 'Designs');
	const list = page.getByRole('list', { name: 'Designs' });
	await expect(list.getByRole('heading', { name: 'Autumn poster' })).toBeVisible();
	await expect(list.getByRole('link', { name: 'Open in Canva' }).first()).toHaveAttribute('href', /^https:\/\/www\.canva\.com\/d\//);
	// With a record there is no setup notice.
	await expect(page.getByText('Turn on the Canva server and sign in')).toHaveCount(0);

	await page.reload();
	await openModule(page, 'Designs');
	await expect(page.getByRole('list', { name: 'Designs' }).getByRole('heading', { name: 'Autumn poster' })).toBeVisible();

	// Delete removes the record only; the list is empty of it afterwards.
	const row = page.getByRole('listitem').filter({ hasText: 'Autumn poster' }).first();
	await row.getByRole('button', { name: 'Delete' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByRole('listitem').filter({ hasText: 'Autumn poster' })).toHaveCount(0);
});
