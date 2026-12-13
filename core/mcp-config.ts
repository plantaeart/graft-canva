// Pure checks on what this Graft declares for Canva's MCP server and on secret-shaped text. No AFE or DOM imports.

export const CANVA_MCP_URL = 'https://mcp.canva.com/mcp';
const SERVER = 'canva';
const FIELDS = new Set(['type', 'url']);

/** What is wrong with a parsed `.mcp.json` (empty: it is exactly the one http declaration of S-CANVA-001 R1). */
export function checkMcpConfig(config: unknown): string[] {
	const servers = (config as { mcpServers?: unknown } | null)?.mcpServers;
	if (typeof servers !== 'object' || servers === null || Array.isArray(servers))
		return ['.mcp.json must be an object with mcpServers'];
	const problems = Object.keys(servers)
		.filter((name) => name !== SERVER)
		.map((name) => `${name}: only the ${SERVER} server is allowed`);
	const canva = (servers as Record<string, unknown>)[SERVER];
	if (typeof canva !== 'object' || canva === null) return [...problems, `${SERVER}: the server is missing`];
	const server = canva as Record<string, unknown>;
	for (const key of Object.keys(server)) if (!FIELDS.has(key)) problems.push(`${SERVER}: ${key} is not allowed`);
	if (server.type !== 'http') problems.push(`${SERVER}: type must be http`);
	if (server.url !== CANVA_MCP_URL) problems.push(`${SERVER}: url must be ${CANVA_MCP_URL}`);
	return problems;
}

const SECRET_SHAPES: [string, RegExp][] = [
	['bearer token', /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/],
	['JWT', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./],
	['provider key', /\b(?:sk|pk|ghp|gho|xox[abp])[-_][A-Za-z0-9]{16,}/],
	['assignment of a secret', /(?:secret|password|token|api[_-]?key)["']?\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{16,}/i]
];

/** The kinds of secret-shaped value in `text` (a token, a key, a password assigned a long value). */
export const findSecrets = (text: string): string[] =>
	SECRET_SHAPES.filter(([, shape]) => shape.test(text)).map(([kind]) => kind);
