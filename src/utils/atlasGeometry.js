import * as topojson from 'topojson-client';

function countGeometryVertices(geom) {
  if (!geom?.coordinates) return 0;
  const walk = (arr) => {
    if (!Array.isArray(arr) || arr.length === 0) return 0;
    if (typeof arr[0] === 'number') return 1;
    let total = 0;
    for (let i = 0; i < arr.length; i++) total += walk(arr[i]);
    return total;
  };
  return walk(geom.coordinates);
}

export function extractAtlasCountryMaps(topoData) {
  const byId = new Map();
  const byIdVerts = new Map();
  const byName = new Map();
  if (!topoData?.objects?.countries) {
    return { byId, byName };
  }

  const fc = topojson.feature(topoData, topoData.objects.countries);
  const features = Array.isArray(fc?.features) ? fc.features : [];
  for (const feat of features) {
    if (feat.id !== undefined && feat.id !== null) {
      const idKey = String(feat.id);
      const verts = countGeometryVertices(feat.geometry);
      if (!byId.has(idKey) || verts > (byIdVerts.get(idKey) || 0)) {
        byId.set(idKey, feat);
        byIdVerts.set(idKey, verts);
      }
    }
    const name = feat.properties?.name;
    if (typeof name === 'string' && name.trim()) {
      byName.set(name.trim(), feat);
    }
  }
  return { byId, byName };
}

export function extractSubRegionMaps(featureCollection) {
  const byId = new Map();
  const byName = new Map();
  const features = Array.isArray(featureCollection?.features) ? featureCollection.features : [];
  for (const feat of features) {
    if (!feat || typeof feat !== 'object') continue;
    if (feat.id !== undefined && feat.id !== null) {
      byId.set(String(feat.id), feat);
    }
    if (feat.properties?.id !== undefined && feat.properties?.id !== null) {
      byId.set(String(feat.properties.id), feat);
    }
    const name = feat.properties?.name;
    if (typeof name === 'string' && name.trim()) {
      byName.set(name.trim(), feat);
    }
  }
  return { byId, byName };
}

export function computeRingMeanLonLat(ring) {
  if (!Array.isArray(ring) || ring.length === 0) return [0, 0];
  let lonSum = 0;
  let latSum = 0;
  let count = 0;
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i];
    if (!Array.isArray(pt) || pt.length < 2) continue;
    lonSum += pt[0];
    latSum += pt[1];
    count += 1;
  }
  if (count === 0) return [0, 0];
  return [lonSum / count, latSum / count];
}

export function clipGeoJsonByLonLatBox(geoFeature, clipBox) {
  if (!geoFeature?.geometry || !Array.isArray(clipBox) || clipBox.length !== 4) {
    return geoFeature;
  }
  const [minLon, minLat, maxLon, maxLat] = clipBox;
  const geom = geoFeature.geometry;
  if (geom.type !== 'MultiPolygon' || !Array.isArray(geom.coordinates)) {
    return geoFeature;
  }

  const kept = geom.coordinates.filter((polygon) => {
    const outerRing = polygon?.[0];
    if (!Array.isArray(outerRing) || outerRing.length === 0) return false;
    const [lon, lat] = computeRingMeanLonLat(outerRing);
    return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
  });

  if (kept.length === 0) {
    return geoFeature;
  }

  if (kept.length === 1) {
    return {
      type: 'Feature',
      properties: geoFeature.properties || {},
      geometry: {
        type: 'Polygon',
        coordinates: kept[0],
      },
    };
  }

  return {
    type: 'Feature',
    properties: geoFeature.properties || {},
    geometry: {
      type: 'MultiPolygon',
      coordinates: kept,
    },
  };
}

export function hasAtlasReference(feature) {
  if (!feature || typeof feature !== 'object') return false;
  return Boolean(
    feature.atlasSubRegionId ||
      feature.atlasId ||
      (Array.isArray(feature.atlasIds) && feature.atlasIds.length > 0) ||
      feature.atlasName ||
      (Array.isArray(feature.atlasNames) && feature.atlasNames.length > 0)
  );
}

export function resolveAtlasSubRegionGeoJson(feature, subRegionMaps) {
  if (!feature?.atlasSubRegionId || !subRegionMaps?.byId) return null;
  const hit = subRegionMaps.byId.get(String(feature.atlasSubRegionId));
  if (!hit?.geometry) return null;

  const geom = hit.geometry;
  let normalized = null;
  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    normalized = {
      type: 'Feature',
      properties: hit.properties || {},
      geometry: { type: 'Polygon', coordinates: geom.coordinates },
    };
  } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    normalized = {
      type: 'Feature',
      properties: hit.properties || {},
      geometry: { type: 'MultiPolygon', coordinates: geom.coordinates },
    };
  }
  if (!normalized) return null;

  if (Array.isArray(feature.atlasClipBox) && feature.atlasClipBox.length === 4) {
    return clipGeoJsonByLonLatBox(normalized, feature.atlasClipBox);
  }
  return normalized;
}

export function resolveAtlasCountryGeoJson(feature, atlasMaps) {
  if (!feature || !atlasMaps) return null;
  const { byId, byName } = atlasMaps;
  if (!byId || !byName) return null;

  const matched = [];
  const seen = new Set();
  const pushMatch = (item) => {
    if (item && !seen.has(item)) {
      seen.add(item);
      matched.push(item);
    }
  };

  if (feature.atlasId !== undefined && feature.atlasId !== null) {
    pushMatch(byId.get(String(feature.atlasId)));
  }
  if (Array.isArray(feature.atlasIds)) {
    for (const id of feature.atlasIds) {
      pushMatch(byId.get(String(id)));
    }
  }
  if (typeof feature.atlasName === 'string') {
    pushMatch(byName.get(feature.atlasName.trim()));
  }
  if (Array.isArray(feature.atlasNames)) {
    for (const name of feature.atlasNames) {
      if (typeof name === 'string') pushMatch(byName.get(name.trim()));
    }
  }

  if (matched.length === 0) return null;

  const polygons = [];
  for (const m of matched) {
    const geom = m.geometry;
    if (!geom) continue;
    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
      polygons.push(geom.coordinates);
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates) {
        polygons.push(poly);
      }
    }
  }

  if (polygons.length === 0) return null;

  const combined = {
    type: 'Feature',
    properties: matched[0].properties || {},
    geometry:
      polygons.length === 1
        ? { type: 'Polygon', coordinates: polygons[0] }
        : { type: 'MultiPolygon', coordinates: polygons },
  };

  if (Array.isArray(feature.atlasClipBox) && feature.atlasClipBox.length === 4) {
    return clipGeoJsonByLonLatBox(combined, feature.atlasClipBox);
  }
  return combined;
}
