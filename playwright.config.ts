import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

// Two real AFEs, started through AFE's own `afe` CLI (AFE_DIR, built: `bun run build` there), with its scripted fake agent as engine.
// AFE lists the MCP servers of the Grafts a default Graft includes (not of the default Graft itself), so each server runs a tiny
// default Graft that includes this one, as a user's Grafts list would:
//  - "plain": includes this Graft as it is (S-CANVA-001 A3, S-CANVA-003 A5);
//  - "agent": includes a copy whose .mcp.json starts the fake Canva server, behind a scripted engine (S-CANVA-002 A3).
// Nothing here uses the network or the user's own data: each server has its own data folder and HOME.
const AFE_DIR = resolve(process.env.AFE_DIR ?? '../../agent-for-everyone');
const ROOT = resolve('.');
const PORTS = { plain: Number(process.env.CANVA_E2E_PORT ?? 4390), agent: Number(process.env.CANVA_E2E_PORT ?? 4390) + 1 };

// Made once by the runner; the test workers load this config too and must see the same folders.
const work = (process.env.CANVA_E2E_DIR ??= mkdtempSync(join(tmpdir(), 'canva-e2e-')));
const agentGraft = join(work, 'graft-canva');
const boss = (name: string) => join(work, `boss-${name}`);
if (!process.env.CANVA_E2E_LOG) {
	process.env.CANVA_E2E_LOG = join(work, 'canva-calls.jsonl');
	cpSync(ROOT, agentGraft, {
		recursive: true,
		filter: (path) => !/^(node_modules|\.git|\.afe|tests|test-results)(\/|$)/.test(relative(ROOT, path))
	});
	writeFileSync(
		join(agentGraft, '.mcp.json'),
		JSON.stringify({ mcpServers: { canva: { command: 'node', args: [join(ROOT, 'tests/fixtures/fake-canva-mcp.ts')] } } })
	);
	for (const [name, path] of [['plain', ROOT], ['agent', agentGraft]]) {
		mkdirSync(boss(name), { recursive: true });
		writeFileSync(
			join(boss(name), 'afe.yaml'),
			`id: boss\ntitle: Boss\ninclude:\n  - { id: graft-canva, label: Canva, path: ${path} }\n`
		);
	}
}

// A developer's own provider keys must not reach the servers.
const providerKeys = Object.keys(process.env).filter((k) => /(_API_KEY|_TOKEN|_KEY|_AUTH|_PROFILE)$/.test(k) && !k.startsWith('AFE_'));
function server(name: 'plain' | 'agent', engine: string) {
	const data = join(work, name);
	mkdirSync(join(data, 'home'), { recursive: true });
	return {
		command: `node bin/afe.ts --default-graft ${boss(name)} --no-open --port ${PORTS[name]}`,
		cwd: AFE_DIR,
		port: PORTS[name],
		reuseExistingServer: false,
		env: {
			...Object.fromEntries(providerKeys.map((k) => [k, ''])),
			AFE_TOKEN: 'e2e',
			AFE_DATA: join(data, 'afe'),
			AFE_ENGINE_CMD: engine,
			AFE_DIR,
			FAKE_AGENT_STATE: join(data, 'fake-agent.json'),
			FAKE_CANVA_LOG: process.env.CANVA_E2E_LOG!,
			HOME: join(data, 'home')
		}
	};
}

export default defineConfig({
	testMatch: '**/*.e2e.ts',
	testDir: 'tests/e2e',
	globalSetup: './tests/e2e/global-setup.ts',
	...(process.env.CI ? { timeout: 90_000, expect: { timeout: 20_000 }, retries: 2 } : { timeout: 60_000 }),
	webServer: [
		server('plain', `node ${join(AFE_DIR, 'tests/fixtures/fake-acp-agent.ts')}`),
		server('agent', `node ${join(ROOT, 'tests/fixtures/canva-agent.ts')}`)
	],
	projects: [
		{ name: 'plain', testMatch: '**/plain-*.e2e.ts', use: { baseURL: `http://127.0.0.1:${PORTS.plain}` } },
		{ name: 'agent', testMatch: '**/agent-*.e2e.ts', use: { baseURL: `http://127.0.0.1:${PORTS.agent}` } }
	],
	// One engine per server; tests run serially to keep each session list predictable.
	workers: 1,
	outputDir: 'test-results'
});
