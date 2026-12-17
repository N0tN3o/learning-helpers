import { getCategoryColors } from './palette.js';

const STYLE_ID = 'perf-lab-style';
const PANEL_ID = 'perf-lab-panel';

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    #map-svg.perf-no-dash path,
    #map-svg.perf-no-dash circle {
      stroke-dasharray: none !important;
    }
    #map-svg.perf-no-bg-lines #layer-borders,
    #map-svg.perf-no-bg-lines #layer-graticule {
      display: none !important;
    }
    #map-svg.perf-no-features #layer-features {
      display: none !important;
    }
    .perf-lab {
      position: fixed;
      left: 0.5rem;
      bottom: calc(3.25rem + env(safe-area-inset-bottom, 0px));
      z-index: 70;
      width: min(21rem, calc(100vw - 1rem));
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.4);
      border-radius: 0.75rem;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 11px;
      line-height: 1.35;
      overflow: hidden;
    }
    .perf-lab.is-collapsed {
      width: auto;
    }
    .perf-lab-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.4rem;
      padding: 0.45rem 0.6rem;
      background: rgba(30, 41, 59, 0.95);
      border-bottom: 1px solid rgba(148, 163, 184, 0.25);
    }
    .perf-lab.is-collapsed .perf-lab-head {
      border-bottom: none;
    }
    .perf-lab-live {
      font-weight: 700;
      color: #38bdf8;
      white-space: nowrap;
    }
    .perf-lab-head-btns {
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }
    .perf-btn {
      border: 1px solid rgba(148, 163, 184, 0.45);
      background: rgba(51, 65, 85, 0.85);
      color: #f8fafc;
      border-radius: 0.4rem;
      padding: 0.28rem 0.5rem;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .perf-btn--primary {
      background: #0284c7;
      border-color: #38bdf8;
      color: #ffffff;
    }
    .perf-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .perf-lab-body {
      padding: 0.55rem 0.6rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      max-height: 55dvh;
      overflow-y: auto;
    }
    .perf-lab.is-collapsed .perf-lab-body {
      display: none;
    }
    .perf-toggles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.3rem 0.5rem;
    }
    .perf-toggle {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      cursor: pointer;
      color: #e2e8f0;
    }
    .perf-status {
      color: #fde68a;
      font-weight: 600;
    }
    .perf-summary {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
      background: rgba(2, 6, 23, 0.55);
      border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 0.45rem;
      padding: 0.4rem 0.5rem;
    }
    .perf-row {
      display: flex;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .perf-row-val {
      color: #34d399;
      font-weight: 700;
      white-space: nowrap;
    }
    .perf-row-val.is-slow {
      color: #fb7185;
    }
    .perf-row-val.is-mid {
      color: #fbbf24;
    }
    .perf-textarea {
      width: 100%;
      height: 5.5rem;
      resize: vertical;
      background: #020617;
      color: #cbd5e1;
      border: 1px solid rgba(148, 163, 184, 0.3);
      border-radius: 0.4rem;
      padding: 0.35rem;
      font-family: inherit;
      font-size: 10px;
    }
    .perf-export-row {
      display: flex;
      gap: 0.4rem;
    }
    .perf-export-row .perf-btn {
      flex: 1;
    }
  `;
  document.head.appendChild(style);
}

function summarizeFrames(frameDeltas, jsDurations, longTasks) {
  const valid = frameDeltas.slice(1);
  if (valid.length === 0) {
    return {
      frames: 0,
      avgFps: 0,
      p50Ms: 0,
      p95Ms: 0,
      maxMs: 0,
      jank33: 0,
      jank50: 0,
      avgJsMs: 0,
      longTasks,
    };
  }
  const sorted = valid.slice().sort((a, b) => a - b);
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  const pct = (p) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] * 10) / 10;
  const avgJs = jsDurations.length
    ? Math.round((jsDurations.reduce((a, b) => a + b, 0) / jsDurations.length) * 100) / 100
    : 0;
  return {
    frames: valid.length,
    avgFps: Math.round((1000 / Math.max(0.1, avg)) * 10) / 10,
    p50Ms: pct(0.5),
    p95Ms: pct(0.95),
    maxMs: Math.round(sorted[sorted.length - 1] * 10) / 10,
    jank33: valid.filter((d) => d > 33.4).length,
    jank50: valid.filter((d) => d > 50).length,
    avgJsMs: avgJs,
    longTasks,
  };
}

function computeSweepPose(progress, mapW, mapH) {
  // First half: zoom 1x -> 4.8x centered on Europe/Med (540, 190).
  // Second half: hold 4.8x zoom and pan around Europe/Africa/Middle East.
  const baseCx = 540;
  const baseCy = 190;
  let k;
  let cx = baseCx;
  let cy = baseCy;
  if (progress < 0.5) {
    const t = progress / 0.5;
    k = 1 + 3.8 * t;
  } else {
    const a = ((progress - 0.5) / 0.5) * Math.PI * 2;
    k = 4.8;
    cx = baseCx + Math.sin(a) * 80;
    cy = baseCy + (1 - Math.cos(a)) * 35;
  }
  const tx = mapW / 2 - cx * k;
  const ty = mapH / 2 - cy * k;
  return { tx, ty, k };
}

function runRafSweep(durationMs, onStep) {
  return new Promise((resolve) => {
    const deltas = [];
    const jsTimes = [];
    let longTasks = 0;
    let observer = null;
    if (typeof PerformanceObserver === 'function') {
      try {
        observer = new PerformanceObserver((list) => {
          longTasks += list.getEntries().length;
        });
        observer.observe({ entryTypes: ['longtask'] });
      } catch (_) {
        observer = null;
      }
    }

    const start = performance.now();
    let last = start;

    function tick(now) {
      deltas.push(now - last);
      last = now;
      const progress = Math.min(1, (now - start) / durationMs);
      const js0 = performance.now();
      if (onStep) onStep(progress);
      jsTimes.push(performance.now() - js0);

      if (now - start < durationMs) {
        requestAnimationFrame(tick);
      } else {
        if (observer) {
          try {
            observer.disconnect();
          } catch (_) {}
        }
        resolve(summarizeFrames(deltas, jsTimes, longTasks));
      }
    }

    requestAnimationFrame(tick);
  });
}

function buildCanvasCache({ state, geoCtx }) {
  const land50 = geoCtx.getLand('50m') || geoCtx.getLand('110m');
  const borders50 = geoCtx.getBorders('50m') || geoCtx.getBorders('110m');
  const landPath = land50 ? new Path2D(geoCtx.geoPath(land50) || '') : null;
  const bordersPath = borders50 ? new Path2D(geoCtx.geoPath(borders50) || '') : null;

  const opts = { colorblindMode: state.colorblindMode, theme: state.theme };
  const polygons = [];
  const lines = [];
  const points = [];

  for (const f of state.features) {
    const colors = getCategoryColors(state.pack, f.cat, f.subcat, opts);
    if (f.type === 'polygon') {
      const d = geoCtx.polygonLine(f.coords.map((c) => geoCtx.projection(c)));
      if (d) {
        polygons.push({
          path: new Path2D(d),
          fill: colors.color,
          stroke: colors.stroke,
        });
      }
    } else if (f.type === 'line') {
      const d = geoCtx.openLine(f.coords.map((c) => geoCtx.projection(c)));
      if (d) {
        lines.push({
          path: new Path2D(d),
          stroke: colors.color,
        });
      }
    } else if (f.type === 'point') {
      const [px, py] = geoCtx.projection(f.coords);
      points.push({ px, py, fill: colors.color });
    }
  }

  return { landPath, bordersPath, polygons, lines, points };
}

export function mountPerfLab({ dom, state, mapView }) {
  if (document.getElementById(PANEL_ID)) return;
  injectStyles();

  const hooks = mapView.getPerfHooks();
  const isCanvasRenderer = hooks.renderer === 'canvas-2d';
  const svgNode = dom.svg.node();
  const mapStage = svgNode?.closest('.map-stage') || svgNode?.parentElement;

  const panel = document.createElement('section');
  panel.id = PANEL_ID;
  panel.className = 'perf-lab';
  panel.setAttribute('aria-label', 'Performance profiler');
  panel.innerHTML = `
    <div class="perf-lab-head">
      <span id="perf-live-readout" class="perf-lab-live">FPS -- | p95 --ms</span>
      <div class="perf-lab-head-btns">
        <button id="perf-run-btn" type="button" class="perf-btn perf-btn--primary">Run Bench</button>
        <button id="perf-collapse-btn" type="button" class="perf-btn">Hide</button>
      </div>
    </div>
    <div class="perf-lab-body">
      <div class="perf-toggles">
        <label class="perf-toggle"><input id="perf-no-hatch" type="checkbox" /> No hatch</label>
        <label class="perf-toggle"><input id="perf-no-dash" type="checkbox" /> No dashed</label>
        <label class="perf-toggle"><input id="perf-no-bg" type="checkbox" /> No borders/grid</label>
        <label class="perf-toggle"><input id="perf-110m" type="checkbox" /> Force 110m</label>
        <label class="perf-toggle"><input id="perf-no-feats" type="checkbox" /> Hide features</label>
      </div>
      <div id="perf-status" class="perf-status">Ready. Tap Run Bench (~9s) for a full A/B report.</div>
      <div id="perf-summary" class="perf-summary is-hidden"></div>
      <textarea id="perf-json" class="perf-textarea is-hidden" readonly spellcheck="false"></textarea>
      <div id="perf-export-row" class="perf-export-row is-hidden">
        <button id="perf-copy-btn" type="button" class="perf-btn perf-btn--primary">Copy JSON</button>
        <button id="perf-download-btn" type="button" class="perf-btn">Download .json</button>
      </div>
    </div>
  `;
  document.body.appendChild(panel);

  const elLive = panel.querySelector('#perf-live-readout');
  const btnRun = panel.querySelector('#perf-run-btn');
  const btnCollapse = panel.querySelector('#perf-collapse-btn');
  const chkNoHatch = panel.querySelector('#perf-no-hatch');
  const chkNoDash = panel.querySelector('#perf-no-dash');
  const chkNoBg = panel.querySelector('#perf-no-bg');
  const chk110m = panel.querySelector('#perf-110m');
  const chkNoFeats = panel.querySelector('#perf-no-feats');
  const elStatus = panel.querySelector('#perf-status');
  const elSummary = panel.querySelector('#perf-summary');
  const elJson = panel.querySelector('#perf-json');
  const elExportRow = panel.querySelector('#perf-export-row');
  const btnCopy = panel.querySelector('#perf-copy-btn');
  const btnDownload = panel.querySelector('#perf-download-btn');

  let isBenchmarking = false;
  let lastReportJson = '';

  function applyNoHatch(enabled) {
    if (isCanvasRenderer && typeof hooks.setPerfFlags === 'function') {
      hooks.setPerfFlags({ noHatch: enabled });
      return;
    }
    if (!svgNode) return;
    if (enabled) {
      svgNode.querySelectorAll('.feature-region').forEach((el) => {
        const fill = el.getAttribute('fill') || '';
        if (fill.startsWith('url(#hatch-')) {
          el.setAttribute('fill', '#8b6bb1');
        }
      });
    } else {
      mapView.updateFeatureVisuals();
    }
  }

  function clearManualOverrides() {
    chkNoHatch.checked = false;
    chkNoDash.checked = false;
    chkNoBg.checked = false;
    chk110m.checked = false;
    chkNoFeats.checked = false;
    if (isCanvasRenderer && typeof hooks.setPerfFlags === 'function') {
      hooks.setPerfFlags({
        noHatch: false,
        noDashed: false,
        noBgLines: false,
        noFeatures: false,
      });
    }
    if (svgNode) {
      svgNode.classList.remove('perf-no-dash', 'perf-no-bg-lines', 'perf-no-features');
    }
    mapView.updateFeatureVisuals();
  }

  chkNoHatch.addEventListener('change', () => applyNoHatch(chkNoHatch.checked));
  chkNoDash.addEventListener('change', () => {
    if (isCanvasRenderer && typeof hooks.setPerfFlags === 'function') {
      hooks.setPerfFlags({ noDashed: chkNoDash.checked });
    } else if (svgNode) {
      svgNode.classList.toggle('perf-no-dash', chkNoDash.checked);
    }
  });
  chkNoBg.addEventListener('change', () => {
    if (isCanvasRenderer && typeof hooks.setPerfFlags === 'function') {
      hooks.setPerfFlags({ noBgLines: chkNoBg.checked });
    } else if (svgNode) {
      svgNode.classList.toggle('perf-no-bg-lines', chkNoBg.checked);
    }
  });
  chk110m.addEventListener('change', () => hooks.setAtlasRes(chk110m.checked ? '110m' : '50m'));
  chkNoFeats.addEventListener('change', () => {
    if (isCanvasRenderer && typeof hooks.setPerfFlags === 'function') {
      hooks.setPerfFlags({ noFeatures: chkNoFeats.checked });
    } else if (svgNode) {
      svgNode.classList.toggle('perf-no-features', chkNoFeats.checked);
    }
  });

  btnCollapse.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('is-collapsed');
    btnCollapse.textContent = collapsed ? 'Perf' : 'Hide';
  });

  // Live RAF FPS meter (pauses automatically during automated benchmarks)
  let liveDeltas = [];
  let liveLast = performance.now();
  let liveSampleStart = liveLast;
  function liveTick(now) {
    if (!isBenchmarking) {
      liveDeltas.push(now - liveLast);
      if (now - liveSampleStart >= 450 && liveDeltas.length > 2) {
        const sorted = liveDeltas.slice().sort((a, b) => a - b);
        const avg = liveDeltas.reduce((a, b) => a + b, 0) / liveDeltas.length;
        const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        elLive.textContent = `FPS ${Math.round(1000 / Math.max(0.1, avg))} | p95 ${Math.round(p95)}ms`;
        liveDeltas = [];
        liveSampleStart = now;
      }
    } else {
      liveDeltas = [];
      liveSampleStart = now;
    }
    liveLast = now;
    requestAnimationFrame(liveTick);
  }
  requestAnimationFrame(liveTick);

  async function runCanvasCase(geoCtx) {
    const canvas = document.createElement('canvas');
    const rect = mapStage.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    canvas.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;z-index:5;pointer-events:none;display:block;';
    mapStage.appendChild(canvas);

    const ctx = canvas.getContext('2d', { alpha: false });
    const cache = buildCanvasCache({ state, geoCtx });
    const cs = getComputedStyle(document.documentElement);
    const oceanColor = cs.getPropertyValue('--ocean-bg').trim() || '#d4e4f4';
    const landColor = cs.getPropertyValue('--land-fill').trim() || '#f8f6f0';
    const coastColor = cs.getPropertyValue('--coast-stroke').trim() || '#64748b';
    const borderColor = cs.getPropertyValue('--country-stroke').trim() || '#94a3b8';

    // Match SVG preserveAspectRatio="xMidYMid meet"
    const fitScale = Math.min(rect.width / geoCtx.width, rect.height / geoCtx.height);
    const offX = (rect.width - geoCtx.width * fitScale) / 2;
    const offY = (rect.height - geoCtx.height * fitScale) / 2;

    const prevVis = svgNode.style.visibility;
    svgNode.style.visibility = 'hidden';

    try {
      return await runRafSweep(900, (p) => {
        const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = oceanColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const s = fitScale * dpr * k;
        const ox = (offX + tx * fitScale) * dpr;
        const oy = (offY + ty * fitScale) * dpr;
        ctx.setTransform(s, 0, 0, s, ox, oy);

        if (cache.landPath) {
          ctx.fillStyle = landColor;
          ctx.fill(cache.landPath);
          ctx.strokeStyle = coastColor;
          ctx.lineWidth = Math.max(0.06, 0.65 / k);
          ctx.stroke(cache.landPath);
        }
        if (cache.bordersPath) {
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = Math.max(0.05, 0.48 / k);
          ctx.stroke(cache.bordersPath);
        }

        ctx.lineWidth = Math.max(0.45, 1.25 / Math.pow(k, 0.65));
        for (let i = 0; i < cache.polygons.length; i++) {
          const poly = cache.polygons[i];
          ctx.globalAlpha = state.baseOpacity;
          ctx.fillStyle = poly.fill;
          ctx.fill(poly.path);
          ctx.globalAlpha = 0.7;
          ctx.strokeStyle = poly.stroke;
          ctx.stroke(poly.path);
        }

        ctx.globalAlpha = 0.9;
        ctx.lineWidth = Math.max(0.75, 2.6 / Math.pow(k, 0.68));
        for (let i = 0; i < cache.lines.length; i++) {
          const ln = cache.lines[i];
          ctx.strokeStyle = ln.stroke;
          ctx.stroke(ln.path);
        }

        const r = 6 / Math.pow(k, 0.72);
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5 / Math.pow(k, 0.72);
        for (let i = 0; i < cache.points.length; i++) {
          const pt = cache.points[i];
          ctx.beginPath();
          ctx.arc(pt.px, pt.py, r, 0, Math.PI * 2);
          ctx.fillStyle = pt.fill;
          ctx.fill();
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      });
    } finally {
      svgNode.style.visibility = prevVis;
      canvas.remove();
    }
  }

  async function runBenchmark() {
    if (isBenchmarking) return;
    isBenchmarking = true;
    btnRun.disabled = true;
    panel.classList.remove('is-collapsed');
    btnCollapse.textContent = 'Hide';
    elSummary.classList.add('is-hidden');
    elJson.classList.add('is-hidden');
    elExportRow.classList.add('is-hidden');

    const prevAtlas = hooks.getAtlasRes();
    const geoCtx = hooks.getGeoContext();
    const results = {};

    const step = async (key, label, fn) => {
      elStatus.textContent = `Running ${label}...`;
      await new Promise((r) => setTimeout(r, 120));
      results[key] = await fn();
    };

    try {
      clearManualOverrides();
      hooks.syncZoomEnd();

      // 1. Idle baseline
      await step('01_idle', '1/6 idle baseline', () => runRafSweep(600, null));

      if (isCanvasRenderer) {
        // 2. Live Canvas 2D 110m zoom+pan
        await hooks.setAtlasRes('110m');
        await step('02_canvas_110m', '2/6 Canvas 110m zoom+pan', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );

        // 3. Live Canvas 2D 50m zoom+pan (full hatch + 101 curved features)
        elStatus.textContent = 'Loading 50m atlas...';
        await hooks.setAtlasRes('50m');
        await step('03_canvas_50m', '3/6 Canvas 50m zoom+pan', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );

        // 4. Canvas 2D 50m without hatch pattern
        hooks.setPerfFlags({ noHatch: true });
        await step('04_canvas_50m_no_hatch', '4/6 Canvas 50m (no hatch)', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );
        hooks.setPerfFlags({ noHatch: false });

        // 5. Canvas 2D 50m without dashed strokes
        hooks.setPerfFlags({ noDashed: true });
        await step('05_canvas_50m_no_dashed', '5/6 Canvas 50m (no dashed)', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );
        hooks.setPerfFlags({ noDashed: false });

        // 6. Canvas 2D 50m basemap only
        hooks.setPerfFlags({ noFeatures: true });
        await step('06_canvas_50m_no_features', '6/6 Canvas 50m (basemap only)', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );
        hooks.setPerfFlags({ noFeatures: false });
      } else {
        // 2. SVG 110m zoom+pan
        await hooks.setAtlasRes('110m');
        svgNode.classList.add('is-interacting');
        await step('02_svg_110m', '2/8 SVG 110m zoom+pan', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );

        // 3. SVG 50m zoom+pan
        elStatus.textContent = 'Loading 50m atlas...';
        await hooks.setAtlasRes('50m');
        await step('03_svg_50m', '3/8 SVG 50m zoom+pan', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );

        // 4. SVG 50m without hatch pattern
        applyNoHatch(true);
        await step('04_svg_50m_no_hatch', '4/8 SVG 50m (no hatch)', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );
        applyNoHatch(false);

        // 5. SVG 50m without dashed strokes
        svgNode.classList.add('perf-no-dash');
        await step('05_svg_50m_no_dashed', '5/8 SVG 50m (no dashed)', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );
        svgNode.classList.remove('perf-no-dash');

        // 6. SVG 50m without landform features (basemap only)
        svgNode.classList.add('perf-no-features');
        await step('06_svg_50m_no_features', '6/8 SVG 50m (basemap only)', () =>
          runRafSweep(900, (p) => {
            const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
            hooks.setRawTransform(tx, ty, k);
          })
        );
        svgNode.classList.remove('perf-no-features');

        // 7. CSS GPU transform on SVG (no SVG <g> transform mutation)
        hooks.setRawTransform(0, 0, 1);
        svgNode.style.transformOrigin = '50% 50%';
        svgNode.style.willChange = 'transform';
        await step('07_css_transform_50m', '7/8 CSS GPU transform', () =>
          runRafSweep(900, (p) => {
            const k = p < 0.5 ? 1 + 3.8 * (p / 0.5) : 4.8;
            const a = p < 0.5 ? 0 : ((p - 0.5) / 0.5) * Math.PI * 2;
            const dx = Math.sin(a) * 60;
            const dy = (1 - Math.cos(a)) * 30;
            svgNode.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${k.toFixed(3)})`;
          })
        );
        svgNode.style.transform = '';
        svgNode.style.transformOrigin = '';
        svgNode.style.willChange = '';

        // 8. Canvas 2D full-DPR 50m + 101 curved features
        await step('08_canvas_2d_50m', '8/8 Canvas 2D (50m + 101)', () => runCanvasCase(geoCtx));
      }

      const report = {
        timestamp: new Date().toISOString(),
        device: {
          ua: navigator.userAgent,
          dpr: window.devicePixelRatio || 1,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
          cores: navigator.hardwareConcurrency || null,
          memoryGB: navigator.deviceMemory || null,
        },
        app: {
          renderer: hooks.renderer || 'svg',
          pack: state.pack.id,
          mode: state.mode,
          questionType: state.questionType,
          theme: state.theme,
          colorblind: state.colorblindMode,
          baseOpacity: state.baseOpacity,
        },
        cases: results,
      };

      lastReportJson = JSON.stringify(report, null, 2);
      elJson.value = lastReportJson;
      elSummary.innerHTML = Object.entries(results)
        .map(([k, m]) => {
          const cls = m.avgFps < 25 ? 'is-slow' : m.avgFps < 50 ? 'is-mid' : '';
          return `<div class="perf-row"><span>${k}</span><span class="perf-row-val ${cls}">${m.avgFps} fps (p95 ${m.p95Ms}ms)</span></div>`;
        })
        .join('');

      elSummary.classList.remove('is-hidden');
      elJson.classList.remove('is-hidden');
      elExportRow.classList.remove('is-hidden');
      elStatus.textContent = 'Done! Tap Copy JSON and paste the report into chat.';
    } catch (err) {
      elStatus.textContent = `Benchmark error: ${err?.message || err}`;
    } finally {
      if (isCanvasRenderer && typeof hooks.setPerfFlags === 'function') {
        hooks.setPerfFlags({
          noHatch: false,
          noDashed: false,
          noBgLines: false,
          noFeatures: false,
        });
      }
      if (svgNode) {
        svgNode.classList.remove('is-interacting', 'perf-no-dash', 'perf-no-bg-lines', 'perf-no-features');
        svgNode.style.transform = '';
        svgNode.style.transformOrigin = '';
        svgNode.style.willChange = '';
      }
      await hooks.setAtlasRes(prevAtlas);
      hooks.syncZoomEnd();
      mapView.updateFeatureVisuals();
      isBenchmarking = false;
      btnRun.disabled = false;
    }
  }

  btnRun.addEventListener('click', () => runBenchmark());

  btnCopy.addEventListener('click', async () => {
    if (!lastReportJson) return;
    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(lastReportJson);
        copied = true;
      } catch (_) {}
    }
    if (!copied) {
      elJson.focus();
      elJson.select();
      elJson.setSelectionRange(0, elJson.value.length);
      try {
        copied = document.execCommand('copy');
      } catch (_) {}
    }
    btnCopy.textContent = copied ? 'Copied!' : 'Select & copy box';
    setTimeout(() => {
      btnCopy.textContent = 'Copy JSON';
    }, 2000);
  });

  btnDownload.addEventListener('click', () => {
    if (!lastReportJson) return;
    const blob = new Blob([lastReportJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `geo-perf-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
