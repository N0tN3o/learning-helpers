const STYLE_ID = 'perf-lab-style';
const PANEL_ID = 'perf-lab-panel';

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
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

export function mountPerfLab({ dom, state, mapView }) {
  if (document.getElementById(PANEL_ID)) return;
  injectStyles();

  const hooks = mapView.getPerfHooks();
  const canvasNode = dom?.canvas || document.getElementById('map-canvas');
  if (!canvasNode) return;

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
      <div id="perf-status" class="perf-status">Ready. Tap Run Bench (~7s) for a Canvas 2D report.</div>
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

  function clearManualOverrides() {
    chkNoHatch.checked = false;
    chkNoDash.checked = false;
    chkNoBg.checked = false;
    chk110m.checked = false;
    chkNoFeats.checked = false;
    hooks.setPerfFlags({
      noHatch: false,
      noDashed: false,
      noBgLines: false,
      noFeatures: false,
      forceAtlasRes: false,
    });
    hooks.setInteracting(false);
    mapView.updateFeatureVisuals();
  }

  chkNoHatch.addEventListener('change', () => hooks.setPerfFlags({ noHatch: chkNoHatch.checked }));
  chkNoDash.addEventListener('change', () => hooks.setPerfFlags({ noDashed: chkNoDash.checked }));
  chkNoBg.addEventListener('change', () => hooks.setPerfFlags({ noBgLines: chkNoBg.checked }));
  chk110m.addEventListener('change', () => hooks.setAtlasRes(chk110m.checked ? '110m' : '50m'));
  chkNoFeats.addEventListener('change', () => hooks.setPerfFlags({ noFeatures: chkNoFeats.checked }));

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

      // 0. Live gesture path (50m loaded, isInteracting=true -> gesture LOD + no-dash)
      elStatus.textContent = 'Loading 50m atlas...';
      await hooks.setAtlasRes('50m');
      hooks.setInteracting(true);
      await step('00_live_gesture', '0/6 Live gesture (LOD + no-dash)', () =>
        runRafSweep(900, (p) => {
          const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
          hooks.setRawTransform(tx, ty, k);
        })
      );
      hooks.setInteracting(false);
      hooks.syncZoomEnd();

      // 1. Idle baseline
      await step('01_idle', '1/6 idle baseline', () => runRafSweep(600, null));

      // 2. Canvas 2D 110m zoom+pan
      await hooks.setAtlasRes('110m');
      await step('02_canvas_110m', '2/6 Canvas 110m zoom+pan', () =>
        runRafSweep(900, (p) => {
          const { tx, ty, k } = computeSweepPose(p, geoCtx.width, geoCtx.height);
          hooks.setRawTransform(tx, ty, k);
        })
      );

      // 3. Raw worst-case Canvas 2D 50m zoom+pan (isInteracting=false, full hatch + dashes + 101 features)
      await hooks.setAtlasRes('50m');
      await step('03_canvas_50m', '3/6 Canvas 50m raw worst-case', () =>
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
          renderer: hooks.renderer || 'canvas-2d',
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
      hooks.setInteracting(false);
      hooks.setPerfFlags({
        noHatch: false,
        noDashed: false,
        noBgLines: false,
        noFeatures: false,
        forceAtlasRes: false,
      });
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
