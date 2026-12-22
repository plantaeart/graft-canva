// The steps of the canva-design skill over a Canva MCP server, shared by the two scripted agents (unit and e2e).
import { insertOperations, styleOperations, type Design, type Operation } from '../../core/compose.ts';
import type { ToolResult } from './mcp-client.ts';

export type Call = (tool: string, args: Record<string, unknown>) => Promise<ToolResult>;
export type Made = { id: string; title: string; urls: { edit_url: string } };
type Element = { type: string; locator_id: string };
type Page = { id: string; elements: Element[] };
export const BLANK = 'https://raw.githubusercontent.com/plantaeart/graft-canva/main/assets/blank.pdf';

/** A tool that answered an error, or an operation that was not applied. */
export class CanvaError extends Error {}
const json = async <T>(answer: Promise<ToolResult>): Promise<T> => {
	const { isError, text } = await answer;
	if (isError) throw new CanvaError(text);
	return JSON.parse(text) as T;
};

export async function open(call: Call, id: string): Promise<{ transaction: string; page: Page }> {
	const read = await json<{ transaction: { transaction_id: string }; design_content: { pages: Page[] } }>(call('read_design', { design_id: id, open_transaction: true }));
	return { transaction: read.transaction.transaction_id, page: read.design_content.pages[0] };
}
/** Sends operations to the draft; a failure cancels it, so nothing is ever half saved. */
export async function draw(call: Call, transaction: string, operations: Operation[]): Promise<Element[]> {
	try {
		const { edit_operation_results: results, document } = await json<{
			edit_operation_results: { status: string; message?: string }[];
			document: { page: Page };
		}>(call('edit_design', { transaction_id: transaction, page_index: 1, operations, finalize: 'keep_open' }));
		const failed = results.find((result) => result.status !== 'applied_unverified');
		if (failed) throw new CanvaError(failed.message ?? 'an operation failed');
		return document.page.elements;
	} catch (error) {
		await finish(call, transaction, 'cancel').catch(() => {});
		throw error;
	}
}
export const finish = (call: Call, transaction: string, finalize: 'commit' | 'cancel') =>
	json<{ status: string }>(call('edit_design', { transaction_id: transaction, finalize }));

/** An empty design of the page's size: the blank file, a page added, the first one removed. */
export async function blank(call: Call, design: Design): Promise<Made> {
	const imported = await json<{ job: { result: { designs: Made[] } } }>(call('import_design_from_url', { url: BLANK, name: design.title }));
	const [made] = imported.job.result.designs;
	const { transaction } = await open(call, made.id);
	await draw(call, transaction, [{ type: 'add_page', width: design.width, height: design.height, background_color: design.background }]);
	await finish(call, transaction, 'commit');
	await json(call('merge_designs', { type: 'modify_existing_design', design_id: made.id, operations: [{ type: 'delete_pages', page_numbers: [1] }] }));
	return made;
}

/** Puts every layer on the draft of an empty design; returns the open transaction (nothing is saved). */
export async function compose(call: Call, made: Made, design: Design, media: Record<string, string>): Promise<string> {
	const { transaction, page } = await open(call, made.id);
	const elements = await draw(call, transaction, insertOperations(design, page.id, media));
	const styles = styleOperations(design, Object.fromEntries(design.layers.map((layer, i) => [layer.name, elements[i].locator_id])));
	if (styles.length) await draw(call, transaction, styles);
	return transaction;
}

/** Canva's own generation, only when the user asks for it. */
export async function generate(call: Call, brief: string): Promise<Made> {
	const job = await json<{ job_id: string; continuation_token: string }>(call('create_design', { brief }));
	return (await json<{ job: { result: { design: Made } } }>(call('get_create_design_async_job', job))).job.result.design;
}

export const exported = async (call: Call, id: string, type: string): Promise<string[]> =>
	(await json<{ job: { urls: string[] } }>(call('export_design', { design_id: id, format: { type } }))).job.urls;
/** An upload address for one drawing. */
export const uploadUrl = async (call: Call): Promise<string> => (await json<{ uploadUrl: string }>(call('create_upload_url', {}))).uploadUrl;
