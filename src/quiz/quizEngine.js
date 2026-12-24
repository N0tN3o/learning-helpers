import { t } from '../i18n/index.js';
import {
  buildChoiceOptions,
  buildFirstLetterHint,
  findClosestFeatureSuggestion,
  isExactMatchForAnyFeature,
  matchFeatureAnswer,
} from './answerMatcher.js';
import {
  computeHungarianGrade,
  getEffectiveRules,
  resolveExamTimeLimitSec,
} from './difficulty.js';
import { sampleExamPool } from './examSampler.js';
import { buildSmartQueue } from './spacedRepetition.js';
import { buildRoundSessionKey } from '../state/storage.js';
import {
  getFilteredFeatures,
  isExamRunning,
  isQuizLikeMode,
  isReverseMode,
  matchesFilter,
  recordItemOutcome,
  resetExamRuntimeState,
} from '../state/store.js';
import { playSound } from '../utils/audio.js';
import { capFeatureIds, getDeckSource, getPresetPackTitle } from '../utils/analytics.js';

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
  onAnalyticsEvent = () => {},
}) {
  let advanceTimer = null;
  let examTimerInterval = null;
  let examPreItemStats = null;
  const roundChoicesByTargetId = new Map();
  const studyViewedIds = new Set();
  let studySessionPackId = null;
  let studySessionPackTitle = null;
  let studySessionSubjectId = null;

  function flushStudySession(reason = 'mode_changed') {
    if (studyViewedIds.size === 0) return false;
    const count = studyViewedIds.size;
    const packId = studySessionPackId || state.pack?.id || null;
    const packTitle = studySessionPackTitle ?? getPresetPackTitle(state.pack);
    const subjectId = studySessionSubjectId || state.pack?.subject || 'geography';
    studyViewedIds.clear();
    studySessionPackId = null;
    studySessionPackTitle = null;
    studySessionSubjectId = null;
    onAnalyticsEvent('study_session_ended', {
      pack_id: packId,
      pack_title: packTitle,
      subject_id: subjectId,
      items_viewed_count: count,
      level: state.selectedLevel,
      deck_source: getDeckSource(state.activeDeck),
      reason,
    });
    return true;
  }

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

  function prepareCurrentTarget(autoZoom = true, { preserveChoices = false } = {}) {
    state.questionSeq += 1;
    state.pendingSpellcheck = null;
    if (!preserveChoices) {
      state.eliminatedChoiceIds.clear();
      if (state.currentTarget && state.questionType === 'identify-choice') {
        const cached = roundChoicesByTargetId.get(state.currentTarget.id);
        if (cached) {
          state.currentChoices = cached.slice();
        } else {
          const generated = buildChoiceOptions(state.currentTarget, state.features, 4);
          roundChoicesByTargetId.set(state.currentTarget.id, generated.slice());
          state.currentChoices = generated;
        }
      } else {
        state.currentChoices = [];
      }
    }
    if (autoZoom && state.currentTarget && isReverseMode(state) && state.mode !== 'study') {
      mapView.zoomToFeature(state.currentTarget, { maxScale: 7.5 });
    }
  }

  function focusCurrentTarget() {
    if (state.currentTarget) {
      mapView.zoomToFeature(state.currentTarget, { maxScale: 7.5 });
    }
  }

  function advanceToNextOrGate(autoZoom = true) {
    if (state.queue.length > 0) {
      state.currentTarget = state.queue.shift();
      prepareCurrentTarget(autoZoom);
      return 'next';
    }
    if (state.skippedQueue.length > 0 && !state.skippedReviewStarted) {
      state.skippedReviewGate = true;
      state.currentTarget = null;
      state.currentChoices = [];
      state.eliminatedChoiceIds.clear();
      state.hintActive = false;
      state.wrongForCurrent = 0;
      state.pendingSpellcheck = null;
      return 'gate';
    }
    if (state.skippedQueue.length > 0) {
      state.currentTarget = state.skippedQueue.shift();
      prepareCurrentTarget(autoZoom);
      return 'next';
    }
    state.currentTarget = null;
    state.currentChoices = [];
    return 'done';
  }

  function flushPendingAdvance() {
    clearPendingAdvance();
    if (
      state.mode === 'practice' &&
      state.currentTarget &&
      state.foundIds.has(state.currentTarget.id)
    ) {
      advanceToNextOrGate(false);
      onStateChange();
    }
  }

  function buildCurrentRoundScope() {
    return Object.freeze({
      packId: state.pack.id,
      deckId: state.activeDeck ? state.activeDeck.id : null,
      isSharedDeck: Boolean(state.activeDeck?.isShared),
      questionType: state.questionType,
      selectedLevel: state.selectedLevel || 'all',
      selectedCat: state.selectedCat,
      selectedSubcat: state.selectedSubcat,
      selectedContinent: state.selectedContinent,
      weakSubsetMode: Boolean(state.weakSubsetMode),
      skippedSubsetMode: Boolean(state.skippedSubsetMode),
      hasSubset: Boolean(state.practiceSubsetIds && state.practiceSubsetIds.size > 0),
      sessionKey: buildRoundSessionKey(state),
    });
  }

  function capturePracticeSnapshot() {
    flushPendingAdvance();
    if (state.roundPool.length === 0 && !state.currentTarget && !state.skippedReviewGate) {
      state.practiceSnapshot = null;
      return;
    }
    state.practiceSnapshot = {
      packId: state.pack.id,
      deckId: state.activeDeck ? state.activeDeck.id : null,
      questionType: state.questionType,
      selectedLevel: state.selectedLevel || 'all',
      weakSubsetMode: state.weakSubsetMode,
      skippedSubsetMode: state.skippedSubsetMode,
      selectedCat: state.selectedCat,
      selectedSubcat: state.selectedSubcat,
      selectedContinent: state.selectedContinent,
      practiceSubsetIds: state.practiceSubsetIds ? new Set(state.practiceSubsetIds) : null,
      roundScope: state.roundScope ? { ...state.roundScope } : buildCurrentRoundScope(),
      roundPool: state.roundPool.slice(),
      queue: state.queue.slice(),
      skippedQueue: state.skippedQueue.slice(),
      skippedReviewGate: state.skippedReviewGate,
      skippedReviewStarted: state.skippedReviewStarted,
      currentTarget: state.currentTarget,
      currentChoices: state.currentChoices.slice(),
      eliminatedChoiceIds: new Set(state.eliminatedChoiceIds),
      foundIds: new Set(state.foundIds),
      missedIds: new Set(state.missedIds),
      skippedIds: new Set(state.skippedIds),
      everSkippedIds: new Set(state.everSkippedIds),
      firstTryIds: new Set(state.firstTryIds),
      wrongForCurrent: state.wrongForCurrent,
      hintActive: state.hintActive,
      roundHintsUsed: state.roundHintsUsed || 0,
      roundManualHintsUsed: state.roundManualHintsUsed || 0,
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
      snap.questionType !== state.questionType ||
      (snap.selectedLevel || 'all') !== (state.selectedLevel || 'all') ||
      snap.selectedCat !== state.selectedCat ||
      snap.selectedSubcat !== state.selectedSubcat ||
      snap.selectedContinent !== state.selectedContinent
    ) {
      return false;
    }

    clearTimers();
    roundChoicesByTargetId.clear();
    resetExamRuntimeState(state);
    state.practiceSubsetIds = snap.practiceSubsetIds ? new Set(snap.practiceSubsetIds) : null;
    state.weakSubsetMode = Boolean(snap.weakSubsetMode);
    state.skippedSubsetMode = Boolean(snap.skippedSubsetMode);
    state.roundScope = snap.roundScope ? Object.freeze({ ...snap.roundScope }) : buildCurrentRoundScope();
    state.roundPool = snap.roundPool.slice();
    state.queue = snap.queue.slice();
    state.skippedQueue = Array.isArray(snap.skippedQueue) ? snap.skippedQueue.slice() : [];
    state.skippedReviewGate = Boolean(snap.skippedReviewGate);
    state.skippedReviewStarted = Boolean(snap.skippedReviewStarted);
    state.currentTarget = snap.currentTarget;
    state.foundIds = new Set(snap.foundIds);
    state.missedIds = new Set(snap.missedIds);
    state.skippedIds = new Set(snap.skippedIds);
    state.everSkippedIds = new Set(snap.everSkippedIds || []);
    state.firstTryIds = new Set(snap.firstTryIds);
    state.wrongForCurrent = snap.wrongForCurrent;
    state.hintActive = snap.hintActive;
    state.roundHintsUsed = snap.roundHintsUsed || 0;
    state.roundManualHintsUsed = snap.roundManualHintsUsed || 0;
    state.totalClicks = snap.totalClicks;
    state.correctClicks = snap.correctClicks;
    state.streak = snap.streak;
    state.maxStreak = snap.maxStreak;
    state.quizFiltersDirty = false;

    const hasSavedChoices =
      state.questionType === 'identify-choice' &&
      Array.isArray(snap.currentChoices) &&
      snap.currentChoices.length > 0 &&
      state.currentTarget &&
      snap.currentChoices.some((c) => c.id === state.currentTarget.id);
    if (hasSavedChoices) {
      state.currentChoices = snap.currentChoices.slice();
      roundChoicesByTargetId.set(state.currentTarget.id, snap.currentChoices.slice());
      state.eliminatedChoiceIds = new Set(snap.eliminatedChoiceIds);
    }

    prepareCurrentTarget(true, { preserveChoices: hasSavedChoices });
    hud.renderLegend();
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    sidebar.renderDifficultyControls();
    return true;
  }

  function finalizePracticeRound() {
    const total = state.roundPool.length;
    const denom = state.totalClicks + state.skippedIds.size;
    const acc = denom > 0 ? Math.round((state.correctClicks / denom) * 100) : 0;

    onAnalyticsEvent('practice_round_completed', {
      pack_id: state.pack?.id || null,
      pack_title: getPresetPackTitle(state.pack),
      subject_id: state.pack?.subject || 'geography',
      question_type: state.questionType,
      practice_tier: state.practiceTier,
      level: state.selectedLevel,
      item_count: total,
      accuracy: acc,
      max_streak: state.maxStreak,
      hints_used: state.roundHintsUsed || 0,
      manual_hints_used: state.roundManualHintsUsed || 0,
      skipped_count: state.skippedIds.size,
      ever_skipped_count: state.everSkippedIds.size,
      missed_count: state.missedIds.size,
      missed_feature_ids: capFeatureIds(state.missedIds),
      is_subset_drill: Boolean(state.practiceSubsetIds),
      is_custom_deck: Boolean(state.activeDeck),
      deck_source: getDeckSource(state.activeDeck),
    });

    // Remedial subset drills (weak spots, missed, skipped) clear mastery stats
    // without inflating completed round counts or full-round best accuracy.
    if (state.practiceSubsetIds) {
      return;
    }
    state.lifetime.completedRounds += 1;
    if (state.maxStreak > state.lifetime.bestStreak) {
      state.lifetime.bestStreak = state.maxStreak;
    }
    if (denom > 0 && acc > state.lifetime.bestAccuracy) {
      state.lifetime.bestAccuracy = acc;
    }
  }

  function startNewRound(
    customPool = null,
    {
      isPracticeMissed = false,
      isWeakSpots = false,
      isPracticeSkipped = false,
      abandonReason = 'restarted',
    } = {}
  ) {
    const hadActivePracticeRound =
      state.mode === 'practice' &&
      state.roundPool.length > 0 &&
      (state.foundIds.size > 0 || state.totalClicks > 0 || state.everSkippedIds.size > 0) &&
      (state.currentTarget !== null ||
        state.skippedReviewGate ||
        state.queue.length > 0 ||
        state.skippedQueue.length > 0);
    if (hadActivePracticeRound) {
      const prevTotal = state.roundPool.length;
      const prevScope = state.roundScope;
      const prevDeckSource = prevScope
        ? prevScope.isSharedDeck
          ? 'shared_deck'
          : prevScope.deckId
            ? 'custom_deck'
            : 'preset'
        : getDeckSource(state.activeDeck);
      onAnalyticsEvent('practice_round_abandoned', {
        pack_id: prevScope?.packId || state.pack?.id || null,
        pack_title: getPresetPackTitle(state.pack),
        subject_id: state.pack?.subject || 'geography',
        question_type: prevScope?.questionType || state.questionType,
        practice_tier: state.practiceTier,
        level: prevScope?.selectedLevel || state.selectedLevel,
        item_count: prevTotal,
        found_count: state.foundIds.size,
        skipped_count: state.skippedIds.size,
        ever_skipped_count: state.everSkippedIds.size,
        hints_used: state.roundHintsUsed || 0,
        manual_hints_used: state.roundManualHintsUsed || 0,
        missed_count: state.missedIds.size,
        missed_feature_ids: capFeatureIds(state.missedIds),
        completion_pct: prevTotal > 0 ? Math.round((state.foundIds.size / prevTotal) * 100) : 0,
        is_subset_drill: prevScope ? Boolean(prevScope.hasSubset) : Boolean(state.practiceSubsetIds),
        is_custom_deck: prevScope
          ? Boolean(prevScope.deckId || prevScope.isSharedDeck)
          : Boolean(state.activeDeck),
        deck_source: prevDeckSource,
        reason: abandonReason,
      });
    }

    clearTimers();
    roundChoicesByTargetId.clear();
    resetExamRuntimeState(state);
    sidebar.setExamLocked(false);

    const isCustomSubset =
      (isPracticeMissed || isWeakSpots || isPracticeSkipped) &&
      Array.isArray(customPool) &&
      customPool.length > 0;
    state.practiceSubsetIds = isCustomSubset ? new Set(customPool.map((f) => f.id)) : null;
    state.weakSubsetMode = Boolean(isWeakSpots && isCustomSubset);
    state.skippedSubsetMode = Boolean(isPracticeSkipped && isCustomSubset);
    state.practiceSnapshot = null;
    state.quizFiltersDirty = false;

    const pool = customPool || getFilteredFeatures(state);
    hud.hideSummaryModal();

    state.roundScope = buildCurrentRoundScope();
    state.roundPool = pool.slice();
    state.skippedQueue = [];
    state.skippedReviewGate = false;
    state.skippedReviewStarted = false;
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
    state.everSkippedIds.clear();
    state.firstTryIds.clear();
    state.wrongForCurrent = 0;
    state.hintActive = false;
    state.roundHintsUsed = 0;
    state.roundManualHintsUsed = 0;
    state.totalClicks = 0;
    state.correctClicks = 0;
    state.streak = 0;
    state.maxStreak = 0;
    state.currentTarget = state.queue.shift() || null;

    prepareCurrentTarget(true);
    hud.renderLegend();
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    sidebar.renderDifficultyControls();
    onStateChange();

    if (pool.length > 0) {
      const subsetType = isWeakSpots
        ? 'weak_spots'
        : isPracticeMissed
          ? 'missed'
          : isPracticeSkipped
            ? 'skipped'
            : null;
      onAnalyticsEvent('practice_round_started', {
        pack_id: state.pack?.id || null,
        pack_title: getPresetPackTitle(state.pack),
        subject_id: state.pack?.subject || 'geography',
        question_type: state.questionType,
        practice_tier: state.practiceTier,
        level: state.selectedLevel,
        item_count: pool.length,
        is_subset_drill: Boolean(state.practiceSubsetIds),
        subset_type: subsetType,
        is_custom_deck: Boolean(state.activeDeck),
        deck_source: getDeckSource(state.activeDeck),
      });
      if (isCustomSubset && subsetType) {
        onAnalyticsEvent('remedial_drill_started', {
          pack_id: state.pack?.id || null,
          pack_title: getPresetPackTitle(state.pack),
          subject_id: state.pack?.subject || 'geography',
          drill_type: subsetType,
          question_type: state.questionType,
          practice_tier: state.practiceTier,
          level: state.selectedLevel,
          item_count: pool.length,
          deck_source: getDeckSource(state.activeDeck),
        });
      }
    }
  }

  function restoreRound(savedRound) {
    if (!savedRound || !Array.isArray(savedRound.roundPoolIds) || savedRound.roundPoolIds.length === 0) {
      return false;
    }

    if (savedRound.isSharedDeck) return false;
    if ((savedRound.questionType || 'find') !== state.questionType) {
      return false;
    }
    if ('deckId' in savedRound) {
      const currentDeckId = state.activeDeck ? state.activeDeck.id : null;
      if (
        savedRound.deckId !== currentDeckId ||
        (savedRound.selectedLevel || 'all') !== (state.selectedLevel || 'all') ||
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

    const seenInQueues = new Set();
    const queue = [];
    for (const id of Array.isArray(savedRound.queueIds) ? savedRound.queueIds : []) {
      if (!poolIdSet.has(id) || foundIds.has(id) || skippedIds.has(id) || seenInQueues.has(id)) {
        continue;
      }
      seenInQueues.add(id);
      const feat = byId.get(id);
      if (feat) queue.push(feat);
    }

    const skippedQueue = [];
    for (const id of Array.isArray(savedRound.skippedQueueIds) ? savedRound.skippedQueueIds : []) {
      if (!poolIdSet.has(id) || foundIds.has(id) || skippedIds.has(id) || seenInQueues.has(id)) {
        continue;
      }
      seenInQueues.add(id);
      const feat = byId.get(id);
      if (feat) skippedQueue.push(feat);
    }

    let currentTarget =
      typeof savedRound.currentTargetId === 'string' && poolIdSet.has(savedRound.currentTargetId)
        ? byId.get(savedRound.currentTargetId)
        : null;

    const wantsGate = Boolean(savedRound.skippedReviewGate) && !currentTarget;
    let enteredGate = false;
    if (!wantsGate) {
      while (currentTarget && (foundIds.has(currentTarget.id) || skippedIds.has(currentTarget.id))) {
        if (queue.length > 0) {
          currentTarget = queue.shift();
        } else if (skippedQueue.length > 0 && !savedRound.skippedReviewStarted) {
          currentTarget = null;
          enteredGate = true;
          break;
        } else {
          currentTarget = skippedQueue.shift() || null;
        }
      }
    }

    const isGate = wantsGate || enteredGate;
    if (isGate) {
      if (
        queue.length !== 0 ||
        skippedQueue.length === 0 ||
        foundIds.size + skippedIds.size + skippedQueue.length !== roundPool.length
      ) {
        state.practiceSubsetIds = prevPracticeSubset;
        return false;
      }
    } else if (!currentTarget) {
      state.practiceSubsetIds = prevPracticeSubset;
      return false;
    }

    const dedupedQueue = currentTarget ? queue.filter((f) => f.id !== currentTarget.id) : queue;
    const dedupedSkippedQueue = currentTarget
      ? skippedQueue.filter((f) => f.id !== currentTarget.id)
      : skippedQueue;

    if (
      foundIds.size +
        skippedIds.size +
        dedupedQueue.length +
        dedupedSkippedQueue.length +
        (currentTarget ? 1 : 0) !==
      roundPool.length
    ) {
      state.practiceSubsetIds = prevPracticeSubset;
      return false;
    }

    const everSkippedIds = new Set(
      (Array.isArray(savedRound.everSkippedIds) ? savedRound.everSkippedIds : []).filter((id) =>
        poolIdSet.has(id)
      )
    );
    skippedIds.forEach((id) => everSkippedIds.add(id));
    dedupedSkippedQueue.forEach((f) => everSkippedIds.add(f.id));

    clearTimers();
    roundChoicesByTargetId.clear();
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
    state.skippedSubsetMode = Boolean(savedRound.skippedSubsetMode && restoredPracticeSubset);
    state.roundScope = buildCurrentRoundScope();
    state.roundPool = roundPool;
    state.queue = dedupedQueue;
    state.skippedQueue = dedupedSkippedQueue;
    state.skippedReviewGate = isGate;
    state.skippedReviewStarted = Boolean(savedRound.skippedReviewStarted && !isGate);
    state.currentTarget = currentTarget;
    state.foundIds = foundIds;
    state.missedIds = missedIds;
    state.skippedIds = skippedIds;
    state.everSkippedIds = everSkippedIds;
    state.firstTryIds = new Set([...firstTryIds].filter((id) => !everSkippedIds.has(id)));
    state.wrongForCurrent =
      Number.isFinite(savedRound.wrongForCurrent) && savedRound.wrongForCurrent >= 0
        ? Math.floor(savedRound.wrongForCurrent)
        : 0;
    state.hintActive = Boolean(savedRound.hintActive);
    state.roundHintsUsed = 0;
    state.roundManualHintsUsed = 0;
    state.totalClicks = totalClicks;
    state.correctClicks = Math.min(totalClicks, rawCorrect);
    state.streak = streak;
    state.maxStreak = Math.max(streak, rawMaxStreak);
    state.quizFiltersDirty = false;

    prepareCurrentTarget(state.mode === 'practice');
    hud.renderLegend();
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    sidebar.renderDifficultyControls();
    return true;
  }

  function restoreCompletedRound(savedCompleted) {
    if (
      !savedCompleted ||
      savedCompleted.completed !== true ||
      !Array.isArray(savedCompleted.roundPoolIds) ||
      savedCompleted.roundPoolIds.length === 0 ||
      savedCompleted.isSharedDeck
    ) {
      return false;
    }

    if ((savedCompleted.questionType || 'find') !== state.questionType) {
      return false;
    }
    if ('deckId' in savedCompleted) {
      const currentDeckId = state.activeDeck ? state.activeDeck.id : null;
      if (
        savedCompleted.deckId !== currentDeckId ||
        (savedCompleted.selectedLevel || 'all') !== (state.selectedLevel || 'all') ||
        savedCompleted.selectedCat !== state.selectedCat ||
        savedCompleted.selectedSubcat !== state.selectedSubcat ||
        savedCompleted.selectedContinent !== state.selectedContinent
      ) {
        return false;
      }
    }

    const byId = new Map(state.features.map((f) => [f.id, f]));
    const uniquePoolIds = [...new Set(savedCompleted.roundPoolIds)];
    const roundPool = uniquePoolIds.map((id) => byId.get(id)).filter(Boolean);
    if (roundPool.length === 0 || roundPool.length !== uniquePoolIds.length) {
      return false;
    }

    const restoredPracticeSubset =
      Array.isArray(savedCompleted.practiceSubsetIds) && savedCompleted.practiceSubsetIds.length > 0
        ? new Set(savedCompleted.practiceSubsetIds)
        : null;

    const prevPracticeSubset = state.practiceSubsetIds;
    state.practiceSubsetIds = restoredPracticeSubset;
    if (!roundPool.every((f) => matchesFilter(state, f))) {
      state.practiceSubsetIds = prevPracticeSubset;
      return false;
    }

    const poolIdSet = new Set(roundPool.map((f) => f.id));
    const foundIds = new Set(
      (Array.isArray(savedCompleted.foundIds) ? savedCompleted.foundIds : []).filter((id) =>
        poolIdSet.has(id)
      )
    );
    const missedIds = new Set(
      (Array.isArray(savedCompleted.missedIds) ? savedCompleted.missedIds : []).filter((id) =>
        poolIdSet.has(id)
      )
    );
    const skippedIds = new Set(
      (Array.isArray(savedCompleted.skippedIds) ? savedCompleted.skippedIds : []).filter(
        (id) => poolIdSet.has(id) && !foundIds.has(id)
      )
    );
    if (foundIds.size + skippedIds.size === 0) {
      state.practiceSubsetIds = prevPracticeSubset;
      return false;
    }

    const everSkippedIds = new Set(
      (Array.isArray(savedCompleted.everSkippedIds) ? savedCompleted.everSkippedIds : []).filter(
        (id) => poolIdSet.has(id)
      )
    );
    for (const id of skippedIds) everSkippedIds.add(id);

    const firstTryIds = new Set(
      (Array.isArray(savedCompleted.firstTryIds) ? savedCompleted.firstTryIds : []).filter(
        (id) => foundIds.has(id) && !missedIds.has(id) && !everSkippedIds.has(id)
      )
    );

    const totalClicks =
      Number.isFinite(savedCompleted.totalClicks) && savedCompleted.totalClicks >= 0
        ? Math.floor(savedCompleted.totalClicks)
        : 0;
    const rawCorrect =
      Number.isFinite(savedCompleted.correctClicks) && savedCompleted.correctClicks >= 0
        ? Math.floor(savedCompleted.correctClicks)
        : 0;
    const streak =
      Number.isFinite(savedCompleted.streak) && savedCompleted.streak >= 0
        ? Math.floor(savedCompleted.streak)
        : 0;
    const rawMaxStreak =
      Number.isFinite(savedCompleted.maxStreak) && savedCompleted.maxStreak >= 0
        ? Math.floor(savedCompleted.maxStreak)
        : 0;

    clearTimers();
    roundChoicesByTargetId.clear();
    resetExamRuntimeState(state);

    state.weakSubsetMode = Boolean(savedCompleted.weakSubsetMode && restoredPracticeSubset);
    state.skippedSubsetMode = Boolean(savedCompleted.skippedSubsetMode && restoredPracticeSubset);
    state.roundScope = buildCurrentRoundScope();
    state.roundPool = roundPool;
    state.queue = [];
    state.skippedQueue = [];
    state.skippedReviewGate = false;
    state.skippedReviewStarted = false;
    state.currentTarget = null;
    state.currentChoices = [];
    state.eliminatedChoiceIds.clear();
    state.foundIds = foundIds;
    state.missedIds = missedIds;
    state.skippedIds = skippedIds;
    state.everSkippedIds = everSkippedIds;
    state.firstTryIds = firstTryIds;
    state.wrongForCurrent = 0;
    state.hintActive = false;
    state.roundHintsUsed = 0;
    state.roundManualHintsUsed = 0;
    state.totalClicks = totalClicks;
    state.correctClicks = Math.min(totalClicks, rawCorrect);
    state.streak = streak;
    state.maxStreak = Math.max(streak, rawMaxStreak);
    state.quizFiltersDirty = false;

    hud.renderLegend();
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    sidebar.renderDifficultyControls();
    hud.showSummaryModal();
    return true;
  }

  function isSkipSessionActive() {
    return (
      (state.mode === 'practice' || (state.mode === 'exam' && state.examStatus === 'running')) &&
      getEffectiveRules(state).allowSkip
    );
  }

  function finishExam(timedOut = false) {
    clearTimers();
    state.examStatus = 'finished';

    const remaining = [];
    if (state.currentTarget) remaining.push(state.currentTarget);
    for (const item of state.queue) {
      if (item) remaining.push(item);
    }
    for (const item of state.skippedQueue) {
      if (item) remaining.push(item);
    }

    let markedTimeoutCount = 0;
    if (timedOut) {
      for (const f of remaining) {
        if (
          state.foundIds.has(f.id) ||
          state.examWrongIds.has(f.id) ||
          state.skippedIds.has(f.id)
        ) {
          continue;
        }
        state.missedIds.add(f.id);
        state.examWrongIds.add(f.id);
        state.examTimedOutIds.add(f.id);
        recordItemOutcome(state, f.id, 'wrong');
        state.examAnswers.push({
          targetId: f.id,
          clickedId: null,
          typedAnswer: null,
          questionType: state.questionType,
          correct: false,
          timedOut: true,
        });
        markedTimeoutCount += 1;
      }
      state.currentTarget = null;
      state.queue = [];
      state.skippedQueue = [];
      state.streak = 0;
    } else {
      state.currentTarget = null;
      state.skippedQueue = [];
    }

    state.currentChoices = [];
    roundChoicesByTargetId.clear();
    state.eliminatedChoiceIds.clear();
    state.pendingSpellcheck = null;
    state.skippedReviewGate = false;
    state.skippedReviewStarted = false;
    state.examFinishedByTimeout = Boolean(timedOut && markedTimeoutCount > 0);

    const total = state.roundPool.length;
    const pct = total > 0 ? Math.round((state.foundIds.size / total) * 100) : 0;
    const gradeInfo = computeHungarianGrade(pct);

    onAnalyticsEvent('exam_completed', {
      pack_id: state.pack?.id || null,
      pack_title: getPresetPackTitle(state.pack),
      subject_id: state.pack?.subject || 'geography',
      question_type: state.questionType,
      exam_tier: state.examTier,
      timer_mode: state.examTimerMode,
      item_count: total,
      correct_count: state.foundIds.size,
      wrong_count: state.examWrongIds.size,
      skipped_count: state.skippedIds.size,
      timed_out_count: state.examTimedOutIds.size,
      missed_feature_ids: capFeatureIds(state.examWrongIds),
      skipped_feature_ids: capFeatureIds(state.skippedIds),
      accuracy: pct,
      grade: gradeInfo.grade,
      timed_out: Boolean(timedOut),
      elapsed_sec: state.examElapsedSec || 0,
      level: state.selectedLevel,
      preset_label: state.examActivePresetLabel,
      exam_config_source: state.examActivePresetLabel ? 'preset' : 'custom',
      is_custom_deck: Boolean(state.activeDeck),
      deck_source: getDeckSource(state.activeDeck),
    });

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
    hud.renderLegend();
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
    roundChoicesByTargetId.clear();
    resetExamRuntimeState(state);
    state.practiceSubsetIds = null;
    state.weakSubsetMode = false;
    state.skippedSubsetMode = false;
    state.roundScope = null;
    state.roundPool = [];
    state.queue = [];
    state.skippedQueue = [];
    state.skippedReviewGate = false;
    state.skippedReviewStarted = false;
    state.currentTarget = null;
    state.foundIds.clear();
    state.missedIds.clear();
    state.skippedIds.clear();
    state.everSkippedIds.clear();
    state.firstTryIds.clear();
    state.wrongForCurrent = 0;
    state.hintActive = false;
    state.totalClicks = 0;
    state.correctClicks = 0;
    state.streak = 0;
    state.maxStreak = 0;
    sidebar.setExamLocked(false);
    hud.hideSummaryModal();
    hud.renderLegend();
    hud.updateHUD();
    hud.updateTimerDisplay();
    mapView.updateFeatureVisuals();
  }

  function startExam(options = {}) {
    if (isExamRunning(state)) return false;
    const availablePool = getFilteredFeatures(state);
    if (availablePool.length === 0) {
      hud.showToast('wrong', t('exam.setupEmpty'), '', 2400);
      return false;
    }

    const sampledPool = sampleExamPool(
      availablePool,
      options.questionCount ?? state.examQuestionCount
    );

    clearTimers();
    roundChoicesByTargetId.clear();
    resetExamRuntimeState(state);
    examPreItemStats = snapshotStats(state.itemStats);
    hud.hideSummaryModal();
    state.practiceSubsetIds = null;
    state.weakSubsetMode = false;
    state.skippedSubsetMode = false;
    state.quizFiltersDirty = false;
    state.examStatus = 'running';
    state.examActivePresetLabel =
      typeof options.presetLabel === 'string' && options.presetLabel.trim()
        ? options.presetLabel.trim()
        : null;
    state.roundScope = null;

    state.roundPool = sampledPool.slice();
    state.queue = sampledPool.slice();
    state.skippedQueue = [];
    state.skippedReviewGate = false;
    state.skippedReviewStarted = false;
    state.foundIds.clear();
    state.missedIds.clear();
    state.skippedIds.clear();
    state.everSkippedIds.clear();
    state.firstTryIds.clear();
    state.wrongForCurrent = 0;
    state.hintActive = false;
    state.roundHintsUsed = 0;
    state.roundManualHintsUsed = 0;
    state.totalClicks = 0;
    state.correctClicks = 0;
    state.streak = 0;
    state.maxStreak = 0;

    state.examTimeLimitSec = resolveExamTimeLimitSec({
      itemCount: sampledPool.length,
      tierId: state.examTier,
      timerMode: state.examTimerMode,
      fixedTimeSec: state.examFixedTimeSec,
    });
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

    prepareCurrentTarget(true);
    sidebar.setExamLocked(true);
    sidebar.closeMobileSidebar();
    hud.renderLegend();
    hud.updateHUD();
    hud.updateTimerDisplay();
    mapView.updateFeatureVisuals();
    onAnalyticsEvent('exam_started', {
      pack_id: state.pack?.id || null,
      pack_title: getPresetPackTitle(state.pack),
      subject_id: state.pack?.subject || 'geography',
      question_type: state.questionType,
      exam_tier: state.examTier,
      timer_mode: state.examTimerMode,
      item_count: sampledPool.length,
      level: state.selectedLevel,
      preset_label: state.examActivePresetLabel,
      exam_config_source: state.examActivePresetLabel ? 'preset' : 'custom',
      is_custom_deck: Boolean(state.activeDeck),
      deck_source: getDeckSource(state.activeDeck),
    });
    return true;
  }

  function abortExam(silent = false) {
    if (state.examStatus === 'running') {
      onAnalyticsEvent('exam_aborted', {
        pack_id: state.pack?.id || null,
        pack_title: getPresetPackTitle(state.pack),
        subject_id: state.pack?.subject || 'geography',
        question_type: state.questionType,
        exam_tier: state.examTier,
        timer_mode: state.examTimerMode,
        item_count: state.roundPool.length,
        answered_count: state.examAnswers.length,
        correct_count: state.foundIds.size,
        wrong_count: state.examWrongIds.size,
        skipped_count: state.skippedIds.size,
        missed_feature_ids: capFeatureIds(state.examWrongIds),
        elapsed_sec: state.examElapsedSec || 0,
        level: state.selectedLevel,
        preset_label: state.examActivePresetLabel,
        exam_config_source: state.examActivePresetLabel ? 'preset' : 'custom',
        is_custom_deck: Boolean(state.activeDeck),
        deck_source: getDeckSource(state.activeDeck),
        reason: silent ? 'navigated_away' : 'user_aborted',
      });
    }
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

    const target = state.currentTarget;
    const wasHintActive = state.hintActive;
    state.hintActive = true;
    state.streak = 0;
    state.missedIds.add(target.id);
    if (!wasHintActive) {
      state.roundHintsUsed = (state.roundHintsUsed || 0) + 1;
      if (recordStat) {
        state.roundManualHintsUsed = (state.roundManualHintsUsed || 0) + 1;
      }
    }
    if (recordStat && !wasHintActive) {
      recordItemOutcome(state, target.id, 'hint');
    }

    if (state.questionType === 'identify-choice') {
      const remainingWrong = state.currentChoices.filter(
        (c) => c.id !== target.id && !state.eliminatedChoiceIds.has(c.id)
      );
      if (remainingWrong.length >= 2) {
        const toRemove = Math.min(2, remainingWrong.length - 1);
        for (let i = 0; i < toRemove; i++) {
          state.eliminatedChoiceIds.add(remainingWrong[i].id);
        }
        hud.showToast(
          'hint',
          t('toast.reverseHintChoiceTitle'),
          t('toast.reverseHintChoiceSub'),
          2600
        );
      } else {
        hud.showToast(
          'hint',
          t('toast.reverseHintRevealTitle', { name: target.name }),
          t('toast.reverseHintRevealSub'),
          3200
        );
      }
      hud.updateHUD();
      sidebar.renderDifficultyControls();
      onStateChange();
      return;
    }

    if (state.questionType === 'identify-type') {
      if (!wasHintActive) {
        hud.showToast(
          'hint',
          t('toast.reverseHintTypeTitle', { hint: buildFirstLetterHint(target) }),
          t('toast.reverseHintTypeSub'),
          3400
        );
      } else {
        hud.showToast(
          'hint',
          t('toast.reverseHintRevealTitle', { name: target.name }),
          t('toast.reverseHintRevealSub'),
          3400
        );
      }
      hud.updateHUD();
      sidebar.renderDifficultyControls();
      onStateChange();
      return;
    }

    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.renderDifficultyControls();
    if (autoPan) mapView.zoomToFeature(target);
    onStateChange();
  }

  function selectStudyFeature(feature, _event = null, autoZoom = true) {
    if (feature?.id) {
      studyViewedIds.add(feature.id);
      studySessionPackId = state.pack?.id || null;
      studySessionPackTitle = getPresetPackTitle(state.pack);
      studySessionSubjectId = state.pack?.subject || 'geography';
    }
    state.selectedStudyId = feature.id;
    mapView.updateFeatureVisuals();
    sidebar.syncStudySelection();
    hud.showStudyDetail(feature);
    if (autoZoom) {
      mapView.zoomToFeature(feature);
    }
  }

  function completePracticeCorrect(target, toastSub = null) {
    state.correctClicks++;
    state.foundIds.add(target.id);

    const isFirstTry =
      state.wrongForCurrent === 0 &&
      !state.hintActive &&
      !state.missedIds.has(target.id) &&
      !state.everSkippedIds.has(target.id);
    if (isFirstTry) {
      state.firstTryIds.add(target.id);
      state.streak++;
      if (state.streak > state.maxStreak) state.maxStreak = state.streak;
      if (state.maxStreak > state.lifetime.bestStreak) {
        state.lifetime.bestStreak = state.maxStreak;
      }
    } else {
      state.streak = 0;
    }

    recordItemOutcome(state, target.id, isFirstTry ? 'firstTry' : 'found');

    state.wrongForCurrent = 0;
    state.hintActive = false;
    state.isAdvancing = true;
    playSound('correct', state.soundEnabled);

    const isFinalItem = state.queue.length === 0 && state.skippedQueue.length === 0;
    if (isFinalItem) {
      state.currentTarget = null;
      state.currentChoices = [];
      finalizePracticeRound();
      hud.renderLegend();
    }

    mapView.updateFeatureVisuals();
    hud.updateHUD();
    sidebar.renderDifficultyControls();
    onStateChange();

    hud.showToast(
      'correct',
      t('toast.correctTitle', { name: target.name }),
      toastSub !== null ? toastSub : target.note,
      1600
    );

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
      advanceToNextOrGate(true);
      hud.updateHUD();
      mapView.updateFeatureVisuals();
      onStateChange();
    }, 550);
  }

  function resolveExamOutcome({ target, correct, clickedId = null, typedAnswer = null, flashFeature = null }) {
    const isFinalItem = state.queue.length === 0 && state.skippedQueue.length === 0;

    if (correct) {
      state.correctClicks += 1;
      state.foundIds.add(target.id);
      state.firstTryIds.add(target.id);
      state.streak += 1;
      if (state.streak > state.maxStreak) state.maxStreak = state.streak;
      recordItemOutcome(state, target.id, 'firstTry');
    } else {
      state.streak = 0;
      state.missedIds.add(target.id);
      state.examWrongIds.add(target.id);
      recordItemOutcome(state, target.id, 'wrong');
    }

    state.examAnswers.push({
      targetId: target.id,
      clickedId,
      typedAnswer,
      questionType: state.questionType,
      correct,
      timedOut: false,
    });

    state.isAdvancing = true;
    if (isFinalItem) {
      clearExamTimer();
    }

    playSound(correct ? 'correct' : 'wrong', state.soundEnabled);
    if (!correct && flashFeature) {
      mapView.flashWrongElement(flashFeature);
    }
    mapView.updateFeatureVisuals();
    hud.updateHUD();

    if (correct) {
      hud.showToast('correct', t('exam.correctToastTitle', { name: target.name }), '', 1200);
    } else {
      hud.showToast('wrong', t('exam.wrongToastTitle'), t('exam.wrongToastSub'), 1600);
    }

    advanceTimer = setTimeout(() => {
      advanceTimer = null;
      state.isAdvancing = false;
      if (state.mode !== 'exam' || state.examStatus !== 'running') return;
      if (isFinalItem) {
        finishExam(false);
        return;
      }
      advanceToNextOrGate(true);
      hud.updateHUD();
      mapView.updateFeatureVisuals();
    }, correct ? 450 : 650);
  }

  function submitReverseChoice(chosenFeatureId) {
    if (!isQuizLikeMode(state) || state.questionType !== 'identify-choice') return;
    if (state.mode === 'exam' && state.examStatus !== 'running') return;
    if (!state.currentTarget || state.isAdvancing) return;
    if (state.eliminatedChoiceIds.has(chosenFeatureId)) return;

    const target = state.currentTarget;
    state.totalClicks += 1;

    if (state.mode === 'exam') {
      resolveExamOutcome({
        target,
        correct: chosenFeatureId === target.id,
        clickedId: chosenFeatureId,
      });
      return;
    }

    if (chosenFeatureId === target.id) {
      completePracticeCorrect(target);
      return;
    }

    state.eliminatedChoiceIds.add(chosenFeatureId);
    state.wrongForCurrent += 1;
    state.streak = 0;
    state.missedIds.add(target.id);
    recordItemOutcome(state, target.id, 'wrong');
    playSound('wrong', state.soundEnabled);

    const rules = getEffectiveRules(state);
    if (rules.autoHintAfter !== null && state.wrongForCurrent >= rules.autoHintAfter) {
      const remainingWrong = state.currentChoices.filter(
        (c) => c.id !== target.id && !state.eliminatedChoiceIds.has(c.id)
      );
      if (remainingWrong.length > 0) {
        state.eliminatedChoiceIds.add(remainingWrong[0].id);
        hud.showToast(
          'hint',
          t('toast.reverseHintChoiceTitle'),
          t('toast.reverseHintChoiceSub'),
          2400
        );
      } else {
        hud.showToast(
          'wrong',
          t('toast.reverseWrongTitle'),
          t('toast.reverseWrongChoiceSub'),
          1800
        );
      }
    } else {
      hud.showToast(
        'wrong',
        t('toast.reverseWrongTitle'),
        t('toast.reverseWrongChoiceSub'),
        1800
      );
    }

    hud.updateHUD();
    sidebar.renderDifficultyControls();
    onStateChange();
  }

  function submitReverseTyped(rawText) {
    if (!isQuizLikeMode(state) || state.questionType !== 'identify-type') {
      return { status: 'ignored' };
    }
    if (state.mode === 'exam' && state.examStatus !== 'running') {
      return { status: 'ignored' };
    }
    if (!state.currentTarget || state.isAdvancing) {
      return { status: 'ignored' };
    }

    const trimmed = String(rawText || '').trim();
    if (!trimmed) return { status: 'ignored' };

    const rules = getEffectiveRules(state);

    // Hard-mode 2-Enter spellcheck: correct spelling typos first without punishing the student
    if (rules.typeAssistMode === 'spellcheck') {
      const exactAny = isExactMatchForAnyFeature(trimmed, state.features);
      if (!exactAny) {
        const closest = findClosestFeatureSuggestion(trimmed, state.features);
        if (closest) {
          state.pendingSpellcheck = {
            correctedName: closest.feature.name,
            originalInput: trimmed,
          };
          hud.updateHUD();
          return {
            status: 'corrected',
            correctedName: closest.feature.name,
          };
        }
      }
    }

    state.pendingSpellcheck = null;

    const target = state.currentTarget;
    const match = matchFeatureAnswer(trimmed, target, state.features);
    state.totalClicks += 1;

    if (state.mode === 'exam') {
      resolveExamOutcome({
        target,
        correct: match.matched,
        typedAnswer: trimmed,
      });
      return { status: 'submitted', matched: match.matched };
    }

    if (match.matched) {
      const sub = match.exact
        ? target.note
        : t('toast.correctFuzzySub', { note: target.note || target.name });
      completePracticeCorrect(target, sub);
      return { status: 'submitted', matched: true };
    }

    state.wrongForCurrent += 1;
    state.streak = 0;
    state.missedIds.add(target.id);
    recordItemOutcome(state, target.id, 'wrong');
    playSound('wrong', state.soundEnabled);

    if (rules.autoHintAfter !== null && state.wrongForCurrent >= rules.autoHintAfter) {
      const shouldReveal = state.hintActive || state.wrongForCurrent > rules.autoHintAfter;
      state.hintActive = true;
      if (shouldReveal) {
        hud.showToast(
          'hint',
          t('toast.reverseHintRevealTitle', { name: target.name }),
          t('toast.reverseHintRevealSub'),
          3200
        );
      } else {
        hud.showToast(
          'hint',
          t('toast.reverseHintTypeTitle', { hint: buildFirstLetterHint(target) }),
          t('toast.reverseHintTypeSub'),
          3200
        );
      }
    } else {
      hud.showToast(
        'wrong',
        t('toast.reverseWrongTitle'),
        t('toast.reverseWrongTypeSub'),
        2000
      );
    }

    hud.updateHUD();
    sidebar.renderDifficultyControls();
    onStateChange();
    return { status: 'submitted', matched: false };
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
    resolveExamOutcome({
      target,
      correct: feature.id === target.id,
      clickedId: feature.id,
      flashFeature: feature.id === target.id ? null : feature,
    });
  }

  function handleFeatureClick(feature, event) {
    if (state.mode === 'study') {
      selectStudyFeature(feature, event, false);
      return;
    }

    if (isReverseMode(state)) {
      if (state.mode === 'exam' && state.examStatus === 'idle') {
        hud.showToast('info', t('exam.clickStartToast'), t('exam.clickStartSub'), 2000);
      }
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
      completePracticeCorrect(state.currentTarget);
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
    if (!isSkipSessionActive() || !state.currentTarget || state.isAdvancing) return false;
    if (state.queue.length === 0 && state.skippedQueue.length === 0) return false;
    clearPendingAdvance();

    const skipped = state.currentTarget;
    const wasEverSkipped = state.everSkippedIds.has(skipped.id);
    const isPractice = state.mode === 'practice';
    state.everSkippedIds.add(skipped.id);

    if (isPractice) {
      if (!wasEverSkipped) {
        recordItemOutcome(state, skipped.id, 'skip');
      }
      state.streak = 0;
      state.hintActive = false;
      state.wrongForCurrent = 0;
    }
    state.pendingSpellcheck = null;

    state.skippedQueue.push(skipped);
    const outcome = advanceToNextOrGate(true);
    if (outcome !== 'gate') {
      hud.showToast(
        'info',
        isReverseMode(state)
          ? t('toast.skippedReverseTitle')
          : t('toast.skippedTitle', { name: skipped.name }),
        t('toast.skippedSub'),
        2000
      );
    }
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.renderDifficultyControls();
    if (isPractice) onStateChange();
    return true;
  }

  function startSkippedReview() {
    if (!isSkipSessionActive() || state.isAdvancing) return false;
    if (!state.skippedReviewGate || state.skippedQueue.length === 0) return false;
    clearPendingAdvance();

    state.skippedReviewGate = false;
    state.skippedReviewStarted = true;
    state.currentTarget = state.skippedQueue.shift();
    prepareCurrentTarget(true);
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.renderDifficultyControls();
    if (state.mode === 'practice') onStateChange();
    return true;
  }

  function revisitSkippedItem(featureId = null) {
    if (
      !isSkipSessionActive() ||
      state.isAdvancing ||
      state.skippedReviewGate ||
      state.skippedQueue.length === 0
    ) {
      return false;
    }
    clearPendingAdvance();

    let idx;
    if (featureId) {
      idx = state.skippedQueue.findIndex((f) => f.id === featureId);
      if (idx === -1) return false;
    } else if (state.currentTarget && state.everSkippedIds.has(state.currentTarget.id)) {
      idx = 0;
    } else {
      idx = state.skippedQueue.length - 1;
    }

    const [chosen] = state.skippedQueue.splice(idx, 1);
    if (state.currentTarget) {
      if (state.everSkippedIds.has(state.currentTarget.id)) {
        state.skippedQueue.push(state.currentTarget);
      } else {
        state.queue.unshift(state.currentTarget);
      }
    }

    state.currentTarget = chosen;
    state.hintActive = false;
    state.wrongForCurrent = 0;
    state.pendingSpellcheck = null;

    prepareCurrentTarget(true);
    hud.showToast(
      'info',
      isReverseMode(state)
        ? t('toast.revisitReverseTitle')
        : t('toast.revisitTitle', { name: chosen.name }),
      '',
      1600
    );
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.renderDifficultyControls();
    if (state.mode === 'practice') onStateChange();
    return true;
  }

  function giveUpCurrentItem() {
    if (!isSkipSessionActive() || !state.currentTarget || state.isAdvancing) return false;
    clearPendingAdvance();

    const target = state.currentTarget;
    const wasEverSkipped = state.everSkippedIds.has(target.id);
    const isExam = state.mode === 'exam';

    state.everSkippedIds.add(target.id);
    state.skippedIds.add(target.id);
    state.streak = 0;
    state.hintActive = false;
    state.wrongForCurrent = 0;
    state.pendingSpellcheck = null;

    if (isExam) {
      recordItemOutcome(state, target.id, 'skip');
      state.examAnswers.push({
        targetId: target.id,
        clickedId: null,
        typedAnswer: null,
        questionType: state.questionType,
        correct: false,
        timedOut: false,
        skipped: true,
      });
    } else if (!wasEverSkipped) {
      recordItemOutcome(state, target.id, 'skip');
    }

    const outcome = advanceToNextOrGate(true);
    if (outcome === 'done') {
      state.skippedReviewGate = false;
      state.skippedReviewStarted = false;
      if (isExam) {
        finishExam(false);
      } else {
        finalizePracticeRound();
        hud.renderLegend();
        hud.updateHUD();
        mapView.updateFeatureVisuals();
        sidebar.renderDifficultyControls();
        onStateChange();
        if (state.mode === 'practice') {
          hud.showSummaryModal();
        }
      }
    } else {
      if (outcome === 'next') {
        hud.showToast(
          'info',
          isReverseMode(state)
            ? t('toast.skippedPermanentReverseTitle')
            : t('toast.skippedPermanentTitle', { name: target.name }),
          t('toast.skippedPermanentSub'),
          2200
        );
      }
      hud.updateHUD();
      mapView.updateFeatureVisuals();
      sidebar.renderDifficultyControls();
      if (!isExam) onStateChange();
    }
    return true;
  }

  function finishRemainingSkipped() {
    if (!isSkipSessionActive() || state.isAdvancing) return false;
    const remaining = [state.currentTarget, ...state.skippedQueue].filter(Boolean);
    if (state.queue.length > 0 || remaining.length === 0) return false;
    clearPendingAdvance();

    const isExam = state.mode === 'exam';
    for (const f of remaining) {
      const wasEverSkipped = state.everSkippedIds.has(f.id);
      state.everSkippedIds.add(f.id);
      state.skippedIds.add(f.id);
      if (isExam) {
        recordItemOutcome(state, f.id, 'skip');
        state.examAnswers.push({
          targetId: f.id,
          clickedId: null,
          typedAnswer: null,
          questionType: state.questionType,
          correct: false,
          timedOut: false,
          skipped: true,
        });
      } else if (!wasEverSkipped) {
        recordItemOutcome(state, f.id, 'skip');
      }
    }

    state.currentTarget = null;
    state.skippedQueue = [];
    state.skippedReviewGate = false;
    state.skippedReviewStarted = false;
    state.currentChoices = [];
    state.streak = 0;
    state.hintActive = false;
    state.wrongForCurrent = 0;
    state.pendingSpellcheck = null;

    if (isExam) {
      finishExam(false);
    } else {
      finalizePracticeRound();
      hud.renderLegend();
      hud.updateHUD();
      mapView.updateFeatureVisuals();
      sidebar.renderDifficultyControls();
      onStateChange();
      if (state.mode === 'practice') {
        hud.showSummaryModal();
      }
    }
    return true;
  }

  return {
    startNewRound,
    restoreRound,
    restoreCompletedRound,
    capturePracticeSnapshot,
    restorePracticeSnapshot,
    prepareExamIdle,
    startExam,
    abortExam,
    finishExam,
    focusCurrentTarget,
    submitReverseChoice,
    submitReverseTyped,
    clearTimers,
    clearPendingAdvance,
    flushPendingAdvance,
    activateHint,
    selectStudyFeature,
    flushStudySession,
    handleFeatureClick,
    skipCurrentItem,
    startSkippedReview,
    revisitSkippedItem,
    giveUpCurrentItem,
    finishRemainingSkipped,
  };
}
