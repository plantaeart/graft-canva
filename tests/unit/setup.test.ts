import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ToolErrorKind, adviceFor, classifyToolError, needsSetup } from '../../core/setup.ts';

test('T-CANVA-UNIT-002 the setup notice shows until Canva design tools are listed, and authorisation and plan errors give the sign-in and plan messages', () => {
	// The notice: shown while the server is off or not signed in (no Canva design tool in the chat), hidden once they are there.
	assert.equal(needsSetup([]), true);
	assert.equal(needsSetup(['todo', 'graft_data_put', 'help']), true);
	assert.equal(needsSetup(['edit_design', 'export_design']), false);
	// An engine may prefix a server's tool names.
	assert.equal(needsSetup(['mcp__canva__edit_design']), false);
	assert.equal(needsSetup(['canva_edit_design']), false);
	assert.equal(needsSetup(['not-edit_design']), true);

	for (const message of ['401 Unauthorized', 'Error: not authenticated, sign in required', 'invalid_token', 'Authorization failed', 'MCP server requires authentication'])
		assert.equal(classifyToolError(message), ToolErrorKind.Auth, message);
	for (const message of ['This feature requires Canva Pro', 'license_required', 'Upgrade your plan to autofill', 'available on Pro and above'])
		assert.equal(classifyToolError(message), ToolErrorKind.Plan, message);
	for (const message of ['Element ELEMENT_1 not found', 'timeout', ''])
		assert.equal(classifyToolError(message), ToolErrorKind.Other, message);

	// The sign-in message says where to sign in again and that nothing is retried; the plan message names Canva Pro and that nothing is worked around.
	assert.match(adviceFor(ToolErrorKind.Auth) ?? '', /Reload the chat first.*Sign in again.*MCP.*Canva.*reload the chat.*not retry/s);
	assert.match(adviceFor(ToolErrorKind.Plan) ?? '', /Canva Pro.*autofill.*brand templates.*resize.*not work around/s);
	assert.equal(adviceFor(ToolErrorKind.Other), null);
});
