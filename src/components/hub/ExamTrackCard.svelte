<script>
  import { EDUCATION_LEVELS } from '../../data/educationLevels.js';
  import { t } from '../../i18n/index.js';
  import { recommendTrackNextStep, summarizePackProgress } from '../../views/hubProgress.js';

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

    let bestGrade = combinedSummary?.progress?.lifetime?.bestExamGrade || 0;
    for (const item of trackPacks) {
      const g = item.summary?.progress?.lifetime?.bestExamGrade || 0;
      if (g > bestGrade) bestGrade = g;
    }

    const totalItems = trackPacks.reduce((s, item) => s + item.summary.total, 0);
    const practicedItems = trackPacks.reduce((s, item) => s + item.summary.practiced, 0);
    const pct = totalItems > 0 ? Math.round((practicedItems / totalItems) * 100) : 0;

    const nextStep = recommendTrackNextStep({
      track,
      trackPacks,
      currentLevel: lvl,
      currentPracticeTier: hubState.practiceTier || 'easy',
      combinedPack,
    });

    return {
      trackPacks,
      combinedPack,
      combinedSummary,
      bestGrade,
      totalItems,
      practicedItems,
      pct,
      nextStep,
    };
  });

  function formatNextStepKicker(step) {
    if (!step) return '';
    const params = { ...(step.kickerParams || {}) };
    if (params.tierKey) {
      params.tier = t(params.tierKey);
      delete params.tierKey;
    }
    if (params.levelKey) {
      params.level = t(params.levelKey);
      delete params.levelKey;
    }
    return t(step.kickerKey, params);
  }

  function handleNextStepClick() {
    const step = computed.nextStep;
    const action = step?.action;
    if (!action) return;
    const recommendation = {
      trackId: action.trackId || track.id,
      kind: step.kind || null,
      actionType: action.type,
      packId: action.packId || null,
      level: action.level || trackLevel,
      practiceTier: action.practiceTier || null,
    };
    if (action.type === 'exam') {
      onOpenExamConfirm?.({ trackId: action.trackId || track.id, recommendation });
    } else {
      onOpenPack?.({
        packId: action.packId,
        level: action.level || trackLevel,
        practiceTier: action.practiceTier || null,
        recommendation,
      });
    }
  }
</script>

<article class={['track-card', isHighlighted && 'is-highlighted']}>
  <div class="track-hero">
    <div class="track-hero-copy">
      <div class="card-top-badges">
        <span class="pill pill--indigo">
          {track.badge || track.title} • {t(EDUCATION_LEVELS[trackLevel].shortKey)}
        </span>
        {#if computed.bestGrade > 0}
          <span class="pill pill--good">
            {t('hub.packBestGrade', { grade: computed.bestGrade })}
          </span>
        {/if}
      </div>
      <h3 class="card-title">
        {track.title}
        {#if track.subtitle}
          <span class="card-sub-inline">• {track.subtitle}</span>
        {/if}
      </h3>
      {#if track.description}
        <p class="card-desc">{track.description}</p>
      {/if}
    </div>

    <div class="track-hero-cta">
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

  <div class="progress-wrap">
    <div class="progress-meta">
      <span>
        {t('hub.examTrackMeta', {
          packs: computed.trackPacks.length,
          items: computed.totalItems,
        })} •
        {t('hub.packProgressLabel', {
          practiced: computed.practicedItems,
          total: computed.totalItems,
        })}
      </span>
      <span class="progress-pct">{computed.pct}%</span>
    </div>
    <div class="progress-bar">
      <div class="progress-fill" style:width={`${computed.pct}%`}></div>
    </div>
  </div>

  {#if computed.nextStep}
    <button
      type="button"
      class={['next-step-banner', `next-step-banner--${computed.nextStep.kind}`]}
      onclick={handleNextStepClick}
    >
      <div class="next-step-main">
        <span class="next-step-kicker">{formatNextStepKicker(computed.nextStep)}</span>
        <span class="next-step-title">
          {computed.nextStep.titleKey ? t(computed.nextStep.titleKey) : computed.nextStep.title}
        </span>
        <span class="next-step-meta">
          {t(computed.nextStep.metaKey, computed.nextStep.metaParams || {})}{#if typeof computed.nextStep.pct === 'number'} ({computed.nextStep.pct}%){/if}
        </span>
      </div>
      <span class="next-step-cta">
        {computed.nextStep.action.type === 'exam'
          ? t('hub.trackExamBtn')
          : t('hub.trackRowPracticeCta')} &rarr;
      </span>
    </button>
  {/if}

  <div class="track-practice-block">
    <div class="track-list-label">{t('hub.trackSyllabusHeading')}</div>
    <div class="syllabus-grid" role="list">
      {#each computed.trackPacks as { pack, summary } (pack.id)}
        <button
          type="button"
          class="syllabus-tile"
          onclick={() => onOpenPack?.({ packId: pack.id, level: trackLevel })}
        >
          <div class="syllabus-top">
            <span class="syllabus-title">{pack.hubTitle || pack.title}</span>
            <span class="syllabus-pct">{summary.pct}%</span>
          </div>
          <div class="syllabus-bar">
            <div class="syllabus-bar-fill" style:width={`${summary.pct}%`}></div>
          </div>
          <div class="syllabus-foot">
            <span class="syllabus-meta">
              {summary.practiced} / {summary.total} elem
            </span>
            <span class="syllabus-cta">{t('hub.trackRowPracticeCta')} &rarr;</span>
          </div>
        </button>
      {/each}

      {#if computed.combinedPack && computed.combinedSummary}
        <button
          type="button"
          class="syllabus-tile syllabus-tile--combined"
          onclick={() => onOpenPack?.({ packId: computed.combinedPack.id, level: trackLevel })}
        >
          <div class="syllabus-top">
            <span class="syllabus-title">{computed.combinedPack.hubTitle || computed.combinedPack.title}</span>
            <span class="syllabus-badge-combined">{t('hub.packCombinedBadge')}</span>
          </div>
          <div class="syllabus-bar">
            <div class="syllabus-bar-fill" style:width={`${computed.combinedSummary.pct}%`}></div>
          </div>
          <div class="syllabus-foot">
            <span class="syllabus-meta">
              {computed.combinedSummary.practiced} / {computed.combinedSummary.total} elem ({computed.combinedSummary.pct}%)
            </span>
            <span class="syllabus-cta">{t('hub.trackRowPracticeCta')} &rarr;</span>
          </div>
        </button>
      {/if}
    </div>
  </div>
</article>

<style>
  .track-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-left: 4px solid var(--accent-indigo);
    border-radius: var(--radius-lg);
    padding: 1.2rem 1.35rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    box-shadow: var(--shadow-xs);
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .track-card.is-highlighted {
    border-color: var(--accent-indigo);
    box-shadow: 0 0 0 1px var(--accent-indigo), var(--shadow-sm);
  }

  .track-hero {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.85rem 1.25rem;
  }

  .track-hero-copy {
    flex: 1;
    min-width: 16rem;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .track-hero-cta {
    flex-shrink: 0;
  }

  .card-top-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .card-title {
    font-size: 1.06rem;
    font-weight: 700;
    color: var(--text-strong);
    line-height: 1.25;
  }

  .card-sub-inline {
    font-weight: 600;
    color: var(--accent-indigo-text);
  }

  .card-desc {
    font-size: 0.8rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    padding: 0.16rem 0.52rem;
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

  .track-exam-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }

  .progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
  }

  .progress-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.76rem;
    color: var(--text-secondary);
    font-weight: 500;
  }

  .progress-pct {
    font-weight: 700;
    color: var(--text-strong);
  }

  .progress-bar {
    height: 0.42rem;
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

  /* Dynamic Next-Step Banner */
  .next-step-banner {
    width: 100%;
    border: 1px solid var(--accent-indigo-border);
    border-radius: var(--radius-md);
    background-color: var(--accent-indigo-bg);
    padding: 0.72rem 0.95rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    text-align: left;
    cursor: pointer;
    font: inherit;
    color: inherit;
    transition: background-color 0.14s ease, border-color 0.14s ease;
  }

  .next-step-banner:hover {
    background-color: var(--accent-indigo-light);
  }

  .next-step-banner--weak {
    border-color: var(--amber-800);
    background-color: var(--amber-50);
  }

  .next-step-banner--exam {
    border-color: var(--solved-stroke);
    background-color: var(--emerald-50);
  }

  .next-step-main {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  .next-step-kicker {
    font-size: 0.67rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--accent-indigo-text);
  }

  .next-step-banner--weak .next-step-kicker {
    color: var(--amber-800);
  }

  .next-step-banner--exam .next-step-kicker {
    color: var(--emerald-800);
  }

  .next-step-title {
    font-size: 0.88rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .next-step-meta {
    font-size: 0.74rem;
    color: var(--text-secondary);
  }

  .next-step-cta {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--accent-indigo);
    white-space: nowrap;
  }

  .next-step-banner--weak .next-step-cta {
    color: var(--amber-800);
  }

  .next-step-banner--exam .next-step-cta {
    color: var(--emerald-800);
  }

  /* Syllabus Pack Grid */
  .track-practice-block {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .track-list-label {
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
  }

  .syllabus-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 14.5rem), 1fr));
    gap: 0.6rem;
  }

  .syllabus-tile {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background-color: var(--surface-subtle);
    padding: 0.65rem 0.8rem;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
    text-align: left;
    cursor: pointer;
    font: inherit;
    color: inherit;
    transition: background-color 0.14s ease, border-color 0.14s ease;
  }

  .syllabus-tile:hover {
    background-color: var(--accent-sky-bg);
    border-color: var(--accent-sky-border);
  }

  .syllabus-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .syllabus-title {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--text-strong);
    line-height: 1.25;
  }

  .syllabus-pct {
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--text-secondary);
    flex-shrink: 0;
  }

  .syllabus-bar {
    height: 0.28rem;
    border-radius: var(--radius-full);
    background-color: var(--surface-muted);
    overflow: hidden;
  }

  .syllabus-bar-fill {
    height: 100%;
    border-radius: var(--radius-full);
    background-color: var(--solved-fill);
  }

  .syllabus-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .syllabus-meta {
    font-size: 0.71rem;
    color: var(--text-secondary);
  }

  .syllabus-cta {
    font-size: 0.71rem;
    font-weight: 700;
    color: var(--accent-sky);
  }

  .syllabus-tile--combined {
    background-color: var(--accent-indigo-bg);
    border-color: var(--accent-indigo-border);
  }

  .syllabus-tile--combined:hover {
    background-color: var(--accent-indigo-light);
    border-color: var(--accent-indigo);
  }

  .syllabus-badge-combined {
    font-size: 0.64rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--accent-indigo-text);
    background-color: var(--panel-bg);
    border: 1px solid var(--accent-indigo-border);
    border-radius: var(--radius-sm);
    padding: 0.08rem 0.36rem;
    flex-shrink: 0;
  }

  @media (max-width: 640px) {
    .track-card {
      padding: 1rem;
    }

    .track-hero-copy {
      min-width: 0;
    }

    .track-hero-cta {
      width: 100%;
    }

    .track-exam-btn {
      width: 100%;
      justify-content: center;
    }
  }
</style>
