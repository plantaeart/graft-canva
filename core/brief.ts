// The design brief of canva-brief: its schema and its Markdown. Pure: no AFE or DOM imports.

export type Brief = {
	goal: string;
	audience: string;
	format: string;
	size?: string;
	mood: string;
	colors: string[];
	fonts: string[];
	text: string;
	images: string[];
	notes: string;
};

const REQUIRED = ['goal', 'format', 'text'] as const;
const OPTIONAL_TEXT = ['audience', 'size', 'mood', 'notes'] as const;
const LISTS = ['colors', 'fonts', 'images'] as const;
const KNOWN: readonly string[] = [...REQUIRED, ...OPTIONAL_TEXT, ...LISTS];

/** Checks a brief JSON; the optional text fields default to '' and the lists to [] (`size` stays absent). */
export function parseBrief(input: unknown): { ok: true; brief: Brief } | { ok: false; errors: string[] } {
	if (typeof input !== 'object' || input === null || Array.isArray(input))
		return { ok: false, errors: ['the brief must be an object'] };
	const given = input as Record<string, unknown>;
	const errors = Object.keys(given)
		.filter((key) => !KNOWN.includes(key))
		.map((key) => `${key}: unknown field`);
	const text = (key: string, required: boolean): string => {
		const value = given[key];
		if (value === undefined || (required && typeof value === 'string' && !value.trim())) {
			if (required) errors.push(`${key}: required`);
			return '';
		}
		if (typeof value !== 'string') errors.push(`${key}: must be text`);
		return typeof value === 'string' ? value : '';
	};
	const list = (key: string): string[] => {
		const value = given[key] ?? [];
		if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value;
		errors.push(`${key}: must be a list of text`);
		return [];
	};
	const brief: Brief = {
		goal: text('goal', true),
		audience: text('audience', false),
		format: text('format', true),
		mood: text('mood', false),
		colors: list('colors'),
		fonts: list('fonts'),
		text: text('text', true),
		images: list('images'),
		notes: text('notes', false)
	};
	const size = text('size', false);
	if (size) brief.size = size;
	return errors.length ? { ok: false, errors } : { ok: true, brief };
}

/** The brief as the Markdown file saved in the chat folder; empty fields are left out. */
export function renderBrief(brief: Brief): string {
	const section = (title: string, body: string) => (body ? `## ${title}\n${body}\n` : '');
	const bullets = (items: string[]) => items.map((item) => `- ${item}`).join('\n');
	return [
		'# Design brief\n',
		section('Goal', brief.goal),
		section('Audience', brief.audience),
		section('Format', brief.size ? `${brief.format} (${brief.size})` : brief.format),
		section('Mood', brief.mood),
		section('Colours', bullets(brief.colors)),
		section('Fonts', bullets(brief.fonts)),
		section('Text', brief.text),
		section('Images', bullets(brief.images)),
		section('Notes', brief.notes)
	]
		.filter(Boolean)
		.join('\n');
}

export type Question = { question: string; options: readonly string[] };

/** What is wrong with a round of questions (canva-brief: 1 to 4 questions, 2 to 5 options each); empty when fine. */
export function checkQuestionRound(round: readonly Question[]): string[] {
	const problems: string[] = [];
	if (round.length < 1) problems.push('a round has at least 1 question');
	if (round.length > 4) problems.push('a round has at most 4 questions');
	for (const { question, options } of round)
		if (options.length < 2 || options.length > 5) problems.push(`"${question}" needs 2 to 5 options`);
	return problems;
}
