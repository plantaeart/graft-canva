// A minimal MCP client over stdio (newline-delimited JSON-RPC) for tests: one server process, one call at a time.
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';

export type ToolResult = { isError: boolean; text: string };

export class McpClient {
	private id = 0;
	private waiting = new Map<number, (result: Record<string, unknown>) => void>();
	private child: ChildProcess;

	private constructor(child: ChildProcess) {
		this.child = child;
		createInterface({ input: child.stdout! }).on('line', (line) => {
			const { id, result, error } = JSON.parse(line) as { id: number; result?: Record<string, unknown>; error?: { message: string } };
			// A JSON-RPC error reads as a failed tool call, whatever the method.
			this.waiting.get(id)?.(result ?? { isError: true, content: [{ text: error?.message ?? 'no result' }], tools: [] });
			this.waiting.delete(id);
		});
	}

	/** Starts the server (`node <script>`) with `env` on top of the current one, and shakes hands. */
	static start(script: string, env: Record<string, string> = {}): Promise<McpClient> {
		return McpClient.run(process.execPath, [script], env);
	}

	/** The same for any stdio command (the server an ACP session was given). */
	static async run(command: string, args: string[], env: Record<string, string> = {}): Promise<McpClient> {
		const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
		const client = new McpClient(child);
		await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
		child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
		return client;
	}

	private request(method: string, params: unknown): Promise<Record<string, unknown>> {
		const id = ++this.id;
		return new Promise((resolve) => {
			this.waiting.set(id, resolve);
			this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
		});
	}

	async toolNames(): Promise<string[]> {
		const { tools } = (await this.request('tools/list', {})) as { tools: { name: string }[] };
		return tools.map((tool) => tool.name);
	}

	async callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
		const result = (await this.request('tools/call', { name, arguments: args })) as {
			content: { text: string }[];
			isError: boolean;
		};
		return { isError: result.isError, text: result.content.map((part) => part.text).join('') };
	}

	close(): void {
		this.child.kill();
	}
}
