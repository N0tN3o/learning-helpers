import * as d3 from 'd3';

export function computePolygonArea(coords) {
  if (!coords || coords.length < 3) return 0;
  let latSum = 0;
  for (let i = 0; i < coords.length; i++) {
    latSum += coords[i][1];
  }
  const meanLat = latSum / coords.length;
  const lonScale = Math.cos((meanLat * Math.PI) / 180);

  let area = 0;
  for (let i = 0; i < coords.length; i++) {
    const x1 = coords[i][0] * lonScale;
    const y1 = coords[i][1];
    const next = coords[(i + 1) % coords.length];
    const x2 = next[0] * lonScale;
    const y2 = next[1];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area / 2);
}

export function getFeatureCenter(feature) {
  if (feature.type === 'point') return feature.coords;
  return [
    d3.mean(feature.coords, (c) => c[0]),
    d3.mean(feature.coords, (c) => c[1]),
  ];
}
