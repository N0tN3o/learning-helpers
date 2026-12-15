import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/map.css';
import './styles/components.css';

import { WORLD_LANDFORMS_PACK } from './data/packs/world-landforms-101.js';
import { createState } from './state/store.js';
import { getDomRefs } from './ui/dom.js';
import { createHud } from './ui/hud.js';
import { createSidebar } from './ui/sidebar.js';
import { createMapView } from './map/mapView.js';
import { createQuizEngine } from './quiz/quizEngine.js';

const pack = WORLD_LANDFORMS_PACK;
const state = createState(pack);
const dom = getDomRefs();
const hud = createHud({ dom, state, pack });

let quizEngine = null;

const sidebar = createSidebar({
  dom,
  state,
  pack,
  onFilterChange: () => quizEngine.startNewRound(),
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

quizEngine = createQuizEngine({ state, mapView, hud, sidebar });

function setMode(mode) {
  state.mode = mode;
  hud.setModeUI(mode);
  mapView.updateFeatureVisuals();
  if (mode === 'study') sidebar.updateStudyList();
}

function bindEvents() {
  dom.btnToggleSidebar.addEventListener('click', () => sidebar.toggleSidebar());
  dom.sidebarBackdrop.addEventListener('click', () => sidebar.closeMobileSidebar());

  dom.btnModeQuiz.addEventListener('click', () => setMode('quiz'));
  dom.btnModeStudy.addEventListener('click', () => setMode('study'));

  dom.continentSelect.addEventListener('change', (e) => {
    state.selectedContinent = e.target.value;
    quizEngine.startNewRound();
  });

  dom.toggleFocusMode.addEventListener('change', (e) => {
    state.focusMode = e.target.checked;
    mapView.updateFeatureVisuals();
  });

  dom.toggleContinentHint.addEventListener('change', (e) => {
    state.showContinentHint = e.target.checked;
    hud.updateHUD();
  });

  dom.toggleBorders.addEventListener('change', (e) => {
    state.showBorders = e.target.checked;
    mapView.setBordersVisible(state.showBorders);
  });

  dom.toggleSound.addEventListener('change', (e) => {
    state.soundEnabled = e.target.checked;
  });

  dom.opacitySlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    state.baseOpacity = val / 100;
    dom.opacityValue.textContent = `${val}%`;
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
  sidebar.renderCategoryPills();
  sidebar.renderSubcategoryPills();
  bindEvents();

  const ok = await mapView.init();
  if (ok) {
    quizEngine.startNewRound();
  }
}

init();
