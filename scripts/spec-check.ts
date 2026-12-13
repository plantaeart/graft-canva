// Checks specs/**/S-*.md: frontmatter, that `tests` equals the codes of Acceptance, that `refs` exist, and that the test codes
// of every `implemented` spec exist in test titles, each code in exactly one title. Run: node scripts/spec-check.ts
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const STATUSES = ['draft', 'approved', 'implemented', 'deprecated', 'removed'];
const SKIP = new Set(['node_modules', '.git', '.afe', '.direnv', 'test-results']);

function* walk(dir: string): Generator<string> {
	for (const name of readdirSync(dir)) {
		if (SKIP.has(name)) continue;
		const path = join(dir, name);
		if (statSync(path).isDirectory()) yield* walk(path);
		else yield path;
	}
}

/** The frontmatter of a spec: `key: value` lines and `- item` lists under a key. */
function frontmatter(text: string): { data: Record<string, string | string[]>; body: string } | null {
	const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
	if (!match) return null;
	const data: Record<string, string | string[]> = {};
	let list: string[] | null = null;
	for (const line of match[1].split('\n')) {
		const item = /^\s+-\s+(.+)$/.exec(line);
		if (item && list) list.push(item[1].trim());
		else {
			const [, key, value] = /^([a-z]+):\s*(.*)$/.exec(line) ?? [];
			if (!key) continue;
			if (value) (data[key] = value.replace(/\s+#.*$/, '').trim()), (list = null);
			else data[key] = list = [];
		}
	}
	return { data, body: match[2] };
}

const problems: string[] = [];
const fail = (where: string, message: string) => problems.push(`${where}: ${message}`);

type Spec = { code: string; status: string; tests: string[] };
const specs: Spec[] = [];
for (const file of walk(join(root, 'specs'))) {
	if (!/S-[A-Z]+-\d+\.md$/.test(file)) continue;
	const where = relative(root, file);
	const parsed = frontmatter(readFileSync(file, 'utf8'));
	if (!parsed) {
		fail(where, 'no frontmatter');
		continue;
	}
	const { data, body } = parsed;
	for (const key of ['code', 'title', 'type', 'status', 'summary'])
		if (typeof data[key] !== 'string' || !data[key]) fail(where, `${key} is missing`);
	const code = String(data.code);
	if (!where.endsWith(`${code}.md`)) fail(where, `code ${code} does not match the file name`);
	if (!STATUSES.includes(String(data.status))) fail(where, `status ${data.status} is not one of ${STATUSES.join(', ')}`);
	if (String(data.title).length > 80) fail(where, 'title is over 80 characters');
	// A long summary is advice from the template, not a rule that breaks the contract.
	if (String(data.summary).length > 140) console.warn(`${where}: summary is over 140 characters`);
	for (const ref of Array.isArray(data.refs) ? data.refs : []) if (!existsSync(join(root, ref))) fail(where, `ref ${ref} does not exist`);
	const tests = Array.isArray(data.tests) ? data.tests : [];
	const acceptance = body.split(/^## /m).find((section) => section.startsWith('Acceptance')) ?? '';
	const named = [...new Set(acceptance.match(/\bT-[A-Z]+-[A-Z0-9]+-\d+\b/g) ?? [])];
	if (named.slice().sort().join() !== tests.slice().sort().join())
		fail(where, `tests (${tests.join(', ')}) differ from the codes of Acceptance (${named.join(', ')})`);
	specs.push({ code, status: String(data.status), tests });
}

// Test titles: `test('T-X-Y-001 …'` or `it(`; the code leads the title.
const titles = new Map<string, string[]>();
for (const file of walk(join(root, 'tests'))) {
	if (!/\.(test|e2e)\.ts$/.test(file)) continue;
	for (const [, code] of readFileSync(file, 'utf8').matchAll(/\b(?:test|it)(?:\.\w+)?\(\s*['"`](T-[A-Z]+-[A-Z0-9]+-\d+)\b/g))
		titles.set(code, [...(titles.get(code) ?? []), relative(root, file)]);
}
for (const [code, files] of titles) if (files.length > 1) fail(code, `used in ${files.length} test titles (${files.join(', ')})`);
const known = new Set(specs.flatMap((spec) => spec.tests));
for (const code of titles.keys()) if (!known.has(code)) fail(code, 'a test title uses a code no spec names');
for (const spec of specs)
	if (spec.status === 'implemented')
		for (const code of spec.tests) if (!titles.has(code)) fail(spec.code, `implemented, but no test title starts with ${code}`);

if (problems.length) {
	console.error(problems.join('\n'));
	process.exit(1);
}
console.log(`spec-check: ${specs.length} specs, ${titles.size} test codes: OK`);
