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

    {#if pack.hubSubtitle || pack.subtitle}
      <p class="card-sub">{pack.hubSubtitle || pack.subtitle}</p>
    {/if}

    {#if pack.summary}
      <p class="card-summary">{pack.summary}</p>
    {/if}

    {#if pack.description}
      <p class="card-desc">{pack.description}</p>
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
        <span>{sum.pct}%</span>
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
    padding: 1.05rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    box-shadow: var(--shadow-xs);
    cursor: pointer;
    text-align: left;
    width: 100%;
    font: inherit;
    color: inherit;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .pack-card:hover {
    border-color: var(--accent-sky-border);
    box-shadow: var(--shadow-md);
  }

  .pack-card:hover .card-cta {
    color: var(--accent-sky-hover);
  }

  .card-header {
    display: flex;
    flex-direction: column;
    gap: 0.16rem;
  }

  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.7rem;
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
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .card-sub {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--text-secondary);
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
    margin-top: 0.22rem;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    padding: 0.18rem 0.5rem;
    border-radius: var(--radius-md);
    font-size: 0.72rem;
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
    gap: 0.3rem 0.7rem;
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

  .card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-top: 0.6rem;
    border-top: 1px solid var(--border-subtle);
  }

  .card-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .card-cta {
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--accent-sky);
    white-space: nowrap;
    margin-left: auto;
  }
</style>
