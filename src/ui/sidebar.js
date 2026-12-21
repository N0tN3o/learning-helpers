import {
  EDUCATION_LEVEL_ORDER,
  EDUCATION_LEVELS,
  featureMatchesLevel,
} from '../data/educationLevels.js';
import { t } from '../i18n/index.js';
import {
  EXAM_TIERS,
  formatDuration,
  resolveEffectiveExamCount,
  resolveExamTimeLimitSec,
} from '../quiz/difficulty.js';
import { getWeakFeatures } from '../quiz/spacedRepetition.js';
import {
  featureMatchesContinent,
  getFeaturesForContinent,
  getFilteredFeatures,
  getLevelScopedFeatures,
  getPackScopedFeatures,
  isExamRunning,
} from '../state/store.js';
import { getShortContinent } from '../utils/geo.js';
import { getCategoryColors } from '../utils/palette.js';
import { escapeHtml, normalizeText } from '../utils/text.js';

export const DESKTOP_BREAKPOINT = 1024;

export function createSidebar({ dom, state, onFilterChange, onStudySelect }) {
  function updateAriaExpanded() {
    const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT;
    const expanded = isDesktop
      ? !dom.sidebar.classList.contains('is-collapsed')
      : dom.sidebar.classList.contains('is-open');
    dom.btnToggleSidebar.setAttribute('aria-expanded', String(expanded));
  }

  function closeMobileSidebar() {
    if (window.innerWidth < DESKTOP_BREAKPOINT) {
      dom.sidebar.classList.remove('is-open');
      dom.sidebarBackdrop.classList.add('is-hidden');
      updateAriaExpanded();
    }
  }

  function syncResponsiveState() {
    if (window.innerWidth >= DESKTOP_BREAKPOINT) {
      dom.sidebar.classList.remove('is-open');
      dom.sidebarBackdrop.classList.add('is-hidden');
    } else if (!dom.sidebar.classList.contains('is-open')) {
      dom.sidebarBackdrop.classList.add('is-hidden');
    }
    updateAriaExpanded();
  }

  function toggleSidebar() {
    if (window.innerWidth < DESKTOP_BREAKPOINT) {
      const opening = !dom.sidebar.classList.contains('is-open');
      dom.sidebar.classList.toggle('is-open', opening);
      dom.sidebarBackdrop.classList.toggle('is-hidden', !opening);
    } else {
      dom.sidebar.classList.toggle('is-collapsed');
    }
    updateAriaExpanded();
  }

  function renderDifficultyControls() {
    const locked = isExamRunning(state);

    // Question type pills (Find / Reverse 4-choice / Reverse type)
    if (dom.questionTypeBar) {
      dom.questionTypeBar.querySelectorAll('button[data-question-type]').forEach((btn) => {
        const active = btn.dataset.questionType === state.questionType;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
        btn.disabled = locked;
      });
    }

    // Weak spots practice button
    if (dom.btnPracticeWeak) {
      const weakCount = getWeakFeatures(getPackScopedFeatures(state), state.itemStats).length;
      dom.btnPracticeWeak.classList.toggle('is-hidden', weakCount === 0);
      dom.btnPracticeWeak.textContent = t('sidebar.practiceWeakBtn', { count: weakCount });
      dom.btnPracticeWeak.disabled = locked || weakCount === 0;
    }

    // Practice tier pills
    if (dom.practiceTierBar) {
      dom.practiceTierBar.querySelectorAll('button[data-practice-tier]').forEach((btn) => {
        const active = btn.dataset.practiceTier === state.practiceTier;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }
    if (dom.practiceCustomBadge) {
      dom.practiceCustomBadge.classList.toggle('is-hidden', state.practiceTier !== 'custom');
    }

    // Exam tier pills & rule summary
    const tier = EXAM_TIERS[state.examTier] || EXAM_TIERS.medium;
    if (dom.examTierBar) {
      dom.examTierBar.querySelectorAll('button[data-exam-tier]').forEach((btn) => {
        const active = btn.dataset.examTier === state.examTier;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
        btn.disabled = locked;
      });
    }

    if (dom.examRulesSummary) {
      const chips = [
        { text: t('exam.ruleOneTry'), strict: true },
        { text: t('exam.ruleNoHint'), strict: true },
        { text: t('exam.ruleSkipAllowed'), strict: false },
        {
          text: tier.uniformColor ? t('exam.ruleMonochrome') : t('exam.ruleColored'),
          strict: tier.uniformColor,
        },
        {
          text: tier.showBorders ? t('exam.ruleBorders') : t('exam.ruleNoBorders'),
          strict: !tier.showBorders,
        },
        {
          text: tier.showCategoryBadge ? t('exam.ruleWithCat') : t('exam.ruleNoCat'),
          strict: !tier.showCategoryBadge,
        },
        ...(tier.showContinentHint
          ? [{ text: t('exam.ruleWithContinent'), strict: false }]
          : []),
      ];
      if (state.questionType === 'identify-type') {
        const assistKey =
          tier.typeAssistMode === 'remaining'
            ? 'exam.ruleSuggestRemaining'
            : tier.typeAssistMode === 'all'
              ? 'exam.ruleSuggestAll'
              : 'exam.ruleSpellcheckOnly';
        chips.push({
          text: t(assistKey),
          strict: tier.typeAssistMode === 'spellcheck',
        });
      }
      dom.examRulesSummary.innerHTML = chips
        .map(
          (c) =>
            `<span class="exam-rule-chip${c.strict ? ' exam-rule-chip--strict' : ''}">${escapeHtml(c.text)}</span>`
        )
        .join('');
    }

    if (dom.examTimerBudget) {
      const availableCount = getFilteredFeatures(state).length;
      const effectiveCount = resolveEffectiveExamCount(availableCount, state.examQuestionCount);
      const totalSec = resolveExamTimeLimitSec({
        itemCount: effectiveCount,
        tierId: state.examTier,
        timerMode: state.examTimerMode,
        timerEnabled: state.examTimerEnabled,
        fixedTimeSec: state.examFixedTimeSec,
      });
      if (totalSec > 0 && state.examTimerMode === 'fixed') {
        dom.examTimerBudget.textContent = t('exam.ruleFixedTime', {
          total: formatDuration(totalSec),
        });
      } else if (totalSec > 0) {
        dom.examTimerBudget.textContent = t('exam.ruleTimed', {
          sec: tier.secPerItem,
          total: formatDuration(totalSec),
        });
      } else {
        dom.examTimerBudget.textContent = t('exam.ruleUntimed');
      }
    }

    // Primary sidebar action button
    if (dom.btnRestartQuiz && dom.btnRestartLabel) {
      const isStudy = state.mode === 'study';
      const isExam = state.mode === 'exam';
      dom.btnRestartQuiz.classList.toggle('is-hidden', isStudy);
      dom.btnRestartQuiz.classList.toggle('btn--exam', isExam);
      dom.btnRestartQuiz.classList.toggle('btn--primary', !isExam);
      dom.btnRestartLabel.textContent = isExam
        ? t('sidebar.startExamBtn')
        : t('sidebar.restartBtn');
      const poolCount = getFilteredFeatures(state).length;
      dom.btnRestartQuiz.disabled = locked || (isExam && poolCount === 0);
    }
  }

  function setExamLocked(locked) {
    if (dom.examLockNotice) {
      dom.examLockNotice.classList.toggle('is-hidden', !locked);
    }

    dom.sidebar.querySelectorAll('[data-exam-lockable]').forEach((el) => {
      el.classList.toggle('is-exam-locked', locked);
      el.querySelectorAll('button, select, input').forEach((ctrl) => {
        if (locked) {
          if (ctrl.dataset.preLockDisabled === undefined) {
            ctrl.dataset.preLockDisabled = String(ctrl.disabled);
          }
          ctrl.disabled = true;
        } else if (ctrl.dataset.preLockDisabled !== undefined) {
          ctrl.disabled = ctrl.dataset.preLockDisabled === 'true';
          delete ctrl.dataset.preLockDisabled;
        }
      });
    });

    if (dom.examTierPanel) {
      dom.examTierPanel.classList.toggle('is-exam-locked', locked);
    }
    if (dom.toggleExamTimer) {
      dom.toggleExamTimer.disabled = locked;
    }
    if (dom.btnResetStorage) {
      dom.btnResetStorage.disabled = locked;
    }

    renderDifficultyControls();
  }

  function renderPackSelector(packs, activePackId) {
    if (dom.packSelectorSection) {
      dom.packSelectorSection.classList.toggle('is-hidden', packs.length <= 1);
    }
    dom.packSelect.innerHTML = packs
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}"${p.id === activePackId ? ' selected' : ''}>${escapeHtml(p.title)} (${p.features.length})</option>`
      )
      .join('');
    dom.packSelect.value = activePackId;
  }

  function renderLevelOptions() {
    if (!dom.levelSelect) return;
    const scoped = getPackScopedFeatures(state);
    const options = EDUCATION_LEVEL_ORDER.map((levelId) => {
      const meta = EDUCATION_LEVELS[levelId];
      const count = scoped.filter((f) => featureMatchesLevel(f, levelId)).length;
      const disabledAttr = count === 0 && state.selectedLevel !== levelId ? ' disabled' : '';
      return `<option value="${escapeHtml(levelId)}"${disabledAttr}>${escapeHtml(t(meta.labelKey))} (${count})</option>`;
    });
    dom.levelSelect.innerHTML = options.join('');
    dom.levelSelect.value = state.selectedLevel || 'all';
  }

  function renderContinentOptions() {
    const pack = state.pack;
    const scoped = getLevelScopedFeatures(state);
    const options = [
      `<option value="all">${escapeHtml(t('sidebar.allContinents'))} (${scoped.length})</option>`,
      ...pack.continents.map((c) => {
        const count = scoped.filter((f) => featureMatchesContinent(f, c)).length;
        const disabledAttr = count === 0 && state.selectedContinent !== c ? ' disabled' : '';
        return `<option value="${escapeHtml(c)}"${disabledAttr}>${escapeHtml(c)} (${count})</option>`;
      }),
    ];
    dom.continentSelect.innerHTML = options.join('');
    dom.continentSelect.value = pack.continents.includes(state.selectedContinent)
      ? state.selectedContinent
      : 'all';
  }

  function renderCategoryPills() {
    const pack = state.pack;
    const scopedFeatures = getFeaturesForContinent(state);
    const pills = [
      {
        id: 'all',
        label: t('sidebar.allItems', { count: scopedFeatures.length }),
        color: '#0284c7',
        count: scopedFeatures.length,
      },
      ...pack.categoryOrder.map((cid) => {
        const cat = pack.categories[cid];
        const colors = getCategoryColors(pack, cid, null, {
          colorblindMode: state.colorblindMode,
          theme: state.theme,
        });
        const count = scopedFeatures.filter((f) => f.cat === cid).length;
        return {
          id: cid,
          label: cat.label,
          color: colors.color,
          count,
        };
      }),
    ];

    const locked = isExamRunning(state);
    dom.categoryPills.innerHTML = pills
      .map((p) => {
        const active = state.selectedCat === p.id;
        const empty = p.count === 0;
        const naturallyDisabled = empty && !active;
        const disabledAttr = locked || naturallyDisabled ? ' disabled' : '';
        const preLockAttr = locked ? ` data-pre-lock-disabled="${String(naturallyDisabled)}"` : '';
        const classes = `cat-pill${active ? ' is-active' : ''}${empty ? ' is-empty' : ''}`;
        return `
          <button type="button" data-cat="${escapeHtml(p.id)}" class="${classes}" aria-pressed="${String(active)}"${disabledAttr}${preLockAttr}>
            <span class="cat-pill-label">
              <span class="cat-swatch" style="background:${p.color}"></span>
              <span class="truncate">${escapeHtml(p.label)}</span>
            </span>
            <span class="cat-pill-count">${p.count}</span>
          </button>
        `;
      })
      .join('');

    dom.categoryPills.querySelectorAll('button[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isExamRunning(state)) return;
        const nextCat = btn.dataset.cat;
        if (nextCat === state.selectedCat && state.selectedSubcat === 'all') return;
        state.selectedCat = nextCat;
        state.selectedSubcat = 'all';
        renderCategoryPills();
        renderSubcategoryPills();
        onFilterChange();
      });
    });
  }

  function renderSubcategoryPills() {
    const pack = state.pack;
    const childSubcats = Object.values(pack.subcategories || {}).filter(
      (sub) => sub.parentCat === state.selectedCat
    );

    if (childSubcats.length === 0) {
      dom.subcategoryPills.classList.add('is-hidden');
      dom.subcategoryPills.innerHTML = '';
      return;
    }

    const scopedFeatures = getFeaturesForContinent(state);
    const allInCatCount = scopedFeatures.filter((f) => f.cat === state.selectedCat).length;
    const catMeta = pack.categories[state.selectedCat];
    const allLabel = catMeta?.allSubcatLabel
      ? `${catMeta.allSubcatLabel} (${allInCatCount})`
      : t('sidebar.allCatGeneric', { count: allInCatCount });

    const subOptions = [
      { id: 'all', label: allLabel, count: allInCatCount },
      ...childSubcats.map((sub) => {
        const count = scopedFeatures.filter((f) => f.subcat === sub.id).length;
        return { id: sub.id, label: `${sub.shortLabel} (${count})`, count };
      }),
    ];

    const locked = isExamRunning(state);
    dom.subcategoryPills.classList.remove('is-hidden');
    dom.subcategoryPills.innerHTML = subOptions
      .map((opt) => {
        const active = state.selectedSubcat === opt.id;
        const empty = opt.count === 0;
        const naturallyDisabled = empty && !active;
        const disabledAttr = locked || naturallyDisabled ? ' disabled' : '';
        const preLockAttr = locked ? ` data-pre-lock-disabled="${String(naturallyDisabled)}"` : '';
        const classes = `subcat-pill${active ? ' is-active' : ''}${empty ? ' is-empty' : ''}`;
        return `
          <button type="button" data-subcat="${escapeHtml(opt.id)}" class="${classes}" aria-pressed="${String(active)}"${disabledAttr}${preLockAttr}>
            ${escapeHtml(opt.label)}
          </button>
        `;
      })
      .join('');

    dom.subcategoryPills.querySelectorAll('button[data-subcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isExamRunning(state)) return;
        const nextSub = btn.dataset.subcat;
        if (nextSub === state.selectedSubcat) return;
        state.selectedSubcat = nextSub;
        renderSubcategoryPills();
        onFilterChange();
      });
    });
  }

  function syncStudySelection() {
    let selectedEl = null;
    dom.studyItemsList.querySelectorAll('button[data-study-id]').forEach((btn) => {
      const isSelected = btn.dataset.studyId === state.selectedStudyId;
      btn.classList.toggle('is-selected', isSelected);
      if (isSelected) selectedEl = btn;
    });
    if (selectedEl && typeof selectedEl.scrollIntoView === 'function') {
      selectedEl.scrollIntoView({ block: 'nearest' });
    }
  }

  function updateStudyList() {
    const pack = state.pack;
    const rawQuery = (dom.studySearchInput.value || '').trim();
    dom.btnStudySearchClear.classList.toggle('is-hidden', !rawQuery);

    const q = normalizeText(rawQuery);
    const items = getFilteredFeatures(state).filter((f) => {
      if (!q) return true;
      return (
        normalizeText(f.name).includes(q) ||
        normalizeText(f.note).includes(q) ||
        normalizeText(f.continent).includes(q)
      );
    });
    dom.studyListCount.textContent = items.length;

    let html = '';
    pack.categoryOrder.forEach((cid) => {
      const group = items.filter((f) => f.cat === cid);
      if (group.length === 0) return;

      html += `<div class="study-group-heading">${escapeHtml(pack.categories[cid].label)} (${group.length})</div>`;
      html += group
        .map((f) => {
          const sel = state.selectedStudyId === f.id;
          const dotColor = getCategoryColors(pack, f.cat, f.subcat, {
            colorblindMode: state.colorblindMode,
            theme: state.theme,
          }).color;
          const shortCont = getShortContinent(f.continent);

          return `
            <button type="button" data-study-id="${escapeHtml(f.id)}" title="${escapeHtml(f.name)}" class="study-item-btn${sel ? ' is-selected' : ''}">
              <span class="study-item-main">
                <span class="study-item-dot" style="background:${dotColor}"></span>
                <span class="truncate">${escapeHtml(f.name)}</span>
              </span>
              <span class="study-item-continent">${escapeHtml(shortCont)}</span>
            </button>
          `;
        })
        .join('');
    });

    dom.studyItemsList.innerHTML =
      html || `<div class="study-empty">${escapeHtml(t('sidebar.studyEmpty'))}</div>`;

    dom.studyItemsList.querySelectorAll('button[data-study-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const feat = state.features.find((item) => item.id === btn.dataset.studyId);
        if (!feat) return;
        onStudySelect(feat);
        closeMobileSidebar();
      });
    });
  }

  return {
    toggleSidebar,
    closeMobileSidebar,
    syncResponsiveState,
    renderDifficultyControls,
    setExamLocked,
    renderPackSelector,
    renderLevelOptions,
    renderContinentOptions,
    renderCategoryPills,
    renderSubcategoryPills,
    syncStudySelection,
    updateStudyList,
  };
}
