<script>
  import { t } from '../../i18n/index.js';
  import { resolveEffectiveExamCount } from '../../quiz/difficulty.js';
  import {
    buildExamSetupRulesText,
    computeProgressMetrics,
    computeTimerViewState,
  } from '../../views/workspaceHelpers.js';
  import PromptBanner from './PromptBanner.svelte';

  let {
    ws,
    appState,
    onToggleSidebar,
    onBackToHub,
    onSelectMode,
    onOpenExamConfirm,
    onToggleColorblind,
    onToggleTheme,
    onToggleShortcuts,
    onStartExam,
    onFocusTarget,
    onReopenSummary,
    onNewExam,
    onClearFilters,
    onShowHint,
    onRevisitSkipped,
    onSkipItem,
    onGiveUpItem,
    onFinishRemainingSkipped,
    onAbortExam,
    onStartSkippedReview,
    onSubmitReverseChoice,
    onSubmitReverseTyped,
    registerPromptApi,
  } = $props();

  let rev = $derived(ws.revision);

  let mode = $derived.by(() => {
    void rev;
    return appState.mode;
  });
  let isStudy = $derived(mode === 'study');
  let isPractice = $derived(mode === 'practice');
  let isExam = $derived(mode === 'exam');
  let isExamIdle = $derived.by(() => {
    void rev;
    return appState.mode === 'exam' && appState.examStatus === 'idle';
  });

  let packTitle = $derived.by(() => {
    void rev;
    return appState.pack.title;
  });
  let packSubtitle = $derived.by(() => {
    void rev;
    return appState.pack.subtitle;
  });

  let isDark = $derived.by(() => {
    void rev;
    return appState.theme === 'dark';
  });
  let colorblindMode = $derived.by(() => {
    void rev;
    return Boolean(appState.colorblindMode);
  });

  let sidebarExpanded = $derived(
    ws.isDesktop ? !ws.sidebarCollapsedDesktop : ws.sidebarOpenMobile
  );

  let metrics = $derived.by(() => {
    void rev;
    return computeProgressMetrics(appState);
  });

  let streak = $derived.by(() => {
    void rev;
    return appState.streak;
  });

  let timerState = $derived.by(() => {
    void ws.timerTick;
    void rev;
    return computeTimerViewState(appState);
  });

  let examSetup = $derived.by(() => {
    void rev;
    if (!isExamIdle) return null;
    const filteredCount = metrics.filteredCount;
    const effectiveExamCount = resolveEffectiveExamCount(filteredCount, appState.examQuestionCount);
    const countDisplay =
      effectiveExamCount > 0 && effectiveExamCount < filteredCount
        ? `${effectiveExamCount} / ${filteredCount}`
        : filteredCount;
    return {
      title: t('exam.setupPrefix', { tier: t(`tier.${appState.examTier}`) }),
      meta:
        filteredCount > 0
          ? t('exam.setupSummary', {
              count: countDisplay,
              rules: buildExamSetupRulesText(appState, filteredCount),
            })
          : t('exam.setupEmpty'),
      canStart: filteredCount > 0,
    };
  });
</script>

<header class="app-header">
  <!-- Row 1: Brand, Mode Switcher, Stats -->
  <div class="header-main">
    <div class="brand">
      <button
        id="btn-toggle-sidebar"
        type="button"
        class="icon-btn"
        aria-controls="sidebar"
        aria-expanded={String(sidebarExpanded)}
        title={t('header.sidebarTitle')}
        aria-label={t('header.sidebarTitle')}
        onclick={() => onToggleSidebar?.()}
      >
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-menu"></use>
        </svg>
      </button>

      {#if ws.showBackToHub}
        <button
          id="btn-back-to-hub"
          type="button"
          class="btn btn--secondary btn--xs back-to-hub-btn"
          title={t('header.backToHubTitle')}
          onclick={() => onBackToHub?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-corner-up-left"></use>
          </svg>
          <span class="back-to-hub-label">{t('header.backToHub')}</span>
        </button>
      {/if}

      <div class="brand-icon" aria-hidden="true">
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-globe"></use>
        </svg>
      </div>

      <div class="brand-titles">
        <h1 id="brand-title" class="brand-title truncate">{packTitle}</h1>
        <p id="brand-subtitle" class="brand-subtitle truncate">{packSubtitle}</p>
      </div>
    </div>

    <!-- Learning Mode Switcher (Study / Practice) + Separated Exam Launch Button -->
    <div class="header-modes">
      <div class="mode-switcher" role="group" aria-label="Tanulási mód">
        <button
          id="btn-mode-study"
          type="button"
          class={['mode-btn', 'mode-btn--study', isStudy && 'is-active']}
          aria-pressed={String(isStudy)}
          onclick={() => onSelectMode?.('study')}
        >
          {t('header.modeStudy')}
        </button>
        <button
          id="btn-mode-practice"
          type="button"
          class={['mode-btn', 'mode-btn--practice', isPractice && 'is-active']}
          aria-pressed={String(isPractice)}
          onclick={() => onSelectMode?.('practice')}
        >
          {t('header.modePractice')}
        </button>
      </div>
      <button
        id="btn-mode-exam"
        type="button"
        class={['btn', 'btn--exam', 'btn--xs', 'exam-launch-btn', isExam && 'is-active']}
        aria-pressed={String(isExam)}
        onclick={() => onOpenExamConfirm?.()}
      >
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-award"></use>
        </svg>
        <span>{t('header.modeExam')}</span>
      </button>
    </div>

    <!-- Right Group: Always-Present Stats Bar + Quick Utility Icons -->
    <div class="header-right">
      <div id="stats-bar" class={['stats-bar', isStudy && 'is-inactive']}>
        <div
          id="stat-timer-pill"
          class={[
            'stat-pill',
            'stat-pill--timer',
            !timerState.active && 'is-inactive',
            timerState.isDanger && 'is-danger',
            timerState.isWarn && 'is-warn',
          ]}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-timer"></use>
          </svg>
          <span id="stat-timer" class="stat-value stat-value--timer">{timerState.text}</span>
        </div>
        <div class="stat-pill">
          <span class="stat-label">{t('header.statScore')}</span>
          <span id="stat-score" class="stat-value stat-value--score">
            {metrics.found} / {metrics.total}
          </span>
        </div>
        <div class="stat-pill stat-pill--md">
          <span class="stat-label">{t('header.statRemaining')}</span>
          <span id="stat-remaining" class="stat-value">{metrics.remaining}</span>
        </div>
        <div class="stat-pill stat-pill--sm">
          <span class="stat-label">{t('header.statAccuracy')}</span>
          <span id="stat-accuracy" class="stat-value stat-value--accuracy">{metrics.acc}%</span>
        </div>
        <div
          id="stat-streak-pill"
          class="stat-pill stat-pill--streak"
          title={t('header.streakTitle')}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-flame"></use>
          </svg>
          <span id="stat-streak" class="stat-value stat-value--streak">{streak}</span>
        </div>
      </div>

      <div class="header-utils">
        <button
          id="btn-toggle-colorblind"
          type="button"
          class={['icon-btn', 'icon-btn--util', colorblindMode && 'is-active']}
          aria-pressed={String(colorblindMode)}
          title={t('header.colorblindToggleTitle')}
          aria-label={t('header.colorblindToggleTitle')}
          onclick={() => onToggleColorblind?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-eye"></use>
          </svg>
        </button>
        <button
          id="btn-toggle-theme"
          type="button"
          class="icon-btn icon-btn--util"
          aria-pressed={String(isDark)}
          title={t('header.themeToggleTitle')}
          aria-label={t('header.themeToggleTitle')}
          onclick={() => onToggleTheme?.()}
        >
          <span id="theme-icon" class="icon-slot" aria-hidden="true">
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href={isDark ? '#icon-sun' : '#icon-moon'}></use>
            </svg>
          </span>
        </button>
        <button
          id="btn-shortcuts-help"
          type="button"
          class="icon-btn icon-btn--util"
          title={t('header.shortcutsTitle')}
          aria-label={t('header.shortcutsTitle')}
          onclick={() => onToggleShortcuts?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-keyboard"></use>
          </svg>
        </button>
      </div>
    </div>
  </div>

  <!-- Multi-Segment Progress Bar -->
  <div
    id="progress-track"
    class="progress-track"
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={metrics.pct}
    aria-valuetext={metrics.summaryText || undefined}
    aria-label={t('progress.ariaLabel')}
    title={metrics.summaryText}
  >
    <div id="progress-fill-solved" class="progress-seg progress-seg--solved" style:width={metrics.solvedPct}></div>
    <div id="progress-fill-wrong" class="progress-seg progress-seg--wrong" style:width={metrics.wrongPct}></div>
    <div id="progress-fill-abandoned" class="progress-seg progress-seg--abandoned" style:width={metrics.abandonedPct}></div>
    <div id="progress-fill-deferred" class="progress-seg progress-seg--deferred" style:width={metrics.deferredPct}></div>
  </div>

  <!-- Row 2A: Active Practice / Exam Prompt Banner -->
  {#if !isStudy && !isExamIdle}
    <PromptBanner
      {ws}
      {appState}
      {metrics}
      {onFocusTarget}
      {onReopenSummary}
      {onNewExam}
      {onClearFilters}
      {onShowHint}
      {onRevisitSkipped}
      {onSkipItem}
      {onGiveUpItem}
      {onFinishRemainingSkipped}
      {onAbortExam}
      {onStartSkippedReview}
      {onSubmitReverseChoice}
      {onSubmitReverseTyped}
      {registerPromptApi}
    />
  {/if}

  <!-- Row 2B: Exam Setup Banner (when Exam is idle) -->
  {#if isExamIdle && examSetup}
    <div id="exam-setup-banner" class="exam-setup-banner">
      <div class="exam-setup-info">
        <span class="exam-dot" aria-hidden="true"></span>
        <div class="exam-setup-text">
          <strong id="exam-setup-title">{examSetup.title}</strong>
          <span id="exam-setup-meta">{examSetup.meta}</span>
        </div>
      </div>
      <div class="exam-setup-actions">
        <button
          id="btn-start-exam"
          type="button"
          class="btn btn--exam"
          disabled={!examSetup.canStart}
          onclick={() => onStartExam?.()}
        >
          {t('exam.startBtn')}
        </button>
      </div>
    </div>
  {/if}

  <!-- Row 2C: Study Mode Banner -->
  {#if isStudy}
    <div id="study-banner" class="study-banner">
      <div class="study-banner-inner">
        <span class="study-dot" aria-hidden="true"></span>
        <span>
          <strong>{t('study.bannerPrefix')}</strong>
          <span>{t('study.bannerBody')}</span>
        </span>
      </div>
    </div>
  {/if}
</header>
