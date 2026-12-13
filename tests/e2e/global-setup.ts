// A new chat loads no Graft unless the user's Default list says so: both servers load the included Graft in every new chat.
const HEADERS = { authorization: 'Bearer e2e', 'content-type': 'application/json' };

export default async function setup(): Promise<void> {
	const base = Number(process.env.CANVA_E2E_PORT ?? 4390);
	for (const port of [base, base + 1]) {
		const url = `http://127.0.0.1:${port}`;
		const state = await fetch(`${url}/api/state`, { headers: HEADERS });
		const { grafts } = (await state.json()) as { grafts: { id: string }[] };
		const put = await fetch(`${url}/api/preferences/grafts`, { method: 'PUT', headers: HEADERS, body: JSON.stringify({ grafts: grafts.map((g) => g.id) }) });
		if (!put.ok) throw new Error(`Could not set the default Graft on ${url}: ${put.status}`);
	}
}
