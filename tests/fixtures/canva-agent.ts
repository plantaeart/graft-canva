// A scripted engine for e2e: AFE's own fake ACP agent (AFE_DIR/tests/fixtures/fake-acp-agent.ts) behind a small proxy that
// plays the part of an agent following canva-design, with no LLM. It turns three kinds of user message into a scripted reply
// (the fake agent then echoes it), calling the fake Canva server for real; every other message goes through untouched
// (so "ask two", "mcptools" and "mcplist" keep working).
//   "Confirm the brief"            -> generate-design, then lists the candidates and asks which one (no card yet)
//   "I pick candidate <n>"         -> create-design-from-candidate, then a created design-card block
//   "Use this headline: <text>"    -> start/perform/commit-editing-transaction, then an edited design-card block
// After each card it records the design with AFE's `graft_data_put` (the `afe` MCP server the session was given), as the skill says.
// FAKE_CANVA_LOG (the fake server's call log) is inherited from the environment.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { recordKey, writeRecord, DesignStatus, type DesignRecord } from '../../core/design.ts';
import { McpClient } from '../support/mcp-client.ts';

const here = (file: string) => new URL(file, import.meta.url).pathname;
const fake = spawn(process.execPath, [join(process.env.AFE_DIR ?? '', 'tests/fixtures/fake-acp-agent.ts'), ...process.argv.slice(2)], {
	stdio: ['pipe', 'pipe', 'inherit']
});
fake.stdout.pipe(process.stdout);
fake.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => fake.kill());
process.stdin.on('end', () => fake.kill());

let client: McpClient | undefined;
let job = '';
let candidates: { candidate_id: string }[] = [];
let design: { id: string; title: string; url: string } | undefined;

type SessionMcp = { name: string; command?: string; args?: string[]; env?: { name: string; value: string }[] };
let afeServer: SessionMcp | undefined;
const records = new Map<string, DesignRecord>();

/** The card block for the design, and its record put with graft_data_put (the module and the agent share the rows). */
async function card(status: string): Promise<string> {
	const shown = { ...design, format: 'Poster', status };
	const written = writeRecord(records.get(recordKey(design!.id)), shown, new Date());
	if (!written.ok || !afeServer?.command) throw new Error('cannot record the design');
	records.set(recordKey(design!.id), written.record);
	const afe = await McpClient.run(afeServer.command, afeServer.args ?? [], Object.fromEntries((afeServer.env ?? []).map((e) => [e.name, e.value])));
	const put = await afe.callTool('graft_data_put', { graft: 'graft-canva', collection: 'designs', key: recordKey(design!.id), value: written.record });
	afe.close();
	if (put.isError) throw new Error(put.text);
	return `\`\`\`afe:design-card\n${JSON.stringify(shown)}\n\`\`\``;
}
const call = async <T>(tool: string, args: Record<string, unknown>) => {
	client ??= await McpClient.start(here('./fake-canva-mcp.ts'));
	return JSON.parse((await client.callTool(tool, args)).text) as T;
};

async function reply(text: string): Promise<string | null> {
	if (/^Confirm the brief/.test(text)) {
		const { job: made } = await call<{ job: { id: string; result: { generated_designs: { candidate_id: string; url: string }[] } } }>('generate-design', { query: text });
		job = made.id;
		candidates = made.result.generated_designs;
		return `Here are the candidates: ${made.result.generated_designs.map((c) => c.url).join(' and ')}. Which one do you want?`;
	}
	const pick = /^I pick candidate (\d)/.exec(text);
	if (pick) {
		const { design_summary: d } = await call<{ design_summary: { id: string; title: string; urls: { edit_url: string } } }>('create-design-from-candidate', {
			job_id: job,
			candidate_id: candidates[Number(pick[1]) - 1].candidate_id
		});
		design = { id: d.id, title: d.title, url: d.urls.edit_url };
		return `I made it.\n\n${await card(DesignStatus.Created)}\n`;
	}
	const headline = /^Use this headline: (.*)/.exec(text);
	if (headline && design) {
		const { transaction } = await call<{ transaction: { transaction_id: string } }>('start-editing-transaction', { design_id: design.id });
		await call('perform-editing-operations', {
			transaction_id: transaction.transaction_id,
			page_index: 1,
			operations: [{ type: 'replace_text', element_id: 'ELEMENT_1', text: headline[1] }]
		});
		await call('commit-editing-transaction', { transaction_id: transaction.transaction_id });
		return `Done, the headline now says "${headline[1]}".\n\n${await card(DesignStatus.Edited)}\n`;
	}
	return null;
}

// Only a prompt waits (for the Canva server and AFE); every other request goes through at once: AFE calls the engine
// (session/list, config options…) while a tool of its own runs, and holding those back would deadlock the turn.
createInterface({ input: process.stdin }).on('line', (line) => {
	void (async () => {
		const message = JSON.parse(line) as { method?: string; params?: { prompt?: { type: string; text?: string }[]; mcpServers?: SessionMcp[] } };
		if (message.method === 'session/new' || message.method === 'session/load')
			afeServer = (message.params?.mcpServers ?? []).find((m) => m.name === 'afe') ?? afeServer;
		if (message.method === 'session/prompt')
			for (const block of message.params?.prompt ?? []) {
				const scripted = block.type === 'text' && block.text ? await reply(block.text).catch((e: unknown) => `scripted agent failed: ${e instanceof Error ? e.message : String(e)}`) : null;
				if (scripted !== null) block.text = scripted;
			}
		fake.stdin.write(`${JSON.stringify(message)}\n`);
	})();
});
