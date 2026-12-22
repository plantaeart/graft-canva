// Turns a design written as code into Canva operations. The assistant writes design.mjs, then runs, from the chat folder:
//   node .agents/skills/canva-design/scripts/compose.ts build <design.mjs> <folder>      checks it, writes preview.svg and one file per drawing
//   node .agents/skills/canva-design/scripts/compose.ts upload <folder> <layer> <url>    sends one drawing to a create_upload_url address
//   node .agents/skills/canva-design/scripts/compose.ts insert <folder> <page id>        prints the operations that place every layer
//   node .agents/skills/canva-design/scripts/compose.ts style <folder> <layer>=<element id>...   prints the operations that style live texts
// Problems go to stderr with exit 1.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createDesign, designProblems, drawingFile, insertOperations, previewFile, styleOperations, type Design } from '../../../../core/compose.ts';
import { parse, type Font } from './vendor/opentype.mjs';

type Fetch = typeof globalThis.fetch;
type Uploads = Record<string, { hash: string; mediaId: string }>;

const hash = (data: string) => createHash('sha256').update(data).digest('hex').slice(0, 16);
const readJson = <T>(file: string, fallback?: T): T => (fallback !== undefined && !existsSync(file) ? fallback : (JSON.parse(readFileSync(file, 'utf8')) as T));
const readDesign = (folder: string) => readJson<Design>(join(folder, 'design.json'));
const drawingPath = (folder: string, name: string) => join(folder, 'drawings', `${name}.svg`);

/** Letters of a font as SVG paths, with its kerning. `tracking` is in thousandths of the size. */
export function lettering(font: Font, name: string) {
	const check = (text: string) => {
		const missing = [...new Set(text)].filter((char) => !font.charToGlyphIndex(char));
		if (missing.length) throw new Error(`${name} has no ${missing.join(' ')}`);
	};
	const width = (text: string, size: number, tracking = 0) => (check(text), font.getAdvanceWidth(text, size, { kerning: true, tracking }));
	return {
		width,
		/** The size at which `text` is exactly `target` wide. */
		fit: (text: string, target: number, tracking = 0) => (target * 1000) / width(text, 1000, tracking),
		/** One line as a <path>; x,y is the start (or middle, or end) of its baseline. */
		path(text: string, o: { x?: number; y: number; size: number; fill: string; anchor?: 'start' | 'middle' | 'end'; tracking?: number }) {
			const { x = 0, y, size, fill, anchor = 'start', tracking = 0 } = o;
			const left = x - (anchor === 'start' ? 0 : width(text, size, tracking) / (anchor === 'middle' ? 2 : 1));
			check(text);
			return `<path fill="${fill}" d="${font.getPath(text, left, y, size, { kerning: true, tracking }).toPathData(1)}"/>`;
		}
	};
}

/** A Google Fonts family (open licences), kept in the folder after the first use. */
async function loadFont(folder: string, fetch: Fetch, family: string, weight: number, italic: boolean) {
	const name = `${family} ${weight}${italic ? ' italic' : ''}`;
	const file = join(folder, 'fonts', `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ttf`);
	if (!existsSync(file)) {
		const css = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:ital,wght@${italic ? 1 : 0},${weight}`);
		const url = css.ok ? /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('truetype'\)/.exec(await css.text())?.[1] : undefined;
		if (!url) throw new Error(`Google Fonts has no ${name}`);
		const font = await fetch(url);
		if (!font.ok) throw new Error(`${name}: the download answered ${font.status}`);
		mkdirSync(join(folder, 'fonts'), { recursive: true });
		writeFileSync(file, Buffer.from(await font.arrayBuffer()));
	}
	return lettering(parse(new Uint8Array(readFileSync(file)).buffer), name);
}

/** Runs design.mjs (`export default async (d) => { … }`) and writes its files; returns the drawings that are not in Canva yet. */
export async function build(source: string, folder: string, fetch: Fetch = globalThis.fetch): Promise<string[]> {
	mkdirSync(folder, { recursive: true });
	const { design, ...tools } = createDesign();
	const run = ((await import(`${pathToFileURL(resolve(source)).href}?${Date.now()}`)) as { default?: unknown }).default;
	if (typeof run !== 'function') throw new Error(`${source} must export default a function`);
	await run({ ...tools, font: (family: string, weight = 400, italic = false) => loadFont(folder, fetch, family, weight, italic) });
	const problems = designProblems(design);
	if (problems.length) throw new Error(problems.join('\n'));
	rmSync(join(folder, 'drawings'), { recursive: true, force: true });
	mkdirSync(join(folder, 'drawings'));
	for (const layer of design.layers) if (layer.kind === 'drawing') writeFileSync(drawingPath(folder, layer.name), drawingFile(layer));
	writeFileSync(join(folder, 'preview.svg'), previewFile(design));
	writeFileSync(join(folder, 'design.json'), JSON.stringify(design));
	const media = uploaded(folder);
	return design.layers.filter((layer) => layer.kind === 'drawing' && !media[layer.name]).map((layer) => layer.name);
}

/** The Canva id of each drawing whose present content was uploaded. */
function uploaded(folder: string): Record<string, string> {
	const uploads = readJson<Uploads>(join(folder, 'uploads.json'), {});
	return Object.fromEntries(
		Object.entries(uploads)
			.filter(([name, { hash: sent }]) => existsSync(drawingPath(folder, name)) && hash(readFileSync(drawingPath(folder, name), 'utf8')) === sent)
			.map(([name, { mediaId }]) => [name, mediaId])
	);
}

/** Sends one drawing to the single-use address `create_upload_url` gave, and keeps the id Canva answers. */
export async function upload(folder: string, name: string, address: string, fetch: Fetch = globalThis.fetch): Promise<string> {
	const url = new URL(address);
	if (url.protocol !== 'https:' || !/(^|\.)canva\.com$/.test(url.hostname)) throw new Error('the upload address is not on canva.com');
	if (!readDesign(folder).layers.some((layer) => layer.kind === 'drawing' && layer.name === name)) throw new Error(`no drawing is named ${name}`);
	const body = readFileSync(drawingPath(folder, name), 'utf8');
	const answer = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body });
	const text = await answer.text();
	const mediaId = answer.ok ? (JSON.parse(text) as { mediaId?: string }).mediaId : undefined;
	if (!mediaId) throw new Error(`Canva refused ${name} (${answer.status}): ${text}`);
	const file = join(folder, 'uploads.json');
	writeFileSync(file, JSON.stringify({ ...readJson<Uploads>(file, {}), [name]: { hash: hash(body), mediaId } }));
	return mediaId;
}

export const insert = (folder: string, pageId: string) => insertOperations(readDesign(folder), pageId, uploaded(folder));
export const style = (folder: string, locators: Record<string, string>) => styleOperations(readDesign(folder), locators);

if (import.meta.main) {
	const [command, ...args] = process.argv.slice(2);
	try {
		if (command === 'build' && args.length === 2) {
			const missing = await build(args[0], args[1]);
			console.log(`Preview: ${join(args[1], 'preview.svg')}\nTo upload: ${missing.join(' ') || 'nothing'}`);
		} else if (command === 'upload' && args.length === 3) console.log(await upload(args[0], args[1], args[2]));
		else if (command === 'insert' && args.length === 2) console.log(JSON.stringify(insert(args[0], args[1])));
		else if (command === 'style' && args.length > 1) console.log(JSON.stringify(style(args[0], Object.fromEntries(args.slice(1).map((pair) => pair.split('='))))));
		else throw new Error('usage: compose.ts build <design.mjs> <folder> | upload <folder> <layer> <url> | insert <folder> <page id> | style <folder> <layer>=<element id>...');
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
