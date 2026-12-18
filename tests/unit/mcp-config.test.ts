import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { checkMcpConfig, findSecrets } from '../../core/mcp-config.ts';

const root = new URL('../../', import.meta.url).pathname;
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const declared = () => JSON.parse(read('.mcp.json'));

// Files a person could commit: everything but installs, git, generated and local-only folders.
const SKIP = new Set(['node_modules', '.git', '.afe', '.direnv', 'test-results', 'bun.lock']);
function* files(dir: string): Generator<string> {
	for (const name of readdirSync(dir)) {
		if (SKIP.has(name) || name === '.env') continue;
		const path = join(dir, name);
		if (statSync(path).isDirectory()) yield* files(path);
		else yield path;
	}
}

test('T-CANVA-UNIT-001 .mcp.json is exactly the one http declaration, a planted header, env, key or second server fails, and no repo file holds a secret', () => {
	assert.deepEqual(declared(), {
		mcpServers: { canva: { type: 'http', url: 'https://mcp.canva.com/mcp' } }
	});
	assert.deepEqual(checkMcpConfig(declared()), []);

	const plant = (edit: (server: Record<string, unknown>, all: Record<string, unknown>) => void) => {
		const config = declared();
		edit(config.mcpServers.canva, config.mcpServers);
		return checkMcpConfig(config);
	};
	assert.deepEqual(plant((s) => (s.headers = { Authorization: 'x' })), ['canva: headers is not allowed']);
	assert.deepEqual(plant((s) => (s.env = {})), ['canva: env is not allowed']);
	assert.deepEqual(plant((s) => (s.apiKey = 'k')), ['canva: apiKey is not allowed']);
	assert.deepEqual(plant((s) => (s.url = 'https://mcp.canva.com/mcp?token=abc')), [
		'canva: url must be https://mcp.canva.com/mcp'
	]);
	assert.deepEqual(plant((_, all) => (all.other = { command: 'x' })), ['other: only the canva server is allowed']);
	assert.deepEqual(checkMcpConfig({ mcpServers: {} }), ['canva: the server is missing']);
	assert.deepEqual(checkMcpConfig('nope'), ['.mcp.json must be an object with mcpServers']);

	// The mcp: block of afe.yaml labels the server and has no key slot (AFE's Sign in button does the login).
	const yaml = read('afe.yaml');
	assert.match(yaml, /^mcp:\n {2}canva:\n/m);
	assert.doesNotMatch(yaml, /^\s*keys:/m);
	// The Graft needs the server (AFE disables the Graft until it is ready): the name matches the one declared.
	assert.match(yaml, /^requires: \[canva\]$/m);

	// Built at run time, so this file does not look like a leak to the scan below.
	const planted = (...parts: string[]) => parts.join('');
	assert.deepEqual(findSecrets(planted('{"a":"Bearer ', 'abcdefghijklmnopqrstuvwxyz012345"}')), ['bearer token']);
	assert.deepEqual(findSecrets(planted('client_', 'secret: "s3cr3t', 'valuevaluevalue1"')), ['assignment of a secret']);
	assert.deepEqual(findSecrets(planted('x ey', 'JhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig')), ['JWT']);
	assert.deepEqual(findSecrets('the token is never stored; AFE_ADMIN_PASSWORD='), []);

	const found = [...files(root)].flatMap((file) =>
		findSecrets(readFileSync(file, 'utf8')).map((kind) => `${relative(root, file)}: ${kind}`)
	);
	assert.deepEqual(found, []);
});
