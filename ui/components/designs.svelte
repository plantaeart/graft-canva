<script lang="ts">
	import {
		BaseAlert,
		BaseBadge,
		BaseButton,
		BaseCard,
		BaseDialog,
		BaseInput,
		BaseTabs,
		type AfeContext
	} from '$afe';
	import { DesignStatus, parseDesignRecord, type DesignRecord } from '../../core/design.ts';

	let { afe }: { props: Record<string, unknown>; afe: AfeContext } = $props();

	type Row = { key: string; record: DesignRecord };
	let rows = $state<Row[]>([]);
	let unreadable = $state(0);
	let loading = $state(true);
	let failure = $state('');
	let search = $state('');
	let status = $state('all');
	let removing = $state<Row | undefined>();
	let confirming = $state(false);

	async function load() {
		try {
			const found: Row[] = [];
			let bad = 0;
			let cursor: string | undefined;
			do {
				const page = await afe.data.list('designs', { cursor });
				for (const { key, value } of page.rows) {
					const parsed = parseDesignRecord(value);
					if (parsed.ok) found.push({ key, record: parsed.record });
					else bad++;
				}
				cursor = page.cursor ?? undefined;
			} while (cursor);
			rows = found;
			unreadable = bad;
			failure = '';
		} catch (error) {
			failure = error instanceof Error ? error.message : String(error);
		} finally {
			loading = false;
		}
	}
	$effect(() => void load());

	const shown = $derived(
		rows
			.filter(
				({ record }) =>
					record.title.toLowerCase().includes(search.trim().toLowerCase()) &&
					(status === 'all' || record.status === status)
			)
			.sort((a, b) => Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
	);
	const statuses = $derived([
		{ id: 'all', label: afe.t('designs.allStatuses') },
		...Object.values(DesignStatus).map((id) => ({ id, label: afe.t(`designStatus.${id}`) }))
	]);

	// Removes only the record; the design stays in Canva.
	async function remove() {
		if (!removing) return;
		const { key } = removing;
		try {
			await afe.data.delete('designs', key);
			rows = rows.filter((row) => row.key !== key);
			afe.toast(afe.t('designs.removed'), { tone: 'success' });
		} catch (error) {
			afe.toast(error instanceof Error ? error.message : String(error), { tone: 'danger' });
		}
		confirming = false;
		removing = undefined;
	}
</script>

{#if failure}
	<BaseAlert tone="danger">{afe.t('designs.loadFailed', { message: failure })}</BaseAlert>
{:else if loading}
	<!-- nothing yet: the list is local and loads at once -->
{:else}
	{#if rows.length === 0}
		<p class="empty">{afe.t('designs.empty')}</p>
		<BaseAlert tone="info" title={afe.t('designs.setup.title')}>
			<p>{afe.t('designs.setup.intro')}</p>
			<ol>
				<li>{afe.t('designs.setup.step1')}</li>
				<li>{afe.t('designs.setup.step2')}</li>
				<li>{afe.t('designs.setup.step3')}</li>
				<li>{afe.t('designs.setup.step4')}</li>
				<li>{afe.t('designs.setup.step5')}</li>
			</ol>
			<BaseButton size="sm" onclick={() => afe.send(afe.t('designs.setup.helpMessage'))}>
				{afe.t('designs.setup.help')}
			</BaseButton>
		</BaseAlert>
	{:else}
		<div class="filters">
			<BaseInput label={afe.t('designs.search')} type="search" bind:value={search} />
			<BaseTabs label={afe.t('designs.status')} tabs={statuses} bind:value={status} />
		</div>
		{#if shown.length === 0}
			<p class="empty">{afe.t('designs.noMatch')}</p>
		{/if}
		<ul class="list" aria-label={afe.t('designs.list')}>
			{#each shown as row (row.key)}
				{@const d = row.record}
				<li>
					<BaseCard>
						<div class="row">
							{#if d.thumbnailUrl}
								<img src={d.thumbnailUrl} alt={afe.t('designs.thumbnail', { title: d.title })} loading="lazy" referrerpolicy="no-referrer" />
							{/if}
							<div class="body">
								<h3>{d.title}</h3>
								<p class="meta">
									{#if d.format}<BaseBadge>{d.format}</BaseBadge>{/if}
									<BaseBadge tone="accent">{afe.t(`designStatus.${d.status}`)}</BaseBadge>
								</p>
								<div class="actions">
									<a class="open" href={d.url} target="_blank" rel="noopener noreferrer">{afe.t('designs.open')}</a>
									<BaseButton size="sm" onclick={() => afe.send(afe.t('designs.refineMessage', { title: d.title }), { note: afe.t('designCard.note', { id: d.id }) })}>
										{afe.t('designs.refine')}
									</BaseButton>
									<BaseButton
										size="sm"
										variant="danger"
										onclick={() => {
											removing = row;
											confirming = true;
										}}
									>
										{afe.t('designs.delete')}
									</BaseButton>
								</div>
							</div>
						</div>
					</BaseCard>
				</li>
			{/each}
		</ul>
	{/if}
	{#if unreadable}
		<p class="muted">{afe.t('designs.unreadable', { count: unreadable })}</p>
	{/if}
{/if}

<BaseDialog bind:open={confirming} title={afe.t('designs.deleteTitle')} onclose={() => (removing = undefined)}>
	<p>{afe.t('designs.deleteBody', { title: removing?.record.title ?? '' })}</p>
	{#snippet actions()}
		<BaseButton onclick={() => (confirming = false)}>{afe.t('designs.cancel')}</BaseButton>
		<BaseButton variant="danger" onclick={remove}>{afe.t('designs.delete')}</BaseButton>
	{/snippet}
</BaseDialog>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 1rem;
		margin-bottom: 1rem;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.row {
		display: flex;
		gap: 1rem;
		flex-wrap: wrap;
		align-items: flex-start;
	}
	img {
		width: 8rem;
		max-width: 100%;
		border-radius: var(--afe-radius);
		border: 1px solid var(--afe-border);
	}
	.body {
		flex: 1;
		min-width: 12rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	h3,
	p {
		margin: 0;
	}
	.meta,
	.actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		align-items: center;
	}
	.open {
		color: var(--afe-accent);
	}
	.empty,
	.muted {
		color: var(--afe-muted);
	}
	ol {
		margin: 0.5rem 0;
		padding-left: 1.25rem;
	}
</style>
