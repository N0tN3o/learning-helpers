import { t } from '../i18n/index.js';
import { getFilteredFeatures } from '../state/store.js';
import { playSound } from '../utils/audio.js';
import { escapeHtml } from '../utils/text.js';

export function createHud({ dom, state }) {
  let toastTimer = null;

  function getCategoryLabel(feature) {
    const pack = state.pack;
    if (feature.subcat && pack.subcategories?.[feature.subcat]) {
      return pack.subcategories[feature.subcat].label;
    }
    return pack.categories[feature.cat].label;
  }

  function computeAccuracy() {
    if (state.totalClicks === 0) {
      return state.skippedIds.size > 0 ? 0 : 100;
    }
    return Math.round((state.correctClicks / state.totalClicks) * 100);
  }

  function renderCategoryLegendSwatch(cat) {
    if (cat.geometry === 'point') {
      if (cat.markerShape === 'circle') {
        return `<span class="legend-circle-swatch" style="background:${cat.color}"></span>`;
      }
      return `
        <svg class="legend-volcano-icon" style="color:${cat.color}" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <polygon points="8,1.5 15,14 1,14" stroke="#ffffff" stroke-width="1.2" />
          <circle cx="8" cy="10.2" r="1.6" fill="#1e293b" />
        </svg>
      `;
    }

    if (cat.geometry === 'line') {
      return `
        <svg class="legend-line-swatch" style="color:${cat.color}" viewBox="0 0 20 12" fill="none" aria-hidden="true">
          <path d="M1.5 9.5 C6 9.5, 6 2.5, 10.5 2.5 C15 2.5, 14.5 9.5, 18.5 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
        </svg>
      `;
    }

    if (cat.pattern === 'hatch') {
      return '<span class="legend-swatch legend-swatch--osfold"></span>';
    }

    return `<span class="legend-swatch" style="background:${cat.color}6b;border-color:${cat.stroke}b3"></span>`;
  }

  function renderPackHeaderAndLegend() {
    const pack = state.pack;
    document.title = `${pack.title} — ${pack.subtitle}`;
    if (dom.brandTitle) dom.brandTitle.textContent = pack.title;
    if (dom.brandSubtitle) dom.brandSubtitle.textContent = pack.subtitle;

    if (!dom.legendList) return;
    const catHtml = pack.categoryOrder
      .map((cid) => {
        const cat = pack.categories[cid];
        return `
          <div class="legend-item">
            ${renderCategoryLegendSwatch(cat)}
            <span>${escapeHtml(cat.label)}</span>
          </div>
        `;
      })
      .join('');

    dom.legendList.innerHTML = `
      ${catHtml}
      <span class="legend-divider" aria-hidden="true">|</span>
      <div class="legend-item">
        <span class="legend-swatch legend-swatch--sm legend-swatch--found"></span>
        <span class="legend-label--found">${escapeHtml(t('legend.found'))}</span>
      </div>
      <div class="legend-item">
        <span class="legend-swatch legend-swatch--sm legend-swatch--hint"></span>
        <span class="legend-label--hint">${escapeHtml(t('legend.hint'))}</span>
      </div>
    `;
  }

  function renderPromptShapeIcon(feature, cat) {
    if (feature.type === 'point') {
      if (cat.markerShape === 'circle') {
        return `<svg style="color:${cat.color}" viewBox="0 0 16 16" fill="currentColor"><circle cx="8" cy="8" r="6" stroke="#ffffff" stroke-width="1.5" /><circle cx="8" cy="8" r="2" fill="#ffffff" /></svg>`;
      }
      return `<svg style="color:${cat.color}" viewBox="0 0 16 16" fill="currentColor"><polygon points="8,1.5 15,14 1,14" stroke="#ffffff" stroke-width="1.2" /></svg>`;
    }

    if (feature.type === 'line') {
      return `<svg style="color:${cat.color}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 17c4 0 4-10 9-10s5 10 9 5" /></svg>`;
    }

    return `<svg style="color:${cat.color}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" /></svg>`;
  }

  function updateHUD() {
    const pack = state.pack;
    const total = state.roundPool.length;
    const found = state.foundIds.size;
    const resolved = found + state.skippedIds.size;
    const remaining = Math.max(0, total - resolved);
    const acc = computeAccuracy();
    const pct = total === 0 ? 0 : Math.round((resolved / total) * 100);

    dom.statScore.textContent = `${found} / ${total}`;
    dom.statRemaining.textContent = remaining;
    dom.statAccuracy.textContent = `${acc}%`;
    dom.statStreak.textContent = state.streak;
    dom.progressFill.style.width = `${pct}%`;
    dom.filteredCountBadge.textContent = t('sidebar.filteredCount', {
      count: getFilteredFeatures(state).length,
    });

    if (dom.lifetimeRounds) {
      dom.lifetimeRounds.textContent = state.lifetime.completedRounds;
    }
    if (dom.lifetimeBestStreak) {
      dom.lifetimeBestStreak.textContent = state.lifetime.bestStreak;
    }

    if (!state.currentTarget) {
      dom.promptTargetName.textContent =
        total === 0 ? t('prompt.noMatch') : t('prompt.roundComplete');
      dom.promptCatBadge.classList.add('is-hidden');
      dom.promptContinentBadge.classList.add('is-hidden');
      dom.promptShapeIcon.innerHTML = '';
      return;
    }

    const target = state.currentTarget;
    const cat = pack.categories[target.cat];
    dom.promptTargetName.textContent = target.name;

    dom.promptCatBadge.textContent = getCategoryLabel(target);
    dom.promptCatBadge.className = `badge ${cat.badgeClass}`;
    dom.promptCatBadge.classList.remove('is-hidden');

    if (state.showContinentHint) {
      dom.promptContinentBadge.textContent = target.continent;
      dom.promptContinentBadge.classList.remove('is-hidden');
    } else {
      dom.promptContinentBadge.classList.add('is-hidden');
    }

    dom.promptShapeIcon.innerHTML = renderPromptShapeIcon(target, cat);
  }

  function showToast(type, title, sub = '', duration = 2200) {
    const validTypes = new Set(['correct', 'wrong', 'info', 'hint']);
    const variant = validTypes.has(type) ? type : 'info';
    const icons = { correct: '✅', wrong: '❌', info: 'ℹ️', hint: '💡' };

    dom.feedbackToastInner.className = `toast-card toast-card--${variant}`;
    dom.feedbackIcon.textContent = icons[variant];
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
    const allowTooltip =
      show &&
      f &&
      (state.mode === 'study' || (state.mode === 'quiz' && state.foundIds.has(f.id)));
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

  function showSummaryModal() {
    const pack = state.pack;
    playSound('complete', state.soundEnabled);
    const total = state.roundPool.length;
    const acc = computeAccuracy();
    dom.summaryAccuracy.textContent = `${acc}%`;
    dom.summaryFirstTry.textContent = `${state.firstTryIds.size} / ${total}`;
    dom.summaryMaxStreak.textContent = state.maxStreak;

    dom.summaryCatBreakdown.innerHTML = pack.categoryOrder
      .map((cid) => {
        const inRound = state.roundPool.filter((f) => f.cat === cid);
        if (inRound.length === 0) return '';
        const first = inRound.filter((f) => state.firstTryIds.has(f.id)).length;
        const pct = Math.round((first / inRound.length) * 100);
        const cat = pack.categories[cid];
        const scoreClass =
          pct === 100 ? 'breakdown-score breakdown-score--perfect' : 'breakdown-score';
        return `
          <div class="breakdown-row">
            <span class="breakdown-label">
              <span class="cat-swatch" style="background:${cat.color}"></span>
              ${escapeHtml(cat.label)}
            </span>
            <span class="${scoreClass}">${first} / ${inRound.length} (${pct}%)</span>
          </div>
        `;
      })
      .join('');

    const missed = state.roundPool.filter((f) => state.missedIds.has(f.id));
    if (missed.length > 0) {
      dom.summaryMissedSection.classList.remove('is-hidden');
      dom.summaryPerfectMsg.classList.add('is-hidden');
      dom.btnPracticeMissed.classList.remove('is-hidden');
      dom.summaryMissedCount.textContent = missed.length;
      dom.summaryMissedList.innerHTML = missed
        .map(
          (f) => `
          <div class="missed-row">
            <span class="missed-name">${escapeHtml(f.name)}</span>
            <span class="missed-cat">${escapeHtml(pack.categories[f.cat].short)}</span>
          </div>
        `
        )
        .join('');
    } else {
      dom.summaryMissedSection.classList.add('is-hidden');
      dom.summaryPerfectMsg.classList.remove('is-hidden');
      dom.btnPracticeMissed.classList.add('is-hidden');
    }

    dom.summaryModal.classList.remove('is-hidden');
  }

  function hideSummaryModal() {
    dom.summaryModal.classList.add('is-hidden');
  }

  function isSummaryModalOpen() {
    return !dom.summaryModal.classList.contains('is-hidden');
  }

  function setModeUI(mode) {
    const isQuiz = mode === 'quiz';
    dom.btnModeQuiz.classList.toggle('is-active', isQuiz);
    dom.btnModeStudy.classList.toggle('is-active', !isQuiz);

    dom.promptBanner.classList.toggle('is-hidden', !isQuiz);
    dom.statsBar.classList.toggle('is-hidden', !isQuiz);
    dom.progressTrack.classList.toggle('is-hidden', !isQuiz);
    dom.studyBanner.classList.toggle('is-hidden', isQuiz);
    dom.studyListSection.classList.toggle('is-hidden', isQuiz);
    dom.mapTooltip.classList.add('is-hidden');
  }

  return {
    getCategoryLabel,
    renderPackHeaderAndLegend,
    updateHUD,
    showToast,
    moveTooltip,
    handleFeatureHover,
    showSummaryModal,
    hideSummaryModal,
    isSummaryModalOpen,
    setModeUI,
  };
}
