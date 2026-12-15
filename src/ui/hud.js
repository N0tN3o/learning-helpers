import { getFilteredFeatures } from '../state/store.js';
import { playSound } from '../utils/audio.js';
import { escapeHtml } from '../utils/text.js';

export function createHud({ dom, state, pack }) {
  let toastTimer = null;

  function getCategoryLabel(feature) {
    if (feature.subcat && pack.subcategories[feature.subcat]) {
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

  function updateHUD() {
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
    dom.filteredCountBadge.textContent = `${getFilteredFeatures(state).length} elem`;

    if (dom.lifetimeRounds) {
      dom.lifetimeRounds.textContent = state.lifetime.completedRounds;
    }
    if (dom.lifetimeBestStreak) {
      dom.lifetimeBestStreak.textContent = state.lifetime.bestStreak;
    }

    if (!state.currentTarget) {
      dom.promptTargetName.textContent =
        total === 0 ? 'Nincs a szűrőnek megfelelő elem!' : 'Kör teljesítve!';
      dom.promptCatBadge.classList.add('is-hidden');
      dom.promptContinentBadge.classList.add('is-hidden');
      dom.promptShapeIcon.innerHTML = '';
      return;
    }

    const t = state.currentTarget;
    const cat = pack.categories[t.cat];
    dom.promptTargetName.textContent = t.name;

    dom.promptCatBadge.textContent = getCategoryLabel(t);
    dom.promptCatBadge.className = `badge ${cat.badgeClass}`;
    dom.promptCatBadge.classList.remove('is-hidden');

    if (state.showContinentHint) {
      dom.promptContinentBadge.textContent = t.continent;
      dom.promptContinentBadge.classList.remove('is-hidden');
    } else {
      dom.promptContinentBadge.classList.add('is-hidden');
    }

    if (t.type === 'point') {
      dom.promptShapeIcon.innerHTML =
        '<svg style="color:#c2415c" viewBox="0 0 16 16" fill="currentColor"><polygon points="8,1.5 15,14 1,14" stroke="#ffffff" stroke-width="1.2" /></svg>';
    } else {
      dom.promptShapeIcon.innerHTML = `<svg style="color:${cat.color}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" /></svg>`;
    }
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
