import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/map.css';
import './styles/components.css';

import { WORLD_LANDFORMS_PACK } from './data/packs/world-landforms-101.js';
import { DEFAULT_SETTINGS, createState } from './state/store.js';
import {
  clearAllStorage,
  loadProgress,
  loadSettings,
  saveProgress,
  saveSettings,
} from './state/storage.js';
import { getDomRefs } from './ui/dom.js';
import { createHud } from './ui/hud.js';
import { createSidebar } from './ui/sidebar.js';
import { createMapView } from './map/mapView.js';
import { createQuizEngine } from './quiz/quizEngine.js';

const pack = WORLD_LANDFORMS_PACK;
const savedSettings = loadSettings(pack);
const savedProgress = loadProgress(pack.id);
const state = createState(pack, savedSettings, savedProgress);

const dom = getDomRefs();
const hud = createHud({ dom, state, pack });

let quizEngine = null;

function persistSettings() {
  saveSettings(state);
}

function persistProgress() {
  saveProgress(pack.id, state);
}

const sidebar = createSidebar({
  dom,
  state,
  pack,
  onFilterChange: () => {
    persistSettings();
    quizEngine.startNewRound();
  },
  onStudySelect: (feature) => quizEngine.selectStudyFeature(feature, null, true),
});

const mapView = createMapView({
  dom,
  state,
  pack,
  onFeatureClick: (feature, event) => quizEngine.handleFeatureClick(feature, event),
  onFeatureHover: (feature, event, show) => hud.handleFeatureHover(feature, event, show),
  onTooltipMove: (event) => hud.moveTooltip(event),
});

quizEngine = createQuizEngine({
  state,
  mapView,
  hud,
  sidebar,
  onStateChange: persistProgress,
});

function syncControlsFromState() {
  dom.continentSelect.value = state.selectedContinent;
  dom.toggleFocusMode.checked = state.focusMode;
  dom.toggleContinentHint.checked = state.showContinentHint;
  dom.toggleBorders.checked = state.showBorders;
  dom.toggleSound.checked = state.soundEnabled;

  const opacityPct = Math.round(state.baseOpacity * 100);
  dom.opacitySlider.value = String(opacityPct);
  dom.opacityValue.textContent = `${opacityPct}%`;
}

function setMode(mode, shouldPersist = true) {
  state.mode = mode;
  hud.setModeUI(mode);
  mapView.updateFeatureVisuals();
  if (mode === 'study') sidebar.updateStudyList();
  if (shouldPersist) persistSettings();
}

function resetAllSavedData() {
  const confirmed = window.confirm(
    'Biztosan törölni szeretnéd az összes mentett beállítást, félbehagyott kört és statisztikát?'
  );
  if (!confirmed) return;

  clearAllStorage(pack.id);
  Object.assign(state, DEFAULT_SETTINGS);
  state.itemStats = {};
  state.lifetime = { completedRounds: 0, bestStreak: 0, bestAccuracy: 0 };
  state.selectedStudyId = null;

  syncControlsFromState();
  mapView.setBordersVisible(state.showBorders);
  sidebar.renderCategoryPills();
  sidebar.renderSubcategoryPills();
  setMode(state.mode, false);
  quizEngine.startNewRound();
  hud.showToast('info', 'Mentett adatok törölve', 'Minden beállítás és statisztika alaphelyzetbe állt.', 2600);
  sidebar.closeMobileSidebar();
}

function bindEvents() {
  dom.btnToggleSidebar.addEventListener('click', () => sidebar.toggleSidebar());
  dom.sidebarBackdrop.addEventListener('click', () => sidebar.closeMobileSidebar());
  window.addEventListener('resize', () => sidebar.syncResponsiveState());

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (hud.isSummaryModalOpen()) {
      hud.hideSummaryModal();
    } else {
      sidebar.closeMobileSidebar();
    }
  });

  dom.summaryModal.addEventListener('click', (e) => {
    if (e.target === dom.summaryModal) {
      hud.hideSummaryModal();
    }
  });

  dom.btnModeQuiz.addEventListener('click', () => setMode('quiz'));
  dom.btnModeStudy.addEventListener('click', () => setMode('study'));

  dom.continentSelect.addEventListener('change', (e) => {
    state.selectedContinent = e.target.value;
    persistSettings();
    sidebar.renderCategoryPills();
    sidebar.renderSubcategoryPills();
    quizEngine.startNewRound();
  });

  dom.toggleFocusMode.addEventListener('change', (e) => {
    state.focusMode = e.target.checked;
    persistSettings();
    mapView.updateFeatureVisuals();
  });

  dom.toggleContinentHint.addEventListener('change', (e) => {
    state.showContinentHint = e.target.checked;
    persistSettings();
    hud.updateHUD();
  });

  dom.toggleBorders.addEventListener('change', (e) => {
    state.showBorders = e.target.checked;
    persistSettings();
    mapView.setBordersVisible(state.showBorders);
  });

  dom.toggleSound.addEventListener('change', (e) => {
    state.soundEnabled = e.target.checked;
    persistSettings();
  });

  dom.opacitySlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    state.baseOpacity = val / 100;
    dom.opacityValue.textContent = `${val}%`;
    persistSettings();
    mapView.updateFeatureVisuals();
  });

  dom.btnShowHint.addEventListener('click', () => {
    if (!state.currentTarget || state.isAdvancing) return;
    quizEngine.activateHint(true);
    hud.showToast(
      'hint',
      `Tipp: ${state.currentTarget.name}`,
      'A keresett elem magenta színnel villog a térképen. Kattints rá!',
      3200
    );
  });

  dom.btnSkipItem.addEventListener('click', () => quizEngine.skipCurrentItem());

  dom.btnResetStorage.addEventListener('click', () => resetAllSavedData());

  dom.btnRestartQuiz.addEventListener('click', () => {
    quizEngine.startNewRound();
    sidebar.closeMobileSidebar();
  });

  dom.btnPlayAgain.addEventListener('click', () => quizEngine.startNewRound());

  dom.btnPracticeMissed.addEventListener('click', () => {
    const missed = state.roundPool.filter((f) => state.missedIds.has(f.id));
    if (missed.length > 0) quizEngine.startNewRound(missed);
  });

  dom.studySearchInput.addEventListener('input', () => sidebar.updateStudyList());

  dom.zoomPills.forEach((btn) => {
    btn.addEventListener('click', () => mapView.zoomToRegion(btn.dataset.region));
  });

  dom.btnZoomIn.addEventListener('click', () => mapView.zoomIn());
  dom.btnZoomOut.addEventListener('click', () => mapView.zoomOut());
  dom.btnZoomReset.addEventListener('click', () => mapView.zoomReset());
}

async function init() {
  syncControlsFromState();
  sidebar.renderCategoryPills();
  sidebar.renderSubcategoryPills();
  sidebar.syncResponsiveState();
  hud.setModeUI(state.mode);
  bindEvents();

  const ok = await mapView.init();
  if (ok) {
    const restored = quizEngine.restoreRound(savedProgress.activeRound);
    if (restored) {
      if (state.foundIds.size > 0 || state.totalClicks > 0) {
        hud.showToast(
          'info',
          'Korábbi kör folytatva',
          `${state.foundIds.size} / ${state.roundPool.length} találat visszaállítva.`,
          2400
        );
      }
    } else {
      quizEngine.startNewRound();
    }
  }
}

init();
