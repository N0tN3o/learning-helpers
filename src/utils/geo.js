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

export function computeLineLength(coords) {
  if (!coords || coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [x1, y1] = coords[i - 1];
    const [x2, y2] = coords[i];
    const midLat = (y1 + y2) / 2;
    const dx = (x2 - x1) * Math.cos((midLat * Math.PI) / 180);
    const dy = y2 - y1;
    total += Math.hypot(dx, dy);
  }
  return total;
}

export function getFeatureCenter(feature) {
  if (feature.type === 'point') return feature.coords;

  if (feature.type === 'line') {
    const coords = feature.coords;
    if (!coords || coords.length === 0) return [0, 0];
    if (coords.length === 1) return coords[0];

    const segLengths = [];
    let total = 0;
    for (let i = 1; i < coords.length; i++) {
      const [x1, y1] = coords[i - 1];
      const [x2, y2] = coords[i];
      const midLat = (y1 + y2) / 2;
      const len = Math.hypot((x2 - x1) * Math.cos((midLat * Math.PI) / 180), y2 - y1);
      segLengths.push(len);
      total += len;
    }

    if (total === 0) return coords[Math.floor(coords.length / 2)];

    const half = total / 2;
    let acc = 0;
    for (let i = 0; i < segLengths.length; i++) {
      const seg = segLengths[i];
      if (acc + seg >= half) {
        const ratio = seg === 0 ? 0 : (half - acc) / seg;
        const [x1, y1] = coords[i];
        const [x2, y2] = coords[i + 1];
        return [x1 + (x2 - x1) * ratio, y1 + (y2 - y1) * ratio];
      }
      acc += seg;
    }
    return coords[coords.length - 1];
  }

  return [
    d3.mean(feature.coords, (c) => c[0]),
    d3.mean(feature.coords, (c) => c[1]),
  ];
}

const SHORT_CONTINENT_LABELS = {
  'Ausztrália és Óceánia': 'Óceánia',
};

export function getShortContinent(continent) {
  if (!continent) return '';
  return SHORT_CONTINENT_LABELS[continent] || continent;
}
