import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkQuestionRound, parseBrief, renderBrief } from '../../core/brief.ts';

const full = {
	goal: 'Announce the spring sale',
	audience: 'Local shoppers',
	format: 'Instagram post',
	size: '1080x1350',
	mood: 'Fresh and playful',
	colors: ['#FF6F61', 'soft green'],
	fonts: ['Poppins'],
	text: 'Spring sale: 30% off until Sunday',
	images: ['photo of tulips'],
	notes: 'Keep the logo bottom right'
};

test('T-CANVA-UNIT-003 a brief needs goal, format and text with the right types, and its Markdown holds every given field', () => {
	const ok = parseBrief(full);
	assert.deepEqual(ok, { ok: true, brief: full });

	const md = renderBrief(full);
	for (const value of [full.goal, full.audience, full.format, full.size, full.mood, ...full.colors, ...full.fonts, full.text, ...full.images, full.notes])
		assert.ok(md.includes(value), value);

	// Only goal, format and text are required; the rest defaults to empty and is left out of the Markdown.
	const small = parseBrief({ goal: 'g', format: 'f', text: 't' });
	assert.deepEqual(small, {
		ok: true,
		brief: { goal: 'g', audience: '', format: 'f', mood: '', colors: [], fonts: [], text: 't', images: [], notes: '' }
	});
	assert.ok(!renderBrief(small.ok ? small.brief : full).includes('Audience'));

	const errors = (input: unknown) => (parseBrief(input).ok ? [] : (parseBrief(input) as { errors: string[] }).errors);
	assert.deepEqual(errors({ ...full, goal: undefined }), ['goal: required']);
	assert.deepEqual(errors({ ...full, format: '  ' }), ['format: required']);
	assert.deepEqual(errors({ ...full, text: 4 }), ['text: must be text']);
	assert.deepEqual(errors({ ...full, colors: 'red' }), ['colors: must be a list of text']);
	assert.deepEqual(errors({ ...full, images: [1] }), ['images: must be a list of text']);
	assert.deepEqual(errors({ ...full, size: 3 }), ['size: must be text']);
	assert.deepEqual(errors({ ...full, tone: 'x' }), ['tone: unknown field']);
	assert.deepEqual(errors(null), ['the brief must be an object']);

	// canva-brief asks in rounds of at most 4 questions with 2 to 5 options each.
	const q = (n: number) => ({ question: 'Which?', options: Array.from({ length: n }, (_, i) => `o${i}`) });
	assert.deepEqual(checkQuestionRound([q(2), q(5), q(3), q(4)]), []);
	assert.deepEqual(checkQuestionRound([q(2), q(2), q(2), q(2), q(2)]), ['a round has at most 4 questions']);
	assert.deepEqual(checkQuestionRound([q(1)]), ['"Which?" needs 2 to 5 options']);
	assert.deepEqual(checkQuestionRound([q(6)]), ['"Which?" needs 2 to 5 options']);
	assert.deepEqual(checkQuestionRound([]), ['a round has at least 1 question']);

	// The skill's script validates a brief from stdin and saves the Markdown file; a bad brief exits 1 and writes nothing.
	const script = new URL('../../.agents/skills/canva-brief/scripts/brief.ts', import.meta.url).pathname;
	const out = join(mkdtempSync(join(tmpdir(), 'canva-brief-')), 'brief.md');
	const run = (input: unknown) => spawnSync(process.execPath, [script, out], { input: JSON.stringify(input), encoding: 'utf8' });
	const bad = run({ goal: 'g' });
	assert.equal(bad.status, 1);
	assert.match(bad.stderr, /format: required[\s\S]*text: required/);
	assert.throws(() => readFileSync(out), /ENOENT/);
	assert.equal(run(full).status, 0);
	assert.equal(readFileSync(out, 'utf8'), renderBrief(full));
});
