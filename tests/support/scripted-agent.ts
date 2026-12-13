// A deterministic stand-in for the agent: it follows, step by step, what the skills canva-brief and canva-design say
// (no LLM), against a Canva MCP server. A test reads `events` to see the order of questions, confirmations and tool calls.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkQuestionRound, parseBrief, renderBrief, type Question } from '../../core/brief.ts';
import { parseDesignCard, recordKey, writeRecord, DesignStatus, type DesignCard, type DesignRecord } from '../../core/design.ts';
import { adviceFor, classifyToolError, needsSetup } from '../../core/setup.ts';
import type { McpClient, ToolResult } from './mcp-client.ts';

type Args = Record<string, unknown>;
export type Change =
	| { kind: 'edit'; summary: string; operations: Args[]; confirmed: boolean }
	| { kind: 'regenerate'; summary: string; pick: number | null; confirmed: boolean }
	| { kind: 'export'; format: string; confirmed: boolean };
/** What the person does, as data: the recommended answer is the first option; `picks` is the candidate chosen (an index) or none. */
export type User = { confirmsBrief: boolean; picks: number | null; changes: Change[] };
export type Event =
	| { type: 'ask'; round: Question[] }
	| { type: 'confirm'; what: string; ok: boolean }
	| { type: 'pick'; index: number | null }
	| { type: 'tool'; name: string; args: Args }
	| { type: 'card'; card: DesignCard }
	| { type: 'say'; text: string };

export const SETUP_SAY = 'Turn on the Canva server and sign in: MCP module, Canva under this Graft, Sign in, turn it on, reload the chat.';
const ROUND: Question[] = [
	{ question: 'What is the design for?', options: ['A social post', 'A poster', 'A presentation'] },
	{ question: 'Which mood?', options: ['Fresh and bold', 'Calm and minimal'] },
	{ question: 'Who writes the text?', options: ['You write it for me', 'I will type it'] }
];
/** A tool's answer, in the shape Canva's docs show for it. */
const json = <T>(result: ToolResult): T => JSON.parse(result.text) as T;

type Candidate = { candidate_id: string; url: string; thumbnails: { url: string }[] };
type Generated = { job: { id: string; result: { generated_designs: Candidate[] } } };
type Created = { design_summary: { id: string; title: string; urls: { edit_url: string } } };
type OperationResult = { status: string; message?: string };

export async function runSession(o: {
	user: User;
	client: McpClient;
	toolNames: string[];
	dir: string;
	now: () => Date;
	store: Map<string, DesignRecord>;
}) {
	const { user, client, dir, store } = o;
	const events: Event[] = [];
	const cards: DesignCard[] = [];
	let answer = '';
	const say = (text: string) => {
		events.push({ type: 'say', text });
		answer = text;
	};
	const tool = (name: string, args: Args) => {
		events.push({ type: 'tool', name, args });
		return client.callTool(name, args);
	};
	/** A failed tool: the sign-in or plan message, else the error itself; returns true when the whole session must stop (sign-in). */
	const report = (what: string, result: ToolResult): boolean => {
		const kind = classifyToolError(result.text);
		say(adviceFor(kind) ?? `I could not ${what}: ${result.text}. Nothing was changed.`);
		return kind === 'auth';
	};
	const show = (card: DesignCard) => {
		const written = writeRecord(store.get(recordKey(card.id)), card, o.now());
		if (!written.ok) throw new Error(JSON.stringify(written.problems));
		store.set(recordKey(card.id), written.record); // graft_data_put
		cards.push(card);
		events.push({ type: 'card', card });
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
	const markdown = renderBrief(parsed.brief);
	writeFileSync(join(dir, 'brief.md'), markdown);
	events.push({ type: 'confirm', what: 'brief', ok: user.confirmsBrief });
	if (!user.confirmsBrief) return say('The brief is not confirmed, so I made nothing.'), done();

	// canva-design: candidates first, the user picks.
	const candidates = async (query: string, pick: number | null) => {
		const generated = await tool('generate-design', { query });
		if (generated.isError) return { halt: report('generate the design', generated), chosen: null };
		const { job } = json<Generated>(generated);
		const list = job.result.generated_designs;
		say(`Here are ${list.length} candidates: ${list.map((c) => c.url).join(', ')}. Which one do you want?`);
		events.push({ type: 'pick', index: pick });
		if (pick === null) return { halt: false, chosen: null };
		return { halt: false, chosen: { job: job.id, candidate: list[pick] } };
	};
	const first = await candidates(markdown, user.picks);
	if (first.halt || !first.chosen) return done();

	const create = async ({ job, candidate }: { job: string; candidate: Candidate }): Promise<DesignCard | null> => {
		const made = await tool('create-design-from-candidate', { job_id: job, candidate_id: candidate.candidate_id });
		if (made.isError) return report('create the design', made), null;
		const { design_summary: d } = json<Created>(made);
		// The thumbnail is kept only when it is on the Canva host list (Canva's own thumbnails are on design.canva.ai).
		const card = { id: d.id, title: d.title, url: d.urls.edit_url, format: parsed.brief.format, status: DesignStatus.Created, brief: parsed.brief.goal };
		const withThumb = parseDesignCard({ ...card, thumbnailUrl: candidate.thumbnails[0]?.url });
		const shown = withThumb.ok ? withThumb : parseDesignCard(card);
		if (!shown.ok) throw new Error(JSON.stringify(shown.problems));
		show(shown.card);
		return shown.card;
	};
	let design = await create(first.chosen);
	if (!design) return done();

	// Iterate: every change is asked first; a failed batch ends cancelled.
	for (const change of user.changes) {
		events.push({ type: 'confirm', what: change.kind === 'regenerate' ? 'edit' : change.kind, ok: change.confirmed });
		if (!change.confirmed) {
			say('Okay, I leave the design as it is.');
			continue;
		}
		if (change.kind === 'export') {
			const exported = await tool('export-design', { design_id: design.id, format: change.format });
			if (exported.isError) {
				if (report('export the design', exported)) return done();
				continue;
			}
			say(`Your export is ready: ${json<{ job: { urls: string[] } }>(exported).job.urls.join(', ')}`);
			show({ ...design, status: DesignStatus.Exported });
		} else if (change.kind === 'regenerate') {
			const next = await candidates(change.summary, change.pick);
			if (next.halt) return done();
			if (next.chosen) design = (await create(next.chosen)) ?? design;
		} else {
			const opened = await tool('start-editing-transaction', { design_id: design.id });
			if (opened.isError) {
				if (report('open the design for editing', opened)) return done();
				continue;
			}
			const transaction = json<{ transaction: { transaction_id: string } }>(opened).transaction.transaction_id;
			const performed = await tool('perform-editing-operations', { transaction_id: transaction, page_index: 1, operations: change.operations });
			const results = performed.isError ? [] : json<{ edit_operation_results: OperationResult[] }>(performed).edit_operation_results;
			const failed = results.find((r) => r.status !== 'success');
			if (performed.isError || failed) {
				await tool('cancel-editing-transaction', { transaction_id: transaction });
				const reason = performed.isError ? performed : { ...performed, text: failed?.message ?? 'an operation failed' };
				if (report('change the design', reason)) return done();
				say(`${answer} The editing transaction was cancelled.`);
				continue;
			}
			const committed = await tool('commit-editing-transaction', { transaction_id: transaction });
			if (committed.isError) {
				await tool('cancel-editing-transaction', { transaction_id: transaction });
				if (report('save the change', committed)) return done();
				continue;
			}
			design = { ...design, status: DesignStatus.Edited };
			show(design);
		}
	}
	return done();
}
