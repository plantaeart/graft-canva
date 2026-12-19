import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, expect, test } from 'vitest';
import Designs from '../../ui/components/designs.svelte';
import { fakeAfe, type Row } from './afe-context.ts';

afterEach(cleanup);

const row = (id: string, title: string, status: string, updatedAt: string): Row => ({
	key: id.toLowerCase(),
	updatedAt,
	value: { id, title, url: `https://www.canva.com/d/${id}`, status, createdAt: '2026-12-01T09:00:00.000Z', updatedAt }
});
const three = [
	row('DAFold', 'Old flyer', 'created', '2026-12-01T09:00:00.000Z'),
	row('DAFnew', 'New poster', 'edited', '2026-12-12T09:00:00.000Z'),
	row('DAFmid', 'Mid post', 'created', '2026-12-05T09:00:00.000Z')
];
const titles = () => within(screen.getByRole('list', { name: 'Designs' })).getAllByRole('heading').map((h) => h.textContent);

test('T-CANVA-CMP-002 the Designs list shows records newest first, searches and filters by status, deletes only the record after a confirmation, and shows the empty state with the setup notice when there are none', async () => {
	const { afe, rows, sent, notes } = fakeAfe(three);
	render(Designs, { props: { props: {}, afe } });
	await waitFor(() => expect(titles()).toEqual(['New poster', 'Mid post', 'Old flyer']));
	// Records are there: no setup notice.
	expect(screen.queryByText('Turn on the Canva server and sign in')).toBeNull();

	await fireEvent.input(screen.getByRole('searchbox', { name: 'Search by title' }), { target: { value: 'MID' } });
	await waitFor(() => expect(titles()).toEqual(['Mid post']));
	await fireEvent.input(screen.getByRole('searchbox', { name: 'Search by title' }), { target: { value: '' } });
	await fireEvent.click(screen.getByRole('tab', { name: 'Edited' }));
	await waitFor(() => expect(titles()).toEqual(['New poster']));
	await fireEvent.click(screen.getByRole('tab', { name: 'Created' }));
	await waitFor(() => expect(titles()).toEqual(['Mid post', 'Old flyer']));
	await fireEvent.click(screen.getByRole('tab', { name: 'All statuses' }));

	// Open in Canva opens a new tab, and Refine this sends the title and id.
	const [first] = within(screen.getByRole('list', { name: 'Designs' })).getAllByRole('link', { name: 'Open in Canva' });
	expect(first.getAttribute('href')).toBe('https://www.canva.com/d/DAFnew');
	expect(first.getAttribute('rel')).toContain('noopener');
	await fireEvent.click(within(screen.getByRole('list', { name: 'Designs' })).getAllByRole('button', { name: 'Refine this' })[0]);
	expect(sent).toEqual(['Refine my Canva design "New poster".']);
	expect(notes).toEqual(['Canva design id: DAFnew']);

	// Delete asks first; Cancel keeps the row; Delete removes the record only (no message sent, nothing else touched).
	const card = within(screen.getByRole('list', { name: 'Designs' }));
	await fireEvent.click(card.getAllByRole('button', { name: 'Delete' })[0]);
	const dialog = await screen.findByRole('dialog');
	expect(within(dialog).getByText(/stays in your Canva account/)).toBeTruthy();
	expect(rows.size).toBe(3);
	await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
	expect(rows.size).toBe(3);
	await fireEvent.click(card.getAllByRole('button', { name: 'Delete' })[0]);
	await fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
	await waitFor(() => expect(titles()).toEqual(['Mid post', 'Old flyer']));
	expect([...rows.keys()].sort()).toEqual(['dafmid', 'dafold']);
	expect(sent).toHaveLength(1);

	// A row that is not a valid record is skipped and counted, never drawn.
	cleanup();
	const odd = fakeAfe([...three.slice(0, 1), { key: 'bad', updatedAt: '', value: { id: 'x', title: 't', url: 'javascript:alert(1)', status: 'created', createdAt: 'a', updatedAt: 'b' } }]);
	render(Designs, { props: { props: {}, afe: odd.afe } });
	await waitFor(() => expect(titles()).toEqual(['Old flyer']));
	expect(screen.getByText('1 saved design could not be read')).toBeTruthy();

	// No record: the empty state and the setup notice with its steps; its button sends a message, not a tool call.
	cleanup();
	const none = fakeAfe();
	render(Designs, { props: { props: {}, afe: none.afe } });
	expect(await screen.findByText(/No designs yet/)).toBeTruthy();
	expect(screen.getByText('Turn on the Canva server and sign in')).toBeTruthy();
	expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
		'Open the MCP & API keys module.',
		'Find Canva under this Graft.',
		'Press Sign in and log in to Canva.',
		'Turn the server on for your chat.',
		'Reload the chat.'
	]);
	await fireEvent.click(screen.getByRole('button', { name: 'Ask the assistant for help' }));
	expect(none.sent).toEqual(['Help me turn on the Canva server and sign in.']);
});
