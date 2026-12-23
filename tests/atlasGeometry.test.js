import * as d3 from 'd3';
import { describe, expect, it } from 'vitest';
import world50 from 'world-atlas/countries-50m.json';
import europe10m from '../src/data/basemaps/europe-10m.json';
import hungary10m from '../src/data/basemaps/hungary-10m.json';
import { EUROPE_CAPITALS_PACK } from '../src/data/packs/europe-capitals.js';
import { EUROPE_COUNTRIES_PACK } from '../src/data/packs/europe-countries.js';
import { HUNGARY_COUNTIES_PACK } from '../src/data/packs/hungary-counties.js';
import { HUNGARY_COUNTY_SEATS_PACK } from '../src/data/packs/hungary-county-seats.js';
import { HUNGARY_PHYSICAL_PACK } from '../src/data/packs/hungary-physical.js';
import { WORLD_COUNTRIES_PACK } from '../src/data/packs/world-countries.js';
import { hasRegionalBasemap } from '../src/map/basemapLoader.js';
import {
  clipGeoJsonByLonLatBox,
  extractAtlasCountryMaps,
  extractSubRegionMaps,
  hasAtlasReference,
  resolveAtlasCountryGeoJson,
  resolveAtlasSubRegionGeoJson,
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

  it('resolves ISO 036 to Australia (not Ashmore and Cartier Is.), merges Somaliland, and resolves all 197 world-countries cleanly', () => {
    const aus = atlas50.byId.get('036');
    expect(aus?.properties?.name).toBe('Australia');
    expect(geoPath.area(aus)).toBeGreaterThan(100);

    const somalia = WORLD_COUNTRIES_PACK.features.find((f) => f.id === 'w-c-szomalia');
    const somaliaGeo = resolveAtlasCountryGeoJson(somalia, atlas50);
    expect(somaliaGeo).not.toBeNull();
    expect(geoPath.area(somaliaGeo)).toBeGreaterThan(geoPath.area(atlas50.byId.get('706')));

    const morocco = WORLD_COUNTRIES_PACK.features.find((f) => f.id === 'w-c-marokko');
    const moroccoGeo = resolveAtlasCountryGeoJson(morocco, atlas50);
    expect(geoPath.area(moroccoGeo)).toBeGreaterThan(geoPath.area(atlas50.byId.get('504')));

    const denmark = WORLD_COUNTRIES_PACK.features.find((f) => f.id === 'w-c-dania');
    const denmarkGeo = resolveAtlasCountryGeoJson(denmark, atlas50);
    expect(geoPath.area(denmarkGeo)).toBeGreaterThan(geoPath.area(atlas50.byId.get('208')));

    const usa = WORLD_COUNTRIES_PACK.features.find((f) => f.id === 'w-c-usa');
    expect(usa?.atlasIds).toContain('630');

    const worldFrance = WORLD_COUNTRIES_PACK.features.find((f) => f.id === 'w-c-franciaorszag');
    const euFrance = EUROPE_COUNTRIES_PACK.features.find((f) => f.id === 'eu-c-franciaorszag');
    expect(worldFrance?.atlasClipBox).toBeUndefined();
    expect(geoPath.area(resolveAtlasCountryGeoJson(worldFrance, atlas50))).toBeGreaterThan(
      geoPath.area(resolveAtlasCountryGeoJson(euFrance, atlas50))
    );

    const tuvalu = WORLD_COUNTRIES_PACK.features.find((f) => f.id === 'w-c-tuvalu');
    expect(tuvalu?.microstate).toBe(true);
    expect(hasAtlasReference(tuvalu)).toBe(false);

    let atlasBacked = 0;
    for (const f of WORLD_COUNTRIES_PACK.features) {
      if (!hasAtlasReference(f)) continue;
      atlasBacked += 1;
      const geo = resolveAtlasCountryGeoJson(f, atlas50);
      expect(geo, `Failed to resolve 50m geometry for ${f.id}`).not.toBeNull();
      const pathStr = geoPath(geo);
      expect(pathStr && pathStr.length > 0, `Empty SVG path for ${f.id}`).toBe(true);
      const bounds = geoPath.bounds(geo);
      expect(Number.isFinite(bounds[0][0]), `Non-finite minX for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[0][1]), `Non-finite minY for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[1][0]), `Non-finite maxX for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[1][1]), `Non-finite maxY for ${f.id}`).toBe(true);
    }
    expect(atlasBacked).toBe(196);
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
    expect(HUNGARY_PHYSICAL_PACK.hasSubBorders).toBe(true);
    expect(HUNGARY_COUNTIES_PACK.regionalBasemap).toBe('hungary-10m');
    expect(Boolean(HUNGARY_COUNTIES_PACK.hasSubBorders)).toBe(false);
    expect(HUNGARY_COUNTY_SEATS_PACK.regionalBasemap).toBe('hungary-10m');
    expect(HUNGARY_COUNTY_SEATS_PACK.hasSubBorders).toBe(true);
    expect(EUROPE_COUNTRIES_PACK.regionalBasemap).toBe('europe-10m');
    expect(EUROPE_CAPITALS_PACK.regionalBasemap).toBe('europe-10m');
  });

  it('resolves all 20 Hungary counties via subRegions and places all 19 county seats inside their county polygons', () => {
    const huProj = d3
      .geoMercator()
      .center(HUNGARY_COUNTIES_PACK.mapProjection.center)
      .scale(HUNGARY_COUNTIES_PACK.mapProjection.scale)
      .translate([500, 270]);
    const huPath = d3.geoPath().projection(huProj);
    const subMaps = extractSubRegionMaps(hungary10m.subRegions);

    for (const f of HUNGARY_COUNTIES_PACK.features) {
      const geo = resolveAtlasSubRegionGeoJson(f, subMaps);
      expect(geo, `Failed to resolve subRegion geometry for ${f.id}`).not.toBeNull();
      const pathStr = huPath(geo);
      expect(pathStr && pathStr.length > 0, `Empty Mercator SVG path for ${f.id}`).toBe(true);
      const bounds = huPath.bounds(geo);
      expect(Number.isFinite(bounds[0][0]), `Non-finite minX for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[0][1]), `Non-finite minY for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[1][0]), `Non-finite maxX for ${f.id}`).toBe(true);
      expect(Number.isFinite(bounds[1][1]), `Non-finite maxY for ${f.id}`).toBe(true);
    }

    const seatToCounty = {
      'hu-cs-budapest': 'hu-budapest',
      'hu-cs-pecs': 'hu-baranya',
      'hu-cs-szekesfehervar': 'hu-fejer',
      'hu-cs-gyor': 'hu-gyor-moson-sopron',
      'hu-cs-tatabanya': 'hu-komarom-esztergom',
      'hu-cs-kaposvar': 'hu-somogy',
      'hu-cs-szekszard': 'hu-tolna',
      'hu-cs-szombathely': 'hu-vas',
      'hu-cs-veszprem': 'hu-veszprem',
      'hu-cs-zalaegerszeg': 'hu-zala',
      'hu-cs-miskolc': 'hu-borsod-abauj-zemplen',
      'hu-cs-eger': 'hu-heves',
      'hu-cs-salgotarjan': 'hu-nograd',
      'hu-cs-kecskemet': 'hu-bacs-kiskun',
      'hu-cs-bekescsaba': 'hu-bekes',
      'hu-cs-szeged': 'hu-csongrad-csanad',
      'hu-cs-debrecen': 'hu-hajdu-bihar',
      'hu-cs-szolnok': 'hu-jasz-nagykun-szolnok',
      'hu-cs-nyiregyhaza': 'hu-szabolcs-szatmar-bereg',
    };

    for (const seat of HUNGARY_COUNTY_SEATS_PACK.features) {
      const expectedSubId = seatToCounty[seat.id];
      expect(expectedSubId, `Unmapped seat ${seat.id}`).toBeTruthy();
      const countyGeo = subMaps.byId.get(expectedSubId);
      expect(countyGeo, `Missing county ${expectedSubId}`).toBeTruthy();
      expect(
        d3.geoContains(countyGeo, seat.coords),
        `County seat ${seat.id} (${seat.coords}) lies outside ${expectedSubId}`
      ).toBe(true);
    }
  });

  it('includes all 20 Hungarian counties (19 counties + Budapest) and internal county borders in hungary-10m', () => {
    expect(hungary10m.subRegions?.features).toHaveLength(20);
    const ids = new Set(hungary10m.subRegions.features.map((f) => f.id));
    expect(ids.has('hu-budapest')).toBe(true);
    expect(ids.has('hu-pest')).toBe(true);
    expect(ids.has('hu-csongrad-csanad')).toBe(true);

    for (const county of hungary10m.subRegions.features) {
      assertAllCoordsFinite(county.geometry, `hungary-10m county ${county.id}`);
      const area = d3.geoArea(county);
      expect(area, `Invalid spherical winding/area on ${county.id}`).toBeGreaterThan(0);
      expect(area, `Inverted spherical winding on ${county.id}`).toBeLessThan(1);
    }

    expect(hungary10m.subBorders?.features.length).toBeGreaterThan(20);
    for (let i = 0; i < hungary10m.subBorders.features.length; i++) {
      assertAllCoordsFinite(
        hungary10m.subBorders.features[i].geometry,
        `hungary-10m subBorder[${i}]`
      );
    }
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

    // Every landscape vertex AND rendered centripetal Catmull-Rom spline sample stays strictly inside Hungary & outside lakes
    const evalCatmullClosed = (pts, samplesPerSeg = 6) => {
      const n = pts.length;
      const out = [];
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      for (let i = 0; i < n; i++) {
        const p0 = pts[(i - 1 + n) % n];
        const p1 = pts[i];
        const p2 = pts[(i + 1) % n];
        const p3 = pts[(i + 2) % n];
        const d1 = Math.pow(dist(p0, p1), 0.5) || 1e-6;
        const d2 = Math.pow(dist(p1, p2), 0.5) || 1e-6;
        const d3v = Math.pow(dist(p2, p3), 0.5) || 1e-6;
        const t0 = 0;
        const t1 = d1;
        const t2 = t1 + d2;
        const t3 = t2 + d3v;
        for (let s = 0; s < samplesPerSeg; s++) {
          const t = t1 + (t2 - t1) * (s / samplesPerSeg);
          const lerp = (a, b, ta, tb) => [
            ((tb - t) * a[0] + (t - ta) * b[0]) / (tb - ta),
            ((tb - t) * a[1] + (t - ta) * b[1]) / (tb - ta),
          ];
          const A1 = lerp(p0, p1, t0, t1);
          const A2 = lerp(p1, p2, t1, t2);
          const A3 = lerp(p2, p3, t2, t3);
          const B1 = lerp(A1, A2, t0, t2);
          const B2 = lerp(A2, A3, t1, t3);
          out.push(lerp(B1, B2, t1, t2));
        }
      }
      return out;
    };

    const ccw = (a, b, c) => (c[1] - a[1]) * (b[0] - a[0]) > (b[1] - a[1]) * (c[0] - a[0]);
    const segmentsCross = (a, b, c, d) =>
      ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
    const hasLoop = (pts) => {
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        for (let j = i + 2; j < n; j++) {
          if (i === 0 && j === n - 1) continue;
          if (segmentsCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
        }
      }
      return false;
    };

    for (const poly of landPolys) {
      for (let i = 0; i < poly.coords.length; i++) {
        expect(
          d3.geoContains(hungaryGeo, poly.coords[i]),
          `${poly.id} vertex[${i}] (${poly.coords[i]}) lies outside Hungary 10m border`
        ).toBe(true);

        const a = poly.coords[(i - 1 + poly.coords.length) % poly.coords.length];
        const b = poly.coords[i];
        const c = poly.coords[(i + 1) % poly.coords.length];
        const v1 = [a[0] - b[0], a[1] - b[1]];
        const v2 = [c[0] - b[0], c[1] - b[1]];
        const cos =
          (v1[0] * v2[0] + v1[1] * v2[1]) /
          (Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]) || 1);
        const angleDeg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
        expect(
          angleDeg,
          `Sharp corner hairpin (${angleDeg.toFixed(1)} deg) on ${poly.id}[${i}]`
        ).toBeGreaterThanOrEqual(40);
      }

      const curve = evalCatmullClosed(poly.coords, 6);
      expect(hasLoop(curve), `Catmull-Rom spline self-intersection on ${poly.id}`).toBe(false);
      for (let k = 0; k < curve.length; k++) {
        expect(
          d3.geoContains(hungaryGeo, curve[k]),
          `${poly.id} Catmull-Rom sample[${k}] bows outside Hungary 10m border`
        ).toBe(true);
        for (const lf of hungary10m.lakes.features) {
          expect(
            d3.geoContains(lf, curve[k]),
            `${poly.id} Catmull-Rom sample[${k}] dips into ${lf.properties?.name || 'lake'}`
          ).toBe(false);
        }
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
