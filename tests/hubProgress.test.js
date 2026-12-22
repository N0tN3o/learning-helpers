import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQuizEngine } from '../src/quiz/quizEngine.js';
import {
  buildRoundSessionKey,
  loadProgress,
  removeSavedActiveRound,
  saveProgress,
  saveSettings,
} from '../src/state/storage.js';
import { createState } from '../src/state/store.js';
import {
  findAllContinuableRounds,
  findContinuableRound,
  hasStartedActiveRound,
} from '../src/views/hubProgress.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(i) {
      return [...map.keys()][i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    clear() {
      map.clear();
    },
  };
}

const PACK_A = {
  id: 'pack-a',
  title: 'Pack A',
  categories: { c: { id: 'c', label: 'Cat' } },
  subcategories: {},
  continents: ['Európa'],
  features: [
    { id: 'a1', name: 'Alpha', cat: 'c', type: 'point', continent: 'Európa', coords: [10, 45], levels: ['kozep', 'emelt'] },
    { id: 'a2', name: 'Beta', cat: 'c', type: 'point', continent: 'Európa', coords: [11, 46], levels: ['kozep', 'emelt'] },
  ],
};

const PACK_B = {
  id: 'pack-b',
  title: 'Pack B',
  categories: { c: { id: 'c', label: 'Cat' } },
  subcategories: {},
  continents: ['Európa'],
  features: [
    { id: 'b1', name: 'Gamma', cat: 'c', type: 'point', continent: 'Európa', coords: [12, 47], levels: ['kozep', 'emelt'] },
    { id: 'b2', name: 'Delta', cat: 'c', type: 'point', continent: 'Európa', coords: [13, 48], levels: ['kozep', 'emelt'] },
  ],
};

const REGISTRY = {
  DEFAULT_PACK_ID: 'pack-a',
  hasPack: (id) => id === 'pack-a' || id === 'pack-b',
  getPackById: (id) => (id === 'pack-b' ? PACK_B : PACK_A),
};

describe('hubProgress continue detection', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('distinguishes unstarted 0-click rounds from genuinely started rounds', () => {
    expect(hasStartedActiveRound(null)).toBe(false);
    expect(
      hasStartedActiveRound({
        roundPoolIds: ['a1', 'a2'],
        foundIds: [],
        totalClicks: 0,
        everSkippedIds: [],
        skippedQueueIds: [],
        skippedReviewGate: false,
      })
    ).toBe(false);

    expect(
      hasStartedActiveRound({
        roundPoolIds: ['a1', 'a2'],
        foundIds: ['a1'],
        totalClicks: 1,
      })
    ).toBe(true);

    expect(
      hasStartedActiveRound({
        roundPoolIds: ['a1', 'a2'],
        foundIds: [],
        totalClicks: 0,
        skippedQueueIds: ['a1'],
      })
    ).toBe(true);

    expect(
      hasStartedActiveRound({
        roundPoolIds: ['a1', 'a2'],
        foundIds: [],
        totalClicks: 0,
        skippedReviewGate: true,
      })
    ).toBe(true);
  });

  it('continues the genuinely started round even after browsing another pack without clicking', () => {
    // 1. User starts a round on Pack A (kozep, identify-choice) and answers 1 item
    const stateA = createState(PACK_A, {
      mode: 'practice',
      selectedLevel: 'kozep',
      questionType: 'identify-choice',
    });
    stateA.roundPool = [stateA.features[0], stateA.features[1]];
    stateA.foundIds.add('a1');
    stateA.totalClicks = 1;
    stateA.correctClicks = 1;
    stateA.currentTarget = stateA.features[1];
    saveProgress(PACK_A.id, stateA);
    saveSettings(stateA);

    // 2. User opens Pack B, gets a fresh unstarted round (0 clicks), and returns to Hub
    const stateB = createState(PACK_B, { mode: 'practice', selectedLevel: 'all' });
    stateB.roundPool = [stateB.features[0], stateB.features[1]];
    stateB.currentTarget = stateB.features[0];
    stateB.queue = [stateB.features[1]];
    saveProgress(PACK_B.id, stateB);
    saveSettings(stateB);

    const cont = findContinuableRound([PACK_A, PACK_B], REGISTRY);
    expect(cont).not.toBeNull();
    expect(cont.pack.id).toBe('pack-a');
    expect(cont.found).toBe(1);
    expect(cont.total).toBe(2);
    expect(cont.activeRound.selectedLevel).toBe('kozep');
    expect(cont.activeRound.questionType).toBe('identify-choice');
  });

  it('picks the most recently updated started round and returns null when none are started', () => {
    expect(findContinuableRound([PACK_A, PACK_B], REGISTRY)).toBeNull();

    localStorage.setItem(
      'lh:v1:progress:pack-a',
      JSON.stringify({
        activeRound: {
          roundPoolIds: ['a1', 'a2'],
          foundIds: ['a1'],
          totalClicks: 1,
          updatedAt: 1000,
        },
      })
    );
    localStorage.setItem(
      'lh:v1:progress:pack-b',
      JSON.stringify({
        activeRound: {
          roundPoolIds: ['b1', 'b2'],
          foundIds: ['b1'],
          totalClicks: 1,
          updatedAt: 2000,
        },
      })
    );

    const latest = findContinuableRound([PACK_A, PACK_B], REGISTRY);
    expect(latest?.pack.id).toBe('pack-b');
  });

  it('preserves multiple simultaneous started rounds across levels of the same pack and other packs', () => {
    // 1. Pack A at emelt
    const stateAEmelt = createState(PACK_A, { mode: 'practice', selectedLevel: 'emelt' });
    stateAEmelt.roundPool = [stateAEmelt.features[0], stateAEmelt.features[1]];
    stateAEmelt.foundIds.add('a1');
    stateAEmelt.totalClicks = 1;
    stateAEmelt.correctClicks = 1;
    stateAEmelt.currentTarget = stateAEmelt.features[1];
    saveProgress(PACK_A.id, stateAEmelt);

    // 2. Pack A at teljes (all) - must NOT overwrite Pack A emelt!
    const stateAAll = createState(PACK_A, { mode: 'practice', selectedLevel: 'all' });
    stateAAll.roundPool = [stateAAll.features[0], stateAAll.features[1]];
    stateAAll.foundIds.add('a2');
    stateAAll.totalClicks = 1;
    stateAAll.correctClicks = 1;
    stateAAll.currentTarget = stateAAll.features[0];
    saveProgress(PACK_A.id, stateAAll);

    // 3. Pack B at all
    const stateB = createState(PACK_B, { mode: 'practice', selectedLevel: 'all' });
    stateB.roundPool = [stateB.features[0], stateB.features[1]];
    stateB.foundIds.add('b1');
    stateB.totalClicks = 1;
    stateB.correctClicks = 1;
    stateB.currentTarget = stateB.features[1];
    saveProgress(PACK_B.id, stateB);

    const allRounds = findAllContinuableRounds([PACK_A, PACK_B], REGISTRY);
    expect(allRounds).toHaveLength(3);
    expect(
      allRounds.map((r) => `${r.pack.id}:${r.activeRound.selectedLevel}`).sort()
    ).toEqual(['pack-a:all', 'pack-a:emelt', 'pack-b:all']);

    // Completing Pack A at teljes removes ONLY Pack A:all, leaving Pack A:emelt and Pack B:all
    stateAAll.currentTarget = null;
    saveProgress(PACK_A.id, stateAAll);
    const afterFinish = findAllContinuableRounds([PACK_A, PACK_B], REGISTRY);
    expect(
      afterFinish.map((r) => `${r.pack.id}:${r.activeRound.selectedLevel}`).sort()
    ).toEqual(['pack-a:emelt', 'pack-b:all']);

    // Dismissing Pack A:emelt removes only that entry
    const emeltKey = buildRoundSessionKey(stateAEmelt);
    expect(removeSavedActiveRound(PACK_A.id, emeltKey)).toBe(true);
    const afterDismiss = findAllContinuableRounds([PACK_A, PACK_B], REGISTRY);
    expect(afterDismiss.map((r) => r.pack.id)).toEqual(['pack-b']);
  });

  it('never clones or overwrites another level slot when selectedLevel changes on Hub before persist', () => {
    const mocks = {
      mapView: { updateFeatureVisuals: vi.fn(), zoomToFeature: vi.fn(), flashWrongElement: vi.fn() },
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
    };

    const MULTI_LVL_PACK = {
      id: 'pack-lvl',
      title: 'Multi Level Pack',
      categories: { c: { id: 'c', label: 'Cat' } },
      subcategories: {},
      continents: ['Európa'],
      features: [
        { id: 'f1', name: 'One', cat: 'c', type: 'point', continent: 'Európa', coords: [10, 45], levels: ['altalanos', 'kozep', 'emelt'] },
        { id: 'f2', name: 'Two', cat: 'c', type: 'point', continent: 'Európa', coords: [11, 46], levels: ['altalanos', 'kozep', 'emelt'] },
        { id: 'f3', name: 'Three', cat: 'c', type: 'point', continent: 'Európa', coords: [12, 47], levels: ['emelt'] },
      ],
    };

    // 1. Seed a genuine 3-item Teljes (all) round with 1 found
    const fullState = createState(MULTI_LVL_PACK, { mode: 'practice', selectedLevel: 'all' });
    const fullEngine = createQuizEngine({
      state: fullState,
      ...mocks,
      onStateChange: () => saveProgress(MULTI_LVL_PACK.id, fullState),
    });
    fullEngine.startNewRound();
    fullEngine.handleFeatureClick(fullState.currentTarget);

    // 2. Now play an Általános (2-item) round and answer 1 item
    const altState = createState(MULTI_LVL_PACK, { mode: 'practice', selectedLevel: 'altalanos' });
    const altEngine = createQuizEngine({
      state: altState,
      ...mocks,
      onStateChange: () => saveProgress(MULTI_LVL_PACK.id, altState),
    });
    altEngine.startNewRound();
    expect(altState.roundPool).toHaveLength(2);
    expect(altState.roundScope?.selectedLevel).toBe('altalanos');
    altEngine.handleFeatureClick(altState.currentTarget);

    // 3. Simulate Hub level pill mutating selectedLevel to 'all' BEFORE another saveProgress fires
    altState.selectedLevel = 'all';
    saveProgress(MULTI_LVL_PACK.id, altState);

    // 4. Verify Teljes round still has 3 items (NOT overwritten by 2-item Általános pool!)
    const stored = loadProgress(MULTI_LVL_PACK.id, MULTI_LVL_PACK);
    const allKey = 'normal||all|all|all|all|find';
    const altKey = 'normal||altalanos|all|all|all|find';
    expect(stored.activeRounds[allKey]?.roundPoolIds).toHaveLength(3);
    expect(stored.activeRounds[altKey]?.roundPoolIds).toHaveLength(2);

    // 5. Verify roundScope still identifies the Altalanos session key even after Hub level changed
    expect(altState.roundScope?.sessionKey).toBe(altKey);
    expect(removeSavedActiveRound(MULTI_LVL_PACK.id, altState.roundScope.sessionKey)).toBe(true);
    const afterDismiss = loadProgress(MULTI_LVL_PACK.id, MULTI_LVL_PACK);
    expect(afterDismiss.activeRounds[altKey]).toBeUndefined();
    expect(afterDismiss.activeRounds[allKey]?.roundPoolIds).toHaveLength(3);
  });
});
