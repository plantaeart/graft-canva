<script lang="ts">
	import { BaseAccordion, BaseAlert, BaseBadge, BaseButton, BaseCard, type AfeContext } from '$afe';
	import { parseDesignCard } from '../../core/design.ts';

	// The block's JSON arrives untrusted: the card draws only what the Canva host list lets through.
	let { props, afe }: { props: Record<string, unknown>; afe: AfeContext } = $props();
	const parsed = $derived(parseDesignCard(props));
	// A Refine button sends a message; once one did, the card's buttons stay locked (the conversation moved on).
	let pressed = $state(false);

	function refine(kind: 'text' | 'colours' | 'resize', card: { title: string; id: string }) {
		pressed = true;
		afe.send(afe.t(`designCard.message.${kind}`, { title: card.title }), { note: afe.t('designCard.note', { id: card.id }) });
	}
</script>

{#if parsed.ok}
	{@const card = parsed.card}
	<BaseCard label={card.title}>
		<div class="card">
			{#if card.thumbnailUrl}
				<img src={card.thumbnailUrl} alt={afe.t('designCard.thumbnail', { title: card.title })} loading="lazy" referrerpolicy="no-referrer" />
			{/if}
			<div class="body">
				<h3>{card.title}</h3>
				<p class="meta">
					{#if card.format}<BaseBadge>{card.format}</BaseBadge>{/if}
					{#if card.status}<BaseBadge tone="accent">{afe.t(`designStatus.${card.status}`)}</BaseBadge>{/if}
				</p>
				<a class="open" href={card.url} target="_blank" rel="noopener noreferrer">{afe.t('designCard.open')}</a>
				<span class="quick" id="quick-{card.id}">{afe.t('designCard.refine')}</span>
				<div class="refine" role="group" aria-labelledby="quick-{card.id}">
					<BaseButton size="sm" disabled={pressed} onclick={() => refine('text', card)}>{afe.t('designCard.changeText')}</BaseButton>
					<BaseButton size="sm" disabled={pressed} onclick={() => refine('colours', card)}>{afe.t('designCard.changeColours')}</BaseButton>
					<BaseButton size="sm" disabled={pressed} onclick={() => refine('resize', card)}>{afe.t('designCard.resize')}</BaseButton>
				</div>
			</div>
		</div>
	</BaseCard>
{:else}
	<BaseAlert tone="warning" title={afe.t('designCard.refused')}>
		<ul>
			{#each parsed.problems as problem (problem.field + problem.code)}
				<li>
					{problem.field
						? afe.t(`designCard.problem.${problem.code}`, { field: problem.field })
						: afe.t('designCard.problem.notObject')}
				</li>
			{/each}
		</ul>
		<BaseAccordion>
			{#snippet summary()}{afe.t('designCard.showData')}{/snippet}
			<pre>{JSON.stringify(props, null, 2)}</pre>
		</BaseAccordion>
	</BaseAlert>
{/if}

<style>
	.card {
		display: flex;
		gap: 1rem;
		align-items: flex-start;
		flex-wrap: wrap;
	}
	img {
		width: 9rem;
		max-width: 100%;
		border-radius: var(--afe-radius);
		border: 1px solid var(--afe-border);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 12rem;
		flex: 1;
	}
	h3,
	p {
		margin: 0;
	}
	.meta {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.open {
		color: var(--afe-accent);
		width: fit-content;
	}
	.quick {
		font-size: 0.85em;
		color: var(--afe-muted);
	}
	.refine {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	ul {
		margin: 0 0 0.5rem;
		padding-left: 1.25rem;
	}
	pre {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--afe-muted);
	}
</style>
