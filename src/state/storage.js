import { clearSavedDecks } from '../deck/deckService.js';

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

function removeKey(key) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch (_) {
    // Ignore storage removal errors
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

  if (raw.mode === 'quiz' || raw.mode === 'study') {
    out.mode = raw.mode;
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

  for (const boolKey of ['focusMode', 'showContinentHint', 'showBorders', 'soundEnabled']) {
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
  return writeJson(SETTINGS_KEY, {
    activePackId: state.pack.id,
    activeDeckId: state.activeDeck && !state.activeDeck.isShared ? state.activeDeck.id : null,
    mode: state.mode,
    selectedCat: state.selectedCat,
    selectedSubcat: state.selectedSubcat,
    selectedContinent: state.selectedContinent,
    focusMode: state.focusMode,
    showContinentHint: state.showContinentHint,
    showBorders: state.showBorders,
    soundEnabled: state.soundEnabled,
    baseOpacity: state.baseOpacity,
  });
}

function sanitizeLifetime(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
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
  };
}

function sanitizeItemStats(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue;
    clean[id] = {
      attempts:
        Number.isFinite(entry.attempts) && entry.attempts >= 0 ? Math.floor(entry.attempts) : 0,
      correct:
        Number.isFinite(entry.correct) && entry.correct >= 0 ? Math.floor(entry.correct) : 0,
      firstTry:
        Number.isFinite(entry.firstTry) && entry.firstTry >= 0 ? Math.floor(entry.firstTry) : 0,
      missed: Number.isFinite(entry.missed) && entry.missed >= 0 ? Math.floor(entry.missed) : 0,
      lastSeen: Number.isFinite(entry.lastSeen) && entry.lastSeen >= 0 ? entry.lastSeen : 0,
    };
  }
  return clean;
}

export function loadProgress(packId) {
  const raw = readJson(progressKey(packId));
  if (!raw) {
    return {
      activeRound: null,
      itemStats: {},
      lifetime: { completedRounds: 0, bestStreak: 0, bestAccuracy: 0 },
    };
  }

  return {
    activeRound: raw.activeRound && typeof raw.activeRound === 'object' ? raw.activeRound : null,
    itemStats: sanitizeItemStats(raw.itemStats),
    lifetime: sanitizeLifetime(raw.lifetime),
  };
}

export function saveProgress(packId, state) {
  const isShared = Boolean(state.activeDeck?.isShared);
  const existing = isShared ? readJson(progressKey(packId)) : null;

  const hasActiveRound = !isShared && state.roundPool.length > 0 && state.currentTarget !== null;
  const activeRound = isShared
    ? existing?.activeRound && typeof existing.activeRound === 'object'
      ? existing.activeRound
      : null
    : hasActiveRound
      ? {
          deckId: state.activeDeck ? state.activeDeck.id : null,
          isSharedDeck: false,
          selectedCat: state.selectedCat,
          selectedSubcat: state.selectedSubcat,
          selectedContinent: state.selectedContinent,
          roundPoolIds: state.roundPool.map((f) => f.id),
          queueIds: state.queue.map((f) => f.id),
          currentTargetId: state.currentTarget.id,
          foundIds: [...state.foundIds],
          missedIds: [...state.missedIds],
          skippedIds: [...state.skippedIds],
          firstTryIds: [...state.firstTryIds],
          wrongForCurrent: state.wrongForCurrent,
          hintActive: state.hintActive,
          totalClicks: state.totalClicks,
          correctClicks: state.correctClicks,
          streak: state.streak,
          maxStreak: state.maxStreak,
        }
      : null;

  return writeJson(progressKey(packId), {
    activeRound,
    itemStats: state.itemStats,
    lifetime: state.lifetime,
  });
}

export function clearAllStorage(packIdsOrId) {
  removeKey(SETTINGS_KEY);
  const ids = Array.isArray(packIdsOrId) ? packIdsOrId : [packIdsOrId];
  ids.forEach((pid) => {
    if (!pid) return;
    removeKey(progressKey(pid));
    clearSavedDecks(pid);
  });
}
