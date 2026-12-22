import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adviceFor, ToolErrorKind } from '../../core/setup.ts';
import type { DesignRecord } from '../../core/design.ts';
import { CANVA_TOOLS } from '../support/canva-tools.ts';
import { BLANK } from '../support/canva-steps.ts';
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
			user: { confirmsBrief: true, asksToGenerate: false, saves: true, changes: [], ...user },
			client,
			toolNames: tools ?? (await client.toolNames()),
			dir,
			now: () => new Date(Date.UTC(2026, 11, 13, 10, minute++)),
			store
		});
		const calls = existsSync(log)
			? readFileSync(log, 'utf8')
					.trim()
					.split('\n')
					.filter(Boolean)
					.map((line) => JSON.parse(line) as { tool: string; args: { finalize?: string } })
					.map(({ tool, args }) => (args.finalize && args.finalize !== 'keep_open' ? `${tool}:${args.finalize}` : tool))
			: [];
		return { ...run, calls, store, dir };
	} finally {
		client.close();
	}
}
const edit = (o: { confirmed?: boolean; saves?: boolean; element?: string } = {}): Change => ({
	kind: 'edit',
	headline: 'Spring is here',
	confirmed: true,
	saves: true,
	...o
});
const BLANK_PAGE = ['import_design_from_url', 'read_design', 'edit_design', 'edit_design:commit', 'merge_designs'];
const DRAFT = ['create_upload_url', 'read_design', 'edit_design', 'edit_design'];
const COMPOSED = [...BLANK_PAGE, ...DRAFT, 'edit_design:commit'];
const trail = (run: Run) =>
	run.events.flatMap((event) => (event.type === 'confirm' ? [`confirm:${event.what}`] : event.type === 'tool' ? [event.name] : []));

test('T-CANVA-UNIT-004 a scripted agent run over a fake Canva server composes without generating, calls no tool before confirmation, saves only an approved draft, cancels a failed one and reports the error', async () => {
	const happy = await session({ changes: [edit(), { kind: 'export', format: 'pdf', confirmed: true }] });
	assert.deepEqual(happy.calls, [...COMPOSED, 'read_design', 'edit_design', 'edit_design:commit', 'export_design']);
	// The brief comes before the first tool, and each save right before its commit.
	assert.deepEqual(trail(happy), [
		'confirm:brief',
		...BLANK_PAGE.map((name) => name.split(':')[0]),
		...DRAFT,
		'confirm:save',
		'edit_design',
		'confirm:edit',
		'read_design',
		'edit_design',
		'confirm:save',
		'edit_design',
		'confirm:export',
		'export_design'
	]);
	assert.equal(readFileSync(join(happy.dir, 'brief.md'), 'utf8').startsWith('# Design brief'), true);
	// A card after each created or changed design, recorded with a growing updatedAt.
	assert.deepEqual(happy.cards.map((card) => card.status), ['created', 'edited', 'exported']);
	const [record] = happy.store.values();
	assert.equal(record.status, 'exported');
	assert.ok(record.updatedAt > record.createdAt);

	// Canva generates only when the user asked for it.
	const generated = await session({ asksToGenerate: true });
	assert.deepEqual(generated.calls, ['create_design', 'get_create_design_async_job']);
	assert.equal(generated.cards.length, 1);

	// A brief the user did not confirm: the server saw nothing.
	const declined = await session({ confirmsBrief: false });
	assert.deepEqual(declined.calls, []);
	assert.match(declined.answer, /not confirmed/);

	// A draft the user did not approve is cancelled, never saved: no card.
	const refused = await session({ saves: false });
	assert.deepEqual(refused.calls, [...BLANK_PAGE, ...DRAFT, 'edit_design:cancel']);
	assert.equal(refused.cards.length, 0);
	assert.deepEqual((await session({ changes: [edit({ saves: false })] })).calls, [...COMPOSED, 'read_design', 'edit_design', 'edit_design:cancel']);
	// A change the user did not confirm is not started.
	assert.deepEqual((await session({ changes: [edit({ confirmed: false })] })).calls, COMPOSED);

	// A failed operation (an unknown element): the draft is cancelled, no card for the change, the error is reported.
	const failed = await session({ changes: [edit({ element: 'NOWHERE' })] });
	assert.deepEqual(failed.calls, [...COMPOSED, 'read_design', 'edit_design', 'edit_design:cancel']);
	assert.deepEqual(failed.cards.map((card) => card.status), ['created']);
	assert.match(failed.answer, /could not change.*NOWHERE not found.*cancelled/s);
	const broken = await session({}, 'merge_designs=error');
	assert.match(broken.answer, /Internal error/);
	assert.equal(broken.cards.length, 0);

	// An authorisation error: the sign-in message, one call, no retry loop; a plan error: the plan message.
	const unauthorised = await session({}, 'import_design_from_url=auth');
	assert.deepEqual(unauthorised.calls, ['import_design_from_url']);
	assert.equal(unauthorised.answer, adviceFor(ToolErrorKind.Auth));
	const plan = await session({ changes: [{ kind: 'export', format: 'pdf', confirmed: true }] }, 'export_design=plan');
	assert.equal(plan.answer, adviceFor(ToolErrorKind.Plan));

	// Server off or not signed in (no Canva tools in the chat): the setup steps, and no tool is called.
	const off = await session({}, '', ['todo']);
	assert.deepEqual(off.calls, []);
	assert.equal(off.answer, SETUP_SAY);
});

test('T-CANVA-UNIT-007 the skills name only tools Canva has today, and hold the messages and the blank page the code uses', () => {
	const brief = skill('canva-brief');
	const design = skill('canva-design');
	for (const [name, text] of Object.entries({ brief, design })) {
		// A Canva tool is a verb_noun name in backticks; Canva renamed them all once, from hyphens.
		for (const [, tool] of text.matchAll(/`((?:create|read|edit|import|export|merge|copy|search|generate|resize|get|start|perform|commit|cancel|upload)[-_][a-z_-]+)`/g))
			assert.ok((CANVA_TOOLS as readonly string[]).includes(tool), `${name}: ${tool}`);
		assert.ok(text.includes(SETUP_SAY), name);
	}
	for (const tool of ['import_design_from_url', 'read_design', 'edit_design', 'merge_designs', 'create_upload_url', 'export_design', 'create_design'])
		assert.ok(design.includes(`\`${tool}\``), tool);
	assert.ok(design.includes(BLANK));
	assert.equal(readFileSync(new URL('../../assets/blank.pdf', import.meta.url), 'latin1').startsWith('%PDF-'), true);
	assert.match(brief, /calls \*\*no Canva tool\*\*/);
	for (const kind of [ToolErrorKind.Auth, ToolErrorKind.Plan]) assert.ok(design.includes(adviceFor(kind)!), kind);
});
