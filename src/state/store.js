import {
  featureMatchesLevel,
  isValidEducationLevel,
} from '../data/educationLevels.js';
import {
  DEFAULT_PRACTICE_RULES,
  EXAM_TIERS,
  detectPracticeTier,
  sanitizeExamFixedTimeSec,
  sanitizeExamQuestionCount,
  sanitizeExamTimerMode,
  sanitizePracticeRules,
} from '../quiz/difficulty.js';
import { computeLineLength, computePolygonArea } from '../utils/geo.js';

export const DEFAULT_LIFETIME = {
  completedRounds: 0,
  bestStreak: 0,
  bestAccuracy: 0,
  completedExams: 0,
  bestExamGrade: 0,
  bestExamAccuracy: 0,
};

export const DEFAULT_SETTINGS = {
  mode: 'practice',
  questionType: 'find',
  selectedLevel: 'all',
  selectedCat: 'all',
  selectedSubcat: 'all',
  selectedContinent: 'all',
  practiceTier: 'easy',
  practiceRules: { ...DEFAULT_PRACTICE_RULES },
  examTier: 'medium',
  examTimerEnabled: true,
  examQuestionCount: 'all',
  examTimerMode: 'auto',
  examFixedTimeSec: 1200,
  smartOrder: false,
  focusMode: true,
  soundEnabled: true,
  theme: 'light',
  colorblindMode: false,
  baseOpacity: 0.45,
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

export function isPracticeMode(state) {
  return state.mode === 'practice';
}

export function isExamRunning(state) {
  return state.mode === 'exam' && state.examStatus === 'running';
}

export function isQuizLikeMode(state) {
  return state.mode === 'practice' || state.mode === 'exam';
}

export function isReverseMode(state) {
  return state.questionType === 'identify-choice' || state.questionType === 'identify-type';
}

function resolveQuestionType(raw) {
  if (raw === 'find' || raw === 'identify-choice' || raw === 'identify-type') return raw;
  return DEFAULT_SETTINGS.questionType;
}

function resolveMode(rawMode) {
  if (rawMode === 'study' || rawMode === 'practice' || rawMode === 'exam') return rawMode;
  if (rawMode === 'quiz') return 'practice';
  return DEFAULT_SETTINGS.mode;
}

export function createState(pack, savedSettings = {}, savedProgress = null, initialDeck = null) {
  const {
    activeDeckId: _ignoredDeckId,
    showContinentHint: legacyContHint,
    showBorders: legacyBorders,
    practiceRules: savedPracticeRules,
    ...cleanSettings
  } = savedSettings || {};

  const activeDeck = toActiveDeck(initialDeck);
  const sharedFilterReset = activeDeck?.isShared
    ? { selectedLevel: 'all', selectedCat: 'all', selectedSubcat: 'all', selectedContinent: 'all' }
    : {};

  const practiceRules = sanitizePracticeRules(savedPracticeRules, {
    showContinentHint: legacyContHint,
    showBorders: legacyBorders,
  });
  const practiceTier = detectPracticeTier(practiceRules);
  const examTier = EXAM_TIERS[cleanSettings.examTier] ? cleanSettings.examTier : DEFAULT_SETTINGS.examTier;
  const examQuestionCount = sanitizeExamQuestionCount(cleanSettings.examQuestionCount);
  const examTimerMode = sanitizeExamTimerMode(
    cleanSettings.examTimerMode,
    cleanSettings.examTimerEnabled
  );
  const examFixedTimeSec = sanitizeExamFixedTimeSec(cleanSettings.examFixedTimeSec);
  const examTimerEnabled = examTimerMode !== 'off';
  const mode = resolveMode(cleanSettings.mode);
  const questionType = resolveQuestionType(cleanSettings.questionType);
  const selectedLevel = activeDeck?.isShared
    ? 'all'
    : isValidEducationLevel(cleanSettings.selectedLevel)
      ? cleanSettings.selectedLevel
      : DEFAULT_SETTINGS.selectedLevel;
  const theme = cleanSettings.theme === 'dark' ? 'dark' : 'light';

  return {
    pack,
    features: enrichFeatures(pack),
    activeDeck,
    practiceSubsetIds: null,
    weakSubsetMode: false,
    skippedSubsetMode: false,
    practiceSnapshot: null,
    quizFiltersDirty: false,

    ...DEFAULT_SETTINGS,
    ...cleanSettings,
    ...sharedFilterReset,
    mode,
    questionType,
    selectedLevel,
    theme,
    practiceRules,
    practiceTier,
    examTier,
    examQuestionCount,
    examTimerMode,
    examFixedTimeSec,
    examTimerEnabled,

    roundPool: [],
    roundScope: null,
    queue: [],
    skippedQueue: [],
    skippedReviewGate: false,
    skippedReviewStarted: false,
    currentTarget: null,
    questionSeq: 0,
    pendingSpellcheck: null,
    currentChoices: [],
    eliminatedChoiceIds: new Set(),
    foundIds: new Set(),
    missedIds: new Set(),
    skippedIds: new Set(),
    everSkippedIds: new Set(),
    firstTryIds: new Set(),
    wrongForCurrent: 0,
    hintActive: false,
    totalClicks: 0,
    correctClicks: 0,
    streak: 0,
    maxStreak: 0,
    isAdvancing: false,

    examStatus: 'idle',
    examWrongIds: new Set(),
    examTimedOutIds: new Set(),
    examAnswers: [],
    examElapsedSec: 0,
    examTimeLimitSec: 0,
    examRemainingSec: 0,
    examFinishedByTimeout: false,
    examActivePresetLabel: null,

    itemStats: cloneItemStats(savedProgress?.itemStats),
    lifetime: {
      ...DEFAULT_LIFETIME,
      ...(savedProgress?.lifetime || {}),
    },

    selectedStudyId: null,
    hoveredId: null,
    currentZoomK: 1,
  };
}

export function resetExamRuntimeState(state) {
  state.examStatus = 'idle';
  state.examWrongIds.clear();
  state.examTimedOutIds.clear();
  state.examAnswers = [];
  state.examElapsedSec = 0;
  state.examTimeLimitSec = 0;
  state.examRemainingSec = 0;
  state.examFinishedByTimeout = false;
  state.examActivePresetLabel = null;
  state.pendingSpellcheck = null;
  state.skippedQueue = [];
  state.skippedReviewGate = false;
  state.skippedReviewStarted = false;
  state.everSkippedIds.clear();
  state.currentChoices = [];
  state.eliminatedChoiceIds.clear();
}

export function switchPackState(state, newPack, savedProgress = null, initialDeck = null) {
  state.pack = newPack;
  state.features = enrichFeatures(newPack);
  state.activeDeck = toActiveDeck(initialDeck);
  state.practiceSubsetIds = null;
  state.weakSubsetMode = false;
  state.skippedSubsetMode = false;
  state.practiceSnapshot = null;
  state.quizFiltersDirty = false;
  state.selectedCat = 'all';
  state.selectedSubcat = 'all';
  state.selectedContinent = 'all';
  state.selectedStudyId = null;
  state.hoveredId = null;
  state.roundPool = [];
  state.roundScope = null;
  state.queue = [];
  state.skippedQueue = [];
  state.skippedReviewGate = false;
  state.skippedReviewStarted = false;
  state.currentTarget = null;
  state.questionSeq += 1;
  state.pendingSpellcheck = null;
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
  state.isAdvancing = false;
  resetExamRuntimeState(state);
  state.itemStats = cloneItemStats(savedProgress?.itemStats);
  state.lifetime = {
    ...DEFAULT_LIFETIME,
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
      consecutiveFirstTry: 0,
      lastSeen: 0,
    };
  }
  const entry = state.itemStats[featureId];
  entry.lastSeen = Date.now();

  if (outcome === 'firstTry') {
    entry.attempts += 1;
    entry.correct += 1;
    entry.firstTry += 1;
    entry.consecutiveFirstTry = (entry.consecutiveFirstTry || 0) + 1;
  } else if (outcome === 'found') {
    entry.attempts += 1;
    entry.correct += 1;
    entry.consecutiveFirstTry = 0;
  } else if (outcome === 'wrong') {
    entry.attempts += 1;
    entry.missed += 1;
    entry.consecutiveFirstTry = 0;
  } else if (outcome === 'hint' || outcome === 'skip') {
    entry.missed += 1;
    entry.consecutiveFirstTry = 0;
  }
}

export function getPackScopedFeatures(state) {
  if (!state.activeDeck) return state.features;
  return state.features.filter((f) => state.activeDeck.featureIds.has(f.id));
}

export function getLevelScopedFeatures(state) {
  const scoped = getPackScopedFeatures(state);
  if (!state.selectedLevel || state.selectedLevel === 'all') return scoped;
  return scoped.filter((f) => featureMatchesLevel(f, state.selectedLevel));
}

export function getFeaturesForContinent(state) {
  const scoped = getLevelScopedFeatures(state);
  if (state.selectedContinent === 'all') return scoped;
  return scoped.filter((f) => featureMatchesContinent(f, state.selectedContinent));
}

export function matchesFilter(state, feature) {
  if (state.activeDeck && !state.activeDeck.featureIds.has(feature.id)) return false;
  if (state.mode === 'practice' && state.practiceSubsetIds && !state.practiceSubsetIds.has(feature.id)) {
    return false;
  }
  if (!featureMatchesLevel(feature, state.selectedLevel)) return false;
  if (state.selectedCat !== 'all' && feature.cat !== state.selectedCat) return false;
  if (state.selectedSubcat !== 'all' && feature.subcat !== state.selectedSubcat) return false;
  if (!featureMatchesContinent(feature, state.selectedContinent)) return false;
  return true;
}

export function isSubsetFilterActive(state) {
  return (
    Boolean(state.activeDeck) ||
    Boolean(state.mode === 'practice' && state.practiceSubsetIds) ||
    (state.selectedLevel && state.selectedLevel !== 'all') ||
    state.selectedCat !== 'all' ||
    state.selectedSubcat !== 'all' ||
    state.selectedContinent !== 'all'
  );
}

export function getFilteredFeatures(state) {
  return state.features.filter((f) => matchesFilter(state, f));
}
