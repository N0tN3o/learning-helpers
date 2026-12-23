import { describe, expect, it } from 'vitest';
import {
  buildAcceptedAnswers,
  buildChoiceOptions,
  buildFirstLetterHint,
  buildTypeSuggestions,
  findClosestFeatureSuggestion,
  isExactMatchForAnyFeature,
  levenshtein,
  matchFeatureAnswer,
  normalizeAnswer,
} from '../src/quiz/answerMatcher.js';

const SAMPLE_FEATURES = [
  { id: 'f-kinai-alfold', name: 'Kínai-alföld', cat: 'siksag', continent: 'Ázsia' },
  { id: 'f-kinai-osfold', name: 'Kínai-ősföld', cat: 'osfold', continent: 'Ázsia' },
  { id: 'f-nv-del', name: 'Nagy-Vízválasztó-hg. (déli része)', cat: 'rog', continent: 'Ausztrália és Óceánia' },
  { id: 'f-nv-eszak', name: 'Nagy-Vízválasztó-hg. (északi része)', cat: 'rog', continent: 'Ausztrália és Óceánia' },
  { id: 'f-alpok', name: 'Alpok', cat: 'lanc', continent: 'Európa' },
  { id: 'f-kaukazus', name: 'Kaukázus', cat: 'lanc', continent: 'Európa' },
  { id: 'f-karpatok', name: 'Kárpátok', cat: 'lanc', continent: 'Európa' },
  { id: 'f-mt-st', name: 'Mt. St. Helens', cat: 'vulkan', continent: 'Amerika' },
  { id: 'f-syn', name: 'Sziklás-hegység (Rocky Mountains)', cat: 'lanc', continent: 'Amerika' },
  { id: 'f-non-syn', name: 'Alföld (magyar)', cat: 'siksag', continent: 'Európa' },
  { id: 'f-khg', name: 'Dunántúli-khg.', cat: 'rog', continent: 'Európa' },
];

describe('answerMatcher', () => {
  it('normalizes Hungarian diacritics, punctuation, and whitespace', () => {
    expect(normalizeAnswer('  Ősmasszívum — Kínai-alföld! ')).toBe('osmasszivum kinai alfold');
    expect(normalizeAnswer('Nagy-Vízválasztó-hg. (déli része)')).toBe('nagy vizvalaszto hg deli resze');
  });

  it('expands abbreviations (hg, khg, Mt) and handles parenthetical rules', () => {
    const khg = buildAcceptedAnswers(SAMPLE_FEATURES[10]);
    expect(khg).toContain('dunantuli khg');
    expect(khg).toContain('dunantuli kozephegyseg');

    const mt = buildAcceptedAnswers(SAMPLE_FEATURES[7]);
    expect(mt).toContain('mt st helens');
    expect(mt).toContain('mount st helens');
    expect(mt).toContain('st helens');

    const syn = buildAcceptedAnswers(SAMPLE_FEATURES[8]);
    expect(syn).toContain('sziklas hegyseg');
    expect(syn).toContain('sziklas hg');
    expect(syn).toContain('rocky mountains');

    const nonSyn = buildAcceptedAnswers(SAMPLE_FEATURES[9]);
    expect(nonSyn).toContain('alfold');
    expect(nonSyn).toContain('alfold magyar');
    expect(nonSyn).not.toContain('magyar');

    const directional = buildAcceptedAnswers(SAMPLE_FEATURES[2]);
    expect(directional).toContain('nagy vizvalaszto hg deli resze');
    expect(directional).toContain('nagy vizvalaszto hegyseg deli');
    expect(directional).toContain('nagy vizvalaszto deli');
    expect(directional).not.toContain('nagy vizvalaszto hg');
  });

  it('computes Levenshtein distance accurately with early-exit length cap', () => {
    expect(levenshtein('alpok', 'alpok')).toBe(0);
    expect(levenshtein('kaukazus', 'kaukazusz')).toBe(1);
    expect(levenshtein('a', 'abcdefg')).toBe(6);
  });

  it('matches exact, abbreviated, and fuzzy answers while guarding collisions and directions', () => {
    const kinaiOsfold = SAMPLE_FEATURES[1];
    expect(matchFeatureAnswer('Kínai-ősföld', kinaiOsfold, SAMPLE_FEATURES)).toEqual({
      matched: true,
      exact: true,
    });
    // Fuzzy typo (distance 1 on length >= 6)
    expect(matchFeatureAnswer('Kínai-ősfld', kinaiOsfold, SAMPLE_FEATURES)).toEqual({
      matched: true,
      exact: false,
    });
    // Collision guard: exact answer for Kínai-alföld must NEVER fuzzy-match Kínai-ősföld
    expect(matchFeatureAnswer('Kínai-alföld', kinaiOsfold, SAMPLE_FEATURES)).toEqual({
      matched: false,
      exact: false,
    });

    // Directional guard: északi must never fuzzy-match déli
    const nvDel = SAMPLE_FEATURES[2];
    expect(matchFeatureAnswer('Nagy-Vízválasztó-hg. északi része', nvDel, SAMPLE_FEATURES)).toEqual({
      matched: false,
      exact: false,
    });
    expect(matchFeatureAnswer('Nagy-Vízválasztó-hegység déli', nvDel, SAMPLE_FEATURES)).toEqual({
      matched: true,
      exact: true,
    });

    // Short inputs (< 4 chars) cannot fuzzy-match
    expect(matchFeatureAnswer('Alp', SAMPLE_FEATURES[4], SAMPLE_FEATURES)).toEqual({
      matched: false,
      exact: false,
    });
  });

  it('builds masked first-letter hints preserving directional parentheticals', () => {
    expect(buildFirstLetterHint(SAMPLE_FEATURES[0])).toBe('K••••-a•••••');
    expect(buildFirstLetterHint(SAMPLE_FEATURES[2])).toContain('(');
    expect(buildFirstLetterHint(SAMPLE_FEATURES[9])).not.toContain('(');
  });

  it('builds unique multiple-choice options including target and prioritizing close distractors', () => {
    const target = SAMPLE_FEATURES[4]; // Alpok (lanc, Európa)
    const opts = buildChoiceOptions(target, SAMPLE_FEATURES, 4);
    expect(opts).toHaveLength(4);
    const ids = opts.map((o) => o.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).toContain(target.id);
    // Same cat + same continent distractors (Kaukázus, Kárpátok) should both be chosen first
    expect(ids).toContain('f-kaukazus');
    expect(ids).toContain('f-karpatok');
  });

  it('ranks type suggestions by prefix, word-start, then substring and finds closest typo', () => {
    const suggestions = buildTypeSuggestions('kin', SAMPLE_FEATURES, 5);
    expect(suggestions.map((s) => s.id)).toEqual(['f-kinai-alfold', 'f-kinai-osfold']);

    const wordStart = buildTypeSuggestions('helens', SAMPLE_FEATURES, 5);
    expect(wordStart[0].id).toBe('f-mt-st');

    expect(isExactMatchForAnyFeature('kaukazus', SAMPLE_FEATURES)?.id).toBe('f-kaukazus');
    expect(isExactMatchForAnyFeature('kaukazusz', SAMPLE_FEATURES)).toBeNull();

    const closest = findClosestFeatureSuggestion('Kaukazusz', SAMPLE_FEATURES);
    expect(closest?.feature.id).toBe('f-kaukazus');
    expect(closest?.dist).toBe(1);
  });

  it('accepts feature aliases in buildAcceptedAnswers and matchFeatureAnswer', () => {
    const pest = { id: 'hu-c-pest', name: 'Pest megye', aliases: ['Pest'] };
    const becs = { id: 'eu-cap-becs', name: 'Bécs', aliases: ['Wien'] };

    expect(buildAcceptedAnswers(pest)).toContain('pest megye');
    expect(buildAcceptedAnswers(pest)).toContain('pest');
    expect(matchFeatureAnswer('Pest', pest, [pest, becs])).toEqual({
      matched: true,
      exact: true,
    });
    expect(matchFeatureAnswer('Pest megye', pest, [pest, becs])).toEqual({
      matched: true,
      exact: true,
    });
    expect(matchFeatureAnswer('Wien', becs, [pest, becs])).toEqual({
      matched: true,
      exact: true,
    });
  });
});
