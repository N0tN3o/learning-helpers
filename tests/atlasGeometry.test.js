import * as d3 from 'd3';
import { describe, expect, it } from 'vitest';
import world50 from 'world-atlas/countries-50m.json';
import { EUROPE_COUNTRIES_PACK } from '../src/data/packs/europe-countries.js';
import {
  clipGeoJsonByLonLatBox,
  extractAtlasCountryMaps,
  resolveAtlasCountryGeoJson,
} from '../src/utils/atlasGeometry.js';

describe('atlasGeometry helpers & Europe 50m resolution', () => {
  const atlas50 = extractAtlasCountryMaps(world50);
  const projection = d3.geoNaturalEarth1().scale(178).translate([500, 282]);
  const geoPath = d3.geoPath().projection(projection);

  it('extracts both numeric ISO ids and named territories from 50m atlas', () => {
    expect(atlas50.byId.has('348')).toBe(true); // Hungary
    expect(atlas50.byId.has('250')).toBe(true); // France
    expect(atlas50.byName.has('Kosovo')).toBe(true);
    expect(atlas50.byName.has('N. Cyprus')).toBe(true);
  });

  it('clips overseas territories cleanly for France and Netherlands', () => {
    const franceFeature = EUROPE_COUNTRIES_PACK.features.find(
      (f) => f.id === 'eu-c-franciaorszag'
    );
    const rawFrance = atlas50.byId.get('250');
    const clippedFrance = resolveAtlasCountryGeoJson(franceFeature, atlas50);
    const rawBounds = geoPath.bounds(rawFrance);
    const clippedBounds = geoPath.bounds(clippedFrance);

    expect(rawBounds[1][0] - rawBounds[0][0]).toBeGreaterThan(200);
    expect(clippedBounds[1][0] - clippedBounds[0][0]).toBeLessThan(40);
    expect(clippedBounds[1][1] - clippedBounds[0][1]).toBeLessThan(40);

    const nlFeature = EUROPE_COUNTRIES_PACK.features.find((f) => f.id === 'eu-c-hollandia');
    const clippedNl = resolveAtlasCountryGeoJson(nlFeature, atlas50);
    const nlBounds = geoPath.bounds(clippedNl);
    expect(nlBounds[1][0] - nlBounds[0][0]).toBeLessThan(20);
  });

  it('merges Cyprus + N. Cyprus and resolves Kosovo by name', () => {
    const cyprus = EUROPE_COUNTRIES_PACK.features.find((f) => f.id === 'eu-c-ciprus');
    const cyprusGeo = resolveAtlasCountryGeoJson(cyprus, atlas50);
    expect(cyprusGeo).not.toBeNull();
    expect(cyprusGeo.geometry.type).toBe('MultiPolygon');
    expect(cyprusGeo.geometry.coordinates.length).toBeGreaterThanOrEqual(2);

    const kosovo = EUROPE_COUNTRIES_PACK.features.find((f) => f.id === 'eu-c-koszovo');
    const kosovoGeo = resolveAtlasCountryGeoJson(kosovo, atlas50);
    expect(kosovoGeo).not.toBeNull();
    expect(geoPath(kosovoGeo).length).toBeGreaterThan(0);
  });

  it('falls back safely when clipBox matches zero polygons', () => {
    const rawFrance = atlas50.byId.get('250');
    const unchanged = clipGeoJsonByLonLatBox(rawFrance, [170, -85, 175, -80]);
    expect(unchanged).toBe(rawFrance);
  });

  it('resolves every single feature in europe-countries cleanly with finite bounds', () => {
    for (const f of EUROPE_COUNTRIES_PACK.features) {
      const geo = resolveAtlasCountryGeoJson(f, atlas50);
      expect(geo, `Failed to resolve atlas geometry for ${f.id}`).not.toBeNull();
      const pathStr = geoPath(geo);
      expect(pathStr && pathStr.length > 0, `Empty SVG path for ${f.id}`).toBe(true);
      const bounds = geoPath.bounds(geo);
      expect(Number.isFinite(bounds[0][0]), `Non-finite minX for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[0][1]), `Non-finite minY for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[1][0]), `Non-finite maxX for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[1][1]), `Non-finite maxY for ${f.id}`).toBe(true);
    }
  });
});
