import * as d3 from 'd3';
import * as topojson from 'topojson-client';
import { t } from '../i18n/index.js';
import { getEffectiveRules } from '../quiz/difficulty.js';
import {
  isQuizLikeMode,
  isReverseMode,
  isSubsetFilterActive,
  matchesFilter,
} from '../state/store.js';
import { getCategoryColors, getStatusColors } from '../utils/palette.js';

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

  const geoPath = d3.geoPath().projection(projection).digits(2);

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

  const defs = dom.svg.append('defs');

  function getPaletteOpts() {
    return { colorblindMode: state.colorblindMode, theme: state.theme };
  }

  function ensureHatchPatterns(activePack) {
    defs.selectAll('pattern.cat-hatch-pattern').remove();
    const isDark = state.theme === 'dark';
    const opts = getPaletteOpts();
    Object.values(activePack.categories || {}).forEach((cat) => {
      if (cat.pattern !== 'hatch') return;
      const colors = getCategoryColors(activePack, cat.id, null, opts);
      const pat = defs
        .append('pattern')
        .attr('class', 'cat-hatch-pattern')
        .attr('id', `hatch-${cat.id}`)
        .attr('width', 7)
        .attr('height', 7)
        .attr('patternUnits', 'userSpaceOnUse')
        .attr('patternTransform', 'rotate(45)');
      pat
        .append('rect')
        .attr('width', 7)
        .attr('height', 7)
        .attr('fill', colors.color)
        .attr('fill-opacity', isDark ? 0.28 : 0.35);
      pat
        .append('line')
        .attr('x1', 0)
        .attr('y1', 0)
        .attr('x2', 0)
        .attr('y2', 7)
        .attr('stroke', colors.stroke || colors.color)
        .attr('stroke-opacity', isDark ? 0.85 : 0.75)
        .attr('stroke-width', 1.8);
    });
  }

  ensureHatchPatterns(currentPack);

  const mapGroup = dom.svg.append('g').attr('id', 'map-zoom-layer');
  const mapGroupNode = mapGroup.node();

  // Base map layers
  const graticuleLayer = mapGroup.append('g').attr('id', 'layer-graticule');
  const landLayer = mapGroup.append('g').attr('id', 'layer-land');
  const bordersLayer = mapGroup.append('g').attr('id', 'layer-borders');

  let landPathEl = null;
  let bordersPathEl = null;
  let land110Data = null;
  let borders110Data = null;
  let land50Data = null;
  let borders50Data = null;

  // Dynamic pack-driven feature layers container
  const featuresRoot = mapGroup.append('g').attr('id', 'layer-features');

  graticuleLayer
    .append('path')
    .datum(d3.geoGraticule10())
    .attr('class', 'graticule')
    .attr('d', geoPath);

  let highResLoaded = false;
  let highResPromise = null;
  let highResIdleTimer = null;
  let markerNodes = [];
  let lastMarkerK = 1;
  let interactEndTimer = null;

  function isCoarsePointer() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
    );
  }

  function setActiveZoomPill(key) {
    if (!dom.zoomPillsBar) return;
    dom.zoomPillsBar.querySelectorAll('.zoom-pill').forEach((btn) => {
      const active = btn.dataset.region === key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
      if (active && typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      }
    });
  }

  function updateMarkerScales(k) {
    const invScaleStr = (1 / Math.pow(k, 0.72)).toFixed(4);
    for (let i = 0; i < markerNodes.length; i++) {
      const el = markerNodes[i];
      const d = el.__data__;
      if (!d) continue;
      let px = d._px;
      let py = d._py;
      if (px === undefined || py === undefined) {
        [px, py] = projection(d.coords);
        d._px = px;
        d._py = py;
      }
      el.setAttribute('transform', `translate(${px}, ${py}) scale(${invScaleStr})`);
    }
  }

  function updateZoomDependentStyles() {
    const k = state.currentZoomK;
    lastMarkerK = k;

    const coarse = isCoarsePointer();
    const svgNode = dom.svg.node();
    if (svgNode) {
      const s = svgNode.style;
      s.setProperty('--map-land-w', `${Math.max(0.06, 0.65 / k).toFixed(3)}px`);
      s.setProperty('--map-border-w', `${Math.max(0.05, 0.48 / k).toFixed(3)}px`);
      s.setProperty('--map-region-w', `${Math.max(0.45, 1.25 / Math.pow(k, 0.65)).toFixed(3)}px`);
      s.setProperty('--map-line-w', `${Math.max(0.75, 2.6 / Math.pow(k, 0.68)).toFixed(3)}px`);
      s.setProperty(
        '--map-line-hit-w',
        `${Math.max(coarse ? 5.5 : 3.5, (coarse ? 18 : 12) / Math.pow(k, 0.78)).toFixed(2)}px`
      );
    }

    // Grow point markers gently with zoom so volcanoes & lakes stay clear and tappable at max zoom
    // while keeping tight pairs (e.g. Mauna Loa / Mauna Kea) separable
    updateMarkerScales(k);

    if (coarse) {
      const markerHitR = Math.max(8.5, 13.5 - Math.max(0, k - 2) * 0.8);
      featuresRoot.selectAll('.feature-marker-hit').attr('r', markerHitR.toFixed(2));
    }
  }

  function scheduleHighResUpgrade() {
    if (highResLoaded || highResPromise) return;
    clearTimeout(highResIdleTimer);
    highResIdleTimer = setTimeout(() => {
      highResIdleTimer = null;
      if (!dom.svg.classed('is-interacting')) {
        upgradeToHighResAtlas();
      }
    }, 150);
  }

  const zoom = d3
    .zoom()
    .scaleExtent([1, 22])
    .translateExtent([
      [-150, -100],
      [MAP_WIDTH + 150, MAP_HEIGHT + 150],
    ])
    .on('start', () => {
      clearTimeout(interactEndTimer);
      clearTimeout(highResIdleTimer);
      highResIdleTimer = null;
      dom.svg.classed('is-interacting', true);
      onFeatureHover(null, null, false);
    })
    .on('zoom', (event) => {
      const tr = event.transform;
      if (mapGroupNode) {
        mapGroupNode.setAttribute('transform', tr.toString());
      } else {
        mapGroup.attr('transform', tr);
      }
      const k = tr.k;
      state.currentZoomK = k;
      if (event.sourceEvent) {
        setActiveZoomPill(null);
      }
      if (Math.abs(k - lastMarkerK) / Math.max(1, lastMarkerK) >= 0.08) {
        lastMarkerK = k;
        updateMarkerScales(k);
      }
    })
    .on('end', () => {
      updateZoomDependentStyles();
      clearTimeout(interactEndTimer);
      interactEndTimer = setTimeout(() => {
        dom.svg.classed('is-interacting', false);
        if (state.currentZoomK >= 2.2 && !highResLoaded) {
          scheduleHighResUpgrade();
        }
      }, 90);
    });

  // Disable double-click zoom so rapid quiz clicks don't jump the viewport
  dom.svg.call(zoom).on('dblclick.zoom', null);

  dom.svg.on('click', () => {
    onFeatureHover(null, null, false);
  });

  function zoomToProjected(px, py, scale = 1.05, duration = 600) {
    if (scale <= 1.06) {
      dom.svg.transition().duration(duration).call(zoom.transform, d3.zoomIdentity);
      return;
    }
    const tx = MAP_WIDTH / 2 - px * scale;
    const ty = MAP_HEIGHT / 2 - py * scale;
    dom.svg
      .transition()
      .duration(duration)
      .call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));
  }

  function zoomToLonLat(lon, lat, scale = 1.05, duration = 600) {
    if (scale <= 1.06) {
      dom.svg.transition().duration(duration).call(zoom.transform, d3.zoomIdentity);
      return;
    }
    const [px, py] = projection([lon, lat]);
    zoomToProjected(px, py, scale, duration);
  }

  function zoomToRegion(regionKey) {
    const views = Array.isArray(currentPack.regionViews) ? currentPack.regionViews : [];
    const view = views.find((v) => v.id === regionKey);
    if (!view) return;
    setActiveZoomPill(regionKey);
    zoomToLonLat(view.lon, view.lat, view.scale, 650);
  }

  function zoomToFeature(feature, { maxScale = 15 } = {}) {
    setActiveZoomPill(null);

    if (feature.type === 'point') {
      const [px, py] = projection(feature.coords);
      let nearest = Infinity;
      for (const other of state.features) {
        if (other.id === feature.id || other.type !== 'point') continue;
        const [ox, oy] = projection(other.coords);
        const dist = Math.hypot(px - ox, py - oy);
        if (dist < nearest) nearest = dist;
      }
      let scale = 5.5;
      if (nearest < 4.5) scale = 12;
      else if (nearest < 10) scale = 9.5;
      else if (nearest < 20) scale = 7;
      scale = Math.min(maxScale, scale);
      zoomToProjected(px, py, scale, 650);
      return;
    }

    const pts = feature.coords.map((c) => projection(c));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const w = Math.max(maxX - minX, 4);
    const h = Math.max(maxY - minY, 4);
    const fitScale = Math.min((0.62 * MAP_WIDTH) / w, (0.62 * MAP_HEIGHT) / h);
    const scale = Math.min(maxScale, Math.max(1.8, fitScale));

    zoomToProjected(cx, cy, scale, 650);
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

  function getNormalizedSliderT() {
    return Math.min(1, Math.max(0, (state.baseOpacity - 0.15) / 0.6));
  }

  function isExamMissed(f) {
    return (
      state.mode === 'exam' &&
      state.examStatus === 'finished' &&
      state.examWrongIds.has(f.id)
    );
  }

  function isRoundSkipped(f) {
    const roundFinished =
      (state.mode === 'practice' && !state.currentTarget && !state.skippedReviewGate) ||
      (state.mode === 'exam' && state.examStatus === 'finished');
    return (
      roundFinished &&
      state.skippedIds.has(f.id) &&
      !state.foundIds.has(f.id) &&
      !state.examWrongIds.has(f.id)
    );
  }

  function isReverseTarget(f) {
    return (
      isQuizLikeMode(state) &&
      isReverseMode(state) &&
      (state.mode === 'practice' || state.examStatus === 'running') &&
      Boolean(state.currentTarget) &&
      state.currentTarget.id === f.id
    );
  }

  function buildVisualCtx() {
    const opts = getPaletteOpts();
    const isQuiz = isQuizLikeMode(state);
    return {
      opts,
      status: getStatusColors(opts),
      rules: getEffectiveRules(state),
      sliderT: getNormalizedSliderT(),
      isQuiz,
      reverseActive: isQuiz && isReverseMode(state),
      isDark: state.theme === 'dark',
    };
  }

  function getFeatureFill(f, ctx = buildVisualCtx()) {
    if (isReverseTarget(f)) return ctx.status.reverseFill;
    if (isExamMissed(f)) return ctx.status.missedFill;
    if (ctx.isQuiz && state.foundIds.has(f.id)) return ctx.status.foundFill;
    if (ctx.rules.uniformColor) {
      if (ctx.isDark) {
        return f.type === 'point' ? '#cbd5e1' : '#94a3b8';
      }
      return f.type === 'point' ? '#475569' : '#64748b';
    }
    const cat = currentPack.categories[f.cat];
    if (cat?.pattern === 'hatch') return `url(#hatch-${cat.id})`;
    return getCategoryColors(currentPack, f.cat, f.subcat, ctx.opts).color;
  }

  function getFeatureStroke(f, isHovered = false, ctx = buildVisualCtx()) {
    if (isReverseTarget(f)) {
      return f.type === 'point' ? '#ffffff' : ctx.status.reverseStroke;
    }
    if (isExamMissed(f)) {
      return f.type === 'point' ? '#ffffff' : ctx.status.missedStroke;
    }
    if (ctx.isQuiz && state.foundIds.has(f.id)) {
      return f.type === 'point' ? '#ffffff' : ctx.status.foundStroke;
    }
    if (f.type === 'point') return '#ffffff';
    if (f.type === 'line') {
      if (isHovered) return ctx.isDark ? '#f8fafc' : '#0f172a';
      return ctx.rules.uniformColor
        ? ctx.isDark
          ? '#cbd5e1'
          : '#64748b'
        : getCategoryColors(currentPack, f.cat, f.subcat, ctx.opts).color;
    }
    if (isHovered) return ctx.isDark ? '#f8fafc' : '#1e293b';
    if (ctx.rules.uniformColor) return ctx.isDark ? '#cbd5e1' : '#334155';
    return getCategoryColors(currentPack, f.cat, f.subcat, ctx.opts).stroke;
  }

  function getFeatureStrokeOpacity(f, isHovered = false, ctx = buildVisualCtx()) {
    if (f.type === 'point') return 1;
    if (isReverseTarget(f)) return 1;
    if (f.type === 'line') {
      if (isHovered) return 1;
      return 0.48 + ctx.sliderT * 0.52;
    }
    if (isHovered) return 0.96;
    const baseOpacity = ctx.rules.uniformColor
      ? 0.68
      : (currentPack.categories[f.cat]?.strokeOpacity ?? 0.65);
    return ctx.isDark ? Math.max(0.82, baseOpacity) : baseOpacity;
  }

  function getFeatureOpacity(f, isHovered = false, ctx = buildVisualCtx()) {
    if (isReverseTarget(f)) {
      return f.type === 'point' ? 1 : 0.72;
    }
    if (isExamMissed(f)) {
      return f.type === 'point' ? 0.96 : isHovered ? 0.68 : 0.54;
    }
    if (f.type === 'point') {
      if (ctx.isQuiz && state.foundIds.has(f.id)) return 0.94;
      if (isHovered) return 1.0;
      return 0.54 + ctx.sliderT * 0.46;
    }
    if (ctx.isQuiz && state.foundIds.has(f.id)) return isHovered ? 0.68 : 0.52;

    const catScale = ctx.rules.uniformColor ? 1 : (currentPack.categories[f.cat]?.opacityScale ?? 1);
    let base = state.baseOpacity * catScale;
    if (isHovered) base += 0.18;
    return Math.min(0.92, Math.max(0.1, base));
  }

  function getRegionDashArray(f, rules) {
    if (rules.uniformColor) return null;
    return f.subcat && currentPack.subcategories?.[f.subcat]?.dashed ? '3.5,2' : null;
  }

  function updateFeatureVisuals() {
    const dimUnmatched = state.focusMode && isSubsetFilterActive(state);
    const ctx = buildVisualCtx();
    const { rules, isQuiz, reverseActive } = ctx;
    const hintTargetId =
      isQuiz && !reverseActive && rules.allowHint && state.hintActive && state.currentTarget
        ? state.currentTarget.id
        : null;

    dom.svg.classed('is-reverse-mode', reverseActive);
    setBordersVisible(rules.showBorders);

    featuresRoot
      .selectAll('.feature-region')
      .classed('dimmed-feature', (d) => dimUnmatched && !matchesFilter(state, d))
      .classed('correct-found', (d) => isQuiz && state.foundIds.has(d.id) && !isReverseTarget(d))
      .classed('exam-missed', (d) => isExamMissed(d))
      .classed('practice-skipped', (d) => isRoundSkipped(d))
      .classed('reverse-target', (d) => isReverseTarget(d))
      .classed('hint-pulse', (d) => hintTargetId === d.id)
      .classed('study-selected', (d) => state.mode === 'study' && state.selectedStudyId === d.id)
      .attr('fill', (d) => getFeatureFill(d, ctx))
      .attr('fill-opacity', (d) => getFeatureOpacity(d, state.hoveredId === d.id, ctx))
      .attr('stroke', (d) => getFeatureStroke(d, state.hoveredId === d.id, ctx))
      .attr('stroke-opacity', (d) => getFeatureStrokeOpacity(d, state.hoveredId === d.id, ctx))
      .attr('stroke-dasharray', (d) => getRegionDashArray(d, rules));

    featuresRoot.selectAll('.feature-line-group').each(function (d) {
      const g = d3.select(this);
      const isDim = dimUnmatched && !matchesFilter(state, d);
      const isRev = isReverseTarget(d);
      const isFound = isQuiz && state.foundIds.has(d.id) && !isRev;
      const isMissed = isExamMissed(d);
      const isSkipped = isRoundSkipped(d);
      const isHint = hintTargetId === d.id;
      const isStudySel = state.mode === 'study' && state.selectedStudyId === d.id;
      const isHovered = state.hoveredId === d.id && !isDim;

      g.classed('dimmed-feature', isDim);
      g.select('.feature-line')
        .classed('is-hovered', isHovered)
        .classed('correct-found-line', isFound)
        .classed('exam-missed-line', isMissed)
        .classed('practice-skipped-line', isSkipped)
        .classed('reverse-target-line', isRev)
        .classed('hint-pulse-line', isHint)
        .classed('study-selected-line', isStudySel)
        .attr('stroke', getFeatureStroke(d, isHovered, ctx))
        .attr(
          'stroke-opacity',
          isRev || isFound || isMissed || isSkipped
            ? 0.98
            : getFeatureStrokeOpacity(d, isHovered, ctx)
        );
    });

    featuresRoot.selectAll('.feature-marker-group').each(function (d) {
      const g = d3.select(this);
      const isDim = dimUnmatched && !matchesFilter(state, d);
      const isRev = isReverseTarget(d);
      const isFound = isQuiz && state.foundIds.has(d.id) && !isRev;
      const isMissed = isExamMissed(d);
      const isSkipped = isRoundSkipped(d);
      const isHint = hintTargetId === d.id;
      const isStudySel = state.mode === 'study' && state.selectedStudyId === d.id;
      const isHovered = state.hoveredId === d.id && !isDim;

      g.classed('dimmed-feature', isDim);
      g.select('.feature-marker-shape')
        .classed('correct-found', isFound)
        .classed('exam-missed', isMissed)
        .classed('practice-skipped', isSkipped)
        .classed('reverse-target', isRev)
        .classed('hint-pulse', isHint)
        .classed('study-selected', isStudySel)
        .attr('fill', getFeatureFill(d, ctx))
        .attr('fill-opacity', isRev ? 1 : isFound ? 0.94 : getFeatureOpacity(d, isHovered, ctx))
        .attr('stroke', isHint ? '#86198f' : '#ffffff');
    });
  }

  function refreshPalette() {
    ensureHatchPatterns(currentPack);
    updateFeatureVisuals();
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
      .attr('stroke-dasharray', (d) => getRegionDashArray(d, getEffectiveRules(state)))
      .on('click', (event, d) => {
        event.stopPropagation();
        onFeatureClick(d, event);
      })
      .on('mouseenter', function (event, d) {
        if (isCoarsePointer()) return;
        state.hoveredId = d.id;
        d3.select(this)
          .attr('fill-opacity', getFeatureOpacity(d, true))
          .attr('stroke', getFeatureStroke(d, true))
          .attr('stroke-opacity', getFeatureStrokeOpacity(d, true));
        onFeatureHover(d, event, true);
      })
      .on('mousemove', (event) => {
        if (isCoarsePointer()) return;
        onTooltipMove(event);
      })
      .on('mouseleave', function (_event, d) {
        if (isCoarsePointer()) return;
        state.hoveredId = null;
        d3.select(this)
          .attr('fill-opacity', getFeatureOpacity(d, false))
          .attr('stroke', getFeatureStroke(d, false))
          .attr('stroke-opacity', getFeatureStrokeOpacity(d, false));
        onFeatureHover(null, null, false);
      });
  }

  function renderLineFeatures(layer, lines) {
    const sorted = lines.slice().sort((a, b) => b._length - a._length);
    const groups = layer
      .selectAll('g.feature-line-group')
      .data(sorted, (d) => d.id)
      .enter()
      .append('g')
      .attr('class', 'feature-line-group')
      .attr('data-id', (d) => d.id)
      .on('click', (event, d) => {
        event.stopPropagation();
        onFeatureClick(d, event);
      })
      .on('mouseenter', function (event, d) {
        if (isCoarsePointer()) return;
        state.hoveredId = d.id;
        d3.select(this)
          .select('.feature-line')
          .classed('is-hovered', true)
          .attr('stroke', getFeatureStroke(d, true))
          .attr('stroke-opacity', getFeatureStrokeOpacity(d, true));
        onFeatureHover(d, event, true);
      })
      .on('mousemove', (event) => {
        if (isCoarsePointer()) return;
        onTooltipMove(event);
      })
      .on('mouseleave', function (_event, d) {
        if (isCoarsePointer()) return;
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
    for (const pt of points) {
      const [px, py] = projection(pt.coords);
      pt._px = px;
      pt._py = py;
    }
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
      .on('mouseenter', function (event, d) {
        if (isCoarsePointer()) return;
        state.hoveredId = d.id;
        d3.select(this)
          .select('.feature-marker-shape')
          .attr('fill-opacity', getFeatureOpacity(d, true));
        onFeatureHover(d, event, true);
      })
      .on('mousemove', (event) => {
        if (isCoarsePointer()) return;
        onTooltipMove(event);
      })
      .on('mouseleave', function (_event, d) {
        if (isCoarsePointer()) return;
        state.hoveredId = null;
        const isFound = isQuizLikeMode(state) && state.foundIds.has(d.id);
        d3.select(this)
          .select('.feature-marker-shape')
          .attr('fill-opacity', isFound ? 0.94 : getFeatureOpacity(d, false));
        onFeatureHover(null, null, false);
      });

    groups
      .filter((d) => d.islandRing)
      .append('circle')
      .attr('class', 'island-ring')
      .attr('r', 10.5);

    // Wider touch hit target at overview zoom; narrows at high zoom so close twin volcanoes stay distinct
    const hitR = isCoarsePointer() ? 13.5 : 8.5;
    groups
      .append('circle')
      .attr('class', 'feature-marker-hit')
      .attr('r', hitR)
      .attr('fill', 'transparent');

    if (markerShape === 'circle') {
      groups
        .append('circle')
        .attr('class', 'feature-marker-shape')
        .attr('r', 6.2)
        .attr('fill', (d) => getFeatureFill(d))
        .attr('fill-opacity', (d) => getFeatureOpacity(d, false))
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
        .attr('points', '0,-8 7.5,5.6 -7.5,5.6')
        .attr('fill', (d) => getFeatureFill(d))
        .attr('fill-opacity', (d) => getFeatureOpacity(d, false))
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 1.7)
        .attr('stroke-linejoin', 'round');

      groups
        .append('circle')
        .attr('cx', 0)
        .attr('cy', 1.6)
        .attr('r', 1.5)
        .attr('fill', '#0f172a')
        .attr('pointer-events', 'none');
    }
  }

  function renderAllFeatures() {
    state.hoveredId = null;
    ensureHatchPatterns(currentPack);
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

    markerNodes = featuresRoot.selectAll('.feature-marker-group').nodes();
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

  function upgradeToHighResAtlas() {
    if (highResLoaded) return Promise.resolve();
    if (highResPromise) return highResPromise;
    highResPromise = (async () => {
      try {
        const { default: world50 } = await import('world-atlas/countries-50m.json');
        land50Data = topojson.feature(world50, world50.objects.land);
        borders50Data = topojson.mesh(world50, world50.objects.countries, (a, b) => a !== b);

        if (landPathEl) landPathEl.datum(land50Data).attr('d', geoPath);
        if (bordersPathEl) bordersPathEl.datum(borders50Data).attr('d', geoPath);
        dom.svg.attr('data-atlas-res', '50m');
        highResLoaded = true;
      } catch (err) {
        highResPromise = null;
        console.warn('50m world atlas upgrade skipped; staying on 110m:', err);
      }
    })();
    return highResPromise;
  }

  async function setAtlasRes(res) {
    if (res === '50m') {
      await upgradeToHighResAtlas();
      if (land50Data && landPathEl) landPathEl.datum(land50Data).attr('d', geoPath);
      if (borders50Data && bordersPathEl) bordersPathEl.datum(borders50Data).attr('d', geoPath);
      if (land50Data) dom.svg.attr('data-atlas-res', '50m');
      return;
    }
    if (land110Data && landPathEl) landPathEl.datum(land110Data).attr('d', geoPath);
    if (borders110Data && bordersPathEl) bordersPathEl.datum(borders110Data).attr('d', geoPath);
    dom.svg.attr('data-atlas-res', '110m');
  }

  async function init() {
    try {
      const { default: world110 } = await import('world-atlas/countries-110m.json');
      land110Data = topojson.feature(world110, world110.objects.land);
      borders110Data = topojson.mesh(world110, world110.objects.countries, (a, b) => a !== b);

      landPathEl = landLayer.append('path').datum(land110Data).attr('class', 'land').attr('d', geoPath);
      bordersPathEl = bordersLayer
        .append('path')
        .datum(borders110Data)
        .attr('class', 'country-borders')
        .attr('d', geoPath);
      dom.svg.attr('data-atlas-res', '110m');

      setBordersVisible(getEffectiveRules(state).showBorders);
      renderAllFeatures();
      dom.loadingOverlay.classList.add('is-hidden');

      // On desktop, progressively upgrade coastlines & borders to 50m on idle.
      // On coarse-pointer phones, stay on lightweight 110m at world overview and lazily upgrade at zoom >= 2.2.
      if (!isCoarsePointer()) {
        if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(() => {
            upgradeToHighResAtlas();
          }, { timeout: 600 });
        } else {
          setTimeout(() => {
            upgradeToHighResAtlas();
          }, 60);
        }
      }

      return true;
    } catch (err) {
      console.error('World atlas load failed:', err);
      dom.loadingText.textContent = t('map.loadError');
      return false;
    }
  }

  function getPerfHooks() {
    return {
      setAtlasRes,
      getAtlasRes: () => dom.svg.attr('data-atlas-res') || '110m',
      upgradeToHighResAtlas,
      setRawTransform(x, y, k) {
        if (mapGroupNode) {
          mapGroupNode.setAttribute('transform', `translate(${x},${y}) scale(${k})`);
        } else {
          mapGroup.attr('transform', d3.zoomIdentity.translate(x, y).scale(k));
        }
        state.currentZoomK = k;
        if (Math.abs(k - lastMarkerK) / Math.max(1, lastMarkerK) >= 0.08) {
          lastMarkerK = k;
          updateMarkerScales(k);
        }
      },
      syncZoomEnd() {
        dom.svg.call(zoom.transform, d3.zoomIdentity);
        state.currentZoomK = 1;
        updateZoomDependentStyles();
      },
      getGeoContext() {
        return {
          projection,
          geoPath,
          polygonLine,
          openLine,
          width: MAP_WIDTH,
          height: MAP_HEIGHT,
          getLand: (res) => (res === '50m' ? land50Data : land110Data),
          getBorders: (res) => (res === '50m' ? borders50Data : borders110Data),
        };
      },
    };
  }

  return {
    init,
    setPack,
    updateFeatureVisuals,
    refreshPalette,
    flashWrongElement,
    setBordersVisible,
    setActiveZoomPill,
    zoomToRegion,
    zoomToFeature,
    zoomIn,
    zoomOut,
    zoomReset,
    getPerfHooks,
  };
}
