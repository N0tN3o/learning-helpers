import { describe, expect, it } from 'vitest';
import { RELEASE_CONFIG, isStageEnabled } from '../release.config.js';
import { VALID_FEATURE_LEVELS, featureMatchesLevel } from '../src/data/educationLevels.js';
import { EUROPE_CAPITALS_PACK } from '../src/data/packs/europe-capitals.js';
import { EUROPE_COUNTRIES_PACK } from '../src/data/packs/europe-countries.js';
import { HUNGARY_COUNTIES_PACK } from '../src/data/packs/hungary-counties.js';
import { HUNGARY_COUNTY_SEATS_PACK } from '../src/data/packs/hungary-county-seats.js';
import { HUNGARY_PHYSICAL_PACK } from '../src/data/packs/hungary-physical.js';
import { WORLD_CAPITALS_PACK } from '../src/data/packs/world-capitals.js';
import { WORLD_COUNTRIES_PACK } from '../src/data/packs/world-countries.js';
import { WORLD_ERETTSEGI_COMBINED_PACK } from '../src/data/packs/world-erettsegi-combined.js';
import { WORLD_HYDROGRAPHY_PACK } from '../src/data/packs/world-hydrography-20.js';
import { WORLD_LANDFORMS_PACK } from '../src/data/packs/world-landforms-101.js';
import { WORLD_LANDFORMS_ERETTSEGI_PACK } from '../src/data/packs/world-landforms-erettsegi.js';
import { buildAcceptedAnswers, normalizeAnswer } from '../src/quiz/answerMatcher.js';
import { computeLineLength, computePolygonArea, getFeatureCenter } from '../src/utils/geo.js';

const ALL_PACKS = [
  WORLD_LANDFORMS_PACK,
  WORLD_LANDFORMS_ERETTSEGI_PACK,
  WORLD_HYDROGRAPHY_PACK,
  WORLD_ERETTSEGI_COMBINED_PACK,
  EUROPE_COUNTRIES_PACK,
  EUROPE_CAPITALS_PACK,
  HUNGARY_PHYSICAL_PACK,
  HUNGARY_COUNTIES_PACK,
  HUNGARY_COUNTY_SEATS_PACK,
  WORLD_COUNTRIES_PACK,
  WORLD_CAPITALS_PACK,
];
const VALID_STAGES = new Set(['prod', 'dev', 'off']);

function isValidCoordPair(pair) {
  return (
    Array.isArray(pair) &&
    pair.length === 2 &&
    Number.isFinite(pair[0]) &&
    Number.isFinite(pair[1]) &&
    pair[0] >= -180 &&
    pair[0] <= 180 &&
    pair[1] >= -90 &&
    pair[1] <= 90
  );
}

describe('pack data integrity', () => {
  it('preserves exact feature counts and combined pack composition metadata', () => {
    expect(WORLD_LANDFORMS_PACK.features).toHaveLength(101);
    expect(WORLD_LANDFORMS_ERETTSEGI_PACK.features).toHaveLength(109);
    expect(WORLD_HYDROGRAPHY_PACK.features).toHaveLength(68);
    expect(WORLD_ERETTSEGI_COMBINED_PACK.features).toHaveLength(177);
    expect(EUROPE_COUNTRIES_PACK.features).toHaveLength(46);
    expect(EUROPE_CAPITALS_PACK.features).toHaveLength(46);
    expect(HUNGARY_PHYSICAL_PACK.features).toHaveLength(66);
    expect(HUNGARY_COUNTIES_PACK.features).toHaveLength(20);
    expect(HUNGARY_COUNTY_SEATS_PACK.features).toHaveLength(19);
    expect(WORLD_COUNTRIES_PACK.features).toHaveLength(197);
    expect(WORLD_CAPITALS_PACK.features).toHaveLength(197);
    for (const lvl of ['altalanos', 'kozep', 'emelt']) {
      const cCount = WORLD_COUNTRIES_PACK.features.filter((f) =>
        featureMatchesLevel(f, lvl)
      ).length;
      const capCount = WORLD_CAPITALS_PACK.features.filter((f) =>
        featureMatchesLevel(f, lvl)
      ).length;
      expect(cCount, `Mismatched world-countries vs world-capitals count for ${lvl}`).toBe(
        capCount
      );
    }
    expect(
      EUROPE_COUNTRIES_PACK.features.filter((f) => featureMatchesLevel(f, 'altalanos'))
    ).toHaveLength(28);
    expect(
      EUROPE_COUNTRIES_PACK.features.filter((f) => featureMatchesLevel(f, 'kozep'))
    ).toHaveLength(40);
    expect(
      EUROPE_CAPITALS_PACK.features.filter((f) => featureMatchesLevel(f, 'altalanos'))
    ).toHaveLength(28);
    expect(
      EUROPE_CAPITALS_PACK.features.filter((f) => featureMatchesLevel(f, 'kozep'))
    ).toHaveLength(40);
    const huAlt = HUNGARY_PHYSICAL_PACK.features.filter((f) =>
      featureMatchesLevel(f, 'altalanos')
    ).length;
    const huKozep = HUNGARY_PHYSICAL_PACK.features.filter((f) =>
      featureMatchesLevel(f, 'kozep')
    ).length;
    const huEmelt = HUNGARY_PHYSICAL_PACK.features.filter((f) =>
      featureMatchesLevel(f, 'emelt')
    ).length;
    expect(huAlt).toBeGreaterThan(25);
    expect(huKozep).toBeGreaterThan(huAlt);
    expect(huEmelt).toBe(66);
    for (const pack of [HUNGARY_PHYSICAL_PACK, HUNGARY_COUNTIES_PACK, HUNGARY_COUNTY_SEATS_PACK]) {
      for (const f of pack.features) {
        const [lon, lat] = getFeatureCenter(f);
        expect(lon, `${f.id} lon out of Hungary bounds`).toBeGreaterThanOrEqual(16.0);
        expect(lon, `${f.id} lon out of Hungary bounds`).toBeLessThanOrEqual(23.0);
        expect(lat, `${f.id} lat out of Hungary bounds`).toBeGreaterThanOrEqual(45.65);
        expect(lat, `${f.id} lat out of Hungary bounds`).toBeLessThanOrEqual(48.65);
      }
    }
    expect(WORLD_ERETTSEGI_COMBINED_PACK.isCombined).toBe(true);
    expect(WORLD_ERETTSEGI_COMBINED_PACK.sourcePackIds).toEqual([
      'world-landforms-erettsegi',
      'world-hydrography-20',
    ]);
    for (const f of WORLD_ERETTSEGI_COMBINED_PACK.features) {
      expect(['world-landforms-erettsegi', 'world-hydrography-20']).toContain(f.sourcePackId);
    }
    for (const catId of WORLD_ERETTSEGI_COMBINED_PACK.categoryOrder) {
      const cat = WORLD_ERETTSEGI_COMBINED_PACK.categories[catId];
      expect(cat.label).not.toMatch(/^[IVXLCDM]+\.\s+/);
      expect(cat.short).not.toMatch(/^[IVXLCDM]+\.\s+/);
    }
  });

  for (const pack of ALL_PACKS) {
    describe(`pack: ${pack.id}`, () => {
      it('has valid top-level metadata and release registration', () => {
        expect(typeof pack.id).toBe('string');
        expect(pack.id.length).toBeGreaterThan(0);
        expect(typeof pack.subject).toBe('string');
        expect(pack.subject.length).toBeGreaterThan(0);
        expect(typeof pack.title).toBe('string');
        expect(pack.title.length).toBeGreaterThan(0);
        expect(Array.isArray(pack.categoryOrder) && pack.categoryOrder.length > 0).toBe(true);
        expect(Array.isArray(pack.layerOrder) && pack.layerOrder.length > 0).toBe(true);
        expect(Array.isArray(pack.continents) && pack.continents.length > 0).toBe(true);
        expect(Array.isArray(pack.regionViews) && pack.regionViews.length > 0).toBe(true);
        expect(Array.isArray(pack.features) && pack.features.length > 0).toBe(true);

        for (const catId of pack.categoryOrder) {
          expect(pack.categories[catId]).toBeDefined();
        }
        for (const catId of pack.layerOrder) {
          expect(pack.categories[catId]).toBeDefined();
        }

        const stage = RELEASE_CONFIG.packs[pack.id];
        expect(VALID_STAGES.has(stage)).toBe(true);

        for (const field of ['title', 'subtitle', 'hubTitle', 'hubSubtitle', 'summary', 'description']) {
          if (typeof pack[field] === 'string') {
            expect(pack[field], `Unexpected em-dash in ${pack.id}.${field}`).not.toContain('\u2014');
          }
        }
        for (const f of pack.features) {
          expect(f.name, `Unexpected em-dash in ${f.id}.name`).not.toContain('\u2014');
          if (typeof f.note === 'string') {
            expect(f.note, `Unexpected em-dash in ${f.id}.note`).not.toContain('\u2014');
          }
        }
      });

      it('has unique IDs, valid categories/subcategories/continents, and non-colliding canonical names', () => {
        const seenIds = new Set();
        const seenNames = new Map();

        for (const f of pack.features) {
          expect(typeof f.id).toBe('string');
          expect(f.id.length).toBeGreaterThan(0);
          expect(seenIds.has(f.id), `Duplicate feature id: ${f.id}`).toBe(false);
          seenIds.add(f.id);

          expect(typeof f.name).toBe('string');
          expect(f.name.trim().length).toBeGreaterThan(0);

          const canon = normalizeAnswer(f.name);
          expect(
            seenNames.has(canon),
            `Duplicate canonical name "${canon}" (${seenNames.get(canon)} vs ${f.id})`
          ).toBe(false);
          seenNames.set(canon, f.id);

          expect(buildAcceptedAnswers(f).length, `No accepted answers for ${f.id}`).toBeGreaterThan(0);

          expect(pack.categories[f.cat], `Unknown cat "${f.cat}" on ${f.id}`).toBeDefined();
          if (f.subcat) {
            const sub = pack.subcategories?.[f.subcat];
            expect(sub, `Unknown subcat "${f.subcat}" on ${f.id}`).toBeDefined();
            expect(sub.parentCat, `Mismatched parentCat for ${f.id}`).toBe(f.cat);
          }

          expect(pack.continents, `Unknown continent "${f.continent}" on ${f.id}`).toContain(f.continent);
          if (Array.isArray(f.continents)) {
            for (const c of f.continents) {
              expect(pack.continents, `Unknown multi-continent "${c}" on ${f.id}`).toContain(c);
            }
          }
        }
      });

      it('has valid coordinates and non-degenerate geometry for every feature', () => {
        for (const f of pack.features) {
          if (f.type === 'point') {
            expect(isValidCoordPair(f.coords), `Invalid point coords on ${f.id}`).toBe(true);
          } else if (f.type === 'line') {
            expect(Array.isArray(f.coords) && f.coords.length >= 2, `Line needs >=2 pts: ${f.id}`).toBe(true);
            for (const pt of f.coords) {
              expect(isValidCoordPair(pt), `Invalid line vertex on ${f.id}`).toBe(true);
            }
            expect(computeLineLength(f.coords), `Zero-length line: ${f.id}`).toBeGreaterThan(0);
          } else if (f.type === 'polygon') {
            expect(Array.isArray(f.coords) && f.coords.length >= 3, `Polygon needs >=3 pts: ${f.id}`).toBe(
              true
            );
            for (const pt of f.coords) {
              expect(isValidCoordPair(pt), `Invalid polygon vertex on ${f.id}`).toBe(true);
            }
            expect(computePolygonArea(f.coords), `Zero-area polygon: ${f.id}`).toBeGreaterThan(0);
          } else {
            throw new Error(`Unknown geometry type "${f.type}" on ${f.id}`);
          }

          const center = getFeatureCenter(f);
          expect(isValidCoordPair(center), `Invalid center on ${f.id}`).toBe(true);
        }
      });

      it('has valid education-level tags across all tiers', () => {
        for (const f of pack.features) {
          expect(Array.isArray(f.levels), `Missing levels array on ${f.id}`).toBe(true);
          for (const lvl of f.levels) {
            expect(VALID_FEATURE_LEVELS.has(lvl), `Invalid level "${lvl}" on ${f.id}`).toBe(true);
          }
        }

        const cAlt = pack.features.filter((f) => featureMatchesLevel(f, 'altalanos')).length;
        const cKozep = pack.features.filter((f) => featureMatchesLevel(f, 'kozep')).length;
        const cEmelt = pack.features.filter((f) => featureMatchesLevel(f, 'emelt')).length;
        const cAll = pack.features.filter((f) => featureMatchesLevel(f, 'all')).length;

        expect(cAlt).toBeGreaterThan(0);
        expect(cKozep).toBeGreaterThanOrEqual(cAlt);
        expect(cEmelt).toBeGreaterThanOrEqual(cKozep);
        expect(cAll).toBeGreaterThanOrEqual(cEmelt);
      });
    });
  }
});

describe('release stage gating', () => {
  it('evaluates prod, dev, and off stages across dev and prod channels', () => {
    expect(isStageEnabled('prod', 'prod')).toBe(true);
    expect(isStageEnabled('prod', 'dev')).toBe(true);
    expect(isStageEnabled('dev', 'dev')).toBe(true);
    expect(isStageEnabled('dev', 'prod')).toBe(false);
    expect(isStageEnabled('off', 'dev')).toBe(false);
    expect(isStageEnabled('off', 'prod')).toBe(false);
    expect(isStageEnabled('unknown', 'dev')).toBe(false);
  });

  it('keeps perfLab disabled in prod and enabled in dev', () => {
    expect(RELEASE_CONFIG.features.perfLab).toBe('dev');
    expect(isStageEnabled(RELEASE_CONFIG.features.perfLab, 'prod')).toBe(false);
    expect(isStageEnabled(RELEASE_CONFIG.features.perfLab, 'dev')).toBe(true);
  });

  it('enables suiteHub in both prod and dev channels', () => {
    expect(RELEASE_CONFIG.features.suiteHub).toBe('prod');
    expect(isStageEnabled(RELEASE_CONFIG.features.suiteHub, 'prod')).toBe(true);
    expect(isStageEnabled(RELEASE_CONFIG.features.suiteHub, 'dev')).toBe(true);
  });
});
