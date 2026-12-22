import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSmartQueue,
  getFeatureWeaknessScore,
  getWeakFeatures,
  isWeakFeature,
} from '../src/quiz/spacedRepetition.js';

const FEATURES = [
  { id: 'a', name: 'Alpok' },
  { id: 'b', name: 'Balkán' },
  { id: 'c', name: 'Cseh-medence' },
  { id: 'd', name: 'Duna' },
];

describe('spacedRepetition', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('classifies weak vs mastered vs unseen features accurately', () => {
    const stats = {
      a: { attempts: 4, correct: 4, firstTry: 4, missed: 0, lastSeen: 100 }, // mastered
      b: { attempts: 4, correct: 2, firstTry: 1, missed: 2, lastSeen: 200 }, // weak (50% acc & missed)
      c: { attempts: 5, correct: 4, firstTry: 2, missed: 1, lastSeen: 150 }, // recovered (80% acc, firstTry >= 2*missed)
      d: { attempts: 3, correct: 3, firstTry: 1, missed: 1, lastSeen: 50 },  // weak (firstTry < 2*missed)
    };

    expect(isWeakFeature({ id: 'unseen' }, stats)).toBe(false);
    expect(isWeakFeature(FEATURES[0], stats)).toBe(false);
    expect(isWeakFeature(FEATURES[1], stats)).toBe(true);
    expect(isWeakFeature(FEATURES[2], stats)).toBe(false);
    expect(isWeakFeature(FEATURES[3], stats)).toBe(true);

    // Modern consecutiveFirstTry stats: 1 clean first-try answer clears weakness immediately
    const modernStats = {
      a: { attempts: 4, correct: 1, firstTry: 0, missed: 3, consecutiveFirstTry: 0, lastSeen: 100 },
      b: { attempts: 5, correct: 2, firstTry: 1, missed: 3, consecutiveFirstTry: 1, lastSeen: 200 },
      c: { attempts: 6, correct: 3, firstTry: 1, missed: 3, consecutiveFirstTry: 0, lastSeen: 300 },
    };
    expect(isWeakFeature(FEATURES[0], modernStats)).toBe(true);
    expect(isWeakFeature(FEATURES[1], modernStats)).toBe(false);
    expect(isWeakFeature(FEATURES[2], modernStats)).toBe(true);
  });

  it('scores and sorts weak features descending by weakness then oldest lastSeen', () => {
    const stats = {
      a: { attempts: 2, correct: 1, firstTry: 0, missed: 1, lastSeen: 300 },
      b: { attempts: 2, correct: 1, firstTry: 0, missed: 1, lastSeen: 100 },
      c: { attempts: 4, correct: 1, firstTry: 0, missed: 3, lastSeen: 400 },
      d: { attempts: 4, correct: 4, firstTry: 4, missed: 0, lastSeen: 50 },
    };

    expect(getFeatureWeaknessScore(FEATURES[3], stats)).toBe(0);
    expect(getFeatureWeaknessScore(FEATURES[2], stats)).toBeGreaterThan(
      getFeatureWeaknessScore(FEATURES[0], stats)
    );

    const weak = getWeakFeatures(FEATURES, stats);
    expect(weak.map((f) => f.id)).toEqual(['c', 'b', 'a']);
  });

  it('builds a smart queue preserving pool items and prioritizing weak > unseen > mastered', () => {
    expect(buildSmartQueue([], {})).toEqual([]);
    expect(buildSmartQueue([FEATURES[0]], {})).toEqual([FEATURES[0]]);

    vi.spyOn(Math, 'random').mockReturnValue(0.5); // zero jitter
    const stats = {
      a: { attempts: 5, correct: 5, firstTry: 3, missed: 0, lastSeen: 100 }, // mastered -> lowest
      b: { attempts: 3, correct: 1, firstTry: 0, missed: 2, lastSeen: 200 }, // weak -> highest
      // c unseen -> medium-high
    };

    const queue = buildSmartQueue([FEATURES[0], FEATURES[1], FEATURES[2]], stats);
    expect(queue.map((f) => f.id)).toEqual(['b', 'c', 'a']);
  });
});
