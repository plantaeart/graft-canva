// Makes the row to keep for a design: prints {"key","value"} for graft_data_put on the `designs` collection, with the real time.
// Run: node .agents/skills/canva-design/scripts/record.ts '<card JSON>' ['<existing record JSON, from graft_data_get>']
// Exit 1 with the problems on stderr when the card is not valid (an address off canva.com, an unknown field, a missing field).
import { parseDesignRecord, recordKey, writeRecord } from '../../../../core/design.ts';

const [card, existing] = process.argv.slice(2);
const parse = (text: string | undefined): unknown => (text === undefined ? undefined : JSON.parse(text));
try {
	const previous = existing === undefined ? undefined : parseDesignRecord(parse(existing));
	if (previous && !previous.ok) throw new Error(previous.problems.map((p) => `${p.field}: ${p.code}`).join('\n'));
	const written = writeRecord(previous?.ok ? previous.record : undefined, parse(card), new Date());
	if (!written.ok) throw new Error(written.problems.map((p) => `${p.field}: ${p.code}`).join('\n'));
	console.log(JSON.stringify({ key: recordKey(written.record.id), value: written.record }));
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
}
