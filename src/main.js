import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/map.css';
import './styles/components.css';
import './styles/hub.css';

import * as packRegistry from './data/packRegistry.js';
import * as subjectRegistry from './data/subjectRegistry.js';
import * as examTracks from './data/examTracks.js';
import {
  featureMatchesLevel,
  isValidEducationLevel,
} from './data/educationLevels.js';
import { buildRouteHash, parseHashRoute } from './router/hashRouter.js';
import { applyI18nToDom, t } from './i18n/index.js';
import {
  buildDeckShareUrl,
  extractDeckTokenFromHash,
  loadDeck,
} from './deck/deckService.js';
import {
  EXAM_COUNT_PRESETS,
  EXAM_FIXED_MINUTE_PRESETS,
  EXAM_TIERS,
  PRACTICE_PRESETS,
  detectPracticeTier,
  formatDuration,
  getEffectiveRules,
  resolveEffectiveExamCount,
  resolveExamTimeLimitSec,
  sanitizeExamFixedTimeSec,
  sanitizeExamQuestionCount,
  sanitizeExamTimerMode,
} from './quiz/difficulty.js';
import { getWeakFeatures } from './quiz/spacedRepetition.js';
import {
  createState,
  getFilteredFeatures,
  getPackScopedFeatures,
  isExamRunning,
  isReverseMode,
  matchesFilter,
  switchPackState,
  toActiveDeck,
} from './state/store.js';
import { escapeHtml } from './utils/text.js';
import {
  buildRoundSessionKey,
  clearProgressStorage,
  loadActivePackId,
  loadProgress,
  loadSettings,
  removeSavedActiveRound,
  saveProgress,
  saveSettings,
} from './state/storage.js';
import { getDomRefs } from './ui/dom.js';
import { createHud } from './ui/hud.js';
import { createSidebar } from './ui/sidebar.js';
import { createDeckBuilder } from './ui/deckBuilder.js';
import { createMapView } from './map/mapView.js';
import { createQuizEngine } from './quiz/quizEngine.js';
import { setIcon } from './utils/icons.js';

// Resolve initial deck / pack (URL share hash or allow-listed workspace route takes priority)
const initialHashToken = extractDeckTokenFromHash(window.location.hash);
const sharedDeckOnBoot = initialHashToken
  ? loadDeck({ type: 'url', hash: window.location.hash }, packRegistry)
  : null;
const invalidShareHashOnBoot = Boolean(initialHashToken && !sharedDeckOnBoot);

const initialRouteOnBoot = __FEATURE_SUITE_HUB__
  ? parseHashRoute(window.location.hash, { subjectRegistry, packRegistry, examTracks })
  : null;

const initialPack = sharedDeckOnBoot
  ? packRegistry.getPackById(sharedDeckOnBoot.packId)
  : initialRouteOnBoot?.view === 'workspace'
    ? packRegistry.getPackById(initialRouteOnBoot.packId)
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
let mapInitialized = false;
let mapInitPromise = null;
let currentView = 'workspace';
let hubController = null;
let pendingHubLaunch = null;
let examConfirmDraft = null;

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

function confirmLeaveRunningExam() {
  if (!isExamRunning(state)) return true;
  return window.confirm(t('confirm.abortExam'));
}

async function copyShareUrl(deck, targetPack = state.pack) {
  try {
    const url = buildDeckShareUrl(deck, targetPack, window.location.href);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      hud.showToast('info', t('toast.linkCopiedTitle'), t('toast.linkCopiedSub'), 3200);
    } else {
      window.prompt(t('toast.linkCopyFallbackTitle'), url);
    }
  } catch (_) {
    try {
      const url = buildDeckShareUrl(deck, targetPack, window.location.href);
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

function restoreOrStartPracticeForCurrentScope() {
  const stored = loadProgress(state.pack.id, state.pack);
  const scopeKey = buildRoundSessionKey({
    ...state,
    practiceSubsetIds: null,
    weakSubsetMode: false,
    skippedSubsetMode: false,
  });
  const match = stored.activeRounds?.[scopeKey];
  if (match && quizEngine.restoreRound(match)) {
    if (
      state.foundIds.size > 0 ||
      state.totalClicks > 0 ||
      state.everSkippedIds.size > 0 ||
      state.skippedReviewGate
    ) {
      hud.showToast(
        'info',
        t('toast.resumedTitle'),
        t('toast.resumedSub', { found: state.foundIds.size, total: state.roundPool.length }),
        2400
      );
    }
    return;
  }
  quizEngine.startNewRound();
}

function handleFilterChange() {
  if (isExamRunning(state)) return;

  state.hoveredId = null;
  hud.handleFeatureHover(null, null, false);
  clearStaleStudySelection();
  persistSettings();
  sidebar.renderDifficultyControls();

  if (state.mode === 'study') {
    state.quizFiltersDirty = true;
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
  } else if (state.mode === 'exam') {
    state.quizFiltersDirty = true;
    quizEngine.prepareExamIdle();
  } else {
    restoreOrStartPracticeForCurrentScope();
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
  if (dom.levelSelect) {
    dom.levelSelect.value = state.selectedLevel || 'all';
  }
  dom.continentSelect.value = state.selectedContinent;
  dom.toggleCategoryBadge.checked = state.practiceRules.showCategoryBadge;
  dom.toggleContinentHint.checked = state.practiceRules.showContinentHint;
  dom.toggleBorders.checked = state.practiceRules.showBorders;
  dom.toggleUniformColor.checked = state.practiceRules.uniformColor;
  dom.toggleAutoHint.checked = state.practiceRules.autoHintOnWrong;
  dom.toggleSmartOrder.checked = state.smartOrder;
  dom.toggleExamTimer.checked = state.examTimerMode !== 'off';
  dom.toggleFocusMode.checked = state.focusMode;
  dom.toggleSound.checked = state.soundEnabled;
  dom.toggleDarkMode.checked = state.theme === 'dark';
  if (dom.btnToggleColorblind) {
    dom.btnToggleColorblind.classList.toggle('is-active', state.colorblindMode);
    dom.btnToggleColorblind.setAttribute('aria-pressed', String(state.colorblindMode));
  }

  const opacityPct = Math.round(state.baseOpacity * 100);
  dom.opacitySlider.value = String(opacityPct);
  dom.opacityValue.textContent = `${opacityPct}%`;
  if (dom.opacityPillValue) {
    dom.opacityPillValue.textContent = `${opacityPct}%`;
  }
}

function applyAppearance({ redrawMap = true } = {}) {
  const isDark = state.theme === 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  document.documentElement.dataset.palette = state.colorblindMode ? 'colorblind' : 'default';

  if (dom.themeIcon) {
    setIcon(dom.themeIcon, isDark ? 'sun' : 'moon');
  }
  if (dom.btnToggleTheme) {
    dom.btnToggleTheme.setAttribute('aria-pressed', String(isDark));
  }
  if (dom.toggleDarkMode) {
    dom.toggleDarkMode.checked = isDark;
  }
  if (dom.btnToggleColorblind) {
    dom.btnToggleColorblind.classList.toggle('is-active', state.colorblindMode);
    dom.btnToggleColorblind.setAttribute('aria-pressed', String(state.colorblindMode));
  }

  if (redrawMap) {
    if (mapInitialized) {
      mapView.refreshPalette();
    }
    hud.renderLegend();
    hud.updateHUD();
    sidebar.renderCategoryPills();
    sidebar.updateStudyList();
    deckBuilder.refreshColors();
    if (hubController) {
      hubController.syncAppearance();
    }
  }
}

function setQuestionType(nextType) {
  if (isExamRunning(state)) return;
  if (!['find', 'identify-choice', 'identify-type'].includes(nextType)) return;
  if (nextType === state.questionType) return;

  const wasReverse = isReverseMode(state);
  state.questionType = nextType;
  persistSettings();
  sidebar.renderDifficultyControls();
  hud.renderLegend();

  if (wasReverse && nextType === 'find') {
    mapView.zoomReset();
  }

  if (state.mode === 'exam') {
    quizEngine.prepareExamIdle();
  } else if (state.mode === 'practice') {
    quizEngine.startNewRound();
  } else {
    state.quizFiltersDirty = true;
    hud.updateHUD();
    mapView.updateFeatureVisuals();
  }
}

function refreshPackUI() {
  hud.renderPackHeaderAndLegend();
  sidebar.renderPackSelector(packRegistry.getPacksInGroup(state.pack), state.pack.id);
  sidebar.renderLevelOptions();
  sidebar.renderContinentOptions();
  sidebar.renderCategoryPills();
  sidebar.renderSubcategoryPills();
  sidebar.renderDifficultyControls();
  deckBuilder.renderSidebarDecks();
  syncControlsFromState();
}

function applyPracticeRuleChange() {
  state.practiceTier = detectPracticeTier(state.practiceRules);
  state.pendingSpellcheck = null;
  hud.closeTypeSuggestions();
  syncControlsFromState();
  sidebar.renderDifficultyControls();
  hud.renderLegend();
  hud.updateHUD();
  mapView.updateFeatureVisuals();
  persistSettings();
}

function setPracticeTier(tierId) {
  const preset = PRACTICE_PRESETS[tierId];
  if (!preset) return;
  state.practiceRules = {
    showCategoryBadge: preset.showCategoryBadge,
    showContinentHint: preset.showContinentHint,
    showBorders: preset.showBorders,
    uniformColor: preset.uniformColor,
    autoHintOnWrong: preset.autoHintOnWrong,
  };
  applyPracticeRuleChange();
}

function setExamTier(tierId) {
  if (isExamRunning(state)) return;
  if (!EXAM_TIERS[tierId]) return;
  state.examTier = tierId;
  state.pendingSpellcheck = null;
  hud.closeTypeSuggestions();
  if (state.mode === 'exam' && state.examStatus === 'finished') {
    quizEngine.prepareExamIdle();
  }
  sidebar.renderDifficultyControls();
  hud.renderLegend();
  hud.updateHUD();
  mapView.updateFeatureVisuals();
  persistSettings();
}

function activateDeck(deck, reason = 'loaded') {
  if (isExamRunning(state)) return;

  state.activeDeck = toActiveDeck(deck);
  state.practiceSubsetIds = null;
  state.weakSubsetMode = false;
  state.skippedSubsetMode = false;
  state.practiceSnapshot = null;
  state.selectedLevel = 'all';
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

  if (state.mode === 'exam') {
    state.quizFiltersDirty = true;
    quizEngine.prepareExamIdle();
  } else if (state.mode === 'study') {
    state.quizFiltersDirty = true;
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
  } else {
    quizEngine.startNewRound();
  }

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
  if (isExamRunning(state)) return;

  state.activeDeck = null;
  state.practiceSubsetIds = null;
  state.weakSubsetMode = false;
  state.skippedSubsetMode = false;
  state.practiceSnapshot = null;
  state.selectedLevel = 'all';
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

  if (state.mode === 'exam') {
    state.quizFiltersDirty = true;
    quizEngine.prepareExamIdle();
  } else if (state.mode === 'study') {
    state.quizFiltersDirty = true;
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
  } else {
    quizEngine.startNewRound();
  }
  hud.showToast('info', t('toast.deckExitedTitle'), t('toast.deckExitedSub'), 2200);
}

function clearAllFilters() {
  if (isExamRunning(state)) return;

  state.activeDeck = null;
  state.practiceSubsetIds = null;
  state.weakSubsetMode = false;
  state.skippedSubsetMode = false;
  state.practiceSnapshot = null;
  state.selectedLevel = 'all';
  state.selectedCat = 'all';
  state.selectedSubcat = 'all';
  state.selectedContinent = 'all';
  clearDeckHash();
  refreshPackUI();
  persistSettings();

  if (state.mode === 'exam') {
    state.quizFiltersDirty = true;
    quizEngine.prepareExamIdle();
  } else if (state.mode === 'study') {
    state.quizFiltersDirty = true;
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
  } else {
    quizEngine.startNewRound();
  }
}

function restoreStartedRoundContext(pack, ar) {
  state.mode = 'practice';
  hud.setModeUI('practice');

  if (!ar || typeof ar !== 'object') {
    return null;
  }

  const validQtype =
    ar.questionType === 'find' ||
    ar.questionType === 'identify-choice' ||
    ar.questionType === 'identify-type'
      ? ar.questionType
      : 'find';
  state.questionType = validQtype;
  state.selectedLevel = isValidEducationLevel(ar.selectedLevel) ? ar.selectedLevel : 'all';

  const savedDeck = ar.deckId
    ? loadDeck({ type: 'local', packId: pack.id, deckId: ar.deckId }, packRegistry)
    : null;
  if (ar.deckId && !savedDeck) {
    return null;
  }

  const validCat =
    ar.selectedCat === 'all' || Boolean(pack.categories[ar.selectedCat]) ? ar.selectedCat : 'all';
  const validSubcat =
    ar.selectedSubcat === 'all' ||
    (pack.subcategories?.[ar.selectedSubcat] &&
      pack.subcategories[ar.selectedSubcat].parentCat === validCat)
      ? ar.selectedSubcat
      : 'all';
  const validCont =
    ar.selectedContinent === 'all' || pack.continents.includes(ar.selectedContinent)
      ? ar.selectedContinent
      : 'all';

  return {
    deck: savedDeck,
    selectedCat: validCat,
    selectedSubcat: validSubcat,
    selectedContinent: validCont,
  };
}

function switchPack(
  packId,
  {
    deck = null,
    reason = null,
    shouldClearHash = true,
    resumeActiveRound = false,
    sessionKey = null,
    persistPrevious = true,
  } = {}
) {
  if (!confirmLeaveRunningExam()) {
    dom.packSelect.value = state.pack.id;
    return;
  }

  const newPack = packRegistry.getPackById(packId);
  if (isExamRunning(state)) {
    quizEngine.abortExam(true);
  }
  if (persistPrevious) {
    quizEngine.flushPendingAdvance();
    persistProgress();
  }
  quizEngine.clearTimers();
  sidebar.setExamLocked(false);
  deckBuilder.closeModal();
  hud.hideStudyDetail();
  hud.handleFeatureHover(null, null, false);
  dom.studySearchInput.value = '';

  if (shouldClearHash) {
    if (__FEATURE_SUITE_HUB__) {
      const nextHash = buildRouteHash({
        view: 'workspace',
        subjectId: newPack.subject,
        packId: newPack.id,
      });
      window.history.replaceState(null, '', window.location.pathname + window.location.search + nextHash);
    } else {
      clearDeckHash();
    }
  }

  const nextProgress = loadProgress(newPack.id, newPack);
  const matchedRound =
    resumeActiveRound
      ? (sessionKey && nextProgress.activeRounds?.[sessionKey]) || nextProgress.activeRound
      : nextProgress.activeRounds?.[
          buildRoundSessionKey({
            activeDeck: deck ? toActiveDeck(deck) : null,
            selectedLevel: state.selectedLevel,
            selectedCat: 'all',
            selectedSubcat: 'all',
            selectedContinent: 'all',
            questionType: state.questionType,
          })
        ] || nextProgress.activeRound;

  let targetDeck = deck;
  let restoredFilters = null;
  if (resumeActiveRound && !targetDeck && matchedRound && !matchedRound.isSharedDeck) {
    const ctx = restoreStartedRoundContext(newPack, matchedRound);
    if (ctx) {
      targetDeck = ctx.deck;
      restoredFilters = {
        selectedCat: ctx.selectedCat,
        selectedSubcat: ctx.selectedSubcat,
        selectedContinent: ctx.selectedContinent,
      };
    }
  } else if (
    !targetDeck &&
    matchedRound &&
    !matchedRound.isSharedDeck &&
    (matchedRound.questionType || 'find') === state.questionType &&
    (matchedRound.selectedLevel || 'all') === (state.selectedLevel || 'all')
  ) {
    const ar = matchedRound;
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

  if (state.mode === 'exam') {
    quizEngine.prepareExamIdle();
    if (deck && reason === 'shared') {
      hud.showToast(
        'info',
        t('toast.deckSharedLoadedTitle', { name: deck.name }),
        t('toast.deckSharedLoadedSub', { count: deck.featureIds.length }),
        3600
      );
    }
    return;
  }

  if (state.mode === 'study') {
    hud.renderLegend();
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    if (deck && reason === 'shared') {
      hud.showToast(
        'info',
        t('toast.deckSharedLoadedTitle', { name: deck.name }),
        t('toast.deckSharedLoadedSub', { count: deck.featureIds.length }),
        3600
      );
    }
    return;
  }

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
    const restored = quizEngine.restoreRound(matchedRound);
    if (!restored) {
      quizEngine.startNewRound();
    } else if (
      state.foundIds.size > 0 ||
      state.totalClicks > 0 ||
      state.everSkippedIds.size > 0 ||
      state.skippedReviewGate
    ) {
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
  onModalOpen: () => hud.hideToast(),
});

function setMode(mode, shouldPersist = true) {
  if (mode === state.mode && shouldPersist) return;

  if (!confirmLeaveRunningExam()) return;

  const prevMode = state.mode;
  if (prevMode === 'exam') {
    quizEngine.abortExam(true);
  } else if (mode === 'exam') {
    if (!state.quizFiltersDirty && (state.roundPool.length > 0 || state.currentTarget)) {
      quizEngine.capturePracticeSnapshot();
      persistProgress();
    }
  } else if (prevMode === 'practice') {
    quizEngine.flushPendingAdvance();
  }

  state.mode = mode;
  hud.setModeUI(mode);
  sidebar.renderDifficultyControls();
  syncControlsFromState();

  if (mode === 'exam') {
    quizEngine.prepareExamIdle();
  } else if (mode === 'practice') {
    if (prevMode === 'exam' || state.roundPool.length === 0) {
      const restoredSnap = quizEngine.restorePracticeSnapshot();
      if (!restoredSnap) {
        const stored = loadProgress(state.pack.id, state.pack);
        const storedRound =
          stored.activeRounds?.[buildRoundSessionKey(state)] || stored.activeRound;
        const restoredSaved = quizEngine.restoreRound(storedRound);
        if (!restoredSaved) {
          quizEngine.startNewRound();
        }
      }
    } else if (state.quizFiltersDirty) {
      quizEngine.startNewRound();
    } else {
      mapView.updateFeatureVisuals();
      hud.updateHUD();
      if (isReverseMode(state) && state.currentTarget) {
        quizEngine.focusCurrentTarget();
      }
    }
  } else {
    mapView.updateFeatureVisuals();
    hud.updateHUD();
    sidebar.updateStudyList();
    if (state.selectedStudyId) {
      const feat = state.features.find((f) => f.id === state.selectedStudyId);
      if (feat && matchesFilter(state, feat)) hud.showStudyDetail(feat);
    }
  }

  if (shouldPersist) persistSettings();
}

function resetSavedProgress() {
  if (isExamRunning(state)) return;
  const confirmed = window.confirm(t('confirm.resetStorage'));
  if (!confirmed) return;

  quizEngine.clearTimers();
  clearProgressStorage();
  hud.hideSummaryModal();
  hud.closeSkippedPopover();
  hud.closeGiveUpPopover();

  state.itemStats = {};
  state.lifetime = {
    completedRounds: 0,
    bestStreak: 0,
    bestAccuracy: 0,
    completedExams: 0,
    bestExamGrade: 0,
    bestExamAccuracy: 0,
  };
  state.practiceSnapshot = null;
  state.practiceSubsetIds = null;
  state.weakSubsetMode = false;
  state.skippedSubsetMode = false;
  state.quizFiltersDirty = false;
  state.roundScope = null;
  state.roundPool = [];
  state.queue = [];
  state.skippedQueue = [];
  state.currentTarget = null;
  state.foundIds = new Set();
  state.missedIds = new Set();
  state.skippedIds = new Set();
  state.everSkippedIds = new Set();
  state.firstTryIds = new Set();
  state.totalClicks = 0;
  state.correctClicks = 0;
  state.streak = 0;
  state.maxStreak = 0;
  state.wrongForCurrent = 0;
  state.hintActive = false;
  state.skippedReviewGate = false;
  state.skippedReviewStarted = false;

  if (state.mode === 'exam') {
    quizEngine.prepareExamIdle();
  } else if (state.mode === 'study') {
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
  } else {
    quizEngine.startNewRound();
  }

  sidebar.renderDifficultyControls();
  hud.updateHUD();
  hud.showToast('info', t('toast.storageResetTitle'), t('toast.storageResetSub'), 2800);
  sidebar.closeMobileSidebar();
}

async function ensureMapInitialized() {
  if (mapInitialized) return true;
  if (mapInitPromise) return mapInitPromise;
  mapInitPromise = (async () => {
    const ok = await mapView.init();
    if (ok) {
      mapInitialized = true;
      if (__FEATURE_PERF_LAB__ && new URLSearchParams(window.location.search).has('perf')) {
        import('./utils/perfLab.js').then(({ mountPerfLab }) => {
          mountPerfLab({ dom, state, mapView });
        });
      }
    } else {
      mapInitPromise = null;
    }
    return ok;
  })();
  return mapInitPromise;
}

function showHubView(route) {
  if (!__FEATURE_SUITE_HUB__ || !hubController || !dom.suiteHub) return;

  closeExamConfirmModal();
  if (currentView === 'workspace' && mapInitialized) {
    quizEngine.flushPendingAdvance();
    persistProgress();
    quizEngine.clearTimers();
    sidebar.setExamLocked(false);
    sidebar.closeMobileSidebar();
    deckBuilder.closeModal();
    hud.hideSummaryModal();
    hud.hideStudyDetail();
    hud.handleFeatureHover(null, null, false);
  }

  currentView = 'hub';
  document.body.classList.add('is-hub-view');
  dom.suiteHub.classList.remove('is-hidden');
  hubController.render(route);
  window.scrollTo(0, 0);
}

function bootInitialWorkspaceRound() {
  if (state.mode === 'exam') {
    quizEngine.prepareExamIdle();
    if (sharedDeckOnBoot) {
      hud.showToast(
        'info',
        t('toast.deckSharedLoadedTitle', { name: sharedDeckOnBoot.name }),
        t('toast.deckSharedLoadedSub', { count: sharedDeckOnBoot.featureIds.length }),
        3600
      );
    } else if (invalidShareHashOnBoot) {
      clearDeckHash();
      hud.showToast('wrong', t('toast.deckInvalidLinkTitle'), t('toast.deckInvalidLinkSub'), 3200);
    }
    return;
  }

  if (state.mode === 'study') {
    hud.renderLegend();
    hud.updateHUD();
    mapView.updateFeatureVisuals();
    sidebar.updateStudyList();
    if (sharedDeckOnBoot) {
      hud.showToast(
        'info',
        t('toast.deckSharedLoadedTitle', { name: sharedDeckOnBoot.name }),
        t('toast.deckSharedLoadedSub', { count: sharedDeckOnBoot.featureIds.length }),
        3600
      );
    } else if (invalidShareHashOnBoot) {
      clearDeckHash();
      hud.showToast('wrong', t('toast.deckInvalidLinkTitle'), t('toast.deckInvalidLinkSub'), 3200);
    }
    return;
  }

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
    if (
      state.foundIds.size > 0 ||
      state.totalClicks > 0 ||
      state.everSkippedIds.size > 0 ||
      state.skippedReviewGate
    ) {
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

async function enterWorkspace({
  packId = null,
  mode = null,
  deck = null,
  reason = null,
  examTier = null,
  examPresetLabel = null,
  autoStartExam = false,
  resumeActiveRound = false,
  sessionKey = null,
  isInitialBoot = false,
} = {}) {
  const wasInitialized = mapInitialized;
  const cameFromHub = currentView === 'hub';
  currentView = 'workspace';
  document.body.classList.remove('is-hub-view');
  if (dom.suiteHub) dom.suiteHub.classList.add('is-hidden');
  if (__FEATURE_SUITE_HUB__ && dom.btnBackToHub) {
    dom.btnBackToHub.classList.remove('is-hidden');
  }

  const ok = await ensureMapInitialized();
  if (!ok) return;

  if (examTier && EXAM_TIERS[examTier]) {
    state.examTier = examTier;
    sidebar.renderDifficultyControls();
  }

  const targetPackId = packId || state.pack.id;
  if (resumeActiveRound) {
    if (targetPackId !== state.pack.id) {
      switchPack(targetPackId, {
        shouldClearHash: false,
        resumeActiveRound: true,
        sessionKey,
        persistPrevious: !cameFromHub,
      });
      return;
    }
    const saved = loadProgress(state.pack.id, state.pack);
    const rawRound = (sessionKey && saved.activeRounds?.[sessionKey]) || saved.activeRound;
    const ar = rawRound && !rawRound.isSharedDeck ? rawRound : null;
    const ctx = restoreStartedRoundContext(state.pack, ar);
    if (ctx) {
      state.activeDeck = toActiveDeck(ctx.deck);
      state.selectedCat = ctx.selectedCat;
      state.selectedSubcat = ctx.selectedSubcat;
      state.selectedContinent = ctx.selectedContinent;
    }
    refreshPackUI();
    persistSettings();
    const restored = ar ? quizEngine.restoreRound(ar) : false;
    if (!restored) {
      quizEngine.startNewRound();
    } else if (
      state.foundIds.size > 0 ||
      state.totalClicks > 0 ||
      state.everSkippedIds.size > 0 ||
      state.skippedReviewGate
    ) {
      hud.showToast(
        'info',
        t('toast.resumedTitle'),
        t('toast.resumedSub', { found: state.foundIds.size, total: state.roundPool.length }),
        2400
      );
    }
    return;
  }

  if (
    !wasInitialized &&
    isInitialBoot &&
    targetPackId === state.pack.id &&
    !deck &&
    !mode &&
    !autoStartExam
  ) {
    bootInitialWorkspaceRound();
    return;
  }

  if (targetPackId !== state.pack.id) {
    if (mode && mode !== state.mode) {
      state.mode = mode;
      hud.setModeUI(state.mode);
    }
    switchPack(targetPackId, {
      deck,
      reason,
      shouldClearHash: false,
      persistPrevious: !cameFromHub,
    });
    if (autoStartExam && state.mode === 'exam') {
      quizEngine.startExam({ presetLabel: examPresetLabel });
    }
    return;
  }

  if (deck) {
    if (mode && mode !== state.mode) {
      state.mode = mode;
      hud.setModeUI(state.mode);
    }
    activateDeck(deck, reason || 'local');
    if (autoStartExam && state.mode === 'exam') {
      quizEngine.startExam({ presetLabel: examPresetLabel });
    }
    return;
  }

  if (mode && mode !== state.mode) {
    setMode(mode);
    if (autoStartExam && state.mode === 'exam') {
      quizEngine.startExam({ presetLabel: examPresetLabel });
    }
    return;
  }

  if (autoStartExam && state.mode === 'exam') {
    quizEngine.startExam({ presetLabel: examPresetLabel });
    return;
  }

  if (!wasInitialized) {
    bootInitialWorkspaceRound();
  } else if (
    state.mode === 'practice' &&
    (state.quizFiltersDirty ||
      state.roundPool.length === 0 ||
      !state.roundPool.every((f) => matchesFilter(state, f)))
  ) {
    refreshPackUI();
    restoreOrStartPracticeForCurrentScope();
  } else {
    mapView.updateFeatureVisuals();
    hud.updateHUD();
  }
}

function isExamConfirmModalOpen() {
  return Boolean(dom.examConfirmModal && !dom.examConfirmModal.classList.contains('is-hidden'));
}

function closeExamConfirmModal() {
  examConfirmDraft = null;
  if (dom.examConfirmModal) {
    dom.examConfirmModal.classList.add('is-hidden');
  }
}

function getPresetsForPack(packId, track = null) {
  const activeTrack = track || examTracks.getExamTracksForPack(packId)[0] || null;
  if (activeTrack && Array.isArray(activeTrack.presets) && activeTrack.presets.length > 0) {
    return activeTrack.presets;
  }
  return examTracks.GENERIC_EXAM_PRESETS;
}

function findMatchingPreset(draft) {
  if (!draft || !Array.isArray(draft.presets)) return null;
  for (const preset of draft.presets) {
    if (preset.packId && preset.packId !== draft.packId) continue;
    if (
      Array.isArray(preset.allowedLevels) &&
      preset.allowedLevels.length > 0 &&
      !preset.allowedLevels.includes(draft.selectedLevel)
    ) {
      continue;
    }
    if (sanitizeExamQuestionCount(preset.questionCount) !== draft.questionCount) continue;
    if (preset.timerMode && sanitizeExamTimerMode(preset.timerMode) !== draft.timerMode) continue;
    if (
      preset.timerMode === 'fixed' &&
      preset.fixedTimeSec &&
      sanitizeExamFixedTimeSec(preset.fixedTimeSec) !== draft.fixedTimeSec
    ) {
      continue;
    }
    if (preset.examTier && preset.examTier !== draft.examTier) continue;
    return preset;
  }
  return null;
}

function syncDraftPresetMatch() {
  if (!examConfirmDraft) return;
  const matched = findMatchingPreset(examConfirmDraft);
  examConfirmDraft.activePresetId = matched ? matched.id : null;
  examConfirmDraft.presetLabel = matched?.summaryLabelKey ? t(matched.summaryLabelKey) : null;
}

function applyPresetToDraft(preset) {
  if (!examConfirmDraft || !preset) return;
  if (preset.packId && packRegistry.hasPack(preset.packId)) {
    examConfirmDraft.packId = preset.packId;
    if (!examConfirmDraft.availablePacks.some((p) => p.id === preset.packId)) {
      examConfirmDraft.availablePacks.unshift(packRegistry.getPackById(preset.packId));
    }
  }
  if (preset.defaultLevel && isValidEducationLevel(preset.defaultLevel)) {
    if (Array.isArray(preset.allowedLevels) && preset.allowedLevels.length > 0) {
      if (!preset.allowedLevels.includes(examConfirmDraft.selectedLevel)) {
        examConfirmDraft.selectedLevel = preset.defaultLevel;
      }
    } else if (examConfirmDraft.selectedLevel === 'all') {
      examConfirmDraft.selectedLevel = preset.defaultLevel;
    }
  }
  examConfirmDraft.questionCount = sanitizeExamQuestionCount(preset.questionCount);
  examConfirmDraft.customCountActive = false;
  if (preset.timerMode) {
    examConfirmDraft.timerMode = sanitizeExamTimerMode(preset.timerMode);
  }
  if (preset.fixedTimeSec) {
    examConfirmDraft.fixedTimeSec = sanitizeExamFixedTimeSec(preset.fixedTimeSec);
  }
  if (preset.examTier && EXAM_TIERS[preset.examTier]) {
    examConfirmDraft.examTier = preset.examTier;
  }
  examConfirmDraft.activePresetId = preset.id;
  examConfirmDraft.presetLabel = preset.summaryLabelKey ? t(preset.summaryLabelKey) : null;
}

function syncExamConfirmModal() {
  if (!examConfirmDraft || !dom.examConfirmModal) return;
  const targetPack = packRegistry.getPackById(examConfirmDraft.packId);
  const draftLevel = examConfirmDraft.selectedLevel || 'all';
  const availableCount =
    !examConfirmDraft.fromHub && targetPack.id === state.pack.id
      ? getFilteredFeatures({ ...state, selectedLevel: draftLevel }).length
      : targetPack.features.filter((f) => featureMatchesLevel(f, draftLevel)).length;
  const effectiveCount = resolveEffectiveExamCount(availableCount, examConfirmDraft.questionCount);

  if (dom.examConfirmSubtitle) {
    dom.examConfirmSubtitle.textContent =
      effectiveCount > 0 && effectiveCount < availableCount
        ? t('examModal.subtitleSampled', {
            pack: targetPack.title,
            count: effectiveCount,
            available: availableCount,
          })
        : t('examModal.subtitle', {
            pack: targetPack.title,
            count: availableCount,
          });
  }

  if (dom.examConfirmPresetGroup && dom.examConfirmPresetBar) {
    const presets = examConfirmDraft.presets || [];
    dom.examConfirmPresetGroup.classList.toggle('is-hidden', presets.length === 0);
    dom.examConfirmPresetBar.innerHTML = presets
      .map((preset) => {
        const active = examConfirmDraft.activePresetId === preset.id;
        return `<button type="button" class="tier-pill${active ? ' is-active' : ''}" data-exam-preset="${escapeHtml(preset.id)}" aria-pressed="${String(active)}">${escapeHtml(t(preset.labelKey))}</button>`;
      })
      .join('');
  }

  if (dom.examConfirmPackGroup && dom.examConfirmPackSelect) {
    const showPackPicker = examConfirmDraft.availablePacks.length > 1;
    dom.examConfirmPackGroup.classList.toggle('is-hidden', !showPackPicker);
    if (showPackPicker) {
      dom.examConfirmPackSelect.innerHTML = examConfirmDraft.availablePacks
        .map((p) => {
          const cnt =
            !examConfirmDraft.fromHub && p.id === state.pack.id
              ? getFilteredFeatures({ ...state, selectedLevel: draftLevel }).length
              : p.features.filter((f) => featureMatchesLevel(f, draftLevel)).length;
          return `<option value="${escapeHtml(p.id)}"${p.id === targetPack.id ? ' selected' : ''}>${escapeHtml(p.title)} (${cnt})</option>`;
        })
        .join('');
      dom.examConfirmPackSelect.value = targetPack.id;
    }
  }

  if (dom.examConfirmLevelBar) {
    dom.examConfirmLevelBar.querySelectorAll('button[data-edu-level]').forEach((btn) => {
      const active = btn.dataset.eduLevel === draftLevel;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  const isPresetCount =
    examConfirmDraft.questionCount === 'all' ||
    EXAM_COUNT_PRESETS.includes(examConfirmDraft.questionCount);
  const showCustomCount =
    Boolean(examConfirmDraft.customCountActive) ||
    (!isPresetCount && examConfirmDraft.questionCount !== 'all');

  if (dom.examConfirmCountBar) {
    dom.examConfirmCountBar.querySelectorAll('button[data-exam-count]').forEach((btn) => {
      const val = btn.dataset.examCount;
      const active = showCustomCount
        ? val === 'custom'
        : val === String(examConfirmDraft.questionCount);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  if (dom.examConfirmCustomCountRow) {
    dom.examConfirmCustomCountRow.classList.toggle('is-hidden', !showCustomCount);
  }
  if (dom.examConfirmCustomCount && showCustomCount) {
    const numericVal =
      examConfirmDraft.questionCount === 'all'
        ? Math.max(1, availableCount)
        : examConfirmDraft.questionCount;
    if (document.activeElement !== dom.examConfirmCustomCount) {
      dom.examConfirmCustomCount.value = String(numericVal);
    }
  }

  if (dom.examConfirmQtypeBar) {
    dom.examConfirmQtypeBar.querySelectorAll('button[data-question-type]').forEach((btn) => {
      const active = btn.dataset.questionType === examConfirmDraft.questionType;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  if (dom.examConfirmTierBar) {
    dom.examConfirmTierBar.querySelectorAll('button[data-exam-tier]').forEach((btn) => {
      const active = btn.dataset.examTier === examConfirmDraft.examTier;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  const tier = EXAM_TIERS[examConfirmDraft.examTier] || EXAM_TIERS.medium;
  if (dom.examConfirmRules) {
    if (availableCount === 0) {
      dom.examConfirmRules.textContent = t('examModal.emptyPack');
    } else {
      const parts = [
        t('exam.ruleOneTry'),
        t('exam.ruleNoHint'),
        t('exam.ruleSkipAllowed'),
        tier.uniformColor ? t('exam.ruleMonochrome') : t('exam.ruleColored'),
        tier.showBorders ? t('exam.ruleBorders') : t('exam.ruleNoBorders'),
      ];
      if (targetPack.isCombined && effectiveCount < availableCount) {
        parts.push(t('examModal.ruleMixed'));
      }
      dom.examConfirmRules.textContent = parts.join(' • ');
    }
  }

  if (dom.examConfirmTimerBar) {
    dom.examConfirmTimerBar.querySelectorAll('button[data-timer-mode]').forEach((btn) => {
      const active = btn.dataset.timerMode === examConfirmDraft.timerMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  const isFixedTimer = examConfirmDraft.timerMode === 'fixed';
  if (dom.examConfirmFixedTimeRow) {
    dom.examConfirmFixedTimeRow.classList.toggle('is-hidden', !isFixedTimer);
  }
  const fixedMins = Math.max(1, Math.round(examConfirmDraft.fixedTimeSec / 60));
  if (dom.examConfirmFixedMinsBar) {
    dom.examConfirmFixedMinsBar.querySelectorAll('button[data-fixed-mins]').forEach((btn) => {
      const active =
        Number(btn.dataset.fixedMins) === fixedMins &&
        EXAM_FIXED_MINUTE_PRESETS.includes(fixedMins);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  if (
    dom.examConfirmFixedMinutes &&
    isFixedTimer &&
    document.activeElement !== dom.examConfirmFixedMinutes
  ) {
    dom.examConfirmFixedMinutes.value = String(fixedMins);
  }

  if (dom.examConfirmTimerBudget) {
    const limitSec = resolveExamTimeLimitSec({
      itemCount: effectiveCount,
      tierId: examConfirmDraft.examTier,
      timerMode: examConfirmDraft.timerMode,
      timerEnabled: examConfirmDraft.timerMode !== 'off',
      fixedTimeSec: examConfirmDraft.fixedTimeSec,
    });
    if (limitSec > 0 && examConfirmDraft.timerMode === 'fixed') {
      dom.examConfirmTimerBudget.textContent = t('exam.ruleFixedTime', {
        total: formatDuration(limitSec),
      });
    } else if (limitSec > 0) {
      dom.examConfirmTimerBudget.textContent = `(${formatDuration(limitSec)})`;
    } else {
      dom.examConfirmTimerBudget.textContent = t('exam.ruleUntimed');
    }
  }

  if (dom.btnExamConfirmStart) {
    dom.btnExamConfirmStart.disabled = availableCount === 0;
    dom.btnExamConfirmStart.textContent =
      effectiveCount > 0 && effectiveCount < availableCount
        ? t('examModal.startBtnCount', { count: effectiveCount })
        : t('examModal.startBtn');
  }
}

function openExamConfirmModal({ packId = null, trackId = null } = {}) {
  if (!dom.examConfirmModal || isExamRunning(state)) return;

  const fromHub = currentView === 'hub';
  const track = trackId && examTracks.hasExamTrack(trackId)
    ? examTracks.getExamTrackById(trackId)
    : null;

  let availablePacks = [];
  let selectedPackId = packId || state.pack.id;
  let presets = [];

  if (track) {
    const seen = new Set();
    const candidateIds = [
      ...(track.combinedPackId ? [track.combinedPackId] : []),
      ...track.packIds,
    ];
    for (const pid of candidateIds) {
      if (seen.has(pid) || !packRegistry.hasPack(pid)) continue;
      seen.add(pid);
      availablePacks.push(packRegistry.getPackById(pid));
    }
    if (!packId && availablePacks.length > 0) {
      selectedPackId = availablePacks[0].id;
    }
    presets = getPresetsForPack(selectedPackId, track);
  } else {
    const groupPacks = packRegistry.getPacksInGroup(state.pack);
    const seen = new Set();
    for (const p of groupPacks) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      availablePacks.push(p);
    }
    if (!seen.has(state.pack.id)) {
      availablePacks.unshift(state.pack);
    }
    presets = getPresetsForPack(selectedPackId);
  }

  const baseLevel = state.selectedLevel || 'all';
  const baseTimerMode = sanitizeExamTimerMode(state.examTimerMode, state.examTimerEnabled);

  examConfirmDraft = {
    packId: selectedPackId,
    availablePacks,
    presets,
    activePresetId: null,
    presetLabel: null,
    selectedLevel: baseLevel,
    questionCount: sanitizeExamQuestionCount(state.examQuestionCount),
    customCountActive: false,
    questionType: state.questionType,
    examTier: EXAM_TIERS[state.examTier] ? state.examTier : 'medium',
    timerMode: baseTimerMode,
    fixedTimeSec: sanitizeExamFixedTimeSec(state.examFixedTimeSec),
    fromHub,
  };

  if (track && presets.length > 0) {
    applyPresetToDraft(presets[0]);
  } else {
    syncDraftPresetMatch();
  }

  hud.hideToast();
  syncExamConfirmModal();
  dom.examConfirmModal.classList.remove('is-hidden');
  if (dom.btnExamConfirmStart && !dom.btnExamConfirmStart.disabled) {
    dom.btnExamConfirmStart.focus();
  }
}

async function confirmAndStartExam() {
  if (!examConfirmDraft) return;
  const draft = { ...examConfirmDraft };
  closeExamConfirmModal();

  const targetPack = packRegistry.getPackById(draft.packId);
  const nextTimerMode = sanitizeExamTimerMode(draft.timerMode);
  const nextQuestionCount = sanitizeExamQuestionCount(draft.questionCount);
  const nextFixedTimeSec = sanitizeExamFixedTimeSec(draft.fixedTimeSec);
  const nextLevel = isValidEducationLevel(draft.selectedLevel) ? draft.selectedLevel : 'all';

  if (draft.fromHub && __FEATURE_SUITE_HUB__) {
    state.selectedLevel = nextLevel;
    state.questionType = draft.questionType;
    state.examTier = draft.examTier;
    state.examQuestionCount = nextQuestionCount;
    state.examTimerMode = nextTimerMode;
    state.examFixedTimeSec = nextFixedTimeSec;
    state.examTimerEnabled = nextTimerMode !== 'off';
    refreshPackUI();
    persistSettings();

    pendingHubLaunch = {
      mode: 'exam',
      examTier: draft.examTier,
      examPresetLabel: draft.presetLabel || null,
      autoStartExam: true,
    };
    const nextHash = buildRouteHash({
      view: 'workspace',
      subjectId: targetPack.subject,
      packId: targetPack.id,
    });
    if (window.location.hash === nextHash) {
      pendingHubLaunch = null;
      await enterWorkspace({
        packId: targetPack.id,
        mode: 'exam',
        examTier: draft.examTier,
        examPresetLabel: draft.presetLabel || null,
        autoStartExam: true,
      });
    } else {
      window.location.hash = nextHash;
    }
    return;
  }

  const switchingPack = targetPack.id !== state.pack.id;
  if (switchingPack) {
    quizEngine.flushPendingAdvance();
    persistProgress();
  }

  state.selectedLevel = nextLevel;
  state.questionType = draft.questionType;
  state.examTier = draft.examTier;
  state.examQuestionCount = nextQuestionCount;
  state.examTimerMode = nextTimerMode;
  state.examFixedTimeSec = nextFixedTimeSec;
  state.examTimerEnabled = nextTimerMode !== 'off';

  if (switchingPack) {
    state.mode = 'exam';
    hud.setModeUI('exam');
    switchPack(targetPack.id, { shouldClearHash: true });
    persistSettings();
    quizEngine.startExam({ presetLabel: draft.presetLabel || null });
    return;
  }

  refreshPackUI();
  persistSettings();

  if (state.mode !== 'exam') {
    setMode('exam');
  } else {
    quizEngine.prepareExamIdle();
  }
  if (state.mode === 'exam') {
    quizEngine.startExam({ presetLabel: draft.presetLabel || null });
  }
}

function handleHashChange() {
  if (__FEATURE_SUITE_HUB__) {
    const route = parseHashRoute(window.location.hash, {
      subjectRegistry,
      packRegistry,
      examTracks,
    });

    if (route.invalid) {
      const canonical = buildRouteHash(route);
      window.history.replaceState(null, '', window.location.pathname + window.location.search + canonical);
    }

    if (route.view === 'shared-deck') {
      const decoded = loadDeck({ type: 'url', hash: window.location.hash }, packRegistry);
      if (!decoded) {
        clearDeckHash();
        hud.showToast('wrong', t('toast.deckInvalidLinkTitle'), t('toast.deckInvalidLinkSub'), 3200);
        return;
      }
      if (isExamRunning(state)) {
        quizEngine.abortExam(true);
      }
      deckBuilder.closeModal();
      enterWorkspace({ packId: decoded.packId, deck: decoded, reason: 'shared' });
      return;
    }

    if (
      currentView === 'workspace' &&
      isExamRunning(state) &&
      (route.view !== 'workspace' || route.packId !== state.pack.id)
    ) {
      if (!confirmLeaveRunningExam()) {
        const stayHash = buildRouteHash({
          view: 'workspace',
          subjectId: state.pack.subject,
          packId: state.pack.id,
        });
        window.history.replaceState(null, '', window.location.pathname + window.location.search + stayHash);
        return;
      }
      quizEngine.abortExam(true);
    }

    if (route.view === 'workspace') {
      const launch = pendingHubLaunch;
      pendingHubLaunch = null;
      enterWorkspace({
        packId: route.packId,
        mode: launch?.mode || null,
        deck: launch?.deck || null,
        reason: launch?.reason || null,
        examTier: launch?.examTier || null,
        examPresetLabel: launch?.examPresetLabel || null,
        autoStartExam: Boolean(launch?.autoStartExam),
        resumeActiveRound: Boolean(launch?.resumeActiveRound),
        sessionKey: launch?.sessionKey || null,
      });
      return;
    }

    pendingHubLaunch = null;
    showHubView(route);
    return;
  }

  const token = extractDeckTokenFromHash(window.location.hash);
  if (!token) {
    if (state.activeDeck?.isShared) {
      if (isExamRunning(state)) quizEngine.abortExam(true);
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
  if (isExamRunning(state)) {
    quizEngine.abortExam(true);
  }
  deckBuilder.closeModal();
  if (decoded.packId !== state.pack.id) {
    switchPack(decoded.packId, { deck: decoded, reason: 'shared', shouldClearHash: false });
  } else {
    activateDeck(decoded, 'shared');
  }
}

function bindEvents() {
  dom.btnToggleSidebar.addEventListener('click', () => {
    if (window.innerWidth < 1024 && !dom.sidebar.classList.contains('is-open')) {
      hud.hideToast();
    }
    sidebar.toggleSidebar();
  });
  if (__FEATURE_SUITE_HUB__ && dom.btnBackToHub) {
    dom.btnBackToHub.addEventListener('click', () => {
      if (!confirmLeaveRunningExam()) return;
      if (isExamRunning(state)) quizEngine.abortExam(true);
      const hubHash = buildRouteHash({
        view: 'subject',
        subjectId: state.pack.subject || subjectRegistry.DEFAULT_SUBJECT_ID,
      });
      window.location.hash = hubHash;
    });
  }
  if (dom.btnCloseSidebar) {
    dom.btnCloseSidebar.addEventListener('click', () => sidebar.closeMobileSidebar());
  }
  if (dom.btnToggleOpacity) {
    dom.btnToggleOpacity.addEventListener('click', () => hud.toggleOpacityPopover());
  }
  dom.sidebarBackdrop.addEventListener('click', () => sidebar.closeMobileSidebar());
  window.addEventListener('resize', () => {
    sidebar.syncResponsiveState();
    hud.closeSkippedPopover();
    hud.closeGiveUpPopover();
    hud.closeOpacityPopover();
    if (hud.isTypeSuggestionsOpen()) {
      hud.clampTypeSuggestionsHeight();
    }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (hud.isTypeSuggestionsOpen()) {
        hud.clampTypeSuggestionsHeight();
      }
    });
  }
  window.addEventListener('hashchange', handleHashChange);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isExamConfirmModalOpen()) {
      closeExamConfirmModal();
      return;
    }
    if (currentView !== 'workspace') return;
    if (e.key === 'Escape') {
      if (hud.isShortcutsModalOpen()) {
        hud.closeShortcutsModal();
      } else if (deckBuilder.isOpen()) {
        deckBuilder.closeModal();
      } else if (hud.isSummaryModalOpen()) {
        hud.hideSummaryModal();
      } else if (hud.isGiveUpPopoverOpen()) {
        hud.closeGiveUpPopover();
      } else if (hud.isSkippedPopoverOpen()) {
        hud.closeSkippedPopover();
      } else if (hud.isOpacityPopoverOpen()) {
        hud.closeOpacityPopover();
      } else if (!dom.studyDetailCard.classList.contains('is-hidden')) {
        state.selectedStudyId = null;
        hud.hideStudyDetail();
        mapView.updateFeatureVisuals();
        sidebar.syncStudySelection();
      } else {
        sidebar.closeMobileSidebar();
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const activeEl = document.activeElement;
    const nonTypingInputTypes = new Set([
      'checkbox',
      'radio',
      'range',
      'button',
      'submit',
      'reset',
    ]);
    const isTypingTarget =
      activeEl &&
      ((activeEl.tagName === 'INPUT' &&
        !nonTypingInputTypes.has((activeEl.type || '').toLowerCase())) ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT' ||
        activeEl.isContentEditable);
    if (isTypingTarget) return;

    if (e.key === '?') {
      if (e.repeat) return;
      if (!deckBuilder.isOpen() && !hud.isSummaryModalOpen()) {
        e.preventDefault();
        hud.toggleShortcutsModal();
      }
      return;
    }

    if (deckBuilder.isOpen() || hud.isSummaryModalOpen() || hud.isShortcutsModalOpen()) {
      return;
    }

    const lower = e.key.toLowerCase();
    if (lower === 'h') {
      if (e.repeat) return;
      if (
        state.mode === 'practice' &&
        getEffectiveRules(state).allowHint &&
        state.currentTarget &&
        !state.isAdvancing
      ) {
        e.preventDefault();
        dom.btnShowHint.click();
      }
      return;
    }

    if (lower === 's') {
      if (e.repeat) return;
      if (
        (state.mode === 'practice' || isExamRunning(state)) &&
        getEffectiveRules(state).allowSkip &&
        state.currentTarget &&
        !state.isAdvancing &&
        (state.queue.length > 0 || state.skippedQueue.length > 0)
      ) {
        e.preventDefault();
        hud.closeSkippedPopover();
        hud.closeGiveUpPopover();
        quizEngine.skipCurrentItem();
      }
      return;
    }

    if (lower === 'b') {
      if (e.repeat) return;
      if (
        (state.mode === 'practice' || isExamRunning(state)) &&
        getEffectiveRules(state).allowSkip &&
        state.skippedQueue.length > 0 &&
        state.currentTarget &&
        !state.isAdvancing
      ) {
        e.preventDefault();
        hud.closeSkippedPopover();
        hud.closeGiveUpPopover();
        quizEngine.revisitSkippedItem();
      }
      return;
    }

    if (lower === 'f') {
      if (e.repeat) return;
      if (isReverseMode(state) && state.mode !== 'study' && state.currentTarget) {
        e.preventDefault();
        quizEngine.focusCurrentTarget();
      }
      return;
    }

    if (e.key >= '1' && e.key <= '4') {
      if (e.repeat) return;
      if (
        state.questionType === 'identify-choice' &&
        state.mode !== 'study' &&
        state.currentTarget &&
        !state.isAdvancing &&
        (state.mode !== 'exam' || state.examStatus === 'running')
      ) {
        const choice = state.currentChoices[Number(e.key) - 1];
        if (choice && !state.eliminatedChoiceIds.has(choice.id)) {
          e.preventDefault();
          quizEngine.submitReverseChoice(choice.id);
        }
      }
      return;
    }

    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      mapView.zoomIn();
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      mapView.zoomOut();
    } else if (e.key === '0') {
      e.preventDefault();
      mapView.zoomReset();
    }
  });

  // Shortcuts help modal
  dom.btnShortcutsHelp.addEventListener('click', () => hud.toggleShortcutsModal());
  dom.btnShortcutsClose.addEventListener('click', () => hud.closeShortcutsModal());
  dom.shortcutsModal.addEventListener('click', (e) => {
    if (e.target === dom.shortcutsModal) {
      hud.closeShortcutsModal();
    }
  });

  // Theme & Accessible Colorblind toggles
  dom.btnToggleColorblind.addEventListener('click', () => {
    state.colorblindMode = !state.colorblindMode;
    applyAppearance();
    persistSettings();
  });

  dom.btnToggleTheme.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyAppearance();
    persistSettings();
  });

  dom.toggleDarkMode.addEventListener('change', (e) => {
    state.theme = e.target.checked ? 'dark' : 'light';
    applyAppearance();
    persistSettings();
  });

  // Question type selector (Find vs Reverse 4-choice vs Reverse Type)
  dom.questionTypeBar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-question-type]');
    if (!btn) return;
    setQuestionType(btn.dataset.questionType);
  });

  // Reverse Mode interactions
  dom.reverseChoices.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-choice-id]');
    if (!btn || btn.disabled) return;
    quizEngine.submitReverseChoice(btn.dataset.choiceId);
  });

  dom.reverseAnswerInput.addEventListener('input', (e) => {
    if (state.pendingSpellcheck) {
      state.pendingSpellcheck = null;
      hud.syncSpellcheckUI();
    }
    hud.renderTypeSuggestions(e.target.value);
  });

  dom.reverseAnswerInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      if (hud.moveSuggestionSelection(1)) {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      if (hud.isTypeSuggestionsOpen()) {
        e.preventDefault();
        hud.moveSuggestionSelection(-1);
      }
      return;
    }
    if (e.key === 'Tab') {
      if (hud.isTypeSuggestionsOpen() && hud.applyActiveSuggestion(true)) {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'Enter') {
      if (hud.isTypeSuggestionsOpen() && hud.applyActiveSuggestion(false)) {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (hud.isTypeSuggestionsOpen()) {
        e.preventDefault();
        e.stopPropagation();
        hud.closeTypeSuggestions();
      } else if (state.pendingSpellcheck) {
        e.preventDefault();
        e.stopPropagation();
        state.pendingSpellcheck = null;
        hud.syncSpellcheckUI();
        dom.reverseAnswerInput.select();
      }
    }
  });

  dom.reverseSuggestions.addEventListener('mousedown', (e) => {
    const item = e.target.closest('.reverse-suggestion-item');
    if (!item) return;
    e.preventDefault();
    hud.applySuggestionByName(item.dataset.suggestionName);
  });

  document.addEventListener('click', (e) => {
    if (hud.isTypeSuggestionsOpen() && !e.target.closest('.reverse-input-wrap')) {
      hud.closeTypeSuggestions();
    }
    if (hud.isSkippedPopoverOpen() && !e.target.closest('.skip-revisit-wrap')) {
      hud.closeSkippedPopover();
    }
    if (hud.isGiveUpPopoverOpen() && !e.target.closest('.give-up-wrap')) {
      hud.closeGiveUpPopover();
    }
    if (hud.isOpacityPopoverOpen() && !e.target.closest('.opacity-wrap')) {
      hud.closeOpacityPopover();
    }
  });

  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#map-canvas')) {
      hud.closeSkippedPopover();
      hud.closeGiveUpPopover();
      hud.closeOpacityPopover();
    }
  });

  dom.reverseTypeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    hud.closeTypeSuggestions();
    const res = quizEngine.submitReverseTyped(dom.reverseAnswerInput.value);
    if (res.status === 'corrected') {
      dom.reverseAnswerInput.value = res.correctedName;
      hud.syncSpellcheckUI();
      dom.reverseAnswerInput.focus();
      const len = res.correctedName.length;
      if (typeof dom.reverseAnswerInput.setSelectionRange === 'function') {
        dom.reverseAnswerInput.setSelectionRange(len, len);
      }
    } else if (res.status === 'submitted' && res.matched) {
      dom.reverseAnswerInput.value = '';
      hud.syncSpellcheckUI();
    } else if (res.status === 'submitted' && !res.matched && !state.isAdvancing) {
      dom.reverseAnswerInput.focus();
      dom.reverseAnswerInput.select();
    }
  });

  dom.btnFocusTarget.addEventListener('click', () => quizEngine.focusCurrentTarget());

  // Weak spots practice
  dom.btnPracticeWeak.addEventListener('click', () => {
    if (isExamRunning(state)) return;
    const weak = getWeakFeatures(getPackScopedFeatures(state), state.itemStats);
    if (weak.length === 0) {
      hud.showToast('info', t('toast.weakEmptyTitle'), t('toast.weakEmptySub'), 2400);
      return;
    }
    const filtersReset =
      state.selectedCat !== 'all' ||
      state.selectedSubcat !== 'all' ||
      state.selectedContinent !== 'all';
    if (filtersReset) {
      state.selectedCat = 'all';
      state.selectedSubcat = 'all';
      state.selectedContinent = 'all';
      sidebar.renderContinentOptions();
      sidebar.renderCategoryPills();
      sidebar.renderSubcategoryPills();
    }
    if (state.mode !== 'practice') {
      state.mode = 'practice';
      hud.setModeUI('practice');
    }
    if (filtersReset || state.mode === 'practice') {
      sidebar.renderDifficultyControls();
      syncControlsFromState();
      persistSettings();
    }
    quizEngine.startNewRound(weak.slice(0, 25), { isWeakSpots: true });
    sidebar.closeMobileSidebar();
  });

  dom.toggleSmartOrder.addEventListener('change', (e) => {
    state.smartOrder = e.target.checked;
    persistSettings();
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

  dom.btnModeStudy.addEventListener('click', () => setMode('study'));
  dom.btnModePractice.addEventListener('click', () => setMode('practice'));
  dom.btnModeExam.addEventListener('click', () => {
    if (state.mode === 'exam' && isExamRunning(state)) return;
    openExamConfirmModal();
  });

  // Practice tier presets
  dom.practiceTierBar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-practice-tier]');
    if (!btn) return;
    setPracticeTier(btn.dataset.practiceTier);
  });

  // Exam tier selector
  dom.examTierBar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-exam-tier]');
    if (!btn) return;
    setExamTier(btn.dataset.examTier);
  });

  // Exam timer toggle
  dom.toggleExamTimer.addEventListener('change', (e) => {
    if (isExamRunning(state)) {
      e.target.checked = state.examTimerMode !== 'off';
      return;
    }
    state.examTimerMode = e.target.checked
      ? state.examTimerMode === 'off'
        ? 'auto'
        : state.examTimerMode
      : 'off';
    state.examTimerEnabled = state.examTimerMode !== 'off';
    if (state.mode === 'exam' && state.examStatus === 'finished') {
      quizEngine.prepareExamIdle();
    }
    persistSettings();
    sidebar.renderDifficultyControls();
    hud.updateHUD();
  });

  // Exam action buttons
  dom.btnStartExam.addEventListener('click', () => quizEngine.startExam());
  dom.btnNewExam.addEventListener('click', () => openExamConfirmModal());
  dom.btnAbortExam.addEventListener('click', () => {
    if (!confirmLeaveRunningExam()) return;
    quizEngine.abortExam(false);
  });

  // Centered Exam Confirmation Modal events
  if (dom.btnExamConfirmClose) {
    dom.btnExamConfirmClose.addEventListener('click', () => closeExamConfirmModal());
  }
  if (dom.btnExamConfirmCancel) {
    dom.btnExamConfirmCancel.addEventListener('click', () => closeExamConfirmModal());
  }
  if (dom.examConfirmModal) {
    dom.examConfirmModal.addEventListener('click', (e) => {
      if (e.target === dom.examConfirmModal) closeExamConfirmModal();
    });
  }
  if (dom.examConfirmPresetBar) {
    dom.examConfirmPresetBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-exam-preset]');
      if (!btn || !examConfirmDraft) return;
      const preset = (examConfirmDraft.presets || []).find(
        (p) => p.id === btn.dataset.examPreset
      );
      if (!preset) return;
      applyPresetToDraft(preset);
      syncExamConfirmModal();
    });
  }
  if (dom.examConfirmPackSelect) {
    dom.examConfirmPackSelect.addEventListener('change', (e) => {
      if (!examConfirmDraft) return;
      if (packRegistry.hasPack(e.target.value)) {
        examConfirmDraft.packId = e.target.value;
        examConfirmDraft.presets = getPresetsForPack(e.target.value);
        syncDraftPresetMatch();
        syncExamConfirmModal();
      }
    });
  }
  if (dom.examConfirmLevelBar) {
    dom.examConfirmLevelBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-edu-level]');
      if (!btn || !examConfirmDraft) return;
      if (isValidEducationLevel(btn.dataset.eduLevel)) {
        examConfirmDraft.selectedLevel = btn.dataset.eduLevel;
        syncDraftPresetMatch();
        syncExamConfirmModal();
      }
    });
  }
  if (dom.examConfirmCountBar) {
    dom.examConfirmCountBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-exam-count]');
      if (!btn || !examConfirmDraft) return;
      const val = btn.dataset.examCount;
      if (val === 'custom') {
        examConfirmDraft.customCountActive = true;
        if (examConfirmDraft.questionCount === 'all') {
          examConfirmDraft.questionCount = 20;
        }
        syncDraftPresetMatch();
        syncExamConfirmModal();
        if (dom.examConfirmCustomCount) {
          dom.examConfirmCustomCount.focus();
          dom.examConfirmCustomCount.select();
        }
        return;
      }
      examConfirmDraft.customCountActive = false;
      examConfirmDraft.questionCount = sanitizeExamQuestionCount(val);
      syncDraftPresetMatch();
      syncExamConfirmModal();
    });
  }
  if (dom.examConfirmCustomCount) {
    dom.examConfirmCustomCount.addEventListener('input', (e) => {
      if (!examConfirmDraft) return;
      const parsed = Number(e.target.value);
      if (!Number.isFinite(parsed) || parsed < 1) return;
      examConfirmDraft.customCountActive = true;
      examConfirmDraft.questionCount = sanitizeExamQuestionCount(parsed);
      syncDraftPresetMatch();
      syncExamConfirmModal();
    });
  }
  if (dom.examConfirmQtypeBar) {
    dom.examConfirmQtypeBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-question-type]');
      if (!btn || !examConfirmDraft) return;
      examConfirmDraft.questionType = btn.dataset.questionType;
      syncExamConfirmModal();
    });
  }
  if (dom.examConfirmTierBar) {
    dom.examConfirmTierBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-exam-tier]');
      if (!btn || !examConfirmDraft) return;
      if (EXAM_TIERS[btn.dataset.examTier]) {
        examConfirmDraft.examTier = btn.dataset.examTier;
        syncDraftPresetMatch();
        syncExamConfirmModal();
      }
    });
  }
  if (dom.examConfirmTimerBar) {
    dom.examConfirmTimerBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-timer-mode]');
      if (!btn || !examConfirmDraft) return;
      examConfirmDraft.timerMode = sanitizeExamTimerMode(btn.dataset.timerMode);
      syncDraftPresetMatch();
      syncExamConfirmModal();
    });
  }
  if (dom.examConfirmFixedMinsBar) {
    dom.examConfirmFixedMinsBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-fixed-mins]');
      if (!btn || !examConfirmDraft) return;
      const mins = Number(btn.dataset.fixedMins);
      if (Number.isFinite(mins) && mins >= 1) {
        examConfirmDraft.timerMode = 'fixed';
        examConfirmDraft.fixedTimeSec = sanitizeExamFixedTimeSec(Math.round(mins * 60));
        syncDraftPresetMatch();
        syncExamConfirmModal();
      }
    });
  }
  if (dom.examConfirmFixedMinutes) {
    dom.examConfirmFixedMinutes.addEventListener('input', (e) => {
      if (!examConfirmDraft) return;
      const mins = Number(e.target.value);
      if (!Number.isFinite(mins) || mins < 1) return;
      examConfirmDraft.timerMode = 'fixed';
      examConfirmDraft.fixedTimeSec = sanitizeExamFixedTimeSec(Math.round(mins * 60));
      syncDraftPresetMatch();
      syncExamConfirmModal();
    });
  }
  if (dom.btnExamConfirmStart) {
    dom.btnExamConfirmStart.addEventListener('click', () => confirmAndStartExam());
  }

  if (dom.levelSelect) {
    dom.levelSelect.addEventListener('change', (e) => {
      if (isExamRunning(state)) {
        e.target.value = state.selectedLevel || 'all';
        return;
      }
      const nextLevel = isValidEducationLevel(e.target.value) ? e.target.value : 'all';
      if (nextLevel === state.selectedLevel) return;
      state.selectedLevel = nextLevel;
      sidebar.renderContinentOptions();
      sidebar.renderCategoryPills();
      sidebar.renderSubcategoryPills();
      handleFilterChange();
      sidebar.closeMobileSidebar();
    });
  }

  dom.continentSelect.addEventListener('change', (e) => {
    if (isExamRunning(state)) {
      e.target.value = state.selectedContinent;
      return;
    }
    if (e.target.value === state.selectedContinent) return;
    state.selectedContinent = e.target.value;
    sidebar.renderCategoryPills();
    sidebar.renderSubcategoryPills();
    handleFilterChange();
  });

  // Practice custom rule toggles
  dom.toggleCategoryBadge.addEventListener('change', (e) => {
    state.practiceRules.showCategoryBadge = e.target.checked;
    applyPracticeRuleChange();
  });

  dom.toggleContinentHint.addEventListener('change', (e) => {
    state.practiceRules.showContinentHint = e.target.checked;
    applyPracticeRuleChange();
  });

  dom.toggleBorders.addEventListener('change', (e) => {
    state.practiceRules.showBorders = e.target.checked;
    applyPracticeRuleChange();
  });

  dom.toggleUniformColor.addEventListener('change', (e) => {
    state.practiceRules.uniformColor = e.target.checked;
    applyPracticeRuleChange();
  });

  dom.toggleAutoHint.addEventListener('change', (e) => {
    state.practiceRules.autoHintOnWrong = e.target.checked;
    applyPracticeRuleChange();
  });

  dom.toggleFocusMode.addEventListener('change', (e) => {
    if (isExamRunning(state)) {
      e.target.checked = state.focusMode;
      return;
    }
    state.focusMode = e.target.checked;
    persistSettings();
    mapView.updateFeatureVisuals();
  });

  dom.toggleSound.addEventListener('change', (e) => {
    state.soundEnabled = e.target.checked;
    persistSettings();
  });

  dom.opacitySlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    state.baseOpacity = val / 100;
    dom.opacityValue.textContent = `${val}%`;
    if (dom.opacityPillValue) {
      dom.opacityPillValue.textContent = `${val}%`;
    }
    mapView.updateFeatureVisuals();
  });

  dom.opacitySlider.addEventListener('change', () => {
    persistSettings();
  });

  dom.btnReopenSummary.addEventListener('click', () => hud.showSummaryModal({ playFanfare: false }));
  dom.btnClearFilters.addEventListener('click', () => clearAllFilters());

  dom.btnShowHint.addEventListener('click', () => {
    if (!getEffectiveRules(state).allowHint) return;
    if (!state.currentTarget || state.isAdvancing) return;
    quizEngine.activateHint(true);
    if (!isReverseMode(state)) {
      hud.showToast(
        'hint',
        t('toast.hintTitle', { name: state.currentTarget.name }),
        t('toast.hintSub'),
        3200
      );
    }
  });

  dom.btnRevisitSkipped.addEventListener('click', () => {
    if ((state.mode !== 'practice' && !isExamRunning(state)) || !getEffectiveRules(state).allowSkip) {
      return;
    }
    if (state.skippedQueue.length === 0 || state.isAdvancing) return;
    if (isReverseMode(state)) {
      hud.closeSkippedPopover();
      quizEngine.revisitSkippedItem();
    } else {
      hud.toggleSkippedPopover();
    }
  });

  dom.skippedPopover.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-revisit-id]');
    if (!btn) return;
    hud.closeSkippedPopover();
    quizEngine.revisitSkippedItem(btn.dataset.revisitId);
  });

  dom.btnSkipItem.addEventListener('click', () => {
    hud.closeSkippedPopover();
    hud.closeGiveUpPopover();
    quizEngine.skipCurrentItem();
  });

  dom.btnGiveUpItem.addEventListener('click', () => {
    if ((state.mode !== 'practice' && !isExamRunning(state)) || !getEffectiveRules(state).allowSkip) {
      return;
    }
    if (!state.currentTarget || state.isAdvancing) return;
    if (state.queue.length === 0 && state.skippedQueue.length > 0) {
      hud.toggleGiveUpPopover();
    } else {
      hud.closeGiveUpPopover();
      hud.closeSkippedPopover();
      quizEngine.giveUpCurrentItem();
    }
  });

  dom.giveUpPopover.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-give-up-action]');
    if (!btn) return;
    hud.closeGiveUpPopover();
    hud.closeSkippedPopover();
    if (btn.dataset.giveUpAction === 'all') {
      quizEngine.finishRemainingSkipped();
    } else {
      quizEngine.giveUpCurrentItem();
    }
  });

  dom.btnGateTry.addEventListener('click', () => {
    quizEngine.startSkippedReview();
  });

  dom.btnGateGiveUp.addEventListener('click', () => {
    quizEngine.finishRemainingSkipped();
  });

  if (dom.btnGateAbort) {
    dom.btnGateAbort.addEventListener('click', () => {
      if (!confirmLeaveRunningExam()) return;
      quizEngine.abortExam(false);
    });
  }
  dom.btnResetStorage.addEventListener('click', () => resetSavedProgress());

  dom.btnRestartQuiz.addEventListener('click', () => {
    if (state.mode === 'exam') {
      quizEngine.startExam();
    } else {
      quizEngine.startNewRound();
      sidebar.closeMobileSidebar();
    }
  });

  dom.btnPlayAgain.addEventListener('click', () => {
    if (state.mode === 'exam') {
      quizEngine.startExam();
    } else {
      quizEngine.startNewRound();
    }
  });

  dom.btnPracticeMissed.addEventListener('click', () => {
    const missed = state.roundPool.filter((f) => state.missedIds.has(f.id));
    if (missed.length === 0) return;

    if (state.mode === 'exam') {
      state.mode = 'practice';
      hud.setModeUI('practice');
      sidebar.renderDifficultyControls();
      syncControlsFromState();
      persistSettings();
    }
    quizEngine.startNewRound(missed, { isPracticeMissed: true });
  });

  dom.btnPracticeSkipped.addEventListener('click', () => {
    const isExam = state.mode === 'exam';
    const skipped = state.roundPool.filter((f) =>
      isExam ? state.skippedIds.has(f.id) : state.everSkippedIds.has(f.id)
    );
    if (skipped.length === 0) return;

    if (isExam) {
      state.mode = 'practice';
      hud.setModeUI('practice');
      sidebar.renderDifficultyControls();
      syncControlsFromState();
      persistSettings();
    }
    quizEngine.startNewRound(skipped, { isPracticeSkipped: true });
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
  applyAppearance({ redrawMap: false });
  refreshPackUI();
  sidebar.syncResponsiveState();
  hud.setModeUI(state.mode);
  bindEvents();

  if (__FEATURE_SUITE_HUB__) {
    const { mountHubView } = await import('./views/hubMount.js');
    hubController = mountHubView({
      root: dom.suiteHub,
      state,
      subjectRegistry,
      packRegistry,
      examTracks,
      onSelectSubject: (subjectId) => {
        if (!subjectRegistry.hasSubject(subjectId)) return;
        window.location.hash = buildRouteHash({ view: 'subject', subjectId });
      },
      onBackToSubjects: () => {
        window.location.hash = buildRouteHash({ view: 'landing' });
      },
      onOpenPack: ({ packId, level = null }) => {
        if (!packRegistry.hasPack(packId)) return;
        const pack = packRegistry.getPackById(packId);
        if (level && isValidEducationLevel(level) && level !== state.selectedLevel) {
          state.selectedLevel = level;
          state.quizFiltersDirty = true;
          persistSettings();
          refreshPackUI();
        }
        const learningMode = state.mode === 'study' ? 'study' : 'practice';
        pendingHubLaunch = { mode: learningMode };
        const nextHash = buildRouteHash({
          view: 'workspace',
          subjectId: pack.subject,
          packId: pack.id,
        });
        if (window.location.hash === nextHash) {
          pendingHubLaunch = null;
          enterWorkspace({ packId: pack.id, mode: learningMode });
        } else {
          window.location.hash = nextHash;
        }
      },
      onContinueRound: ({ packId, sessionKey = null }) => {
        if (!packRegistry.hasPack(packId)) return;
        const pack = packRegistry.getPackById(packId);
        pendingHubLaunch = { mode: 'practice', resumeActiveRound: true, sessionKey };
        const nextHash = buildRouteHash({
          view: 'workspace',
          subjectId: pack.subject,
          packId: pack.id,
        });
        if (window.location.hash === nextHash) {
          pendingHubLaunch = null;
          enterWorkspace({
            packId: pack.id,
            mode: 'practice',
            resumeActiveRound: true,
            sessionKey,
          });
        } else {
          window.location.hash = nextHash;
        }
      },
      onDismissRound: ({ packId, sessionKey }) => {
        if (!packId || !sessionKey) return;
        removeSavedActiveRound(packId, sessionKey);
        const activeKey = state.roundScope?.sessionKey || buildRoundSessionKey(state);
        if (packId === state.pack.id && activeKey === sessionKey) {
          state.roundScope = null;
          state.roundPool = [];
          state.queue = [];
          state.skippedQueue = [];
          state.currentTarget = null;
          state.quizFiltersDirty = true;
        }
        if (hubController) hubController.syncAppearance();
      },
      onOpenExamConfirm: ({ trackId }) => {
        openExamConfirmModal({ trackId });
      },
      onOpenDeck: ({ packId, deckId }) => {
        if (!packRegistry.hasPack(packId)) return;
        const pack = packRegistry.getPackById(packId);
        const deck = loadDeck({ type: 'local', packId, deckId }, packRegistry);
        if (!deck) return;
        pendingHubLaunch = { deck, reason: 'local', mode: 'practice' };
        const nextHash = buildRouteHash({
          view: 'workspace',
          subjectId: pack.subject,
          packId: pack.id,
        });
        if (window.location.hash === nextHash) {
          pendingHubLaunch = null;
          enterWorkspace({ packId: pack.id, deck, reason: 'local', mode: 'practice' });
        } else {
          window.location.hash = nextHash;
        }
      },
      onShareDeck: ({ packId, deckId }) => {
        if (!packRegistry.hasPack(packId)) return;
        const pack = packRegistry.getPackById(packId);
        const deck = loadDeck({ type: 'local', packId, deckId }, packRegistry);
        if (deck) copyShareUrl(deck, pack);
      },
      onSelectLevel: (level) => {
        if (!isValidEducationLevel(level) || level === state.selectedLevel) return;
        state.selectedLevel = level;
        state.quizFiltersDirty = true;
        persistSettings();
        refreshPackUI();
        if (hubController) hubController.syncAppearance();
      },
      onToggleTheme: () => {
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
        applyAppearance();
        persistSettings();
      },
      onToggleColorblind: () => {
        state.colorblindMode = !state.colorblindMode;
        applyAppearance();
        persistSettings();
      },
    });

    const route = initialRouteOnBoot;
    if (route.invalid) {
      const canonical = buildRouteHash(route);
      window.history.replaceState(null, '', window.location.pathname + window.location.search + canonical);
    }

    if (route.view === 'workspace' || route.view === 'shared-deck') {
      await enterWorkspace({ packId: state.pack.id, isInitialBoot: true });
    } else {
      showHubView(route);
    }
    return;
  }

  const ok = await ensureMapInitialized();
  if (!ok) return;
  bootInitialWorkspaceRound();
}

init();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
