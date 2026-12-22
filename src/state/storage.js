import { isValidEducationLevel } from '../data/educationLevels.js';
import {
  EXAM_TIERS,
  detectPracticeTier,
  sanitizeExamFixedTimeSec,
  sanitizeExamQuestionCount,
  sanitizeExamTimerMode,
  sanitizePracticeRules,
} from '../quiz/difficulty.js';

const SETTINGS_KEY = 'lh:v1:settings';

function progressKey(packId) {
  return `lh:v1:progress:${packId}`;
}

function readJson(key) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

function writeJson(key, value) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (_) {
    return false;
  }
}

function clampOpacity(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return null;
  return Math.min(0.75, Math.max(0.15, Math.round(num * 100) / 100));
}

export function loadActivePackId(registry) {
  const raw = readJson(SETTINGS_KEY);
  if (raw && typeof raw.activePackId === 'string' && registry?.hasPack(raw.activePackId)) {
    return raw.activePackId;
  }
  return registry ? registry.DEFAULT_PACK_ID : 'world-landforms-101';
}

export function loadSettings(pack) {
  const raw = readJson(SETTINGS_KEY);
  if (!raw) return {};

  const out = {};
  const samePack = !raw.activePackId || raw.activePackId === pack.id;

  if (raw.mode === 'quiz') {
    out.mode = 'practice';
  } else if (raw.mode === 'study' || raw.mode === 'practice' || raw.mode === 'exam') {
    out.mode = raw.mode;
  }

  if (
    raw.questionType === 'find' ||
    raw.questionType === 'identify-choice' ||
    raw.questionType === 'identify-type'
  ) {
    out.questionType = raw.questionType;
  }

  if (raw.theme === 'light' || raw.theme === 'dark') {
    out.theme = raw.theme;
  }

  if (isValidEducationLevel(raw.selectedLevel)) {
    out.selectedLevel = raw.selectedLevel;
  }

  if (samePack) {
    if (
      raw.selectedCat === 'all' ||
      (typeof raw.selectedCat === 'string' && pack.categories[raw.selectedCat])
    ) {
      out.selectedCat = raw.selectedCat;
    }

    const resolvedCat = out.selectedCat ?? 'all';
    if (raw.selectedSubcat === 'all') {
      out.selectedSubcat = 'all';
    } else if (
      typeof raw.selectedSubcat === 'string' &&
      pack.subcategories?.[raw.selectedSubcat] &&
      pack.subcategories[raw.selectedSubcat].parentCat === resolvedCat
    ) {
      out.selectedSubcat = raw.selectedSubcat;
    }

    if (
      raw.selectedContinent === 'all' ||
      (typeof raw.selectedContinent === 'string' && pack.continents.includes(raw.selectedContinent))
    ) {
      out.selectedContinent = raw.selectedContinent;
    }

    if (typeof raw.activeDeckId === 'string' && raw.activeDeckId) {
      out.activeDeckId = raw.activeDeckId;
    }
  }

  if (
    raw.practiceRules ||
    typeof raw.showContinentHint === 'boolean' ||
    typeof raw.showBorders === 'boolean'
  ) {
    out.practiceRules = sanitizePracticeRules(raw.practiceRules, raw);
    out.practiceTier = detectPracticeTier(out.practiceRules);
  }

  if (typeof raw.examTier === 'string' && EXAM_TIERS[raw.examTier]) {
    out.examTier = raw.examTier;
  }

  if (raw.examTimerMode !== undefined || typeof raw.examTimerEnabled === 'boolean') {
    out.examTimerMode = sanitizeExamTimerMode(raw.examTimerMode, raw.examTimerEnabled);
    out.examTimerEnabled = out.examTimerMode !== 'off';
  }

  if (raw.examQuestionCount !== undefined) {
    out.examQuestionCount = sanitizeExamQuestionCount(raw.examQuestionCount);
  }

  if (raw.examFixedTimeSec !== undefined) {
    out.examFixedTimeSec = sanitizeExamFixedTimeSec(raw.examFixedTimeSec);
  }

  for (const boolKey of ['focusMode', 'soundEnabled', 'smartOrder', 'colorblindMode']) {
    if (typeof raw[boolKey] === 'boolean') {
      out[boolKey] = raw[boolKey];
    }
  }

  const opacity = clampOpacity(raw.baseOpacity);
  if (opacity !== null) {
    out.baseOpacity = opacity;
  }

  return out;
}

export function saveSettings(state) {
  const isShared = Boolean(state.activeDeck?.isShared);
  const prev = isShared ? readJson(SETTINGS_KEY) || {} : null;

  const sharedCommon = {
    mode: state.mode,
    questionType: state.questionType,
    selectedLevel: isValidEducationLevel(state.selectedLevel) ? state.selectedLevel : 'all',
    practiceTier: state.practiceTier,
    practiceRules: { ...state.practiceRules },
    examTier: state.examTier,
    examTimerMode: sanitizeExamTimerMode(state.examTimerMode, state.examTimerEnabled),
    examTimerEnabled: sanitizeExamTimerMode(state.examTimerMode, state.examTimerEnabled) !== 'off',
    examQuestionCount: sanitizeExamQuestionCount(state.examQuestionCount),
    examFixedTimeSec: sanitizeExamFixedTimeSec(state.examFixedTimeSec),
    smartOrder: state.smartOrder,
    focusMode: state.focusMode,
    soundEnabled: state.soundEnabled,
    theme: state.theme,
    colorblindMode: state.colorblindMode,
    baseOpacity: state.baseOpacity,
  };

  const payload = isShared
    ? {
        activePackId: typeof prev.activePackId === 'string' ? prev.activePackId : state.pack.id,
        activeDeckId: typeof prev.activeDeckId === 'string' ? prev.activeDeckId : null,
        selectedCat: typeof prev.selectedCat === 'string' ? prev.selectedCat : 'all',
        selectedSubcat: typeof prev.selectedSubcat === 'string' ? prev.selectedSubcat : 'all',
        selectedContinent:
          typeof prev.selectedContinent === 'string' ? prev.selectedContinent : 'all',
        ...sharedCommon,
      }
    : {
        activePackId: state.pack.id,
        activeDeckId: state.activeDeck ? state.activeDeck.id : null,
        selectedCat: state.selectedCat,
        selectedSubcat: state.selectedSubcat,
        selectedContinent: state.selectedContinent,
        ...sharedCommon,
      };

  return writeJson(SETTINGS_KEY, payload);
}

function sanitizeLifetime(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawGrade = Number(src.bestExamGrade);
  return {
    completedRounds:
      Number.isFinite(src.completedRounds) && src.completedRounds >= 0
        ? Math.floor(src.completedRounds)
        : 0,
    bestStreak:
      Number.isFinite(src.bestStreak) && src.bestStreak >= 0 ? Math.floor(src.bestStreak) : 0,
    bestAccuracy:
      Number.isFinite(src.bestAccuracy) && src.bestAccuracy >= 0
        ? Math.min(100, Math.round(src.bestAccuracy))
        : 0,
    completedExams:
      Number.isFinite(src.completedExams) && src.completedExams >= 0
        ? Math.floor(src.completedExams)
        : 0,
    bestExamGrade:
      Number.isFinite(rawGrade) && rawGrade >= 0 ? Math.min(5, Math.floor(rawGrade)) : 0,
    bestExamAccuracy:
      Number.isFinite(src.bestExamAccuracy) && src.bestExamAccuracy >= 0
        ? Math.min(100, Math.round(src.bestExamAccuracy))
        : 0,
  };
}

function sanitizeItemStats(raw, pack = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const validIds = pack ? new Set(pack.features.map((f) => f.id)) : null;
  const clean = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue;
    if (validIds && !validIds.has(id)) continue;
    const item = {
      attempts:
        Number.isFinite(entry.attempts) && entry.attempts >= 0 ? Math.floor(entry.attempts) : 0,
      correct:
        Number.isFinite(entry.correct) && entry.correct >= 0 ? Math.floor(entry.correct) : 0,
      firstTry:
        Number.isFinite(entry.firstTry) && entry.firstTry >= 0 ? Math.floor(entry.firstTry) : 0,
      missed: Number.isFinite(entry.missed) && entry.missed >= 0 ? Math.floor(entry.missed) : 0,
      lastSeen: Number.isFinite(entry.lastSeen) && entry.lastSeen >= 0 ? entry.lastSeen : 0,
    };
    if (Number.isFinite(entry.consecutiveFirstTry) && entry.consecutiveFirstTry >= 0) {
      item.consecutiveFirstTry = Math.floor(entry.consecutiveFirstTry);
    }
    clean[id] = item;
  }
  return clean;
}

export function buildRoundSessionKey(scope) {
  if (!scope || typeof scope !== 'object') return 'normal||all|all|all|all|find';
  const deckId = scope.activeDeck ? scope.activeDeck.id : scope.deckId || '';
  const level = scope.selectedLevel || 'all';
  const cat = scope.selectedCat || 'all';
  const subcat = scope.selectedSubcat || 'all';
  const cont = scope.selectedContinent || 'all';
  const qtype = scope.questionType || 'find';

  const hasSubset =
    Boolean(scope.weakSubsetMode) ||
    Boolean(scope.skippedSubsetMode) ||
    (scope.practiceSubsetIds instanceof Set
      ? scope.practiceSubsetIds.size > 0
      : Array.isArray(scope.practiceSubsetIds) && scope.practiceSubsetIds.length > 0);

  if (hasSubset) {
    const subsetKind = scope.weakSubsetMode
      ? 'weak'
      : scope.skippedSubsetMode
        ? 'skipped'
        : 'missed';
    return `subset|${subsetKind}|${deckId}|${level}|${qtype}`;
  }

  return `normal|${deckId}|${level}|${cat}|${subcat}|${cont}|${qtype}`;
}

function isStartedRoundPayload(ar) {
  if (!ar || typeof ar !== 'object') return false;
  if (!Array.isArray(ar.roundPoolIds) || ar.roundPoolIds.length === 0) return false;
  const found = Array.isArray(ar.foundIds) ? ar.foundIds.length : 0;
  const clicks = Number.isFinite(ar.totalClicks) ? ar.totalClicks : 0;
  const everSkipped = Array.isArray(ar.everSkippedIds) ? ar.everSkippedIds.length : 0;
  const skippedQueue = Array.isArray(ar.skippedQueueIds) ? ar.skippedQueueIds.length : 0;
  return (
    found > 0 ||
    clicks > 0 ||
    everSkipped > 0 ||
    skippedQueue > 0 ||
    Boolean(ar.skippedReviewGate)
  );
}

function extractActiveRoundsMap(raw) {
  const map = {};
  if (raw?.activeRounds && typeof raw.activeRounds === 'object' && !Array.isArray(raw.activeRounds)) {
    for (const [k, v] of Object.entries(raw.activeRounds)) {
      if (v && typeof v === 'object' && Array.isArray(v.roundPoolIds) && v.roundPoolIds.length > 0) {
        map[k] = { ...v, sessionKey: k };
      }
    }
  } else if (
    raw?.activeRound &&
    typeof raw.activeRound === 'object' &&
    Array.isArray(raw.activeRound.roundPoolIds) &&
    raw.activeRound.roundPoolIds.length > 0
  ) {
    const key = raw.activeRound.sessionKey || buildRoundSessionKey(raw.activeRound);
    map[key] = { ...raw.activeRound, sessionKey: key };
  }
  return map;
}

function pickMostRecentRound(activeRounds) {
  let best = null;
  let bestTs = -1;
  for (const ar of Object.values(activeRounds || {})) {
    if (!ar || typeof ar !== 'object') continue;
    const ts = Number.isFinite(ar.updatedAt) ? ar.updatedAt : 0;
    if (!best || ts > bestTs) {
      best = ar;
      bestTs = ts;
    }
  }
  return best;
}

export function loadProgress(packId, pack = null) {
  const raw = readJson(progressKey(packId));
  if (!raw) {
    return {
      activeRound: null,
      activeRounds: {},
      itemStats: {},
      lifetime: sanitizeLifetime(null),
    };
  }

  const activeRounds = extractActiveRoundsMap(raw);
  const mostRecent = pickMostRecentRound(activeRounds);

  return {
    activeRound:
      mostRecent || (raw.activeRound && typeof raw.activeRound === 'object' ? raw.activeRound : null),
    activeRounds,
    itemStats: sanitizeItemStats(raw.itemStats, pack),
    lifetime: sanitizeLifetime(raw.lifetime),
  };
}

export function saveProgress(packId, state) {
  const scope = state.roundScope || null;
  const wrongPackScope = Boolean(scope && scope.packId && scope.packId !== packId);
  const studyWithoutLoadedRound =
    state.mode === 'study' && state.roundPool.length === 0 && state.currentTarget === null;
  const preserveExistingRound =
    wrongPackScope ||
    Boolean(scope ? scope.isSharedDeck : state.activeDeck?.isShared) ||
    Boolean(state.quizFiltersDirty) ||
    state.mode === 'exam' ||
    Boolean(state.practiceSnapshot) ||
    studyWithoutLoadedRound;
  const existing = readJson(progressKey(packId));
  const nextActiveRounds = extractActiveRoundsMap(existing);

  const hasActiveRound =
    !preserveExistingRound &&
    state.roundPool.length > 0 &&
    (state.currentTarget !== null || (state.skippedReviewGate && state.skippedQueue.length > 0));

  let activeRound = pickMostRecentRound(nextActiveRounds);

  if (!preserveExistingRound) {
    const scopeSrc = scope || state;
    const sessionKey = scope?.sessionKey || buildRoundSessionKey(scopeSrc);
    if (hasActiveRound) {
      const payload = {
        sessionKey,
        deckId: scope ? scope.deckId : state.activeDeck ? state.activeDeck.id : null,
        isSharedDeck: false,
        questionType: scopeSrc.questionType || 'find',
        selectedLevel: scopeSrc.selectedLevel || 'all',
        weakSubsetMode: Boolean(scopeSrc.weakSubsetMode),
        skippedSubsetMode: Boolean(scopeSrc.skippedSubsetMode),
        selectedCat: scopeSrc.selectedCat || 'all',
        selectedSubcat: scopeSrc.selectedSubcat || 'all',
        selectedContinent: scopeSrc.selectedContinent || 'all',
        practiceSubsetIds: state.practiceSubsetIds ? [...state.practiceSubsetIds] : null,
        roundPoolIds: state.roundPool.map((f) => f.id),
        queueIds: state.queue.map((f) => f.id),
        skippedQueueIds: (state.skippedQueue || []).map((f) => f.id),
        skippedReviewGate: Boolean(state.skippedReviewGate),
        skippedReviewStarted: Boolean(state.skippedReviewStarted),
        currentTargetId: state.currentTarget ? state.currentTarget.id : null,
        foundIds: [...state.foundIds],
        missedIds: [...state.missedIds],
        skippedIds: [...state.skippedIds],
        everSkippedIds: [...(state.everSkippedIds || [])],
        firstTryIds: [...state.firstTryIds],
        wrongForCurrent: state.wrongForCurrent,
        hintActive: state.hintActive,
        totalClicks: state.totalClicks,
        correctClicks: state.correctClicks,
        streak: state.streak,
        maxStreak: state.maxStreak,
        updatedAt: Date.now(),
      };

      // Prune other unstarted 0-click slots so only genuinely started sessions accumulate
      for (const [k, v] of Object.entries(nextActiveRounds)) {
        if (k !== sessionKey && !isStartedRoundPayload(v)) {
          delete nextActiveRounds[k];
        }
      }
      nextActiveRounds[sessionKey] = payload;

      // Cap stored started sessions per pack to 8 most recently updated
      const startedKeys = Object.entries(nextActiveRounds)
        .filter(([k, v]) => k !== sessionKey && isStartedRoundPayload(v))
        .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
      if (startedKeys.length > 7) {
        for (const [oldKey] of startedKeys.slice(7)) {
          delete nextActiveRounds[oldKey];
        }
      }

      activeRound = payload;
    } else {
      delete nextActiveRounds[sessionKey];
      activeRound = pickMostRecentRound(nextActiveRounds);
    }
  } else if (existing?.activeRound && typeof existing.activeRound === 'object' && !activeRound) {
    activeRound = existing.activeRound;
  }

  return writeJson(progressKey(packId), {
    activeRound,
    activeRounds: nextActiveRounds,
    itemStats: state.itemStats,
    lifetime: state.lifetime,
  });
}

export function removeSavedActiveRound(packId, sessionKey) {
  if (!packId || !sessionKey) return false;
  const existing = readJson(progressKey(packId));
  if (!existing) return false;
  const nextActiveRounds = extractActiveRoundsMap(existing);
  if (!Object.prototype.hasOwnProperty.call(nextActiveRounds, sessionKey)) {
    return false;
  }
  delete nextActiveRounds[sessionKey];
  const nextActiveRound = pickMostRecentRound(nextActiveRounds);
  return writeJson(progressKey(packId), {
    activeRound: nextActiveRound,
    activeRounds: nextActiveRounds,
    itemStats: existing.itemStats || {},
    lifetime: sanitizeLifetime(existing.lifetime),
  });
}

export function clearProgressStorage() {
  try {
    if (typeof localStorage === 'undefined') return;
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (typeof k === 'string' && k.startsWith('lh:v1:progress:')) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (_) {
    // Ignore storage removal errors
  }
}

export function clearAllStorage() {
  try {
    if (typeof localStorage === 'undefined') return;
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (typeof k === 'string' && k.startsWith('lh:')) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (_) {
    // Ignore storage removal errors
  }
}
