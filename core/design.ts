// A design card (what the agent shows in the chat) and a design record (what is kept in afe.data). Pure: no AFE or DOM imports.

export const DesignStatus = { Created: 'created', Edited: 'edited', Exported: 'exported' } as const;
export type DesignStatus = (typeof DesignStatus)[keyof typeof DesignStatus];

export const DesignProblem = {
	Missing: 'missing',
	Type: 'type',
	Invalid: 'invalid',
	NotHttps: 'not-https',
	Host: 'host',
	Unknown: 'unknown',
	Status: 'status'
} as const;
export type DesignProblem = (typeof DesignProblem)[keyof typeof DesignProblem];
export type Problem = { field: string; code: DesignProblem };

export type DesignCard = {
	id: string;
	title: string;
	url: string;
	thumbnailUrl?: string;
	format?: string;
	status?: DesignStatus;
	brief?: string;
};
export type DesignRecord = Omit<DesignCard, 'status'> & { status: DesignStatus; createdAt: string; updatedAt: string };
export type Parsed<T> = { ok: true; value: T } | { ok: false; problems: Problem[] };

/** The only addresses a card or the list may load: https on canva.com or a subdomain. */
const CANVA_HOST = 'canva.com';

type Kind = 'id' | 'text' | 'url' | 'status' | 'time';
type Rule = { kind: Kind; required?: boolean; max?: number };
const CARD: Record<string, Rule> = {
	id: { kind: 'id', required: true },
	title: { kind: 'text', required: true, max: 200 },
	url: { kind: 'url', required: true },
	thumbnailUrl: { kind: 'url' },
	format: { kind: 'text', max: 80 },
	status: { kind: 'status' },
	brief: { kind: 'text', max: 2000 }
};
const RECORD: Record<string, Rule> = {
	...CARD,
	status: { kind: 'status', required: true },
	createdAt: { kind: 'time', required: true },
	updatedAt: { kind: 'time', required: true }
};

const STATUSES: readonly string[] = Object.values(DesignStatus);
// Canva ids are letters, digits, `_` and `-`; 64 is also the longest key afe.data takes.
const ID_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;

function urlProblem(text: string): DesignProblem | null {
	let url: URL;
	try {
		url = new URL(text);
	} catch {
		return DesignProblem.Invalid;
	}
	if (url.protocol !== 'https:') return DesignProblem.NotHttps;
	const onList = url.hostname === CANVA_HOST || url.hostname.endsWith(`.${CANVA_HOST}`);
	return onList && !url.username && !url.password && !url.port ? null : DesignProblem.Host;
}

function problemOf(rule: Rule, value: string): DesignProblem | null {
	if (rule.kind === 'url') return urlProblem(value);
	if (rule.kind === 'id') return ID_SHAPE.test(value) ? null : DesignProblem.Invalid;
	if (rule.kind === 'status') return STATUSES.includes(value) ? null : DesignProblem.Status;
	if (rule.kind === 'time') return Number.isNaN(Date.parse(value)) ? DesignProblem.Invalid : null;
	return value.length > (rule.max ?? Infinity) ? DesignProblem.Invalid : null;
}

function parse<T>(input: unknown, rules: Record<string, Rule>): Parsed<T> {
	if (typeof input !== 'object' || input === null || Array.isArray(input))
		return { ok: false, problems: [{ field: '', code: DesignProblem.Type }] };
	const given = input as Record<string, unknown>;
	const problems: Problem[] = Object.keys(given)
		.filter((field) => given[field] !== undefined && !(field in rules))
		.map((field) => ({ field, code: DesignProblem.Unknown }));
	const value: Record<string, string> = {};
	for (const [field, rule] of Object.entries(rules)) {
		const text = given[field];
		if (text === undefined || (typeof text === 'string' && !text.trim() && rule.required)) {
			if (rule.required) problems.push({ field, code: DesignProblem.Missing });
		} else if (typeof text !== 'string') problems.push({ field, code: DesignProblem.Type });
		else {
			const code = problemOf(rule, text);
			if (code) problems.push({ field, code });
			else value[field] = text;
		}
	}
	return problems.length ? { ok: false, problems } : { ok: true, value: value as T };
}

/** The JSON of a `design-card` block. */
export function parseDesignCard(input: unknown): { ok: true; card: DesignCard } | { ok: false; problems: Problem[] } {
	const out = parse<DesignCard>(input, CARD);
	return out.ok ? { ok: true, card: out.value } : out;
}

/** A row of the `designs` collection, as read back. */
export function parseDesignRecord(input: unknown): { ok: true; record: DesignRecord } | { ok: false; problems: Problem[] } {
	const out = parse<DesignRecord>(input, RECORD);
	return out.ok ? { ok: true, record: out.value } : out;
}

/**
 * The record to put after a write at `now`: the card's fields over the existing record, `createdAt` kept, `updatedAt` = now.
 * A card without a status keeps the record's, else it is `created`.
 */
export function writeRecord(
	existing: DesignRecord | undefined,
	input: unknown,
	now: Date
): { ok: true; record: DesignRecord } | { ok: false; problems: Problem[] } {
	const card = parseDesignCard(input);
	if (!card.ok) return card;
	const stamp = now.toISOString();
	return {
		ok: true,
		record: {
			...existing,
			...card.card,
			status: card.card.status ?? existing?.status ?? DesignStatus.Created,
			createdAt: existing?.createdAt ?? stamp,
			updatedAt: stamp
		}
	};
}

// shortcut: ids that differ only by case share a row, when Canva ids are not meant to be case-sensitive in practice; upgrade if two designs ever collide.
/** The `afe.data` key of a design: a key is `[a-z0-9._-]`. */
export const recordKey = (id: string): string => id.toLowerCase();
