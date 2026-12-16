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
  const isShared = Boolean(state.activeDeck?.isShared);
  const prev = isShared ? readJson(SETTINGS_KEY) || {} : null;

  const payload = isShared
    ? {
        activePackId: typeof prev.activePackId === 'string' ? prev.activePackId : state.pack.id,
        activeDeckId: typeof prev.activeDeckId === 'string' ? prev.activeDeckId : null,
        selectedCat: typeof prev.selectedCat === 'string' ? prev.selectedCat : 'all',
        selectedSubcat: typeof prev.selectedSubcat === 'string' ? prev.selectedSubcat : 'all',
        selectedContinent:
          typeof prev.selectedContinent === 'string' ? prev.selectedContinent : 'all',
        mode: state.mode,
        focusMode: state.focusMode,
        showContinentHint: state.showContinentHint,
        showBorders: state.showBorders,
        soundEnabled: state.soundEnabled,
        baseOpacity: state.baseOpacity,
      }
    : {
        activePackId: state.pack.id,
        activeDeckId: state.activeDeck ? state.activeDeck.id : null,
        mode: state.mode,
        selectedCat: state.selectedCat,
        selectedSubcat: state.selectedSubcat,
        selectedContinent: state.selectedContinent,
        focusMode: state.focusMode,
        showContinentHint: state.showContinentHint,
        showBorders: state.showBorders,
        soundEnabled: state.soundEnabled,
        baseOpacity: state.baseOpacity,
      };

  return writeJson(SETTINGS_KEY, payload);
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

function sanitizeItemStats(raw, pack = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const validIds = pack ? new Set(pack.features.map((f) => f.id)) : null;
  const clean = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue;
    if (validIds && !validIds.has(id)) continue;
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

export function loadProgress(packId, pack = null) {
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
    itemStats: sanitizeItemStats(raw.itemStats, pack),
    lifetime: sanitizeLifetime(raw.lifetime),
  };
}

export function saveProgress(packId, state) {
  const preserveExistingRound = Boolean(state.activeDeck?.isShared) || Boolean(state.quizFiltersDirty);
  const existing = preserveExistingRound ? readJson(progressKey(packId)) : null;

  const hasActiveRound =
    !preserveExistingRound && state.roundPool.length > 0 && state.currentTarget !== null;
  const activeRound = preserveExistingRound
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
          practiceSubsetIds: state.practiceSubsetIds ? [...state.practiceSubsetIds] : null,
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
