// A deterministic stand-in for the agent: it follows, step by step, what the skills canva-brief and canva-design say
// (no LLM), against a Canva MCP server. A test reads `events` to see the order of questions, confirmations and tool calls.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkQuestionRound, parseBrief, renderBrief, type Question } from '../../core/brief.ts';
import { parseDesignCard, recordKey, writeRecord, DesignStatus, type DesignCard, type DesignRecord } from '../../core/design.ts';
import { createDesign } from '../../core/compose.ts';
import { adviceFor, classifyToolError, needsSetup, ToolErrorKind } from '../../core/setup.ts';
import { blank, CanvaError, compose, draw, exported, finish, generate, open, uploadUrl, type Made } from './canva-steps.ts';
import type { McpClient } from './mcp-client.ts';

type Args = Record<string, unknown>;
export type Change =
	| { kind: 'edit'; headline: string; element?: string; confirmed: boolean; saves: boolean }
	| { kind: 'export'; format: string; confirmed: boolean };
/** What the person does, as data. `asksToGenerate`: they said they want Canva to generate the design. */
export type User = { confirmsBrief: boolean; asksToGenerate: boolean; saves: boolean; changes: Change[] };
export type Event =
	| { type: 'ask'; round: Question[] }
	| { type: 'confirm'; what: 'brief' | 'save' | 'edit' | 'export'; ok: boolean }
	| { type: 'tool'; name: string; args: Args }
	| { type: 'card'; card: DesignCard }
	| { type: 'say'; text: string };

export const SETUP_SAY = 'Sign in to Canva: MCP module, Canva under this Graft, Sign in, then reload the chat.';
const ROUND: Question[] = [
	{ question: 'What is the design for?', options: ['A social post', 'A poster', 'A presentation'] },
	{ question: 'Which mood?', options: ['Fresh and bold', 'Calm and minimal'] },
	{ question: 'Who writes the text?', options: ['You write it for me', 'I will type it'] }
];

export async function runSession(o: { user: User; client: McpClient; toolNames: string[]; dir: string; now: () => Date; store: Map<string, DesignRecord> }) {
	const { user, client, dir, store } = o;
	const events: Event[] = [];
	const cards: DesignCard[] = [];
	let answer = '';
	const say = (text: string) => {
		events.push({ type: 'say', text });
		answer = text;
	};
	const call = (name: string, args: Args) => {
		events.push({ type: 'tool', name, args });
		return client.callTool(name, args);
	};
	const confirm = (what: 'brief' | 'save' | 'edit' | 'export', ok: boolean) => {
		events.push({ type: 'confirm', what, ok });
		return ok;
	};
	const show = (made: Made, status: DesignStatus, brief: string) => {
		const parsed = parseDesignCard({ id: made.id, title: made.title, url: made.urls.edit_url, format: 'Poster', status, brief });
		if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
		const written = writeRecord(store.get(recordKey(made.id)), parsed.card, o.now());
		if (!written.ok) throw new Error(JSON.stringify(written.problems));
		store.set(recordKey(made.id), written.record); // graft_data_put
		cards.push(parsed.card);
		events.push({ type: 'card', card: parsed.card });
	};
	/** Runs one step; a Canva error is told as it is. Returns false when the whole session must stop (sign-in). */
	const attempt = async (what: string, step: () => Promise<void>): Promise<boolean> => {
		try {
			await step();
			return true;
		} catch (error) {
			if (!(error instanceof CanvaError)) throw error;
			const kind = classifyToolError(error.message);
			say(adviceFor(kind) ?? `I could not ${what}: ${error.message}. The draft was cancelled, nothing was saved.`);
			return kind !== ToolErrorKind.Auth;
		}
	};
	const done = () => ({ events, cards, answer });

	// canva-brief: without the Canva tools in the chat there is nothing to call; say how to turn the server on.
	if (needsSetup(o.toolNames)) return say(SETUP_SAY), done();
	const problems = checkQuestionRound(ROUND);
	if (problems.length) throw new Error(problems.join('; '));
	events.push({ type: 'ask', round: ROUND });
	const [purpose, mood, text] = ROUND.map((q) => q.options[0]);
	const parsed = parseBrief({ goal: `A design for: ${purpose}`, format: purpose, mood, text });
	if (!parsed.ok) throw new Error(parsed.errors.join('; '));
	const { goal } = parsed.brief;
	const markdown = renderBrief(parsed.brief);
	writeFileSync(join(dir, 'brief.md'), markdown);
	if (!confirm('brief', user.confirmsBrief)) return say('The brief is not confirmed, so I made nothing.'), done();

	// canva-design: composed with code, unless the user asked Canva to generate it.
	let made: Made | undefined;
	const went = await attempt('make the design', async () => {
		if (user.asksToGenerate) {
			made = await generate(call, markdown);
			return show(made, DesignStatus.Created, goal);
		}
		const { design, ...d } = createDesign();
		d.page({ title: 'Spring poster', width: 1080, height: 1350, background: '#f4e9d2' });
		d.drawing('sun', { x: 90, y: 90, width: 400, height: 400 }, '<circle cx="200" cy="200" r="180" fill="#c8452d"/>');
		d.live('headline', 'Headline', { x: 90, y: 700, width: 900, size: 96, color: '#1d2433' });
		const empty = await blank(call, design);
		await uploadUrl(call);
		const transaction = await compose(call, empty, design, { sun: 'MAFAKE_SUN' });
		say('Here is the draft. Save it?');
		await finish(call, transaction, confirm('save', user.saves) ? 'commit' : 'cancel');
		if (!user.saves) return say('I did not save it: the design in Canva is an empty page you can delete.');
		made = empty;
		show(made, DesignStatus.Created, goal);
	});
	if (!went || !made) return done();
	const design = made;

	// Iterate: every change is asked first, shown as a draft, then saved or cancelled.
	for (const change of user.changes) {
		if (!confirm(change.kind, change.confirmed)) {
			say('Okay, I leave the design as it is.');
			continue;
		}
		const on = await attempt(change.kind === 'export' ? 'export the design' : 'change the design', async () => {
			if (change.kind === 'export') {
				say(`Your export is ready: ${(await exported(call, design.id, change.format)).join(', ')}`);
				return show(design, DesignStatus.Exported, goal);
			}
			const { transaction, page } = await open(call, design.id);
			const headline = change.element ?? page.elements.find((element) => element.type === 'text')?.locator_id;
			await draw(call, transaction, [{ type: 'replace_text', locator_id: headline, text: change.headline }]);
			await finish(call, transaction, confirm('save', change.saves) ? 'commit' : 'cancel');
			if (change.saves) show(design, DesignStatus.Edited, goal);
			else say('I cancelled the draft: the design is as it was.');
		});
		if (!on) return done();
	}
	return done();
}
