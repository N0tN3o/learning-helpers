function shuffleWithRng(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function distributeLargestRemainder(capacities, weights, target, rng = Math.random) {
  const alloc = capacities.map(() => 0);
  if (target <= 0) return alloc;

  const totalWeight = weights.reduce((s, w) => s + (w > 0 ? w : 0), 0);
  if (totalWeight <= 0) return alloc;

  const remainders = [];
  let assigned = 0;

  for (let i = 0; i < capacities.length; i++) {
    if (capacities[i] <= 0 || weights[i] <= 0) {
      remainders.push({ idx: i, frac: -1, tie: 0 });
      continue;
    }
    const exact = (weights[i] / totalWeight) * target;
    const base = Math.min(capacities[i], Math.floor(exact));
    alloc[i] = base;
    assigned += base;
    remainders.push({ idx: i, frac: exact - base, tie: rng() });
  }

  let left = target - assigned;
  remainders.sort((a, b) => {
    if (b.frac !== a.frac) return b.frac - a.frac;
    return b.tie - a.tie;
  });

  while (left > 0) {
    let progressed = false;
    for (const item of remainders) {
      if (left <= 0) break;
      if (alloc[item.idx] < capacities[item.idx]) {
        alloc[item.idx] += 1;
        left -= 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return alloc;
}

/**
 * Allocates integer quotas summing to `min(target, sum(capacities))` without ever
 * exceeding any bucket capacity. When `target` is large enough to cover every non-empty
 * bucket, each non-empty bucket receives at least 1 item before distributing the rest
 * proportionally via the Largest Remainder (Hamilton) method.
 */
export function allocateProportionalQuotas(capacities, target, rng = Math.random) {
  if (!Array.isArray(capacities) || capacities.length === 0) return [];
  const safeCaps = capacities.map((c) => (Number.isFinite(c) && c > 0 ? Math.floor(c) : 0));
  const totalCap = safeCaps.reduce((s, c) => s + c, 0);
  const safeTarget = Number.isFinite(target) ? Math.floor(target) : 0;

  if (safeTarget <= 0 || totalCap === 0) return safeCaps.map(() => 0);
  if (safeTarget >= totalCap) return safeCaps.slice();

  const nonEmptyCount = safeCaps.filter((c) => c > 0).length;
  if (safeTarget < nonEmptyCount) {
    return distributeLargestRemainder(safeCaps, safeCaps, safeTarget, rng);
  }

  const seeded = safeCaps.map((c) => (c > 0 ? 1 : 0));
  const remainingCaps = safeCaps.map((c) => (c > 0 ? c - 1 : 0));
  const extra = distributeLargestRemainder(
    remainingCaps,
    remainingCaps,
    safeTarget - nonEmptyCount,
    rng
  );
  return seeded.map((v, i) => v + extra[i]);
}

function groupByKey(items, keyFn) {
  const groups = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()];
}

function sampleByCategory(items, count, rng) {
  const catGroups = groupByKey(items, (f) => f.cat || '__default__');
  const quotas = allocateProportionalQuotas(
    catGroups.map((g) => g.length),
    count,
    rng
  );
  const picked = [];
  for (let i = 0; i < catGroups.length; i++) {
    if (quotas[i] <= 0) continue;
    picked.push(...shuffleWithRng(catGroups[i], rng).slice(0, quotas[i]));
  }
  return picked;
}

/**
 * Samples an exam pool using stratified proportional allocation:
 * - For combined pools (>= 2 distinct `sourcePackId`s), stratifies across source packs first,
 *   then across categories within each source pack.
 * - For single-pack pools, stratifies across categories.
 * Returns a final shuffled array.
 */
export function sampleExamPool(pool, requestedCount = 'all', rng = Math.random) {
  if (!Array.isArray(pool) || pool.length === 0) return [];
  if (
    requestedCount === 'all' ||
    requestedCount === null ||
    requestedCount === undefined
  ) {
    return shuffleWithRng(pool, rng);
  }

  const count = Math.floor(Number(requestedCount));
  if (!Number.isFinite(count) || count <= 0 || count >= pool.length) {
    return shuffleWithRng(pool, rng);
  }

  const sourceGroups = groupByKey(pool, (f) => f.sourcePackId || '__single__');
  let picked;

  if (sourceGroups.length >= 2) {
    const sourceQuotas = allocateProportionalQuotas(
      sourceGroups.map((g) => g.length),
      count,
      rng
    );
    picked = [];
    for (let i = 0; i < sourceGroups.length; i++) {
      if (sourceQuotas[i] <= 0) continue;
      picked.push(...sampleByCategory(sourceGroups[i], sourceQuotas[i], rng));
    }
  } else {
    picked = sampleByCategory(pool, count, rng);
  }

  return shuffleWithRng(picked, rng);
}
