import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, test } from 'vitest';
import DesignCard from '../../ui/components/design-card.svelte';
import { fakeAfe } from './afe-context.ts';

afterEach(cleanup);

const card = {
	id: 'DAFexample1',
	title: 'Launch post',
	url: 'https://www.canva.com/d/EXAMPLE_EDIT',
	thumbnailUrl: 'https://marketing.canva.com/thumb.png',
	format: 'Instagram post',
	status: 'edited'
};

test('T-CANVA-CMP-001 a design card shows its fields, opens Canva in a new tab with noopener, sends a Refine text once and locks, and refuses an address off the Canva list', async () => {
	const { afe, sent, notes } = fakeAfe();
	render(DesignCard, { props: { props: card, afe } });

	expect(screen.getByRole('heading', { name: 'Launch post' })).toBeTruthy();
	expect(screen.getByText('Instagram post')).toBeTruthy();
	expect(screen.getByText('Edited')).toBeTruthy();
	expect(screen.getByRole('img', { name: 'Preview of Launch post' }).getAttribute('src')).toBe(card.thumbnailUrl);

	const open = screen.getByRole('link', { name: 'Open in Canva' });
	expect(open.getAttribute('href')).toBe(card.url);
	expect(open.getAttribute('target')).toBe('_blank');
	expect(open.getAttribute('rel')).toContain('noopener');

	expect(screen.getByRole('group', { name: 'Quick changes' })).toBeTruthy();
	expect(screen.getByText('Quick changes')).toBeTruthy();
	const buttons = ['Change text', 'Change colours', 'Resize'].map((name) => screen.getByRole('button', { name }) as HTMLButtonElement);
	expect(buttons.every((button) => !button.disabled)).toBe(true);
	await fireEvent.click(buttons[0]);
	expect(sent).toEqual(['Change the text of my Canva design "Launch post".']);
	expect(notes).toEqual(['Canva design id: DAFexample1']);
	// The conversation moved on: every Refine button is locked and a second click sends nothing.
	expect(buttons.every((button) => button.disabled)).toBe(true);
	buttons[1].click(); // a native click: a disabled button swallows it (a synthetic event would not)
	expect(sent).toHaveLength(1);

	// A block off the list is refused with its reason, draws no link and no image, and keeps its JSON collapsed.
	cleanup();
	const bad = fakeAfe();
	const { container } = render(DesignCard, { props: { props: { ...card, url: 'https://evil.example/x' }, afe: bad.afe } });
	expect(screen.getByText('This design card was refused')).toBeTruthy();
	expect(screen.getByText('url must be an address on canva.com')).toBeTruthy();
	expect(container.querySelector('a, img')).toBeNull();
	expect(container.querySelector('details')?.hasAttribute('open')).toBe(false);
});
