import * as d3 from 'd3';

export function computePolygonArea(coords) {
  let area = 0;
  for (let i = 0; i < coords.length; i++) {
    const [x1, y1] = coords[i];
    const [x2, y2] = coords[(i + 1) % coords.length];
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
