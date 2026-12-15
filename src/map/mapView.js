import * as d3 from 'd3';
import * as topojson from 'topojson-client';
import { t } from '../i18n/index.js';
import { getFeatureCenter } from '../utils/geo.js';
import { isSubsetFilterActive, matchesFilter } from '../state/store.js';

const MAP_WIDTH = 1000;
const MAP_HEIGHT = 540;

export function createMapView({
  dom,
  state,
  pack,
  onFeatureClick,
  onFeatureHover,
  onTooltipMove,
}) {
  let currentPack = pack;

  const projection = d3
    .geoNaturalEarth1()
    .scale(178)
    .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2 + 12]);

  const geoPath = d3.geoPath().projection(projection);

  const polygonLine = d3
    .line()
    .x((d) => d[0])
    .y((d) => d[1])
    .curve(d3.curveCatmullRomClosed.alpha(0.5));

  const openLine = d3
    .line()
    .x((d) => d[0])
    .y((d) => d[1])
    .curve(d3.curveCatmullRom.alpha(0.5));

  dom.svg
    .attr('viewBox', `0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`)
    .attr('preserveAspectRatio', 'xMidYMid meet');

  // Diagonal hatch SVG pattern for categories with pattern: 'hatch'
  const defs = dom.svg.append('defs');
  const hatch = defs
    .append('pattern')
    .attr('id', 'shield-hatch')
    .attr('width', 7)
    .attr('height', 7)
    .attr('patternUnits', 'userSpaceOnUse')
    .attr('patternTransform', 'rotate(45)');
  hatch
    .append('rect')
    .attr('width', 7)
    .attr('height', 7)
    .attr('fill', '#7e649c')
    .attr('fill-opacity', 0.35);
  hatch
    .append('line')
    .attr('x1', 0)
    .attr('y1', 0)
    .attr('x2', 0)
    .attr('y2', 7)
    .attr('stroke', '#684f87')
    .attr('stroke-opacity', 0.75)
    .attr('stroke-width', 1.8);

  const mapGroup = dom.svg.append('g').attr('id', 'map-zoom-layer');

  // Base map layers
  const graticuleLayer = mapGroup.append('g').attr('id', 'layer-graticule');
  const landLayer = mapGroup.append('g').attr('id', 'layer-land');
  const bordersLayer = mapGroup.append('g').attr('id', 'layer-borders');

  // Dynamic pack-driven feature layers container
  const featuresRoot = mapGroup.append('g').attr('id', 'layer-features');

  graticuleLayer
    .append('path')
    .datum(d3.geoGraticule10())
    .attr('class', 'graticule')
    .attr('d', geoPath);

  function updateZoomDependentStyles() {
    const k = state.currentZoomK;
    const invScale = 1 / Math.pow(k, 0.72);

    featuresRoot.selectAll('.feature-marker-group').each(function (d) {
      const [px, py] = projection(d.coords);
      d3.select(this).attr('transform', `translate(${px}, ${py}) scale(${invScale})`);
    });

    featuresRoot
      .selectAll('.feature-region')
      .style('stroke-width', `${Math.max(0.45, 1.25 / Math.pow(k, 0.65))}px`);

    featuresRoot
      .selectAll('.feature-line')
      .style('stroke-width', `${Math.max(0.75, 2.6 / Math.pow(k, 0.68))}px`);

    featuresRoot
      .selectAll('.feature-line-hit')
      .style('stroke-width', `${Math.max(3.5, 14 / Math.pow(k, 0.72))}px`);
  }

  const zoom = d3
    .zoom()
    .scaleExtent([1, 22])
    .translateExtent([
      [-150, -90],
      [MAP_WIDTH + 150, MAP_HEIGHT + 90],
    ])
    .on('zoom', (event) => {
      mapGroup.attr('transform', event.transform);
      state.currentZoomK = event.transform.k;
      updateZoomDependentStyles();
    });

  dom.svg.call(zoom);

  function setActiveZoomPill(key) {
    dom.zoomPills.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.region === key);
    });
  }

  function zoomToLonLat(lon, lat, scale = 1.05, duration = 600) {
    if (scale <= 1.06) {
      dom.svg.transition().duration(duration).call(zoom.transform, d3.zoomIdentity);
      return;
    }
    const [px, py] = projection([lon, lat]);
    const tx = MAP_WIDTH / 2 - px * scale;
    const ty = MAP_HEIGHT / 2 - py * scale;
    dom.svg
      .transition()
      .duration(duration)
      .call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
  }

  function zoomToRegion(regionKey) {
    const view = currentPack.regionViews[regionKey];
    if (!view) return;
    setActiveZoomPill(regionKey);
    zoomToLonLat(view.lon, view.lat, view.scale, 650);
  }

  function zoomToFeature(feature) {
    const [lon, lat] = getFeatureCenter(feature);
    let scale = 3.2;
    if (feature.type === 'point') {
      scale = feature.id === 'v-mauna-loa' || feature.id === 'v-mauna-kea' ? 10 : 6.0;
    } else if (feature.type === 'line') {
      const len = feature._length || 0;
      if (len < 6) scale = 7.5;
      else if (len < 18) scale = 4.6;
      else scale = 3.0;
    } else if (feature._area < 2.0) {
      scale = 11.5;
    } else if (feature._area < 12) {
      scale = 6.5;
    } else if (feature._area > 140) {
      scale = 2.1;
    }
    setActiveZoomPill(null);
    zoomToLonLat(lon, lat, scale, 650);
  }

  function zoomIn() {
    setActiveZoomPill(null);
    dom.svg.transition().duration(280).call(zoom.scaleBy, 1.55);
  }

  function zoomOut() {
    setActiveZoomPill(null);
    dom.svg.transition().duration(280).call(zoom.scaleBy, 1 / 1.55);
  }

  function zoomReset() {
    setActiveZoomPill('world');
    dom.svg.transition().duration(500).call(zoom.transform, d3.zoomIdentity);
  }

  function getFeatureFill(f) {
    if (state.mode === 'quiz' && state.foundIds.has(f.id)) return '#2f9e66';
    const cat = currentPack.categories[f.cat];
    if (cat?.pattern === 'hatch') return 'url(#shield-hatch)';
    if (f.subcat && currentPack.subcategories?.[f.subcat]?.color) {
      return currentPack.subcategories[f.subcat].color;
    }
    return cat.color;
  }

  function getFeatureStroke(f, isHovered = false) {
    if (state.mode === 'quiz' && state.foundIds.has(f.id)) return '#1e784b';
    if (f.type === 'point') return '#ffffff';
    if (f.type === 'line') {
      if (isHovered) return '#0f172a';
      return currentPack.categories[f.cat].color;
    }
    if (isHovered) return '#1e293b';
    return currentPack.categories[f.cat].stroke;
  }

  function getFeatureStrokeOpacity(f, isHovered = false) {
    if (f.type === 'point') return 1;
    if (f.type === 'line') return isHovered ? 1 : 0.88;
    if (isHovered) return 0.92;
    if (currentPack.categories[f.cat]?.pattern === 'hatch') return 0.55;
    if (f.cat === 'siksag') return 0.62;
    return 0.65;
  }

  function getFeatureOpacity(f, isHovered = false) {
    if (f.type === 'point') return isHovered ? 1.0 : 0.88;
    if (state.mode === 'quiz' && state.foundIds.has(f.id)) return isHovered ? 0.68 : 0.52;

    const ratio = state.baseOpacity / 0.34;
    let base = 0.34;
    if (currentPack.categories[f.cat]?.pattern === 'hatch') base = 0.25 * ratio;
    else if (f.cat === 'siksag') base = 0.32 * ratio;
    else base = 0.34 * ratio;

    if (isHovered) base += 0.18;
    return Math.min(0.92, Math.max(0.1, base));
  }

  function updateFeatureVisuals() {
    const dimUnmatched = state.focusMode && isSubsetFilterActive(state);

    featuresRoot
      .selectAll('.feature-region')
      .classed('dimmed-feature', (d) => dimUnmatched && !matchesFilter(state, d))
      .classed('correct-found', (d) => state.mode === 'quiz' && state.foundIds.has(d.id))
      .classed(
        'hint-pulse',
        (d) =>
          state.mode === 'quiz' &&
          state.hintActive &&
          state.currentTarget &&
          state.currentTarget.id === d.id
      )
      .classed('study-selected', (d) => state.mode === 'study' && state.selectedStudyId === d.id)
      .attr('fill', (d) => getFeatureFill(d))
      .attr('fill-opacity', (d) => getFeatureOpacity(d, state.hoveredId === d.id))
      .attr('stroke', (d) => getFeatureStroke(d, state.hoveredId === d.id))
      .attr('stroke-opacity', (d) => getFeatureStrokeOpacity(d, state.hoveredId === d.id));

    featuresRoot.selectAll('.feature-line-group').each(function (d) {
      const g = d3.select(this);
      const isDim = dimUnmatched && !matchesFilter(state, d);
      const isFound = state.mode === 'quiz' && state.foundIds.has(d.id);
      const isHint =
        state.mode === 'quiz' &&
        state.hintActive &&
        state.currentTarget &&
        state.currentTarget.id === d.id;
      const isStudySel = state.mode === 'study' && state.selectedStudyId === d.id;
      const isHovered = state.hoveredId === d.id;

      g.classed('dimmed-feature', isDim);
      g.select('.feature-line')
        .classed('is-hovered', isHovered && !isDim)
        .classed('correct-found-line', isFound)
        .classed('hint-pulse-line', isHint)
        .classed('study-selected-line', isStudySel)
        .attr('stroke', getFeatureStroke(d, isHovered && !isDim))
        .attr('stroke-opacity', isFound ? 0.95 : getFeatureStrokeOpacity(d, isHovered && !isDim));
    });

    featuresRoot.selectAll('.feature-marker-group').each(function (d) {
      const g = d3.select(this);
      const isDim = dimUnmatched && !matchesFilter(state, d);
      const isFound = state.mode === 'quiz' && state.foundIds.has(d.id);
      const isHint =
        state.mode === 'quiz' &&
        state.hintActive &&
        state.currentTarget &&
        state.currentTarget.id === d.id;
      const isStudySel = state.mode === 'study' && state.selectedStudyId === d.id;

      g.classed('dimmed-feature', isDim);
      g.select('.feature-marker-shape')
        .classed('correct-found', isFound)
        .classed('hint-pulse', isHint)
        .classed('study-selected', isStudySel)
        .attr('fill', getFeatureFill(d))
        .attr('fill-opacity', isFound ? 0.94 : 0.88)
        .attr('stroke', isHint ? '#86198f' : '#ffffff');
    });
  }

  function renderPolygonFeatures(layer, polygons) {
    const sorted = polygons.slice().sort((a, b) => b._area - a._area);
    layer
      .selectAll('path.feature-region')
      .data(sorted, (d) => d.id)
      .enter()
      .append('path')
      .attr('class', 'feature-region')
      .attr('data-id', (d) => d.id)
      .attr('d', (d) => polygonLine(d.coords.map((c) => projection(c))))
      .attr('fill', (d) => getFeatureFill(d))
      .attr('fill-opacity', (d) => getFeatureOpacity(d, false))
      .attr('stroke', (d) => getFeatureStroke(d, false))
      .attr('stroke-opacity', (d) => getFeatureStrokeOpacity(d, false))
      .attr('stroke-dasharray', (d) =>
        d.subcat && currentPack.subcategories?.[d.subcat]?.dashed ? '3.5,2' : null
      )
      .on('click', (event, d) => {
        event.stopPropagation();
        onFeatureClick(d, event);
      })
      .on('mouseenter', function (event, d) {
        state.hoveredId = d.id;
        d3.select(this)
          .attr('fill-opacity', getFeatureOpacity(d, true))
          .attr('stroke', getFeatureStroke(d, true))
          .attr('stroke-opacity', getFeatureStrokeOpacity(d, true));
        onFeatureHover(d, event, true);
      })
      .on('mousemove', (event) => onTooltipMove(event))
      .on('mouseleave', function (_event, d) {
        state.hoveredId = null;
        d3.select(this)
          .attr('fill-opacity', getFeatureOpacity(d, false))
          .attr('stroke', getFeatureStroke(d, false))
          .attr('stroke-opacity', getFeatureStrokeOpacity(d, false));
        onFeatureHover(null, null, false);
      });
  }

  function renderLineFeatures(layer, lines) {
    const groups = layer
      .selectAll('g.feature-line-group')
      .data(lines, (d) => d.id)
      .enter()
      .append('g')
      .attr('class', 'feature-line-group')
      .attr('data-id', (d) => d.id)
      .on('click', (event, d) => {
        event.stopPropagation();
        onFeatureClick(d, event);
      })
      .on('mouseenter', function (event, d) {
        state.hoveredId = d.id;
        d3.select(this)
          .select('.feature-line')
          .classed('is-hovered', true)
          .attr('stroke', getFeatureStroke(d, true))
          .attr('stroke-opacity', getFeatureStrokeOpacity(d, true));
        onFeatureHover(d, event, true);
      })
      .on('mousemove', (event) => onTooltipMove(event))
      .on('mouseleave', function (_event, d) {
        state.hoveredId = null;
        d3.select(this)
          .select('.feature-line')
          .classed('is-hovered', false)
          .attr('stroke', getFeatureStroke(d, false))
          .attr('stroke-opacity', getFeatureStrokeOpacity(d, false));
        onFeatureHover(null, null, false);
      });

    groups
      .append('path')
      .attr('class', 'feature-line-hit')
      .attr('d', (d) => openLine(d.coords.map((c) => projection(c))));

    groups
      .append('path')
      .attr('class', 'feature-line')
      .attr('d', (d) => openLine(d.coords.map((c) => projection(c))))
      .attr('stroke', (d) => getFeatureStroke(d, false))
      .attr('stroke-opacity', (d) => getFeatureStrokeOpacity(d, false));
  }

  function renderPointFeatures(layer, points, catId) {
    const markerShape = currentPack.categories[catId]?.markerShape || 'triangle';
    const groups = layer
      .selectAll('g.feature-marker-group')
      .data(points, (d) => d.id)
      .enter()
      .append('g')
      .attr('class', 'feature-marker-group')
      .attr('data-id', (d) => d.id)
      .on('click', (event, d) => {
        event.stopPropagation();
        onFeatureClick(d, event);
      })
      .on('mouseenter', (event, d) => onFeatureHover(d, event, true))
      .on('mousemove', (event) => onTooltipMove(event))
      .on('mouseleave', () => onFeatureHover(null, null, false));

    groups
      .filter((d) => d.islandRing)
      .append('circle')
      .attr('class', 'island-ring')
      .attr('r', 12);

    groups.append('circle').attr('r', 15).attr('fill', 'transparent');

    if (markerShape === 'circle') {
      groups
        .append('circle')
        .attr('class', 'feature-marker-shape')
        .attr('r', 6.5)
        .attr('fill', (d) => getFeatureFill(d))
        .attr('fill-opacity', 0.88)
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 1.8);

      groups
        .append('circle')
        .attr('cx', 0)
        .attr('cy', 0)
        .attr('r', 2.0)
        .attr('fill', '#ffffff')
        .attr('pointer-events', 'none');
    } else {
      groups
        .append('polygon')
        .attr('class', 'feature-marker-shape')
        .attr('points', '0,-8.5 8,6 -8,6')
        .attr('fill', (d) => getFeatureFill(d))
        .attr('fill-opacity', 0.85)
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 1.8)
        .attr('stroke-linejoin', 'round');

      groups
        .append('circle')
        .attr('cx', 0)
        .attr('cy', 1.8)
        .attr('r', 1.6)
        .attr('fill', '#1e293b')
        .attr('pointer-events', 'none');
    }
  }

  function renderAllFeatures() {
    state.hoveredId = null;
    featuresRoot.selectAll('*').remove();

    const layerOrder = currentPack.layerOrder || currentPack.categoryOrder;
    layerOrder.forEach((catId) => {
      const catFeatures = state.features.filter((f) => f.cat === catId);
      if (catFeatures.length === 0) return;

      const layer = featuresRoot.append('g').attr('id', `layer-${catId}`);
      const polygons = catFeatures.filter((f) => f.type === 'polygon');
      const lines = catFeatures.filter((f) => f.type === 'line');
      const points = catFeatures.filter((f) => f.type === 'point');

      if (polygons.length > 0) renderPolygonFeatures(layer, polygons);
      if (lines.length > 0) renderLineFeatures(layer, lines);
      if (points.length > 0) renderPointFeatures(layer, points, catId);
    });

    updateFeatureVisuals();
    updateZoomDependentStyles();
  }

  function setPack(newPack) {
    currentPack = newPack;
    renderAllFeatures();
  }

  function flashWrongElement(feature) {
    if (feature.type === 'line') {
      const el = featuresRoot.select(`.feature-line-group[data-id="${feature.id}"] .feature-line`);
      el.classed('wrong-flash-line', false);
      void el.node()?.getBoundingClientRect();
      el.classed('wrong-flash-line', true);
      setTimeout(() => el.classed('wrong-flash-line', false), 750);
      return;
    }

    const sel =
      feature.type === 'point'
        ? `.feature-marker-group[data-id="${feature.id}"] .feature-marker-shape`
        : `.feature-region[data-id="${feature.id}"]`;
    const el = featuresRoot.select(sel);
    el.classed('wrong-flash', false);
    void el.node()?.getBoundingClientRect();
    el.classed('wrong-flash', true);
    setTimeout(() => el.classed('wrong-flash', false), 750);
  }

  function setBordersVisible(visible) {
    bordersLayer.style('opacity', visible ? 1 : 0);
  }

  async function init() {
    try {
      const { default: world } = await import('world-atlas/countries-110m.json');
      const land = topojson.feature(world, world.objects.land);
      const borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);

      landLayer.append('path').datum(land).attr('class', 'land').attr('d', geoPath);
      bordersLayer
        .append('path')
        .datum(borders)
        .attr('class', 'country-borders')
        .attr('d', geoPath);

      setBordersVisible(state.showBorders);
      renderAllFeatures();
      dom.loadingOverlay.classList.add('is-hidden');
      return true;
    } catch (err) {
      console.error('World atlas load failed:', err);
      dom.loadingText.textContent = t('map.loadError');
      return false;
    }
  }

  return {
    init,
    setPack,
    updateFeatureVisuals,
    flashWrongElement,
    setBordersVisible,
    setActiveZoomPill,
    zoomToRegion,
    zoomToFeature,
    zoomIn,
    zoomOut,
    zoomReset,
  };
}
