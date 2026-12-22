<script>
  import { t } from '../../i18n/index.js';
  import { getEffectiveRules } from '../../quiz/difficulty.js';
  import { isReverseMode } from '../../state/store.js';
  import { getCategoryColors } from '../../utils/palette.js';
  import { getCategoryLabel } from '../../views/workspaceHelpers.js';

  let {
    ws,
    appState,
    onCanvasReady,
    onZoomRegion,
    onZoomIn,
    onZoomOut,
    onZoomReset,
    onStudyDetailZoom,
    onStudyDetailClose,
    onOpacityInput,
    onOpacityCommit,
  } = $props();

  let canvasEl = $state(null);
  let zoomPillsBarEl = $state(null);

  $effect(() => {
    if (canvasEl) {
      onCanvasReady?.(canvasEl);
    }
  });

  let view = $derived.by(() => {
    void ws.revision;
    const pack = appState.pack;
    const rules = getEffectiveRules(appState);
    const reverse = isReverseMode(appState);
    const regionViews = Array.isArray(pack.regionViews) ? pack.regionViews : [];

    const categories = rules.uniformColor
      ? []
      : pack.categoryOrder.map((cid) => {
          const cat = pack.categories[cid];
          const colors = getCategoryColors(pack, cid, null, {
            colorblindMode: appState.colorblindMode,
            theme: appState.theme,
          });
          return { cid, cat, colors };
        });

    const opacityPct = Math.round((appState.baseOpacity ?? 0.45) * 100);

    const showPracticeSkipped =
      appState.mode === 'practice' &&
      !appState.currentTarget &&
      !appState.skippedReviewGate &&
      appState.skippedIds.size > 0;
    const showExamSkipped =
      appState.mode === 'exam' &&
      appState.examStatus === 'finished' &&
      appState.skippedIds.size > 0;

    return {
      pack,
      mode: appState.mode,
      uniformColor: Boolean(rules.uniformColor),
      reverse,
      regionViews,
      categories,
      opacityPct,
      showPracticeSkipped,
      showExamSkipped,
    };
  });

  let studyDetail = $derived.by(() => {
    void ws.revision;
    const fid = ws.studyDetailFeatureId;
    if (!fid) return null;
    const feat = appState.features.find((f) => f.id === fid);
    if (!feat) return null;
    const cat = appState.pack.categories[feat.cat];
    return {
      feature: feat,
      catLabel: getCategoryLabel(appState.pack, feat),
      badgeClass: cat?.badgeClass || '',
      showContinent: appState.pack.continents.length > 1,
      continent: feat.continent,
      name: feat.name,
      note: feat.note || '',
    };
  });

  let opacityOpen = $derived(ws.openPopover === 'opacity');

  // Keep active region pill scrolled into view when activeZoomRegion changes
  $effect(() => {
    const activeKey = ws.activeZoomRegion;
    if (!activeKey || !zoomPillsBarEl) return;
    const btn = Array.from(zoomPillsBarEl.querySelectorAll('.zoom-pill')).find(
      (el) => el.dataset.region === activeKey
    );
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }
  });
</script>

<main class="map-main">
  <div class="map-stage">
    <!-- Loading Overlay -->
    <div
      id="loading-overlay"
      class={['loading-overlay', !ws.loadingVisible && 'is-hidden']}
      role="status"
      aria-live="polite"
    >
      <div class="loading-spinner" aria-hidden="true"></div>
      <p id="loading-text" class="loading-text">{ws.loadingText}</p>
    </div>

    <!-- Interactive Canvas 2D Map -->
    <canvas
      id="map-canvas"
      bind:this={canvasEl}
      class="map-canvas"
      aria-label={t('map.ariaLabel')}
    ></canvas>

    <!-- Quick-Zoom Pills Bar (Top Left, Pack-Driven) -->
    <div
      id="zoom-pills-bar"
      bind:this={zoomPillsBarEl}
      class="zoom-pills-bar"
      role="group"
      aria-label={t('map.zoomPillsLabel')}
    >
      {#each view.regionViews as region (region.id)}
        <button
          type="button"
          data-region={region.id}
          class={['zoom-pill', ws.activeZoomRegion === region.id && 'is-active']}
          aria-pressed={String(ws.activeZoomRegion === region.id)}
          onclick={() => onZoomRegion?.(region.id)}
        >
          {region.label}
        </button>
      {/each}
    </div>

    <!-- Manual Zoom Controls (Bottom Right) -->
    <div class="zoom-controls">
      <button
        id="btn-zoom-in"
        type="button"
        class="zoom-btn"
        title={t('map.zoomIn')}
        aria-label={t('map.zoomIn')}
        onclick={() => onZoomIn?.()}
      >
        +
      </button>
      <button
        id="btn-zoom-out"
        type="button"
        class="zoom-btn"
        title={t('map.zoomOut')}
        aria-label={t('map.zoomOut')}
        onclick={() => onZoomOut?.()}
      >
        −
      </button>
      <button
        id="btn-zoom-reset"
        type="button"
        class="zoom-btn"
        title={t('map.zoomReset')}
        aria-label={t('map.zoomReset')}
        onclick={() => onZoomReset?.()}
      >
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-refresh"></use>
        </svg>
      </button>
    </div>

    <!-- Persistent Study Mode Detail Card (Bottom Left) -->
    {#if studyDetail}
      <div
        id="study-detail-card"
        class="study-detail-card"
        role="region"
        aria-labelledby="study-detail-name"
        aria-live="polite"
      >
        <div class="study-detail-top">
          <div>
            <div class="study-detail-meta">
              <span id="study-detail-cat" class={`badge ${studyDetail.badgeClass}`}>
                {studyDetail.catLabel}
              </span>
              {#if studyDetail.showContinent}
                <span id="study-detail-continent" class="badge badge--continent">
                  {studyDetail.continent}
                </span>
              {/if}
            </div>
            <div id="study-detail-name" class="study-detail-name">{studyDetail.name}</div>
          </div>
          <button
            id="btn-study-detail-close"
            type="button"
            class="modal-close-btn modal-close-btn--subtle"
            aria-label={t('study.closeBtn')}
            onclick={() => onStudyDetailClose?.()}
          >
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-x"></use>
            </svg>
          </button>
        </div>
        <div id="study-detail-note" class="study-detail-note">{studyDetail.note}</div>
        <div class="study-detail-actions">
          <button
            id="btn-study-detail-zoom"
            type="button"
            class="btn btn--secondary btn--xs"
            onclick={() => onStudyDetailZoom?.()}
          >
            {t('study.zoomBtn')}
          </button>
        </div>
      </div>
    {/if}
  </div>

  <!-- Bottom Interactive Legend & Opacity Slider Bar -->
  <footer class="map-footer">
    <div id="legend-list" class="legend-list">
      {#if view.uniformColor}
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--monochrome"></span>
          <span>{t('legend.monochrome')}</span>
        </div>
      {:else}
        {#each view.categories as item (item.cid)}
          <div class="legend-item">
            {#if item.cat.geometry === 'point'}
              {#if item.cat.markerShape === 'circle'}
                <span class="legend-circle-swatch" style:background={item.colors.color}></span>
              {:else}
                <svg
                  class="legend-volcano-icon"
                  style:color={item.colors.color}
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <polygon points="8,1.5 15,14 1,14" stroke="#ffffff" stroke-width="1.2"></polygon>
                  <circle cx="8" cy="10.2" r="1.6" fill="#1e293b"></circle>
                </svg>
              {/if}
            {:else if item.cat.geometry === 'line'}
              <svg
                class="legend-line-swatch"
                style:color={item.colors.color}
                viewBox="0 0 20 12"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M1.5 9.5 C6 9.5, 6 2.5, 10.5 2.5 C15 2.5, 14.5 9.5, 18.5 6"
                  stroke="currentColor"
                  stroke-width="2.6"
                  stroke-linecap="round"
                ></path>
              </svg>
            {:else if item.cat.pattern === 'hatch'}
              <span
                class="legend-swatch legend-swatch--hatch"
                style:background={`repeating-linear-gradient(45deg,${item.colors.color}6b,${item.colors.color}6b 2px,${item.colors.color}1f 2px,${item.colors.color}1f 4px)`}
                style:border-color={`${item.colors.stroke}99`}
              ></span>
            {:else}
              <span
                class="legend-swatch"
                style:background={`${item.colors.color}6b`}
                style:border-color={`${item.colors.stroke}b3`}
              ></span>
            {/if}
            <span>{item.cat.label}</span>
          </div>
        {/each}
      {/if}

      {#if view.mode === 'practice'}
        <span class="legend-divider" aria-hidden="true">|</span>
        {#if view.reverse}
          <div class="legend-item">
            <span class="legend-swatch legend-swatch--sm legend-swatch--target"></span>
            <span class="legend-label--target">{t('legend.target')}</span>
          </div>
        {/if}
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--found"></span>
          <span class="legend-label--found">{t('legend.found')}</span>
        </div>
        {#if view.showPracticeSkipped}
          <div class="legend-item">
            <span class="legend-swatch legend-swatch--sm legend-swatch--skipped"></span>
            <span class="legend-label--skipped">{t('legend.skipped')}</span>
          </div>
        {/if}
        {#if !view.reverse}
          <div class="legend-item">
            <span class="legend-swatch legend-swatch--sm legend-swatch--hint"></span>
            <span class="legend-label--hint">{t('legend.hint')}</span>
          </div>
        {/if}
      {:else if view.mode === 'exam'}
        <span class="legend-divider" aria-hidden="true">|</span>
        {#if view.reverse}
          <div class="legend-item">
            <span class="legend-swatch legend-swatch--sm legend-swatch--target"></span>
            <span class="legend-label--target">{t('legend.target')}</span>
          </div>
        {/if}
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--found"></span>
          <span class="legend-label--found">{t('legend.found')}</span>
        </div>
        <div class="legend-item">
          <span class="legend-swatch legend-swatch--sm legend-swatch--missed"></span>
          <span class="legend-label--missed">{t('legend.missed')}</span>
        </div>
        {#if view.showExamSkipped}
          <div class="legend-item">
            <span class="legend-swatch legend-swatch--sm legend-swatch--skipped"></span>
            <span class="legend-label--skipped">{t('legend.skipped')}</span>
          </div>
        {/if}
      {/if}
    </div>

    <!-- Live Opacity Slider (popover pill on mobile, inline on desktop) -->
    <div class="opacity-wrap">
      <button
        id="btn-toggle-opacity"
        type="button"
        class={['opacity-pill-btn', opacityOpen && 'is-active']}
        aria-expanded={String(opacityOpen)}
        aria-controls="opacity-control"
        aria-label={t('map.opacityToggleLabel')}
        onclick={() => {
          ws.openPopover = ws.openPopover === 'opacity' ? null : 'opacity';
        }}
      >
        <span class="opacity-pill-swatch" aria-hidden="true"></span>
        <span id="opacity-pill-value">{view.opacityPct}%</span>
      </button>
      <div id="opacity-control" class={['opacity-control', opacityOpen && 'is-open']}>
        <label for="opacity-slider" class="opacity-label">{t('map.opacityLabel')}</label>
        <input
          id="opacity-slider"
          class="opacity-slider"
          type="range"
          min="15"
          max="75"
          step="1"
          value={view.opacityPct}
          oninput={(e) => onOpacityInput?.(parseInt(e.currentTarget.value, 10))}
          onchange={() => onOpacityCommit?.()}
        />
        <span id="opacity-value" class="opacity-value">{view.opacityPct}%</span>
      </div>
    </div>
  </footer>
</main>
