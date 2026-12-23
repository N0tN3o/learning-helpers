<script>
  import { EDUCATION_LEVEL_ORDER, EDUCATION_LEVELS } from '../../data/educationLevels.js';
  import { t } from '../../i18n/index.js';
  import { groupPacks, summarizeSubjectProgress } from '../../views/hubProgress.js';

  let {
    hubState,
    subjectRegistry,
    packRegistry,
    onSelectLevel,
    onToggleTheme,
    onToggleColorblind,
    onToggleAnalytics,
    onOpenPack,
    onResetPackProgress,
    onResetSubjectProgress,
    onClearProgress,
    onClearAllData,
  } = $props();

  const LEVEL_DESC_KEYS = {
    all: 'profile.levelAllDesc',
    altalanos: 'profile.levelAltDesc',
    kozep: 'profile.levelKozepDesc',
    emelt: 'profile.levelEmeltDesc',
  };

  let confirmAction = $state(null);

  let isDark = $derived(hubState.theme === 'dark');

  let levelCards = $derived(
    EDUCATION_LEVEL_ORDER.map((id) => ({
      id,
      label: t(EDUCATION_LEVELS[id].labelKey),
      short: t(EDUCATION_LEVELS[id].shortKey),
      desc: t(LEVEL_DESC_KEYS[id]),
      active: hubState.selectedLevel === id,
    }))
  );

  let subjectReports = $derived.by(() => {
    void hubState.revision;
    const subjects = subjectRegistry.getEnabledSubjects();
    return subjects.map((sub) => {
      const report = summarizeSubjectProgress(sub.id, packRegistry, hubState.selectedLevel);
      const packLookup = new Map(report.packSummaries.map((ps) => [ps.pack.id, ps]));
      const groups = groupPacks(report.packSummaries.map((ps) => ps.pack)).map((grp) => ({
        key: grp.key,
        label: grp.label,
        items: grp.packs.map((p) => packLookup.get(p.id)).filter(Boolean),
      }));
      return { sub, report, groups };
    });
  });

  let storageTotals = $derived.by(() => {
    let packsWithProgress = 0;
    let activeRounds = 0;
    let customDecks = 0;
    for (const { report } of subjectReports) {
      packsWithProgress += report.packsWithProgress;
      activeRounds += report.activeRoundsCount;
      customDecks += report.customDecksCount;
    }
    return { packsWithProgress, activeRounds, customDecks };
  });

  function askConfirm(action) {
    confirmAction = action;
  }

  function cancelConfirm() {
    confirmAction = null;
  }

  function runConfirmed() {
    const action = confirmAction;
    confirmAction = null;
    if (!action) return;
    if (action.type === 'pack') {
      onResetPackProgress?.(action.packId);
    } else if (action.type === 'subject') {
      onResetSubjectProgress?.(action.subjectId);
    } else if (action.type === 'progress') {
      onClearProgress?.();
    } else if (action.type === 'all') {
      onClearAllData?.();
    }
  }

  function isConfirming(type, id = null) {
    if (!confirmAction || confirmAction.type !== type) return false;
    if (type === 'pack') return confirmAction.packId === id;
    if (type === 'subject') return confirmAction.subjectId === id;
    return true;
  }
</script>

<div class="profile-shell">
  <section class="profile-hero">
    <div class="profile-hero-main">
      <div class="profile-avatar" aria-hidden="true">
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-user"></use>
        </svg>
      </div>
      <div class="profile-hero-copy">
        <div class="profile-hero-top">
          <h2 class="profile-hero-title">{t('profile.title')}</h2>
          <span class="profile-local-pill">{t('profile.localBadge')}</span>
        </div>
        <p class="profile-hero-sub">{t('profile.subtitle')}</p>
      </div>
    </div>
  </section>

  <!-- 1. Education level & appearance -->
  <section class="profile-section">
    <div class="section-head">
      <h3 class="section-title">{t('profile.levelHeading')}</h3>
    </div>
    <p class="section-desc">{t('profile.levelDesc')}</p>
    <div class="level-grid" role="radiogroup" aria-label={t('profile.levelHeading')}>
      {#each levelCards as item (item.id)}
        <button
          type="button"
          class={['level-card', item.active && 'is-active']}
          role="radio"
          aria-checked={String(item.active)}
          onclick={() => onSelectLevel?.(item.id)}
        >
          <div class="level-card-top">
            <span class="level-card-title">{item.label}</span>
            {#if item.active}
              <svg class="ui-icon level-check" aria-hidden="true" focusable="false">
                <use href="#icon-check-circle"></use>
              </svg>
            {/if}
          </div>
          <p class="level-card-desc">{item.desc}</p>
        </button>
      {/each}
    </div>

    <div class="appearance-row">
      <div class="appearance-group">
        <span class="appearance-label">{t('profile.themeLabel')}</span>
        <div class="segmented" role="group" aria-label={t('profile.themeLabel')}>
          <button
            type="button"
            class={['seg-btn', !isDark && 'is-active']}
            aria-pressed={String(!isDark)}
            onclick={() => {
              if (isDark) onToggleTheme?.();
            }}
          >
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-sun"></use>
            </svg>
            <span>{t('profile.themeLight')}</span>
          </button>
          <button
            type="button"
            class={['seg-btn', isDark && 'is-active']}
            aria-pressed={String(isDark)}
            onclick={() => {
              if (!isDark) onToggleTheme?.();
            }}
          >
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-moon"></use>
            </svg>
            <span>{t('profile.themeDark')}</span>
          </button>
        </div>
      </div>

      <label class="cb-toggle-row">
        <span class="appearance-label">{t('profile.colorblindLabel')}</span>
        <input
          type="checkbox"
          class="toggle-checkbox"
          checked={hubState.colorblindMode}
          onchange={() => onToggleColorblind?.()}
        />
      </label>
    </div>

    <label class="privacy-row">
      <div class="privacy-copy">
        <span class="appearance-label">{t('profile.analyticsLabel')}</span>
        <span class="privacy-desc">{t('profile.analyticsDesc')}</span>
      </div>
      <input
        type="checkbox"
        class="toggle-checkbox"
        checked={hubState.analyticsEnabled}
        onchange={() => onToggleAnalytics?.()}
      />
    </label>
  </section>

  <!-- 2. Progress per subject / discipline -->
  <section class="profile-section">
    <div class="section-head">
      <h3 class="section-title">{t('profile.progressHeading')}</h3>
    </div>

    {#each subjectReports as { sub, report, groups } (sub.id)}
      <article class="subject-progress-card">
        <div class="subject-card-head">
          <div class="subject-card-brand">
            <div class="brand-icon" aria-hidden="true">
              <svg class="ui-icon" aria-hidden="true" focusable="false">
                <use href={`#icon-${sub.icon || 'globe'}`}></use>
              </svg>
            </div>
            <div>
              <h4 class="subject-card-title">{sub.title}</h4>
              <p class="subject-card-sub">
                {t('hub.subjectPacksCount', {
                  packs: report.packCount,
                  items: report.totalItems,
                })}
              </p>
            </div>
          </div>

          <div class="subject-card-actions">
            {#if isConfirming('subject', sub.id)}
              <div class="inline-confirm">
                <span class="inline-confirm-text">{t('profile.confirmPrompt')}</span>
                <button type="button" class="btn btn--danger btn--xs" onclick={runConfirmed}>
                  {t('profile.confirmYes')}
                </button>
                <button type="button" class="btn btn--secondary btn--xs" onclick={cancelConfirm}>
                  {t('profile.confirmCancel')}
                </button>
              </div>
            {:else if report.packsWithProgress > 0}
              <button
                type="button"
                class="btn btn--secondary btn--xs"
                onclick={() => askConfirm({ type: 'subject', subjectId: sub.id })}
              >
                <svg class="ui-icon" aria-hidden="true" focusable="false">
                  <use href="#icon-refresh"></use>
                </svg>
                <span>{t('profile.resetSubjectBtn')}</span>
              </button>
            {/if}
          </div>
        </div>

        <div class="subject-progress-bar-wrap">
          <div class="progress-meta">
            <span>
              {t('hub.overviewMastery', {
                practiced: report.practicedItems,
                total: report.totalItems,
              })}
            </span>
            <span class="progress-pct">{report.pct}%</span>
          </div>
          <div class="progress-bar progress-bar--lg">
            <div class="progress-fill" style:width={`${report.pct}%`}></div>
          </div>
        </div>

        <div class="stat-grid">
          <div class="stat-tile">
            <span class="stat-value">{report.practicedItems} / {report.totalItems}</span>
            <span class="stat-label">{t('profile.statPracticed')}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">{report.completedRounds}</span>
            <span class="stat-label">{t('profile.statRounds')}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">{report.completedExams}</span>
            <span class="stat-label">{t('profile.statExams')}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">{report.bestExamGrade > 0 ? report.bestExamGrade : '-'}</span>
            <span class="stat-label">{t('profile.statBestGrade')}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">{report.weakCount}</span>
            <span class="stat-label">{t('profile.statWeak')}</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">{report.customDecksCount}</span>
            <span class="stat-label">{t('profile.statDecks')}</span>
          </div>
        </div>

        <div class="breakdown-block">
          <div class="breakdown-heading">{t('profile.packBreakdownHeading')}</div>
          {#each groups as grp (grp.key)}
            <div class="breakdown-group">
              <div class="breakdown-group-label">{grp.label}</div>
              <div class="breakdown-list">
                {#each grp.items as item (item.pack.id)}
                  <div class="breakdown-row">
                    <div class="breakdown-info">
                      <div class="breakdown-title-row">
                        <span class="breakdown-name">{item.pack.hubTitle || item.pack.title}</span>
                        {#if item.summary.progress.lifetime.bestExamGrade > 0}
                          <span class="mini-pill mini-pill--good">
                            {t('hub.packBestGrade', { grade: item.summary.progress.lifetime.bestExamGrade })}
                          </span>
                        {:else if item.summary.progress.lifetime.bestAccuracy > 0}
                          <span class="mini-pill mini-pill--good">
                            {t('hub.packBestAcc', { acc: item.summary.progress.lifetime.bestAccuracy })}
                          </span>
                        {/if}
                        {#if item.summary.weakCount > 0}
                          <span class="mini-pill mini-pill--warn">
                            {t('hub.packWeakBadge', { count: item.summary.weakCount })}
                          </span>
                        {/if}
                      </div>
                      <div class="breakdown-bar-row">
                        <div class="progress-bar progress-bar--sm">
                          <div class="progress-fill" style:width={`${item.summary.pct}%`}></div>
                        </div>
                        <span class="breakdown-meta">
                          {item.summary.practiced} / {item.summary.total} ({item.summary.pct}%)
                        </span>
                      </div>
                    </div>

                    <div class="breakdown-actions">
                      {#if isConfirming('pack', item.pack.id)}
                        <div class="inline-confirm">
                          <button type="button" class="btn btn--danger btn--xs" onclick={runConfirmed}>
                            {t('profile.confirmYes')}
                          </button>
                          <button
                            type="button"
                            class="btn btn--secondary btn--xs"
                            onclick={cancelConfirm}
                          >
                            {t('profile.confirmCancel')}
                          </button>
                        </div>
                      {:else}
                        {#if item.hasAny}
                          <button
                            type="button"
                            class="icon-action-btn"
                            title={t('profile.resetPackBtn')}
                            aria-label={t('profile.resetPackBtn')}
                            onclick={() => askConfirm({ type: 'pack', packId: item.pack.id })}
                          >
                            <svg class="ui-icon" aria-hidden="true" focusable="false">
                              <use href="#icon-trash"></use>
                            </svg>
                          </button>
                        {/if}
                        <button
                          type="button"
                          class="btn btn--secondary btn--xs"
                          onclick={() => onOpenPack?.({ packId: item.pack.id })}
                        >
                          {t('hub.openPackBtn')} &rarr;
                        </button>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            </div>
          {/each}
        </div>
      </article>
    {/each}
  </section>

  <!-- 3. Local Data Management -->
  <section class="profile-section">
    <div class="section-head">
      <h3 class="section-title">{t('profile.dataHeading')}</h3>
    </div>
    <p class="section-desc">{t('profile.dataNote')}</p>
    <div class="storage-summary-pill">
      {t('profile.dataSummary', {
        packs: storageTotals.packsWithProgress,
        rounds: storageTotals.activeRounds,
        decks: storageTotals.customDecks,
      })}
    </div>

    <div class="danger-grid">
      <div class="danger-card">
        <div class="danger-copy">
          <h4 class="danger-title">{t('profile.clearProgressTitle')}</h4>
          <p class="danger-desc">{t('profile.clearProgressDesc')}</p>
        </div>
        <div class="danger-actions">
          {#if isConfirming('progress')}
            <div class="inline-confirm">
              <span class="inline-confirm-text">{t('profile.confirmPrompt')}</span>
              <button type="button" class="btn btn--danger btn--xs" onclick={runConfirmed}>
                {t('profile.confirmYes')}
              </button>
              <button type="button" class="btn btn--secondary btn--xs" onclick={cancelConfirm}>
                {t('profile.confirmCancel')}
              </button>
            </div>
          {:else}
            <button
              type="button"
              class="btn btn--secondary btn--sm"
              onclick={() => askConfirm({ type: 'progress' })}
            >
              <svg class="ui-icon" aria-hidden="true" focusable="false">
                <use href="#icon-refresh"></use>
              </svg>
              <span>{t('profile.clearProgressBtn')}</span>
            </button>
          {/if}
        </div>
      </div>

      <div class="danger-card danger-card--destructive">
        <div class="danger-copy">
          <h4 class="danger-title">{t('profile.clearAllTitle')}</h4>
          <p class="danger-desc">{t('profile.clearAllDesc')}</p>
        </div>
        <div class="danger-actions">
          {#if isConfirming('all')}
            <div class="inline-confirm">
              <span class="inline-confirm-text">{t('profile.confirmPrompt')}</span>
              <button type="button" class="btn btn--danger btn--xs" onclick={runConfirmed}>
                {t('profile.confirmYes')}
              </button>
              <button type="button" class="btn btn--secondary btn--xs" onclick={cancelConfirm}>
                {t('profile.confirmCancel')}
              </button>
            </div>
          {:else}
            <button
              type="button"
              class="btn btn--danger btn--sm"
              onclick={() => askConfirm({ type: 'all' })}
            >
              <svg class="ui-icon" aria-hidden="true" focusable="false">
                <use href="#icon-trash"></use>
              </svg>
              <span>{t('profile.clearAllBtn')}</span>
            </button>
          {/if}
        </div>
      </div>
    </div>
  </section>
</div>

<style>
  .profile-shell {
    display: flex;
    flex-direction: column;
    gap: 1.75rem;
  }

  .profile-hero {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 1.15rem 1.3rem;
    box-shadow: var(--shadow-xs);
  }

  .profile-hero-main {
    display: flex;
    align-items: center;
    gap: 1rem;
  }

  .profile-avatar {
    width: 3rem;
    height: 3rem;
    border-radius: var(--radius-lg);
    background-color: var(--accent-sky-bg);
    border: 1px solid var(--accent-sky-border);
    color: var(--accent-sky-text);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .profile-avatar .ui-icon {
    width: 1.45rem;
    height: 1.45rem;
  }

  .profile-hero-copy {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .profile-hero-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .profile-hero-title {
    font-size: 1.12rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .profile-local-pill {
    display: inline-flex;
    align-items: center;
    padding: 0.16rem 0.55rem;
    border-radius: var(--radius-full);
    font-size: 0.7rem;
    font-weight: 600;
    background-color: var(--surface-muted);
    color: var(--text-secondary);
    border: 1px solid var(--border-subtle);
  }

  .profile-hero-sub {
    font-size: 0.82rem;
    color: var(--text-secondary);
  }

  .profile-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .section-title {
    font-size: 0.76rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
  }

  .section-desc {
    font-size: 0.82rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  /* Education Level Cards */
  .level-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: 0.75rem;
  }

  .level-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 0.9rem 1rem;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    cursor: pointer;
    font: inherit;
    color: inherit;
    transition: border-color 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;
  }

  .level-card:hover {
    border-color: var(--accent-sky-border);
    box-shadow: var(--shadow-sm);
  }

  .level-card.is-active {
    background-color: var(--accent-sky-bg);
    border-color: var(--accent-sky);
    box-shadow: 0 0 0 1px var(--accent-sky);
  }

  .level-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .level-card-title {
    font-size: 0.88rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .level-card.is-active .level-card-title {
    color: var(--accent-sky-text);
  }

  .level-check {
    width: 1rem;
    height: 1rem;
    color: var(--accent-sky);
    flex-shrink: 0;
  }

  .level-card-desc {
    font-size: 0.75rem;
    color: var(--text-secondary);
    line-height: 1.4;
  }

  /* Appearance Row */
  .appearance-row {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 0.8rem 1rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem 1.25rem;
  }

  .appearance-group {
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }

  .appearance-label {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .segmented {
    display: inline-flex;
    background-color: var(--surface-muted);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 0.18rem;
    gap: 0.2rem;
  }

  .seg-btn {
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-secondary);
    border-radius: var(--radius-sm);
    padding: 0.28rem 0.6rem;
    font-size: 0.76rem;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    cursor: pointer;
  }

  .seg-btn .ui-icon {
    width: 0.9rem;
    height: 0.9rem;
  }

  .seg-btn.is-active {
    background-color: var(--panel-bg);
    color: var(--text-strong);
    border-color: var(--border-subtle);
    box-shadow: var(--shadow-xs);
  }

  .cb-toggle-row {
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    cursor: pointer;
  }

  .privacy-row {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 0.8rem 1rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    cursor: pointer;
  }

  .privacy-copy {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  .privacy-desc {
    font-size: 0.75rem;
    color: var(--text-secondary);
    line-height: 1.4;
  }

  /* Subject Progress Card */
  .subject-progress-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 1.15rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    box-shadow: var(--shadow-xs);
  }

  .subject-card-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .subject-card-brand {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .subject-card-title {
    font-size: 1rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .subject-card-sub {
    font-size: 0.76rem;
    color: var(--text-secondary);
  }

  .subject-progress-bar-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .progress-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.78rem;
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

  .progress-bar--lg {
    height: 0.5rem;
  }

  .progress-bar--sm {
    height: 0.34rem;
    flex: 1;
    min-width: 5rem;
  }

  .progress-fill {
    height: 100%;
    border-radius: var(--radius-full);
    background-color: var(--solved-fill);
    transition: width 0.25s ease;
  }

  .stat-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7.2rem, 1fr));
    gap: 0.55rem;
  }

  .stat-tile {
    background-color: var(--surface-subtle);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 0.65rem 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.14rem;
  }

  .stat-value {
    font-size: 0.98rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .stat-label {
    font-size: 0.7rem;
    color: var(--text-secondary);
    font-weight: 500;
  }

  /* Per-pack breakdown */
  .breakdown-block {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    padding-top: 0.35rem;
    border-top: 1px solid var(--border-subtle);
  }

  .breakdown-heading {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
  }

  .breakdown-group {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .breakdown-group-label {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .breakdown-list {
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    overflow: hidden;
    background-color: var(--surface-subtle);
  }

  .breakdown-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem 1rem;
    padding: 0.65rem 0.85rem;
    border-bottom: 1px solid var(--border-subtle);
  }

  .breakdown-row:last-child {
    border-bottom: none;
  }

  .breakdown-info {
    flex: 1;
    min-width: 13rem;
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
  }

  .breakdown-title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .breakdown-name {
    font-size: 0.85rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .breakdown-bar-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .breakdown-meta {
    font-size: 0.73rem;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .breakdown-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .mini-pill {
    display: inline-flex;
    align-items: center;
    padding: 0.12rem 0.42rem;
    border-radius: var(--radius-md);
    font-size: 0.68rem;
    font-weight: 600;
  }

  .mini-pill--good {
    background-color: var(--emerald-50);
    color: var(--emerald-800);
  }

  .mini-pill--warn {
    background-color: var(--amber-50);
    color: var(--amber-800);
  }

  .icon-action-btn {
    width: 1.85rem;
    height: 1.85rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background-color: var(--panel-bg);
    color: var(--text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;
  }

  .icon-action-btn:hover {
    color: var(--rose-800);
    border-color: var(--rose-200);
    background-color: var(--rose-50);
  }

  .icon-action-btn .ui-icon {
    width: 0.9rem;
    height: 0.9rem;
  }

  /* Data management */
  .storage-summary-pill {
    align-self: flex-start;
    padding: 0.25rem 0.65rem;
    border-radius: var(--radius-md);
    background-color: var(--surface-muted);
    border: 1px solid var(--border-subtle);
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .danger-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
    gap: 0.85rem;
  }

  .danger-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 1rem 1.15rem;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.85rem;
  }

  .danger-card--destructive {
    border-color: var(--rose-200);
  }

  .danger-title {
    font-size: 0.9rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .danger-desc {
    font-size: 0.78rem;
    color: var(--text-secondary);
    line-height: 1.42;
    margin-top: 0.2rem;
  }

  .danger-actions {
    display: flex;
    align-items: center;
    justify-content: flex-start;
  }

  .inline-confirm {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  .inline-confirm-text {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--text-strong);
  }
</style>
