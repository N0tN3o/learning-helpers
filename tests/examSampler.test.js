import { describe, expect, it } from 'vitest';
import { WORLD_ERETTSEGI_COMBINED_PACK } from '../src/data/packs/world-erettsegi-combined.js';
import { featureMatchesLevel } from '../src/data/educationLevels.js';
import { allocateProportionalQuotas, sampleExamPool } from '../src/quiz/examSampler.js';

function createSeededRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('examSampler', () => {
  it('allocates proportional quotas respecting capacity caps and exact target sum', () => {
    expect(allocateProportionalQuotas([10, 20, 30], 0)).toEqual([0, 0, 0]);
    expect(allocateProportionalQuotas([5, 5], 20)).toEqual([5, 5]);
    expect(allocateProportionalQuotas([], 10)).toEqual([]);

    const q = allocateProportionalQuotas([86, 64], 20, createSeededRng(1));
    expect(q.reduce((a, b) => a + b, 0)).toBe(20);
    expect(q[0]).toBeGreaterThanOrEqual(1);
    expect(q[1]).toBeGreaterThanOrEqual(1);
    expect(q[0]).toBeLessThanOrEqual(86);
    expect(q[1]).toBeLessThanOrEqual(64);
    expect(q[0]).toBeGreaterThan(q[1]);

    // When target < non-empty buckets, still sums cleanly to target without overflow
    const small = allocateProportionalQuotas([10, 10, 10, 10, 10], 3, createSeededRng(7));
    expect(small.reduce((a, b) => a + b, 0)).toBe(3);
    expect(small.every((v) => v <= 10)).toBe(true);
  });

  it('stratifies combined Érettségi Közép pool (150 -> 20) across both topics and categories', () => {
    const kozepPool = WORLD_ERETTSEGI_COMBINED_PACK.features.filter((f) =>
      featureMatchesLevel(f, 'kozep')
    );
    expect(kozepPool).toHaveLength(150);

    const sampled = sampleExamPool(kozepPool, 20, createSeededRng(12345));
    expect(sampled).toHaveLength(20);

    // No duplicates
    expect(new Set(sampled.map((f) => f.id)).size).toBe(20);

    const landformsCount = sampled.filter(
      (f) => f.sourcePackId === 'world-landforms-erettsegi'
    ).length;
    const hydroCount = sampled.filter(
      (f) => f.sourcePackId === 'world-hydrography-20'
    ).length;
    expect(landformsCount + hydroCount).toBe(20);
    expect(landformsCount).toBeGreaterThanOrEqual(8);
    expect(hydroCount).toBeGreaterThanOrEqual(6);

    // Every category represented at least once when quota allows
    const distinctCats = new Set(sampled.map((f) => f.cat));
    expect(distinctCats.size).toBe(WORLD_ERETTSEGI_COMBINED_PACK.categoryOrder.length);
  });

  it('handles full pool, oversize counts, empty pools, tiny counts, and deterministic seeding', () => {
    expect(sampleExamPool([], 10)).toEqual([]);

    const sample = WORLD_ERETTSEGI_COMBINED_PACK.features.slice(0, 12);
    expect(sampleExamPool(sample, 'all', createSeededRng(9))).toHaveLength(12);
    expect(sampleExamPool(sample, 999, createSeededRng(9))).toHaveLength(12);
    expect(sampleExamPool(sample, 1, createSeededRng(9))).toHaveLength(1);
    expect(sampleExamPool(sample, 3, createSeededRng(9))).toHaveLength(3);

    // Deterministic output for identical seed
    const a = sampleExamPool(sample, 6, createSeededRng(777)).map((f) => f.id);
    const b = sampleExamPool(sample, 6, createSeededRng(777)).map((f) => f.id);
    expect(a).toEqual(b);

    // Single-pack category stratification
    const singlePackPool = WORLD_ERETTSEGI_COMBINED_PACK.features
      .filter((f) => f.sourcePackId === 'world-hydrography-20')
      .map(({ sourcePackId: _ignored, ...rest }) => rest);
    const singleSample = sampleExamPool(singlePackPool, 10, createSeededRng(33));
    expect(singleSample).toHaveLength(10);
    expect(new Set(singleSample.map((f) => f.cat)).size).toBe(4);
  });
});
