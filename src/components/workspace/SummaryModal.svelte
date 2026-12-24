<script>
  import { t } from '../../i18n/index.js';
  import { buildSummaryViewModel } from '../../views/workspaceHelpers.js';

  let {
    ws,
    appState,
    onClose,
    onBackToHub,
    onPracticeMissed,
    onPracticeSkipped,
    onPlayAgain,
  } = $props();

  let isOpen = $derived(ws.activeModal === 'summary');

  let vm = $derived.by(() => {
    void ws.revision;
    if (!isOpen) return null;
    return buildSummaryViewModel(appState);
  });
</script>

{#if isOpen && vm}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    id="summary-modal"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    aria-labelledby="summary-modal-title"
    tabindex="-1"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose?.();
    }}
  >
    <div class="modal-card">
      <div id="summary-modal-header" class={['modal-header', vm.isExam && 'modal-header--exam']}>
        <button
          id="btn-summary-close"
          type="button"
          class="modal-close-btn"
          aria-label={t('modal.close')}
          onclick={() => onClose?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-x"></use>
          </svg>
        </button>
        <div id="summary-modal-emoji" class="modal-emoji" aria-hidden="true">
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href={`#icon-${vm.headerIcon}`}></use>
          </svg>
        </div>
        <h2 id="summary-modal-title" class="modal-title">{vm.title}</h2>
        <p id="summary-modal-subtitle" class="modal-subtitle">{vm.subtitle}</p>
      </div>

      <div class="modal-body">
        {#if vm.examHero}
          <div id="summary-exam-hero" class="exam-grade-hero">
            <div id="summary-grade-badge" class={`exam-grade-badge ${vm.examHero.cssClass}`}>
              <span id="summary-grade-num" class="exam-grade-num">{vm.examHero.grade}</span>
            </div>
            <div class="exam-grade-info">
              <div class="exam-grade-kicker">{t('exam.gradeLabel')}</div>
              <div id="summary-grade-label" class="exam-grade-label">{vm.examHero.gradeLabel}</div>
              <div id="summary-exam-meta" class="exam-grade-meta">{vm.examHero.meta}</div>
            </div>
            {#if vm.examHero.timedOut}
              <span id="summary-timeout-badge" class="exam-timeout-badge">
                {t('exam.timedOutBadge')}
              </span>
            {/if}
          </div>
        {/if}

        <div class="summary-grid">
          <div class="summary-stat-card">
            <div class="summary-stat-label">{t('summary.accuracy')}</div>
            <div id="summary-accuracy" class="summary-stat-value summary-stat-value--accuracy">
              {vm.accuracyText}
            </div>
          </div>
          <div class="summary-stat-card">
            <div id="summary-stat-first-label" class="summary-stat-label">{vm.statFirstLabel}</div>
            <div id="summary-first-try" class="summary-stat-value summary-stat-value--first">
              {vm.firstTryText}
            </div>
          </div>
          <div class="summary-stat-card">
            <div class="summary-stat-label">{t('summary.maxStreak')}</div>
            <div id="summary-max-streak" class="summary-stat-value summary-stat-value--streak">
              {vm.maxStreak}
            </div>
          </div>
        </div>

        <!-- Category Breakdown -->
        <div>
          <h3 id="summary-breakdown-heading" class="summary-heading">{vm.breakdownHeading}</h3>
          <div id="summary-cat-breakdown" class="breakdown-list">
            {#if vm.topicBreakdown.length > 0}
              <div class="breakdown-group-heading">{t('exam.topicBreakdownHeading')}</div>
              {#each vm.topicBreakdown as row (row.id)}
                <div class="breakdown-row">
                  <span class="breakdown-label">
                    <span class="truncate">{row.title}</span>
                  </span>
                  <span class={['breakdown-score', row.perfect && 'breakdown-score--perfect']}>
                    {row.first} / {row.total} ({row.pct}%)
                  </span>
                </div>
              {/each}
              <div class="breakdown-divider"></div>
            {/if}

            {#each vm.categoryBreakdown as row (row.id)}
              <div class="breakdown-row">
                <span class="breakdown-label">
                  <span class="cat-swatch" style:background={row.color}></span>
                  <span class="truncate">{row.label}</span>
                </span>
                <span class={['breakdown-score', row.perfect && 'breakdown-score--perfect']}>
                  {row.first} / {row.total} ({row.pct}%)
                </span>
              </div>
            {/each}
          </div>
        </div>

        <!-- Missed Items -->
        {#if vm.missedItems.length > 0}
          <div id="summary-missed-section">
            <h3 class="summary-heading summary-heading--missed">
              <span>{t('summary.missedHeading')}</span>
              (<span id="summary-missed-count">{vm.missedItems.length}</span>)
            </h3>
            <div id="summary-missed-list" class="missed-list">
              {#each vm.missedItems as item (item.id)}
                <div class="missed-row">
                  <div class="missed-row-main">
                    <span class="missed-name truncate" title={item.name}>{item.name}</span>
                    {#if item.detail}
                      <span class="missed-clicked-sub">{item.detail}</span>
                    {/if}
                  </div>
                  <span class="missed-cat">{item.catShort}</span>
                </div>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Skipped Items -->
        {#if vm.skippedItems.length > 0}
          <div id="summary-skipped-section">
            <h3 class="summary-heading summary-heading--skipped">
              <span>{t('summary.skippedHeading')}</span>
              (<span id="summary-skipped-count">{vm.skippedItems.length}</span>)
            </h3>
            <div id="summary-skipped-list" class="missed-list">
              {#each vm.skippedItems as item (item.id)}
                <div class="skipped-row">
                  <div class="skipped-row-main">
                    <span class="missed-name truncate" title={item.name}>{item.name}</span>
                    <span
                      class={[
                        'skipped-status-tag',
                        item.unresolved ? 'is-unresolved' : 'is-resolved',
                      ]}
                    >
                      {item.tagLabel}
                    </span>
                  </div>
                  <span class="missed-cat">{item.catShort}</span>
                </div>
              {/each}
            </div>
          </div>
        {/if}

        {#if vm.isPerfect}
          <div id="summary-perfect-msg" class="perfect-banner">{vm.perfectMsg}</div>
        {/if}
      </div>

      <div class="modal-footer">
        {#if ws.showBackToHub}
          <button
            id="btn-summary-back-hub"
            type="button"
            class="btn btn--secondary modal-footer-back-btn"
            onclick={() => {
              onClose?.();
              onBackToHub?.();
            }}
          >
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-corner-up-left"></use>
            </svg>
            <span>{t('summary.backToHubBtn')}</span>
          </button>
        {/if}
        {#if vm.missedItems.length > 0}
          <button
            id="btn-practice-missed"
            type="button"
            class="btn btn--amber"
            onclick={() => onPracticeMissed?.()}
          >
            {t('summary.practiceMissedBtn')}
          </button>
        {/if}
        {#if vm.skippedItems.length > 0}
          <button
            id="btn-practice-skipped"
            type="button"
            class="btn btn--skipped"
            onclick={() => onPracticeSkipped?.()}
          >
            {t('summary.practiceSkippedBtn')}
          </button>
        {/if}
        <button
          id="btn-play-again"
          type="button"
          class={['btn', vm.isExam ? 'btn--exam' : 'btn--primary']}
          onclick={() => onPlayAgain?.()}
        >
          {vm.playAgainLabel}
        </button>
      </div>
    </div>
  </div>
{/if}
