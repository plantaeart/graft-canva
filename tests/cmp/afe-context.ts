// A fake `afe` context for component tests: texts come from the real ui/locales/en.json (ICU plurals aside, `{name}` is filled).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AfeContext } from '$afe';

const en = JSON.parse(readFileSync(join(process.cwd(), 'ui/locales/en.json'), 'utf8')) as Record<string, unknown>;
const text = (key: string): string => {
	const found = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en);
	return typeof found === 'string' ? found : key;
};

export type Row = { key: string; value: unknown; updatedAt: string };

export function fakeAfe(initial: Row[] = []) {
	const sent: string[] = [];
	const notes: (string | undefined)[] = [];
	const toasts: string[] = [];
	const rows = new Map(initial.map((row) => [row.key, row]));
	const afe = {
		send: (message: string, options?: { note?: string }) => {
			sent.push(message);
			notes.push(options?.note);
		},
		t: (key: string, values: Record<string, unknown> = {}) =>
			text(key)
				.replace(/\{count, plural, one \{([^}]*)\} other \{([^}]*)\}\}/, (_, one: string, other: string) => (values.count === 1 ? one : other))
				.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? '')).replace(/#/g, String(values.count ?? '#')),
		toast: (message: string) => void toasts.push(message),
		locale: () => 'en',
		data: {
			list: async () => ({ rows: [...rows.values()], cursor: null }),
			get: async (_: string, key: string) => rows.get(key) ?? null,
			put: async (_: string, key: string, value: unknown) => void rows.set(key, { key, value, updatedAt: '' }),
			delete: async (_: string, key: string) => void rows.delete(key)
		}
	} as unknown as AfeContext; // only what the components under test use
	return { afe, sent, notes, toasts, rows };
}
