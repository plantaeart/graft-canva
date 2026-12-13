// Setup state and tool errors of Canva's server. Pure: no AFE or DOM imports.

const DESIGN_TOOL = 'generate-design';

/** True while no Canva design tool is in the chat: the server is off, not signed in, or the chat was not reloaded. */
export const needsSetup = (toolNames: readonly string[]): boolean =>
	!toolNames.some((name) => name === DESIGN_TOOL || /[_/:]generate-design$/.test(name));

export const ToolErrorKind = { Auth: 'auth', Plan: 'plan', Other: 'other' } as const;
export type ToolErrorKind = (typeof ToolErrorKind)[keyof typeof ToolErrorKind];

const PLAN = /canva (pro|business|enterprise)|pro and above|upgrade|subscription|license_required|premium|\bplan\b/i;
const AUTH = /\b40[13]\b|unauthori[sz]ed|not authenticated|authori[sz]ation|sign[- ]?in|log ?in|invalid[_ ]token|token (expired|invalid)/i;

/** What kind of failure a tool's error text says; a plan limit is checked first (a 403 can be either). */
export const classifyToolError = (message: string): ToolErrorKind =>
	PLAN.test(message) ? ToolErrorKind.Plan : AUTH.test(message) ? ToolErrorKind.Auth : ToolErrorKind.Other;

const ADVICE = {
	[ToolErrorKind.Auth]:
		'Canva did not accept the request: you are not signed in, or the sign-in expired. Sign in again: open the MCP module, find Canva under this Graft, press Sign in, turn it on, then reload the chat. I will not retry until then.',
	[ToolErrorKind.Plan]:
		'Some Canva tools need Canva Pro (autofill, brand templates, resize) and your plan does not include this one. I will not work around it.'
} as const;

/** What to tell the user for a kind of failure; null for any other error (report its own text). */
export const adviceFor = (kind: ToolErrorKind): string | null =>
	kind === ToolErrorKind.Other ? null : ADVICE[kind];
