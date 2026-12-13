// A fake Canva MCP server over stdio (newline-delimited JSON-RPC), for tests. Run: node tests/fixtures/fake-canva-mcp.ts
// Tool names are Canva's (canva.dev/docs/apps/mcp/tools); the answers keep the shapes of their examples, with placeholder ids.
// Implemented: generate-design, create-design-from-candidate, start-editing-transaction, perform-editing-operations,
// commit-editing-transaction, cancel-editing-transaction, export-design. Every other listed tool answers an error.
// Environment:
//   FAKE_CANVA_LOG=<file>      appends one JSON line per tools/call: { seq, tool, args } (what a test counts).
//   FAKE_CANVA_STARTED_FILE=<file>  written when the server starts (a test proves nothing started by itself).
//   FAKE_CANVA_FAIL=<tool>=<kind>,...  that tool answers an error of kind auth ("Unauthorized (401)…"), plan ("…requires Canva Pro")
//                              or error ("Internal error"); a tool listed twice fails every time.
// Element ids of a transaction: ELEMENT_1 (the headline) and ELEMENT_2; any other id in an operation fails that operation.
import { appendFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

export const CANVA_TOOLS = [
	'upload-asset-from-url', 'get-assets', 'create-upload-url', 'autofill-design', 'get-brand-template-dataset',
	'get-design-dataset', 'search-brand-templates', 'list-brand-kits', 'create-design-from-brand-template',
	'create-brand-template-draft', 'publish-brand-template', 'comment-on-design', 'reply-to-comment', 'list-comments',
	'list-replies', 'search-designs', 'get-design', 'get-design-pages', 'get-design-content', 'get-presenter-notes',
	'get-export-formats', 'generate-design', 'create-design-from-candidate', 'create-design', 'get-create-design-async-job',
	'copy-design', 'merge-designs', 'import-design-from-url', 'resolve-shortlink', 'export-design', 'generate-image',
	'get-generate-image-job', 'remove-background', 'separate-image-layers', 'get-separate-image-layers-job',
	'create-folder', 'list-folder-items', 'search-folders', 'move-item-to-folder', 'resize-design',
	'start-editing-transaction', 'perform-editing-operations', 'commit-editing-transaction', 'cancel-editing-transaction',
	'get-design-thumbnail', 'help'
] as const;

type Args = Record<string, unknown>;
type Answer = { text: string; error?: boolean };
const ok = (value: unknown): Answer => ({ text: JSON.stringify(value) });
const fail = (text: string): Answer => ({ text, error: true });

const FAILURES: Record<string, string> = {
	auth: 'Unauthorized (401): sign in to Canva again',
	plan: 'This tool requires Canva Pro',
	error: 'Internal error'
};
const failing = new Map(
	(process.env.FAKE_CANVA_FAIL ?? '')
		.split(',')
		.filter(Boolean)
		.map((pair) => pair.split('=') as [string, string])
);

const transactions = new Map<string, 'open' | 'committed' | 'cancelled'>();
let seq = 0;
let created = 0;

const handlers: Record<string, (args: Args) => Answer> = {
	'generate-design': () =>
		ok({
			job: {
				id: 'job_1',
				status: 'success',
				result: {
					generated_designs: ['1', '2'].map((n) => ({
						candidate_id: `dg-${n}`,
						url: `https://www.canva.com/d/CANDIDATE${n}`,
						thumbnails: [{ url: `https://design.canva.ai/CANDIDATE${n}` }]
					}))
				}
			}
		}),
	'create-design-from-candidate': ({ candidate_id, job_id }) => {
		if (job_id !== 'job_1' || (candidate_id !== 'dg-1' && candidate_id !== 'dg-2'))
			return fail('Unknown candidate or job');
		const id = `DAFFAKE${String(++created).padStart(3, '0')}`;
		return ok({
			design_summary: {
				id,
				title: `Fake design ${candidate_id}`,
				urls: { edit_url: `https://www.canva.com/d/${id}_EDIT`, view_url: `https://www.canva.com/d/${id}_VIEW` },
				page_count: 1
			}
		});
	},
	'start-editing-transaction': ({ design_id }) => {
		if (typeof design_id !== 'string') return fail('design_id is required');
		const id = `TXN_${transactions.size + 1}`;
		transactions.set(id, 'open');
		return ok({
			transaction: { status: 'open', transaction_id: id },
			edit_design_url: `https://www.canva.com/d/${design_id}_EDIT`,
			richtexts: [1, 2].map((n) => ({
				page_index: 1,
				regions: [{ type: 'character', text: n === 1 ? 'Headline' : 'Subtitle' }],
				element_id: `ELEMENT_${n}`
			}))
		});
	},
	'perform-editing-operations': ({ transaction_id, operations }) => {
		if (transactions.get(String(transaction_id)) !== 'open') return fail('No open transaction');
		const ops = Array.isArray(operations) ? (operations as Args[]) : [];
		return ok({
			edit_operation_results: ops.map((op) => ({
				status: op.element_id === 'ELEMENT_1' || op.element_id === 'ELEMENT_2' ? 'success' : 'error',
				operation_info: { type: op.type, element_id: op.element_id },
				...(op.element_id === 'ELEMENT_1' || op.element_id === 'ELEMENT_2' ? {} : { message: `Element ${String(op.element_id)} not found` })
			}))
		});
	},
	'commit-editing-transaction': ({ transaction_id }) => end(transaction_id, 'committed'),
	'cancel-editing-transaction': ({ transaction_id }) => end(transaction_id, 'cancelled'),
	'export-design': ({ design_id, format }) =>
		typeof design_id === 'string' && typeof format === 'string'
			? ok({ job: { id: 'job_2', status: 'success', urls: [`https://export-download.canva.com/${design_id}.${format}`] } })
			: fail('design_id and format are required')
};

function end(id: unknown, status: 'committed' | 'cancelled'): Answer {
	if (transactions.get(String(id)) !== 'open') return fail('No open transaction');
	transactions.set(String(id), status);
	return ok({ transaction: { id, status } });
}

function call(tool: string, args: Args): Answer {
	if (process.env.FAKE_CANVA_LOG) appendFileSync(process.env.FAKE_CANVA_LOG, `${JSON.stringify({ seq: ++seq, tool, args })}\n`);
	const kind = failing.get(tool);
	if (kind) return fail(FAILURES[kind] ?? FAILURES.error);
	return (handlers[tool] ?? (() => fail(`${tool} is not available in the fake server`)))(args);
}

if (process.env.FAKE_CANVA_STARTED_FILE) writeFileSync(process.env.FAKE_CANVA_STARTED_FILE, 'started');

const send = (message: unknown) => process.stdout.write(`${JSON.stringify(message)}\n`);
createInterface({ input: process.stdin }).on('line', (line) => {
	const { id, method, params } = JSON.parse(line) as { id?: number; method: string; params?: Record<string, unknown> };
	if (id === undefined) return; // a notification
	if (method === 'initialize')
		return send({
			jsonrpc: '2.0',
			id,
			result: {
				protocolVersion: params?.protocolVersion ?? '2025-06-18',
				capabilities: { tools: {} },
				serverInfo: { name: 'fake-canva', version: '1' }
			}
		});
	if (method === 'tools/list')
		return send({
			jsonrpc: '2.0',
			id,
			result: { tools: CANVA_TOOLS.map((name) => ({ name, description: `Canva ${name}`, inputSchema: { type: 'object' } })) }
		});
	if (method === 'tools/call') {
		const answer = call(String(params?.name), (params?.arguments ?? {}) as Args);
		return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: answer.text }], isError: answer.error === true } });
	}
	send({ jsonrpc: '2.0', id, result: {} }); // ping and anything else
});
