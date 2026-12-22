import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDesign, designProblems, drawingFile, type Design, type Layer } from '../../core/compose.ts';
import { build, insert, style, upload } from '../../.agents/skills/canva-design/scripts/compose.ts';

const BOX = { x: 10, y: 20, width: 300, height: 100 };
function design(edit: (d: Omit<ReturnType<typeof createDesign>, 'design'>) => void): Design {
	const { design: made, ...d } = createDesign();
	d.page({ title: 'Poster', width: 1080, height: 1350, background: '#f4e9d2' });
	edit(d);
	return made;
}

test('T-CANVA-UNIT-008 a design that Canva would refuse or show wrong is refused with the layer and the reason', () => {
	assert.deepEqual(designProblems(design((d) => d.rect('band', BOX, '#1d2433'))), []);
	const cases: [RegExp, (d: Parameters<Parameters<typeof design>[0]>[0]) => void][] = [
		[/no layer/, () => {}],
		[/background red/, (d) => (d.page({ title: 'P', width: 100, height: 100, background: 'red' }), d.rect('a', BOX, '#000000'))],
		[/9000 is not a whole number/, (d) => (d.page({ title: 'P', width: 9000, height: 100, background: '#ffffff' }), d.rect('a', BOX, '#000000'))],
		[/two layers/, (d) => (d.rect('a', BOX, '#000000'), d.rect('a', BOX, '#000000'))],
		[/lowercase words/, (d) => d.rect('My band', BOX, '#000000')],
		[/outside the page/, (d) => d.rect('a', { ...BOX, x: 1080 }, '#000000')],
		[/width and a height above 0/, (d) => d.rect('a', { ...BOX, width: Number.NaN }, '#000000')],
		[/draw letters with font/, (d) => d.drawing('a', BOX, '<text>Hello</text>')],
		[/<image> is not allowed/, (d) => d.drawing('a', BOX, '<image href="x"/>')],
		[/NaN, undefined/, (d) => d.drawing('a', BOX, '<circle r="NaN"/>')],
		[/already used in a/, (d) => (d.drawing('a', BOX, '<g id="x"/>'), d.drawing('b', BOX, '<g id="x"/>'))],
		[/size 12.5/, (d) => d.live('a', 'Hi', { x: 0, y: 0, width: 100, size: 12.5, color: '#000000' })],
		[/not a Canva id/, (d) => d.element('a', BOX, 'https://x')]
	];
	for (const [reason, edit] of cases) assert.match(designProblems(design(edit)).join('\n'), reason);
	// Canva refuses tiny drawings: a thin one declares a larger size and keeps its coordinates.
	const thin = drawingFile({ kind: 'drawing', name: 'a', box: { ...BOX, height: 10 }, svg: '<g/>' } satisfies Layer);
	assert.match(thin, /width="6000" height="200" viewBox="0 0 300 10"/);
});

test('T-CANVA-UNIT-009 a design file builds to drawings, uploads each once until it changes, and prints its layers bottom to top as Canva operations', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'canva-compose-'));
	const out = join(dir, 'poster');
	const file = join(dir, 'design.mjs');
	const write = (color: string) =>
		writeFileSync(
			file,
			`export default async (d) => {
				const r = d.random(7);
				d.page({ title: 'Poster', width: 1080, height: 1350, background: '#f4e9d2' });
				d.rect('band', { x: 0, y: 0, width: 1080, height: 90, opacity: 0.5 }, '#1d2433');
				d.drawing('sun', { x: 10.123, y: 20, width: 300, height: 300, rotation: -4 }, \`<circle cx="150" cy="150" r="\${100 + r() * 50}" fill="${color}"/>\`);
				d.element('bottle', { x: 500, y: 20, width: 100, height: 200 }, 'MACLsVgxDu4');
				d.live('date', 'Saturday', { x: 10, y: 900, width: 500, size: 48, color: '#1d2433', align: 'center' });
			};`
		);
	const sent: { url: string; body: string }[] = [];
	const canva = (async (url: URL, init: { body: string }) => {
		sent.push({ url: String(url), body: init.body });
		return new Response(JSON.stringify({ mediaId: `MA${sent.length}` }), { status: 201 });
	}) as unknown as typeof fetch;

	write('#c8452d');
	assert.deepEqual(await build(file, out), ['sun']);
	assert.ok(readFileSync(join(out, 'preview.svg'), 'utf8').includes('Saturday'));
	assert.throws(() => insert(out, 'PB1'), /sun is not uploaded yet/);
	// Only an address of Canva gets the file, and only for a drawing of the design.
	await assert.rejects(upload(out, 'sun', 'https://evil.example/canva.com', canva), /not on canva\.com/);
	await assert.rejects(upload(out, 'sun', 'http://www.canva.com/u', canva), /not on canva\.com/);
	await assert.rejects(upload(out, '../design', 'https://www.canva.com/u', canva), /no drawing is named/);
	assert.equal(sent.length, 0);
	const refusing = (async () => new Response('{"body":"Unsupported file"}', { status: 400 })) as unknown as typeof fetch;
	await assert.rejects(upload(out, 'sun', 'https://www.canva.com/u', refusing), /400.*Unsupported file/);
	assert.equal(await upload(out, 'sun', 'https://www.canva.com/u', canva), 'MA1');
	assert.equal(sent[0].body, readFileSync(join(out, 'drawings/sun.svg'), 'utf8'));

	assert.deepEqual(insert(out, 'PB1'), [
		{ type: 'insert_shape', page_id: 'PB1', left: 0, top: 0, width: 1080, height: 90, opacity: 0.5, path: 'M0 0 H100 V100 H0 Z', view_box_width: 100, view_box_height: 100, color: '#1d2433' },
		{ type: 'insert_fill', page_id: 'PB1', left: 10.12, top: 20, width: 300, height: 300, rotation: -4, asset_type: 'image', asset_id: 'MA1', alt_text: 'sun' },
		{ type: 'insert_fill', page_id: 'PB1', left: 500, top: 20, width: 100, height: 200, asset_type: 'image', asset_id: 'MACLsVgxDu4', alt_text: 'bottle' },
		{ type: 'add_text', page_id: 'PB1', text: 'Saturday', left: 10, top: 900, width: 500 }
	]);
	assert.deepEqual(style(out, { date: 'PB1-LB4' }), [
		{ type: 'format_text', locator_id: 'PB1-LB4', formatting: { font_size: 48, color: '#1d2433', font_weight: 'normal', text_align: 'center', line_height: 1.4 } }
	]);
	assert.throws(() => style(out, {}), /date has no element id/);

	// The same code draws the same thing, so nothing is sent again; a changed drawing is.
	assert.deepEqual(await build(file, out), []);
	write('#1f4e5f');
	assert.deepEqual(await build(file, out), ['sun']);
	assert.throws(() => insert(out, 'PB1'), /not uploaded yet/);
});

test('T-CANVA-UNIT-010 lettering uses a downloaded font once, fits a width, keeps the anchor and names a missing letter', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'canva-font-'));
	const out = join(dir, 'poster');
	const file = join(dir, 'design.mjs');
	writeFileSync(
		file,
		`export default async (d) => {
			const f = await d.font('Test Face', 700);
			const size = f.fit('AA', 400);
			d.page({ title: 'Poster', width: 1080, height: 1350, background: '#f4e9d2' });
			d.drawing('title', { x: 0, y: 0, width: 1000, height: 500 }, f.path('AA', { x: 500, y: 400, size, fill: '#1d2433', anchor: 'middle' }));
			globalThis.measured = { size, width: f.width('AA', size), tracked: f.width('AA', 100, 100) - f.width('AA', 100) };
			try { f.path('Aé', { y: 0, size: 10, fill: '#000000' }); } catch (error) { globalThis.missing = error.message; }
		};`
	);
	const ttf = readFileSync(new URL('../fixtures/box-letter.ttf', import.meta.url));
	const asked: string[] = [];
	const google = (async (url: string | URL) => {
		asked.push(String(url));
		return String(url).includes('css2')
			? new Response("src: url(https://fonts.gstatic.com/s/test.ttf) format('truetype');")
			: new Response(ttf);
	}) as unknown as typeof fetch;
	await build(file, out, google);
	const { measured, missing } = globalThis as unknown as { measured: { size: number; width: number; tracked: number }; missing: string };
	assert.ok(Math.abs(measured.width - 400) < 0.01, `${measured.width}`);
	assert.ok(measured.tracked > 0);
	assert.match(missing, /Test Face 700 has no é/);
	// Centred on x = 500, 400 wide: the first letter starts at 300.
	assert.match(readFileSync(join(out, 'drawings/title.svg'), 'utf8'), /d="M300(\.0)?[ ,]?/);
	assert.deepEqual(asked, ['https://fonts.googleapis.com/css2?family=Test%20Face:ital,wght@0,700', 'https://fonts.gstatic.com/s/test.ttf']);
	await build(file, out, google);
	assert.equal(asked.length, 2);
	assert.ok(existsSync(join(out, 'fonts/test-face-700.ttf')));

	const none = (async () => new Response('', { status: 400 })) as unknown as typeof fetch;
	await assert.rejects(build(file, join(dir, 'other'), none), /Google Fonts has no Test Face 700/);
});
