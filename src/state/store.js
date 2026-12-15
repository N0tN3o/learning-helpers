import { computePolygonArea } from '../utils/geo.js';

export function createState(pack) {
  const features = pack.features.map((f) => ({
    ...f,
    _area: f.type === 'polygon' ? computePolygonArea(f.coords) : 0,
  }));

  return {
    pack,
    features,

    mode: 'quiz',
    selectedCat: 'all',
    selectedSubcat: 'all',
    selectedContinent: 'all',
    focusMode: true,
    showContinentHint: true,
    showBorders: true,
    soundEnabled: true,
    baseOpacity: 0.34,

    roundPool: [],
    queue: [],
    currentTarget: null,
    foundIds: new Set(),
    missedIds: new Set(),
    firstTryIds: new Set(),
    wrongForCurrent: 0,
    hintActive: false,
    totalClicks: 0,
    correctClicks: 0,
    streak: 0,
    maxStreak: 0,
    isAdvancing: false,

    selectedStudyId: null,
    hoveredId: null,
    currentZoomK: 1,
  };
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
