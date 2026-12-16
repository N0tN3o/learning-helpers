import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/map.css';
import './styles/components.css';

import * as packRegistry from './data/packRegistry.js';
import { applyI18nToDom, t } from './i18n/index.js';
import {
  buildDeckShareUrl,
  extractDeckTokenFromHash,
  loadDeck,
} from './deck/deckService.js';
import {
  DEFAULT_SETTINGS,
  createState,
  matchesFilter,
  switchPackState,
  toActiveDeck,
} from './state/store.js';
import {
  clearAllStorage,
  loadActivePackId,
  loadProgress,
  loadSettings,
  saveProgress,
  saveSettings,
} from './state/storage.js';
import { getDomRefs } from './ui/dom.js';
import { createHud } from './ui/hud.js';
import { createSidebar } from './ui/sidebar.js';
import { createDeckBuilder } from './ui/deckBuilder.js';
import { createMapView } from './map/mapView.js';
import { createQuizEngine } from './quiz/quizEngine.js';

// Resolve initial deck / pack (URL share hash takes priority)
const initialHashToken = extractDeckTokenFromHash(window.location.hash);
const sharedDeckOnBoot = initialHashToken
  ? loadDeck({ type: 'url', hash: window.location.hash }, packRegistry)
  : null;
const invalidShareHashOnBoot = Boolean(initialHashToken && !sharedDeckOnBoot);

const initialPack = sharedDeckOnBoot
  ? packRegistry.getPackById(sharedDeckOnBoot.packId)
  : packRegistry.getPackById(loadActivePackId(packRegistry));

const savedSettings = loadSettings(initialPack);
const savedProgress = loadProgress(initialPack.id, initialPack);

const restoredLocalDeck =
  !sharedDeckOnBoot && savedSettings.activeDeckId
    ? loadDeck(
        { type: 'local', packId: initialPack.id, deckId: savedSettings.activeDeckId },
        packRegistry
      )
    : null;

const initialDeck = sharedDeckOnBoot || restoredLocalDeck;
const state = createState(initialPack, savedSettings, savedProgress, initialDeck);

const dom = getDomRefs();
const hud = createHud({ dom, state });

let quizEngine = null;
let deckBuilder = null;

function persistSettings() {
  saveSettings(state);
}

function persistProgress() {
  saveProgress(state.pack.id, state);
}

function clearDeckHash() {
  if (extractDeckTokenFromHash(window.location.hash)) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

async function copyShareUrl(deck) {
  try {
    const url = buildDeckShareUrl(deck, state.pack, window.location.href);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      hud.showToast('info', t('toast.linkCopiedTitle'), t('toast.linkCopiedSub'), 3200);
    } else {
      window.prompt(t('toast.linkCopyFallbackTitle'), url);
    }
  } catch (_) {
    try {
      const url = buildDeckShareUrl(deck, state.pack, window.location.href);
      window.prompt(t('toast.linkCopyFallbackTitle'), url);
    } catch (_err) {
      hud.showToast('wrong', t('deck.needOneItem'), '', 2000);
    }
  }
}

function clearStaleStudySelection() {
  if (!state.selectedStudyId) return;
  const feat = state.features.find((f) => f.id === state.selectedStudyId);
  if (!feat || !matchesFilter(state, feat)) {
    state.selectedStudyId = null;
    hud.hideStudyDetail();
  }
}

function handleFilterChange() {
  state.hoveredId = null;
  hud.handleFeatureHover(null, null, false);
  clearStaleStudySelection();
  persistSettings();

  if (state.mode === 'study') {
    state.quizFiltersDirty = true;
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
  } else {
    quizEngine.startNewRound();
  }
}

const sidebar = createSidebar({
  dom,
  state,
  onFilterChange: handleFilterChange,
  onStudySelect: (feature) => quizEngine.selectStudyFeature(feature, null, true),
});

const mapView = createMapView({
  dom,
  state,
  pack: initialPack,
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
  dom.packSelect.value = state.pack.id;
  dom.continentSelect.value = state.selectedContinent;
  dom.toggleFocusMode.checked = state.focusMode;
  dom.toggleContinentHint.checked = state.showContinentHint;
  dom.toggleBorders.checked = state.showBorders;
  dom.toggleSound.checked = state.soundEnabled;

  const opacityPct = Math.round(state.baseOpacity * 100);
  dom.opacitySlider.value = String(opacityPct);
  dom.opacityValue.textContent = `${opacityPct}%`;
}

function refreshPackUI() {
  hud.renderPackHeaderAndLegend();
  sidebar.renderPackSelector(packRegistry.getAllPacks(), state.pack.id);
  sidebar.renderContinentOptions();
  sidebar.renderCategoryPills();
  sidebar.renderSubcategoryPills();
  deckBuilder.renderSidebarDecks();
  syncControlsFromState();
}

function activateDeck(deck, reason = 'loaded') {
  state.activeDeck = toActiveDeck(deck);
  state.practiceSubsetIds = null;
  state.selectedCat = 'all';
  state.selectedSubcat = 'all';
  state.selectedContinent = 'all';
  state.selectedStudyId = null;
  state.hoveredId = null;
  dom.studySearchInput.value = '';
  hud.hideStudyDetail();
  hud.handleFeatureHover(null, null, false);

  if (!deck.isShared) {
    clearDeckHash();
  }
  refreshPackUI();
  persistSettings();
  quizEngine.startNewRound();

  const count = state.activeDeck ? state.activeDeck.featureIds.size : state.features.length;
  if (reason === 'saved') {
    hud.showToast(
      'correct',
      t('toast.deckSavedTitle', { name: deck.name }),
      t('toast.deckSavedSub', { count }),
      2800
    );
  } else if (reason === 'shared') {
    hud.showToast(
      'info',
      t('toast.deckSharedLoadedTitle', { name: deck.name }),
      t('toast.deckSharedLoadedSub', { count }),
      3600
    );
  } else {
    hud.showToast(
      'info',
      t('toast.deckLoadedTitle', { name: deck.name }),
      t('toast.deckLoadedSub', { count }),
      2400
    );
  }
  sidebar.closeMobileSidebar();
}

function renameActiveDeck(deck) {
  if (!state.activeDeck) return;
  state.activeDeck.name = deck.name;
  deckBuilder.renderSidebarDecks();
  hud.updateHUD();
  hud.showToast(
    'correct',
    t('toast.deckRenamedTitle', { name: deck.name }),
    t('toast.deckRenamedSub'),
    2400
  );
}

function exitActiveDeck() {
  state.activeDeck = null;
  state.practiceSubsetIds = null;
  state.selectedCat = 'all';
  state.selectedSubcat = 'all';
  state.selectedContinent = 'all';
  state.selectedStudyId = null;
  state.hoveredId = null;
  dom.studySearchInput.value = '';
  hud.hideStudyDetail();
  hud.handleFeatureHover(null, null, false);
  clearDeckHash();
  refreshPackUI();
  persistSettings();
  quizEngine.startNewRound();
  hud.showToast('info', t('toast.deckExitedTitle'), t('toast.deckExitedSub'), 2200);
}

function clearAllFilters() {
  state.activeDeck = null;
  state.practiceSubsetIds = null;
  state.selectedCat = 'all';
  state.selectedSubcat = 'all';
  state.selectedContinent = 'all';
  clearDeckHash();
  refreshPackUI();
  persistSettings();
  quizEngine.startNewRound();
}

function switchPack(packId, { deck = null, reason = null, shouldClearHash = true } = {}) {
  const newPack = packRegistry.getPackById(packId);
  persistProgress();
  quizEngine.clearPendingAdvance();
  deckBuilder.closeModal();
  hud.hideStudyDetail();
  hud.handleFeatureHover(null, null, false);
  dom.studySearchInput.value = '';

  if (shouldClearHash) clearDeckHash();

  const nextProgress = loadProgress(newPack.id, newPack);

  // When switching packs manually (no explicit deck), restore target pack's saved round scope if valid
  let targetDeck = deck;
  let restoredFilters = null;
  if (!targetDeck && nextProgress.activeRound && !nextProgress.activeRound.isSharedDeck) {
    const ar = nextProgress.activeRound;
    const savedDeck = ar.deckId
      ? loadDeck({ type: 'local', packId: newPack.id, deckId: ar.deckId }, packRegistry)
      : null;

    if (!ar.deckId || savedDeck) {
      targetDeck = savedDeck;
      const validCat =
        ar.selectedCat === 'all' || Boolean(newPack.categories[ar.selectedCat])
          ? ar.selectedCat
          : 'all';
      const validSubcat =
        ar.selectedSubcat === 'all' ||
        (newPack.subcategories?.[ar.selectedSubcat] &&
          newPack.subcategories[ar.selectedSubcat].parentCat === validCat)
          ? ar.selectedSubcat
          : 'all';
      const validCont =
        ar.selectedContinent === 'all' || newPack.continents.includes(ar.selectedContinent)
          ? ar.selectedContinent
          : 'all';
      restoredFilters = {
        selectedCat: validCat,
        selectedSubcat: validSubcat,
        selectedContinent: validCont,
      };
    }
  }

  switchPackState(state, newPack, nextProgress, targetDeck);
  if (restoredFilters) {
    state.selectedCat = restoredFilters.selectedCat;
    state.selectedSubcat = restoredFilters.selectedSubcat;
    state.selectedContinent = restoredFilters.selectedContinent;
  }

  mapView.setPack(newPack);
  mapView.zoomReset();
  refreshPackUI();
  persistSettings();

  if (deck) {
    quizEngine.startNewRound();
    if (reason === 'shared') {
      hud.showToast(
        'info',
        t('toast.deckSharedLoadedTitle', { name: deck.name }),
        t('toast.deckSharedLoadedSub', { count: deck.featureIds.length }),
        3600
      );
    }
  } else {
    const restored = quizEngine.restoreRound(nextProgress.activeRound);
    if (!restored) {
      quizEngine.startNewRound();
    } else if (state.foundIds.size > 0 || state.totalClicks > 0) {
      hud.showToast(
        'info',
        t('toast.resumedTitle'),
        t('toast.resumedSub', { found: state.foundIds.size, total: state.roundPool.length }),
        2400
      );
    }
  }
}

deckBuilder = createDeckBuilder({
  dom,
  state,
  onActivateDeck: (deck, reason) => activateDeck(deck, reason),
  onRenameActiveDeck: (deck) => renameActiveDeck(deck),
  onExitDeck: () => exitActiveDeck(),
  onShareDeck: (deck) => copyShareUrl(deck),
  onNotify: (type, title, sub) => hud.showToast(type, title, sub, 2400),
});

function setMode(mode, shouldPersist = true) {
  if (mode === state.mode && shouldPersist) return;
  if (mode === 'study') {
    quizEngine.flushPendingAdvance();
  }

  state.mode = mode;
  hud.setModeUI(mode);

  if (mode === 'quiz' && state.quizFiltersDirty) {
    quizEngine.startNewRound();
  } else {
    mapView.updateFeatureVisuals();
    hud.updateHUD();
    if (mode === 'study') {
      sidebar.updateStudyList();
      if (state.selectedStudyId) {
        const feat = state.features.find((f) => f.id === state.selectedStudyId);
        if (feat && matchesFilter(state, feat)) hud.showStudyDetail(feat);
      }
    }
  }

  if (shouldPersist) persistSettings();
}

function resetAllSavedData() {
  const confirmed = window.confirm(t('confirm.resetStorage'));
  if (!confirmed) return;

  clearAllStorage();
  clearDeckHash();
  deckBuilder.closeModal();
  hud.hideStudyDetail();
  hud.handleFeatureHover(null, null, false);
  dom.studySearchInput.value = '';

  const defaultPack = packRegistry.getPackById(packRegistry.DEFAULT_PACK_ID);
  Object.assign(state, DEFAULT_SETTINGS);
  switchPackState(state, defaultPack, null, null);

  mapView.setPack(defaultPack);
  mapView.setBordersVisible(state.showBorders);
  mapView.zoomReset();
  refreshPackUI();
  setMode(state.mode, false);
  quizEngine.startNewRound();
  hud.showToast('info', t('toast.storageResetTitle'), t('toast.storageResetSub'), 2600);
  sidebar.closeMobileSidebar();
}

function handleHashChange() {
  const token = extractDeckTokenFromHash(window.location.hash);
  if (!token) {
    if (state.activeDeck?.isShared) {
      exitActiveDeck();
    }
    return;
  }
  const decoded = loadDeck({ type: 'url', hash: window.location.hash }, packRegistry);
  if (!decoded) {
    clearDeckHash();
    hud.showToast('wrong', t('toast.deckInvalidLinkTitle'), t('toast.deckInvalidLinkSub'), 3200);
    return;
  }
  deckBuilder.closeModal();
  if (decoded.packId !== state.pack.id) {
    switchPack(decoded.packId, { deck: decoded, reason: 'shared', shouldClearHash: false });
  } else {
    activateDeck(decoded, 'shared');
  }
}

function bindEvents() {
  dom.btnToggleSidebar.addEventListener('click', () => sidebar.toggleSidebar());
  dom.sidebarBackdrop.addEventListener('click', () => sidebar.closeMobileSidebar());
  window.addEventListener('resize', () => sidebar.syncResponsiveState());
  window.addEventListener('hashchange', handleHashChange);

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (deckBuilder.isOpen()) {
      deckBuilder.closeModal();
    } else if (hud.isSummaryModalOpen()) {
      hud.hideSummaryModal();
    } else if (!dom.studyDetailCard.classList.contains('is-hidden')) {
      state.selectedStudyId = null;
      hud.hideStudyDetail();
      mapView.updateFeatureVisuals();
      sidebar.syncStudySelection();
    } else {
      sidebar.closeMobileSidebar();
    }
  });

  dom.btnSummaryClose.addEventListener('click', () => hud.hideSummaryModal());
  dom.summaryModal.addEventListener('click', (e) => {
    if (e.target === dom.summaryModal) {
      hud.hideSummaryModal();
    }
  });

  dom.packSelect.addEventListener('change', (e) => {
    switchPack(e.target.value);
    sidebar.closeMobileSidebar();
  });

  deckBuilder.bindModalEvents();

  dom.btnModeQuiz.addEventListener('click', () => setMode('quiz'));
  dom.btnModeStudy.addEventListener('click', () => setMode('study'));

  dom.continentSelect.addEventListener('change', (e) => {
    if (e.target.value === state.selectedContinent) return;
    state.selectedContinent = e.target.value;
    sidebar.renderCategoryPills();
    sidebar.renderSubcategoryPills();
    handleFilterChange();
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
    mapView.updateFeatureVisuals();
  });

  dom.opacitySlider.addEventListener('change', () => {
    persistSettings();
  });

  dom.btnReopenSummary.addEventListener('click', () => hud.showSummaryModal());
  dom.btnClearFilters.addEventListener('click', () => clearAllFilters());

  dom.btnShowHint.addEventListener('click', () => {
    if (!state.currentTarget || state.isAdvancing) return;
    quizEngine.activateHint(true);
    hud.showToast(
      'hint',
      t('toast.hintTitle', { name: state.currentTarget.name }),
      t('toast.hintSub'),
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
    if (missed.length > 0) {
      quizEngine.startNewRound(missed, { isPracticeMissed: true });
    }
  });

  dom.studySearchInput.addEventListener('input', () => sidebar.updateStudyList());
  dom.btnStudySearchClear.addEventListener('click', () => {
    dom.studySearchInput.value = '';
    sidebar.updateStudyList();
    dom.studySearchInput.focus();
  });

  dom.btnStudyDetailZoom.addEventListener('click', () => {
    if (!state.selectedStudyId) return;
    const feat = state.features.find((f) => f.id === state.selectedStudyId);
    if (feat) mapView.zoomToFeature(feat);
  });

  dom.btnStudyDetailClose.addEventListener('click', () => {
    state.selectedStudyId = null;
    hud.hideStudyDetail();
    mapView.updateFeatureVisuals();
    sidebar.syncStudySelection();
  });

  dom.zoomPillsBar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-region]');
    if (!btn) return;
    mapView.zoomToRegion(btn.dataset.region);
  });

  dom.btnZoomIn.addEventListener('click', () => mapView.zoomIn());
  dom.btnZoomOut.addEventListener('click', () => mapView.zoomOut());
  dom.btnZoomReset.addEventListener('click', () => mapView.zoomReset());
}

async function init() {
  applyI18nToDom();
  refreshPackUI();
  sidebar.syncResponsiveState();
  hud.setModeUI(state.mode);

  const ok = await mapView.init();
  if (!ok) return;

  // Bind interactive controls only after the map atlas finishes loading
  bindEvents();

  if (sharedDeckOnBoot) {
    quizEngine.startNewRound();
    hud.showToast(
      'info',
      t('toast.deckSharedLoadedTitle', { name: sharedDeckOnBoot.name }),
      t('toast.deckSharedLoadedSub', { count: sharedDeckOnBoot.featureIds.length }),
      3600
    );
    return;
  }

  if (invalidShareHashOnBoot) {
    clearDeckHash();
    if (!quizEngine.restoreRound(savedProgress.activeRound)) {
      quizEngine.startNewRound();
    }
    hud.showToast('wrong', t('toast.deckInvalidLinkTitle'), t('toast.deckInvalidLinkSub'), 3200);
    return;
  }

  const restored = quizEngine.restoreRound(savedProgress.activeRound);
  if (restored) {
    if (state.foundIds.size > 0 || state.totalClicks > 0) {
      hud.showToast(
        'info',
        t('toast.resumedTitle'),
        t('toast.resumedSub', { found: state.foundIds.size, total: state.roundPool.length }),
        2400
      );
    }
  } else {
    quizEngine.startNewRound();
  }
}

init();
