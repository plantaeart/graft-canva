// A design written as code: named layers in page pixels, turned into the operations of Canva's `edit_design`.
// Pure: no network, file or AFE imports (the script in the canva-design skill does those).

export type Box = {
	x: number;
	y: number;
	width: number;
	height: number;
	/** Degrees, clockwise, around the centre. */
	rotation?: number;
	/** 0 to 1. */
	opacity?: number;
};
export type Live = {
	x: number;
	y: number;
	width: number;
	size: number;
	color: string;
	bold?: boolean;
	align?: 'start' | 'center' | 'end';
	lineHeight?: number;
};
export type Layer =
	| { kind: 'drawing'; name: string; box: Box; svg: string }
	| { kind: 'rect'; name: string; box: Box; color: string }
	| { kind: 'element'; name: string; box: Box; assetId: string }
	| { kind: 'live'; name: string; text: string; live: Live };
export type Page = { title: string; width: number; height: number; background: string };
export type Design = Page & { layers: Layer[] };
export type Operation = { type: string } & Record<string, unknown>;

/** The page and its layers, bottom to top. */
export function createDesign() {
	const design: Design = { title: '', width: 0, height: 0, background: '#ffffff', layers: [] };
	const add = (layer: Layer) => void design.layers.push(layer);
	return {
		design,
		page: (page: Page) => void Object.assign(design, page),
		/** A drawing: SVG markup whose coordinates run from 0,0 to the box's width,height. */
		drawing: (name: string, box: Box, svg: string) => add({ kind: 'drawing', name, box, svg }),
		/** A plain rectangle, a native Canva shape. */
		rect: (name: string, box: Box, color: string) => add({ kind: 'rect', name, box, color }),
		/** An item of Canva's library or of the user's uploads, by its id. */
		element: (name: string, box: Box, assetId: string) => add({ kind: 'element', name, box, assetId }),
		/** Text the user can retype in Canva; Canva sets it in its default font. */
		live: (name: string, text: string, live: Live) => add({ kind: 'live', name, text, live }),
		/** Repeatable random numbers from 0 to 1: the same seed always draws the same thing. */
		random: (seed: number) => () => {
			seed = (seed + 0x6d2b79f5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		}
	};
}

const HEX = /^#[0-9a-f]{6}$/i;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const REFUSED = /<(text|image|filter|foreignObject|script)\b/i;

/** What is wrong with a design, in words; empty when it can be sent to Canva. */
export function designProblems(design: Design): string[] {
	const problems: string[] = [];
	const { width, height } = design;
	if (!design.title) problems.push('page: title is missing');
	for (const side of [width, height])
		if (!Number.isInteger(side) || side < 40 || side > 8000) problems.push(`page: ${side} is not a whole number of pixels from 40 to 8000`);
	if (!HEX.test(design.background)) problems.push(`page: background ${design.background} is not a #rrggbb colour`);
	if (!design.layers.length) problems.push('page: no layer');
	const names = new Set<string>();
	const ids = new Map<string, string>();
	for (const layer of design.layers) {
		const say = (problem: string) => problems.push(`${layer.name}: ${problem}`);
		if (!NAME.test(layer.name)) say('a name is lowercase words joined by hyphens');
		if (names.has(layer.name)) say('two layers have this name');
		names.add(layer.name);
		if (layer.kind === 'live') {
			if (!layer.text.trim()) say('the text is empty');
			if (![layer.live.x, layer.live.y].every(Number.isFinite) || !(layer.live.width > 0)) say('x, y and width must be numbers');
			if (!Number.isInteger(layer.live.size) || layer.live.size < 1 || layer.live.size > 800) say(`size ${layer.live.size} is not a whole number from 1 to 800`);
			if (!HEX.test(layer.live.color)) say(`${layer.live.color} is not a #rrggbb colour`);
			continue;
		}
		const { x, y, width: w, height: h, rotation = 0, opacity = 1 } = layer.box;
		if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) say('the box needs numbers, with a width and a height above 0');
		else if (x >= width || y >= height || x + w <= 0 || y + h <= 0) say('the box is outside the page');
		if (!(rotation >= -180 && rotation <= 180)) say('rotation is not from -180 to 180');
		if (!(opacity >= 0 && opacity <= 1)) say('opacity is not from 0 to 1');
		if (layer.kind === 'rect' && !HEX.test(layer.color)) say(`${layer.color} is not a #rrggbb colour`);
		if (layer.kind === 'element' && !/^[\w-]{5,50}$/.test(layer.assetId)) say(`${layer.assetId} is not a Canva id`);
		if (layer.kind !== 'drawing') continue;
		const refused = REFUSED.exec(layer.svg)?.[1];
		if (refused) say(`<${refused}> is not allowed${refused === 'text' ? ': draw letters with font().path()' : ''}`);
		if (/\b(NaN|undefined|Infinity)\b/.test(layer.svg)) say('the markup holds NaN, undefined or Infinity');
		if (!layer.svg.trim()) say('the drawing is empty');
		for (const [, id] of layer.svg.matchAll(/\bid="([^"]+)"/g)) {
			if (ids.has(id)) say(`the id "${id}" is already used in ${ids.get(id)}`);
			ids.set(id, layer.name);
		}
	}
	return problems;
}

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const round = (n: number) => Math.round(n * 100) / 100;

/** The file of one drawing. Canva refuses tiny drawings, so a small one declares a larger size (the box decides the real one). */
export function drawingFile({ box: { width, height }, svg }: Extract<Layer, { kind: 'drawing' }>): string {
	const scale = Math.max(1, 200 / Math.min(width, height));
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width * scale)}" height="${round(height * scale)}" viewBox="0 0 ${round(width)} ${round(height)}">${svg}</svg>\n`;
}

/** The whole page as one SVG, to look at before anything is sent. A library element shows as a dashed box. */
export function previewFile(design: Design): string {
	const { width, height } = design;
	const body = design.layers.map((layer) => {
		if (layer.kind === 'live') {
			const { x, y, width: w, size, color, bold, align = 'start', lineHeight = 1.4 } = layer.live;
			const at = align === 'start' ? x : align === 'center' ? x + w / 2 : x + w;
			const anchor = align === 'center' ? 'middle' : align;
			return layer.text
				.split('\n')
				.map((line, i) => `<text x="${at}" y="${round(y + size * (1.05 + i * lineHeight))}" font-family="Open Sans, sans-serif" font-size="${size}" font-weight="${bold ? 700 : 400}" fill="${color}" text-anchor="${anchor}">${escape(line)}</text>`)
				.join('');
		}
		const { x, y, width: w, height: h, rotation = 0, opacity = 1 } = layer.box;
		const inner =
			layer.kind === 'drawing'
				? `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${layer.svg}</svg>`
				: layer.kind === 'rect'
					? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${layer.color}"/>`
					: `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#888888" stroke-width="4" stroke-dasharray="16 12"/>`;
		return `<g opacity="${opacity}" transform="rotate(${rotation} ${x + w / 2} ${y + h / 2})">${inner}</g>`;
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${design.background}"/>${body.join('')}</svg>\n`;
}

/** The operations that put every layer on the page, bottom to top. `media` is the Canva id of each uploaded drawing. */
export function insertOperations(design: Design, pageId: string, media: Record<string, string>): Operation[] {
	return design.layers.map((layer): Operation => {
		if (layer.kind === 'live') {
			const { x, y, width } = layer.live;
			return { type: 'add_text', page_id: pageId, text: layer.text, left: x, top: y, width };
		}
		const { x, y, width, height, rotation, opacity } = layer.box;
		const place = {
			page_id: pageId,
			left: round(x),
			top: round(y),
			width: round(width),
			height: round(height),
			...(rotation ? { rotation } : {}),
			...(opacity === undefined ? {} : { opacity })
		};
		if (layer.kind === 'rect')
			return { type: 'insert_shape', ...place, path: 'M0 0 H100 V100 H0 Z', view_box_width: 100, view_box_height: 100, color: layer.color };
		const id = layer.kind === 'element' ? layer.assetId : media[layer.name];
		if (!id) throw new Error(`${layer.name} is not uploaded yet`);
		return { type: 'insert_fill', ...place, asset_type: 'image', asset_id: id, alt_text: layer.name };
	});
}

/** The operations that style the live texts. `locators` is the element Canva made for each, by layer name. */
export function styleOperations(design: Design, locators: Record<string, string>): Operation[] {
	return design.layers.flatMap((layer): Operation[] => {
		if (layer.kind !== 'live') return [];
		const locator = locators[layer.name];
		if (!locator) throw new Error(`${layer.name} has no element id`);
		const { size, color, bold, align = 'start', lineHeight = 1.4 } = layer.live;
		return [
			{
				type: 'format_text',
				locator_id: locator,
				formatting: { font_size: size, color, font_weight: bold ? 'bold' : 'normal', text_align: align, line_height: lineHeight }
			}
		];
	});
}
