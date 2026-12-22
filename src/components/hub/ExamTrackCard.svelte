<script>
  import { EDUCATION_LEVELS } from '../../data/educationLevels.js';
  import { t } from '../../i18n/index.js';
  import { summarizePackProgress } from '../../views/hubProgress.js';

  let {
    track,
    hubState,
    packRegistry,
    isHighlighted = false,
    onOpenPack,
    onOpenExamConfirm,
  } = $props();

  let trackLevel = $derived(hubState.selectedLevel === 'all' ? 'kozep' : hubState.selectedLevel);

  let computed = $derived.by(() => {
    void hubState.revision;
    const lvl = trackLevel;
    const trackPacks = track.packIds
      .map((pid) => (packRegistry.hasPack(pid) ? packRegistry.getPackById(pid) : null))
      .filter(Boolean)
      .map((pack) => ({ pack, summary: summarizePackProgress(pack, lvl) }));

    const combinedPack =
      track.combinedPackId && packRegistry.hasPack(track.combinedPackId)
        ? packRegistry.getPackById(track.combinedPackId)
        : null;
    const combinedSummary = combinedPack ? summarizePackProgress(combinedPack, lvl) : null;
    const bestGrade = combinedSummary?.progress?.lifetime?.bestExamGrade || 0;

    const totalItems = trackPacks.reduce((s, item) => s + item.summary.total, 0);
    const practicedItems = trackPacks.reduce((s, item) => s + item.summary.practiced, 0);
    const pct = totalItems > 0 ? Math.round((practicedItems / totalItems) * 100) : 0;

    return {
      trackPacks,
      combinedPack,
      combinedSummary,
      bestGrade,
      totalItems,
      pct,
    };
  });
</script>

<article class={['track-card', isHighlighted && 'is-highlighted']}>
  <div class="card-header">
    <div class="card-top">
      <h3 class="card-title">{track.title}</h3>
      <div class="card-top-badges">
        {#if computed.bestGrade > 0}
          <span class="pill pill--good">
            {t('hub.packBestGrade', { grade: computed.bestGrade })}
          </span>
        {/if}
        <span class="pill pill--indigo">
          {t(EDUCATION_LEVELS[trackLevel].shortKey)}
        </span>
      </div>
    </div>

    {#if track.subtitle}
      <p class="card-sub">{track.subtitle}</p>
    {/if}

    {#if track.summary}
      <p class="card-summary">{track.summary}</p>
    {/if}

    {#if track.description}
      <p class="card-desc">{track.description}</p>
    {/if}
  </div>

  <div class="track-practice-block">
    <div class="track-list-label">{t('hub.trackPracticeHeading')}</div>
    <div class="track-list" role="list">
      {#if computed.combinedPack && computed.combinedSummary}
        <button
          type="button"
          class="track-row track-row--combined"
          onclick={() => onOpenPack?.({ packId: computed.combinedPack.id, level: trackLevel })}
        >
          <span class="track-row-main">
            <span class="track-row-title">{t('hub.trackCombinedTitle')}</span>
            <span class="track-row-meta">
              {t('hub.trackCombinedSub')} •
              {t('hub.packProgressLabel', {
                practiced: computed.combinedSummary.practiced,
                total: computed.combinedSummary.total,
              })} ({computed.combinedSummary.pct}%)
            </span>
          </span>
          <span class="track-row-cta">{t('hub.trackRowPracticeCta')} &rarr;</span>
        </button>
      {/if}

      {#each computed.trackPacks as { pack, summary } (pack.id)}
        <button
          type="button"
          class="track-row"
          onclick={() => onOpenPack?.({ packId: pack.id, level: trackLevel })}
        >
          <span class="track-row-main">
            <span class="track-row-title">{pack.hubTitle || pack.title}</span>
            <span class="track-row-meta">
              {t('hub.packProgressLabel', {
                practiced: summary.practiced,
                total: summary.total,
              })} ({summary.pct}%)
            </span>
          </span>
          <span class="track-row-cta">{t('hub.trackRowPracticeCta')} &rarr;</span>
        </button>
      {/each}
    </div>
  </div>

  <div class="card-bottom">
    <div class="progress-wrap">
      <div class="progress-meta">
        <span>
          {t('hub.examTrackMeta', {
            packs: computed.trackPacks.length,
            items: computed.totalItems,
          })}
        </span>
        <span>{computed.pct}%</span>
      </div>
      <div class="progress-bar">
        <div class="progress-fill" style:width={`${computed.pct}%`}></div>
      </div>
    </div>

    <div class="track-footer">
      <button
        type="button"
        class="btn btn--exam track-exam-btn"
        onclick={() => onOpenExamConfirm?.({ trackId: track.id })}
      >
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-award"></use>
        </svg>
        <span>{t('hub.trackExamBtn')}</span>
      </button>
    </div>
  </div>
</article>

<style>
  .track-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-left: 3px solid var(--accent-indigo);
    border-radius: var(--radius-lg);
    padding: 1.1rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    box-shadow: var(--shadow-xs);
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .track-card.is-highlighted {
    border-color: var(--accent-indigo);
    box-shadow: 0 0 0 1px var(--accent-indigo), var(--shadow-sm);
  }

  .card-header {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
  }

  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .card-title {
    font-size: 0.98rem;
    font-weight: 700;
    color: var(--text-strong);
    line-height: 1.25;
  }

  .card-top-badges {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.35rem;
    flex-shrink: 0;
  }

  .card-sub {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--accent-indigo-text);
    line-height: 1.3;
  }

  .card-summary {
    font-size: 0.71rem;
    color: var(--text-muted);
    line-height: 1.35;
  }

  .card-desc {
    font-size: 0.78rem;
    color: var(--text-body);
    line-height: 1.42;
    margin-top: 0.25rem;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    padding: 0.18rem 0.5rem;
    border-radius: var(--radius-md);
    font-size: 0.72rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .pill--indigo {
    background-color: var(--accent-indigo-bg);
    color: var(--accent-indigo-text);
    border: 1px solid var(--accent-indigo-border);
  }

  .pill--good {
    background-color: var(--emerald-50);
    color: var(--emerald-800);
  }

  .track-practice-block {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .track-list-label {
    font-size: 0.69rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
  }

  .track-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    overflow: hidden;
    background-color: var(--surface-subtle);
  }

  .track-row {
    width: 100%;
    border: none;
    border-bottom: 1px solid var(--border-subtle);
    background-color: transparent;
    padding: 0.6rem 0.85rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    text-align: left;
    cursor: pointer;
    transition: background-color 0.14s ease;
  }

  .track-row:last-child {
    border-bottom: none;
  }

  .track-row:hover {
    background-color: var(--accent-sky-bg);
  }

  .track-row--combined {
    background-color: var(--accent-indigo-bg);
    border-bottom: 1px solid var(--accent-indigo-border);
  }

  .track-row--combined:hover {
    background-color: var(--accent-indigo-light);
  }

  .track-row-main {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
  }

  .track-row-title {
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--text-strong);
    line-height: 1.3;
  }

  .track-row-meta {
    font-size: 0.73rem;
    color: var(--text-secondary);
    line-height: 1.35;
  }

  .track-row-cta {
    font-size: 0.74rem;
    font-weight: 700;
    color: var(--accent-sky);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .track-row--combined .track-row-cta {
    color: var(--accent-indigo);
  }

  .track-exam-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .card-bottom {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    padding-top: 0.15rem;
  }

  .progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .progress-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.74rem;
    color: var(--text-secondary);
    font-weight: 500;
  }

  .progress-bar {
    height: 0.35rem;
    border-radius: var(--radius-full);
    background-color: var(--surface-muted);
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    border-radius: var(--radius-full);
    background-color: var(--solved-fill);
    transition: width 0.25s ease;
  }

  .track-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding-top: 0.65rem;
    border-top: 1px solid var(--border-subtle);
  }
</style>
