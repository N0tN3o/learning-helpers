import { featureMatchesLevel } from '../data/educationLevels.js';
import { getWeakFeatures } from '../quiz/spacedRepetition.js';
import { loadProgress } from '../state/storage.js';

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
    hasActiveRound: activeTotal > 0,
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
