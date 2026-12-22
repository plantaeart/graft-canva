// The part of opentype.js 2.0.2 (MIT, opentype.LICENSE) that compose.ts uses. opentype.mjs is its unmodified minified build.
export type TextOptions = { kerning?: boolean; tracking?: number };
export type Font = {
	charToGlyphIndex(char: string): number;
	getAdvanceWidth(text: string, size: number, options?: TextOptions): number;
	getPath(text: string, x: number, y: number, size: number, options?: TextOptions): { toPathData(decimals: number): string };
};
export function parse(data: ArrayBuffer): Font;
