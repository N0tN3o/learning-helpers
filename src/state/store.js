import { computeLineLength, computePolygonArea } from '../utils/geo.js';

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

function enrichFeatures(pack) {
  return pack.features.map((f) => ({
    ...f,
    _area: f.type === 'polygon' ? computePolygonArea(f.coords) : 0,
    _length: f.type === 'line' ? computeLineLength(f.coords) : 0,
  }));
}

function cloneItemStats(raw) {
  const out = {};
  if (raw) {
    for (const [id, entry] of Object.entries(raw)) {
      out[id] = { ...entry };
    }
  }
  return out;
}

export function toActiveDeck(deck) {
  if (!deck || !deck.isCustom || !Array.isArray(deck.featureIds) || deck.featureIds.length === 0) {
    return null;
  }
  return {
    id: deck.id,
    packId: deck.packId,
    name: deck.name,
    featureIds: new Set(deck.featureIds),
    isCustom: true,
    isShared: Boolean(deck.isShared),
  };
}

export function featureMatchesContinent(feature, continent) {
  if (!continent || continent === 'all') return true;
  if (Array.isArray(feature.continents) && feature.continents.length > 0) {
    return feature.continents.includes(continent);
  }
  return feature.continent === continent;
}

export function createState(pack, savedSettings = {}, savedProgress = null, initialDeck = null) {
  const { activeDeckId: _ignoredDeckId, ...cleanSettings } = savedSettings || {};
  const activeDeck = toActiveDeck(initialDeck);
  const sharedFilterReset = activeDeck?.isShared
    ? { selectedCat: 'all', selectedSubcat: 'all', selectedContinent: 'all' }
    : {};

  return {
    pack,
    features: enrichFeatures(pack),
    activeDeck,
    practiceSubsetIds: null,
    quizFiltersDirty: false,

    ...DEFAULT_SETTINGS,
    ...cleanSettings,
    ...sharedFilterReset,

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

    itemStats: cloneItemStats(savedProgress?.itemStats),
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

export function switchPackState(state, newPack, savedProgress = null, initialDeck = null) {
  state.pack = newPack;
  state.features = enrichFeatures(newPack);
  state.activeDeck = toActiveDeck(initialDeck);
  state.practiceSubsetIds = null;
  state.quizFiltersDirty = false;
  state.selectedCat = 'all';
  state.selectedSubcat = 'all';
  state.selectedContinent = 'all';
  state.selectedStudyId = null;
  state.hoveredId = null;
  state.itemStats = cloneItemStats(savedProgress?.itemStats);
  state.lifetime = {
    completedRounds: 0,
    bestStreak: 0,
    bestAccuracy: 0,
    ...(savedProgress?.lifetime || {}),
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

export function getPackScopedFeatures(state) {
  if (!state.activeDeck) return state.features;
  return state.features.filter((f) => state.activeDeck.featureIds.has(f.id));
}

export function getFeaturesForContinent(state) {
  const scoped = getPackScopedFeatures(state);
  if (state.selectedContinent === 'all') return scoped;
  return scoped.filter((f) => featureMatchesContinent(f, state.selectedContinent));
}

export function matchesFilter(state, feature) {
  if (state.activeDeck && !state.activeDeck.featureIds.has(feature.id)) return false;
  if (state.mode === 'quiz' && state.practiceSubsetIds && !state.practiceSubsetIds.has(feature.id)) {
    return false;
  }
  if (state.selectedCat !== 'all' && feature.cat !== state.selectedCat) return false;
  if (state.selectedSubcat !== 'all' && feature.subcat !== state.selectedSubcat) return false;
  if (!featureMatchesContinent(feature, state.selectedContinent)) return false;
  return true;
}

export function isSubsetFilterActive(state) {
  return (
    Boolean(state.activeDeck) ||
    Boolean(state.mode === 'quiz' && state.practiceSubsetIds) ||
    state.selectedCat !== 'all' ||
    state.selectedSubcat !== 'all' ||
    state.selectedContinent !== 'all'
  );
}

export function getFilteredFeatures(state) {
  return state.features.filter((f) => matchesFilter(state, f));
}
