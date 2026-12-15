import { getFilteredFeatures } from '../state/store.js';
import { playSound } from '../utils/audio.js';

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createQuizEngine({ state, mapView, hud, sidebar }) {
  function startNewRound(customPool = null) {
    const pool = customPool || getFilteredFeatures(state);
    hud.hideSummaryModal();

    state.roundPool = pool.slice();
    state.queue = shuffle(pool);
    state.foundIds.clear();
    state.missedIds.clear();
    state.firstTryIds.clear();
    state.wrongForCurrent = 0;
    state.hintActive = false;
    state.totalClicks = 0;
    state.correctClicks = 0;
    state.streak = 0;
    state.maxStreak = 0;
    state.isAdvancing = false;
    state.currentTarget = state.queue.shift() || null;

    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
  }

  function activateHint(autoPan = true) {
    if (!state.currentTarget) return;
    state.hintActive = true;
    state.missedIds.add(state.currentTarget.id);
    mapView.updateFeatureVisuals();
    if (autoPan) mapView.zoomToFeature(state.currentTarget);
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
      hud.showToast('info', `Ez itt: ${feature.name} (${catStr})`, 'Ezt már korábban megtaláltad!', 1600);
      return;
    }

    state.totalClicks++;

    if (feature.id === state.currentTarget.id) {
      state.correctClicks++;
      state.foundIds.add(feature.id);

      if (state.wrongForCurrent === 0 && !state.hintActive) {
        state.firstTryIds.add(feature.id);
        state.streak++;
        if (state.streak > state.maxStreak) state.maxStreak = state.streak;
      } else {
        state.streak = 0;
      }

      state.hintActive = false;
      state.isAdvancing = true;
      playSound('correct', state.soundEnabled);
      mapView.updateFeatureVisuals();
      hud.updateHUD();

      hud.showToast('correct', `Helyes! ${feature.name}`, feature.note, 1500);

      setTimeout(() => {
        state.wrongForCurrent = 0;
        state.isAdvancing = false;
        state.currentTarget = state.queue.shift() || null;
        hud.updateHUD();
        mapView.updateFeatureVisuals();
        if (!state.currentTarget) hud.showSummaryModal();
      }, 550);
    } else {
      state.wrongForCurrent++;
      state.streak = 0;
      state.missedIds.add(state.currentTarget.id);
      playSound('wrong', state.soundEnabled);
      mapView.flashWrongElement(feature);
      hud.updateHUD();

      const clickedCat = hud.getCategoryLabel(feature);
      if (state.wrongForCurrent >= 2) {
        activateHint(true);
        hud.showToast(
          'wrong',
          `Ez itt: ${feature.name} (${clickedCat})`,
          `Segítség: a keresett elem (${state.currentTarget.name}) most magenta színnel villog!`,
          3400
        );
      } else {
        hud.showToast(
          'wrong',
          `Ez itt: ${feature.name} (${clickedCat})`,
          'Próbáld újra! (Még 1 rontás után megmutatjuk.)',
          2200
        );
      }
    }
  }

  function skipCurrentItem() {
    if (!state.currentTarget || state.isAdvancing) return;
    const skipped = state.currentTarget;
    state.missedIds.add(skipped.id);
    state.streak = 0;
    state.hintActive = false;
    state.wrongForCurrent = 0;

    if (state.queue.length > 0) {
      state.queue.push(skipped);
      state.currentTarget = state.queue.shift();
      hud.showToast('info', `Kihagyva: ${skipped.name}`, 'Később még visszatér ebben a körben.', 1800);
    } else {
      state.foundIds.add(skipped.id);
      state.currentTarget = null;
      hud.showSummaryModal();
    }
    hud.updateHUD();
    mapView.updateFeatureVisuals();
  }

  return {
    startNewRound,
    activateHint,
    selectStudyFeature,
    handleFeatureClick,
    skipCurrentItem,
  };
}
