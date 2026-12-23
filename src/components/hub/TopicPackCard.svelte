<script>
  import { t } from '../../i18n/index.js';
  import { getCategoryColors } from '../../utils/palette.js';
  import { summarizePackProgress } from '../../views/hubProgress.js';

  let { pack, hubState, onOpenPack } = $props();

  let sum = $derived.by(() => {
    void hubState.revision;
    return summarizePackProgress(pack, hubState.selectedLevel);
  });

  let catItems = $derived.by(() => {
    const paletteOpts = {
      colorblindMode: hubState.colorblindMode,
      theme: hubState.theme,
    };
    return (pack.categoryOrder || [])
      .map((catId) => {
        const cat = pack.categories[catId];
        if (!cat) return null;
        return {
          id: catId,
          label: cat.short || cat.label,
          color: getCategoryColors(pack, catId, null, paletteOpts).color,
        };
      })
      .filter(Boolean);
  });

  let lt = $derived(sum.progress.lifetime);
</script>

<button
  type="button"
  class="pack-card"
  onclick={() => onOpenPack?.({ packId: pack.id })}
>
  <div class="card-header">
    <div class="card-top">
      <h3 class="card-title">{pack.hubTitle || pack.title}</h3>
      <div class="card-top-badges">
        {#if pack.isCombined}
          <span class="pill pill--combined">{t('hub.packCombinedBadge')}</span>
        {/if}
        <span class="pill">{t('hub.packItemsBadge', { count: sum.total })}</span>
      </div>
    </div>

    {#if pack.summary || pack.hubSubtitle || pack.subtitle}
      <p class="card-summary">{pack.summary || pack.hubSubtitle || pack.subtitle}</p>
    {/if}
  </div>

  <div class="cat-list">
    {#each catItems as cat (cat.id)}
      <span class="cat-item">
        <span class="cat-dot" style:background={cat.color}></span>
        {cat.label}
      </span>
    {/each}
  </div>

  <div class="card-bottom">
    <div class="progress-wrap">
      <div class="progress-meta">
        <span>
          {t('hub.packProgressLabel', {
            practiced: sum.practiced,
            total: sum.total,
          })}
        </span>
        <span class="progress-pct">{sum.pct}%</span>
      </div>
      <div class="progress-bar">
        <div class="progress-fill" style:width={`${sum.pct}%`}></div>
      </div>
    </div>

    <div class="card-footer">
      <div class="card-badges">
        {#if lt.bestExamGrade > 0}
          <span class="pill pill--good">
            {t('hub.packBestGrade', { grade: lt.bestExamGrade })}
          </span>
        {:else if lt.bestAccuracy > 0}
          <span class="pill pill--good">
            {t('hub.packBestAcc', { acc: lt.bestAccuracy })}
          </span>
        {/if}
        {#if sum.weakCount > 0}
          <span class="pill pill--warn">
            {t('hub.packWeakBadge', { count: sum.weakCount })}
          </span>
        {/if}
      </div>
      <span class="card-cta">{t('hub.openPackBtn')} &rarr;</span>
    </div>
  </div>
</button>

<style>
  .pack-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 1rem 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.72rem;
    box-shadow: var(--shadow-xs);
    cursor: pointer;
    text-align: left;
    width: 100%;
    font: inherit;
    color: inherit;
    transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;
  }

  .pack-card:hover {
    border-color: var(--accent-sky-border);
    box-shadow: var(--shadow-md);
    transform: translateY(-1px);
  }

  .pack-card:hover .card-cta {
    color: var(--accent-sky-hover);
  }

  .card-header {
    display: flex;
    flex-direction: column;
    gap: 0.24rem;
  }

  .card-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .card-title {
    font-size: 0.96rem;
    font-weight: 700;
    color: var(--text-strong);
    line-height: 1.28;
  }

  .card-top-badges {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .card-summary {
    font-size: 0.77rem;
    color: var(--text-secondary);
    line-height: 1.4;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    padding: 0.16rem 0.48rem;
    border-radius: var(--radius-md);
    font-size: 0.71rem;
    font-weight: 600;
    white-space: nowrap;
    background-color: var(--surface-muted);
    color: var(--text-secondary);
  }

  .pill--combined {
    background-color: var(--accent-sky-bg);
    color: var(--accent-sky-text);
    border: 1px solid var(--accent-sky-border);
  }

  .pill--good {
    background-color: var(--emerald-50);
    color: var(--emerald-800);
  }

  .pill--warn {
    background-color: var(--amber-50);
    color: var(--amber-800);
  }

  .cat-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.28rem 0.65rem;
  }

  .cat-item {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--text-secondary);
  }

  .cat-dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .card-bottom {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 0.62rem;
    padding-top: 0.1rem;
  }

  .progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }

  .progress-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.73rem;
    color: var(--text-secondary);
    font-weight: 500;
  }

  .progress-pct {
    font-weight: 700;
    color: var(--text-strong);
  }

  .progress-bar {
    height: 0.34rem;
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

  .card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-top: 0.55rem;
    border-top: 1px solid var(--border-subtle);
  }

  .card-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }

  .card-cta {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--accent-sky);
    white-space: nowrap;
    margin-left: auto;
  }
</style>
