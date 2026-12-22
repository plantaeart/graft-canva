// A fake Canva MCP server over stdio (newline-delimited JSON-RPC), for tests. Run: node tests/fixtures/fake-canva-mcp.ts
// Tool names and answer shapes are those of https://mcp.canva.com/mcp on 2026-12-22, with placeholder ids.
// Implemented: import_design_from_url, create_upload_url, read_design, edit_design, merge_designs, export_design, create_design,
// get_create_design_async_job. Every other listed tool answers an error.
// Environment:
//   FAKE_CANVA_LOG=<file>      appends one JSON line per tools/call: { seq, tool, args } (what a test counts).
//   FAKE_CANVA_STARTED_FILE=<file>  written when the server starts (a test proves nothing started by itself).
//   FAKE_CANVA_FAIL=<tool>=<kind>,...  that tool answers an error of kind auth, plan ("…requires Canva Pro") or error ("Internal error").
// A design holds pages and elements; an operation on an element id that is not on the page fails that operation.
import { appendFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { CANVA_TOOLS } from '../support/canva-tools.ts';

type Args = Record<string, unknown>;
type Answer = { text: string; error?: boolean };
type Element = { type: string; locator_id: string };
type Page = { id: string; dimensions: { width: number; height: number }; elements: Element[] };
type Design = { id: string; title: string; pages: Page[] };
const ok = (value: unknown): Answer => ({ text: JSON.stringify(value) });
const fail = (text: string): Answer => ({ text, error: true });

const FAILURES: Record<string, string> = {
	auth: 'MCP server requires authentication',
	plan: 'This tool requires Canva Pro',
	error: 'Internal error'
};
const failing = new Map(
	(process.env.FAKE_CANVA_FAIL ?? '')
		.split(',')
		.filter(Boolean)
		.map((pair) => pair.split('=') as [string, string])
);

const designs = new Map<string, Design>();
/** The open transactions, each with its own draft of the design. */
const drafts = new Map<string, Design>();
let seq = 0;
let count = 0;
const next = (prefix: string) => `${prefix}${String(++count).padStart(3, '0')}`;
const page = (width: number, height: number): Page => ({ id: next('PB'), dimensions: { width, height }, elements: [] });
function make(title: string, elements: string[] = []): Design {
	const only = page(800, 1066);
	only.elements = elements.map((type) => ({ type, locator_id: `${only.id}-${next('LB')}` }));
	const design = { id: next('DAFFAKE_'), title, pages: [only] };
	designs.set(design.id, design);
	return design;
}
const summary = ({ id, title, pages }: Design) => ({
	id,
	title,
	urls: { edit_url: `https://www.canva.com/d/${id}_EDIT`, view_url: `https://www.canva.com/d/${id}_VIEW` },
	page_count: pages.length
});

const INSERTS: Record<string, string> = { insert_shape: 'shape', insert_fill: 'image', add_text: 'text' };
/** Applies one operation to the draft; returns what is wrong with it. */
function apply(draft: Design, index: number, op: Args): string | undefined {
	if (op.type === 'update_title') return void (draft.title = String(op.title));
	if (op.type === 'add_page') return void draft.pages.push(page(Number(op.width), Number(op.height)));
	const current = draft.pages[index - 1];
	const made = INSERTS[String(op.type)];
	if (made) {
		if (op.page_id !== current?.id) return `Page ${String(op.page_id)} not found`;
		current.elements.push({ type: made, locator_id: `${current.id}-${next('LB')}` });
	} else if (!current?.elements.some((element) => element.locator_id === op.locator_id)) return `Element ${String(op.locator_id)} not found`;
}

const handlers: Record<string, (args: Args) => Answer> = {
	import_design_from_url: ({ url, name }) =>
		String(url).startsWith('https://')
			? ok({ job: { id: 'job_1', status: 'success', result: { designs: [summary(make(String(name ?? 'Untitled')))] } } })
			: fail('url must be a public https address'),
	create_upload_url: () => ok({ uploadUrl: `https://www.canva.com/_blob/upload/${next('U')}`, httpMethod: 'POST' }),
	read_design: ({ design_id, open_transaction }) => {
		const design = designs.get(String(design_id));
		if (!design) return fail('Design not found');
		if (!open_transaction) return ok({ design_metadata: summary(design), design_content: '' });
		const id = next('7');
		drafts.set(id, structuredClone(design));
		return ok({
			design_metadata: summary(design),
			transaction: { transaction_id: id },
			design_content: { title: design.title, pages: design.pages.map((p) => ({ type: 'fixed', isEditable: true, ...p })) }
		});
	},
	edit_design: ({ transaction_id, page_index, operations, finalize }) => {
		const id = String(transaction_id);
		const draft = drafts.get(id);
		if (!draft) return fail('No open transaction');
		if (finalize === 'commit' || finalize === 'cancel') {
			if (operations) return fail(`${finalize} cannot be sent with operations`);
			if (finalize === 'commit') designs.set(draft.id, draft);
			drafts.delete(id);
			return ok({ status: finalize === 'commit' ? 'committed' : 'cancelled', transaction_id: id });
		}
		const index = Number(page_index);
		const results = (Array.isArray(operations) ? (operations as Args[]) : []).map((op) => {
			const problem = apply(draft, index, op);
			return { status: problem ? 'failed' : 'applied_unverified', operation_info: { type: op.type }, ...(problem ? { message: problem } : {}) };
		});
		return ok({
			status: 'edits_unverified',
			page_index: index,
			thumbnail_urls: [`https://export-download.canva.com/${draft.id}`],
			document: { title: draft.title, page: draft.pages[index - 1], total_pages: draft.pages.length },
			edit_operation_results: results
		});
	},
	merge_designs: ({ design_id, operations }) => {
		const design = designs.get(String(design_id));
		if (!design) return fail('Design not found');
		for (const op of operations as Args[]) {
			if (op.type !== 'delete_pages') return fail(`${String(op.type)} is not available in the fake server`);
			design.pages = design.pages.filter((_, i) => !(op.page_numbers as number[]).includes(i + 1));
		}
		return ok({ job: { id: 'job_2', status: 'success', result: { design: summary(design) } } });
	},
	export_design: ({ design_id, format }) => {
		const type = (format as { type?: string } | undefined)?.type;
		return designs.has(String(design_id)) && type
			? ok({ job: { id: 'job_3', status: 'success', urls: [`https://export-download.canva.com/${String(design_id)}.${type}`] } })
			: fail('design_id and format are required');
	},
	create_design: ({ brief }) =>
		typeof brief === 'string' ? ok({ job_id: 'job_4', continuation_token: 'token_1', polling_policy: { wait_seconds: 0 } }) : fail('brief is required'),
	get_create_design_async_job: ({ job_id }) =>
		job_id === 'job_4' ? ok({ job: { id: 'job_4', status: 'success', result: { design: summary(make('Generated design', ['text'])) } } }) : fail('Unknown job')
};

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
