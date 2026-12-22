import { featureMatchesLevel } from '../data/educationLevels.js';
import { getWeakFeatures } from '../quiz/spacedRepetition.js';
import { loadActivePackId, loadProgress } from '../state/storage.js';

export function hasStartedActiveRound(ar) {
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

export function findContinuableRound(packs, packRegistry = null) {
  if (!Array.isArray(packs) || packs.length === 0) return null;
  const lastActiveId = packRegistry ? loadActivePackId(packRegistry) : null;
  const candidates = [];

  for (const pack of packs) {
    const progress = loadProgress(pack.id, pack);
    const ar = progress.activeRound;
    if (!hasStartedActiveRound(ar)) continue;

    candidates.push({
      pack,
      activeRound: ar,
      found: Array.isArray(ar.foundIds) ? ar.foundIds.length : 0,
      total: ar.roundPoolIds.length,
      updatedAt: Number.isFinite(ar.updatedAt) ? ar.updatedAt : 0,
      isLastActive: pack.id === lastActiveId,
    });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
    if (a.isLastActive !== b.isLastActive) return a.isLastActive ? -1 : 1;
    return 0;
  });

  const best = candidates[0];
  return {
    pack: best.pack,
    activeRound: best.activeRound,
    found: best.found,
    total: best.total,
  };
}

export function summarizePackProgress(pack, selectedLevel = 'all') {
  const progress = loadProgress(pack.id, pack);
  const stats = progress.itemStats || {};
  const scopedFeatures = pack.features.filter((f) => featureMatchesLevel(f, selectedLevel));
  let practiced = 0;
  for (const f of scopedFeatures) {
    const st = stats[f.id];
    if (st && (st.correct > 0 || st.attempts > 0)) {
      practiced += 1;
    }
  }
  const weakCount = getWeakFeatures(scopedFeatures, stats).length;
  const activeFound = Array.isArray(progress.activeRound?.foundIds)
    ? progress.activeRound.foundIds.length
    : 0;
  const activeTotal = Array.isArray(progress.activeRound?.roundPoolIds)
    ? progress.activeRound.roundPoolIds.length
    : 0;
  const pct = scopedFeatures.length > 0 ? Math.round((practiced / scopedFeatures.length) * 100) : 0;

  return {
    progress,
    practiced,
    total: scopedFeatures.length,
    pct,
    weakCount,
    activeFound,
    activeTotal,
    hasActiveRound: hasStartedActiveRound(progress.activeRound),
  };
}

export function groupPacks(packs) {
  const groups = new Map();
  for (const pack of packs) {
    const key = pack.packGroup || pack.id;
    const label = pack.packGroupLabel || pack.title;
    if (!groups.has(key)) {
      groups.set(key, { key, label, packs: [] });
    }
    groups.get(key).packs.push(pack);
  }
  return [...groups.values()];
}
