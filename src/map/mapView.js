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
import {
  extractAtlasCountryMaps,
  extractSubRegionMaps,
  hasAtlasReference,
  resolveAtlasCountryGeoJson,
  resolveAtlasSubRegionGeoJson,
} from '../utils/atlasGeometry.js';
import { summarizeGesturePerf } from '../utils/analytics.js';
import { getFeatureCenter } from '../utils/geo.js';
import { getCategoryColors, getStatusColors } from '../utils/palette.js';
import { isRegionalBasemapCached, loadRegionalBasemap } from './basemapLoader.js';

const MAP_WIDTH = 1000;
const MAP_HEIGHT = 540;

export function createMapView({
  dom,
  state,
  pack,
  onFeatureClick,
  onFeatureHover,
  onTooltipMove,
  onActiveZoomChange,
  onLoadStateChange,
  onAnalyticsEvent = () => {},
}) {
  let currentPack = pack;
  const reportedBasemaps = new Set();
  let gestureSampleFrames = 0;
  let gestureSlowFrames = 0;
  let gestureTotalDeltaMs = 0;
  let lastGestureFrameTs = 0;
  let perfSampleReported = false;

  let projection = null;
  let geoPath = null;
  let graticulePath = null;
  let activeProjectionKey = null;
  let focusCountryPath = null;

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

  const linearPolygonLine = d3
    .line()
    .x((d) => d[0])
    .y((d) => d[1])
    .curve(d3.curveLinearClosed);

  const linearOpenLine = d3
    .line()
    .x((d) => d[0])
    .y((d) => d[1])
    .curve(d3.curveLinear);

  const stageEl = dom.canvas?.parentElement || document.querySelector('.map-stage');

  let canvas = dom.canvas || document.getElementById('map-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'map-canvas';
    canvas.className = 'map-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', t('map.ariaLabel'));
    if (stageEl) {
      stageEl.appendChild(canvas);
    }
  }

  const canvasSel = d3.select(canvas);
  const ctx = canvas.getContext('2d', { alpha: false });

  // Cached basemap GeoJSON & Path2D geometry
  let land110Data = null;
  let borders110Data = null;
  let land50Data = null;
  let borders50Data = null;
  let atlas110Maps = null;
  let atlas50Maps = null;
  let land110Path = null;
  let borders110Path = null;
  let land50Path = null;
  let borders50Path = null;
  let activeAtlasRes = '110m';

  // Optional lazy-loaded 10m regional basemap (countries + lakes + rivers)
  let activeRegionalId = null;
  let regionalData = null;
  let regionalLandPath = null;
  let regionalBordersPath = null;
  let regionalLakesPath = null;
  let regionalRiversPath = null;
  let regionalSubBordersPath = null;

  // Offscreen static scene cache for <1ms hover redraws on stationary high-vertex packs
  const supportsAddPath =
    typeof Path2D !== 'undefined' && typeof Path2D.prototype?.addPath === 'function';
  let sceneCacheCanvas = null;
  let sceneCacheCtx = null;
  let sceneCacheKey = '';
  let sceneCacheValid = false;
  let sceneVersion = 0;
  let layerBatchKey = '';
  let lastCameraKey = '';

  function invalidateSceneCache() {
    sceneVersion += 1;
    sceneCacheValid = false;
    layerBatchKey = '';
  }

  function ensureLayerBatches(vctx, dimUnmatched, hintTargetId, reverseTargetId) {
    if (!supportsAddPath || featureLayers.length === 0) return;
    const { rules, isQuiz } = vctx;
    const nextBatchKey = `${sceneVersion}|${dimUnmatched ? 1 : 0}|${state.selectedLevel}|${state.selectedCat}|${state.selectedSubcat}|${state.selectedContinent}|${state.activeDeck?.id || ''}|${state.mode}|${state.selectedStudyId || ''}|${rules.uniformColor ? 1 : 0}|${hintTargetId || ''}|${reverseTargetId || ''}|${state.foundIds.size}|${state.examMissedIds?.size || 0}|${state.roundSkippedIds?.size || 0}|${wrongFlashAnim?.id || ''}`;
    if (layerBatchKey === nextBatchKey) return;

    for (let li = 0; li < featureLayers.length; li++) {
      const layer = featureLayers[li];
      const polys = layer.polygons;
      if (polys.length === 0) {
        layer.batchPath = null;
        layer.batchLodPath = null;
        layer.specialPolygons = [];
        layer.defaultSampleFeature = null;
        layer.batchCount = 0;
        continue;
      }

      const batchPath = new Path2D();
      const batchLodPath = new Path2D();
      const specialPolygons = [];
      let defaultSampleFeature = null;
      let batchCount = 0;
      let hasLodDiff = false;
      let bMinX = Infinity;
      let bMinY = Infinity;
      let bMaxX = -Infinity;
      let bMaxY = -Infinity;
      let hasWideSubBbox = false;

      for (let i = 0; i < polys.length; i++) {
        const item = polys[i];
        const f = item.feature;
        if (dimUnmatched && !matchesFilter(state, f)) continue;

        const isRev = isReverseTarget(f);
        const isFound = isQuiz && state.foundIds.has(f.id) && !isRev;
        const isMissed = isExamMissed(f);
        const isSkipped = isRoundSkipped(f);
        const isHint = hintTargetId === f.id;
        const isStudySel = state.mode === 'study' && state.selectedStudyId === f.id;
        const isWrong = wrongFlashAnim?.id === f.id;
        const hasSubcatStyle = !rules.uniformColor && Boolean(f.subcat);

        if (
          isRev ||
          isFound ||
          isMissed ||
          isSkipped ||
          isHint ||
          isStudySel ||
          isWrong ||
          hasSubcatStyle
        ) {
          specialPolygons.push(item);
        } else {
          batchPath.addPath(item.path);
          batchLodPath.addPath(item.lodPath || item.path);
          if (item.lodPath) hasLodDiff = true;
          if (!defaultSampleFeature) defaultSampleFeature = f;
          if (item.subBboxes) {
            hasWideSubBbox = true;
          } else if (!hasWideSubBbox && item.bbox) {
            if (item.bbox[0] < bMinX) bMinX = item.bbox[0];
            if (item.bbox[1] < bMinY) bMinY = item.bbox[1];
            if (item.bbox[2] > bMaxX) bMaxX = item.bbox[2];
            if (item.bbox[3] > bMaxY) bMaxY = item.bbox[3];
          }
          batchCount += 1;
        }
      }

      layer.batchPath = batchCount > 0 ? batchPath : null;
      layer.batchLodPath = batchCount > 0 && hasLodDiff ? batchLodPath : null;
      layer.batchBbox =
        batchCount > 0 && !hasWideSubBbox && Number.isFinite(bMinX)
          ? [bMinX, bMinY, bMaxX, bMaxY]
          : null;
      layer.specialPolygons = specialPolygons;
      layer.defaultSampleFeature = defaultSampleFeature;
      layer.batchCount = batchCount;
    }

    layerBatchKey = nextBatchKey;
  }

  function getActiveAtlasMaps() {
    if (regionalData && regionalData.id === currentPack?.regionalBasemap) {
      return regionalData.atlasMaps;
    }
    return atlas50Maps || atlas110Maps;
  }

  function getActiveSubRegionMaps() {
    if (regionalData && regionalData.id === currentPack?.regionalBasemap) {
      return regionalData.subRegionMaps;
    }
    return null;
  }

  function getProjectionKey(p) {
    if (!p?.mapProjection) return 'world-natural-earth';
    return JSON.stringify({
      type: p.mapProjection.type || 'mercator',
      center: p.mapProjection.center,
      scale: p.mapProjection.scale,
      graticuleStep: p.mapProjection.graticuleStep || [1, 1],
    });
  }

  function rebuildFocusCountryPath() {
    if (!currentPack?.focusAtlasId || !geoPath) {
      focusCountryPath = null;
      return;
    }
    const maps = getActiveAtlasMaps();
    const geo = maps ? resolveAtlasCountryGeoJson({ atlasId: currentPack.focusAtlasId }, maps) : null;
    if (geo) {
      const d = geoPath(geo) || '';
      focusCountryPath = d ? new Path2D(d) : null;
    } else {
      focusCountryPath = null;
    }
  }

  function rebuildBasemapPaths() {
    if (!geoPath) return;
    if (land110Data) land110Path = new Path2D(geoPath(land110Data) || '');
    if (borders110Data) borders110Path = new Path2D(geoPath(borders110Data) || '');
    if (land50Data) land50Path = new Path2D(geoPath(land50Data) || '');
    if (borders50Data) borders50Path = new Path2D(geoPath(borders50Data) || '');

    if (regionalData && regionalData.id === currentPack?.regionalBasemap) {
      regionalLandPath = regionalData.landData
        ? new Path2D(geoPath(regionalData.landData) || '')
        : null;
      regionalBordersPath = regionalData.bordersData
        ? new Path2D(geoPath(regionalData.bordersData) || '')
        : null;
      regionalLakesPath = regionalData.lakesData
        ? new Path2D(geoPath(regionalData.lakesData) || '')
        : null;
      regionalRiversPath = regionalData.riversData
        ? new Path2D(geoPath(regionalData.riversData) || '')
        : null;
      regionalSubBordersPath = regionalData.subBordersData
        ? new Path2D(geoPath(regionalData.subBordersData) || '')
        : null;
    } else {
      regionalLandPath = null;
      regionalBordersPath = null;
      regionalLakesPath = null;
      regionalRiversPath = null;
      regionalSubBordersPath = null;
    }

    rebuildFocusCountryPath();
    invalidateSceneCache();
  }

  function syncRegionalBasemap(p) {
    const targetId = p?.regionalBasemap || null;
    if (!targetId) {
      activeRegionalId = null;
      regionalData = null;
      regionalLandPath = null;
      regionalBordersPath = null;
      regionalLakesPath = null;
      regionalRiversPath = null;
      regionalSubBordersPath = null;
      if (highResLoaded) setAtlasAttr('50m');
      else if (land110Data) setAtlasAttr('110m');
      rebuildBasemapPaths();
      return;
    }

    if (regionalData && regionalData.id === targetId) {
      activeRegionalId = targetId;
      rebuildBasemapPaths();
      setAtlasAttr('10m');
      return;
    }

    activeRegionalId = targetId;
    regionalLandPath = null;
    regionalBordersPath = null;
    regionalLakesPath = null;
    regionalRiversPath = null;
    regionalSubBordersPath = null;

    const fromCache = isRegionalBasemapCached(targetId);
    const t0 = performance.now();
    loadRegionalBasemap(targetId).then((raw) => {
      if (!raw) {
        onAnalyticsEvent('basemap_load_failed', {
          basemap_id: targetId,
          pack_id: p?.id || null,
          load_ms: Math.round(performance.now() - t0),
          error_name: 'LoadFailed',
        });
        return;
      }
      if (!reportedBasemaps.has(targetId)) {
        reportedBasemaps.add(targetId);
        onAnalyticsEvent('basemap_loaded', {
          basemap_id: targetId,
          pack_id: p?.id || null,
          load_ms: Math.round(performance.now() - t0),
          from_cache: fromCache,
        });
      }
      if (activeRegionalId !== targetId || currentPack?.regionalBasemap !== targetId) {
        return;
      }
      const countriesTopo = raw.countries;
      const landData = countriesTopo?.objects?.countries
        ? topojson.feature(countriesTopo, countriesTopo.objects.countries)
        : null;
      const bordersData = countriesTopo?.objects?.countries
        ? topojson.mesh(countriesTopo, countriesTopo.objects.countries, (a, b) => a !== b)
        : null;
      const atlasMaps = countriesTopo ? extractAtlasCountryMaps(countriesTopo) : null;

      regionalData = {
        id: targetId,
        landData,
        bordersData,
        atlasMaps,
        subRegionMaps: raw.subRegions ? extractSubRegionMaps(raw.subRegions) : null,
        lakesData: raw.lakes || null,
        riversData: raw.rivers || null,
        subBordersData: raw.subBorders || null,
      };
      rebuildBasemapPaths();
      setAtlasAttr('10m');
      renderAllFeatures();
      requestRender();
    });
  }

  function configureProjectionForPack(p) {
    const nextKey = getProjectionKey(p);
    if (nextKey === activeProjectionKey) {
      rebuildFocusCountryPath();
      return false;
    }

    if (p?.mapProjection?.type === 'mercator') {
      const mp = p.mapProjection;
      projection = d3
        .geoMercator()
        .center(mp.center)
        .scale(mp.scale)
        .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])
        .clipExtent([
          [-260, -260],
          [MAP_WIDTH + 260, MAP_HEIGHT + 260],
        ]);
      geoPath = d3.geoPath().projection(projection).digits(2);
      const step = mp.graticuleStep || [1, 1];
      graticulePath = new Path2D(geoPath(d3.geoGraticule().step(step)()) || '');
    } else {
      projection = d3
        .geoNaturalEarth1()
        .scale(178)
        .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2 + 12]);
      geoPath = d3.geoPath().projection(projection).digits(2);
      graticulePath = new Path2D(geoPath(d3.geoGraticule10()) || '');
    }

    activeProjectionKey = nextKey;
    rebuildBasemapPaths();
    return true;
  }

  configureProjectionForPack(currentPack);

  let highResLoaded = false;
  let highResPromise = null;
  let highResIdleTimer = null;
  let interactEndTimer = null;
  let isInteracting = false;
  let bordersVisible = true;
  let subBordersVisible = true;

  // Cached pack layers in paint order: [{ catId, polygons, lines, points }]
  let featureLayers = [];

  function computeSubBboxes(geo, bounds) {
    if (
      !geo?.geometry ||
      geo.geometry.type !== 'MultiPolygon' ||
      !Array.isArray(geo.geometry.coordinates) ||
      !bounds ||
      bounds[1][0] - bounds[0][0] <= 160
    ) {
      return null;
    }
    const subs = [];
    for (let i = 0; i < geo.geometry.coordinates.length; i++) {
      const sb = geoPath.bounds({ type: 'Polygon', coordinates: geo.geometry.coordinates[i] });
      if (
        sb &&
        Number.isFinite(sb[0][0]) &&
        Number.isFinite(sb[0][1]) &&
        Number.isFinite(sb[1][0]) &&
        Number.isFinite(sb[1][1])
      ) {
        subs.push([sb[0][0] - 2, sb[0][1] - 2, sb[1][0] + 2, sb[1][1] + 2]);
      }
    }
    return subs.length > 0 ? subs : null;
  }

  function itemIntersectsViewport(item, visMinX, visMinY, visMaxX, visMaxY) {
    if (item.subBboxes) {
      const subs = item.subBboxes;
      for (let i = 0; i < subs.length; i++) {
        const b = subs[i];
        if (b[2] >= visMinX && b[0] <= visMaxX && b[3] >= visMinY && b[1] <= visMaxY) {
          return true;
        }
      }
      return false;
    }
    const [minX, minY, maxX, maxY] = item.bbox;
    return maxX >= visMinX && minX <= visMaxX && maxY >= visMinY && minY <= visMaxY;
  }

  function pointInItemBbox(item, mx, my) {
    if (item.subBboxes) {
      const subs = item.subBboxes;
      for (let i = 0; i < subs.length; i++) {
        const b = subs[i];
        if (mx >= b[0] && mx <= b[2] && my >= b[1] && my <= b[3]) {
          return true;
        }
      }
      return false;
    }
    const [minX, minY, maxX, maxY] = item.bbox;
    return mx >= minX && mx <= maxX && my >= minY && my <= maxY;
  }

  // Cached CSS theme colors & diagonal hatch CanvasPatterns
  let themeCache = null;
  let hatchPatterns = new Map();

  // Optional perf-lab toggles (no-op unless enabled via ?perf=1)
  const perfFlags = {
    noHatch: false,
    noDashed: false,
    noBgLines: false,
    noFeatures: false,
    forceAtlasRes: false,
  };

  // Finite pulse animations (stop RAF automatically when done -> 0% idle GPU)
  let lastReverseTargetId = null;
  let lastHintTargetId = null;
  let reverseAnim = null;
  let hintAnim = null;
  let wrongFlashAnim = null;

  // Viewport + zoom state (screen-space pixels on stationary canvas)
  let currentTransform = d3.zoomIdentity;
  let viewportFit = {
    w: MAP_WIDTH,
    h: MAP_HEIGHT,
    dpr: 1,
    fitScale: 1,
    offX: 0,
    offY: 0,
    ready: false,
  };
  let suppressZoomEvents = false;
  let pendingTransition = null;
  let transitionToken = 0;

  let rafId = 0;

  function isCoarsePointer() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
    );
  }

  function prefersReducedMotion() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function getPaletteOpts() {
    return { colorblindMode: state.colorblindMode, theme: state.theme };
  }

  function setAtlasAttr(res) {
    activeAtlasRes = res;
    canvas.setAttribute('data-atlas-res', res);
  }

  function buildHatchPattern(colors, isDark) {
    if (!ctx) return colors.color;
    try {
      const size = 28;
      const tile = document.createElement('canvas');
      tile.width = size;
      tile.height = size;
      const tctx = tile.getContext('2d');
      if (!tctx) return colors.color;

      tctx.globalAlpha = isDark ? 0.28 : 0.35;
      tctx.fillStyle = colors.color;
      tctx.fillRect(0, 0, size, size);

      tctx.globalAlpha = isDark ? 0.85 : 0.75;
      tctx.strokeStyle = colors.stroke || colors.color;
      tctx.lineWidth = 4.6;
      tctx.beginPath();
      tctx.moveTo(-4, 4);
      tctx.lineTo(4, -4);
      tctx.moveTo(-4, size + 4);
      tctx.lineTo(size + 4, -4);
      tctx.moveTo(size - 4, size + 4);
      tctx.lineTo(size + 4, size - 4);
      tctx.stroke();

      const pat = ctx.createPattern(tile, 'repeat');
      if (pat && typeof pat.setTransform === 'function' && typeof DOMMatrix === 'function') {
        pat.setTransform(new DOMMatrix().scale(10 / size));
      }
      return pat || colors.color;
    } catch (_) {
      return colors.color;
    }
  }

  function rebuildThemeCache() {
    const cs = getComputedStyle(document.documentElement);
    const read = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    themeCache = {
      oceanBg: read('--ocean-bg', '#d4e4f4'),
      waterBasemapFill: read('--water-basemap-fill', '#c3dff5'),
      waterBasemapStroke: read('--water-basemap-stroke', '#4c82a8'),
      waterBasemapRiver: read('--water-basemap-river', '#5b97bf'),
      landFill: read('--land-fill', '#f8f6f0'),
      coastStroke: read('--coast-stroke', '#64748b'),
      countryStroke: read('--country-stroke', '#94a3b8'),
      subBorderStroke: read('--sub-border-stroke', '#8a9bb0'),
      graticuleStroke: read('--graticule-stroke', '#94a3b8'),
      islandRingFill: read('--island-ring-fill', 'rgba(194, 65, 92, 0.08)'),
      islandRingStroke: read('--island-ring-stroke', 'rgba(194, 65, 92, 0.55)'),
      textStrong: read('--text-strong', '#0f172a'),
      solvedFill: read('--solved-fill', '#10b981'),
      solvedStroke: read('--solved-stroke', '#047857'),
      missedFill: read('--missed-fill', '#ef4444'),
      missedStroke: read('--missed-stroke', '#b91c1c'),
      skippedFill: read('--skipped-fill', '#f59e0b'),
      skippedStroke: read('--skipped-stroke', '#b45309'),
      fuchsia600: read('--fuchsia-600', '#c026d3'),
      fuchsia800: read('--fuchsia-800', '#86198f'),
      errorRed: read('--error-red', '#dc2626'),
      errorRedBright: read('--error-red-bright', '#f87171'),
      reverseFill: read('--reverse-fill', '#f59e0b'),
      reverseStroke: read('--reverse-stroke', '#9a3412'),
    };

    hatchPatterns = new Map();
    const isDark = state.theme === 'dark';
    const opts = getPaletteOpts();
    Object.values(currentPack.categories || {}).forEach((cat) => {
      if (cat.pattern !== 'hatch') return;
      const colors = getCategoryColors(currentPack, cat.id, null, opts);
      hatchPatterns.set(cat.id, buildHatchPattern(colors, isDark));
    });
  }

  function setActiveZoomPill(key) {
    if (typeof onActiveZoomChange === 'function') {
      onActiveZoomChange(key);
    }
  }

  function scheduleHighResUpgrade() {
    if (highResLoaded || highResPromise) return;
    clearTimeout(highResIdleTimer);
    highResIdleTimer = setTimeout(() => {
      highResIdleTimer = null;
      if (!isInteracting) {
        upgradeToHighResAtlas();
      }
    }, 150);
  }

  function computeViewportFit() {
    const w = canvas.clientWidth || stageEl?.clientWidth || MAP_WIDTH;
    const h = canvas.clientHeight || stageEl?.clientHeight || MAP_HEIGHT;
    const rawDpr = window.devicePixelRatio || 1;
    const dpr = isCoarsePointer() ? Math.min(2, rawDpr) : Math.min(2.5, rawDpr);
    const fitScale = Math.min(w / MAP_WIDTH, h / MAP_HEIGHT);
    const offX = (w - MAP_WIDTH * fitScale) / 2;
    const offY = (h - MAP_HEIGHT * fitScale) / 2;
    const ready = (canvas.clientWidth || stageEl?.clientWidth || 0) > 0 && (canvas.clientHeight || stageEl?.clientHeight || 0) > 0;
    return { w, h, dpr, fitScale, offX, offY, ready };
  }

  function screenToMap(sx, sy) {
    const { fitScale, offX, offY } = viewportFit;
    const tr = currentTransform;
    const mx = ((sx - tr.x) / tr.k - offX) / fitScale;
    const my = ((sy - tr.y) / tr.k - offY) / fitScale;
    return [mx, my];
  }

  function viewBoxToScreen(vx, vy, k) {
    const { fitScale, offX, offY } = viewportFit;
    const sx = vx * fitScale - offX * (k - 1);
    const sy = vy * fitScale - offY * (k - 1);
    return d3.zoomIdentity.translate(sx, sy).scale(k);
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

  function getFeatureFillStyle(f, vctx) {
    if (isReverseTarget(f)) return themeCache.reverseFill || vctx.status.reverseFill;
    if (isExamMissed(f)) return themeCache.missedFill || vctx.status.missedFill;
    if (vctx.isQuiz && state.foundIds.has(f.id)) return themeCache.solvedFill || vctx.status.foundFill;
    if (vctx.rules.uniformColor) {
      if (vctx.isDark) {
        return f.type === 'point' ? '#cbd5e1' : '#94a3b8';
      }
      return f.type === 'point' ? '#475569' : '#64748b';
    }
    const cat = currentPack.categories[f.cat];
    if (cat?.pattern === 'hatch' && !perfFlags.noHatch && hatchPatterns.has(cat.id)) {
      return hatchPatterns.get(cat.id);
    }
    return getCategoryColors(currentPack, f.cat, f.subcat, vctx.opts).color;
  }

  function getFeatureStrokeStyle(f, isHovered, vctx) {
    if (isReverseTarget(f)) {
      return f.type === 'point' ? (themeCache.reverseStroke || vctx.status.reverseStroke) : (themeCache.reverseStroke || vctx.status.reverseStroke);
    }
    if (isExamMissed(f)) {
      return f.type === 'point' ? '#ffffff' : (themeCache.missedStroke || vctx.status.missedStroke);
    }
    if (vctx.isQuiz && state.foundIds.has(f.id)) {
      return f.type === 'point' ? '#ffffff' : (themeCache.solvedStroke || vctx.status.foundStroke);
    }
    if (f.type === 'point') return '#ffffff';
    if (f.type === 'line') {
      if (isHovered) return vctx.isDark ? '#f8fafc' : '#0f172a';
      return vctx.rules.uniformColor
        ? vctx.isDark
          ? '#cbd5e1'
          : '#64748b'
        : getCategoryColors(currentPack, f.cat, f.subcat, vctx.opts).color;
    }
    if (isHovered) return vctx.isDark ? '#f8fafc' : '#1e293b';
    if (vctx.rules.uniformColor) return vctx.isDark ? '#cbd5e1' : '#334155';
    return getCategoryColors(currentPack, f.cat, f.subcat, vctx.opts).stroke;
  }

  function getFeatureStrokeOpacity(f, isHovered, vctx) {
    if (f.type === 'point') return 1;
    if (isReverseTarget(f)) return 1;
    if (f.type === 'line') {
      if (isHovered) return 1;
      return 0.48 + vctx.sliderT * 0.52;
    }
    if (isHovered) return 0.96;
    const baseOpacity = vctx.rules.uniformColor
      ? 0.68
      : (currentPack.categories[f.cat]?.strokeOpacity ?? 0.65);
    return vctx.isDark ? Math.max(0.82, baseOpacity) : baseOpacity;
  }

  function getFeatureFillOpacity(f, isHovered, vctx) {
    if (isReverseTarget(f)) {
      return f.type === 'point' ? 1 : 0.78;
    }
    if (isExamMissed(f)) {
      return f.type === 'point' ? 0.96 : isHovered ? 0.68 : 0.54;
    }
    if (f.type === 'point') {
      if (vctx.isQuiz && state.foundIds.has(f.id)) return 0.95;
      if (isHovered) return 1.0;
      return 0.54 + vctx.sliderT * 0.46;
    }
    if (vctx.isQuiz && state.foundIds.has(f.id)) return isHovered ? 0.68 : 0.52;

    const catScale = vctx.rules.uniformColor ? 1 : (currentPack.categories[f.cat]?.opacityScale ?? 1);
    let base = state.baseOpacity * catScale;
    if (isHovered) base += 0.18;
    return Math.min(0.92, Math.max(0.1, base));
  }

  function getAnimWave(anim, now) {
    if (!anim || prefersReducedMotion()) return null;
    const total = anim.durationMs * anim.iterations;
    const elapsed = now - anim.startMs;
    if (elapsed < 0 || elapsed >= total) return null;
    const phase = (elapsed % anim.durationMs) / anim.durationMs;
    return 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
  }

  function drawRegionalLakes(targetCtx, k, isDarkTheme) {
    if (!regionalLakesPath) return;
    targetCtx.setLineDash([]);
    targetCtx.globalAlpha = isDarkTheme ? 0.94 : 0.96;
    targetCtx.fillStyle = themeCache.waterBasemapFill;
    targetCtx.fill(regionalLakesPath);
    targetCtx.globalAlpha = isDarkTheme ? 0.92 : 0.95;
    targetCtx.strokeStyle = themeCache.waterBasemapStroke;
    targetCtx.lineWidth = Math.max(0.4, (focusCountryPath ? 1.15 : 0.7) / Math.pow(k, 0.7));
    targetCtx.stroke(regionalLakesPath);
  }

  function drawMicrostateDot(
    targetCtx,
    px,
    py,
    microScale,
    {
      fillStyle,
      fillAlpha,
      strokeStyle,
      sw,
      dash,
      groupAlpha,
      extraScale,
      allowDash,
      showRing,
      ringColor,
    }
  ) {
    targetCtx.save();
    targetCtx.translate(px, py);
    targetCtx.scale(microScale, microScale);

    if (showRing) {
      targetCtx.globalAlpha = 0.85 * groupAlpha;
      targetCtx.strokeStyle = ringColor;
      targetCtx.lineWidth = 0.95;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, 6.8, 0, Math.PI * 2);
      targetCtx.setLineDash(allowDash ? [2.0, 1.6] : []);
      targetCtx.stroke();
      if (allowDash) targetCtx.setLineDash([]);
    }

    if (extraScale !== 1) targetCtx.scale(extraScale, extraScale);

    targetCtx.beginPath();
    targetCtx.arc(0, 0, 3.4, 0, Math.PI * 2);
    targetCtx.globalAlpha = fillAlpha * groupAlpha;
    targetCtx.fillStyle = fillStyle;
    targetCtx.fill();
    targetCtx.globalAlpha = groupAlpha;
    targetCtx.strokeStyle = strokeStyle;
    targetCtx.lineWidth = sw;
    targetCtx.setLineDash(allowDash && dash ? dash : []);
    targetCtx.stroke();
    if (allowDash && dash) targetCtx.setLineDash([]);

    targetCtx.beginPath();
    targetCtx.arc(0, 0, 1.1, 0, Math.PI * 2);
    targetCtx.fillStyle = '#ffffff';
    targetCtx.fill();

    targetCtx.restore();
  }

  function renderSceneTo(targetCtx, p) {
    const {
      canvasW,
      canvasH,
      s,
      ox,
      oy,
      k,
      visMinX,
      visMinY,
      visMaxX,
      visMaxY,
      allowDash,
      useGestureLod,
      use50m,
      isDarkTheme,
      vctx,
      dimUnmatched,
      hintTargetId,
      revWave,
      hintWave,
      wrongWave,
      includeHover,
    } = p;

    // 1. Clear with ocean fill
    targetCtx.setTransform(1, 0, 0, 1, 0, 0);
    targetCtx.globalAlpha = 1;
    targetCtx.setLineDash([]);
    targetCtx.fillStyle = themeCache.oceanBg;
    targetCtx.fillRect(0, 0, canvasW, canvasH);

    // 2. Apply exact map-data -> device-pixel transform
    targetCtx.setTransform(s, 0, 0, s, ox, oy);
    targetCtx.lineJoin = 'bevel';
    targetCtx.lineCap = 'butt';

    // 3. Graticule
    if (!perfFlags.noBgLines) {
      targetCtx.strokeStyle = themeCache.graticuleStroke;
      targetCtx.lineWidth = 0.6;
      targetCtx.globalAlpha = 1;
      if (allowDash) targetCtx.setLineDash([2, 3]);
      targetCtx.stroke(graticulePath);
      if (allowDash) targetCtx.setLineDash([]);
    }

    // 4. Land + coastline stroke
    const baseLandPath = use50m && land50Path ? land50Path : land110Path;
    const baseBordersPath = use50m && borders50Path ? borders50Path : borders110Path;
    const hasRegional10m = Boolean(regionalLandPath);

    if (focusCountryPath) {
      const activeLand = regionalLandPath || baseLandPath;
      const activeBorders = regionalBordersPath || baseBordersPath;
      if (activeLand) {
        targetCtx.globalAlpha = 0.52;
        targetCtx.fillStyle = themeCache.landFill;
        targetCtx.fill(activeLand);
        targetCtx.strokeStyle = themeCache.coastStroke;
        targetCtx.lineWidth = Math.max(0.06, 0.55 / k);
        targetCtx.stroke(activeLand);
      }

      // 5a. Neighbor country borders (soft context)
      if (bordersVisible && !perfFlags.noBgLines && activeBorders) {
        targetCtx.globalAlpha = 0.42;
        targetCtx.strokeStyle = themeCache.countryStroke;
        targetCtx.lineWidth = Math.max(0.05, 0.5 / k);
        targetCtx.stroke(activeBorders);
      }

      // 5b. Highlighted focus country silhouette, internal county borders, & crisp national border
      targetCtx.globalAlpha = 1;
      targetCtx.fillStyle = themeCache.landFill;
      targetCtx.fill(focusCountryPath);

      if (
        currentPack?.hasSubBorders &&
        subBordersVisible &&
        !perfFlags.noBgLines &&
        regionalSubBordersPath
      ) {
        targetCtx.globalAlpha = isDarkTheme ? 0.56 : 0.66;
        targetCtx.strokeStyle = themeCache.subBorderStroke;
        targetCtx.lineWidth = Math.max(0.35, 0.85 / Math.pow(k, 0.7));
        if (allowDash) {
          const dScale = 1 / Math.pow(k, 0.7);
          targetCtx.setLineDash([3.2 * dScale, 2.4 * dScale]);
        }
        targetCtx.stroke(regionalSubBordersPath);
        if (allowDash) targetCtx.setLineDash([]);
      }

      targetCtx.globalAlpha = 1;
      targetCtx.strokeStyle = themeCache.coastStroke;
      targetCtx.lineWidth = Math.max(0.45, 1.35 / Math.pow(k, 0.7));
      targetCtx.stroke(focusCountryPath);
    } else {
      if (baseLandPath) {
        targetCtx.globalAlpha = 1;
        targetCtx.fillStyle = themeCache.landFill;
        targetCtx.fill(baseLandPath);
        targetCtx.strokeStyle = themeCache.coastStroke;
        targetCtx.lineWidth = Math.max(0.06, 0.65 / k);
        targetCtx.stroke(baseLandPath);
      }

      if (hasRegional10m) {
        targetCtx.globalAlpha = 1;
        targetCtx.fillStyle = themeCache.landFill;
        targetCtx.fill(regionalLandPath);
        targetCtx.strokeStyle = themeCache.coastStroke;
        targetCtx.lineWidth = Math.max(0.05, 0.55 / k);
        targetCtx.stroke(regionalLandPath);
      }

      // 5. Country borders
      if (bordersVisible && !perfFlags.noBgLines) {
        if (baseBordersPath && !hasRegional10m) {
          targetCtx.globalAlpha = 0.64;
          targetCtx.strokeStyle = themeCache.countryStroke;
          targetCtx.lineWidth = Math.max(0.05, 0.48 / k);
          targetCtx.stroke(baseBordersPath);
        } else if (hasRegional10m) {
          if (baseBordersPath) {
            targetCtx.globalAlpha = 0.45;
            targetCtx.strokeStyle = themeCache.countryStroke;
            targetCtx.lineWidth = Math.max(0.05, 0.45 / k);
            targetCtx.stroke(baseBordersPath);
          }
          if (regionalBordersPath) {
            targetCtx.globalAlpha = 0.72;
            targetCtx.strokeStyle = themeCache.countryStroke;
            targetCtx.lineWidth = Math.max(0.05, 0.48 / k);
            targetCtx.stroke(regionalBordersPath);
          }
        }
      }
    }

    // 5c. High-resolution regional basemap hydrography (rivers beneath interactive features)
    if (!perfFlags.noBgLines && regionalRiversPath) {
      targetCtx.globalAlpha = isDarkTheme ? 0.54 : 0.66;
      targetCtx.strokeStyle = themeCache.waterBasemapRiver;
      targetCtx.lineWidth = Math.max(0.35, (focusCountryPath ? 1.05 : 0.7) / Math.pow(k, 0.65));
      targetCtx.stroke(regionalRiversPath);
    }

    // 6. Feature layers
    let lakesDrawn = false;
    if (!perfFlags.noFeatures && featureLayers.length > 0) {
      const { rules, isQuiz } = vctx;
      const regionW = Math.max(0.45, 1.25 / Math.pow(k, 0.65));
      const lineW = Math.max(0.75, 2.6 / Math.pow(k, 0.68));
      const invScale = 1 / Math.pow(k, 0.72);
      const microScale = 1 / Math.pow(k, 0.78);
      const allowHoverScale = !isCoarsePointer();
      const useLodPolys = (useGestureLod || !use50m) && !currentPack.regionalBasemap;
      const useBatchedPolys = supportsAddPath;

      if (useBatchedPolys) {
        ensureLayerBatches(vctx, dimUnmatched, hintTargetId, p.reverseTargetId);
      }

      for (let li = 0; li < featureLayers.length; li++) {
        const layer = featureLayers[li];

        if (
          !lakesDrawn &&
          !perfFlags.noBgLines &&
          regionalLakesPath &&
          (layer.catId === 'to-hu' ||
            layer.catId === 'to' ||
            layer.catId === 'folyo' ||
            (layer.polygons.length === 0 && (layer.lines.length > 0 || layer.points.length > 0)))
        ) {
          drawRegionalLakes(targetCtx, k, isDarkTheme);
          lakesDrawn = true;
        }

        // --- Polygons ---
        let polys = layer.polygons;
        if (useBatchedPolys && layer.polygons.length > 0) {
          const bb = layer.batchBbox;
          const batchVisible =
            !bb || (bb[2] >= visMinX && bb[0] <= visMaxX && bb[3] >= visMinY && bb[1] <= visMaxY);
          if (batchVisible && layer.batchPath && layer.defaultSampleFeature) {
            const sample = layer.defaultSampleFeature;
            const bp = useLodPolys && layer.batchLodPath ? layer.batchLodPath : layer.batchPath;
            targetCtx.globalAlpha = getFeatureFillOpacity(sample, false, vctx);
            targetCtx.fillStyle = getFeatureFillStyle(sample, vctx);
            targetCtx.fill(bp);

            targetCtx.globalAlpha = getFeatureStrokeOpacity(sample, false, vctx);
            targetCtx.strokeStyle = getFeatureStrokeStyle(sample, false, vctx);
            targetCtx.lineWidth = regionW;
            targetCtx.setLineDash([]);
            targetCtx.stroke(bp);
          }

          if (includeHover && state.hoveredId !== null) {
            const hoveredDefault = layer.polygons.find(
              (item) =>
                item.feature.id === state.hoveredId &&
                (!dimUnmatched || matchesFilter(state, item.feature)) &&
                !layer.specialPolygons.includes(item)
            );
            if (hoveredDefault) {
              const hp =
                useLodPolys && hoveredDefault.lodPath ? hoveredDefault.lodPath : hoveredDefault.path;
              targetCtx.globalAlpha = 0.22;
              targetCtx.fillStyle = getFeatureFillStyle(hoveredDefault.feature, vctx);
              targetCtx.fill(hp);
              targetCtx.globalAlpha = 0.96;
              targetCtx.strokeStyle = isDarkTheme ? '#f8fafc' : '#1e293b';
              targetCtx.lineWidth = regionW * 1.15;
              targetCtx.setLineDash([]);
              targetCtx.stroke(hp);
            }
          }

          polys = layer.specialPolygons || [];
        }

        for (let i = 0; i < polys.length; i++) {
          const item = polys[i];
          if (!itemIntersectsViewport(item, visMinX, visMinY, visMaxX, visMaxY)) continue;

          const f = item.feature;
          if (dimUnmatched && !matchesFilter(state, f)) continue;
          const isRev = isReverseTarget(f);
          const isFound = isQuiz && state.foundIds.has(f.id) && !isRev;
          const isMissed = isExamMissed(f);
          const isSkipped = isRoundSkipped(f);
          const isHint = hintTargetId === f.id;
          const isStudySel = state.mode === 'study' && state.selectedStudyId === f.id;
          const isHovered = includeHover && state.hoveredId === f.id;
          const isWrong = wrongWave !== null && wrongFlashAnim?.id === f.id;

          let groupAlpha = 1;
          if (isRev && revWave !== null && reverseAnim?.id === f.id) {
            groupAlpha *= 1 - 0.58 * revWave;
          } else if (isHint && hintWave !== null && hintAnim?.id === f.id) {
            groupAlpha *= 1 - 0.58 * hintWave;
          }

          let fillStyle = getFeatureFillStyle(f, vctx);
          let fillAlpha = getFeatureFillOpacity(f, isHovered, vctx);
          let strokeStyle = getFeatureStrokeStyle(f, isHovered, vctx);
          let strokeAlpha = getFeatureStrokeOpacity(f, isHovered, vctx);
          let sw = regionW;
          let dash =
            !rules.uniformColor && f.subcat && currentPack.subcategories?.[f.subcat]?.dashed
              ? [3.5, 2]
              : null;

          if (isSkipped) {
            fillStyle = themeCache.skippedFill;
            strokeStyle = themeCache.skippedStroke;
            fillAlpha = 0.45;
            strokeAlpha = 0.92;
            dash = [5, 3];
          }
          if (isMissed) {
            fillStyle = themeCache.missedFill;
            strokeStyle = themeCache.missedStroke;
            fillAlpha = 0.5;
            strokeAlpha = 0.95;
          }
          if (isFound) {
            fillStyle = themeCache.solvedFill;
            strokeStyle = themeCache.solvedStroke;
            fillAlpha = 0.48;
            strokeAlpha = 0.95;
          }
          if (isStudySel) {
            strokeStyle = themeCache.textStrong;
            strokeAlpha = 0.95;
            sw = regionW * 1.75;
          }
          if (isHint) {
            fillStyle = themeCache.fuchsia600;
            strokeStyle = themeCache.fuchsia800;
            fillAlpha = 0.62;
            strokeAlpha = 1;
            sw = regionW * 1.75;
          }
          if (isRev) {
            fillStyle = themeCache.reverseFill;
            strokeStyle = themeCache.reverseStroke;
            fillAlpha = 0.78;
            strokeAlpha = 1;
            sw = regionW * 1.85;
          }
          if (isWrong) {
            strokeStyle = wrongWave > 0.5 ? themeCache.errorRedBright : themeCache.errorRed;
            strokeAlpha = 1;
            sw = regionW * 1.65;
            if (wrongWave > 0.25) {
              fillStyle = themeCache.errorRedBright;
              fillAlpha = Math.max(fillAlpha, 0.55 * wrongWave);
            }
          }

          const polyPath = useLodPolys && item.lodPath ? item.lodPath : item.path;
          targetCtx.globalAlpha = fillAlpha * groupAlpha;
          targetCtx.fillStyle = fillStyle;
          targetCtx.fill(polyPath);

          targetCtx.globalAlpha = strokeAlpha * groupAlpha;
          targetCtx.strokeStyle = strokeStyle;
          targetCtx.lineWidth = sw;
          targetCtx.setLineDash(allowDash && dash ? dash : []);
          targetCtx.stroke(polyPath);
          if (allowDash && dash) targetCtx.setLineDash([]);
        }

        // --- Lines (Rivers / Straits) ---
        const lines = layer.lines;
        if (lines.length > 0) {
          targetCtx.lineJoin = 'round';
          targetCtx.lineCap = 'round';
        }
        for (let i = 0; i < lines.length; i++) {
          const item = lines[i];
          const [minX, minY, maxX, maxY] = item.bbox;
          if (maxX < visMinX || minX > visMaxX || maxY < visMinY || minY > visMaxY) continue;

          const f = item.feature;
          if (dimUnmatched && !matchesFilter(state, f)) continue;
          const isRev = isReverseTarget(f);
          const isFound = isQuiz && state.foundIds.has(f.id) && !isRev;
          const isMissed = isExamMissed(f);
          const isSkipped = isRoundSkipped(f);
          const isHint = hintTargetId === f.id;
          const isStudySel = state.mode === 'study' && state.selectedStudyId === f.id;
          const isHovered = includeHover && state.hoveredId === f.id;
          const isWrong = wrongWave !== null && wrongFlashAnim?.id === f.id;

          let groupAlpha = 1;
          if (isRev && revWave !== null && reverseAnim?.id === f.id) {
            groupAlpha *= 1 - 0.58 * revWave;
          } else if (isHint && hintWave !== null && hintAnim?.id === f.id) {
            groupAlpha *= 1 - 0.58 * hintWave;
          }

          let strokeStyle = getFeatureStrokeStyle(f, isHovered, vctx);
          let strokeAlpha =
            isRev || isFound || isMissed || isSkipped
              ? 0.98
              : getFeatureStrokeOpacity(f, isHovered, vctx);
          let sw = isHovered ? lineW * 1.25 : lineW;
          let dash = null;

          if (isSkipped) {
            strokeStyle = themeCache.skippedFill;
            strokeAlpha = 0.92;
            dash = [5, 3];
          }
          if (isMissed) {
            strokeStyle = themeCache.missedFill;
            strokeAlpha = 0.96;
          }
          if (isFound) {
            strokeStyle = themeCache.solvedFill;
            strokeAlpha = 0.96;
          }
          if (isStudySel) {
            strokeStyle = themeCache.textStrong;
            strokeAlpha = 1;
            sw = lineW * 1.45;
          }
          if (isHint) {
            strokeStyle = themeCache.fuchsia600;
            strokeAlpha = 1;
            sw = lineW * 1.6;
          }
          if (isRev) {
            strokeStyle = themeCache.reverseFill;
            strokeAlpha = 1;
            sw = lineW * 1.65;
          }
          if (isWrong) {
            strokeStyle = wrongWave > 0.5 ? themeCache.errorRedBright : themeCache.errorRed;
            strokeAlpha = 1 - 0.65 * wrongWave;
            sw = lineW * 1.4;
          }

          targetCtx.globalAlpha = strokeAlpha * groupAlpha;
          targetCtx.strokeStyle = strokeStyle;
          targetCtx.lineWidth = sw;
          targetCtx.setLineDash(allowDash && dash ? dash : []);
          targetCtx.stroke(item.path);
          if (allowDash && dash) targetCtx.setLineDash([]);
        }
        if (lines.length > 0) {
          targetCtx.lineJoin = 'bevel';
          targetCtx.lineCap = 'butt';
        }

        // --- Point Markers (Volcanoes / Circles) ---
        const pts = layer.points;
        const markerMargin = 16 * invScale;
        for (let i = 0; i < pts.length; i++) {
          const item = pts[i];
          if (
            item.px + markerMargin < visMinX ||
            item.px - markerMargin > visMaxX ||
            item.py + markerMargin < visMinY ||
            item.py - markerMargin > visMaxY
          ) {
            continue;
          }

          const f = item.feature;
          if (dimUnmatched && !matchesFilter(state, f)) continue;
          const isRev = isReverseTarget(f);
          const isFound = isQuiz && state.foundIds.has(f.id) && !isRev;
          const isMissed = isExamMissed(f);
          const isSkipped = isRoundSkipped(f);
          const isHint = hintTargetId === f.id;
          const isStudySel = state.mode === 'study' && state.selectedStudyId === f.id;
          const isHovered = includeHover && state.hoveredId === f.id;
          const isWrong = wrongWave !== null && wrongFlashAnim?.id === f.id;

          let groupAlpha = 1;
          let extraScale = isHovered && allowHoverScale ? 1.18 : 1;
          if (isRev && revWave !== null && reverseAnim?.id === f.id) {
            extraScale *= 1 + 0.22 * revWave;
            groupAlpha *= 1 - 0.22 * revWave;
          } else if (isHint && hintWave !== null && hintAnim?.id === f.id) {
            groupAlpha *= 1 - 0.58 * hintWave;
          }

          let fillStyle = getFeatureFillStyle(f, vctx);
          let fillAlpha = isRev ? 1 : isFound ? 0.95 : getFeatureFillOpacity(f, isHovered, vctx);
          let strokeStyle = isHint ? themeCache.fuchsia800 : '#ffffff';
          let sw = item.markerShape === 'circle' ? 1.8 : 1.7;
          let dash = null;

          if (isSkipped) {
            fillStyle = themeCache.skippedFill;
            strokeStyle = '#ffffff';
            fillAlpha = 0.92;
            dash = [2.5, 1.5];
          }
          if (isMissed) {
            fillStyle = themeCache.missedFill;
            strokeStyle = '#ffffff';
            fillAlpha = 0.96;
          }
          if (isFound) {
            fillStyle = themeCache.solvedFill;
            strokeStyle = '#ffffff';
            fillAlpha = 0.95;
          }
          if (isStudySel) {
            strokeStyle = themeCache.textStrong;
            sw = 2.4;
          }
          if (isHint) {
            fillStyle = themeCache.fuchsia600;
            strokeStyle = themeCache.fuchsia800;
            fillAlpha = 0.96;
            sw = 2.2;
          }
          if (isRev) {
            fillStyle = themeCache.reverseFill;
            strokeStyle = themeCache.reverseStroke;
            fillAlpha = 1;
            sw = 2.4;
          }
          if (isWrong) {
            strokeStyle = wrongWave > 0.5 ? themeCache.errorRedBright : themeCache.errorRed;
            fillStyle = wrongWave > 0.35 ? themeCache.errorRedBright : fillStyle;
            sw = 2.4;
          }

          const ms = invScale;
          targetCtx.save();
          targetCtx.translate(item.px, item.py);
          targetCtx.scale(ms, ms);

          if (item.islandRing) {
            targetCtx.globalAlpha = groupAlpha;
            targetCtx.fillStyle = themeCache.islandRingFill;
            targetCtx.strokeStyle = themeCache.islandRingStroke;
            targetCtx.lineWidth = 0.9;
            targetCtx.beginPath();
            targetCtx.arc(0, 0, 10.5, 0, Math.PI * 2);
            targetCtx.fill();
            targetCtx.setLineDash(allowDash ? [2.2, 1.8] : []);
            targetCtx.stroke();
            if (allowDash) targetCtx.setLineDash([]);
          }

          if (extraScale !== 1) targetCtx.scale(extraScale, extraScale);

          if (item.markerShape === 'circle') {
            targetCtx.beginPath();
            targetCtx.arc(0, 0, 6.2, 0, Math.PI * 2);
            targetCtx.globalAlpha = fillAlpha * groupAlpha;
            targetCtx.fillStyle = fillStyle;
            targetCtx.fill();
            targetCtx.globalAlpha = groupAlpha;
            targetCtx.strokeStyle = strokeStyle;
            targetCtx.lineWidth = sw;
            targetCtx.setLineDash(allowDash && dash ? dash : []);
            targetCtx.stroke();
            if (allowDash && dash) targetCtx.setLineDash([]);

            targetCtx.beginPath();
            targetCtx.arc(0, 0, 2.0, 0, Math.PI * 2);
            targetCtx.fillStyle = '#ffffff';
            targetCtx.fill();
          } else {
            targetCtx.beginPath();
            targetCtx.moveTo(0, -8);
            targetCtx.lineTo(7.5, 5.6);
            targetCtx.lineTo(-7.5, 5.6);
            targetCtx.closePath();
            targetCtx.globalAlpha = fillAlpha * groupAlpha;
            targetCtx.fillStyle = fillStyle;
            targetCtx.fill();
            targetCtx.globalAlpha = groupAlpha;
            targetCtx.strokeStyle = strokeStyle;
            targetCtx.lineWidth = sw;
            targetCtx.setLineDash(allowDash && dash ? dash : []);
            targetCtx.stroke();
            if (allowDash && dash) targetCtx.setLineDash([]);

            targetCtx.beginPath();
            targetCtx.arc(0, 1.6, 1.5, 0, Math.PI * 2);
            targetCtx.fillStyle = '#0f172a';
            targetCtx.fill();
          }

          targetCtx.restore();
        }
      }

      if (!lakesDrawn && !perfFlags.noBgLines && regionalLakesPath) {
        drawRegionalLakes(targetCtx, k, isDarkTheme);
        lakesDrawn = true;
      }

      // --- Microstate Markers (always painted on top of all country polygons) ---
      const microMargin = 12 * microScale;
      for (let li = 0; li < featureLayers.length; li++) {
        const polys = featureLayers[li].polygons;
        for (let i = 0; i < polys.length; i++) {
          const item = polys[i];
          if (!item.microstateCenter) continue;
          const [px, py] = item.microstateCenter;
          if (
            px + microMargin < visMinX ||
            px - microMargin > visMaxX ||
            py + microMargin < visMinY ||
            py - microMargin > visMaxY
          ) {
            continue;
          }

          const f = item.feature;
          if (dimUnmatched && !matchesFilter(state, f)) continue;
          const isRev = isReverseTarget(f);
          const isFound = isQuiz && state.foundIds.has(f.id) && !isRev;
          const isMissed = isExamMissed(f);
          const isSkipped = isRoundSkipped(f);
          const isHint = hintTargetId === f.id;
          const isStudySel = state.mode === 'study' && state.selectedStudyId === f.id;
          const isHovered = includeHover && state.hoveredId === f.id;
          const isWrong = wrongWave !== null && wrongFlashAnim?.id === f.id;

          let groupAlpha = 1;
          let extraScale = isHovered && allowHoverScale ? 1.2 : 1;
          if (isRev && revWave !== null && reverseAnim?.id === f.id) {
            extraScale *= 1 + 0.22 * revWave;
            groupAlpha *= 1 - 0.22 * revWave;
          } else if (isHint && hintWave !== null && hintAnim?.id === f.id) {
            groupAlpha *= 1 - 0.58 * hintWave;
          }

          let fillStyle = getFeatureFillStyle(f, vctx);
          let fillAlpha = isRev
            ? 1
            : isFound
              ? 0.95
              : Math.min(0.95, getFeatureFillOpacity(f, isHovered, vctx) + 0.28);
          let strokeStyle = isHint ? themeCache.fuchsia800 : '#ffffff';
          let sw = 1.35;
          let dash = null;

          if (isSkipped) {
            fillStyle = themeCache.skippedFill;
            strokeStyle = '#ffffff';
            fillAlpha = 0.92;
            dash = [2.5, 1.5];
          }
          if (isMissed) {
            fillStyle = themeCache.missedFill;
            strokeStyle = '#ffffff';
            fillAlpha = 0.96;
          }
          if (isFound) {
            fillStyle = themeCache.solvedFill;
            strokeStyle = '#ffffff';
            fillAlpha = 0.95;
          }
          if (isStudySel) {
            strokeStyle = themeCache.textStrong;
            sw = 2.0;
          }
          if (isHint) {
            fillStyle = themeCache.fuchsia600;
            strokeStyle = themeCache.fuchsia800;
            fillAlpha = 0.96;
            sw = 1.9;
          }
          if (isRev) {
            fillStyle = themeCache.reverseFill;
            strokeStyle = themeCache.reverseStroke;
            fillAlpha = 1;
            sw = 2.1;
          }
          if (isWrong) {
            strokeStyle = wrongWave > 0.5 ? themeCache.errorRedBright : themeCache.errorRed;
            fillStyle = wrongWave > 0.35 ? themeCache.errorRedBright : fillStyle;
            sw = 2.0;
          }

          drawMicrostateDot(targetCtx, px, py, microScale, {
            fillStyle,
            fillAlpha,
            strokeStyle,
            sw,
            dash,
            groupAlpha,
            extraScale,
            allowDash,
            showRing: isHovered || isHint || isRev || isStudySel,
            ringColor: isRev
              ? themeCache.reverseStroke
              : isHint
                ? themeCache.fuchsia600
                : themeCache.islandRingStroke,
          });
        }
      }
    }

    if (!lakesDrawn && !perfFlags.noBgLines && regionalLakesPath) {
      drawRegionalLakes(targetCtx, k, isDarkTheme);
    }

    targetCtx.globalAlpha = 1;
    targetCtx.setLineDash([]);
  }

  function drawHoveredOverlay(targetCtx, p) {
    const hoveredId = state.hoveredId;
    if (!hoveredId || perfFlags.noFeatures || featureLayers.length === 0) return;

    const { s, ox, oy, k, allowDash, isDarkTheme, vctx, dimUnmatched, hintTargetId } = p;
    const { isQuiz } = vctx;
    const regionW = Math.max(0.45, 1.25 / Math.pow(k, 0.65));
    const lineW = Math.max(0.75, 2.6 / Math.pow(k, 0.68));
    const invScale = 1 / Math.pow(k, 0.72);
    const microScale = 1 / Math.pow(k, 0.78);
    const allowHoverScale = !isCoarsePointer();

    targetCtx.setTransform(s, 0, 0, s, ox, oy);
    targetCtx.lineJoin = 'round';
    targetCtx.lineCap = 'round';

    for (let li = 0; li < featureLayers.length; li++) {
      const layer = featureLayers[li];

      for (let i = 0; i < layer.polygons.length; i++) {
        const item = layer.polygons[i];
        const f = item.feature;
        if (f.id !== hoveredId) continue;
        if (dimUnmatched && !matchesFilter(state, f)) return;

        const isRev = isReverseTarget(f);
        const isFound = isQuiz && state.foundIds.has(f.id) && !isRev;
        const isMissed = isExamMissed(f);
        const isSkipped = isRoundSkipped(f);
        const isHint = hintTargetId === f.id;
        const isStudySel = state.mode === 'study' && state.selectedStudyId === f.id;

        let fillStyle = getFeatureFillStyle(f, vctx);
        let strokeStyle = isDarkTheme ? '#f8fafc' : '#1e293b';
        let sw = isStudySel ? regionW * 1.75 : regionW * 1.15;

        if (isSkipped) fillStyle = themeCache.skippedFill;
        if (isMissed) fillStyle = themeCache.missedFill;
        if (isFound) fillStyle = themeCache.solvedFill;
        if (isHint) {
          fillStyle = themeCache.fuchsia600;
          strokeStyle = themeCache.fuchsia800;
          sw = regionW * 1.75;
        }
        if (isRev) {
          fillStyle = themeCache.reverseFill;
          strokeStyle = themeCache.reverseStroke;
          sw = regionW * 1.85;
        }

        targetCtx.globalAlpha = 0.22;
        targetCtx.fillStyle = fillStyle;
        targetCtx.fill(item.path);

        targetCtx.globalAlpha = 0.96;
        targetCtx.strokeStyle = strokeStyle;
        targetCtx.lineWidth = sw;
        targetCtx.setLineDash([]);
        targetCtx.stroke(item.path);

        if (
          !perfFlags.noBgLines &&
          regionalLakesPath &&
          f.cat !== 'to-hu' &&
          f.cat !== 'to'
        ) {
          drawRegionalLakes(targetCtx, k, isDarkTheme);
        }

        if (item.microstateCenter) {
          const [px, py] = item.microstateCenter;
          drawMicrostateDot(targetCtx, px, py, microScale, {
            fillStyle,
            fillAlpha: isRev ? 1 : 0.96,
            strokeStyle: isStudySel ? themeCache.textStrong : isHint ? themeCache.fuchsia800 : '#ffffff',
            sw: isStudySel ? 2.0 : 1.5,
            dash: null,
            groupAlpha: 1,
            extraScale: allowHoverScale ? 1.2 : 1,
            allowDash,
            showRing: true,
            ringColor: isRev
              ? themeCache.reverseStroke
              : isHint
                ? themeCache.fuchsia600
                : themeCache.islandRingStroke,
          });
        }
        targetCtx.globalAlpha = 1;
        return;
      }

      for (let i = 0; i < layer.lines.length; i++) {
        const item = layer.lines[i];
        const f = item.feature;
        if (f.id !== hoveredId) continue;
        if (dimUnmatched && !matchesFilter(state, f)) return;

        targetCtx.globalAlpha = 0.98;
        targetCtx.strokeStyle = getFeatureStrokeStyle(f, true, vctx);
        targetCtx.lineWidth = lineW * 1.25;
        targetCtx.setLineDash([]);
        targetCtx.stroke(item.path);
        targetCtx.globalAlpha = 1;
        return;
      }

      for (let i = 0; i < layer.points.length; i++) {
        const item = layer.points[i];
        const f = item.feature;
        if (f.id !== hoveredId) continue;
        if (dimUnmatched && !matchesFilter(state, f)) return;

        const isRev = isReverseTarget(f);
        const isFound = isQuiz && state.foundIds.has(f.id) && !isRev;
        const isMissed = isExamMissed(f);
        const isSkipped = isRoundSkipped(f);
        const isHint = hintTargetId === f.id;
        const isStudySel = state.mode === 'study' && state.selectedStudyId === f.id;

        let fillStyle = getFeatureFillStyle(f, vctx);
        let strokeStyle = isHint ? themeCache.fuchsia800 : '#ffffff';
        let sw = item.markerShape === 'circle' ? 1.8 : 1.7;
        if (isSkipped) fillStyle = themeCache.skippedFill;
        if (isMissed) fillStyle = themeCache.missedFill;
        if (isFound) fillStyle = themeCache.solvedFill;
        if (isStudySel) {
          strokeStyle = themeCache.textStrong;
          sw = 2.4;
        }
        if (isHint) {
          fillStyle = themeCache.fuchsia600;
          strokeStyle = themeCache.fuchsia800;
          sw = 2.2;
        }
        if (isRev) {
          fillStyle = themeCache.reverseFill;
          strokeStyle = themeCache.reverseStroke;
          sw = 2.4;
        }

        targetCtx.save();
        targetCtx.translate(item.px, item.py);
        targetCtx.scale(invScale * (allowHoverScale ? 1.18 : 1), invScale * (allowHoverScale ? 1.18 : 1));
        if (item.markerShape === 'circle') {
          targetCtx.beginPath();
          targetCtx.arc(0, 0, 6.2, 0, Math.PI * 2);
          targetCtx.globalAlpha = 1;
          targetCtx.fillStyle = fillStyle;
          targetCtx.fill();
          targetCtx.strokeStyle = strokeStyle;
          targetCtx.lineWidth = sw;
          targetCtx.stroke();
          targetCtx.beginPath();
          targetCtx.arc(0, 0, 2.0, 0, Math.PI * 2);
          targetCtx.fillStyle = '#ffffff';
          targetCtx.fill();
        } else {
          targetCtx.beginPath();
          targetCtx.moveTo(0, -8);
          targetCtx.lineTo(7.5, 5.6);
          targetCtx.lineTo(-7.5, 5.6);
          targetCtx.closePath();
          targetCtx.globalAlpha = 1;
          targetCtx.fillStyle = fillStyle;
          targetCtx.fill();
          targetCtx.strokeStyle = strokeStyle;
          targetCtx.lineWidth = sw;
          targetCtx.stroke();
          targetCtx.beginPath();
          targetCtx.arc(0, 1.6, 1.5, 0, Math.PI * 2);
          targetCtx.fillStyle = '#0f172a';
          targetCtx.fill();
        }
        targetCtx.restore();
        targetCtx.globalAlpha = 1;
        return;
      }
    }
  }

  function drawFrame(now = performance.now()) {
    rafId = 0;
    if (isInteracting && !perfSampleReported) {
      const frameTs = typeof now === 'number' ? now : performance.now();
      if (lastGestureFrameTs > 0) {
        const dt = frameTs - lastGestureFrameTs;
        if (dt > 0 && dt <= 250) {
          gestureSampleFrames += 1;
          gestureTotalDeltaMs += dt;
          if (dt > 33.4) gestureSlowFrames += 1;
        }
      }
      lastGestureFrameTs = frameTs;
    }
    if (!ctx) return;
    if (!themeCache) rebuildThemeCache();
    if (!viewportFit.ready) {
      const fit = computeViewportFit();
      if (fit.ready) {
        viewportFit = fit;
        const targetW = Math.max(1, Math.round(fit.w * fit.dpr));
        const targetH = Math.max(1, Math.round(fit.h * fit.dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          sceneCacheValid = false;
        }
      }
    }

    const { w, h, dpr, fitScale, offX, offY } = viewportFit;
    const tr = currentTransform;
    const k = tr.k;
    const s = k * fitScale * dpr;
    const ox = (tr.x + k * offX) * dpr;
    const oy = (tr.y + k * offY) * dpr;

    const pad = 28 / Math.max(1, k);
    const visMinX = ((0 - tr.x) / k - offX) / fitScale - pad;
    const visMaxX = ((w - tr.x) / k - offX) / fitScale + pad;
    const visMinY = ((0 - tr.y) / k - offY) / fitScale - pad;
    const visMaxY = ((h - tr.y) / k - offY) / fitScale + pad;

    const allowDash = !perfFlags.noDashed && !isInteracting;
    const useGestureLod =
      isInteracting &&
      k < 8.0 &&
      !perfFlags.forceAtlasRes &&
      !currentPack.regionalBasemap &&
      Boolean(land110Path);
    const use50m =
      !useGestureLod &&
      (activeAtlasRes === '50m' || activeAtlasRes === '10m') &&
      Boolean(land50Path);
    const isDarkTheme = state.theme === 'dark';

    const vctx = buildVisualCtx();
    const { rules, isQuiz, reverseActive } = vctx;
    const dimUnmatched = state.focusMode && isSubsetFilterActive(state);
    const hintTargetId =
      isQuiz && !reverseActive && rules.allowHint && state.hintActive && state.currentTarget
        ? state.currentTarget.id
        : null;
    const reverseTargetId =
      isQuiz && reverseActive && state.currentTarget ? state.currentTarget.id : null;

    const revWave = !isInteracting ? getAnimWave(reverseAnim, now) : null;
    const hintWave = !isInteracting ? getAnimWave(hintAnim, now) : null;
    const wrongWave = !isInteracting ? getAnimWave(wrongFlashAnim, now) : null;
    const hasRunningAnim = revWave !== null || hintWave !== null || wrongWave !== null;

    if (!hasRunningAnim && !isInteracting) {
      if (reverseAnim && now - reverseAnim.startMs >= reverseAnim.durationMs * reverseAnim.iterations) {
        reverseAnim = null;
      }
      if (hintAnim && now - hintAnim.startMs >= hintAnim.durationMs * hintAnim.iterations) {
        hintAnim = null;
      }
      if (wrongFlashAnim && now - wrongFlashAnim.startMs >= wrongFlashAnim.durationMs * wrongFlashAnim.iterations) {
        wrongFlashAnim = null;
      }
    }

    const params = {
      canvasW: canvas.width,
      canvasH: canvas.height,
      s,
      ox,
      oy,
      k,
      visMinX,
      visMinY,
      visMaxX,
      visMaxY,
      allowDash,
      useGestureLod,
      use50m,
      isDarkTheme,
      vctx,
      dimUnmatched,
      hintTargetId,
      reverseTargetId,
      revWave,
      hintWave,
      wrongWave,
      includeHover: !isInteracting,
    };

    const currentCameraKey = `${canvas.width}x${canvas.height}|${tr.k.toFixed(4)},${tr.x.toFixed(2)},${tr.y.toFixed(2)}`;
    const cameraStationary = lastCameraKey === currentCameraKey;
    lastCameraKey = currentCameraKey;

    if (!cameraStationary) {
      sceneCacheValid = false;
    }

    if (!isInteracting && !hasRunningAnim && cameraStationary && typeof document !== 'undefined') {
      const nextKey = `${currentCameraKey}|${activeAtlasRes}|${use50m ? 1 : 0}|${bordersVisible ? 1 : 0}|${subBordersVisible ? 1 : 0}|${state.theme}|${state.colorblindMode ? 1 : 0}|${state.baseOpacity}|${state.mode}|${state.questionType}|${state.selectedLevel}|${state.selectedCat}|${state.selectedSubcat}|${state.selectedContinent}|${state.focusMode ? 1 : 0}|${state.activeDeck?.id || ''}|${state.selectedStudyId || ''}|${rules.uniformColor ? 1 : 0}|${hintTargetId || ''}|${reverseTargetId || ''}|${state.foundIds.size}|${state.examMissedIds?.size || 0}|${state.roundSkippedIds?.size || 0}|${sceneVersion}`;

      if (!sceneCacheCanvas) {
        sceneCacheCanvas = document.createElement('canvas');
        sceneCacheCtx = sceneCacheCanvas.getContext('2d', { alpha: false });
      }
      if (
        sceneCacheCtx &&
        (sceneCacheCanvas.width !== canvas.width || sceneCacheCanvas.height !== canvas.height)
      ) {
        sceneCacheCanvas.width = canvas.width;
        sceneCacheCanvas.height = canvas.height;
        sceneCacheValid = false;
      }

      if (sceneCacheCtx) {
        if (!sceneCacheValid || sceneCacheKey !== nextKey) {
          renderSceneTo(sceneCacheCtx, { ...params, includeHover: false });
          sceneCacheKey = nextKey;
          sceneCacheValid = true;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        ctx.drawImage(sceneCacheCanvas, 0, 0);
        if (state.hoveredId !== null) {
          drawHoveredOverlay(ctx, params);
        }
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        return;
      }
    }

    renderSceneTo(ctx, params);

    if (hasRunningAnim && !isInteracting) {
      requestRender();
    }
  }

  function requestRender() {
    if (rafId) return;
    rafId = requestAnimationFrame(drawFrame);
  }

  function hitTest(screenX, screenY) {
    if (!ctx || featureLayers.length === 0) return null;
    const [mx, my] = screenToMap(screenX, screenY);
    const k = currentTransform.k;
    const dimUnmatched = state.focusMode && isSubsetFilterActive(state);
    const coarse = isCoarsePointer();

    // 1. Point markers first (pick closest marker within scaled touch/mouse radius)
    const invScale = 1 / Math.pow(k, 0.72);
    const hitR = (coarse ? Math.max(8.5, 13.5 - Math.max(0, k - 2) * 0.8) : 8.5) * invScale;
    const hitR2 = hitR * hitR;
    let bestPoint = null;
    let bestDist2 = hitR2;
    for (let li = featureLayers.length - 1; li >= 0; li--) {
      const pts = featureLayers[li].points;
      for (let i = pts.length - 1; i >= 0; i--) {
        const item = pts[i];
        if (dimUnmatched && !matchesFilter(state, item.feature)) continue;
        const dx = mx - item.px;
        const dy = my - item.py;
        const d2 = dx * dx + dy * dy;
        if (d2 <= bestDist2) {
          bestDist2 = d2;
          bestPoint = item.feature;
        }
      }
    }
    if (bestPoint) return bestPoint;

    // 1b. Microstate polygon markers (tested before regular polygons so Vatican/San Marino/Monaco/etc. aren't swallowed by neighbors)
    let bestMicro = null;
    let bestMicroDist2 = hitR2;
    for (let li = featureLayers.length - 1; li >= 0; li--) {
      const polys = featureLayers[li].polygons;
      for (let i = polys.length - 1; i >= 0; i--) {
        const item = polys[i];
        if (!item.microstateCenter) continue;
        if (dimUnmatched && !matchesFilter(state, item.feature)) continue;
        const dx = mx - item.microstateCenter[0];
        const dy = my - item.microstateCenter[1];
        const d2 = dx * dx + dy * dy;
        if (d2 <= bestMicroDist2) {
          bestMicroDist2 = d2;
          bestMicro = item.feature;
        }
      }
    }
    if (bestMicro) return bestMicro;

    // Reset CTM to identity so isPointInStroke / isPointInPath operate directly in map-data space
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    try {
      // 2. Lines (rivers / straits) in reverse paint order
      const lineHitW = Math.max(
        coarse ? 5.5 : 3.5,
        (coarse ? 18 : 12) / Math.pow(k, 0.78)
      );
      ctx.lineWidth = lineHitW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const linePad = lineHitW * 0.65;
      for (let li = featureLayers.length - 1; li >= 0; li--) {
        const lines = featureLayers[li].lines;
        for (let i = lines.length - 1; i >= 0; i--) {
          const item = lines[i];
          if (dimUnmatched && !matchesFilter(state, item.feature)) continue;
          const [minX, minY, maxX, maxY] = item.bbox;
          if (mx < minX - linePad || mx > maxX + linePad || my < minY - linePad || my > maxY + linePad) {
            continue;
          }
          if (ctx.isPointInStroke(item.path, mx, my)) {
            return item.feature;
          }
        }
      }

      // 3. Polygons in reverse paint order (top layer & smallest area first!)
      for (let li = featureLayers.length - 1; li >= 0; li--) {
        const polys = featureLayers[li].polygons;
        for (let i = polys.length - 1; i >= 0; i--) {
          const item = polys[i];
          if (dimUnmatched && !matchesFilter(state, item.feature)) continue;
          if (!pointInItemBbox(item, mx, my)) continue;
          if (ctx.isPointInPath(item.path, mx, my)) {
            return item.feature;
          }
        }
      }
    } finally {
      ctx.restore();
    }

    return null;
  }

  // ==================== D3 ZOOM + RESIZE ====================
  const zoom = d3
    .zoom()
    .scaleExtent([1, 36])
    .on('start', (event) => {
      if (suppressZoomEvents) return;
      if (event?.sourceEvent) pendingTransition = null;
      lastGestureFrameTs = 0;
      clearTimeout(interactEndTimer);
      clearTimeout(highResIdleTimer);
      highResIdleTimer = null;
      if (!viewportFit.ready) syncViewportFit(false);
    })
    .on('zoom', (event) => {
      if (suppressZoomEvents) return;
      const tr = event.transform;
      const moved =
        Math.abs(tr.k - currentTransform.k) > 1e-6 ||
        Math.abs(tr.x - currentTransform.x) > 0.25 ||
        Math.abs(tr.y - currentTransform.y) > 0.25;
      if (!moved) return;

      if (!isInteracting) {
        isInteracting = true;
        canvas.classList.remove('is-hovering-feature');
        if (state.hoveredId !== null) {
          state.hoveredId = null;
          onFeatureHover(null, null, false);
        }
      }
      currentTransform = tr;
      state.currentZoomK = tr.k;
      if (event.sourceEvent) {
        setActiveZoomPill(null);
      }
      requestRender();
    })
    .on('end', () => {
      if (suppressZoomEvents) return;
      clearTimeout(interactEndTimer);
      if (isInteracting) {
        interactEndTimer = setTimeout(() => {
          isInteracting = false;
          lastGestureFrameTs = 0;
          if (!perfSampleReported && gestureSampleFrames >= 24) {
            const summary = summarizeGesturePerf({
              frames: gestureSampleFrames,
              slowFrames: gestureSlowFrames,
              totalDeltaMs: gestureTotalDeltaMs,
            });
            if (summary) {
              perfSampleReported = true;
              onAnalyticsEvent('map_perf_sample', {
                pack_id: currentPack?.id || null,
                atlas_res: activeAtlasRes,
                ...summary,
              });
            }
          }
          requestRender();
          if (state.currentZoomK >= 2.2 && !highResLoaded) {
            scheduleHighResUpgrade();
          }
        }, 90);
      } else if (state.currentZoomK >= 2.2 && !highResLoaded) {
        scheduleHighResUpgrade();
      }
    });

  function syncViewportFit(preserveCenter = true) {
    const nextFit = computeViewportFit();
    if (!nextFit.ready) return;

    const prevFit = viewportFit;
    let centerU = MAP_WIDTH / 2;
    let centerV = MAP_HEIGHT / 2;
    const prevK = currentTransform.k;
    const hadTransform =
      prevFit.ready &&
      (prevK > 1.001 || Math.abs(currentTransform.x) > 0.5 || Math.abs(currentTransform.y) > 0.5);

    if (preserveCenter && hadTransform) {
      const bx = (prevFit.w / 2 - currentTransform.x) / prevK;
      const by = (prevFit.h / 2 - currentTransform.y) / prevK;
      centerU = (bx - prevFit.offX) / prevFit.fitScale;
      centerV = (by - prevFit.offY) / prevFit.fitScale;
    }

    viewportFit = nextFit;
    const targetW = Math.max(1, Math.round(nextFit.w * nextFit.dpr));
    const targetH = Math.max(1, Math.round(nextFit.h * nextFit.dpr));
    let resized = false;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      resized = true;
    }

    const { w, h, fitScale, offX, offY } = nextFit;
    const minX = Math.min(0, offX - 150 * fitScale);
    const maxX = Math.max(w, offX + (MAP_WIDTH + 150) * fitScale);
    const minY = Math.min(0, offY - 150 * fitScale);
    const maxY = Math.max(h, offY + (MAP_HEIGHT + 150) * fitScale);
    zoom
      .extent([
        [0, 0],
        [w, h],
      ])
      .translateExtent([
        [minX, minY],
        [maxX, maxY],
      ]);

    const activeTransition = pendingTransition;
    if (activeTransition) {
      if (resized) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        drawFrame();
      }
      const elapsed = performance.now() - activeTransition.startedAt;
      const remaining = Math.max(80, activeTransition.duration - elapsed);
      zoomToProjected(activeTransition.px, activeTransition.py, activeTransition.scale, remaining);
      return;
    }

    let nextTr = d3.zoomIdentity;
    if (preserveCenter && hadTransform) {
      const nextSx = w / 2 - (offX + centerU * fitScale) * prevK;
      const nextSy = h / 2 - (offY + centerV * fitScale) * prevK;
      nextTr = d3.zoomIdentity.translate(nextSx, nextSy).scale(prevK);
    }

    suppressZoomEvents = true;
    try {
      currentTransform = nextTr;
      state.currentZoomK = nextTr.k;
      canvasSel.call(zoom.transform, nextTr);
    } finally {
      suppressZoomEvents = false;
    }

    if (resized) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      drawFrame();
    } else {
      requestRender();
    }
  }

  // Disable double-click zoom so rapid quiz clicks don't jump the viewport
  canvasSel.call(zoom).on('dblclick.zoom', null);
  syncViewportFit(false);

  if (typeof ResizeObserver === 'function' && stageEl) {
    const resizeObs = new ResizeObserver(() => {
      syncViewportFit(true);
    });
    resizeObs.observe(stageEl);
  } else {
    window.addEventListener('resize', () => syncViewportFit(true));
  }

  // ==================== POINTER & CLICK INTERACTION ====================
  const activePointers = new Set();
  let downX = 0;
  let downY = 0;
  let hadMultiTouch = false;
  let dragMovedFar = false;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.isPrimary && activePointers.size <= 1) {
      hadMultiTouch = false;
      dragMovedFar = false;
    }
    activePointers.add(e.pointerId);
    if (activePointers.size > 1) {
      hadMultiTouch = true;
    } else {
      hadMultiTouch = false;
      dragMovedFar = false;
      downX = e.clientX;
      downY = e.clientY;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && e.buttons === 0 && activePointers.size > 0) {
      activePointers.clear();
    }
    if (activePointers.has(e.pointerId)) {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) {
        dragMovedFar = true;
      }
      return;
    }
    if (isCoarsePointer() || isInteracting) return;

    const rect = canvas.getBoundingClientRect();
    const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
    const reverseActive = isQuizLikeMode(state) && isReverseMode(state);
    canvas.classList.toggle('is-hovering-feature', Boolean(hit && !reverseActive));

    const hitId = hit ? hit.id : null;
    if (hitId !== state.hoveredId) {
      state.hoveredId = hitId;
      onFeatureHover(hit, hit ? e : null, Boolean(hit));
      requestRender();
    } else if (hit) {
      onTooltipMove(e);
    }
  });

  function releasePointer(e) {
    activePointers.delete(e.pointerId);
  }
  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);
  window.addEventListener('blur', () => {
    activePointers.clear();
    hadMultiTouch = false;
    dragMovedFar = false;
  });

  canvas.addEventListener('pointerleave', () => {
    if (isCoarsePointer()) return;
    canvas.classList.remove('is-hovering-feature');
    if (state.hoveredId !== null) {
      state.hoveredId = null;
      onFeatureHover(null, null, false);
      requestRender();
    }
  });

  canvas.addEventListener('click', (e) => {
    if (e.defaultPrevented || hadMultiTouch || dragMovedFar) {
      hadMultiTouch = false;
      dragMovedFar = false;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) {
      e.stopPropagation();
      onFeatureClick(hit, e);
    } else {
      onFeatureHover(null, null, false);
    }
  });

  // ==================== CAMERA NAVIGATION ====================
  function zoomToProjected(px, py, scale = 1.05, duration = 600) {
    if (!viewportFit.ready) syncViewportFit(false);
    const token = ++transitionToken;
    const targetTr =
      scale <= 1.06
        ? d3.zoomIdentity
        : (() => {
            const { w, h, fitScale, offX, offY } = viewportFit;
            const bx = offX + px * fitScale;
            const by = offY + py * fitScale;
            const sx = w / 2 - bx * scale;
            const sy = h / 2 - by * scale;
            return d3.zoomIdentity.translate(sx, sy).scale(scale);
          })();
    if (duration <= 0) {
      pendingTransition = null;
      canvasSel.interrupt();
      canvasSel.call(zoom.transform, targetTr);
      return;
    }
    pendingTransition = { token, px, py, scale, duration, startedAt: performance.now() };
    canvasSel
      .transition()
      .duration(duration)
      .on('end', () => {
        if (pendingTransition && pendingTransition.token === token) {
          pendingTransition = null;
        }
      })
      .call(zoom.transform, targetTr);
  }

  function zoomToLonLat(lon, lat, scale = 1.05, duration = 600) {
    if (scale <= 1.06) {
      zoomToProjected(MAP_WIDTH / 2, MAP_HEIGHT / 2, 1, duration);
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

    if (
      feature.zoomTarget &&
      Number.isFinite(feature.zoomTarget.lon) &&
      Number.isFinite(feature.zoomTarget.lat)
    ) {
      const targetScale = Number.isFinite(feature.zoomTarget.scale)
        ? Math.min(maxScale, feature.zoomTarget.scale)
        : 6;
      zoomToLonLat(feature.zoomTarget.lon, feature.zoomTarget.lat, targetScale, 650);
      return;
    }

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

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    // Prefer exact projected bbox from built atlas polygons when available
    let usedBuiltBbox = false;
    if (hasAtlasReference(feature)) {
      for (let li = 0; li < featureLayers.length; li++) {
        const hit = featureLayers[li].polygons.find((p) => p.feature.id === feature.id);
        if (hit && hit.bbox && hit.bbox.every(Number.isFinite)) {
          [minX, minY, maxX, maxY] = hit.bbox;
          usedBuiltBbox = true;
          break;
        }
      }
    }

    if (!usedBuiltBbox) {
      const pts = feature.coords.map((c) => projection(c));
      for (const [x, y] of pts) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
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
    canvasSel.transition().duration(280).call(zoom.scaleBy, 1.55);
  }

  function zoomOut() {
    setActiveZoomPill(null);
    canvasSel.transition().duration(280).call(zoom.scaleBy, 1 / 1.55);
  }

  function zoomReset({ animate = true } = {}) {
    const defaultView = Array.isArray(currentPack.regionViews) ? currentPack.regionViews[0] : null;
    const dur = animate ? 500 : 0;
    if (defaultView && defaultView.scale > 1.06) {
      setActiveZoomPill(defaultView.id);
      zoomToLonLat(defaultView.lon, defaultView.lat, defaultView.scale, dur);
      return;
    }
    setActiveZoomPill(defaultView?.id || 'world');
    zoomToProjected(MAP_WIDTH / 2, MAP_HEIGHT / 2, 1, dur);
  }

  // ==================== FEATURE CACHING & STATE UPDATES ====================
  function renderAllFeatures() {
    state.hoveredId = null;
    rebuildThemeCache();

    const layerOrder = currentPack.layerOrder || currentPack.categoryOrder;
    const built = [];

    layerOrder.forEach((catId) => {
      const catFeatures = state.features.filter((f) => f.cat === catId);
      if (catFeatures.length === 0) return;

      const activeAtlasMaps = getActiveAtlasMaps();
      const activeSubRegionMaps = getActiveSubRegionMaps();
      const polygons = catFeatures
        .filter((f) => f.type === 'polygon')
        .slice()
        .sort((a, b) => b._area - a._area)
        .map((f) => {
          const microstateCenter = f.microstate
            ? projection(f.center || getFeatureCenter(f))
            : null;

          let geo = null;
          if (f.atlasSubRegionId && activeSubRegionMaps) {
            geo = resolveAtlasSubRegionGeoJson(f, activeSubRegionMaps);
          } else if (hasAtlasReference(f) && activeAtlasMaps) {
            geo = resolveAtlasCountryGeoJson(f, activeAtlasMaps);
          }

          if (geo) {
            const d = geoPath(geo) || '';
            const bounds = geoPath.bounds(geo);
            if (
              d &&
              bounds &&
              Number.isFinite(bounds[0][0]) &&
              Number.isFinite(bounds[1][0])
            ) {
              let lodPath = null;
              if (!currentPack.regionalBasemap && !f.atlasSubRegionId && atlas110Maps) {
                const geo110 = resolveAtlasCountryGeoJson(f, atlas110Maps);
                if (geo110) {
                  const d110 = geoPath(geo110) || '';
                  if (d110) lodPath = new Path2D(d110);
                }
              }
              return {
                feature: f,
                path: new Path2D(d),
                lodPath,
                bbox: [bounds[0][0] - 2, bounds[0][1] - 2, bounds[1][0] + 2, bounds[1][1] + 2],
                subBboxes: computeSubBboxes(geo, bounds),
                microstateCenter,
              };
            }
          }

          const pts = f.coords.map((c) => projection(c));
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
          const d = (f.exactPath ? linearPolygonLine(pts) : polygonLine(pts)) || '';
          const bboxPad = f.exactPath ? 2 : 6;
          return {
            feature: f,
            path: new Path2D(d),
            bbox: [minX - bboxPad, minY - bboxPad, maxX + bboxPad, maxY + bboxPad],
            microstateCenter,
          };
        });

      const lines = catFeatures
        .filter((f) => f.type === 'line')
        .slice()
        .sort((a, b) => b._length - a._length)
        .map((f) => {
          const pts = f.coords.map((c) => projection(c));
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
          const d = (f.exactPath ? linearOpenLine(pts) : openLine(pts)) || '';
          const bboxPad = f.exactPath ? 2 : 6;
          return {
            feature: f,
            path: new Path2D(d),
            bbox: [minX - bboxPad, minY - bboxPad, maxX + bboxPad, maxY + bboxPad],
          };
        });

      const markerShape = currentPack.categories[catId]?.markerShape || 'triangle';
      const points = catFeatures
        .filter((f) => f.type === 'point')
        .map((f) => {
          const [px, py] = projection(f.coords);
          f._px = px;
          f._py = py;
          return {
            feature: f,
            px,
            py,
            markerShape,
            islandRing: Boolean(f.islandRing),
          };
        });

      built.push({ catId, polygons, lines, points });
    });

    featureLayers = built;
    invalidateSceneCache();
    updateFeatureVisuals();
  }

  function updateFeatureVisuals() {
    invalidateSceneCache();
    const vctx = buildVisualCtx();
    const { rules, isQuiz, reverseActive } = vctx;

    setBordersVisible(rules.showBorders);
    setSubBordersVisible(rules.showSubBorders);

    const activeReverseId =
      isQuiz &&
      reverseActive &&
      (state.mode === 'practice' || state.examStatus === 'running') &&
      state.currentTarget
        ? state.currentTarget.id
        : null;
    if (activeReverseId !== lastReverseTargetId) {
      lastReverseTargetId = activeReverseId;
      reverseAnim = activeReverseId
        ? { id: activeReverseId, startMs: performance.now(), durationMs: 700, iterations: 2 }
        : null;
    }

    const activeHintId =
      isQuiz && !reverseActive && rules.allowHint && state.hintActive && state.currentTarget
        ? state.currentTarget.id
        : null;
    if (activeHintId !== lastHintTargetId) {
      lastHintTargetId = activeHintId;
      hintAnim = activeHintId
        ? { id: activeHintId, startMs: performance.now(), durationMs: 750, iterations: 3 }
        : null;
    }

    requestRender();
  }

  function refreshPalette() {
    rebuildThemeCache();
    updateFeatureVisuals();
  }

  function setPack(newPack) {
    currentPack = newPack;
    configureProjectionForPack(newPack);
    syncRegionalBasemap(newPack);
    renderAllFeatures();
    if ((newPack?.requireHighResAtlas || newPack?.focusAtlasId) && !highResLoaded) {
      upgradeToHighResAtlas();
    }
  }

  function flashWrongElement(feature) {
    if (!feature) return;
    wrongFlashAnim = {
      id: feature.id,
      startMs: performance.now(),
      durationMs: 360,
      iterations: 2,
    };
    requestRender();
  }

  function setBordersVisible(visible) {
    const next = Boolean(visible);
    if (bordersVisible !== next) {
      bordersVisible = next;
      invalidateSceneCache();
      requestRender();
    }
  }

  function setSubBordersVisible(visible) {
    const next = Boolean(visible);
    if (subBordersVisible !== next) {
      subBordersVisible = next;
      invalidateSceneCache();
      requestRender();
    }
  }

  function upgradeToHighResAtlas() {
    if (highResLoaded) return Promise.resolve();
    if (highResPromise) return highResPromise;
    const t0 = performance.now();
    highResPromise = (async () => {
      try {
        const { default: world50 } = await import('world-atlas/countries-50m.json');
        land50Data = topojson.feature(world50, world50.objects.land);
        borders50Data = topojson.mesh(world50, world50.objects.countries, (a, b) => a !== b);
        atlas50Maps = extractAtlasCountryMaps(world50);
        rebuildBasemapPaths();
        highResLoaded = true;
        if (!reportedBasemaps.has('world-50m')) {
          reportedBasemaps.add('world-50m');
          onAnalyticsEvent('basemap_loaded', {
            basemap_id: 'world-50m',
            pack_id: currentPack?.id || null,
            load_ms: Math.round(performance.now() - t0),
          });
        }
        if (!(regionalData && regionalData.id === currentPack?.regionalBasemap)) {
          setAtlasAttr('50m');
        }
        if (
          currentPack.requireHighResAtlas ||
          currentPack.focusAtlasId ||
          state.features.some((f) => hasAtlasReference(f))
        ) {
          renderAllFeatures();
        } else {
          requestRender();
        }
      } catch (err) {
        highResPromise = null;
        onAnalyticsEvent('basemap_load_failed', {
          basemap_id: 'world-50m',
          pack_id: currentPack?.id || null,
          load_ms: Math.round(performance.now() - t0),
          error_name: err?.name || 'Error',
        });
        console.warn('50m world atlas upgrade skipped; staying on 110m:', err);
      }
    })();
    return highResPromise;
  }

  async function setAtlasRes(res) {
    if (res === '50m') {
      await upgradeToHighResAtlas();
      if (land50Path) {
        setAtlasAttr('50m');
        requestRender();
      }
      return;
    }
    setAtlasAttr('110m');
    requestRender();
  }

  async function init() {
    const t0 = performance.now();
    try {
      const { default: world110 } = await import('world-atlas/countries-110m.json');
      land110Data = topojson.feature(world110, world110.objects.land);
      borders110Data = topojson.mesh(world110, world110.objects.countries, (a, b) => a !== b);
      atlas110Maps = extractAtlasCountryMaps(world110);
      if (!reportedBasemaps.has('world-110m')) {
        reportedBasemaps.add('world-110m');
        onAnalyticsEvent('basemap_loaded', {
          basemap_id: 'world-110m',
          pack_id: currentPack?.id || null,
          load_ms: Math.round(performance.now() - t0),
        });
      }
      rebuildBasemapPaths();
      setAtlasAttr('110m');

      const initRules = getEffectiveRules(state);
      bordersVisible = Boolean(initRules.showBorders);
      subBordersVisible = Boolean(initRules.showSubBorders);
      syncViewportFit(false);
      renderAllFeatures();
      if (currentPack.regionViews?.[0]?.scale > 1.06) {
        zoomReset({ animate: false });
      }
      drawFrame();
      if (typeof onLoadStateChange === 'function') {
        onLoadStateChange({ loading: false, errorText: null });
      }

      if (currentPack.regionalBasemap) {
        syncRegionalBasemap(currentPack);
      }

      if (currentPack.requireHighResAtlas || currentPack.focusAtlasId) {
        upgradeToHighResAtlas();
      } else if (!isCoarsePointer()) {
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
      onAnalyticsEvent('basemap_load_failed', {
        basemap_id: 'world-110m',
        pack_id: currentPack?.id || null,
        load_ms: Math.round(performance.now() - t0),
        error_name: err?.name || 'Error',
      });
      console.error('World atlas load failed:', err);
      if (typeof onLoadStateChange === 'function') {
        onLoadStateChange({ loading: true, errorText: t('map.loadError') });
      }
      return false;
    }
  }

  function getPerfHooks() {
    return {
      renderer: 'canvas-2d',
      setAtlasRes,
      getAtlasRes: () => activeAtlasRes,
      upgradeToHighResAtlas,
      setPerfFlags(next = {}) {
        Object.assign(perfFlags, next);
        invalidateSceneCache();
        requestRender();
      },
      setInteracting(flag) {
        isInteracting = Boolean(flag);
        requestRender();
      },
      setRawTransform(vx, vy, k) {
        if (!viewportFit.ready) syncViewportFit(false);
        currentTransform = viewBoxToScreen(vx, vy, k);
        state.currentZoomK = k;
        drawFrame();
      },
      syncZoomEnd() {
        suppressZoomEvents = true;
        try {
          currentTransform = d3.zoomIdentity;
          state.currentZoomK = 1;
          canvasSel.call(zoom.transform, d3.zoomIdentity);
        } finally {
          suppressZoomEvents = false;
        }
        drawFrame();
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
    ...(__FEATURE_PERF_LAB__ ? { getPerfHooks } : {}),
  };
}
