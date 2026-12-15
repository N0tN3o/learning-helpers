import { t } from '../i18n/index.js';
import { getFilteredFeatures, recordItemOutcome } from '../state/store.js';
import { playSound } from '../utils/audio.js';

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createQuizEngine({
  state,
  mapView,
  hud,
  sidebar,
  onStateChange = () => {},
}) {
  let advanceTimer = null;

  function clearPendingAdvance() {
    if (advanceTimer !== null) {
      clearTimeout(advanceTimer);
      advanceTimer = null;
    }
    state.isAdvancing = false;
  }

  function finalizeRound() {
    state.lifetime.completedRounds += 1;
    if (state.maxStreak > state.lifetime.bestStreak) {
      state.lifetime.bestStreak = state.maxStreak;
    }
    if (state.totalClicks > 0) {
      const acc = Math.round((state.correctClicks / state.totalClicks) * 100);
      if (acc > state.lifetime.bestAccuracy) {
        state.lifetime.bestAccuracy = acc;
      }
    }
  }

  function startNewRound(customPool = null) {
    clearPendingAdvance();
    const pool = customPool || getFilteredFeatures(state);
    hud.hideSummaryModal();

    state.roundPool = pool.slice();
    state.queue = shuffle(pool);
    state.foundIds.clear();
    state.missedIds.clear();
    state.skippedIds.clear();
    state.firstTryIds.clear();
    state.wrongForCurrent = 0;
    state.hintActive = false;
    state.totalClicks = 0;
    state.correctClicks = 0;
    state.streak = 0;
    state.maxStreak = 0;
    state.currentTarget = state.queue.shift() || null;

    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    onStateChange();
  }

  function restoreRound(savedRound) {
    if (!savedRound || !Array.isArray(savedRound.roundPoolIds) || savedRound.roundPoolIds.length === 0) {
      return false;
    }

    if (savedRound.isSharedDeck) return false;
    if ('deckId' in savedRound) {
      const currentDeckId = state.activeDeck ? state.activeDeck.id : null;
      if (
        savedRound.deckId !== currentDeckId ||
        savedRound.selectedCat !== state.selectedCat ||
        savedRound.selectedSubcat !== state.selectedSubcat ||
        savedRound.selectedContinent !== state.selectedContinent
      ) {
        return false;
      }
    }

    const byId = new Map(state.features.map((f) => [f.id, f]));
    const roundPool = savedRound.roundPoolIds.map((id) => byId.get(id)).filter(Boolean);
    if (roundPool.length === 0) return false;

    const poolIdSet = new Set(roundPool.map((f) => f.id));
    const foundIds = new Set(
      (Array.isArray(savedRound.foundIds) ? savedRound.foundIds : []).filter((id) => poolIdSet.has(id))
    );
    const missedIds = new Set(
      (Array.isArray(savedRound.missedIds) ? savedRound.missedIds : []).filter((id) => poolIdSet.has(id))
    );
    const skippedIds = new Set(
      (Array.isArray(savedRound.skippedIds) ? savedRound.skippedIds : []).filter((id) => poolIdSet.has(id))
    );
    const firstTryIds = new Set(
      (Array.isArray(savedRound.firstTryIds) ? savedRound.firstTryIds : []).filter((id) => poolIdSet.has(id))
    );

    const queue = (Array.isArray(savedRound.queueIds) ? savedRound.queueIds : [])
      .filter((id) => poolIdSet.has(id) && !foundIds.has(id) && !skippedIds.has(id))
      .map((id) => byId.get(id))
      .filter(Boolean);

    let currentTarget =
      typeof savedRound.currentTargetId === 'string' && poolIdSet.has(savedRound.currentTargetId)
        ? byId.get(savedRound.currentTargetId)
        : null;

    while (currentTarget && (foundIds.has(currentTarget.id) || skippedIds.has(currentTarget.id))) {
      currentTarget = queue.shift() || null;
    }

    if (!currentTarget) return false;

    clearPendingAdvance();
    hud.hideSummaryModal();

    state.roundPool = roundPool;
    state.queue = queue;
    state.currentTarget = currentTarget;
    state.foundIds = foundIds;
    state.missedIds = missedIds;
    state.skippedIds = skippedIds;
    state.firstTryIds = firstTryIds;
    state.wrongForCurrent =
      Number.isFinite(savedRound.wrongForCurrent) && savedRound.wrongForCurrent >= 0
        ? Math.floor(savedRound.wrongForCurrent)
        : 0;
    state.hintActive = Boolean(savedRound.hintActive);
    state.totalClicks =
      Number.isFinite(savedRound.totalClicks) && savedRound.totalClicks >= 0
        ? Math.floor(savedRound.totalClicks)
        : 0;
    state.correctClicks =
      Number.isFinite(savedRound.correctClicks) && savedRound.correctClicks >= 0
        ? Math.floor(savedRound.correctClicks)
        : 0;
    state.streak =
      Number.isFinite(savedRound.streak) && savedRound.streak >= 0
        ? Math.floor(savedRound.streak)
        : 0;
    state.maxStreak =
      Number.isFinite(savedRound.maxStreak) && savedRound.maxStreak >= 0
        ? Math.floor(savedRound.maxStreak)
        : 0;

    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    return true;
  }

  function activateHint(autoPan = true, recordStat = true) {
    if (!state.currentTarget) return;
    state.hintActive = true;
    state.missedIds.add(state.currentTarget.id);
    if (recordStat) {
      recordItemOutcome(state, state.currentTarget.id, 'hint');
    }
    mapView.updateFeatureVisuals();
    if (autoPan) mapView.zoomToFeature(state.currentTarget);
    onStateChange();
  }

  function selectStudyFeature(feature, event = null, autoZoom = true) {
    state.selectedStudyId = feature.id;
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    if (autoZoom) {
      mapView.zoomToFeature(feature);
    } else if (event) {
      hud.handleFeatureHover(feature, event, true);
    }
    const catStr = hud.getCategoryLabel(feature);
    hud.showToast(
      'info',
      feature.name,
      `${catStr} • ${feature.continent} — ${feature.note}`,
      autoZoom ? 4500 : 4200
    );
  }

  function handleFeatureClick(feature, event) {
    if (state.mode === 'study') {
      selectStudyFeature(feature, event, false);
      return;
    }

    if (!state.currentTarget || state.isAdvancing) return;

    if (state.foundIds.has(feature.id) && feature.id !== state.currentTarget.id) {
      const catStr = hud.getCategoryLabel(feature);
      hud.showToast(
        'info',
        t('toast.alreadyFoundTitle', { name: feature.name, cat: catStr }),
        t('toast.alreadyFoundSub'),
        1600
      );
      return;
    }

    state.totalClicks++;

    if (feature.id === state.currentTarget.id) {
      state.correctClicks++;
      state.foundIds.add(feature.id);

      const isFirstTry = state.wrongForCurrent === 0 && !state.hintActive;
      if (isFirstTry) {
        state.firstTryIds.add(feature.id);
        state.streak++;
        if (state.streak > state.maxStreak) state.maxStreak = state.streak;
        if (state.maxStreak > state.lifetime.bestStreak) {
          state.lifetime.bestStreak = state.maxStreak;
        }
      } else {
        state.streak = 0;
      }

      recordItemOutcome(state, feature.id, isFirstTry ? 'firstTry' : 'found');

      state.hintActive = false;
      state.isAdvancing = true;
      playSound('correct', state.soundEnabled);
      mapView.updateFeatureVisuals();
      hud.updateHUD();
      onStateChange();

      hud.showToast('correct', t('toast.correctTitle', { name: feature.name }), feature.note, 1500);

      advanceTimer = setTimeout(() => {
        advanceTimer = null;
        state.wrongForCurrent = 0;
        state.isAdvancing = false;
        state.currentTarget = state.queue.shift() || null;
        if (!state.currentTarget) {
          finalizeRound();
        }
        hud.updateHUD();
        mapView.updateFeatureVisuals();
        onStateChange();
        if (!state.currentTarget) hud.showSummaryModal();
      }, 550);
    } else {
      state.wrongForCurrent++;
      state.streak = 0;
      state.missedIds.add(state.currentTarget.id);
      recordItemOutcome(state, state.currentTarget.id, 'wrong');
      playSound('wrong', state.soundEnabled);
      mapView.flashWrongElement(feature);
      hud.updateHUD();

      const clickedCat = hud.getCategoryLabel(feature);
      if (state.wrongForCurrent >= 2) {
        activateHint(true, false);
        hud.showToast(
          'wrong',
          t('toast.wrongTitle', { name: feature.name, cat: clickedCat }),
          t('toast.wrongHintSub', { target: state.currentTarget.name }),
          3400
        );
      } else {
        onStateChange();
        hud.showToast(
          'wrong',
          t('toast.wrongTitle', { name: feature.name, cat: clickedCat }),
          t('toast.wrongRetrySub'),
          2200
        );
      }
    }
  }

  function skipCurrentItem() {
    if (!state.currentTarget || state.isAdvancing) return;
    clearPendingAdvance();

    const skipped = state.currentTarget;
    state.missedIds.add(skipped.id);
    recordItemOutcome(state, skipped.id, 'skip');
    state.streak = 0;
    state.hintActive = false;
    state.wrongForCurrent = 0;

    if (state.queue.length > 0) {
      state.queue.push(skipped);
      state.currentTarget = state.queue.shift();
      hud.showToast(
        'info',
        t('toast.skippedTitle', { name: skipped.name }),
        t('toast.skippedSub'),
        1800
      );
    } else {
      state.skippedIds.add(skipped.id);
      state.currentTarget = null;
      finalizeRound();
      hud.showSummaryModal();
    }
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    onStateChange();
  }

  return {
    startNewRound,
    restoreRound,
    clearPendingAdvance,
    activateHint,
    selectStudyFeature,
    handleFeatureClick,
    skipCurrentItem,
  };
}
