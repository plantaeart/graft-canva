import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DesignProblem, parseDesignCard } from '../../core/design.ts';

const valid = {
	id: 'DAFexample1',
	title: 'Launch post',
	url: 'https://www.canva.com/d/EXAMPLE_EDIT',
	thumbnailUrl: 'https://marketing.canva.com/thumb.png',
	format: 'Instagram post',
	status: 'created',
	brief: 'Announce the new editor'
};
const problems = (change: Record<string, unknown>) => {
	const out = parseDesignCard({ ...valid, ...change });
	return out.ok ? [] : out.problems;
};

test('T-CANVA-UNIT-005 a card on a Canva https address is accepted and an http, javascript, foreign-host or foreign-thumbnail block is refused with its reason', () => {
	const ok = parseDesignCard(valid);
	assert.deepEqual(ok, { ok: true, card: valid });
	// Only id, title and url are needed.
	assert.equal(parseDesignCard({ id: 'a', title: 'b', url: 'https://canva.com/d/x' }).ok, true);

	assert.deepEqual(problems({ url: 'http://www.canva.com/d/x' }), [{ field: 'url', code: DesignProblem.NotHttps }]);
	assert.deepEqual(problems({ url: 'javascript:alert(1)' }), [{ field: 'url', code: DesignProblem.NotHttps }]);
	assert.deepEqual(problems({ url: 'https://evil.example/d/x' }), [{ field: 'url', code: DesignProblem.Host }]);
	assert.deepEqual(problems({ thumbnailUrl: 'https://evil.example/t.png' }), [
		{ field: 'thumbnailUrl', code: DesignProblem.Host }
	]);
	// Look-alikes and tricks around the host list.
	for (const url of [
		'https://evilcanva.com/d/x',
		'https://canva.com.evil.example/d/x',
		'https://www.canva.com@evil.example/d/x',
		'https://user:pw@www.canva.com/d/x',
		'https://www.canva.com:8443/d/x'
	])
		assert.equal(problems({ url }).length, 1, url);
	assert.deepEqual(problems({ url: 'not a url' }), [{ field: 'url', code: DesignProblem.Invalid }]);

	// Shape: required fields, types, unknown fields, unknown status.
	assert.deepEqual(problems({ id: undefined }), [{ field: 'id', code: DesignProblem.Missing }]);
	assert.deepEqual(problems({ title: 3 }), [{ field: 'title', code: DesignProblem.Type }]);
	assert.deepEqual(problems({ token: 'x' }), [{ field: 'token', code: DesignProblem.Unknown }]);
	assert.deepEqual(problems({ status: 'published' }), [{ field: 'status', code: DesignProblem.Status }]);
	assert.deepEqual(problems({ id: 'has space' }), [{ field: 'id', code: DesignProblem.Invalid }]);
	assert.deepEqual(parseDesignCard('x'), { ok: false, problems: [{ field: '', code: DesignProblem.Type }] });
});
