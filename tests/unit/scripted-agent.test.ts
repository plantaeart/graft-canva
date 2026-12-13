import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adviceFor, ToolErrorKind } from '../../core/setup.ts';
import type { DesignRecord } from '../../core/design.ts';
import { McpClient } from '../support/mcp-client.ts';
import { runSession, SETUP_SAY, type Change, type User } from '../support/scripted-agent.ts';

const FAKE = new URL('../fixtures/fake-canva-mcp.ts', import.meta.url).pathname;
const skill = (name: string) => readFileSync(new URL(`../../.agents/skills/${name}/SKILL.md`, import.meta.url), 'utf8');

type Run = Awaited<ReturnType<typeof runSession>> & { calls: string[]; store: Map<string, DesignRecord>; dir: string };

/** One session of the scripted agent against a fresh fake server; `calls` is what the SERVER saw, in order. */
async function session(user: Partial<User>, fail = '', tools?: string[]): Promise<Run> {
	const dir = mkdtempSync(join(tmpdir(), 'canva-session-'));
	const log = join(dir, 'calls.jsonl');
	const client = await McpClient.start(FAKE, { FAKE_CANVA_LOG: log, FAKE_CANVA_FAIL: fail });
	const store = new Map<string, DesignRecord>();
	let minute = 0;
	try {
		const run = await runSession({
			user: { confirmsBrief: true, picks: 1, changes: [], ...user },
			client,
			toolNames: tools ?? (await client.toolNames()),
			dir,
			now: () => new Date(Date.UTC(2026, 11, 13, 10, minute++)),
			store
		});
		const calls = existsSync(log)
			? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((line) => (JSON.parse(line) as { tool: string }).tool)
			: [];
		return { ...run, calls, store, dir };
	} finally {
		client.close();
	}
}
const edit = (confirmed: boolean, element = 'ELEMENT_1'): Change => ({
	kind: 'edit',
	summary: 'Change the headline',
	operations: [{ type: 'replace_text', element_id: element, text: 'Spring is here' }],
	confirmed
});
const firstTool = (run: Run) => run.events.findIndex((event) => event.type === 'tool');
const trail = (run: Run) =>
	run.events.flatMap((event) => (event.type === 'confirm' ? [`confirm:${event.what}`] : event.type === 'tool' ? [event.name] : []));
const confirmed = (run: Run) => run.events.findIndex((event) => event.type === 'confirm' && event.ok);

test('T-CANVA-UNIT-004 a scripted agent run over a fake Canva server calls no tool before confirmation, never picks a candidate, cancels a failed batch and reports the error', async () => {
	// Happy path: brief confirmed, candidate 2 picked by the user, one change confirmed, one export.
	const happy = await session({ picks: 1, changes: [edit(true), { kind: 'export', format: 'pdf', confirmed: true }] });
	assert.deepEqual(happy.calls, [
		'generate-design',
		'create-design-from-candidate',
		'start-editing-transaction',
		'perform-editing-operations',
		'commit-editing-transaction',
		'export-design'
	]);
	assert.ok(confirmed(happy) >= 0 && firstTool(happy) > confirmed(happy), 'no tool before the confirmation');
	assert.equal(readFileSync(join(happy.dir, 'brief.md'), 'utf8').startsWith('# Design brief'), true);
	// The candidate created is the one the user picked (the second), and every change or export was confirmed right before its first tool call.
	const created = happy.events.find((event) => event.type === 'tool' && event.name === 'create-design-from-candidate');
	assert.deepEqual(created && 'args' in created ? created.args : null, { job_id: 'job_1', candidate_id: 'dg-2' });
	assert.deepEqual(trail(happy), [
		'confirm:brief',
		'generate-design',
		'create-design-from-candidate',
		'confirm:edit',
		'start-editing-transaction',
		'perform-editing-operations',
		'commit-editing-transaction',
		'confirm:export',
		'export-design'
	]);
	// A card after each created or changed design, recorded with a growing updatedAt; thumbnails off the Canva list are dropped.
	assert.deepEqual(happy.cards.map((card) => card.status), ['created', 'edited', 'exported']);
	assert.equal(happy.cards.every((card) => card.thumbnailUrl === undefined), true);
	const record = happy.store.get('daffake001');
	assert.equal(record?.status, 'exported');
	assert.ok(record && record.updatedAt > record.createdAt);

	// A brief the user did not confirm: the server saw nothing.
	const declined = await session({ confirmsBrief: false });
	assert.deepEqual(declined.calls, []);
	assert.equal(firstTool(declined), -1);
	assert.match(declined.answer, /not confirmed/);

	// Candidates are presented, never auto-selected: no pick, no creation.
	const undecided = await session({ picks: null });
	assert.deepEqual(undecided.calls, ['generate-design']);
	assert.equal(undecided.cards.length, 0);

	// A change the user did not confirm is not made.
	const unconfirmed = await session({ changes: [edit(false)] });
	assert.deepEqual(unconfirmed.calls, ['generate-design', 'create-design-from-candidate']);

	// A failed batch (an unknown element): the transaction is cancelled, never committed, no card for the change, the error is reported.
	const failed = await session({ changes: [edit(true, 'ELEMENT_9')] });
	assert.deepEqual(failed.calls, [
		'generate-design',
		'create-design-from-candidate',
		'start-editing-transaction',
		'perform-editing-operations',
		'cancel-editing-transaction'
	]);
	assert.deepEqual(failed.cards.map((card) => card.status), ['created']);
	assert.match(failed.answer, /could not change.*ELEMENT_9 not found.*cancelled/s);
	assert.equal(failed.store.get('daffake001')?.status, 'created');

	// A tool that answers an error also ends cancelled.
	const broken = await session({ changes: [edit(true)] }, 'perform-editing-operations=error');
	assert.equal(broken.calls.at(-1), 'cancel-editing-transaction');
	assert.match(broken.answer, /Internal error/);

	// An authorisation error: the sign-in message, one call, no retry loop; a plan error: the plan message.
	const unauthorised = await session({}, 'generate-design=auth');
	assert.deepEqual(unauthorised.calls, ['generate-design']);
	assert.equal(unauthorised.answer, adviceFor(ToolErrorKind.Auth));
	const plan = await session({ changes: [edit(true)] }, 'start-editing-transaction=plan');
	assert.equal(plan.answer, adviceFor(ToolErrorKind.Plan));

	// Server off or not signed in (no Canva tools in the chat): the setup steps, and no tool is called.
	const off = await session({}, '', ['todo']);
	assert.deepEqual(off.calls, []);
	assert.match(off.answer, /Turn on the Canva server and sign in/);

	// The scripted rounds follow the skill: questions of at most 4 with 2 to 5 options (checked while running), and the skills name every tool used.
	const brief = skill('canva-brief');
	const design = skill('canva-design');
	for (const tool of ['generate-design', 'create-design-from-candidate', 'start-editing-transaction', 'perform-editing-operations', 'commit-editing-transaction', 'cancel-editing-transaction', 'export-design'])
		assert.ok(design.includes(`\`${tool}\``), tool);
	for (const text of [brief, design]) assert.ok(text.includes(SETUP_SAY));
	assert.match(brief, /calls \*\*no Canva tool\*\*/);
	assert.match(design, /Never choose for the user/);
	for (const kind of [ToolErrorKind.Auth, ToolErrorKind.Plan]) assert.ok(design.includes(adviceFor(kind)!), kind);
});
