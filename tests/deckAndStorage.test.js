import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDeckShareUrl,
  decodeDeckToken,
  deleteCustomDeck,
  encodeDeckToken,
  extractDeckTokenFromHash,
  loadDeck,
  loadSavedDecks,
  saveCustomDeck,
} from '../src/deck/deckService.js';
import {
  buildRoundSessionKey,
  clearPackProgress,
  clearProgressStorage,
  clearSubjectProgress,
  loadActivePackId,
  loadProgress,
  loadSettings,
  saveProgress,
  saveSettings,
} from '../src/state/storage.js';
import { createState } from '../src/state/store.js';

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

const TEST_PACK = {
  id: 'test-pack',
  title: 'Test Pack',
  categories: {
    catA: { id: 'catA', label: 'A' },
    catB: { id: 'catB', label: 'B' },
  },
  subcategories: {
    sub1: { id: 'sub1', parentCat: 'catA' },
  },
  continents: ['Európa', 'Ázsia'],
  features: [
    { id: 'f1', name: 'Alpok', cat: 'catA', subcat: 'sub1', type: 'point', continent: 'Európa', coords: [10, 46] },
    { id: 'f2', name: 'Kárpátok', cat: 'catA', type: 'point', continent: 'Európa', coords: [20, 49] },
    { id: 'f3', name: 'Altaj', cat: 'catB', type: 'point', continent: 'Ázsia', coords: [88, 49] },
  ],
};

const TEST_REGISTRY = {
  DEFAULT_PACK_ID: TEST_PACK.id,
  hasPack: (id) => id === TEST_PACK.id,
  getPackById: () => TEST_PACK,
};

describe('deckService & storage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('encodes and decodes deck share tokens with Unicode names and rejects invalid inputs', () => {
    const longName = 'Érettségi gyakorló '.repeat(6);
    const token = encodeDeckToken({ name: longName, featureIds: ['f1', 'f3'] }, TEST_PACK);
    expect(token.startsWith('v1.')).toBe(true);

    const decoded = decodeDeckToken(token, TEST_REGISTRY);
    expect(decoded).not.toBeNull();
    expect(decoded.packId).toBe('test-pack');
    expect(decoded.featureIds).toEqual(['f1', 'f3']);
    expect(decoded.name.length).toBeLessThanOrEqual(60);
    expect(decoded.isShared).toBe(true);

    const shareUrl = buildDeckShareUrl({ name: 'Teszt', featureIds: ['f2'] }, TEST_PACK, 'https://example.com/app/');
    const hash = new URL(shareUrl).hash;
    expect(extractDeckTokenFromHash(hash)).toBeTruthy();
    const loadedFromUrl = loadDeck({ type: 'url', hash }, TEST_REGISTRY);
    expect(loadedFromUrl?.featureIds).toEqual(['f2']);

    expect(() => encodeDeckToken({ name: 'Empty', featureIds: [] }, TEST_PACK)).toThrow();
    expect(decodeDeckToken('v2.abc', TEST_REGISTRY)).toBeNull();
    expect(decodeDeckToken('v1.!!!notbase64!!!', TEST_REGISTRY)).toBeNull();
    expect(
      decodeDeckToken(token, { hasPack: () => false, getPackById: () => null })
    ).toBeNull();
  });

  it('saves, filters invalid IDs, loads, and deletes custom decks', () => {
    const d1 = saveCustomDeck(
      TEST_PACK.id,
      { name: 'Első pakli', featureIds: ['f1', 'nonexistent', 'f1'] },
      TEST_PACK
    );
    expect(d1?.featureIds).toEqual(['f1']);

    const d2 = saveCustomDeck(
      TEST_PACK.id,
      { name: 'Második', featureIds: ['f2', 'f3'] },
      TEST_PACK
    );
    expect(d2?.id).not.toBe(d1?.id);

    const saved = loadSavedDecks(TEST_PACK.id, TEST_PACK);
    expect(saved).toHaveLength(2);

    expect(loadDeck({ type: 'local', packId: TEST_PACK.id, deckId: d1.id }, TEST_REGISTRY)?.featureIds).toEqual([
      'f1',
    ]);
    expect(loadDeck({ type: 'full', packId: TEST_PACK.id }, TEST_REGISTRY)?.featureIds).toEqual([
      'f1',
      'f2',
      'f3',
    ]);

    const del = deleteCustomDeck(TEST_PACK.id, d1.id);
    expect(del.ok).toBe(true);
    expect(loadSavedDecks(TEST_PACK.id, TEST_PACK)).toHaveLength(1);
  });

  it('persists settings, clamps opacity, rejects unknown modes, and preserves settings/decks on progress reset', () => {
    localStorage.setItem(
      'lh:v1:settings',
      JSON.stringify({
        activePackId: TEST_PACK.id,
        mode: 'practice',
        selectedCat: 'catA',
        selectedSubcat: 'sub1',
        selectedContinent: 'Európa',
        baseOpacity: 9.99,
        theme: 'dark',
        colorblindMode: true,
      })
    );

    const loaded = loadSettings(TEST_PACK);
    expect(loaded.mode).toBe('practice');
    expect(loaded.baseOpacity).toBe(0.75);
    expect(loaded.theme).toBe('dark');
    expect(loaded.colorblindMode).toBe(true);
    expect(loadActivePackId(TEST_REGISTRY)).toBe(TEST_PACK.id);

    // Save custom deck + normal settings + progress
    const deck = saveCustomDeck(TEST_PACK.id, { name: 'Saját', featureIds: ['f1', 'f2'] }, TEST_PACK);
    const state = createState(TEST_PACK, { ...loaded, theme: 'dark', colorblindMode: true }, null, deck);
    saveSettings(state);

    // Viewing a shared deck must NOT overwrite saved activeDeckId
    const sharedState = createState(TEST_PACK, { theme: 'dark' }, null, {
      id: 'shared',
      packId: TEST_PACK.id,
      name: 'Megosztott',
      featureIds: ['f3'],
      isCustom: true,
      isShared: true,
    });
    saveSettings(sharedState);
    expect(loadSettings(TEST_PACK).activeDeckId).toBe(deck.id);

    // Save progress and clear only progress -> settings & custom decks stay intact
    state.roundPool = [state.features[0], state.features[1]];
    state.currentTarget = state.features[0];
    state.queue = [state.features[1]];
    state.lifetime.completedRounds = 3;
    saveProgress(TEST_PACK.id, state);
    expect(loadProgress(TEST_PACK.id, TEST_PACK).lifetime.completedRounds).toBe(3);

    clearProgressStorage();
    expect(loadProgress(TEST_PACK.id, TEST_PACK).lifetime.completedRounds).toBe(0);
    expect(loadSettings(TEST_PACK).theme).toBe('dark');
    expect(loadSavedDecks(TEST_PACK.id, TEST_PACK)).toHaveLength(1);
  });

  it('persists flexible exam settings and clears per-pack or per-subject progress', () => {
    const state = createState(TEST_PACK, {
      examQuestionCount: 20,
      examTimerMode: 'fixed',
      examFixedTimeSec: 1200,
    });
    saveSettings(state);
    const reloaded = loadSettings(TEST_PACK);
    expect(reloaded.examQuestionCount).toBe(20);
    expect(reloaded.examTimerMode).toBe('fixed');
    expect(reloaded.examFixedTimeSec).toBe(1200);

    const untimed = createState(TEST_PACK, { examTimerMode: 'off', analyticsEnabled: false });
    saveSettings(untimed);
    expect(loadSettings(TEST_PACK).examTimerMode).toBe('off');
    expect(loadSettings(TEST_PACK).analyticsEnabled).toBe(false);

    state.lifetime.completedRounds = 2;
    saveProgress(TEST_PACK.id, state);
    expect(loadProgress(TEST_PACK.id, TEST_PACK).lifetime.completedRounds).toBe(2);
    clearPackProgress(TEST_PACK.id);
    expect(loadProgress(TEST_PACK.id, TEST_PACK).lifetime.completedRounds).toBe(0);

    saveProgress(TEST_PACK.id, state);
    clearSubjectProgress('geography', { getPacksBySubject: () => [TEST_PACK] });
    expect(loadProgress(TEST_PACK.id, TEST_PACK).lifetime.completedRounds).toBe(0);
  });

  it('persists completed practice rounds separately from activeRounds and clears them on new active round', () => {
    const state = createState(TEST_PACK, { mode: 'practice', questionType: 'find' });
    const sessionKey = buildRoundSessionKey(state);
    state.roundScope = {
      packId: TEST_PACK.id,
      deckId: null,
      isSharedDeck: false,
      questionType: 'find',
      selectedLevel: 'all',
      selectedCat: 'all',
      selectedSubcat: 'all',
      selectedContinent: 'all',
      weakSubsetMode: false,
      skippedSubsetMode: false,
      hasSubset: false,
      sessionKey,
    };
    state.roundPool = [state.features[0], state.features[1]];
    state.queue = [];
    state.skippedQueue = [];
    state.skippedReviewGate = false;
    state.currentTarget = null;
    state.foundIds = new Set(['f1', 'f2']);
    state.firstTryIds = new Set(['f1']);
    state.missedIds = new Set(['f2']);
    state.totalClicks = 3;
    state.correctClicks = 2;
    state.maxStreak = 1;
    state.lifetime.completedRounds = 1;

    saveProgress(TEST_PACK.id, state);
    const loaded = loadProgress(TEST_PACK.id, TEST_PACK);
    expect(Object.keys(loaded.activeRounds)).toHaveLength(0);
    expect(loaded.activeRound).toBeNull();
    expect(loaded.completedRounds[sessionKey]).toMatchObject({
      completed: true,
      sessionKey,
      roundPoolIds: ['f1', 'f2'],
      foundIds: ['f1', 'f2'],
      missedIds: ['f2'],
      firstTryIds: ['f1'],
      totalClicks: 3,
      correctClicks: 2,
    });

    // Starting a new active round in the same pack clears completedRounds
    state.roundPool = [state.features[0], state.features[1]];
    state.currentTarget = state.features[0];
    state.queue = [state.features[1]];
    state.foundIds = new Set();
    saveProgress(TEST_PACK.id, state);

    const afterRestart = loadProgress(TEST_PACK.id, TEST_PACK);
    expect(Object.keys(afterRestart.completedRounds)).toHaveLength(0);
    expect(afterRestart.activeRounds[sessionKey]).toBeTruthy();
  });
});
