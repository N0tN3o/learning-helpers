import { EDUCATION_LEVELS } from '../data/educationLevels.js';
import { t } from '../i18n/index.js';
import { buildTypeSuggestions } from '../quiz/answerMatcher.js';
import {
  EXAM_TIERS,
  computeHungarianGrade,
  formatDuration,
  getEffectiveRules,
  resolveEffectiveExamCount,
  resolveExamTimeLimitSec,
} from '../quiz/difficulty.js';
import { getFilteredFeatures, isReverseMode, isSubsetFilterActive } from '../state/store.js';
import { playSound } from '../utils/audio.js';
import { setIcon } from '../utils/icons.js';
import { getCategoryColors } from '../utils/palette.js';
import { escapeHtml } from '../utils/text.js';

export function createHud({ dom, state }) {
  let toastTimer = null;
  let currentSuggestions = [];
  let activeSuggestionIdx = -1;

  function isTypeSuggestionsOpen() {
    return Boolean(
      dom.reverseSuggestions &&
        !dom.reverseSuggestions.classList.contains('is-hidden') &&
        currentSuggestions.length > 0
    );
  }

  function closeTypeSuggestions() {
    currentSuggestions = [];
    activeSuggestionIdx = -1;
    if (dom.reverseSuggestions) {
      dom.reverseSuggestions.innerHTML = '';
      dom.reverseSuggestions.style.maxHeight = '';
      dom.reverseSuggestions.classList.add('is-hidden');
    }
    if (dom.reverseAnswerInput) {
      dom.reverseAnswerInput.setAttribute('aria-expanded', 'false');
      dom.reverseAnswerInput.removeAttribute('aria-activedescendant');
    }
  }

  function clampTypeSuggestionsHeight() {
    if (!dom.reverseSuggestions || !dom.reverseAnswerInput) return;
    if (dom.reverseSuggestions.classList.contains('is-hidden')) {
      dom.reverseSuggestions.style.maxHeight = '';
      return;
    }
    const vh = (typeof window !== 'undefined' && window.visualViewport?.height) || window.innerHeight;
    const inputBottom = dom.reverseAnswerInput.getBoundingClientRect().bottom;
    const avail = Math.max(96, Math.floor(vh - inputBottom - 10));
    dom.reverseSuggestions.style.maxHeight = `${Math.min(224, avail)}px`;
  }

  function syncSpellcheckUI() {
    const pending = state.pendingSpellcheck;
    if (dom.reverseAnswerInput) {
      dom.reverseAnswerInput.classList.toggle('is-spellcheck-pending', Boolean(pending));
    }
    if (dom.reverseSpellcheckHint) {
      if (pending && pending.correctedName) {
        dom.reverseSpellcheckHint.textContent = t('prompt.spellcheckNotice', {
          name: pending.correctedName,
        });
        dom.reverseSpellcheckHint.classList.remove('is-hidden');
      } else {
        dom.reverseSpellcheckHint.textContent = '';
        dom.reverseSpellcheckHint.classList.add('is-hidden');
      }
    }
  }

  function clearTypeAssistUI() {
    closeTypeSuggestions();
    state.pendingSpellcheck = null;
    syncSpellcheckUI();
  }

  function paintActiveSuggestion() {
    if (!dom.reverseSuggestions) return;
    let activeId = null;
    dom.reverseSuggestions.querySelectorAll('.reverse-suggestion-item').forEach((el, idx) => {
      const isAct = idx === activeSuggestionIdx;
      el.classList.toggle('is-active', isAct);
      el.setAttribute('aria-selected', String(isAct));
      if (isAct) {
        activeId = el.id || null;
        if (typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ block: 'nearest' });
        }
      }
    });
    if (dom.reverseAnswerInput) {
      if (activeId) {
        dom.reverseAnswerInput.setAttribute('aria-activedescendant', activeId);
      } else {
        dom.reverseAnswerInput.removeAttribute('aria-activedescendant');
      }
    }
  }

  function renderTypeSuggestions(query) {
    if (!dom.reverseSuggestions || !dom.reverseAnswerInput) return;
    const rules = getEffectiveRules(state);
    const canSuggest =
      state.mode !== 'study' &&
      state.questionType === 'identify-type' &&
      Boolean(state.currentTarget) &&
      !state.isAdvancing &&
      (state.mode !== 'exam' || state.examStatus === 'running') &&
      (rules.typeAssistMode === 'remaining' || rules.typeAssistMode === 'all');

    if (!canSuggest) {
      closeTypeSuggestions();
      return;
    }

    const pool =
      rules.typeAssistMode === 'remaining'
        ? [state.currentTarget, ...state.queue, ...state.skippedQueue].filter(Boolean)
        : state.features;
    const matches = buildTypeSuggestions(query, pool, 6);

    if (matches.length === 0) {
      closeTypeSuggestions();
      return;
    }

    currentSuggestions = matches;
    activeSuggestionIdx = -1;
    dom.reverseSuggestions.innerHTML = matches
      .map((f, idx) => {
        const meta = rules.showContinentHint
          ? `<span class="reverse-suggestion-meta">${escapeHtml(f.continent)}</span>`
          : '';
        return `
          <li id="reverse-suggestion-${idx}" class="reverse-suggestion-item" role="option" aria-selected="false" data-suggestion-idx="${idx}" data-suggestion-name="${escapeHtml(f.name)}">
            <span class="truncate">${escapeHtml(f.name)}</span>
            ${meta}
          </li>
        `;
      })
      .join('');
    dom.reverseSuggestions.classList.remove('is-hidden');
    dom.reverseAnswerInput.setAttribute('aria-expanded', 'true');
    clampTypeSuggestionsHeight();
  }

  function moveSuggestionSelection(delta) {
    if (!isTypeSuggestionsOpen()) {
      if (dom.reverseAnswerInput && dom.reverseAnswerInput.value.trim()) {
        renderTypeSuggestions(dom.reverseAnswerInput.value);
      }
      if (!isTypeSuggestionsOpen()) return false;
    }
    const len = currentSuggestions.length;
    if (len === 0) return false;
    if (activeSuggestionIdx < 0) {
      activeSuggestionIdx = delta >= 0 ? 0 : len - 1;
    } else {
      activeSuggestionIdx = (activeSuggestionIdx + delta + len) % len;
    }
    paintActiveSuggestion();
    return true;
  }

  function applySuggestionByName(name) {
    if (!dom.reverseAnswerInput || !name) return false;
    dom.reverseAnswerInput.value = name;
    state.pendingSpellcheck = null;
    syncSpellcheckUI();
    closeTypeSuggestions();
    dom.reverseAnswerInput.focus();
    const len = name.length;
    if (typeof dom.reverseAnswerInput.setSelectionRange === 'function') {
      dom.reverseAnswerInput.setSelectionRange(len, len);
    }
    return true;
  }

  function applyActiveSuggestion(fallbackFirst = false) {
    if (!isTypeSuggestionsOpen()) return false;
    const idx =
      activeSuggestionIdx >= 0 ? activeSuggestionIdx : fallbackFirst ? 0 : -1;
    if (idx < 0 || idx >= currentSuggestions.length) return false;
    return applySuggestionByName(currentSuggestions[idx].name);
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

  function isOpacityPopoverOpen() {
    return Boolean(dom.opacityControl && dom.opacityControl.classList.contains('is-open'));
  }

  function closeOpacityPopover() {
    if (dom.opacityControl) {
      dom.opacityControl.classList.remove('is-open');
    }
    if (dom.btnToggleOpacity) {
      dom.btnToggleOpacity.classList.remove('is-active');
      dom.btnToggleOpacity.setAttribute('aria-expanded', 'false');
    }
  }

  function toggleOpacityPopover() {
    if (!dom.opacityControl || !dom.btnToggleOpacity) return;
    if (isOpacityPopoverOpen()) {
      closeOpacityPopover();
      return;
    }
    closeSkippedPopover();
    closeGiveUpPopover();
    dom.opacityControl.classList.add('is-open');
    dom.btnToggleOpacity.classList.add('is-active');
    dom.btnToggleOpacity.setAttribute('aria-expanded', 'true');
  }

  function isSkippedPopoverOpen() {
    return Boolean(dom.skippedPopover && !dom.skippedPopover.classList.contains('is-hidden'));
  }

  function closeSkippedPopover() {
    if (dom.skippedPopover) {
      dom.skippedPopover.innerHTML = '';
      dom.skippedPopover.style.top = '';
      dom.skippedPopover.style.transform = '';
      dom.skippedPopover.style.maxHeight = '';
      dom.skippedPopover.classList.add('is-hidden');
    }
    if (dom.btnRevisitSkipped) {
      dom.btnRevisitSkipped.setAttribute('aria-expanded', 'false');
    }
  }

  function openSkippedPopover() {
    if (!dom.skippedPopover || !dom.btnRevisitSkipped) return;
    closeGiveUpPopover();
    closeOpacityPopover();
    const isExamActive = state.mode === 'exam' && state.examStatus === 'running';
    if (
      (state.mode !== 'practice' && !isExamActive) ||
      isReverseMode(state) ||
      state.skippedQueue.length === 0 ||
      state.isAdvancing
    ) {
      closeSkippedPopover();
      return;
    }

    const rules = getEffectiveRules(state);
    const itemsHtml = state.skippedQueue
      .slice()
      .reverse()
      .map((f) => {
        let metaText = '';
        if (rules.showContinentHint) {
          metaText = f.continent;
        } else if (rules.showCategoryBadge) {
          metaText = state.pack.categories[f.cat]?.short || '';
        }
        const metaHtml = metaText
          ? `<span class="skipped-popover-meta">${escapeHtml(metaText)}</span>`
          : '';
        return `
          <button type="button" class="skipped-popover-item" role="menuitem" data-revisit-id="${escapeHtml(f.id)}">
            <span class="truncate">${escapeHtml(f.name)}</span>
            ${metaHtml}
          </button>
        `;
      })
      .join('');

    dom.skippedPopover.innerHTML = `
      <div class="skipped-popover-header">${escapeHtml(t('prompt.revisitPopoverHeader'))}</div>
      ${itemsHtml}
    `;
    dom.skippedPopover.classList.remove('is-hidden');
    positionPopover(dom.skippedPopover, dom.btnRevisitSkipped);
    dom.btnRevisitSkipped.setAttribute('aria-expanded', 'true');
  }

  function toggleSkippedPopover() {
    if (isSkippedPopoverOpen()) {
      closeSkippedPopover();
    } else {
      openSkippedPopover();
    }
  }

  function isGiveUpPopoverOpen() {
    return Boolean(dom.giveUpPopover && !dom.giveUpPopover.classList.contains('is-hidden'));
  }

  function closeGiveUpPopover() {
    if (dom.giveUpPopover) {
      dom.giveUpPopover.innerHTML = '';
      dom.giveUpPopover.style.top = '';
      dom.giveUpPopover.style.transform = '';
      dom.giveUpPopover.style.maxHeight = '';
      dom.giveUpPopover.classList.add('is-hidden');
    }
    if (dom.btnGiveUpItem) {
      dom.btnGiveUpItem.setAttribute('aria-expanded', 'false');
    }
  }

  function openGiveUpPopover() {
    if (!dom.giveUpPopover || !dom.btnGiveUpItem) return;
    closeSkippedPopover();
    closeOpacityPopover();
    const isExamActive = state.mode === 'exam' && state.examStatus === 'running';
    if (
      (state.mode !== 'practice' && !isExamActive) ||
      !state.currentTarget ||
      state.queue.length > 0 ||
      state.skippedQueue.length === 0 ||
      state.isAdvancing
    ) {
      closeGiveUpPopover();
      return;
    }

    const isExam = state.mode === 'exam';
    const remainingCount = state.skippedQueue.length + 1;
    const headerText = isExam ? t('giveUp.popoverHeaderExam') : t('giveUp.popoverHeader');
    const oneText = isExam ? t('giveUp.onlyThisExam') : t('giveUp.onlyThisPractice');
    const allText = isExam
      ? t('giveUp.allRemainingExam', { count: remainingCount })
      : t('giveUp.allRemainingPractice', { count: remainingCount });

    dom.giveUpPopover.innerHTML = `
      <div class="skipped-popover-header">${escapeHtml(headerText)}</div>
      <button type="button" class="skipped-popover-item" role="menuitem" data-give-up-action="one">
        <span class="truncate">${escapeHtml(oneText)}</span>
      </button>
      <button type="button" class="skipped-popover-item give-up-popover-item--danger" role="menuitem" data-give-up-action="all">
        <span class="truncate">${escapeHtml(allText)}</span>
      </button>
    `;
    dom.giveUpPopover.classList.remove('is-hidden');
    positionPopover(dom.giveUpPopover, dom.btnGiveUpItem);
    dom.btnGiveUpItem.setAttribute('aria-expanded', 'true');
  }

  function toggleGiveUpPopover() {
    if (isGiveUpPopoverOpen()) {
      closeGiveUpPopover();
    } else {
      openGiveUpPopover();
    }
  }

  function canHover() {
    return (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(hover: hover)').matches
    );
  }

  function getCategoryLabel(feature) {
    const pack = state.pack;
    if (feature.subcat && pack.subcategories?.[feature.subcat]) {
      return pack.subcategories[feature.subcat].label;
    }
    return pack.categories[feature.cat].label;
  }

  function computeAccuracy() {
    if (state.mode === 'exam') {
      const answered = state.foundIds.size + state.examWrongIds.size + state.skippedIds.size;
      if (answered === 0) return 100;
      return Math.round((state.foundIds.size / answered) * 100);
    }
    const denom = state.totalClicks + state.skippedIds.size;
    if (denom === 0) return 100;
    return Math.round((state.correctClicks / denom) * 100);
  }

  function renderCategoryLegendSwatch(cat, colors) {
    if (cat.geometry === 'point') {
      if (cat.markerShape === 'circle') {
        return `<span class="legend-circle-swatch" style="background:${colors.color}"></span>`;
      }
      return `
        <svg class="legend-volcano-icon" style="color:${colors.color}" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <polygon points="8,1.5 15,14 1,14" stroke="#ffffff" stroke-width="1.2" />
          <circle cx="8" cy="10.2" r="1.6" fill="#1e293b" />
        </svg>
      `;
    }

    if (cat.geometry === 'line') {
      return `
        <svg class="legend-line-swatch" style="color:${colors.color}" viewBox="0 0 20 12" fill="none" aria-hidden="true">
          <path d="M1.5 9.5 C6 9.5, 6 2.5, 10.5 2.5 C15 2.5, 14.5 9.5, 18.5 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
        </svg>
      `;
    }

    if (cat.pattern === 'hatch') {
      return `<span class="legend-swatch legend-swatch--hatch" style="background:repeating-linear-gradient(45deg,${colors.color}6b,${colors.color}6b 2px,${colors.color}1f 2px,${colors.color}1f 4px);border-color:${colors.stroke}99"></span>`;
    }

    return `<span class="legend-swatch" style="background:${colors.color}6b;border-color:${colors.stroke}b3"></span>`;
  }

  function renderLegend() {
    const pack = state.pack;
    if (!dom.legendList) return;

    const rules = getEffectiveRules(state);
    const reverse = isReverseMode(state);
    const catHtml = rules.uniformColor
      ? `
          <div class="legend-item">
            <span class="legend-swatch legend-swatch--monochrome"></span>
            <span>${escapeHtml(t('legend.monochrome'))}</span>
          </div>
        `
      : pack.categoryOrder
          .map((cid) => {
            const cat = pack.categories[cid];
            const colors = getCategoryColors(pack, cid, null, {
              colorblindMode: state.colorblindMode,
              theme: state.theme,
            });
            return `
              <div class="legend-item">
                ${renderCategoryLegendSwatch(cat, colors)}
                <span>${escapeHtml(cat.label)}</span>
              </div>
            `;
          })
          .join('');

    const targetLegendItem = reverse
      ? `
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--target"></span>
          <span class="legend-label--target">${escapeHtml(t('legend.target'))}</span>
        </div>
      `
      : '';

    let statusHtml = '';
    if (state.mode === 'practice') {
      const hintItem = reverse
        ? ''
        : `
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--hint"></span>
          <span class="legend-label--hint">${escapeHtml(t('legend.hint'))}</span>
        </div>
      `;
      const showSkippedLegend =
        !state.currentTarget && !state.skippedReviewGate && state.skippedIds.size > 0;
      const skippedItem = showSkippedLegend
        ? `
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--skipped"></span>
          <span class="legend-label--skipped">${escapeHtml(t('legend.skipped'))}</span>
        </div>
      `
        : '';
      statusHtml = `
        <span class="legend-divider" aria-hidden="true">|</span>
        ${targetLegendItem}
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--found"></span>
          <span class="legend-label--found">${escapeHtml(t('legend.found'))}</span>
        </div>
        ${skippedItem}
        ${hintItem}
      `;
    } else if (state.mode === 'exam') {
      const showExamSkippedLegend = state.examStatus === 'finished' && state.skippedIds.size > 0;
      const examSkippedItem = showExamSkippedLegend
        ? `
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--skipped"></span>
          <span class="legend-label--skipped">${escapeHtml(t('legend.skipped'))}</span>
        </div>
      `
        : '';
      statusHtml = `
        <span class="legend-divider" aria-hidden="true">|</span>
        ${targetLegendItem}
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--found"></span>
          <span class="legend-label--found">${escapeHtml(t('legend.found'))}</span>
        </div>
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--missed"></span>
          <span class="legend-label--missed">${escapeHtml(t('legend.missed'))}</span>
        </div>
        ${examSkippedItem}
      `;
    }

    dom.legendList.innerHTML = `${catHtml}${statusHtml}`;
  }

  function renderZoomPills() {
    if (!dom.zoomPillsBar) return;
    const views = Array.isArray(state.pack.regionViews) ? state.pack.regionViews : [];
    dom.zoomPillsBar.innerHTML = views
      .map((v, idx) => {
        const active = idx === 0;
        return `<button type="button" data-region="${escapeHtml(v.id)}" class="zoom-pill${active ? ' is-active' : ''}" aria-pressed="${String(active)}">${escapeHtml(v.label)}</button>`;
      })
      .join('');
  }

  function renderPackHeaderAndLegend() {
    const pack = state.pack;
    document.title = `${pack.title} | ${pack.subtitle}`;
    if (dom.brandTitle) dom.brandTitle.textContent = pack.title;
    if (dom.brandSubtitle) dom.brandSubtitle.textContent = pack.subtitle;
    if (dom.sidebarBrandTitle) dom.sidebarBrandTitle.textContent = pack.title;
    renderLegend();
    renderZoomPills();
  }

  function renderPromptShapeIcon(feature, cat, colors) {
    if (feature.type === 'point') {
      if (cat.markerShape === 'circle') {
        return `<svg style="color:${colors.color}" viewBox="0 0 16 16" fill="currentColor"><circle cx="8" cy="8" r="6" stroke="#ffffff" stroke-width="1.5" /><circle cx="8" cy="8" r="2" fill="#ffffff" /></svg>`;
      }
      return `<svg style="color:${colors.color}" viewBox="0 0 16 16" fill="currentColor"><polygon points="8,1.5 15,14 1,14" stroke="#ffffff" stroke-width="1.2" /></svg>`;
    }

    if (feature.type === 'line') {
      return `<svg style="color:${colors.color}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 17c4 0 4-10 9-10s5 10 9 5" /></svg>`;
    }

    return `<svg style="color:${colors.color}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" /></svg>`;
  }

  function getActiveScopeLabel() {
    if (state.mode === 'practice' && state.practiceSubsetIds) {
      if (state.skippedSubsetMode) {
        return t('scope.practiceSkipped', { count: state.practiceSubsetIds.size });
      }
      return state.weakSubsetMode
        ? t('scope.weakSpots', { count: state.practiceSubsetIds.size })
        : t('scope.practiceMissed', { count: state.practiceSubsetIds.size });
    }
    const parts = [];
    if (state.mode === 'exam' && state.examActivePresetLabel) {
      parts.push(state.examActivePresetLabel);
    }
    if (state.mode === 'exam' && state.selectedLevel && state.selectedLevel !== 'all') {
      const levelMeta = EDUCATION_LEVELS[state.selectedLevel];
      if (levelMeta) parts.push(t(levelMeta.shortKey));
    }
    if (state.activeDeck) {
      parts.push(t('scope.deck', { name: state.activeDeck.name }));
    }
    if (state.selectedCat !== 'all') {
      const cat = state.pack.categories[state.selectedCat];
      if (cat) parts.push(cat.short || cat.label);
    }
    if (state.selectedContinent !== 'all') {
      parts.push(state.selectedContinent);
    }
    return parts.join(' • ');
  }

  function updateTimerDisplay() {
    if (!dom.statTimerPill || !dom.statTimer) return;
    const activeTimer =
      state.mode === 'exam' &&
      (state.examStatus === 'running' || state.examStatus === 'finished');

    dom.statTimerPill.classList.remove('is-hidden');
    dom.statTimerPill.classList.toggle('is-inactive', !activeTimer);
    if (!activeTimer) {
      dom.statTimer.textContent = '--:--';
      dom.statTimerPill.classList.remove('is-danger', 'is-warn');
      return;
    }

    const isCountdown = state.examTimeLimitSec > 0;
    const displaySec = isCountdown ? state.examRemainingSec : state.examElapsedSec;
    dom.statTimer.textContent = formatDuration(displaySec);

    const isRunning = state.examStatus === 'running';
    const isDanger = isRunning && isCountdown && state.examRemainingSec <= 15;
    const isWarn =
      isRunning &&
      isCountdown &&
      !isDanger &&
      state.examRemainingSec <= Math.max(20, Math.round(state.examTimeLimitSec * 0.2));

    dom.statTimerPill.classList.toggle('is-danger', isDanger);
    dom.statTimerPill.classList.toggle('is-warn', isWarn);
  }

  function getQuestionTypeLabel(qt) {
    if (qt === 'identify-choice') return t('questionType.choice');
    if (qt === 'identify-type') return t('questionType.type');
    return t('questionType.find');
  }

  function getTypeAssistRuleLabel(assistMode) {
    if (assistMode === 'remaining') return t('exam.ruleSuggestRemaining');
    if (assistMode === 'all') return t('exam.ruleSuggestAll');
    return t('exam.ruleSpellcheckOnly');
  }

  function buildExamSetupRulesText(poolCount) {
    const tier = EXAM_TIERS[state.examTier] || EXAM_TIERS.medium;
    const effectiveCount = resolveEffectiveExamCount(poolCount, state.examQuestionCount);
    const items = [
      getQuestionTypeLabel(state.questionType),
      tier.uniformColor ? t('exam.ruleMonochrome') : t('exam.ruleColored'),
      tier.showBorders ? t('exam.ruleBorders') : t('exam.ruleNoBorders'),
      t('exam.ruleOneTry'),
    ];
    if (state.questionType === 'identify-type') {
      items.push(getTypeAssistRuleLabel(tier.typeAssistMode));
    }
    const limit = resolveExamTimeLimitSec({
      itemCount: effectiveCount,
      tierId: state.examTier,
      timerMode: state.examTimerMode,
      timerEnabled: state.examTimerEnabled,
      fixedTimeSec: state.examFixedTimeSec,
    });
    if (limit > 0 && state.examTimerMode === 'fixed') {
      items.push(t('exam.ruleFixedTime', { total: formatDuration(limit) }));
    } else if (limit > 0) {
      items.push(formatDuration(limit));
    } else {
      items.push(t('exam.ruleUntimed'));
    }
    return items.join(' • ');
  }

  function updateHUD() {
    const pack = state.pack;
    const rules = getEffectiveRules(state);
    const filteredCount = getFilteredFeatures(state).length;
    const isExam = state.mode === 'exam';
    const isExamIdle = isExam && state.examStatus === 'idle';
    const isExamRunning = isExam && state.examStatus === 'running';
    const isExamFinished = isExam && state.examStatus === 'finished';

    const isStudy = state.mode === 'study';
    const total = isExamIdle
      ? filteredCount
      : isStudy && state.roundPool.length === 0
        ? filteredCount
        : state.roundPool.length;
    const found = state.foundIds.size;
    const wrongCount = isExam ? state.examWrongIds.size : 0;
    const abandonedCount = state.skippedIds.size;
    const resolved = isExam ? found + wrongCount + abandonedCount : found + abandonedCount;
    const remaining = Math.max(0, total - resolved);
    const acc = computeAccuracy();
    const pct = total === 0 ? 0 : Math.round((resolved / total) * 100);

    dom.statScore.textContent = `${found} / ${total}`;
    dom.statRemaining.textContent = remaining;
    dom.statAccuracy.textContent = `${acc}%`;
    dom.statStreak.textContent = state.streak;

    const showBarProgress = !isStudy && !isExamIdle && total > 0;
    if (showBarProgress) {
      const activeIsDeferred = Boolean(
        state.currentTarget &&
          state.everSkippedIds.has(state.currentTarget.id) &&
          !state.foundIds.has(state.currentTarget.id) &&
          !state.examWrongIds.has(state.currentTarget.id) &&
          !state.skippedIds.has(state.currentTarget.id)
      );
      const deferredCount = state.skippedQueue.length + (activeIsDeferred ? 1 : 0);
      const toPct = (n) => `${((n / total) * 100).toFixed(2)}%`;

      if (dom.progressFillSolved) dom.progressFillSolved.style.width = toPct(found);
      if (dom.progressFillWrong) dom.progressFillWrong.style.width = toPct(wrongCount);
      if (dom.progressFillAbandoned) dom.progressFillAbandoned.style.width = toPct(abandonedCount);
      if (dom.progressFillDeferred) dom.progressFillDeferred.style.width = toPct(deferredCount);
      dom.progressTrack.setAttribute('aria-valuenow', String(pct));

      const parts = [t('progress.solved', { count: found })];
      if (wrongCount > 0) parts.push(t('progress.wrong', { count: wrongCount }));
      if (deferredCount > 0) parts.push(t('progress.deferred', { count: deferredCount }));
      if (abandonedCount > 0) parts.push(t('progress.abandoned', { count: abandonedCount }));
      const summaryText = parts.join(' • ');
      dom.progressTrack.title = summaryText;
      dom.progressTrack.setAttribute('aria-valuetext', summaryText);
    } else {
      if (dom.progressFillSolved) dom.progressFillSolved.style.width = '0%';
      if (dom.progressFillWrong) dom.progressFillWrong.style.width = '0%';
      if (dom.progressFillAbandoned) dom.progressFillAbandoned.style.width = '0%';
      if (dom.progressFillDeferred) dom.progressFillDeferred.style.width = '0%';
      dom.progressTrack.setAttribute('aria-valuenow', '0');
      dom.progressTrack.removeAttribute('aria-valuetext');
      dom.progressTrack.title = '';
    }
    dom.filteredCountBadge.textContent = t('sidebar.filteredCount', { count: filteredCount });

    if (dom.lifetimeRounds) {
      dom.lifetimeRounds.textContent = state.lifetime.completedRounds;
    }
    if (dom.lifetimeBestStreak) {
      dom.lifetimeBestStreak.textContent = state.lifetime.bestStreak;
    }
    if (dom.lifetimeBestAccuracy) {
      dom.lifetimeBestAccuracy.textContent = `${state.lifetime.bestAccuracy}%`;
    }
    if (dom.lifetimeExamRow) {
      const hasExams = state.lifetime.completedExams > 0;
      dom.lifetimeExamRow.classList.toggle('is-hidden', !hasExams);
      if (hasExams) {
        dom.lifetimeExams.textContent = state.lifetime.completedExams;
        const g = state.lifetime.bestExamGrade;
        dom.lifetimeBestGrade.textContent = g > 0 ? `${g} (${t(`grade.grade${g}`)})` : '-';
      }
    }

    updateTimerDisplay();

    if (state.mode === 'study') {
      clearTypeAssistUI();
      closeSkippedPopover();
      closeGiveUpPopover();
      return;
    }

    // Exam idle banner
    if (isExamIdle) {
      closeSkippedPopover();
      closeGiveUpPopover();
      dom.examSetupBanner.classList.remove('is-hidden');
      dom.promptBanner.classList.add('is-hidden');
      dom.reverseAnswerArea.classList.add('is-hidden');
      dom.reverseChoices.classList.add('is-hidden');
      dom.reverseTypeForm.classList.add('is-hidden');
      dom.reverseAnswerInput.value = '';
      delete dom.reverseAnswerInput.dataset.questionSeq;
      clearTypeAssistUI();
      dom.examSetupTitle.textContent = t('exam.setupPrefix', {
        tier: t(`tier.${state.examTier}`),
      });
      const effectiveExamCount = resolveEffectiveExamCount(filteredCount, state.examQuestionCount);
      const countDisplay =
        effectiveExamCount > 0 && effectiveExamCount < filteredCount
          ? `${effectiveExamCount} / ${filteredCount}`
          : filteredCount;
      dom.examSetupMeta.textContent =
        filteredCount > 0
          ? t('exam.setupSummary', {
              count: countDisplay,
              rules: buildExamSetupRulesText(filteredCount),
            })
          : t('exam.setupEmpty');
      dom.btnStartExam.disabled = filteredCount === 0;
      return;
    }

    dom.examSetupBanner.classList.add('is-hidden');
    dom.promptBanner.classList.remove('is-hidden');
    dom.promptBanner.classList.toggle('prompt-banner--exam', isExam);

    // Inline Skipped-Review Gate (when all unseen items are done and deferred items remain)
    const showSkippedGate =
      state.skippedReviewGate &&
      !isExamFinished &&
      (!isExam || isExamRunning) &&
      state.skippedQueue.length > 0;
    if (showSkippedGate) {
      closeSkippedPopover();
      closeGiveUpPopover();
      clearTypeAssistUI();
      if (dom.promptTopRow) dom.promptTopRow.classList.add('is-hidden');
      dom.reverseAnswerArea.classList.add('is-hidden');
      dom.reverseChoices.classList.add('is-hidden');
      dom.reverseTypeForm.classList.add('is-hidden');
      dom.reverseAnswerInput.value = '';
      delete dom.reverseAnswerInput.dataset.questionSeq;

      const count = state.skippedQueue.length;
      if (dom.skippedGateBanner) dom.skippedGateBanner.classList.remove('is-hidden');
      if (dom.skippedGateTitle) {
        dom.skippedGateTitle.textContent = isExam
          ? t('gate.examTitle', { count })
          : t('gate.practiceTitle', { count });
      }
      if (dom.skippedGateSub) {
        dom.skippedGateSub.textContent = isExam ? t('gate.examSub') : t('gate.practiceSub');
      }
      if (dom.gateTryLabel) {
        dom.gateTryLabel.textContent = isExam ? t('gate.examTryBtn') : t('gate.practiceTryBtn');
      }
      if (dom.btnGateTry) {
        dom.btnGateTry.classList.toggle('btn--exam', isExam);
        dom.btnGateTry.classList.toggle('btn--primary', !isExam);
      }
      if (dom.gateGiveUpLabel) {
        dom.gateGiveUpLabel.textContent = isExam
          ? t('gate.examGiveUpBtn')
          : t('gate.practiceGiveUpBtn');
      }
      if (dom.btnGateAbort) {
        dom.btnGateAbort.classList.toggle('is-hidden', !isExamRunning);
      }
      return;
    }

    if (dom.promptTopRow) dom.promptTopRow.classList.remove('is-hidden');
    if (dom.skippedGateBanner) dom.skippedGateBanner.classList.add('is-hidden');

    // Tier chip
    if (isExam) {
      dom.promptTierChip.textContent = t(`tier.${state.examTier}`);
      dom.promptTierChip.className = 'tier-chip';
      dom.promptTierChip.classList.remove('is-hidden');
    } else if (state.practiceTier !== 'easy') {
      dom.promptTierChip.textContent = t(`tier.${state.practiceTier}`);
      dom.promptTierChip.className = 'tier-chip tier-chip--practice';
      dom.promptTierChip.classList.remove('is-hidden');
    } else {
      dom.promptTierChip.classList.add('is-hidden');
    }

    // Scope chip
    const scopeLabel = getActiveScopeLabel();
    if (scopeLabel) {
      dom.promptScopeChip.textContent = scopeLabel;
      dom.promptScopeChip.title = scopeLabel;
      dom.promptScopeChip.classList.remove('is-hidden');
    } else {
      dom.promptScopeChip.classList.add('is-hidden');
    }

    const hasTarget = Boolean(state.currentTarget);
    const reverse = isReverseMode(state);
    const skipSessionActive = rules.allowSkip && hasTarget && (!isExam || isExamRunning);

    if (dom.promptSkippedChip) {
      const showSkippedChip =
        skipSessionActive && state.everSkippedIds.has(state.currentTarget.id);
      if (showSkippedChip) {
        const isReviewPhase = state.queue.length === 0;
        dom.promptSkippedChip.className = isReviewPhase
          ? 'skipped-chip skipped-chip--review'
          : 'skipped-chip';
        if (isReviewPhase) {
          dom.promptSkippedChip.textContent =
            state.skippedQueue.length === 0
              ? t('prompt.skippedLastChip')
              : t('prompt.skippedReviewChip', { count: state.skippedQueue.length + 1 });
        } else {
          dom.promptSkippedChip.textContent = t('prompt.skippedChip');
        }
        dom.promptSkippedChip.classList.remove('is-hidden');
      } else {
        dom.promptSkippedChip.classList.add('is-hidden');
      }
    }

    if (dom.promptKicker) {
      dom.promptKicker.classList.toggle('is-hidden', isExamFinished || !hasTarget);
      dom.promptKicker.textContent = reverse ? t('prompt.identifyLabel') : t('prompt.findLabel');
    }

    if (dom.btnFocusTarget) {
      const showFocus = reverse && hasTarget && !isExamFinished;
      dom.btnFocusTarget.classList.toggle('is-hidden', !showFocus);
      dom.btnFocusTarget.disabled = !showFocus;
    }

    dom.btnShowHint.classList.toggle('is-hidden', !rules.allowHint);
    dom.btnShowHint.disabled = !hasTarget || !rules.allowHint || state.isAdvancing;

    const showRevisitSkipped = skipSessionActive && state.skippedQueue.length > 0;
    if (dom.btnRevisitSkipped) {
      dom.btnRevisitSkipped.classList.toggle('is-hidden', !showRevisitSkipped);
      dom.btnRevisitSkipped.disabled = !showRevisitSkipped || state.isAdvancing;
      dom.btnRevisitSkipped.setAttribute('aria-haspopup', !reverse ? 'menu' : 'false');
      dom.btnRevisitSkipped.title = reverse
        ? t('prompt.revisitTooltipReverse')
        : t('prompt.revisitTooltipFind');
    }
    if (dom.revisitSkippedLabel) {
      dom.revisitSkippedLabel.textContent = t('prompt.revisitSkippedBtn', {
        count: state.skippedQueue.length,
      });
    }
    if (!showRevisitSkipped || state.isAdvancing || reverse) {
      closeSkippedPopover();
    }

    const canDefer = state.queue.length > 0 || state.skippedQueue.length > 0;
    dom.btnSkipItem.classList.toggle('is-hidden', !skipSessionActive);
    dom.btnSkipItem.disabled = !skipSessionActive || !canDefer || state.isAdvancing;
    dom.btnSkipItem.title = canDefer
      ? t('prompt.deferBtnTitle')
      : t('prompt.deferLastDisabledTitle');

    const showGiveUp =
      skipSessionActive &&
      (state.everSkippedIds.has(state.currentTarget.id) ||
        (state.queue.length === 0 && state.skippedQueue.length === 0));
    const hasMultipleRemainingSkipped = state.queue.length === 0 && state.skippedQueue.length > 0;
    if (dom.btnGiveUpItem) {
      dom.btnGiveUpItem.classList.toggle('is-hidden', !showGiveUp);
      dom.btnGiveUpItem.disabled = !showGiveUp || state.isAdvancing;
      dom.btnGiveUpItem.setAttribute('aria-haspopup', hasMultipleRemainingSkipped ? 'menu' : 'false');
      dom.btnGiveUpItem.title = isExam
        ? t('prompt.giveUpExamTitle')
        : t('prompt.giveUpPracticeTitle');
    }
    if (dom.giveUpLabel) {
      dom.giveUpLabel.textContent = isExam
        ? t('prompt.giveUpExamBtn')
        : t('prompt.giveUpPracticeBtn');
    }
    if (!showGiveUp || !hasMultipleRemainingSkipped || state.isAdvancing) {
      closeGiveUpPopover();
    }

    const isFinishingFinalExamItem =
      isExamRunning &&
      state.isAdvancing &&
      state.queue.length === 0 &&
      state.skippedQueue.length === 0;
    dom.btnAbortExam.classList.toggle('is-hidden', !isExamRunning || isFinishingFinalExamItem);
    dom.btnAbortExam.disabled = isFinishingFinalExamItem;
    dom.btnNewExam.classList.toggle('is-hidden', !isExamFinished);

    const practiceFinished =
      state.mode === 'practice' && total > 0 && !hasTarget && !state.skippedReviewGate;
    dom.btnReopenSummary.classList.toggle('is-hidden', !(practiceFinished || isExamFinished));
    dom.btnClearFilters.classList.toggle(
      'is-hidden',
      !(state.mode === 'practice' && total === 0 && isSubsetFilterActive(state))
    );

    if (isExamFinished) {
      const finalPct = total > 0 ? Math.round((found / total) * 100) : 0;
      const gradeInfo = computeHungarianGrade(finalPct);
      dom.promptTargetName.classList.remove('is-hidden');
      dom.promptTargetName.textContent = t('exam.finishedTitle', {
        grade: gradeInfo.grade,
        gradeLabel: t(`grade.${gradeInfo.key}`),
      });
      dom.reverseAnswerArea.classList.add('is-hidden');
      dom.reverseChoices.classList.add('is-hidden');
      dom.reverseTypeForm.classList.add('is-hidden');
      dom.reverseAnswerInput.value = '';
      delete dom.reverseAnswerInput.dataset.questionSeq;
      clearTypeAssistUI();
      dom.promptCatBadge.classList.add('is-hidden');
      dom.promptContinentBadge.classList.add('is-hidden');
      dom.promptShapeIcon.classList.add('is-hidden');
      dom.promptShapeIcon.innerHTML = '';
      return;
    }

    if (!state.currentTarget) {
      dom.promptTargetName.classList.remove('is-hidden');
      dom.promptTargetName.textContent =
        total === 0 ? t('prompt.noMatch') : t('prompt.roundComplete');
      dom.reverseAnswerArea.classList.add('is-hidden');
      dom.reverseChoices.classList.add('is-hidden');
      dom.reverseTypeForm.classList.add('is-hidden');
      dom.reverseAnswerInput.value = '';
      delete dom.reverseAnswerInput.dataset.questionSeq;
      clearTypeAssistUI();
      dom.promptCatBadge.classList.add('is-hidden');
      dom.promptContinentBadge.classList.add('is-hidden');
      dom.promptShapeIcon.classList.add('is-hidden');
      dom.promptShapeIcon.innerHTML = '';
      return;
    }

    const target = state.currentTarget;
    const cat = pack.categories[target.cat];
    const colors = getCategoryColors(pack, target.cat, target.subcat, {
      colorblindMode: state.colorblindMode,
      theme: state.theme,
    });

    if (rules.showCategoryBadge) {
      dom.promptCatBadge.textContent = getCategoryLabel(target);
      dom.promptCatBadge.className = `badge ${cat.badgeClass}`;
      dom.promptCatBadge.classList.remove('is-hidden');
      dom.promptShapeIcon.innerHTML = renderPromptShapeIcon(target, cat, colors);
      dom.promptShapeIcon.classList.remove('is-hidden');
    } else {
      dom.promptCatBadge.classList.add('is-hidden');
      dom.promptShapeIcon.innerHTML = '';
      dom.promptShapeIcon.classList.add('is-hidden');
    }

    if (rules.showContinentHint) {
      dom.promptContinentBadge.textContent = target.continent;
      dom.promptContinentBadge.classList.remove('is-hidden');
    } else {
      dom.promptContinentBadge.classList.add('is-hidden');
    }

    if (reverse) {
      dom.promptTargetName.classList.add('is-hidden');
      dom.reverseAnswerArea.classList.remove('is-hidden');

      if (state.questionType === 'identify-choice') {
        dom.reverseChoices.classList.remove('is-hidden');
        dom.reverseTypeForm.classList.add('is-hidden');
        dom.reverseAnswerInput.value = '';
        delete dom.reverseAnswerInput.dataset.questionSeq;
        clearTypeAssistUI();
        dom.reverseChoices.innerHTML = state.currentChoices
          .map((choice, idx) => {
            const eliminated = state.eliminatedChoiceIds.has(choice.id);
            const isSolvedChoice =
              state.isAdvancing && choice.id === target.id && state.foundIds.has(target.id);
            const classes = `choice-btn${eliminated ? ' is-eliminated' : ''}${
              isSolvedChoice ? ' is-correct-choice' : ''
            }`;
            const disabledAttr = eliminated || state.isAdvancing ? ' disabled' : '';
            return `
              <button type="button" class="${classes}" data-choice-id="${escapeHtml(choice.id)}" title="${escapeHtml(choice.name)}"${disabledAttr}>
                <span class="choice-num">${idx + 1}</span>
                <span class="choice-label">${escapeHtml(choice.name)}</span>
              </button>
            `;
          })
          .join('');
      } else {
        const wasHidden = dom.reverseTypeForm.classList.contains('is-hidden');
        dom.reverseChoices.classList.add('is-hidden');
        dom.reverseTypeForm.classList.remove('is-hidden');
        dom.reverseAnswerInput.placeholder =
          rules.typeAssistMode === 'spellcheck'
            ? t('prompt.typePlaceholderSpellcheck')
            : t('prompt.typePlaceholder');
        const seqKey = String(state.questionSeq);
        const questionChanged = dom.reverseAnswerInput.dataset.questionSeq !== seqKey;
        if (questionChanged) {
          dom.reverseAnswerInput.value = '';
          dom.reverseAnswerInput.dataset.questionSeq = seqKey;
          closeTypeSuggestions();
        }
        if (state.isAdvancing || rules.typeAssistMode === 'spellcheck') {
          closeTypeSuggestions();
        }
        syncSpellcheckUI();
        dom.reverseAnswerInput.disabled = state.isAdvancing;
        dom.btnReverseSubmit.disabled = state.isAdvancing;

        const anyModalOpen =
          isSummaryModalOpen() ||
          isShortcutsModalOpen() ||
          (dom.examConfirmModal && !dom.examConfirmModal.classList.contains('is-hidden')) ||
          (dom.deckBuilderModal && !dom.deckBuilderModal.classList.contains('is-hidden'));
        if ((questionChanged || wasHidden) && !state.isAdvancing && canHover() && !anyModalOpen) {
          dom.reverseAnswerInput.focus();
        }
      }
    } else {
      dom.promptTargetName.classList.remove('is-hidden');
      dom.promptTargetName.textContent = target.name;
      dom.reverseAnswerArea.classList.add('is-hidden');
      dom.reverseChoices.classList.add('is-hidden');
      dom.reverseTypeForm.classList.add('is-hidden');
      dom.reverseAnswerInput.value = '';
      delete dom.reverseAnswerInput.dataset.questionSeq;
      clearTypeAssistUI();
    }
  }

  function showStudyDetail(feature) {
    if (!feature || !dom.studyDetailCard) return;
    const cat = state.pack.categories[feature.cat];
    dom.studyDetailCat.textContent = getCategoryLabel(feature);
    dom.studyDetailCat.className = `badge ${cat.badgeClass}`;
    dom.studyDetailContinent.textContent = feature.continent;
    dom.studyDetailName.textContent = feature.name;
    dom.studyDetailNote.textContent = feature.note || '';
    dom.studyDetailCard.classList.remove('is-hidden');
  }

  function hideStudyDetail() {
    if (dom.studyDetailCard) {
      dom.studyDetailCard.classList.add('is-hidden');
    }
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    if (dom.feedbackToast) {
      dom.feedbackToast.classList.remove('is-visible');
    }
  }

  function showToast(type, title, sub = '', duration = 2200) {
    const validTypes = new Set(['correct', 'wrong', 'info', 'hint']);
    const variant = validTypes.has(type) ? type : 'info';
    const icons = {
      correct: 'check-circle',
      wrong: 'x-circle',
      info: 'info',
      hint: 'lightbulb',
    };

    dom.feedbackToastInner.className = `toast-card toast-card--${variant}`;
    setIcon(dom.feedbackIcon, icons[variant]);
    dom.feedbackTitle.textContent = title;
    dom.feedbackSub.textContent = sub;
    dom.feedbackSub.classList.toggle('is-hidden', !sub);

    dom.feedbackToast.classList.add('is-visible');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.feedbackToast.classList.remove('is-visible');
    }, duration);
  }

  function moveTooltip(event) {
    if (dom.mapTooltip.classList.contains('is-hidden') || !event) return;
    const pad = 14;
    const rect = dom.mapTooltip.getBoundingClientRect();
    let x = event.clientX + pad;
    let y = event.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) x = event.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = event.clientY - rect.height - pad;
    dom.mapTooltip.style.left = `${Math.max(8, x)}px`;
    dom.mapTooltip.style.top = `${Math.max(8, y)}px`;
  }

  function handleFeatureHover(f, event, show) {
    const rules = getEffectiveRules(state);
    const allowInMode =
      state.mode === 'study' ||
      (state.mode === 'practice' && rules.showSolvedTooltip && state.foundIds.has(f?.id)) ||
      (state.mode === 'practice' &&
        !state.currentTarget &&
        !state.skippedReviewGate &&
        state.roundPool.length > 0) ||
      (state.mode === 'exam' && state.examStatus === 'finished');

    const allowTooltip = show && f && canHover() && allowInMode;
    if (!allowTooltip) {
      dom.mapTooltip.classList.add('is-hidden');
      return;
    }
    dom.tooltipCat.textContent = getCategoryLabel(f);
    dom.tooltipContinent.textContent = f.continent;
    dom.tooltipName.textContent = f.name;
    dom.tooltipNote.textContent = f.note || '';
    dom.mapTooltip.classList.remove('is-hidden');
    if (event) moveTooltip(event);
  }

  function showSummaryModal({ playFanfare = true } = {}) {
    hideToast();
    closeShortcutsModal();
    closeSkippedPopover();
    closeGiveUpPopover();
    const pack = state.pack;
    const isExam = state.mode === 'exam';
    if (playFanfare) {
      playSound('complete', state.soundEnabled);
    }

    const total = state.roundPool.length;
    const acc = computeAccuracy();
    dom.summaryAccuracy.textContent = `${acc}%`;
    dom.summaryFirstTry.textContent = `${state.firstTryIds.size} / ${total}`;
    dom.summaryMaxStreak.textContent = state.maxStreak;

    if (isExam) {
      const pct = total > 0 ? Math.round((state.foundIds.size / total) * 100) : 0;
      const gradeInfo = computeHungarianGrade(pct);
      const tierLabel = t(`tier.${state.examTier}`);
      const labelPrefix = state.examActivePresetLabel
        ? `${state.examActivePresetLabel} • ${tierLabel}`
        : tierLabel;
      const dur = formatDuration(state.examElapsedSec);

      dom.summaryModalHeader.classList.add('modal-header--exam');
      setIcon(
        dom.summaryModalEmoji,
        gradeInfo.grade >= 4 ? 'trophy' : gradeInfo.grade >= 2 ? 'clipboard' : 'book'
      );
      dom.summaryModalTitle.textContent = t('exam.summaryTitle');
      dom.summaryModalSubtitle.textContent =
        state.examTimeLimitSec > 0
          ? t('exam.summarySubtitleWithLimit', {
              tier: labelPrefix,
              duration: dur,
              limit: formatDuration(state.examTimeLimitSec),
            })
          : t('exam.summarySubtitle', {
              tier: labelPrefix,
              duration: dur,
            });

      dom.summaryExamHero.classList.remove('is-hidden');
      dom.summaryGradeBadge.className = `exam-grade-badge ${gradeInfo.cssClass}`;
      dom.summaryGradeNum.textContent = String(gradeInfo.grade);
      dom.summaryGradeLabel.textContent = t(`grade.${gradeInfo.key}`);
      dom.summaryExamMeta.textContent = `${state.foundIds.size} / ${total} (${pct}%) • ${tierLabel}`;
      dom.summaryTimeoutBadge.classList.toggle('is-hidden', !state.examFinishedByTimeout);

      dom.summaryStatFirstLabel.textContent = t('exam.correctCountLabel');
      dom.summaryBreakdownHeading.textContent = t('exam.catBreakdown');
      dom.summaryPerfectMsg.textContent = t('exam.perfectMsg');
      dom.btnPlayAgain.textContent = t('exam.newExamBtn');
      dom.btnPlayAgain.classList.remove('btn--primary');
      dom.btnPlayAgain.classList.add('btn--exam');
    } else {
      dom.summaryModalHeader.classList.remove('modal-header--exam');
      setIcon(dom.summaryModalEmoji, 'award');
      dom.summaryModalTitle.textContent = t('summary.title');
      dom.summaryModalSubtitle.textContent = t('summary.subtitle');
      dom.summaryExamHero.classList.add('is-hidden');

      dom.summaryStatFirstLabel.textContent = t('summary.firstTry');
      dom.summaryBreakdownHeading.textContent = t('summary.catBreakdown');
      dom.summaryPerfectMsg.textContent = t('summary.perfectMsg');
      dom.btnPlayAgain.textContent = t('summary.playAgainBtn');
      dom.btnPlayAgain.classList.remove('btn--exam');
      dom.btnPlayAgain.classList.add('btn--primary');
    }

    let topicBreakdownHtml = '';
    if (pack.isCombined && Array.isArray(pack.sourcePacks)) {
      const presentSources = pack.sourcePacks
        .map((sp) => {
          const inSource = state.roundPool.filter((f) => f.sourcePackId === sp.id);
          return { sp, inSource };
        })
        .filter((entry) => entry.inSource.length > 0);
      if (presentSources.length >= 2) {
        const rows = presentSources
          .map(({ sp, inSource }) => {
            const first = inSource.filter((f) => state.firstTryIds.has(f.id)).length;
            const pct = Math.round((first / inSource.length) * 100);
            const scoreClass =
              pct === 100 ? 'breakdown-score breakdown-score--perfect' : 'breakdown-score';
            return `
              <div class="breakdown-row">
                <span class="breakdown-label">
                  <span class="truncate">${escapeHtml(sp.title)}</span>
                </span>
                <span class="${scoreClass}">${first} / ${inSource.length} (${pct}%)</span>
              </div>
            `;
          })
          .join('');
        topicBreakdownHtml = `
          <div class="breakdown-group-heading">${escapeHtml(t('exam.topicBreakdownHeading'))}</div>
          ${rows}
          <div class="breakdown-divider"></div>
        `;
      }
    }

    const catBreakdownHtml = pack.categoryOrder
      .map((cid) => {
        const inRound = state.roundPool.filter((f) => f.cat === cid);
        if (inRound.length === 0) return '';
        const first = inRound.filter((f) => state.firstTryIds.has(f.id)).length;
        const pct = Math.round((first / inRound.length) * 100);
        const cat = pack.categories[cid];
        const colors = getCategoryColors(pack, cid, null, {
          colorblindMode: state.colorblindMode,
          theme: state.theme,
        });
        const scoreClass =
          pct === 100 ? 'breakdown-score breakdown-score--perfect' : 'breakdown-score';
        return `
          <div class="breakdown-row">
            <span class="breakdown-label">
              <span class="cat-swatch" style="background:${colors.color}"></span>
              <span class="truncate">${escapeHtml(cat.label)}</span>
            </span>
            <span class="${scoreClass}">${first} / ${inRound.length} (${pct}%)</span>
          </div>
        `;
      })
      .join('');

    dom.summaryCatBreakdown.innerHTML = `${topicBreakdownHtml}${catBreakdownHtml}`;

    const missed = state.roundPool.filter((f) => state.missedIds.has(f.id));
    const skipped = isExam
      ? state.roundPool.filter((f) => state.skippedIds.has(f.id))
      : state.roundPool.filter((f) => state.everSkippedIds.has(f.id));

    if (missed.length > 0) {
      dom.summaryMissedSection.classList.remove('is-hidden');
      dom.btnPracticeMissed.classList.remove('is-hidden');
      dom.summaryMissedCount.textContent = missed.length;

      const byId = isExam ? new Map(state.features.map((f) => [f.id, f])) : null;
      const answerByTarget = isExam
        ? new Map(state.examAnswers.map((a) => [a.targetId, a]))
        : null;

      dom.summaryMissedList.innerHTML = missed
        .map((f) => {
          let detailHtml = '';
          if (isExam && answerByTarget) {
            const ans = answerByTarget.get(f.id);
            if (ans?.timedOut) {
              detailHtml = `<span class="missed-clicked-sub">${escapeHtml(t('exam.timedOutItem'))}</span>`;
            } else if (ans?.questionType === 'identify-type') {
              const typedText = ans.typedAnswer ? ans.typedAnswer : t('exam.emptyTyped');
              detailHtml = `<span class="missed-clicked-sub">${escapeHtml(
                t('exam.typedInstead', { text: typedText })
              )}</span>`;
            } else if (ans?.clickedId) {
              const clickedFeat = byId.get(ans.clickedId);
              if (clickedFeat) {
                const key =
                  ans.questionType === 'identify-choice'
                    ? 'exam.chosenInstead'
                    : 'exam.clickedInstead';
                detailHtml = `<span class="missed-clicked-sub">${escapeHtml(
                  t(key, { name: clickedFeat.name })
                )}</span>`;
              }
            }
          }
          return `
            <div class="missed-row">
              <div class="missed-row-main">
                <span class="missed-name truncate" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
                ${detailHtml}
              </div>
              <span class="missed-cat">${escapeHtml(pack.categories[f.cat].short)}</span>
            </div>
          `;
        })
        .join('');
    } else {
      dom.summaryMissedSection.classList.add('is-hidden');
      dom.btnPracticeMissed.classList.add('is-hidden');
    }

    if (dom.summarySkippedSection) {
      if (skipped.length > 0) {
        dom.summarySkippedSection.classList.remove('is-hidden');
        dom.summarySkippedCount.textContent = skipped.length;
        dom.summarySkippedList.innerHTML = skipped
          .map((f) => {
            const unresolved = isExam || state.skippedIds.has(f.id);
            const tagClass = unresolved ? 'is-unresolved' : 'is-resolved';
            const tagLabel = isExam
              ? t('exam.skippedBlankTag')
              : unresolved
                ? t('summary.skippedUnresolved')
                : t('summary.skippedResolved');
            return `
              <div class="skipped-row">
                <div class="skipped-row-main">
                  <span class="missed-name truncate" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
                  <span class="skipped-status-tag ${tagClass}">${escapeHtml(tagLabel)}</span>
                </div>
                <span class="missed-cat">${escapeHtml(pack.categories[f.cat].short)}</span>
              </div>
            `;
          })
          .join('');
      } else {
        dom.summarySkippedSection.classList.add('is-hidden');
        dom.summarySkippedList.innerHTML = '';
      }
    }

    if (dom.btnPracticeSkipped) {
      dom.btnPracticeSkipped.classList.toggle('is-hidden', skipped.length === 0);
    }

    dom.summaryPerfectMsg.classList.toggle('is-hidden', missed.length > 0 || skipped.length > 0);
    dom.summaryModal.classList.remove('is-hidden');
  }

  function hideSummaryModal() {
    dom.summaryModal.classList.add('is-hidden');
  }

  function isSummaryModalOpen() {
    return !dom.summaryModal.classList.contains('is-hidden');
  }

  function isShortcutsModalOpen() {
    return Boolean(dom.shortcutsModal && !dom.shortcutsModal.classList.contains('is-hidden'));
  }

  function openShortcutsModal() {
    hideToast();
    closeSkippedPopover();
    closeGiveUpPopover();
    if (dom.shortcutsModal) {
      dom.shortcutsModal.classList.remove('is-hidden');
    }
  }

  function closeShortcutsModal() {
    if (dom.shortcutsModal) {
      dom.shortcutsModal.classList.add('is-hidden');
    }
  }

  function toggleShortcutsModal() {
    if (isShortcutsModalOpen()) {
      closeShortcutsModal();
    } else {
      openShortcutsModal();
    }
  }

  function setModeUI(mode) {
    const isStudy = mode === 'study';
    const isPractice = mode === 'practice';
    const isExam = mode === 'exam';

    dom.btnModeStudy.classList.toggle('is-active', isStudy);
    dom.btnModeStudy.setAttribute('aria-pressed', String(isStudy));
    dom.btnModePractice.classList.toggle('is-active', isPractice);
    dom.btnModePractice.setAttribute('aria-pressed', String(isPractice));
    dom.btnModeExam.classList.toggle('is-active', isExam);
    dom.btnModeExam.setAttribute('aria-pressed', String(isExam));

    dom.studyBanner.classList.toggle('is-hidden', !isStudy);
    dom.studyListSection.classList.toggle('is-hidden', !isStudy);
    dom.statsBar.classList.remove('is-hidden');
    dom.statsBar.classList.toggle('is-inactive', isStudy);
    dom.progressTrack.classList.remove('is-hidden');
    dom.difficultySection.classList.toggle('is-hidden', isStudy);
    dom.practiceTierPanel.classList.toggle('is-hidden', !isPractice);
    dom.examTierPanel.classList.toggle('is-hidden', !isExam);

    if (isStudy) {
      dom.promptBanner.classList.add('is-hidden');
      dom.examSetupBanner.classList.add('is-hidden');
    }

    if (dom.settingsSection) {
      dom.settingsSection.querySelectorAll('.setting-practice-only').forEach((el) => {
        el.classList.toggle('is-hidden', !isPractice);
      });
      dom.settingsSection.querySelectorAll('.setting-borders-row').forEach((el) => {
        el.classList.toggle('is-hidden', isExam);
      });
    }

    dom.mapTooltip.classList.add('is-hidden');
    closeSkippedPopover();
    closeGiveUpPopover();
    closeOpacityPopover();
    if (!isStudy) hideStudyDetail();
    renderLegend();
  }

  return {
    getCategoryLabel,
    renderPackHeaderAndLegend,
    renderLegend,
    updateHUD,
    updateTimerDisplay,
    showStudyDetail,
    hideStudyDetail,
    showToast,
    hideToast,
    moveTooltip,
    handleFeatureHover,
    showSummaryModal,
    hideSummaryModal,
    isSummaryModalOpen,
    openShortcutsModal,
    closeShortcutsModal,
    isShortcutsModalOpen,
    toggleShortcutsModal,
    renderTypeSuggestions,
    closeTypeSuggestions,
    clampTypeSuggestionsHeight,
    moveSuggestionSelection,
    applySuggestionByName,
    applyActiveSuggestion,
    isTypeSuggestionsOpen,
    syncSpellcheckUI,
    isSkippedPopoverOpen,
    openSkippedPopover,
    closeSkippedPopover,
    toggleSkippedPopover,
    isGiveUpPopoverOpen,
    openGiveUpPopover,
    closeGiveUpPopover,
    toggleGiveUpPopover,
    isOpacityPopoverOpen,
    closeOpacityPopover,
    toggleOpacityPopover,
    setModeUI,
  };
}
