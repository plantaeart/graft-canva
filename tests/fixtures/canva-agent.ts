// A scripted engine for e2e: AFE's own fake ACP agent (AFE_DIR/tests/fixtures/fake-acp-agent.ts) behind a small proxy that
// plays the part of an agent following canva-design, with no LLM. It turns three kinds of user message into a scripted reply
// (the fake agent then echoes it), calling the fake Canva server for real; every other message goes through untouched
// (so "ask two", "mcptools" and "mcplist" keep working).
//   "Confirm the brief of <title>" -> composes a draft (an empty page, then its layers) and asks to save it (no card yet)
//   "Save it"                      -> saves the draft, then a created design-card block
//   "Use this headline: <text>"    -> replaces the live headline and saves, then an edited design-card block
// After each card it records the design with AFE's `graft_data_put` (the `afe` MCP server the session was given), as the skill says.
// FAKE_CANVA_LOG (the fake server's call log) is inherited from the environment.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { recordKey, writeRecord, DesignStatus, type DesignRecord } from '../../core/design.ts';
import { createDesign } from '../../core/compose.ts';
import { blank, compose, draw, finish, open, type Call, type Made } from '../support/canva-steps.ts';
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
let draft: { made: Made; transaction: string } | undefined;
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
const call: Call = async (tool, args) => {
	client ??= await McpClient.start(here('./fake-canva-mcp.ts'));
	return client.callTool(tool, args);
};

async function reply(text: string): Promise<string | null> {
	const brief = /^Confirm the brief of (.*)/.exec(text);
	if (brief) {
		const { design: poster, ...d } = createDesign();
		d.page({ title: brief[1], width: 1080, height: 1350, background: '#f4e9d2' });
		d.rect('band', { x: 0, y: 0, width: 1080, height: 300 }, '#1d2433');
		d.live('headline', 'Headline', { x: 90, y: 700, width: 900, size: 96, color: '#1d2433' });
		const made = await blank(call, poster);
		draft = { made, transaction: await compose(call, made, poster, {}) };
		return 'Here is the draft. Do you want to save it?';
	}
	if (/^Save it/.test(text) && draft) {
		await finish(call, draft.transaction, 'commit');
		design = { id: draft.made.id, title: draft.made.title, url: draft.made.urls.edit_url };
		return `I saved it.\n\n${await card(DesignStatus.Created)}\n`;
	}
	const headline = /^Use this headline: (.*)/.exec(text);
	if (headline && design) {
		const { transaction, page } = await open(call, design.id);
		const element = page.elements.find((e) => e.type === 'text')?.locator_id;
		await draw(call, transaction, [{ type: 'replace_text', locator_id: element, text: headline[1] }]);
		await finish(call, transaction, 'commit');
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
