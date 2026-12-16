import { t } from '../i18n/index.js';
import {
  computeExamTimeLimit,
  computeHungarianGrade,
  getEffectiveRules,
} from './difficulty.js';
import { buildSmartQueue } from './spacedRepetition.js';
import {
  getFilteredFeatures,
  isExamRunning,
  matchesFilter,
  recordItemOutcome,
  resetExamRuntimeState,
} from '../state/store.js';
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
  let examTimerInterval = null;
  let examPreItemStats = null;

  function snapshotStats(raw) {
    const out = {};
    if (raw) {
      for (const [id, entry] of Object.entries(raw)) {
        out[id] = { ...entry };
      }
    }
    return out;
  }

  function clearPendingAdvance() {
    if (advanceTimer !== null) {
      clearTimeout(advanceTimer);
      advanceTimer = null;
    }
    state.isAdvancing = false;
  }

  function clearExamTimer() {
    if (examTimerInterval !== null) {
      clearInterval(examTimerInterval);
      examTimerInterval = null;
    }
  }

  function clearTimers() {
    clearPendingAdvance();
    clearExamTimer();
  }

  function flushPendingAdvance() {
    clearPendingAdvance();
    if (
      state.mode === 'practice' &&
      state.currentTarget &&
      state.foundIds.has(state.currentTarget.id)
    ) {
      state.currentTarget = state.queue.shift() || null;
      onStateChange();
    }
  }

  function capturePracticeSnapshot() {
    flushPendingAdvance();
    if (state.roundPool.length === 0 && !state.currentTarget) {
      state.practiceSnapshot = null;
      return;
    }
    state.practiceSnapshot = {
      packId: state.pack.id,
      deckId: state.activeDeck ? state.activeDeck.id : null,
      weakSubsetMode: state.weakSubsetMode,
      selectedCat: state.selectedCat,
      selectedSubcat: state.selectedSubcat,
      selectedContinent: state.selectedContinent,
      practiceSubsetIds: state.practiceSubsetIds ? new Set(state.practiceSubsetIds) : null,
      roundPool: state.roundPool.slice(),
      queue: state.queue.slice(),
      currentTarget: state.currentTarget,
      foundIds: new Set(state.foundIds),
      missedIds: new Set(state.missedIds),
      skippedIds: new Set(state.skippedIds),
      firstTryIds: new Set(state.firstTryIds),
      wrongForCurrent: state.wrongForCurrent,
      hintActive: state.hintActive,
      totalClicks: state.totalClicks,
      correctClicks: state.correctClicks,
      streak: state.streak,
      maxStreak: state.maxStreak,
    };
  }

  function restorePracticeSnapshot() {
    const snap = state.practiceSnapshot;
    state.practiceSnapshot = null;
    if (!snap) return false;
    const currentDeckId = state.activeDeck ? state.activeDeck.id : null;
    if (
      snap.packId !== state.pack.id ||
      snap.deckId !== currentDeckId ||
      snap.selectedCat !== state.selectedCat ||
      snap.selectedSubcat !== state.selectedSubcat ||
      snap.selectedContinent !== state.selectedContinent
    ) {
      return false;
    }

    clearTimers();
    resetExamRuntimeState(state);
    state.practiceSubsetIds = snap.practiceSubsetIds ? new Set(snap.practiceSubsetIds) : null;
    state.weakSubsetMode = Boolean(snap.weakSubsetMode);
    state.roundPool = snap.roundPool.slice();
    state.queue = snap.queue.slice();
    state.currentTarget = snap.currentTarget;
    state.foundIds = new Set(snap.foundIds);
    state.missedIds = new Set(snap.missedIds);
    state.skippedIds = new Set(snap.skippedIds);
    state.firstTryIds = new Set(snap.firstTryIds);
    state.wrongForCurrent = snap.wrongForCurrent;
    state.hintActive = snap.hintActive;
    state.totalClicks = snap.totalClicks;
    state.correctClicks = snap.correctClicks;
    state.streak = snap.streak;
    state.maxStreak = snap.maxStreak;
    state.quizFiltersDirty = false;

    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    sidebar.renderDifficultyControls();
    return true;
  }

  function finalizePracticeRound() {
    state.lifetime.completedRounds += 1;
    if (state.maxStreak > state.lifetime.bestStreak) {
      state.lifetime.bestStreak = state.maxStreak;
    }
    const denom = state.totalClicks + state.skippedIds.size;
    if (denom > 0) {
      const acc = Math.round((state.correctClicks / denom) * 100);
      if (acc > state.lifetime.bestAccuracy) {
        state.lifetime.bestAccuracy = acc;
      }
    }
  }

  function startNewRound(
    customPool = null,
    { isPracticeMissed = false, isWeakSpots = false } = {}
  ) {
    clearTimers();
    resetExamRuntimeState(state);
    sidebar.setExamLocked(false);

    const isCustomSubset =
      (isPracticeMissed || isWeakSpots) && Array.isArray(customPool) && customPool.length > 0;
    state.practiceSubsetIds = isCustomSubset ? new Set(customPool.map((f) => f.id)) : null;
    state.weakSubsetMode = Boolean(isWeakSpots && isCustomSubset);
    state.practiceSnapshot = null;
    state.quizFiltersDirty = false;

    const pool = customPool || getFilteredFeatures(state);
    hud.hideSummaryModal();

    state.roundPool = pool.slice();
    if (isWeakSpots) {
      state.queue = pool.slice();
    } else if (state.smartOrder) {
      state.queue = buildSmartQueue(pool, state.itemStats);
    } else {
      state.queue = shuffle(pool);
    }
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
    sidebar.renderDifficultyControls();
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
    const uniquePoolIds = [...new Set(savedRound.roundPoolIds)];
    const roundPool = uniquePoolIds.map((id) => byId.get(id)).filter(Boolean);
    if (roundPool.length === 0 || roundPool.length !== uniquePoolIds.length) return false;

    const restoredPracticeSubset =
      Array.isArray(savedRound.practiceSubsetIds) && savedRound.practiceSubsetIds.length > 0
        ? new Set(savedRound.practiceSubsetIds)
        : null;

    const prevPracticeSubset = state.practiceSubsetIds;
    state.practiceSubsetIds = restoredPracticeSubset;

    const allMatchScope = roundPool.every((f) => matchesFilter(state, f));
    if (!allMatchScope) {
      state.practiceSubsetIds = prevPracticeSubset;
      return false;
    }

    const poolIdSet = new Set(roundPool.map((f) => f.id));
    const foundIds = new Set(
      (Array.isArray(savedRound.foundIds) ? savedRound.foundIds : []).filter((id) => poolIdSet.has(id))
    );
    const missedIds = new Set(
      (Array.isArray(savedRound.missedIds) ? savedRound.missedIds : []).filter((id) => poolIdSet.has(id))
    );
    const skippedIds = new Set(
      (Array.isArray(savedRound.skippedIds) ? savedRound.skippedIds : []).filter(
        (id) => poolIdSet.has(id) && !foundIds.has(id)
      )
    );
    const firstTryIds = new Set(
      (Array.isArray(savedRound.firstTryIds) ? savedRound.firstTryIds : []).filter(
        (id) => foundIds.has(id) && !missedIds.has(id)
      )
    );

    const seenInQueue = new Set();
    const queue = [];
    for (const id of Array.isArray(savedRound.queueIds) ? savedRound.queueIds : []) {
      if (!poolIdSet.has(id) || foundIds.has(id) || skippedIds.has(id) || seenInQueue.has(id)) {
        continue;
      }
      seenInQueue.add(id);
      const feat = byId.get(id);
      if (feat) queue.push(feat);
    }

    let currentTarget =
      typeof savedRound.currentTargetId === 'string' && poolIdSet.has(savedRound.currentTargetId)
        ? byId.get(savedRound.currentTargetId)
        : null;

    while (currentTarget && (foundIds.has(currentTarget.id) || skippedIds.has(currentTarget.id))) {
      currentTarget = queue.shift() || null;
    }

    if (!currentTarget) {
      state.practiceSubsetIds = prevPracticeSubset;
      return false;
    }

    const dedupedQueue = queue.filter((f) => f.id !== currentTarget.id);

    if (foundIds.size + skippedIds.size + dedupedQueue.length + 1 !== roundPool.length) {
      state.practiceSubsetIds = prevPracticeSubset;
      return false;
    }

    clearTimers();
    resetExamRuntimeState(state);
    hud.hideSummaryModal();

    const totalClicks =
      Number.isFinite(savedRound.totalClicks) && savedRound.totalClicks >= 0
        ? Math.floor(savedRound.totalClicks)
        : 0;
    const rawCorrect =
      Number.isFinite(savedRound.correctClicks) && savedRound.correctClicks >= 0
        ? Math.floor(savedRound.correctClicks)
        : 0;
    const streak =
      Number.isFinite(savedRound.streak) && savedRound.streak >= 0
        ? Math.floor(savedRound.streak)
        : 0;
    const rawMaxStreak =
      Number.isFinite(savedRound.maxStreak) && savedRound.maxStreak >= 0
        ? Math.floor(savedRound.maxStreak)
        : 0;

    state.weakSubsetMode = Boolean(savedRound.weakSubsetMode && restoredPracticeSubset);
    state.roundPool = roundPool;
    state.queue = dedupedQueue;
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
    state.totalClicks = totalClicks;
    state.correctClicks = Math.min(totalClicks, rawCorrect);
    state.streak = streak;
    state.maxStreak = Math.max(streak, rawMaxStreak);
    state.quizFiltersDirty = false;

    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    sidebar.renderDifficultyControls();
    return true;
  }

  function finishExam(timedOut = false) {
    clearTimers();
    state.examStatus = 'finished';

    const remaining = [];
    if (state.currentTarget) remaining.push(state.currentTarget);
    for (const item of state.queue) {
      if (item) remaining.push(item);
    }

    let markedTimeoutCount = 0;
    if (timedOut) {
      for (const f of remaining) {
        if (state.foundIds.has(f.id) || state.examWrongIds.has(f.id)) continue;
        state.missedIds.add(f.id);
        state.examWrongIds.add(f.id);
        state.examTimedOutIds.add(f.id);
        recordItemOutcome(state, f.id, 'wrong');
        state.examAnswers.push({
          targetId: f.id,
          clickedId: null,
          correct: false,
          timedOut: true,
        });
        markedTimeoutCount += 1;
      }
      state.currentTarget = null;
      state.queue = [];
      state.streak = 0;
    } else {
      state.currentTarget = null;
    }

    state.examFinishedByTimeout = Boolean(timedOut && markedTimeoutCount > 0);

    const total = state.roundPool.length;
    const pct = total > 0 ? Math.round((state.foundIds.size / total) * 100) : 0;
    const gradeInfo = computeHungarianGrade(pct);

    state.lifetime.completedExams += 1;
    if (gradeInfo.grade > state.lifetime.bestExamGrade) {
      state.lifetime.bestExamGrade = gradeInfo.grade;
    }
    if (pct > state.lifetime.bestExamAccuracy) {
      state.lifetime.bestExamAccuracy = pct;
    }
    if (state.maxStreak > state.lifetime.bestStreak) {
      state.lifetime.bestStreak = state.maxStreak;
    }

    examPreItemStats = null;
    sidebar.setExamLocked(false);
    hud.updateHUD();
    hud.updateTimerDisplay();
    mapView.updateFeatureVisuals();
    onStateChange();

    if (state.mode === 'exam') {
      hud.showSummaryModal();
    }
  }

  function prepareExamIdle() {
    clearTimers();
    resetExamRuntimeState(state);
    state.practiceSubsetIds = null;
    state.weakSubsetMode = false;
    state.roundPool = [];
    state.queue = [];
    state.currentTarget = null;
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
    sidebar.setExamLocked(false);
    hud.hideSummaryModal();
    hud.updateHUD();
    hud.updateTimerDisplay();
    mapView.updateFeatureVisuals();
  }

  function startExam() {
    if (isExamRunning(state)) return false;
    const pool = getFilteredFeatures(state);
    if (pool.length === 0) {
      hud.showToast('wrong', t('exam.setupEmpty'), '', 2400);
      return false;
    }

    clearTimers();
    resetExamRuntimeState(state);
    examPreItemStats = snapshotStats(state.itemStats);
    hud.hideSummaryModal();
    state.practiceSubsetIds = null;
    state.weakSubsetMode = false;
    state.quizFiltersDirty = false;
    state.examStatus = 'running';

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

    state.examTimeLimitSec = state.examTimerEnabled
      ? computeExamTimeLimit(pool.length, state.examTier)
      : 0;
    state.examRemainingSec = state.examTimeLimitSec;
    state.examElapsedSec = 0;
    state.currentTarget = state.queue.shift() || null;

    examTimerInterval = setInterval(() => {
      if (state.mode !== 'exam' || state.examStatus !== 'running') {
        clearExamTimer();
        return;
      }
      state.examElapsedSec += 1;
      if (state.examTimeLimitSec > 0) {
        state.examRemainingSec = Math.max(0, state.examTimeLimitSec - state.examElapsedSec);
      }
      hud.updateTimerDisplay();
      if (state.examTimeLimitSec > 0 && state.examRemainingSec <= 0) {
        finishExam(true);
      }
    }, 1000);

    sidebar.setExamLocked(true);
    sidebar.closeMobileSidebar();
    hud.updateHUD();
    hud.updateTimerDisplay();
    mapView.updateFeatureVisuals();
    return true;
  }

  function abortExam(silent = false) {
    if (examPreItemStats) {
      state.itemStats = snapshotStats(examPreItemStats);
      examPreItemStats = null;
    }
    prepareExamIdle();
    if (!silent) {
      hud.showToast('info', t('exam.abortedTitle'), t('exam.abortedSub'), 2200);
    }
  }

  function activateHint(autoPan = true, recordStat = true) {
    if (!getEffectiveRules(state).allowHint) return;
    if (!state.currentTarget) return;
    const wasHintActive = state.hintActive;
    state.hintActive = true;
    state.streak = 0;
    state.missedIds.add(state.currentTarget.id);
    if (recordStat && !wasHintActive) {
      recordItemOutcome(state, state.currentTarget.id, 'hint');
    }
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.renderDifficultyControls();
    if (autoPan) mapView.zoomToFeature(state.currentTarget);
    onStateChange();
  }

  function selectStudyFeature(feature, _event = null, autoZoom = true) {
    state.selectedStudyId = feature.id;
    mapView.updateFeatureVisuals();
    sidebar.syncStudySelection();
    hud.showStudyDetail(feature);
    if (autoZoom) {
      mapView.zoomToFeature(feature);
    }
  }

  function handleExamClick(feature) {
    if (state.examStatus === 'idle') {
      hud.showToast('info', t('exam.clickStartToast'), t('exam.clickStartSub'), 2000);
      return;
    }
    if (state.examStatus !== 'running' || !state.currentTarget || state.isAdvancing) return;

    if (state.foundIds.has(feature.id)) {
      hud.showToast('info', t('exam.alreadyAnsweredTitle'), t('exam.alreadyAnsweredSub'), 1400);
      return;
    }

    const target = state.currentTarget;
    state.totalClicks += 1;
    const isFinalItem = state.queue.length === 0;

    if (feature.id === target.id) {
      state.correctClicks += 1;
      state.foundIds.add(feature.id);
      state.firstTryIds.add(feature.id);
      state.streak += 1;
      if (state.streak > state.maxStreak) state.maxStreak = state.streak;

      recordItemOutcome(state, feature.id, 'firstTry');
      state.examAnswers.push({
        targetId: target.id,
        clickedId: feature.id,
        correct: true,
        timedOut: false,
      });

      state.isAdvancing = true;
      if (isFinalItem) {
        clearExamTimer();
      }

      playSound('correct', state.soundEnabled);
      mapView.updateFeatureVisuals();
      hud.updateHUD();
      hud.showToast('correct', t('exam.correctToastTitle', { name: feature.name }), '', 1200);

      advanceTimer = setTimeout(() => {
        advanceTimer = null;
        state.isAdvancing = false;
        if (state.mode !== 'exam' || state.examStatus !== 'running') return;
        if (isFinalItem) {
          finishExam(false);
          return;
        }
        state.currentTarget = state.queue.shift() || null;
        hud.updateHUD();
        mapView.updateFeatureVisuals();
      }, 450);
    } else {
      state.streak = 0;
      state.missedIds.add(target.id);
      state.examWrongIds.add(target.id);
      recordItemOutcome(state, target.id, 'wrong');
      state.examAnswers.push({
        targetId: target.id,
        clickedId: feature.id,
        correct: false,
        timedOut: false,
      });

      state.isAdvancing = true;
      if (isFinalItem) {
        clearExamTimer();
      }

      playSound('wrong', state.soundEnabled);
      mapView.flashWrongElement(feature);
      hud.updateHUD();
      sidebar.renderDifficultyControls();

      hud.showToast('wrong', t('exam.wrongToastTitle'), t('exam.wrongToastSub'), 1600);

      advanceTimer = setTimeout(() => {
        advanceTimer = null;
        state.isAdvancing = false;
        if (state.mode !== 'exam' || state.examStatus !== 'running') return;
        if (isFinalItem) {
          finishExam(false);
          return;
        }
        state.currentTarget = state.queue.shift() || null;
        hud.updateHUD();
        mapView.updateFeatureVisuals();
      }, 650);
    }
  }

  function handleFeatureClick(feature, event) {
    if (state.mode === 'study') {
      selectStudyFeature(feature, event, false);
      return;
    }

    if (state.mode === 'exam') {
      handleExamClick(feature);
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

    const rules = getEffectiveRules(state);
    state.totalClicks++;

    if (feature.id === state.currentTarget.id) {
      state.correctClicks++;
      state.foundIds.add(feature.id);

      const isFirstTry =
        state.wrongForCurrent === 0 && !state.hintActive && !state.missedIds.has(feature.id);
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

      state.wrongForCurrent = 0;
      state.hintActive = false;
      state.isAdvancing = true;
      playSound('correct', state.soundEnabled);

      const isFinalItem = state.queue.length === 0;
      if (isFinalItem) {
        state.currentTarget = null;
        finalizePracticeRound();
      }

      mapView.updateFeatureVisuals();
      hud.updateHUD();
      sidebar.renderDifficultyControls();
      onStateChange();

      hud.showToast('correct', t('toast.correctTitle', { name: feature.name }), feature.note, 1500);

      advanceTimer = setTimeout(() => {
        advanceTimer = null;
        state.isAdvancing = false;
        if (isFinalItem) {
          hud.updateHUD();
          mapView.updateFeatureVisuals();
          if (state.mode === 'practice') {
            hud.showSummaryModal();
          }
          return;
        }
        state.currentTarget = state.queue.shift() || null;
        hud.updateHUD();
        mapView.updateFeatureVisuals();
        onStateChange();
      }, 550);
    } else {
      state.wrongForCurrent++;
      state.streak = 0;
      state.missedIds.add(state.currentTarget.id);
      recordItemOutcome(state, state.currentTarget.id, 'wrong');
      playSound('wrong', state.soundEnabled);
      mapView.flashWrongElement(feature);
      hud.updateHUD();
      sidebar.renderDifficultyControls();

      const clickedCat = hud.getCategoryLabel(feature);
      if (rules.autoHintAfter !== null && state.wrongForCurrent >= rules.autoHintAfter) {
        activateHint(true, false);
        hud.showToast(
          'wrong',
          t('toast.wrongTitle', { name: feature.name, cat: clickedCat }),
          t('toast.wrongHintSub', { target: state.currentTarget.name }),
          3400
        );
      } else {
        onStateChange();
        const retrySub =
          rules.autoHintAfter !== null ? t('toast.wrongRetrySub') : t('toast.wrongRetryManualSub');
        hud.showToast(
          'wrong',
          t('toast.wrongTitle', { name: feature.name, cat: clickedCat }),
          retrySub,
          2200
        );
      }
    }
  }

  function skipCurrentItem() {
    if (!getEffectiveRules(state).allowSkip) return;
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
      hud.updateHUD();
      mapView.updateFeatureVisuals();
      sidebar.renderDifficultyControls();
      onStateChange();
    } else {
      state.skippedIds.add(skipped.id);
      state.currentTarget = null;
      finalizePracticeRound();
      hud.updateHUD();
      mapView.updateFeatureVisuals();
      sidebar.renderDifficultyControls();
      onStateChange();
      if (state.mode === 'practice') {
        hud.showSummaryModal();
      }
    }
  }

  return {
    startNewRound,
    restoreRound,
    capturePracticeSnapshot,
    restorePracticeSnapshot,
    prepareExamIdle,
    startExam,
    abortExam,
    finishExam,
    clearTimers,
    clearPendingAdvance,
    flushPendingAdvance,
    activateHint,
    selectStudyFeature,
    handleFeatureClick,
    skipCurrentItem,
  };
}
