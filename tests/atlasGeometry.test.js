import * as d3 from 'd3';
import { describe, expect, it } from 'vitest';
import world50 from 'world-atlas/countries-50m.json';
import europe10m from '../src/data/basemaps/europe-10m.json';
import hungary10m from '../src/data/basemaps/hungary-10m.json';
import { EUROPE_CAPITALS_PACK } from '../src/data/packs/europe-capitals.js';
import { EUROPE_COUNTRIES_PACK } from '../src/data/packs/europe-countries.js';
import { HUNGARY_PHYSICAL_PACK } from '../src/data/packs/hungary-physical.js';
import { hasRegionalBasemap } from '../src/map/basemapLoader.js';
import {
  clipGeoJsonByLonLatBox,
  extractAtlasCountryMaps,
  resolveAtlasCountryGeoJson,
} from '../src/utils/atlasGeometry.js';

function countGeometryVertices(geom) {
  if (!geom) return 0;
  const sumCoords = (arr) => {
    if (!Array.isArray(arr) || arr.length === 0) return 0;
    if (typeof arr[0] === 'number') return 1;
    return arr.reduce((acc, item) => acc + sumCoords(item), 0);
  };
  return sumCoords(geom.coordinates);
}

function assertAllCoordsFinite(geom, label) {
  const walk = (arr) => {
    if (!Array.isArray(arr) || arr.length === 0) return;
    if (typeof arr[0] === 'number') {
      expect(Number.isFinite(arr[0]), `Non-finite lon in ${label}`).toBe(true);
      expect(Number.isFinite(arr[1]), `Non-finite lat in ${label}`).toBe(true);
      return;
    }
    for (const item of arr) walk(item);
  };
  expect(geom, `Missing geometry in ${label}`).toBeTruthy();
  walk(geom.coordinates);
}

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

describe('10m regional basemaps (Hungary & Europe)', () => {
  const projection = d3.geoNaturalEarth1().scale(178).translate([500, 282]);
  const geoPath = d3.geoPath().projection(projection);

  it('registers regional basemaps for Hungary and Europe packs', () => {
    expect(hasRegionalBasemap('hungary-10m')).toBe(true);
    expect(hasRegionalBasemap('europe-10m')).toBe(true);
    expect(hasRegionalBasemap('unknown-basemap')).toBe(false);
    expect(hasRegionalBasemap(null)).toBe(false);

    expect(HUNGARY_PHYSICAL_PACK.regionalBasemap).toBe('hungary-10m');
    expect(EUROPE_COUNTRIES_PACK.regionalBasemap).toBe('europe-10m');
    expect(EUROPE_CAPITALS_PACK.regionalBasemap).toBe('europe-10m');
  });

  it('provides high-resolution 10m Hungary border, neighbors, lakes, and rivers', () => {
    const huMaps = extractAtlasCountryMaps(hungary10m.countries);
    const hungaryGeo = resolveAtlasCountryGeoJson({ atlasId: '348' }, huMaps);
    expect(hungaryGeo).not.toBeNull();
    expect(countGeometryVertices(hungaryGeo.geometry)).toBeGreaterThan(500);

    for (const neighborId of ['040', '703', '804', '642', '688', '191', '705']) {
      expect(huMaps.byId.has(neighborId), `Missing neighbor ${neighborId} in hungary-10m`).toBe(
        true
      );
    }

    expect(hungary10m.lakes.features.length).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < hungary10m.lakes.features.length; i++) {
      assertAllCoordsFinite(hungary10m.lakes.features[i].geometry, `hungary-10m lake[${i}]`);
    }

    expect(hungary10m.rivers.features.length).toBeGreaterThan(20);
    for (let i = 0; i < hungary10m.rivers.features.length; i++) {
      assertAllCoordsFinite(hungary10m.rivers.features[i].geometry, `hungary-10m river[${i}]`);
    }

    const balaton = HUNGARY_PHYSICAL_PACK.features.find((f) => f.id === 'hu-t-balaton');
    const ferto = HUNGARY_PHYSICAL_PACK.features.find((f) => f.id === 'hu-t-ferto');
    const velencei = HUNGARY_PHYSICAL_PACK.features.find((f) => f.id === 'hu-t-velencei');
    const tiszaTo = HUNGARY_PHYSICAL_PACK.features.find((f) => f.id === 'hu-t-tisza-to');
    expect(balaton?.coords.length).toBeGreaterThanOrEqual(30);
    expect(ferto?.coords.length).toBeGreaterThanOrEqual(15);
    expect(velencei?.coords.length).toBeGreaterThanOrEqual(8);
    expect(tiszaTo?.coords.length).toBeGreaterThanOrEqual(8);

    for (const lake of [balaton, ferto, velencei, tiszaTo]) {
      expect(lake?.exactPath, `Expected exactPath=true on ${lake?.id}`).toBe(true);
    }

    // Ensure no basemap river segment runs across Lake Balaton's interior
    const balatonGeo = hungary10m.lakes.features.find((f) => /balaton/i.test(f.properties?.name || ''));
    expect(balatonGeo).toBeTruthy();
    for (let i = 0; i < hungary10m.rivers.features.length; i++) {
      const g = hungary10m.rivers.features[i].geometry;
      const lines = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
      for (const line of lines) {
        const insideBalaton = line.filter((pt) => d3.geoContains(balatonGeo, pt)).length;
        expect(
          insideBalaton,
          `hungary-10m river[${i}] appears to cut across Lake Balaton interior`
        ).toBeLessThanOrEqual(Math.floor(line.length * 0.5));
      }
    }
  });

  it('snaps all 22 Hungary rivers to exact 10m geometry and keeps all 37 landscape polygons inside Hungary', () => {
    const huMaps = extractAtlasCountryMaps(hungary10m.countries);
    const hungaryGeo = resolveAtlasCountryGeoJson({ atlasId: '348' }, huMaps);
    expect(hungaryGeo).not.toBeNull();
    expect(d3.geoArea(hungaryGeo)).toBeLessThan(1);

    const rivers = HUNGARY_PHYSICAL_PACK.features.filter((f) => f.type === 'line');
    expect(rivers.length).toBe(22);
    for (const r of rivers) {
      expect(r.exactPath, `River ${r.id} missing exactPath: true`).toBe(true);
      expect(r.coords.length, `River ${r.id} too few vertices`).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < r.coords.length; i++) {
        expect(Number.isFinite(r.coords[i][0])).toBe(true);
        expect(Number.isFinite(r.coords[i][1])).toBe(true);
        if (i > 0) {
          const step = Math.hypot(
            r.coords[i][0] - r.coords[i - 1][0],
            r.coords[i][1] - r.coords[i - 1][1]
          );
          expect(step, `Jump detected on ${r.id} at vertex ${i}`).toBeLessThan(0.25);
        }
      }
    }

    const byId = new Map(rivers.map((r) => [r.id, r]));
    for (const emeltId of [
      'hu-r-berettyo',
      'hu-r-sebes-koros',
      'hu-r-hortobagy-berettyo',
      'hu-r-mosoni-duna',
      'hu-r-rabca',
    ]) {
      expect(byId.has(emeltId), `Missing expected river ${emeltId}`).toBe(true);
    }

    // Verify Berettyó meets Sebes-Körös seamlessly at Szeghalom (< 0.01 deg)
    const berettyoEnd = byId.get('hu-r-berettyo').coords.at(-1);
    const sebesCoords = byId.get('hu-r-sebes-koros').coords;
    const minDistBerettyoToSebes = Math.min(
      ...sebesCoords.map((p) => Math.hypot(p[0] - berettyoEnd[0], p[1] - berettyoEnd[1]))
    );
    expect(minDistBerettyoToSebes).toBeLessThan(0.01);

    // Verify Lajta meets Mosoni-Duna at exact shared vertex
    const lajtaEnd = byId.get('hu-r-lajta').coords.at(-1);
    const mosoniStart = byId.get('hu-r-mosoni-duna').coords[0];
    expect(Math.hypot(lajtaEnd[0] - mosoniStart[0], lajtaEnd[1] - mosoniStart[1])).toBeLessThan(
      0.001
    );

    const duna = rivers.find((r) => r.id === 'hu-r-duna');
    const tisza = rivers.find((r) => r.id === 'hu-r-tisza');
    const drava = rivers.find((r) => r.id === 'hu-r-drava');
    expect(duna.coords.length).toBeGreaterThanOrEqual(25);
    expect(tisza.coords.length).toBeGreaterThanOrEqual(25);
    expect(drava.coords.length).toBeGreaterThanOrEqual(10);

    const pointInRing = (pt, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) {
          inside = !inside;
        }
      }
      return inside;
    };

    const centroid = (ring) => [
      ring.reduce((s, p) => s + p[0], 0) / ring.length,
      ring.reduce((s, p) => s + p[1], 0) / ring.length,
    ];

    const landPolys = HUNGARY_PHYSICAL_PACK.features.filter(
      (f) => f.type === 'polygon' && f.cat !== 'to-hu'
    );
    const lakePolys = HUNGARY_PHYSICAL_PACK.features.filter(
      (f) => f.type === 'polygon' && f.cat === 'to-hu'
    );
    expect(landPolys.length).toBe(37);
    expect(lakePolys.length).toBe(4);

    // Every landscape vertex strictly inside Hungary's 10m national border
    for (const poly of landPolys) {
      for (let i = 0; i < poly.coords.length; i++) {
        expect(
          d3.geoContains(hungaryGeo, poly.coords[i]),
          `${poly.id} vertex[${i}] (${poly.coords[i]}) lies outside Hungary 10m border`
        ).toBe(true);
      }
    }

    // Zero landscape center overlaps and zero landscape polygons covering any of the 4 lakes
    const lakeCenters = lakePolys.map((l) => ({ id: l.id, c: centroid(l.coords) }));
    for (const a of landPolys) {
      const cA = centroid(a.coords);
      for (const b of landPolys) {
        if (a.id !== b.id) {
          expect(pointInRing(cA, b.coords), `${a.id} center overlaps ${b.id}`).toBe(false);
        }
      }
      for (const lc of lakeCenters) {
        expect(pointInRing(lc.c, a.coords), `${a.id} overlaps lake ${lc.id}`).toBe(false);
      }
    }
  });

  it('resolves all 46 Europe countries and hydrography layers from europe-10m', () => {
    const euMaps = extractAtlasCountryMaps(europe10m.countries);
    let totalVertices = 0;

    for (const f of EUROPE_COUNTRIES_PACK.features) {
      const geo = resolveAtlasCountryGeoJson(f, euMaps);
      expect(geo, `Failed to resolve 10m geometry for ${f.id}`).not.toBeNull();
      const pathStr = geoPath(geo);
      expect(pathStr && pathStr.length > 0, `Empty 10m SVG path for ${f.id}`).toBe(true);
      const bounds = geoPath.bounds(geo);
      expect(Number.isFinite(bounds[0][0]), `Non-finite 10m minX for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[0][1]), `Non-finite 10m minY for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[1][0]), `Non-finite 10m maxX for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[1][1]), `Non-finite 10m maxY for ${f.id}`).toBe(true);
      totalVertices += countGeometryVertices(geo.geometry);
    }

    expect(totalVertices).toBeGreaterThan(20000);

    expect(europe10m.lakes.features.length).toBeGreaterThan(20);
    for (let i = 0; i < europe10m.lakes.features.length; i++) {
      assertAllCoordsFinite(europe10m.lakes.features[i].geometry, `europe-10m lake[${i}]`);
    }

    expect(europe10m.rivers.features.length).toBeGreaterThan(20);
    for (let i = 0; i < europe10m.rivers.features.length; i++) {
      assertAllCoordsFinite(europe10m.rivers.features[i].geometry, `europe-10m river[${i}]`);
    }
  });
});
