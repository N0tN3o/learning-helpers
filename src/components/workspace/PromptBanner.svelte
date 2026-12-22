<script>
  import { untrack } from 'svelte';
  import { t } from '../../i18n/index.js';
  import { buildTypeSuggestions } from '../../quiz/answerMatcher.js';
  import { computeHungarianGrade, getEffectiveRules } from '../../quiz/difficulty.js';
  import { isReverseMode, isSubsetFilterActive } from '../../state/store.js';
  import { getCategoryColors } from '../../utils/palette.js';
  import { getActiveScopeLabel, getCategoryLabel } from '../../views/workspaceHelpers.js';

  let {
    ws,
    appState,
    metrics,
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

  let typedValue = $state('');
  let suggestions = $state([]);
  let activeSuggestionIdx = $state(-1);
  let suggestionsMaxHeight = $state('');

  let reverseInputEl = $state(null);
  let suggestionsListEl = $state(null);
  let revisitBtnEl = $state(null);
  let skippedPopoverEl = $state(null);
  let giveUpBtnEl = $state(null);
  let giveUpPopoverEl = $state(null);

  let lastSeqSeen = null;
  let wasTypeFormVisible = false;

  function canHover() {
    return (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(hover: hover)').matches
    );
  }

  function closeSuggestions() {
    suggestions = [];
    activeSuggestionIdx = -1;
    suggestionsMaxHeight = '';
  }

  function clampSuggestionsHeight() {
    if (!reverseInputEl || suggestions.length === 0) {
      suggestionsMaxHeight = '';
      return;
    }
    const vh =
      (typeof window !== 'undefined' && window.visualViewport?.height) || window.innerHeight;
    const inputBottom = reverseInputEl.getBoundingClientRect().bottom;
    const avail = Math.max(96, Math.floor(vh - inputBottom - 10));
    suggestionsMaxHeight = `${Math.min(224, avail)}px`;
  }

  function computeSuggestionsForQuery(query) {
    const rules = getEffectiveRules(appState);
    const canSuggest =
      appState.mode !== 'study' &&
      appState.questionType === 'identify-type' &&
      Boolean(appState.currentTarget) &&
      !appState.isAdvancing &&
      (appState.mode !== 'exam' || appState.examStatus === 'running') &&
      (rules.typeAssistMode === 'remaining' || rules.typeAssistMode === 'all');

    if (!canSuggest) {
      closeSuggestions();
      return;
    }

    const pool =
      rules.typeAssistMode === 'remaining'
        ? [appState.currentTarget, ...appState.queue, ...appState.skippedQueue].filter(Boolean)
        : appState.features;
    const matches = buildTypeSuggestions(query, pool, 6);

    if (matches.length === 0) {
      closeSuggestions();
      return;
    }

    suggestions = matches;
    activeSuggestionIdx = -1;
    clampSuggestionsHeight();
  }

  function applySuggestionByName(name) {
    if (!name) return false;
    typedValue = name;
    appState.pendingSpellcheck = null;
    ws.bump();
    closeSuggestions();
    if (reverseInputEl) {
      reverseInputEl.focus();
      const len = name.length;
      if (typeof reverseInputEl.setSelectionRange === 'function') {
        reverseInputEl.setSelectionRange(len, len);
      }
    }
    return true;
  }

  function applyActiveSuggestion(fallbackFirst = false) {
    if (suggestions.length === 0) return false;
    const idx = activeSuggestionIdx >= 0 ? activeSuggestionIdx : fallbackFirst ? 0 : -1;
    if (idx < 0 || idx >= suggestions.length) return false;
    return applySuggestionByName(suggestions[idx].name);
  }

  function moveSuggestionSelection(delta) {
    if (suggestions.length === 0) {
      if (typedValue.trim()) {
        computeSuggestionsForQuery(typedValue);
      }
      if (suggestions.length === 0) return false;
    }
    const len = suggestions.length;
    if (len === 0) return false;
    if (activeSuggestionIdx < 0) {
      activeSuggestionIdx = delta >= 0 ? 0 : len - 1;
    } else {
      activeSuggestionIdx = (activeSuggestionIdx + delta + len) % len;
    }
    return true;
  }

  function positionPopover(el, triggerEl) {
    if (!el || typeof window === 'undefined') return;
    el.style.top = '';
    el.style.transform = '';
    el.style.maxHeight = '';
    const pad = 12;

    if (window.innerWidth < 640 && triggerEl && typeof triggerEl.getBoundingClientRect === 'function') {
      const triggerRect = triggerEl.getBoundingClientRect();
      const top = Math.round(triggerRect.bottom + 6);
      el.style.top = `${top}px`;
      const availH = Math.max(120, Math.floor(window.innerHeight - top - pad));
      el.style.maxHeight = `${Math.min(240, availH)}px`;
      return;
    }

    if (typeof el.getBoundingClientRect !== 'function') return;
    const rect = el.getBoundingClientRect();
    let dx = 0;
    if (rect.right > window.innerWidth - pad) {
      dx = window.innerWidth - pad - rect.right;
    }
    if (rect.left + dx < pad) {
      dx += pad - (rect.left + dx);
    }
    if (dx !== 0) {
      el.style.transform = `translateX(${Math.round(dx)}px)`;
    }
    const availH = Math.max(120, Math.floor(window.innerHeight - rect.top - pad));
    el.style.maxHeight = `${Math.min(240, availH)}px`;
  }

  let view = $derived.by(() => {
    void ws.revision;
    const pack = appState.pack;
    const rules = getEffectiveRules(appState);
    const isExam = appState.mode === 'exam';
    const isExamRunning = isExam && appState.examStatus === 'running';
    const isExamFinished = isExam && appState.examStatus === 'finished';
    const reverse = isReverseMode(appState);
    const target = appState.currentTarget;
    const hasTarget = Boolean(target);
    const total = metrics.total;
    const found = metrics.found;

    const showSkippedGate =
      Boolean(appState.skippedReviewGate) &&
      !isExamFinished &&
      (!isExam || isExamRunning) &&
      appState.skippedQueue.length > 0;

    const skipSessionActive = Boolean(rules.allowSkip && hasTarget && (!isExam || isExamRunning));
    const canDefer = appState.queue.length > 0 || appState.skippedQueue.length > 0;
    const showRevisitSkipped = skipSessionActive && appState.skippedQueue.length > 0;
    const showGiveUp =
      skipSessionActive &&
      (appState.everSkippedIds.has(target.id) ||
        (appState.queue.length === 0 && appState.skippedQueue.length === 0));
    const hasMultipleRemainingSkipped =
      appState.queue.length === 0 && appState.skippedQueue.length > 0;

    const isFinishingFinalExamItem =
      isExamRunning &&
      appState.isAdvancing &&
      appState.queue.length === 0 &&
      appState.skippedQueue.length === 0;

    const practiceFinished =
      appState.mode === 'practice' && total > 0 && !hasTarget && !appState.skippedReviewGate;

    let tierChip = null;
    if (isExam) {
      tierChip = { text: t(`tier.${appState.examTier}`), cls: 'tier-chip' };
    } else if (appState.practiceTier !== 'easy') {
      tierChip = {
        text: t(`tier.${appState.practiceTier}`),
        cls: 'tier-chip tier-chip--practice',
      };
    }

    const scopeLabel = getActiveScopeLabel(appState);

    let skippedChip = null;
    if (skipSessionActive && appState.everSkippedIds.has(target.id)) {
      const isReviewPhase = appState.queue.length === 0;
      skippedChip = {
        cls: isReviewPhase ? 'skipped-chip skipped-chip--review' : 'skipped-chip',
        text: isReviewPhase
          ? appState.skippedQueue.length === 0
            ? t('prompt.skippedLastChip')
            : t('prompt.skippedReviewChip', { count: appState.skippedQueue.length + 1 })
          : t('prompt.skippedChip'),
      };
    }

    let cat = null;
    let colors = null;
    let catLabel = '';
    if (hasTarget && !isExamFinished) {
      cat = pack.categories[target.cat];
      colors = getCategoryColors(pack, target.cat, target.subcat, {
        colorblindMode: appState.colorblindMode,
        theme: appState.theme,
      });
      catLabel = getCategoryLabel(pack, target);
    }

    let targetNameText = '';
    if (isExamFinished) {
      const finalPct = total > 0 ? Math.round((found / total) * 100) : 0;
      const gradeInfo = computeHungarianGrade(finalPct);
      targetNameText = t('exam.finishedTitle', {
        grade: gradeInfo.grade,
        gradeLabel: t(`grade.${gradeInfo.key}`),
      });
    } else if (!hasTarget) {
      targetNameText = total === 0 ? t('prompt.noMatch') : t('prompt.roundComplete');
    } else if (!reverse) {
      targetNameText = target.name;
    }

    const showTargetName = isExamFinished || !hasTarget || !reverse;
    const showReverseArea = !showSkippedGate && !isExamFinished && hasTarget && reverse;
    const showReverseChoices = showReverseArea && appState.questionType === 'identify-choice';
    const showReverseTypeForm = showReverseArea && appState.questionType === 'identify-type';

    const choices = showReverseChoices
      ? (appState.currentChoices || []).map((choice, idx) => {
          const eliminated = appState.eliminatedChoiceIds.has(choice.id);
          const isSolvedChoice =
            appState.isAdvancing && choice.id === target.id && appState.foundIds.has(target.id);
          return {
            id: choice.id,
            name: choice.name,
            num: idx + 1,
            eliminated,
            isSolvedChoice,
            disabled: eliminated || appState.isAdvancing,
          };
        })
      : [];

    const skippedItems = showRevisitSkipped
      ? appState.skippedQueue
          .slice()
          .reverse()
          .map((f) => ({
            id: f.id,
            name: f.name,
            meta: rules.showContinentHint
              ? f.continent
              : rules.showCategoryBadge
                ? pack.categories[f.cat]?.short || ''
                : '',
          }))
      : [];

    const spellcheckName = appState.pendingSpellcheck?.correctedName || '';

    return {
      isExam,
      isExamRunning,
      isExamFinished,
      reverse,
      rules,
      target,
      hasTarget,
      showSkippedGate,
      skippedCount: appState.skippedQueue.length,
      skipSessionActive,
      canDefer,
      showRevisitSkipped,
      showGiveUp,
      hasMultipleRemainingSkipped,
      isFinishingFinalExamItem,
      showReopenSummary: practiceFinished || isExamFinished,
      showClearFilters:
        appState.mode === 'practice' && total === 0 && isSubsetFilterActive(appState),
      showFocusTarget: reverse && hasTarget && !isExamFinished,
      tierChip,
      scopeLabel,
      skippedChip,
      cat,
      colors,
      catLabel,
      showCatBadge: Boolean(rules.showCategoryBadge && hasTarget && !isExamFinished && cat),
      showContinentBadge: Boolean(
        rules.showContinentHint && hasTarget && !isExamFinished && pack.continents.length > 1
      ),
      showKicker: !isExamFinished && hasTarget,
      targetNameText,
      showTargetName,
      showReverseArea,
      showReverseChoices,
      showReverseTypeForm,
      choices,
      skippedItems,
      isAdvancing: Boolean(appState.isAdvancing),
      questionSeq: appState.questionSeq,
      spellcheckName,
      typePlaceholder:
        rules.typeAssistMode === 'spellcheck'
          ? t('prompt.typePlaceholderSpellcheck')
          : t('prompt.typePlaceholder'),
    };
  });

  let skippedPopoverOpen = $derived(
    ws.openPopover === 'skipped' &&
      view.showRevisitSkipped &&
      !view.isAdvancing &&
      !view.reverse &&
      !view.showSkippedGate
  );

  let giveUpPopoverOpen = $derived(
    ws.openPopover === 'giveUp' &&
      view.showGiveUp &&
      view.hasMultipleRemainingSkipped &&
      !view.isAdvancing &&
      !view.showSkippedGate
  );

  $effect(() => {
    registerPromptApi?.({
      closeSuggestions,
      isSuggestionsOpen: () => suggestions.length > 0,
      clampSuggestionsHeight,
    });
    return () => {
      registerPromptApi?.(null);
    };
  });

  // Sync typed input reset, suggestion closing, and desktop auto-focus
  $effect(() => {
    const showForm = view.showReverseTypeForm;
    const seq = view.questionSeq;
    const advancing = view.isAdvancing;
    const assistMode = view.rules.typeAssistMode;
    const modalOpen = ws.activeModal !== 'none';

    untrack(() => {
      if (!showForm) {
        if (wasTypeFormVisible || typedValue !== '' || suggestions.length > 0) {
          typedValue = '';
          closeSuggestions();
        }
        lastSeqSeen = null;
        wasTypeFormVisible = false;
        return;
      }

      const seqChanged = lastSeqSeen !== seq;
      const justAppeared = !wasTypeFormVisible;
      if (seqChanged) {
        typedValue = '';
        lastSeqSeen = seq;
        closeSuggestions();
      }
      wasTypeFormVisible = true;

      if (advancing || assistMode === 'spellcheck') {
        closeSuggestions();
      }

      if ((seqChanged || justAppeared) && !advancing && canHover() && !modalOpen && reverseInputEl) {
        reverseInputEl.focus();
      }
    });
  });

  // Close popovers if their preconditions become false
  $effect(() => {
    const open = ws.openPopover;
    if (
      open === 'skipped' &&
      (!view.showRevisitSkipped || view.isAdvancing || view.reverse || view.showSkippedGate)
    ) {
      ws.openPopover = null;
    } else if (
      open === 'giveUp' &&
      (!view.showGiveUp || !view.hasMultipleRemainingSkipped || view.isAdvancing || view.showSkippedGate)
    ) {
      ws.openPopover = null;
    }
  });

  // Position anchored popovers when opened
  $effect(() => {
    if (skippedPopoverOpen && skippedPopoverEl && revisitBtnEl) {
      positionPopover(skippedPopoverEl, revisitBtnEl);
    }
  });

  $effect(() => {
    if (giveUpPopoverOpen && giveUpPopoverEl && giveUpBtnEl) {
      positionPopover(giveUpPopoverEl, giveUpBtnEl);
    }
  });

  // Keep active suggestion scrolled into view
  $effect(() => {
    const idx = activeSuggestionIdx;
    if (idx >= 0 && suggestionsListEl) {
      const el = suggestionsListEl.querySelector(`#reverse-suggestion-${idx}`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest' });
      }
    }
  });

  function handleRevisitClick() {
    if (!view.skipSessionActive || !view.showRevisitSkipped || view.isAdvancing) return;
    if (view.reverse) {
      ws.openPopover = null;
      onRevisitSkipped?.(null);
    } else {
      ws.openPopover = ws.openPopover === 'skipped' ? null : 'skipped';
    }
  }

  function handleGiveUpClick() {
    if (!view.skipSessionActive || !view.showGiveUp || view.isAdvancing) return;
    if (view.hasMultipleRemainingSkipped) {
      ws.openPopover = ws.openPopover === 'giveUp' ? null : 'giveUp';
    } else {
      ws.openPopover = null;
      onGiveUpItem?.();
    }
  }

  function handleTypedInput(e) {
    typedValue = e.currentTarget.value;
    if (appState.pendingSpellcheck) {
      appState.pendingSpellcheck = null;
      ws.bump();
    }
    computeSuggestionsForQuery(typedValue);
  }

  function handleTypedKeydown(e) {
    if (e.key === 'ArrowDown') {
      if (moveSuggestionSelection(1)) {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      if (suggestions.length > 0) {
        e.preventDefault();
        moveSuggestionSelection(-1);
      }
      return;
    }
    if (e.key === 'Tab') {
      if (suggestions.length > 0 && applyActiveSuggestion(true)) {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'Enter') {
      if (suggestions.length > 0 && applyActiveSuggestion(false)) {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (suggestions.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        closeSuggestions();
      } else if (appState.pendingSpellcheck) {
        e.preventDefault();
        e.stopPropagation();
        appState.pendingSpellcheck = null;
        ws.bump();
        reverseInputEl?.select();
      }
    }
  }

  function handleTypedSubmit(e) {
    e.preventDefault();
    closeSuggestions();
    const res = onSubmitReverseTyped?.(typedValue);
    if (!res) return;
    if (res.status === 'corrected') {
      typedValue = res.correctedName;
      ws.bump();
      if (reverseInputEl) {
        reverseInputEl.focus();
        const len = res.correctedName.length;
        if (typeof reverseInputEl.setSelectionRange === 'function') {
          reverseInputEl.setSelectionRange(len, len);
        }
      }
    } else if (res.status === 'submitted' && res.matched) {
      typedValue = '';
      ws.bump();
    } else if (res.status === 'submitted' && !res.matched && !appState.isAdvancing) {
      reverseInputEl?.focus();
      reverseInputEl?.select();
    }
  }
</script>

<div id="prompt-banner" class={['prompt-banner', view.isExam && 'prompt-banner--exam']}>
  {#if view.showSkippedGate}
    <div
      id="skipped-gate-banner"
      class="skipped-gate-banner"
      role="region"
      aria-labelledby="skipped-gate-title"
      aria-live="polite"
    >
      <div class="skipped-gate-info">
        <span class="skipped-gate-dot" aria-hidden="true"></span>
        <div class="skipped-gate-text">
          <strong id="skipped-gate-title">
            {view.isExam
              ? t('gate.examTitle', { count: view.skippedCount })
              : t('gate.practiceTitle', { count: view.skippedCount })}
          </strong>
          <span id="skipped-gate-sub">
            {view.isExam ? t('gate.examSub') : t('gate.practiceSub')}
          </span>
        </div>
      </div>
      <div class="skipped-gate-actions">
        <button
          id="btn-gate-try"
          type="button"
          class={['btn', view.isExam ? 'btn--exam' : 'btn--primary']}
          onclick={() => onStartSkippedReview?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-corner-up-left"></use>
          </svg>
          <span id="gate-try-label">
            {view.isExam ? t('gate.examTryBtn') : t('gate.practiceTryBtn')}
          </span>
        </button>
        <button
          id="btn-gate-giveup"
          type="button"
          class="btn btn--give-up"
          onclick={() => onFinishRemainingSkipped?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-x-circle"></use>
          </svg>
          <span id="gate-giveup-label">
            {view.isExam ? t('gate.examGiveUpBtn') : t('gate.practiceGiveUpBtn')}
          </span>
        </button>
        {#if view.isExamRunning}
          <button
            id="btn-gate-abort"
            type="button"
            class="btn btn--ghost-danger"
            onclick={() => onAbortExam?.()}
          >
            {t('exam.abortBtn')}
          </button>
        {/if}
      </div>
    </div>
  {:else}
    <div id="prompt-top-row" class="prompt-top-row">
      <div class="prompt-info">
        {#if view.showCatBadge && view.target && view.colors}
          <span id="prompt-shape-icon" class="prompt-shape-icon" aria-hidden="true">
            {#if view.target.type === 'point'}
              {#if view.cat.markerShape === 'circle'}
                <svg style:color={view.colors.color} viewBox="0 0 16 16" fill="currentColor">
                  <circle cx="8" cy="8" r="6" stroke="#ffffff" stroke-width="1.5"></circle>
                  <circle cx="8" cy="8" r="2" fill="#ffffff"></circle>
                </svg>
              {:else}
                <svg style:color={view.colors.color} viewBox="0 0 16 16" fill="currentColor">
                  <polygon points="8,1.5 15,14 1,14" stroke="#ffffff" stroke-width="1.2"></polygon>
                </svg>
              {/if}
            {:else if view.target.type === 'line'}
              <svg
                style:color={view.colors.color}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                stroke-linecap="round"
              >
                <path d="M3 17c4 0 4-10 9-10s5 10 9 5"></path>
              </svg>
            {:else}
              <svg
                style:color={view.colors.color}
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                ></path>
              </svg>
            {/if}
          </span>
        {/if}

        <div class="prompt-text-wrap">
          <div class="prompt-badges">
            {#if view.showKicker}
              <span id="prompt-kicker" class="prompt-kicker">
                {view.reverse ? t('prompt.identifyLabel') : t('prompt.findLabel')}
              </span>
            {/if}
            {#if view.showCatBadge}
              <span id="prompt-cat-badge" class={`badge ${view.cat.badgeClass}`}>
                {view.catLabel}
              </span>
            {/if}
            {#if view.showContinentBadge && view.target}
              <span id="prompt-continent-badge" class="badge badge--continent">
                {view.target.continent}
              </span>
            {/if}
            {#if view.tierChip}
              <span id="prompt-tier-chip" class={view.tierChip.cls}>{view.tierChip.text}</span>
            {/if}
            {#if view.scopeLabel}
              <span id="prompt-scope-chip" class="scope-chip" title={view.scopeLabel}>
                {view.scopeLabel}
              </span>
            {/if}
            {#if view.skippedChip}
              <span id="prompt-skipped-chip" class={view.skippedChip.cls}>
                {view.skippedChip.text}
              </span>
            {/if}
          </div>

          {#if view.showTargetName}
            <div id="prompt-target-name" class="prompt-target-name">
              {view.targetNameText}
            </div>
          {/if}
        </div>
      </div>

      <div class="prompt-actions">
        {#if view.showFocusTarget}
          <button
            id="btn-focus-target"
            type="button"
            class="btn btn--secondary"
            onclick={() => onFocusTarget?.()}
          >
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-crosshair"></use>
            </svg>
            <span>{t('prompt.focusTargetBtn')}</span>
          </button>
        {/if}

        {#if view.showReopenSummary}
          <button
            id="btn-reopen-summary"
            type="button"
            class="btn btn--primary"
            onclick={() => onReopenSummary?.()}
          >
            {t('prompt.reopenSummaryBtn')}
          </button>
        {/if}

        {#if view.isExamFinished}
          <button
            id="btn-new-exam"
            type="button"
            class="btn btn--exam"
            onclick={() => onNewExam?.()}
          >
            {t('exam.newExamBtn')}
          </button>
        {/if}

        {#if view.showClearFilters}
          <button
            id="btn-clear-filters"
            type="button"
            class="btn btn--secondary"
            onclick={() => onClearFilters?.()}
          >
            {t('prompt.clearFiltersBtn')}
          </button>
        {/if}

        {#if view.rules.allowHint}
          <button
            id="btn-show-hint"
            type="button"
            class="btn btn--hint"
            disabled={!view.hasTarget || !view.rules.allowHint || view.isAdvancing}
            onclick={() => onShowHint?.()}
          >
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-lightbulb"></use>
            </svg>
            <span>{t('prompt.hintBtn')}</span>
          </button>
        {/if}

        {#if view.showRevisitSkipped}
          <div class="skip-revisit-wrap">
            <button
              id="btn-revisit-skipped"
              bind:this={revisitBtnEl}
              type="button"
              class="btn btn--skipped"
              disabled={view.isAdvancing}
              aria-haspopup={!view.reverse ? 'menu' : 'false'}
              aria-expanded={String(skippedPopoverOpen)}
              aria-controls="skipped-popover"
              title={view.reverse ? t('prompt.revisitTooltipReverse') : t('prompt.revisitTooltipFind')}
              onclick={handleRevisitClick}
            >
              <svg class="ui-icon" aria-hidden="true" focusable="false">
                <use href="#icon-corner-up-left"></use>
              </svg>
              <span id="revisit-skipped-label">
                {t('prompt.revisitSkippedBtn', { count: view.skippedCount })}
              </span>
            </button>

            {#if skippedPopoverOpen}
              <div
                id="skipped-popover"
                bind:this={skippedPopoverEl}
                class="skipped-popover"
                role="menu"
                aria-labelledby="btn-revisit-skipped"
              >
                <div class="skipped-popover-header">{t('prompt.revisitPopoverHeader')}</div>
                {#each view.skippedItems as item (item.id)}
                  <button
                    type="button"
                    class="skipped-popover-item"
                    role="menuitem"
                    onclick={() => {
                      ws.openPopover = null;
                      onRevisitSkipped?.(item.id);
                    }}
                  >
                    <span class="truncate">{item.name}</span>
                    {#if item.meta}
                      <span class="skipped-popover-meta">{item.meta}</span>
                    {/if}
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/if}

        {#if view.skipSessionActive}
          <button
            id="btn-skip-item"
            type="button"
            class="btn btn--secondary"
            disabled={!view.canDefer || view.isAdvancing}
            title={view.canDefer ? t('prompt.deferBtnTitle') : t('prompt.deferLastDisabledTitle')}
            onclick={() => {
              ws.openPopover = null;
              onSkipItem?.();
            }}
          >
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-skip-forward"></use>
            </svg>
            <span>{t('prompt.deferBtn')}</span>
          </button>
        {/if}

        {#if view.showGiveUp}
          <div class="give-up-wrap">
            <button
              id="btn-give-up-item"
              bind:this={giveUpBtnEl}
              type="button"
              class="btn btn--give-up"
              disabled={view.isAdvancing}
              aria-haspopup={view.hasMultipleRemainingSkipped ? 'menu' : 'false'}
              aria-expanded={String(giveUpPopoverOpen)}
              aria-controls="give-up-popover"
              title={view.isExam ? t('prompt.giveUpExamTitle') : t('prompt.giveUpPracticeTitle')}
              onclick={handleGiveUpClick}
            >
              <svg class="ui-icon" aria-hidden="true" focusable="false">
                <use href="#icon-x-circle"></use>
              </svg>
              <span id="give-up-label">
                {view.isExam ? t('prompt.giveUpExamBtn') : t('prompt.giveUpPracticeBtn')}
              </span>
            </button>

            {#if giveUpPopoverOpen}
              <div
                id="give-up-popover"
                bind:this={giveUpPopoverEl}
                class="skipped-popover give-up-popover"
                role="menu"
                aria-labelledby="btn-give-up-item"
              >
                <div class="skipped-popover-header">
                  {view.isExam ? t('giveUp.popoverHeaderExam') : t('giveUp.popoverHeader')}
                </div>
                <button
                  type="button"
                  class="skipped-popover-item"
                  role="menuitem"
                  onclick={() => {
                    ws.openPopover = null;
                    onGiveUpItem?.();
                  }}
                >
                  <span class="truncate">
                    {view.isExam ? t('giveUp.onlyThisExam') : t('giveUp.onlyThisPractice')}
                  </span>
                </button>
                <button
                  type="button"
                  class="skipped-popover-item give-up-popover-item--danger"
                  role="menuitem"
                  onclick={() => {
                    ws.openPopover = null;
                    onFinishRemainingSkipped?.();
                  }}
                >
                  <span class="truncate">
                    {view.isExam
                      ? t('giveUp.allRemainingExam', { count: view.skippedCount + 1 })
                      : t('giveUp.allRemainingPractice', { count: view.skippedCount + 1 })}
                  </span>
                </button>
              </div>
            {/if}
          </div>
        {/if}

        {#if view.isExamRunning && !view.isFinishingFinalExamItem}
          <button
            id="btn-abort-exam"
            type="button"
            class="btn btn--ghost-danger"
            onclick={() => onAbortExam?.()}
          >
            {t('exam.abortBtn')}
          </button>
        {/if}
      </div>
    </div>

    {#if view.showReverseArea}
      <div id="reverse-answer-area" class="reverse-answer-area">
        {#if view.showReverseChoices}
          <div id="reverse-choices" class="reverse-choices">
            {#each view.choices as choice (choice.id)}
              <button
                type="button"
                class={[
                  'choice-btn',
                  choice.eliminated && 'is-eliminated',
                  choice.isSolvedChoice && 'is-correct-choice',
                ]}
                title={choice.name}
                disabled={choice.disabled}
                onclick={() => onSubmitReverseChoice?.(choice.id)}
              >
                <span class="choice-num">{choice.num}</span>
                <span class="choice-label">{choice.name}</span>
              </button>
            {/each}
          </div>
        {/if}

        {#if view.showReverseTypeForm}
          <form
            id="reverse-type-form"
            class="reverse-type-form"
            autocomplete="off"
            onsubmit={handleTypedSubmit}
          >
            <div class="reverse-input-wrap">
              <input
                id="reverse-answer-input"
                bind:this={reverseInputEl}
                type="text"
                class={['text-input', 'reverse-input', view.spellcheckName && 'is-spellcheck-pending']}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={String(suggestions.length > 0)}
                aria-controls="reverse-suggestions"
                aria-activedescendant={activeSuggestionIdx >= 0
                  ? `reverse-suggestion-${activeSuggestionIdx}`
                  : undefined}
                aria-label={t('prompt.typeInputLabel')}
                placeholder={view.typePlaceholder}
                value={typedValue}
                disabled={view.isAdvancing}
                oninput={handleTypedInput}
                onkeydown={handleTypedKeydown}
              />
              {#if suggestions.length > 0}
                <ul
                  id="reverse-suggestions"
                  bind:this={suggestionsListEl}
                  class="reverse-suggestions"
                  role="listbox"
                  style:max-height={suggestionsMaxHeight || undefined}
                >
                  {#each suggestions as feat, idx (feat.id)}
                    <li
                      id={`reverse-suggestion-${idx}`}
                      class={['reverse-suggestion-item', idx === activeSuggestionIdx && 'is-active']}
                      role="option"
                      aria-selected={String(idx === activeSuggestionIdx)}
                      onmousedown={(e) => {
                        e.preventDefault();
                        applySuggestionByName(feat.name);
                      }}
                    >
                      <span class="truncate">{feat.name}</span>
                      {#if view.rules.showContinentHint}
                        <span class="reverse-suggestion-meta">{feat.continent}</span>
                      {/if}
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
            <button
              id="btn-reverse-submit"
              type="submit"
              class="btn btn--primary"
              disabled={view.isAdvancing}
            >
              {t('prompt.submitBtn')}
            </button>
          </form>

          {#if view.spellcheckName}
            <div
              id="reverse-spellcheck-hint"
              class="reverse-spellcheck-hint"
              role="status"
              aria-live="polite"
            >
              {t('prompt.spellcheckNotice', { name: view.spellcheckName })}
            </div>
          {/if}
        {/if}
      </div>
    {/if}
  {/if}
</div>
