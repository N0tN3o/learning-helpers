export function isWeakFeature(feature, itemStats) {
  const st = itemStats?.[feature.id];
  if (!st) return false;
  const attempts = st.attempts || 0;
  const correct = st.correct || 0;
  const missed = st.missed || 0;
  const firstTry = st.firstTry || 0;

  if (Number.isFinite(st.consecutiveFirstTry)) {
    if (st.consecutiveFirstTry >= 1) return false;
    return missed > 0 || (attempts > 0 && correct < attempts);
  }

  if (missed > 0 && firstTry < missed * 2) return true;
  if (attempts > 0 && correct / attempts < 0.75) return true;
  return false;
}

export function getFeatureWeaknessScore(feature, itemStats) {
  const st = itemStats?.[feature.id];
  if (!st || (st.attempts === 0 && st.missed === 0)) {
    return 0;
  }
  if (!isWeakFeature(feature, itemStats)) {
    return 0;
  }
  const attempts = Math.max(1, st.attempts || 0);
  const acc = Math.min(1, Math.max(0, (st.correct || 0) / attempts));
  const missed = st.missed || 0;
  const firstTry = st.firstTry || 0;
  return Math.max(0.25, missed * 2 - firstTry * 0.5 + (1 - acc) * 3);
}

export function getWeakFeatures(features, itemStats) {
  if (!Array.isArray(features) || features.length === 0) return [];
  return features
    .filter((f) => isWeakFeature(f, itemStats))
    .sort((a, b) => {
      const diff = getFeatureWeaknessScore(b, itemStats) - getFeatureWeaknessScore(a, itemStats);
      if (Math.abs(diff) > 0.001) return diff;
      const seenA = itemStats?.[a.id]?.lastSeen || 0;
      const seenB = itemStats?.[b.id]?.lastSeen || 0;
      return seenA - seenB;
    });
}

export function buildSmartQueue(pool, itemStats) {
  if (!Array.isArray(pool) || pool.length <= 1) return (pool || []).slice();

  const scored = pool.map((feature) => {
    const st = itemStats?.[feature.id];
    let basePriority = 0.65; // Unseen items get medium-high priority

    if (st && (st.attempts > 0 || st.missed > 0)) {
      const weakness = getFeatureWeaknessScore(feature, itemStats);
      if (weakness > 0.1) {
        basePriority = 0.85 + Math.min(2.0, weakness * 0.35);
      } else if (st.consecutiveFirstTry === 1 && (st.missed || 0) > 0) {
        basePriority = 0.48; // Recently recovered: gentle reinforcement
      } else {
        const mastery = Math.min(
          3,
          Number.isFinite(st.consecutiveFirstTry) ? st.consecutiveFirstTry : st.firstTry || 0
        );
        basePriority = Math.max(0.12, 0.42 - mastery * 0.1);
      }
    }

    const jitter = (Math.random() - 0.5) * 0.4;
    return { feature, priority: basePriority + jitter };
  });

  scored.sort((a, b) => b.priority - a.priority);
  return scored.map((entry) => entry.feature);
}
