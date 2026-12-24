import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQuizEngine } from '../src/quiz/quizEngine.js';
import { PRACTICE_PRESETS } from '../src/quiz/difficulty.js';
import { getWeakFeatures } from '../src/quiz/spacedRepetition.js';
import { createState } from '../src/state/store.js';

const FIXTURE_PACK = {
  id: 'fixture-pack',
  subject: 'geography',
  title: 'Fixture Pack',
  categoryOrder: ['vulkan', 'rog', 'siksag', 'folyo'],
  layerOrder: ['siksag', 'rog', 'folyo', 'vulkan'],
  categories: {
    vulkan: { id: 'vulkan', label: 'Vulkánok', geometry: 'point' },
    rog: { id: 'rog', label: 'Röghegységek', geometry: 'polygon' },
    siksag: { id: 'siksag', label: 'Síkságok', geometry: 'polygon' },
    folyo: { id: 'folyo', label: 'Folyók', geometry: 'line' },
  },
  subcategories: {},
  continents: ['Európa', 'Ázsia', 'Ausztrália és Óceánia'],
  regionViews: [{ id: 'world', label: 'Világ', lon: 0, lat: 0, scale: 1 }],
  features: [
    {
      id: 'f-etna',
      name: 'Etna',
      cat: 'vulkan',
      type: 'point',
      continent: 'Európa',
      note: 'Szicília',
      coords: [15.0, 37.75],
    },
    {
      id: 'f-kinai-alfold',
      name: 'Kínai-alföld',
      cat: 'siksag',
      type: 'polygon',
      continent: 'Ázsia',
      note: 'Kelet-Kína',
      coords: [
        [114, 32],
        [120, 32],
        [120, 38],
        [114, 38],
      ],
    },
    {
      id: 'f-kinai-osfold',
      name: 'Kínai-ősföld',
      cat: 'rog',
      type: 'polygon',
      continent: 'Ázsia',
      note: 'Ősmasszívum',
      coords: [
        [108, 34],
        [113, 34],
        [113, 39],
        [108, 39],
      ],
    },
    {
      id: 'f-nv-del',
      name: 'Nagy-Vízválasztó-hg. (déli része)',
      cat: 'rog',
      type: 'polygon',
      continent: 'Ausztrália és Óceánia',
      note: 'Kelet-Ausztrália',
      coords: [
        [146, -37],
        [150, -37],
        [150, -30],
        [146, -30],
      ],
    },
    {
      id: 'f-duna',
      name: 'Duna',
      cat: 'folyo',
      type: 'line',
      continent: 'Európa',
      note: 'Európa folyója',
      coords: [
        [8.2, 48.0],
        [19.0, 47.5],
        [29.6, 45.2],
      ],
    },
  ],
};

function createMocks() {
  return {
    mapView: {
      updateFeatureVisuals: vi.fn(),
      zoomToFeature: vi.fn(),
      flashWrongElement: vi.fn(),
    },
    hud: {
      renderLegend: vi.fn(),
      updateHUD: vi.fn(),
      updateTimerDisplay: vi.fn(),
      showToast: vi.fn(),
      showStudyDetail: vi.fn(),
      showSummaryModal: vi.fn(),
      hideSummaryModal: vi.fn(),
      getCategoryLabel: vi.fn((f) => f.cat),
    },
    sidebar: {
      setExamLocked: vi.fn(),
      closeMobileSidebar: vi.fn(),
      updateStudyList: vi.fn(),
      renderDifficultyControls: vi.fn(),
      syncStudySelection: vi.fn(),
    },
    onStateChange: vi.fn(),
  };
}

describe('quizEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs Practice Find flow: auto-hint after 2 wrongs, first-try tracking, and round completion', () => {
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      practiceRules: PRACTICE_PRESETS.easy,
      soundEnabled: false,
    });
    const mocks = createMocks();
    const engine = createQuizEngine({ state, ...mocks });

    const twoItems = [state.features[0], state.features[1]];
    engine.startNewRound(twoItems);
    expect(state.roundPool).toHaveLength(2);
    expect(state.currentTarget).not.toBeNull();

    // First item: click wrong twice -> triggers auto-hint, then click right -> NOT first-try
    const first = state.currentTarget;
    const wrongFeat = state.features.find((f) => f.id !== first.id);

    engine.handleFeatureClick(wrongFeat);
    expect(state.wrongForCurrent).toBe(1);
    expect(state.hintActive).toBe(false);
    expect(mocks.mapView.flashWrongElement).toHaveBeenCalledWith(wrongFeat);

    engine.handleFeatureClick(wrongFeat);
    expect(state.wrongForCurrent).toBe(2);
    expect(state.hintActive).toBe(true);
    expect(state.missedIds.has(first.id)).toBe(true);

    engine.handleFeatureClick(first);
    expect(state.foundIds.has(first.id)).toBe(true);
    expect(state.firstTryIds.has(first.id)).toBe(false);
    expect(state.isAdvancing).toBe(true);

    vi.advanceTimersByTime(600);
    expect(state.isAdvancing).toBe(false);

    // Second item: clean first-try click -> completes round & shows summary
    const second = state.currentTarget;
    expect(second.id).not.toBe(first.id);
    engine.handleFeatureClick(second);
    expect(state.foundIds.has(second.id)).toBe(true);
    expect(state.firstTryIds.has(second.id)).toBe(true);
    expect(state.lifetime.completedRounds).toBe(1);

    vi.advanceTimersByTime(600);
    expect(mocks.hud.showSummaryModal).toHaveBeenCalledTimes(1);
  });

  it('handles skip, revisit, skipped-review gate, give-up, and finishRemainingSkipped without double-counting misses', () => {
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      soundEnabled: false,
    });
    const mocks = createMocks();
    const engine = createQuizEngine({ state, ...mocks });

    engine.startNewRound(state.features.slice(0, 3));
    const item1 = state.currentTarget;

    // Skip item 1 -> goes to skippedQueue, miss recorded once
    expect(engine.skipCurrentItem()).toBe(true);
    expect(state.skippedQueue.map((f) => f.id)).toEqual([item1.id]);
    expect(state.itemStats[item1.id].missed).toBe(1);

    // Revisit item 1 immediately -> becomes currentTarget, previous target goes back to front of queue
    const item2 = state.currentTarget;
    expect(engine.revisitSkippedItem(item1.id)).toBe(true);
    expect(state.currentTarget.id).toBe(item1.id);
    expect(state.queue[0].id).toBe(item2.id);

    // Skip item 1 again -> miss must NOT double count
    expect(engine.skipCurrentItem()).toBe(true);
    expect(state.itemStats[item1.id].missed).toBe(1);

    // Solve item 2 and item 3 -> main queue empties -> enters skippedReviewGate
    const t2 = state.currentTarget;
    engine.handleFeatureClick(t2);
    vi.advanceTimersByTime(600);

    const t3 = state.currentTarget;
    engine.handleFeatureClick(t3);
    vi.advanceTimersByTime(600);

    expect(state.skippedReviewGate).toBe(true);
    expect(state.currentTarget).toBeNull();
    expect(state.skippedQueue.map((f) => f.id)).toEqual([item1.id]);

    // Start skipped review -> item1 becomes active again, then give up finishes the round
    expect(engine.startSkippedReview()).toBe(true);
    expect(state.skippedReviewGate).toBe(false);
    expect(state.currentTarget.id).toBe(item1.id);

    expect(engine.giveUpCurrentItem()).toBe(true);
    expect(state.skippedIds.has(item1.id)).toBe(true);
    expect(state.itemStats[item1.id].missed).toBe(1);
    expect(state.lifetime.completedRounds).toBe(1);
    expect(mocks.hud.showSummaryModal).toHaveBeenCalledTimes(1);

    // Also verify finishRemainingSkipped directly from skippedReviewGate
    engine.startNewRound(state.features.slice(0, 2));
    const s1 = state.currentTarget;
    engine.skipCurrentItem();
    const s2 = state.currentTarget;
    engine.handleFeatureClick(s2);
    vi.advanceTimersByTime(600);
    expect(state.skippedReviewGate).toBe(true);
    expect(engine.finishRemainingSkipped()).toBe(true);
    expect(state.skippedIds.has(s1.id)).toBe(true);
    expect(state.lifetime.completedRounds).toBe(2);
  });

  it('supports 2-step spellcheck in hard reverse-written mode', () => {
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'identify-type',
      practiceRules: PRACTICE_PRESETS.hard,
      soundEnabled: false,
    });
    const mocks = createMocks();
    const engine = createQuizEngine({ state, ...mocks });

    const kinaiOsfold = state.features.find((f) => f.id === 'f-kinai-osfold');
    engine.startNewRound([kinaiOsfold]);

    // First submit with minor typo -> corrected without punishing totalClicks
    const res1 = engine.submitReverseTyped('Kínai-ősfld');
    expect(res1).toEqual({ status: 'corrected', correctedName: 'Kínai-ősföld' });
    expect(state.pendingSpellcheck?.correctedName).toBe('Kínai-ősföld');
    expect(state.totalClicks).toBe(0);

    // Second submit with corrected name -> matched and completes
    const res2 = engine.submitReverseTyped(res1.correctedName);
    expect(res2).toEqual({ status: 'submitted', matched: true });
    expect(state.pendingSpellcheck).toBeNull();
    expect(state.foundIds.has(kinaiOsfold.id)).toBe(true);
    expect(state.totalClicks).toBe(1);
  });

  it('enforces Exam mode 1-attempt rule, abort stats rollback, timeout finish, and grading', () => {
    const state = createState(FIXTURE_PACK, {
      mode: 'exam',
      questionType: 'find',
      examTier: 'hard',
      examTimerMode: 'auto',
      soundEnabled: false,
    });
    const mocks = createMocks();
    const engine = createQuizEngine({ state, ...mocks });

    // 1. Start exam, click wrong once, then abort -> itemStats must roll back
    engine.prepareExamIdle();
    expect(engine.startExam()).toBe(true);
    expect(state.examStatus).toBe('running');
    expect(mocks.sidebar.setExamLocked).toHaveBeenCalledWith(true);

    const firstTarget = state.currentTarget;
    const wrongFeat = state.features.find((f) => f.id !== firstTarget.id);
    engine.handleFeatureClick(wrongFeat);
    expect(state.examWrongIds.has(firstTarget.id)).toBe(true);
    expect(state.itemStats[firstTarget.id].missed).toBe(1);

    engine.abortExam(true);
    expect(state.examStatus).toBe('idle');
    expect(state.itemStats[firstTarget.id]).toBeUndefined();

    // 2. Start exam again, answer 1 correctly, then let timer expire
    expect(engine.startExam()).toBe(true);
    const t1 = state.currentTarget;
    engine.handleFeatureClick(t1);
    vi.advanceTimersByTime(500);
    expect(state.foundIds.has(t1.id)).toBe(true);

    // Advance past entire exam time limit
    vi.advanceTimersByTime((state.examTimeLimitSec + 2) * 1000);
    expect(state.examStatus).toBe('finished');
    expect(state.examFinishedByTimeout).toBe(true);
    expect(state.examTimedOutIds.size).toBe(FIXTURE_PACK.features.length - 1);
    expect(state.lifetime.completedExams).toBe(1);
    expect(state.lifetime.bestExamGrade).toBeGreaterThanOrEqual(1);
    expect(mocks.hud.showSummaryModal).toHaveBeenCalled();
  });

  it('captures and restores practice snapshots and saved rounds accurately', () => {
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      soundEnabled: false,
    });
    const mocks = createMocks();
    const engine = createQuizEngine({ state, ...mocks });

    engine.startNewRound(state.features.slice(0, 3));
    const solved = state.currentTarget;
    engine.handleFeatureClick(solved);
    vi.advanceTimersByTime(600);
    const activeAfterOne = state.currentTarget;

    // Capture & restore snapshot
    engine.capturePracticeSnapshot();
    expect(state.practiceSnapshot).not.toBeNull();
    state.foundIds.clear();
    state.currentTarget = null;

    expect(engine.restorePracticeSnapshot()).toBe(true);
    expect(state.foundIds.has(solved.id)).toBe(true);
    expect(state.currentTarget.id).toBe(activeAfterOne.id);

    // Restore from serialized round payload
    const savedPayload = {
      deckId: null,
      isSharedDeck: false,
      questionType: 'find',
      selectedCat: 'all',
      selectedSubcat: 'all',
      selectedContinent: 'all',
      practiceSubsetIds: null,
      roundPoolIds: state.roundPool.map((f) => f.id),
      queueIds: state.queue.map((f) => f.id),
      skippedQueueIds: [],
      skippedReviewGate: false,
      skippedReviewStarted: false,
      currentTargetId: state.currentTarget.id,
      foundIds: [...state.foundIds],
      missedIds: [],
      skippedIds: [],
      everSkippedIds: [],
      firstTryIds: [...state.firstTryIds],
      wrongForCurrent: 0,
      hintActive: false,
      totalClicks: 1,
      correctClicks: 1,
      streak: 1,
      maxStreak: 1,
    };

    const freshState = createState(FIXTURE_PACK, { mode: 'practice', questionType: 'find' });
    const freshEngine = createQuizEngine({ state: freshState, ...createMocks() });
    expect(freshEngine.restoreRound(savedPayload)).toBe(true);
    expect(freshState.foundIds.has(solved.id)).toBe(true);
    expect(freshState.currentTarget.id).toBe(activeAfterOne.id);
  });

  it('supports sampled exams with fixed, untimed, and legacy timerEnabled:false settings', () => {
    const sampledState = createState(FIXTURE_PACK, {
      mode: 'exam',
      questionType: 'find',
      examTier: 'medium',
      examQuestionCount: 3,
      examTimerMode: 'fixed',
      examFixedTimeSec: 1200,
      soundEnabled: false,
    });
    const engine1 = createQuizEngine({ state: sampledState, ...createMocks() });
    expect(engine1.startExam({ presetLabel: 'Érettségi I. feladatlap' })).toBe(true);
    expect(sampledState.roundPool).toHaveLength(3);
    expect(sampledState.examTimeLimitSec).toBe(1200);
    expect(sampledState.examActivePresetLabel).toBe('Érettségi I. feladatlap');
    engine1.abortExam(true);
    expect(sampledState.examActivePresetLabel).toBeNull();

    const untimedState = createState(FIXTURE_PACK, {
      mode: 'exam',
      examTimerMode: 'off',
      soundEnabled: false,
    });
    const engine2 = createQuizEngine({ state: untimedState, ...createMocks() });
    expect(engine2.startExam()).toBe(true);
    expect(untimedState.examTimeLimitSec).toBe(0);
    engine2.abortExam(true);
  });

  it('clears weak spots after one clean first-try drill without inflating lifetime round accuracy', () => {
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      practiceRules: PRACTICE_PRESETS.easy,
      soundEnabled: false,
    });
    const mocks = createMocks();
    const engine = createQuizEngine({ state, ...mocks });

    // Round 1 (full 2-item round): miss 1st item twice then solve, solve 2nd on first try -> 50% acc
    const twoItems = [state.features[0], state.features[1]];
    engine.startNewRound(twoItems);
    const first = state.currentTarget;
    const other = twoItems.find((f) => f.id !== first.id);

    engine.handleFeatureClick(other);
    engine.handleFeatureClick(other);
    engine.handleFeatureClick(first);
    vi.advanceTimersByTime(600);

    engine.handleFeatureClick(other);
    vi.advanceTimersByTime(600);

    expect(state.lifetime.completedRounds).toBe(1);
    expect(state.lifetime.bestAccuracy).toBe(50);
    expect(getWeakFeatures(twoItems, state.itemStats).map((f) => f.id)).toEqual([first.id]);

    // Remedial weak-spots drill: nail the weak item on 1st try (100% in drill)
    const weak = getWeakFeatures(twoItems, state.itemStats);
    engine.startNewRound(weak, { isWeakSpots: true });
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(600);

    // Weak spot clears to 0 immediately, while lifetime rounds & bestAccuracy stay at 1 / 50%
    expect(getWeakFeatures(twoItems, state.itemStats)).toHaveLength(0);
    expect(state.lifetime.completedRounds).toBe(1);
    expect(state.lifetime.bestAccuracy).toBe(50);

    // Same protection for practiceMissed drill
    engine.startNewRound([first], { isPracticeMissed: true });
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(600);
    expect(state.lifetime.completedRounds).toBe(1);
    expect(state.lifetime.bestAccuracy).toBe(50);
  });

  it('emits structured analytics events on practice start/completion and exam start/completion', () => {
    const events = [];
    const practiceState = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      practiceRules: PRACTICE_PRESETS.easy,
      soundEnabled: false,
    });
    const practiceEngine = createQuizEngine({
      state: practiceState,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    practiceEngine.startNewRound([practiceState.features[0]]);
    practiceEngine.handleFeatureClick(practiceState.currentTarget);
    vi.advanceTimersByTime(600);

    expect(events).toHaveLength(2);
    expect(events[0].name).toBe('practice_round_started');
    expect(events[0].props).toMatchObject({
      pack_id: FIXTURE_PACK.id,
      question_type: 'find',
      item_count: 1,
      is_subset_drill: false,
      subset_type: null,
      is_custom_deck: false,
      deck_source: 'preset',
    });
    expect(events[1].name).toBe('practice_round_completed');
    expect(events[1].props).toMatchObject({
      pack_id: FIXTURE_PACK.id,
      question_type: 'find',
      item_count: 1,
      accuracy: 100,
      is_subset_drill: false,
      deck_source: 'preset',
    });

    const examState = createState(FIXTURE_PACK, {
      mode: 'exam',
      questionType: 'find',
      examTier: 'medium',
      examQuestionCount: 2,
      examTimerMode: 'off',
      soundEnabled: false,
    });
    const examEngine = createQuizEngine({
      state: examState,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    expect(examEngine.startExam({ presetLabel: 'Teszt sablon' })).toBe(true);
    expect(events[2].name).toBe('exam_started');
    expect(events[2].props).toMatchObject({
      pack_id: FIXTURE_PACK.id,
      exam_tier: 'medium',
      timer_mode: 'off',
      item_count: 2,
      preset_label: 'Teszt sablon',
      exam_config_source: 'preset',
      deck_source: 'preset',
    });

    examEngine.handleFeatureClick(examState.currentTarget);
    vi.advanceTimersByTime(700);
    examEngine.handleFeatureClick(examState.currentTarget);
    vi.advanceTimersByTime(700);

    expect(events[3].name).toBe('exam_completed');
    expect(events[3].props).toMatchObject({
      pack_id: FIXTURE_PACK.id,
      item_count: 2,
      correct_count: 2,
      accuracy: 100,
      grade: 5,
      timed_out: false,
      preset_label: 'Teszt sablon',
      exam_config_source: 'preset',
      deck_source: 'preset',
    });
  });

  it('tracks practice_round_abandoned only for unfinished interacted rounds and distinguishes deck sources', () => {
    const events = [];
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      practiceRules: PRACTICE_PRESETS.easy,
      soundEnabled: false,
    });
    state.activeDeck = {
      id: 'local-1',
      name: 'My Deck',
      isShared: false,
      featureIds: new Set(['f-etna', 'f-duna']),
    };
    const engine = createQuizEngine({
      state,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    // Zero interaction restart should NOT emit practice_round_abandoned
    engine.startNewRound();
    engine.startNewRound(null, { abandonReason: 'restarted' });
    expect(events.filter((e) => e.name === 'practice_round_abandoned')).toHaveLength(0);
    expect(events[0].props).toMatchObject({
      deck_source: 'custom_deck',
      is_custom_deck: true,
    });

    // Solve 1 of 2 items, then restart -> emits practice_round_abandoned
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(600);
    state.activeDeck = {
      id: 'shared',
      name: 'Shared Deck',
      isShared: true,
      featureIds: new Set(['f-etna', 'f-duna']),
    };
    engine.startNewRound(null, { abandonReason: 'deck_changed' });

    const abandoned = events.filter((e) => e.name === 'practice_round_abandoned');
    expect(abandoned).toHaveLength(1);
    expect(abandoned[0].props).toMatchObject({
      pack_id: FIXTURE_PACK.id,
      item_count: 2,
      found_count: 1,
      skipped_count: 0,
      completion_pct: 50,
      deck_source: 'custom_deck',
      is_custom_deck: true,
      reason: 'deck_changed',
    });

    // New round started on shared deck
    const started = events.filter((e) => e.name === 'practice_round_started');
    expect(started[started.length - 1].props).toMatchObject({
      deck_source: 'shared_deck',
      is_custom_deck: true,
    });

    // Finish the 2-item round cleanly, then start a remedial subset drill -> no abandon event
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(600);
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(600);
    engine.startNewRound([state.features[0]], { isWeakSpots: true });
    expect(events.filter((e) => e.name === 'practice_round_abandoned')).toHaveLength(1);
    const lastStarted = events.filter((e) => e.name === 'practice_round_started').pop();
    expect(lastStarted.props).toMatchObject({
      is_subset_drill: true,
      subset_type: 'weak_spots',
    });
  });

  it('tracks exam_aborted only while running and distinguishes custom vs preset exam configs', () => {
    const events = [];
    const state = createState(FIXTURE_PACK, {
      mode: 'exam',
      questionType: 'find',
      examTier: 'hard',
      examQuestionCount: 3,
      examTimerMode: 'auto',
      soundEnabled: false,
    });
    const engine = createQuizEngine({
      state,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    // Aborting while idle must not emit exam_aborted
    engine.abortExam(true);
    expect(events).toHaveLength(0);

    // Custom exam (no presetLabel)
    expect(engine.startExam()).toBe(true);
    expect(events[0].name).toBe('exam_started');
    expect(events[0].props).toMatchObject({
      exam_config_source: 'custom',
      preset_label: null,
      deck_source: 'preset',
    });

    // Answer 1 item correctly, advance timer, then abort
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(1500);
    engine.abortExam(false);

    const aborted = events.filter((e) => e.name === 'exam_aborted');
    expect(aborted).toHaveLength(1);
    expect(aborted[0].props).toMatchObject({
      pack_id: FIXTURE_PACK.id,
      exam_tier: 'hard',
      item_count: 3,
      answered_count: 1,
      correct_count: 1,
      exam_config_source: 'custom',
      deck_source: 'preset',
      reason: 'user_aborted',
    });
    expect(aborted[0].props.elapsed_sec).toBeGreaterThanOrEqual(1);

    // Second abort after returning to idle must not emit again
    engine.abortExam(true);
    expect(events.filter((e) => e.name === 'exam_aborted')).toHaveLength(1);
  });

  it('tracks hints (manual vs auto), skips, and missed_feature_ids on practice completion and abandon', () => {
    const events = [];
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      practiceRules: PRACTICE_PRESETS.easy,
      soundEnabled: false,
    });
    const engine = createQuizEngine({
      state,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    const pool = state.features.slice(0, 3);
    engine.startNewRound(pool);

    // Trigger manual hint on item 1 (calling twice must count once per item)
    const firstId = state.currentTarget.id;
    engine.activateHint(true, true);
    engine.activateHint(true, true);
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(600);

    // Trigger auto-hint on item 2
    const secondId = state.currentTarget.id;
    engine.activateHint(true, false);
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(600);

    // Give up (permanently skip) item 3 -> finishes the round
    const thirdId = state.currentTarget.id;
    engine.giveUpCurrentItem();

    const completed = events.filter((e) => e.name === 'practice_round_completed');
    expect(completed).toHaveLength(1);
    expect(completed[0].props).toMatchObject({
      hints_used: 2,
      manual_hints_used: 1,
      skipped_count: 1,
      ever_skipped_count: 1,
      missed_count: 2,
    });
    expect(completed[0].props.missed_feature_ids).toEqual([firstId, secondId]);
    expect(thirdId).toBeTruthy();

    // Start a second round, use a manual hint, skip, then abandon
    engine.startNewRound(pool);
    const abandonFirstId = state.currentTarget.id;
    engine.activateHint(true, true);
    engine.skipCurrentItem();
    engine.startNewRound(pool, { abandonReason: 'restarted' });

    const abandoned = events.filter((e) => e.name === 'practice_round_abandoned');
    expect(abandoned).toHaveLength(1);
    expect(abandoned[0].props).toMatchObject({
      hints_used: 1,
      manual_hints_used: 1,
      ever_skipped_count: 1,
      missed_count: 1,
      reason: 'restarted',
    });
    expect(abandoned[0].props.missed_feature_ids).toEqual([abandonFirstId]);
  });

  it('tracks wrong/skipped/timed-out counts and feature IDs on exam completion and abort', () => {
    const events = [];
    const state = createState(FIXTURE_PACK, {
      mode: 'exam',
      questionType: 'find',
      examTier: 'medium',
      examQuestionCount: 3,
      examTimerMode: 'off',
      soundEnabled: false,
    });
    const engine = createQuizEngine({
      state,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    expect(engine.startExam()).toBe(true);
    const wrongTarget = state.currentTarget;
    const decoy = state.features.find((f) => f.id !== wrongTarget.id);
    engine.handleFeatureClick(decoy);
    vi.advanceTimersByTime(700);

    // Abort mid-exam and verify wrong_count + missed_feature_ids
    engine.abortExam(false);
    const aborted = events.filter((e) => e.name === 'exam_aborted');
    expect(aborted).toHaveLength(1);
    expect(aborted[0].props).toMatchObject({
      wrong_count: 1,
      skipped_count: 0,
      missed_feature_ids: [wrongTarget.id],
    });

    // Run a 2-item exam: 1 wrong, 1 skipped -> finishes exam
    state.examQuestionCount = 2;
    expect(engine.startExam()).toBe(true);
    const item1 = state.currentTarget;
    const decoy1 = state.features.find((f) => f.id !== item1.id);
    engine.handleFeatureClick(decoy1);
    vi.advanceTimersByTime(700);
    const item2 = state.currentTarget;
    engine.giveUpCurrentItem();

    const completed = events.filter((e) => e.name === 'exam_completed');
    expect(completed).toHaveLength(1);
    expect(completed[0].props).toMatchObject({
      correct_count: 0,
      wrong_count: 1,
      skipped_count: 1,
      timed_out_count: 0,
      missed_feature_ids: [item1.id],
      skipped_feature_ids: [item2.id],
    });
  });

  it('emits remedial_drill_started only for subset drills with matching drill_type', () => {
    const events = [];
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      practiceRules: PRACTICE_PRESETS.easy,
      soundEnabled: false,
    });
    const engine = createQuizEngine({
      state,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    // Regular round must NOT emit remedial_drill_started
    engine.startNewRound();
    expect(events.filter((e) => e.name === 'remedial_drill_started')).toHaveLength(0);

    const sample = [state.features[0]];
    engine.startNewRound(sample, { isWeakSpots: true });
    engine.startNewRound(sample, { isPracticeMissed: true });
    engine.startNewRound(sample, { isPracticeSkipped: true });

    const drills = events.filter((e) => e.name === 'remedial_drill_started');
    expect(drills.map((e) => e.props.drill_type)).toEqual(['weak_spots', 'missed', 'skipped']);
    for (const d of drills) {
      expect(d.props).toMatchObject({
        pack_id: FIXTURE_PACK.id,
        item_count: 1,
        deck_source: 'preset',
      });
    }
  });

  it('deduplicates viewed study features and flushes a single study_session_ended event', () => {
    const events = [];
    const state = createState(FIXTURE_PACK, {
      mode: 'study',
      soundEnabled: false,
    });
    const engine = createQuizEngine({
      state,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    // Flushing with nothing viewed does nothing
    expect(engine.flushStudySession('mode_changed')).toBe(false);
    expect(events).toHaveLength(0);

    engine.selectStudyFeature(state.features[0]);
    engine.selectStudyFeature(state.features[0]);
    engine.selectStudyFeature(state.features[1]);

    expect(engine.flushStudySession('returned_to_hub')).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0].name).toBe('study_session_ended');
    expect(events[0].props).toMatchObject({
      pack_id: FIXTURE_PACK.id,
      subject_id: 'geography',
      items_viewed_count: 2,
      deck_source: 'preset',
      reason: 'returned_to_hub',
    });

    // Second flush after clearing does nothing
    expect(engine.flushStudySession('page_hidden')).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0].props.pack_title).toBe(FIXTURE_PACK.title);
  });

  it('restores a completed practice round and opens the summary modal automatically', () => {
    const mocks = createMocks();
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      practiceRules: PRACTICE_PRESETS.easy,
      soundEnabled: false,
    });
    const engine = createQuizEngine({
      state,
      ...mocks,
    });

    // Rejects incomplete or mismatched payloads
    expect(engine.restoreCompletedRound(null)).toBe(false);
    expect(
      engine.restoreCompletedRound({ completed: false, roundPoolIds: ['f-etna'], foundIds: ['f-etna'] })
    ).toBe(false);
    expect(
      engine.restoreCompletedRound({
        completed: true,
        questionType: 'identify-choice',
        deckId: null,
        selectedLevel: 'all',
        selectedCat: 'all',
        selectedSubcat: 'all',
        selectedContinent: 'all',
        roundPoolIds: ['f-etna'],
        foundIds: ['f-etna'],
      })
    ).toBe(false);
    expect(mocks.hud.showSummaryModal).not.toHaveBeenCalled();

    // Restores valid completed round and triggers summary modal
    const ok = engine.restoreCompletedRound({
      completed: true,
      questionType: 'find',
      deckId: null,
      selectedLevel: 'all',
      selectedCat: 'all',
      selectedSubcat: 'all',
      selectedContinent: 'all',
      roundPoolIds: ['f-etna', 'f-duna'],
      foundIds: ['f-etna'],
      missedIds: ['f-duna'],
      skippedIds: ['f-duna'],
      everSkippedIds: ['f-duna'],
      firstTryIds: ['f-etna'],
      totalClicks: 2,
      correctClicks: 1,
      streak: 0,
      maxStreak: 1,
    });

    expect(ok).toBe(true);
    expect(state.currentTarget).toBeNull();
    expect(state.roundPool.map((f) => f.id)).toEqual(['f-etna', 'f-duna']);
    expect([...state.foundIds]).toEqual(['f-etna']);
    expect([...state.skippedIds]).toEqual(['f-duna']);
    expect(state.maxStreak).toBe(1);
    expect(mocks.hud.showSummaryModal).toHaveBeenCalledTimes(1);
  });

  it('includes preset pack_title across quizEngine analytics events', () => {
    const events = [];
    const state = createState(FIXTURE_PACK, {
      mode: 'practice',
      questionType: 'find',
      practiceRules: PRACTICE_PRESETS.easy,
      soundEnabled: false,
    });
    const engine = createQuizEngine({
      state,
      ...createMocks(),
      onAnalyticsEvent: (name, props) => events.push({ name, props }),
    });

    engine.startNewRound([state.features[0]], { isWeakSpots: true });
    engine.handleFeatureClick(state.currentTarget);
    vi.advanceTimersByTime(600);

    const names = events.map((e) => e.name);
    expect(names).toContain('practice_round_started');
    expect(names).toContain('remedial_drill_started');
    expect(names).toContain('practice_round_completed');
    for (const ev of events) {
      expect(ev.props.pack_title).toBe(FIXTURE_PACK.title);
    }
  });
});
