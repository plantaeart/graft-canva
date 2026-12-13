import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { DesignProblem, parseDesignRecord, recordKey, writeRecord } from '../../core/design.ts';

const card = { id: 'DAFexample1', title: 'Launch post', url: 'https://www.canva.com/d/EXAMPLE_EDIT' };
const T1 = new Date('2026-12-13T10:00:00.000Z');
const T2 = new Date('2026-12-13T11:30:00.000Z');

test('T-CANVA-UNIT-006 a design record needs its fields, updatedAt follows each write, createdAt stays and an unknown field is refused', () => {
	const first = writeRecord(undefined, card, T1);
	assert.deepEqual(first, {
		ok: true,
		record: { ...card, status: 'created', createdAt: T1.toISOString(), updatedAt: T1.toISOString() }
	});

	const second = writeRecord(first.ok ? first.record : undefined, { ...card, title: 'Launch post v2', status: 'edited' }, T2);
	assert.deepEqual(second, {
		ok: true,
		record: {
			...card,
			title: 'Launch post v2',
			status: 'edited',
			createdAt: T1.toISOString(),
			updatedAt: T2.toISOString()
		}
	});

	// A write without a status keeps the one the record had.
	const third = writeRecord(second.ok ? second.record : undefined, card, T2);
	assert.equal(third.ok && third.record.status, 'edited');

	// What a write refuses: an unknown field, an address off the Canva list, a missing title.
	assert.deepEqual(writeRecord(undefined, { ...card, color: 'red' }, T1), {
		ok: false,
		problems: [{ field: 'color', code: DesignProblem.Unknown }]
	});
	assert.deepEqual(writeRecord(undefined, { ...card, url: 'https://evil.example/x' }, T1), {
		ok: false,
		problems: [{ field: 'url', code: DesignProblem.Host }]
	});

	// A stored row is checked the same way: required fields (status and both times too) and no unknown field.
	const stored = { ...card, status: 'created', createdAt: T1.toISOString(), updatedAt: T2.toISOString() };
	assert.equal(parseDesignRecord(stored).ok, true);
	for (const field of ['id', 'title', 'url', 'status', 'createdAt', 'updatedAt'])
		assert.deepEqual(parseDesignRecord({ ...stored, [field]: undefined }), {
			ok: false,
			problems: [{ field, code: DesignProblem.Missing }]
		});
	assert.deepEqual(parseDesignRecord({ ...stored, updatedAt: 'yesterday' }), {
		ok: false,
		problems: [{ field: 'updatedAt', code: DesignProblem.Invalid }]
	});
	assert.deepEqual(parseDesignRecord({ ...stored, extra: 1 }), {
		ok: false,
		problems: [{ field: 'extra', code: DesignProblem.Unknown }]
	});

	// The row key is the id lowercased: a collection key is [a-z0-9._-].
	assert.equal(recordKey('DAFexample1_x-Y'), 'dafexample1_x-y');

	// The skill's script makes the row to put with the real clock: its key, and the existing row's createdAt kept.
	const script = new URL('../../.agents/skills/canva-design/scripts/record.ts', import.meta.url).pathname;
	const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
	const made = run(JSON.stringify(card));
	assert.equal(made.status, 0);
	const row = JSON.parse(made.stdout) as { key: string; value: { createdAt: string; updatedAt: string; status: string } };
	assert.equal(row.key, 'dafexample1');
	assert.equal(row.value.status, 'created');
	assert.ok(Math.abs(Date.now() - Date.parse(row.value.updatedAt)) < 60_000);
	const again = JSON.parse(run(JSON.stringify({ ...card, status: 'edited' }), JSON.stringify({ ...row.value, createdAt: T1.toISOString() })).stdout);
	assert.equal(again.value.createdAt, T1.toISOString());
	assert.equal(again.value.status, 'edited');
	const refused = run(JSON.stringify({ ...card, url: 'https://evil.example/x' }));
	assert.equal(refused.status, 1);
	assert.match(refused.stderr, /url: host/);
});
