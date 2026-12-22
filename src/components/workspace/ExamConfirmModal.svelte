<script>
  import { tick } from 'svelte';
  import {
    featureMatchesLevel,
    isValidEducationLevel,
  } from '../../data/educationLevels.js';
  import { t } from '../../i18n/index.js';
  import {
    EXAM_TIERS,
    sanitizeExamFixedTimeSec,
    sanitizeExamQuestionCount,
    sanitizeExamTimerMode,
  } from '../../quiz/difficulty.js';
  import { getFilteredFeatures } from '../../state/store.js';
  import {
    applyPresetToDraft,
    computeExamConfirmMeta,
    getPresetsForPack,
    syncDraftPresetMatch,
  } from '../../views/workspaceHelpers.js';

  let {
    ws,
    appState,
    packRegistry,
    examTracks,
    onClose,
    onConfirmStart,
  } = $props();

  let startBtnEl = $state(null);
  let customCountInputEl = $state(null);
  let fixedMinsInputEl = $state(null);
  let wasOpen = false;

  let isOpen = $derived(ws.activeModal === 'examConfirm' && Boolean(ws.examConfirmDraft));
  let draft = $derived(ws.examConfirmDraft);

  let meta = $derived.by(() => {
    void ws.revision;
    if (!isOpen || !draft) return null;
    return computeExamConfirmMeta(draft, appState, packRegistry);
  });

  let packOptions = $derived.by(() => {
    void ws.revision;
    if (!isOpen || !draft || !meta) return [];
    return draft.availablePacks.map((p) => {
      const cnt =
        !draft.fromHub && p.id === appState.pack.id
          ? getFilteredFeatures({ ...appState, selectedLevel: meta.draftLevel }).length
          : p.features.filter((f) => featureMatchesLevel(f, meta.draftLevel)).length;
      return { id: p.id, title: p.title, count: cnt };
    });
  });

  $effect(() => {
    if (isOpen && !wasOpen) {
      wasOpen = true;
      tick().then(() => {
        if (startBtnEl && !startBtnEl.disabled) {
          startBtnEl.focus();
        }
      });
    } else if (!isOpen) {
      wasOpen = false;
    }
  });

  $effect(() => {
    if (!isOpen || !draft || !meta) return;
    if (meta.showCustomCount && customCountInputEl && document.activeElement !== customCountInputEl) {
      const numericVal =
        draft.questionCount === 'all' ? Math.max(1, meta.availableCount) : draft.questionCount;
      customCountInputEl.value = String(numericVal);
    }
  });

  $effect(() => {
    if (!isOpen || !draft || !meta) return;
    if (meta.isFixedTimer && fixedMinsInputEl && document.activeElement !== fixedMinsInputEl) {
      fixedMinsInputEl.value = String(meta.fixedMins);
    }
  });

  function selectPreset(preset) {
    if (!draft || !preset) return;
    applyPresetToDraft(draft, preset, packRegistry);
  }

  function selectPack(packId) {
    if (!draft || !packRegistry.hasPack(packId)) return;
    draft.packId = packId;
    draft.presets = getPresetsForPack(packId, null, examTracks);
    syncDraftPresetMatch(draft);
  }

  function selectLevel(level) {
    if (!draft || !isValidEducationLevel(level)) return;
    draft.selectedLevel = level;
    syncDraftPresetMatch(draft);
  }

  function selectCount(val) {
    if (!draft) return;
    if (val === 'custom') {
      draft.customCountActive = true;
      if (draft.questionCount === 'all') {
        draft.questionCount = 20;
      }
      syncDraftPresetMatch(draft);
      tick().then(() => {
        customCountInputEl?.focus();
        customCountInputEl?.select();
      });
      return;
    }
    draft.customCountActive = false;
    draft.questionCount = sanitizeExamQuestionCount(val);
    syncDraftPresetMatch(draft);
  }

  function handleCustomCountInput(e) {
    if (!draft) return;
    const parsed = Number(e.currentTarget.value);
    if (!Number.isFinite(parsed) || parsed < 1) return;
    draft.customCountActive = true;
    draft.questionCount = sanitizeExamQuestionCount(parsed);
    syncDraftPresetMatch(draft);
  }

  function selectQuestionType(qt) {
    if (!draft) return;
    draft.questionType = qt;
  }

  function selectTier(tierId) {
    if (!draft || !EXAM_TIERS[tierId]) return;
    draft.examTier = tierId;
    syncDraftPresetMatch(draft);
  }

  function selectTimerMode(mode) {
    if (!draft) return;
    draft.timerMode = sanitizeExamTimerMode(mode);
    syncDraftPresetMatch(draft);
  }

  function selectFixedMins(mins) {
    if (!draft || !Number.isFinite(mins) || mins < 1) return;
    draft.timerMode = 'fixed';
    draft.fixedTimeSec = sanitizeExamFixedTimeSec(Math.round(mins * 60));
    syncDraftPresetMatch(draft);
  }

  function handleFixedMinsInput(e) {
    if (!draft) return;
    const mins = Number(e.currentTarget.value);
    if (!Number.isFinite(mins) || mins < 1) return;
    draft.timerMode = 'fixed';
    draft.fixedTimeSec = sanitizeExamFixedTimeSec(Math.round(mins * 60));
    syncDraftPresetMatch(draft);
  }

  function handleConfirm() {
    if (!draft || !meta?.canStart) return;
    onConfirmStart?.({
      packId: draft.packId,
      selectedLevel: draft.selectedLevel,
      questionCount: draft.questionCount,
      questionType: draft.questionType,
      examTier: draft.examTier,
      timerMode: draft.timerMode,
      fixedTimeSec: draft.fixedTimeSec,
      presetLabel: draft.presetLabel,
      fromHub: draft.fromHub,
    });
  }
</script>

{#if isOpen && draft && meta}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    id="exam-confirm-modal"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    aria-labelledby="exam-confirm-title"
    tabindex="-1"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose?.();
    }}
  >
    <div class="modal-card exam-confirm-card">
      <div class="modal-header">
        <button
          id="btn-exam-confirm-close"
          type="button"
          class="modal-close-btn"
          aria-label={t('modal.close')}
          onclick={() => onClose?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-x"></use>
          </svg>
        </button>
        <h2 id="exam-confirm-title" class="modal-title">{t('examModal.title')}</h2>
        <p id="exam-confirm-subtitle" class="modal-subtitle">{meta.subtitle}</p>
      </div>

      <div class="modal-body exam-confirm-body">
        {#if (draft.presets || []).length > 0}
          <div id="exam-confirm-preset-group" class="exam-confirm-group">
            <span class="section-label section-label--indigo">{t('examPreset.label')}</span>
            <div id="exam-confirm-preset-bar" class="tier-bar tier-bar--exam tier-bar--presets" role="group">
              {#each draft.presets as preset (preset.id)}
                <button
                  type="button"
                  class={['tier-pill', draft.activePresetId === preset.id && 'is-active']}
                  aria-pressed={String(draft.activePresetId === preset.id)}
                  onclick={() => selectPreset(preset)}
                >
                  {t(preset.labelKey)}
                </button>
              {/each}
            </div>
          </div>
        {/if}

        {#if draft.availablePacks.length > 1}
          <div id="exam-confirm-pack-group" class="exam-confirm-group">
            <label for="exam-confirm-pack-select" class="section-label">
              {t('examModal.packLabel')}
            </label>
            <select
              id="exam-confirm-pack-select"
              class="select-input"
              value={meta.targetPack.id}
              onchange={(e) => selectPack(e.currentTarget.value)}
            >
              {#each packOptions as p (p.id)}
                <option value={p.id}>{p.title} ({p.count})</option>
              {/each}
            </select>
          </div>
        {/if}

        <div class="exam-confirm-group">
          <span class="section-label">{t('examModal.levelLabel')}</span>
          <div id="exam-confirm-level-bar" class="tier-bar tier-bar--4" role="group">
            {#each [
              { id: 'all', label: t('level.allShort') },
              { id: 'altalanos', label: t('level.altalanosShort') },
              { id: 'kozep', label: t('level.kozepShort') },
              { id: 'emelt', label: t('level.emeltShort') },
            ] as opt (opt.id)}
              <button
                type="button"
                class={['tier-pill', meta.draftLevel === opt.id && 'is-active']}
                aria-pressed={String(meta.draftLevel === opt.id)}
                onclick={() => selectLevel(opt.id)}
              >
                {opt.label}
              </button>
            {/each}
          </div>
        </div>

        <div class="exam-confirm-group">
          <span class="section-label">{t('examModal.countLabel')}</span>
          <div id="exam-confirm-count-bar" class="tier-bar tier-bar--counts" role="group">
            {#each [
              { val: '10', label: '10' },
              { val: '20', label: '20' },
              { val: '30', label: '30' },
              { val: '50', label: '50' },
              { val: 'all', label: t('examModal.countAll') },
              { val: 'custom', label: t('examModal.countCustom') },
            ] as opt (opt.val)}
              <button
                type="button"
                class={[
                  'tier-pill',
                  (meta.showCustomCount
                    ? opt.val === 'custom'
                    : opt.val === String(draft.questionCount)) && 'is-active',
                ]}
                aria-pressed={String(
                  meta.showCustomCount
                    ? opt.val === 'custom'
                    : opt.val === String(draft.questionCount)
                )}
                onclick={() => selectCount(opt.val)}
              >
                {opt.label}
              </button>
            {/each}
          </div>

          {#if meta.showCustomCount}
            <div id="exam-confirm-custom-count-row" class="exam-inline-input-row">
              <label
                for="exam-confirm-custom-count"
                id="exam-confirm-custom-count-label"
                class="exam-inline-label"
              >
                {t('examModal.customCountLabel')}
              </label>
              <input
                id="exam-confirm-custom-count"
                bind:this={customCountInputEl}
                type="number"
                min="1"
                max="500"
                inputmode="numeric"
                class="text-input exam-num-input"
                value={draft.questionCount === 'all'
                  ? Math.max(1, meta.availableCount)
                  : draft.questionCount}
                oninput={handleCustomCountInput}
              />
            </div>
          {/if}
        </div>

        <div class="exam-confirm-group">
          <span class="section-label">{t('questionType.label')}</span>
          <div id="exam-confirm-qtype-bar" class="tier-bar" role="group">
            {#each [
              { id: 'find', label: t('questionType.find') },
              { id: 'identify-choice', label: t('questionType.choice') },
              { id: 'identify-type', label: t('questionType.type') },
            ] as opt (opt.id)}
              <button
                type="button"
                class={['tier-pill', draft.questionType === opt.id && 'is-active']}
                aria-pressed={String(draft.questionType === opt.id)}
                onclick={() => selectQuestionType(opt.id)}
              >
                {opt.label}
              </button>
            {/each}
          </div>
        </div>

        <div class="exam-confirm-group">
          <span class="section-label section-label--indigo">{t('sidebar.examDifficultyLabel')}</span>
          <div id="exam-confirm-tier-bar" class="tier-bar tier-bar--exam" role="group">
            {#each ['easy', 'medium', 'hard'] as tierId (tierId)}
              <button
                type="button"
                class={['tier-pill', draft.examTier === tierId && 'is-active']}
                aria-pressed={String(draft.examTier === tierId)}
                onclick={() => selectTier(tierId)}
              >
                {t(`tier.${tierId}`)}
              </button>
            {/each}
          </div>
          <div id="exam-confirm-rules" class="exam-confirm-rules">{meta.rulesText}</div>
        </div>

        <div class="exam-confirm-group">
          <div class="exam-confirm-group-head">
            <span class="section-label">{t('examModal.timerLabel')}</span>
            <span id="exam-confirm-timer-budget" class="exam-timer-budget">
              {meta.timerBudgetText}
            </span>
          </div>
          <div id="exam-confirm-timer-bar" class="tier-bar" role="group">
            {#each [
              { id: 'auto', label: t('examModal.timerAuto') },
              { id: 'fixed', label: t('examModal.timerFixed') },
              { id: 'off', label: t('examModal.timerOff') },
            ] as opt (opt.id)}
              <button
                type="button"
                class={['tier-pill', draft.timerMode === opt.id && 'is-active']}
                aria-pressed={String(draft.timerMode === opt.id)}
                onclick={() => selectTimerMode(opt.id)}
              >
                {opt.label}
              </button>
            {/each}
          </div>

          {#if meta.isFixedTimer}
            <div
              id="exam-confirm-fixed-time-row"
              class="exam-inline-input-row exam-inline-input-row--timer"
            >
              <div id="exam-confirm-fixed-mins-bar" class="tier-bar tier-bar--fixed-mins" role="group">
                {#each [10, 15, 20, 30] as mins (mins)}
                  <button
                    type="button"
                    class={['tier-pill', meta.fixedMins === mins && meta.isFixedPresetActive && 'is-active']}
                    aria-pressed={String(meta.fixedMins === mins && meta.isFixedPresetActive)}
                    onclick={() => selectFixedMins(mins)}
                  >
                    {mins} p
                  </button>
                {/each}
              </div>
              <div class="exam-custom-mins-wrap">
                <label for="exam-confirm-fixed-minutes" class="exam-inline-label">
                  {t('examModal.fixedMinutesLabel')}
                </label>
                <input
                  id="exam-confirm-fixed-minutes"
                  bind:this={fixedMinsInputEl}
                  type="number"
                  min="1"
                  max="180"
                  inputmode="numeric"
                  class="text-input exam-num-input"
                  value={meta.fixedMins}
                  oninput={handleFixedMinsInput}
                />
                <span class="exam-inline-label">{t('examModal.fixedMinutesUnit')}</span>
              </div>
            </div>
          {/if}
        </div>
      </div>

      <div class="modal-footer">
        <button
          id="btn-exam-confirm-cancel"
          type="button"
          class="btn btn--secondary"
          onclick={() => onClose?.()}
        >
          {t('examModal.cancelBtn')}
        </button>
        <button
          id="btn-exam-confirm-start"
          bind:this={startBtnEl}
          type="button"
          class="btn btn--exam"
          disabled={!meta.canStart}
          onclick={handleConfirm}
        >
          {meta.startBtnLabel}
        </button>
      </div>
    </div>
  </div>
{/if}
