import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureMatchesLevel, isValidEducationLevel } from '../src/data/educationLevels.js';
import { createQuizEngine } from '../src/quiz/quizEngine.js';
import { loadSettings, saveSettings } from '../src/state/storage.js';
import {
  createState,
  getFilteredFeatures,
  getLevelScopedFeatures,
  isSubsetFilterActive,
  matchesFilter,
  switchPackState,
} from '../src/state/store.js';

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

const PACK = {
  id: 'lvl-pack',
  subject: 'geography',
  title: 'Level Pack',
  categories: {
    lanc: { id: 'lanc', label: 'Lánchegységek' },
    siksag: { id: 'siksag', label: 'Síkságok' },
  },
  subcategories: {},
  continents: ['Európa', 'Ázsia'],
  features: [
    { id: 'f1', name: 'Alpok', cat: 'lanc', type: 'point', continent: 'Európa', coords: [10, 46], levels: ['altalanos', 'kozep', 'emelt'] },
    { id: 'f2', name: 'Párizsi-medence', cat: 'siksag', type: 'point', continent: 'Európa', coords: [2, 49], levels: ['kozep', 'emelt'] },
    { id: 'f3', name: 'Karszt-hg.', cat: 'lanc', type: 'point', continent: 'Európa', coords: [14, 45.7], levels: ['emelt'] },
    { id: 'f4', name: 'Szulejmán-hg.', cat: 'lanc', type: 'point', continent: 'Ázsia', coords: [70, 31], levels: [] },
  ],
};

function createMocks() {
  return {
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
    onStateChange: vi.fn(),
  };
}

describe('education levels filtering & persistence', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates and matches feature education levels accurately', () => {
    expect(isValidEducationLevel('all')).toBe(true);
    expect(isValidEducationLevel('altalanos')).toBe(true);
    expect(isValidEducationLevel('kozep')).toBe(true);
    expect(isValidEducationLevel('emelt')).toBe(true);
    expect(isValidEducationLevel('phd')).toBe(false);

    expect(featureMatchesLevel(PACK.features[3], 'all')).toBe(true);
    expect(featureMatchesLevel(PACK.features[3], 'emelt')).toBe(false);
    expect(featureMatchesLevel(PACK.features[0], 'altalanos')).toBe(true);
    expect(featureMatchesLevel(PACK.features[1], 'altalanos')).toBe(false);
    expect(featureMatchesLevel(PACK.features[1], 'kozep')).toBe(true);
    expect(featureMatchesLevel(PACK.features[2], 'kozep')).toBe(false);
    expect(featureMatchesLevel(PACK.features[2], 'emelt')).toBe(true);
  });

  it('combines selectedLevel cleanly with category and continent filters and preserves level across pack switches', () => {
    const state = createState(PACK, { selectedLevel: 'kozep' });
    expect(isSubsetFilterActive(state)).toBe(true);
    expect(getLevelScopedFeatures(state).map((f) => f.id)).toEqual(['f1', 'f2']);

    state.selectedCat = 'lanc';
    expect(getFilteredFeatures(state).map((f) => f.id)).toEqual(['f1']);
    expect(matchesFilter(state, state.features[1])).toBe(false);

    // Switching packs preserves selectedLevel
    switchPackState(state, PACK);
    expect(state.selectedLevel).toBe('kozep');
    expect(state.selectedCat).toBe('all');
  });

  it('persists selectedLevel in settings and validates snapshot/round restoration against level', () => {
    const state = createState(PACK, { selectedLevel: 'emelt' });
    saveSettings(state);
    expect(loadSettings(PACK).selectedLevel).toBe('emelt');

    // Shared deck resets selectedLevel to 'all' so no shared items get hidden
    const sharedState = createState(PACK, { selectedLevel: 'altalanos' }, null, {
      id: 'shared',
      packId: PACK.id,
      name: 'Shared',
      featureIds: ['f3', 'f4'],
      isCustom: true,
      isShared: true,
    });
    expect(sharedState.selectedLevel).toBe('all');

    const engine = createQuizEngine({ state, ...createMocks() });
    engine.startNewRound();
    expect(state.roundPool.map((f) => f.id).sort()).toEqual(['f1', 'f2', 'f3']);

    engine.capturePracticeSnapshot();
    // Changing selectedLevel invalidates snapshot restore
    state.selectedLevel = 'altalanos';
    expect(engine.restorePracticeSnapshot()).toBe(false);
  });
});
