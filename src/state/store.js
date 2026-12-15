import { computePolygonArea } from '../utils/geo.js';

export const DEFAULT_SETTINGS = {
  mode: 'quiz',
  selectedCat: 'all',
  selectedSubcat: 'all',
  selectedContinent: 'all',
  focusMode: true,
  showContinentHint: true,
  showBorders: true,
  soundEnabled: true,
  baseOpacity: 0.34,
};

export function createState(pack, savedSettings = {}, savedProgress = null) {
  const features = pack.features.map((f) => ({
    ...f,
    _area: f.type === 'polygon' ? computePolygonArea(f.coords) : 0,
  }));

  const clonedItemStats = {};
  if (savedProgress?.itemStats) {
    for (const [id, entry] of Object.entries(savedProgress.itemStats)) {
      clonedItemStats[id] = { ...entry };
    }
  }

  return {
    pack,
    features,

    ...DEFAULT_SETTINGS,
    ...savedSettings,

    roundPool: [],
    queue: [],
    currentTarget: null,
    foundIds: new Set(),
    missedIds: new Set(),
    skippedIds: new Set(),
    firstTryIds: new Set(),
    wrongForCurrent: 0,
    hintActive: false,
    totalClicks: 0,
    correctClicks: 0,
    streak: 0,
    maxStreak: 0,
    isAdvancing: false,

    itemStats: clonedItemStats,
    lifetime: {
      completedRounds: 0,
      bestStreak: 0,
      bestAccuracy: 0,
      ...(savedProgress?.lifetime || {}),
    },

    selectedStudyId: null,
    hoveredId: null,
    currentZoomK: 1,
  };
}

export function recordItemOutcome(state, featureId, outcome) {
  if (!featureId) return;
  if (!state.itemStats[featureId]) {
    state.itemStats[featureId] = {
      attempts: 0,
      correct: 0,
      firstTry: 0,
      missed: 0,
      lastSeen: 0,
    };
  }
  const entry = state.itemStats[featureId];
  entry.lastSeen = Date.now();

  if (outcome === 'firstTry') {
    entry.attempts += 1;
    entry.correct += 1;
    entry.firstTry += 1;
  } else if (outcome === 'found') {
    entry.attempts += 1;
    entry.correct += 1;
  } else if (outcome === 'wrong') {
    entry.attempts += 1;
    entry.missed += 1;
  } else if (outcome === 'hint' || outcome === 'skip') {
    entry.missed += 1;
  }
}

export function getFeaturesForContinent(state) {
  if (state.selectedContinent === 'all') return state.features;
  return state.features.filter((f) => f.continent === state.selectedContinent);
}

export function matchesFilter(state, feature) {
  if (state.selectedCat !== 'all' && feature.cat !== state.selectedCat) return false;
  if (state.selectedSubcat !== 'all' && feature.subcat !== state.selectedSubcat) return false;
  if (state.selectedContinent !== 'all' && feature.continent !== state.selectedContinent) return false;
  return true;
}

export function isSubsetFilterActive(state) {
  return (
    state.selectedCat !== 'all' ||
    state.selectedSubcat !== 'all' ||
    state.selectedContinent !== 'all'
  );
}

export function getFilteredFeatures(state) {
  return state.features.filter((f) => matchesFilter(state, f));
}
