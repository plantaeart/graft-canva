// Checks a design brief (JSON on stdin) and saves its Markdown. Run: node .agents/skills/canva-brief/scripts/brief.ts <file.md> < brief.json
// Exit 1 with the problems on stderr (nothing is written) when the brief is not valid.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseBrief, renderBrief } from '../../../../core/brief.ts';

const file = process.argv[2];
if (!file) {
	console.error('usage: brief.ts <file.md>  (the brief JSON on stdin)');
	process.exit(2);
}
let input: unknown;
try {
	input = JSON.parse(readFileSync(0, 'utf8'));
} catch {
	console.error('the brief is not valid JSON');
	process.exit(1);
}
const result = parseBrief(input);
if (!result.ok) {
	console.error(result.errors.join('\n'));
	process.exit(1);
}
const markdown = renderBrief(result.brief);
writeFileSync(file, markdown);
process.stdout.write(markdown);
