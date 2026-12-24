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
import { isValidEducationLevel } from './data/educationLevels.js';
import { buildRouteHash, parseHashRoute } from './router/hashRouter.js';
import { t } from './i18n/index.js';
import {
  analytics,
  getDeckSource,
  getPresetPackTitle,
  summarizeCustomDeckContents,
} from './utils/analytics.js';
import {
  buildDeckShareUrl,
  extractDeckTokenFromHash,
  loadDeck,
} from './deck/deckService.js';
import {
  EXAM_TIERS,
  PRACTICE_PRESETS,
  detectPracticeTier,
  getEffectiveRules,
  sanitizeExamFixedTimeSec,
  sanitizeExamQuestionCount,
  sanitizeExamTimerMode,
} from './quiz/difficulty.js';
import { getWeakFeatures } from './quiz/spacedRepetition.js';
import {
  DEFAULT_LIFETIME,
  DEFAULT_SETTINGS,
  createState,
  getPackScopedFeatures,
  isExamRunning,
  isReverseMode,
  matchesFilter,
  switchPackState,
  toActiveDeck,
} from './state/store.js';
import {
  buildRoundSessionKey,
  clearAllStorage,
  clearPackProgress,
  clearProgressStorage,
  clearSubjectProgress,
  loadActivePackId,
  loadProgress,
  loadSettings,
  removeSavedActiveRound,
  saveProgress,
  saveSettings,
} from './state/storage.js';
import { mountWorkspaceView } from './views/workspaceMount.js';
import { createMapView } from './map/mapView.js';
import { createQuizEngine } from './quiz/quizEngine.js';

// Resolve initial deck / pack (URL share hash or allow-listed workspace route takes priority)
const initialHashToken = extractDeckTokenFromHash(window.location.hash);
const sharedDeckOnBoot = initialHashToken
  ? loadDeck({ type: 'url', hash: window.location.hash }, packRegistry)
  : null;
const invalidShareHashOnBoot = Boolean(initialHashToken && !sharedDeckOnBoot);

const initialRouteOnBoot = __FEATURE_SUITE_HUB__
  ? parseHashRoute(window.location.hash, { subjectRegistry, packRegistry, examTracks })
  : null;

const startsInHub = Boolean(
  __FEATURE_SUITE_HUB__ &&
    initialRouteOnBoot &&
    initialRouteOnBoot.view !== 'workspace' &&
    initialRouteOnBoot.view !== 'shared-deck'
);
if (startsInHub) {
  document.body.classList.add('is-hub-view');
} else {
  delete document.documentElement.dataset.bootView;
}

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

let quizEngine = null;
let mapView = null;
let mapInitialized = false;
let mapInitPromise = null;
let currentView = startsInHub ? 'hub' : 'workspace';
let currentHubRouteView = 'landing';
let hubController = null;
let pendingHubLaunch = null;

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
  const deckSummary = summarizeCustomDeckContents(targetPack, deck?.featureIds);
  try {
    const url = buildDeckShareUrl(deck, targetPack, window.location.href);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      hud.showToast('info', t('toast.linkCopiedTitle'), t('toast.linkCopiedSub'), 3200);
    } else {
      window.prompt(t('toast.linkCopyFallbackTitle'), url);
    }
    analytics.trackEvent('custom_deck_shared', {
      pack_id: targetPack.id,
      pack_title: getPresetPackTitle(targetPack),
      ...deckSummary,
    });
  } catch (_) {
    try {
      const url = buildDeckShareUrl(deck, targetPack, window.location.href);
      window.prompt(t('toast.linkCopyFallbackTitle'), url);
      analytics.trackEvent('custom_deck_shared', {
        pack_id: targetPack.id,
        pack_title: getPresetPackTitle(targetPack),
        ...deckSummary,
      });
    } catch (_err) {
      hud.showToast('wrong', t('deck.needOneItem'), '', 2000);
    }
  }
}

function triggerHint() {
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
}

function practiceWeakSpots() {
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
  }
  if (state.mode !== 'practice') {
    state.mode = 'practice';
    hud.setModeUI('practice');
  }
  if (filtersReset || state.mode === 'practice') {
    workspace.syncAll();
    persistSettings();
  }
  quizEngine.startNewRound(weak.slice(0, 25), { isWeakSpots: true });
  sidebar.closeMobileSidebar();
}

function practiceMissedItems() {
  const missed = state.roundPool.filter((f) => state.missedIds.has(f.id));
  if (missed.length === 0) return;

  if (state.mode === 'exam') {
    state.mode = 'practice';
    hud.setModeUI('practice');
    workspace.syncAll();
    persistSettings();
  }
  quizEngine.startNewRound(missed, { isPracticeMissed: true });
}

function practiceSkippedItems() {
  const isExam = state.mode === 'exam';
  const skipped = state.roundPool.filter((f) =>
    isExam ? state.skippedIds.has(f.id) : state.everSkippedIds.has(f.id)
  );
  if (skipped.length === 0) return;

  if (isExam) {
    state.mode = 'practice';
    hud.setModeUI('practice');
    workspace.syncAll();
    persistSettings();
  }
  quizEngine.startNewRound(skipped, { isPracticeSkipped: true });
}

const workspace = mountWorkspaceView({
  root: document.getElementById('workspace-root'),
  suiteHubEl: document.getElementById('suite-hub'),
  state,
  packRegistry,
  examTracks,
  callbacks: {
    onBackToHub: () => {
      if (!__FEATURE_SUITE_HUB__) return;
      if (!confirmLeaveRunningExam()) return;
      if (isExamRunning(state)) quizEngine.abortExam(true);
      const hubHash = buildRouteHash({
        view: 'subject',
        subjectId: state.pack.subject || subjectRegistry.DEFAULT_SUBJECT_ID,
      });
      window.location.hash = hubHash;
    },
    onSelectMode: (mode) => setMode(mode),
    onOpenExamConfirm: () => {
      if (state.mode === 'exam' && isExamRunning(state)) return;
      openExamConfirmModal();
    },
    onToggleColorblind: () => {
      state.colorblindMode = !state.colorblindMode;
      applyAppearance();
      persistSettings();
      analytics.trackEvent('appearance_changed', {
        setting: 'colorblind',
        value: state.colorblindMode,
      });
    },
    onToggleTheme: () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyAppearance();
      persistSettings();
      analytics.trackEvent('appearance_changed', {
        setting: 'theme',
        value: state.theme,
      });
    },
    onStartExam: () => quizEngine.startExam(),
    onFocusTarget: () => quizEngine.focusCurrentTarget(),
    onReopenSummary: () => hud.showSummaryModal({ playFanfare: false }),
    onNewExam: () => openExamConfirmModal(),
    onClearFilters: () => clearAllFilters(),
    onShowHint: () => triggerHint(),
    onRevisitSkipped: (id) => {
      if (id) {
        quizEngine.revisitSkippedItem(id);
      } else {
        quizEngine.revisitSkippedItem();
      }
    },
    onSkipItem: () => quizEngine.skipCurrentItem(),
    onGiveUpItem: () => quizEngine.giveUpCurrentItem(),
    onFinishRemainingSkipped: () => quizEngine.finishRemainingSkipped(),
    onAbortExam: () => {
      if (!confirmLeaveRunningExam()) return;
      quizEngine.abortExam(false);
    },
    onStartSkippedReview: () => quizEngine.startSkippedReview(),
    onSubmitReverseChoice: (choiceId) => quizEngine.submitReverseChoice(choiceId),
    onSubmitReverseTyped: (val) => quizEngine.submitReverseTyped(val),
    onSetQuestionType: (qt) => setQuestionType(qt),
    onSetPracticeTier: (tierId) => setPracticeTier(tierId),
    onSetExamTier: (tierId) => setExamTier(tierId),
    onToggleExamTimer: (checked) => {
      if (isExamRunning(state)) {
        workspace.syncAll();
        return;
      }
      state.examTimerMode = checked
        ? state.examTimerMode === 'off'
          ? 'auto'
          : state.examTimerMode
        : 'off';
      if (state.mode === 'exam' && state.examStatus === 'finished') {
        quizEngine.prepareExamIdle();
      }
      persistSettings();
      workspace.syncAll();
    },
    onSwitchPack: (packId) => {
      const prevPackId = state.pack.id;
      switchPack(packId);
      sidebar.closeMobileSidebar();
      if (state.pack.id !== prevPackId) {
        analytics.trackPageview({
          view: 'workspace',
          subjectId: state.pack.subject,
          packId: state.pack.id,
        });
        analytics.trackEvent('pack_opened', {
          pack_id: state.pack.id,
          pack_title: getPresetPackTitle(state.pack),
          subject_id: state.pack.subject,
          mode: state.mode,
          level: state.selectedLevel,
          source: 'switcher',
          deck_source: getDeckSource(state.activeDeck),
        });
      }
    },
    onActivateDeck: (deck, reason) => activateDeck(deck, reason),
    onRenameActiveDeck: (deck) => renameActiveDeck(deck),
    onExitDeck: () => exitActiveDeck(),
    onShareDeck: (deck) => copyShareUrl(deck),
    onSelectLevel: (nextLevelRaw) => {
      if (isExamRunning(state)) {
        workspace.syncAll();
        return;
      }
      const nextLevel = isValidEducationLevel(nextLevelRaw) ? nextLevelRaw : 'all';
      if (nextLevel === state.selectedLevel) return;
      state.selectedLevel = nextLevel;
      handleFilterChange();
      sidebar.closeMobileSidebar();
      analytics.trackEvent('education_level_changed', {
        level: nextLevel,
        surface: 'workspace',
      });
    },
    onSelectCategory: (nextCat) => {
      if (isExamRunning(state)) return;
      if (nextCat === state.selectedCat && state.selectedSubcat === 'all') return;
      state.selectedCat = nextCat;
      state.selectedSubcat = 'all';
      handleFilterChange();
    },
    onSelectSubcategory: (nextSub) => {
      if (isExamRunning(state)) return;
      if (nextSub === state.selectedSubcat) return;
      state.selectedSubcat = nextSub;
      handleFilterChange();
    },
    onSelectContinent: (nextCont) => {
      if (isExamRunning(state)) {
        workspace.syncAll();
        return;
      }
      if (nextCont === state.selectedContinent) return;
      state.selectedContinent = nextCont;
      handleFilterChange();
    },
    onStudySelect: (feature) => quizEngine.selectStudyFeature(feature, null, true),
    onTogglePracticeRule: (key, checked) => {
      state.practiceRules[key] = checked;
      applyPracticeRuleChange();
    },
    onToggleSmartOrder: (checked) => {
      state.smartOrder = checked;
      persistSettings();
      workspace.syncAll();
    },
    onToggleFocusMode: (checked) => {
      if (isExamRunning(state)) {
        workspace.syncAll();
        return;
      }
      state.focusMode = checked;
      persistSettings();
      mapView.updateFeatureVisuals();
      workspace.syncAll();
    },
    onToggleSound: (checked) => {
      state.soundEnabled = checked;
      persistSettings();
      workspace.syncAll();
    },
    onToggleDarkMode: (checked) => {
      state.theme = checked ? 'dark' : 'light';
      applyAppearance();
      persistSettings();
      analytics.trackEvent('appearance_changed', {
        setting: 'theme',
        value: state.theme,
      });
    },
    onPracticeWeak: () => practiceWeakSpots(),
    onResetStorage: () => resetSavedProgress(),
    onRestartQuiz: () => {
      if (state.mode === 'exam') {
        quizEngine.startExam();
      } else {
        quizEngine.startNewRound();
        sidebar.closeMobileSidebar();
      }
    },
    onZoomRegion: (regionId) => mapView.zoomToRegion(regionId),
    onZoomIn: () => mapView.zoomIn(),
    onZoomOut: () => mapView.zoomOut(),
    onZoomReset: () => mapView.zoomReset(),
    onStudyDetailZoom: () => {
      if (!state.selectedStudyId) return;
      const feat = state.features.find((f) => f.id === state.selectedStudyId);
      if (feat) mapView.zoomToFeature(feat);
    },
    onStudyDetailClose: () => {
      state.selectedStudyId = null;
      hud.hideStudyDetail();
      mapView.updateFeatureVisuals();
      sidebar.syncStudySelection();
    },
    onOpacityInput: (pct) => {
      state.baseOpacity = pct / 100;
      mapView.updateFeatureVisuals();
      workspace.syncAll();
    },
    onOpacityCommit: () => {
      persistSettings();
    },
    onPracticeMissed: () => practiceMissedItems(),
    onPracticeSkipped: () => practiceSkippedItems(),
    onPlayAgain: () => {
      if (state.mode === 'exam') {
        quizEngine.startExam();
      } else {
        quizEngine.startNewRound();
      }
    },
    onConfirmStartExam: (draft) => confirmAndStartExam(draft),
    onDeckBuilderOpened: ({ action, existingItemCount }) => {
      analytics.trackEvent('deck_builder_opened', {
        pack_id: state.pack.id,
        pack_title: getPresetPackTitle(state.pack),
        subject_id: state.pack.subject,
        mode: state.mode,
        action,
        existing_item_count: existingItemCount,
      });
    },
  },
});

const { dom, hud, sidebar, deckBuilder, examConfirm } = workspace;

function clearStaleStudySelection() {
  if (!state.selectedStudyId) return;
  const feat = state.features.find((f) => f.id === state.selectedStudyId);
  if (!feat || !matchesFilter(state, feat)) {
    state.selectedStudyId = null;
    hud.hideStudyDetail();
  }
}

function isCompletedPracticeRoundInState(st = state) {
  return Boolean(
    st.mode === 'practice' &&
      st.roundPool.length > 0 &&
      st.currentTarget === null &&
      !st.skippedReviewGate &&
      st.queue.length === 0 &&
      st.skippedQueue.length === 0 &&
      (st.foundIds.size > 0 || st.skippedIds.size > 0)
  );
}

function findMatchingCompletedRound(progress, st = state) {
  const key = buildRoundSessionKey(st);
  return progress?.completedRounds?.[key] || null;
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
  const completed = stored.completedRounds?.[scopeKey];
  if (completed && quizEngine.restoreCompletedRound(completed)) {
    return;
  }
  quizEngine.startNewRound(null, { abandonReason: 'filter_changed' });
}

function handleFilterChange() {
  if (isExamRunning(state)) return;

  state.hoveredId = null;
  hud.handleFeatureHover(null, null, false);
  clearStaleStudySelection();
  persistSettings();
  workspace.syncAll();

  if (state.mode === 'study') {
    state.quizFiltersDirty = true;
    hud.updateHUD();
    mapView.updateFeatureVisuals();
  } else if (state.mode === 'exam') {
    state.quizFiltersDirty = true;
    quizEngine.prepareExamIdle();
  } else {
    restoreOrStartPracticeForCurrentScope();
  }
}

mapView = createMapView({
  dom,
  state,
  pack: initialPack,
  onFeatureClick: (feature, event) => quizEngine.handleFeatureClick(feature, event),
  onFeatureHover: (feature, event, show) => hud.handleFeatureHover(feature, event, show),
  onTooltipMove: (event) => hud.moveTooltip(event),
  onActiveZoomChange: (key) => workspace.setActiveZoomRegion(key),
  onLoadStateChange: (info) => workspace.setLoadState(info),
  onAnalyticsEvent: (name, props) => analytics.trackEvent(name, props),
});

quizEngine = createQuizEngine({
  state,
  mapView,
  hud,
  sidebar,
  onStateChange: persistProgress,
  onAnalyticsEvent: (name, props) => analytics.trackEvent(name, props),
});

function applyAppearance({ redrawMap = true } = {}) {
  const isDark = state.theme === 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  document.documentElement.dataset.palette = state.colorblindMode ? 'colorblind' : 'default';

  workspace.syncAll();

  if (redrawMap) {
    if (mapInitialized) {
      mapView.refreshPalette();
    }
    if (hubController) {
      hubController.syncAppearance();
    }
  }
}

function setQuestionType(nextType) {
  if (isExamRunning(state)) return;
  if (!['find', 'identify-choice', 'identify-type'].includes(nextType)) return;
  if (nextType === state.questionType) return;

  const prevType = state.questionType;
  const wasReverse = isReverseMode(state);
  state.questionType = nextType;
  persistSettings();
  workspace.syncAll();

  analytics.trackEvent('question_type_changed', {
    pack_id: state.pack.id,
    pack_title: getPresetPackTitle(state.pack),
    subject_id: state.pack.subject,
    mode: state.mode,
    from_question_type: prevType,
    to_question_type: nextType,
    deck_source: getDeckSource(state.activeDeck),
  });

  if (wasReverse && nextType === 'find') {
    mapView.zoomReset();
  }

  if (state.mode === 'exam') {
    quizEngine.prepareExamIdle();
  } else if (state.mode === 'practice') {
    quizEngine.startNewRound(null, { abandonReason: 'question_type_changed' });
  } else {
    state.quizFiltersDirty = true;
    hud.updateHUD();
    mapView.updateFeatureVisuals();
  }
}

function refreshPackUI() {
  hud.renderPackHeaderAndLegend();
  deckBuilder.renderSidebarDecks();
  workspace.syncAll();
}

function applyPracticeRuleChange() {
  state.practiceTier = detectPracticeTier(state.practiceRules);
  state.pendingSpellcheck = null;
  hud.closeTypeSuggestions();
  workspace.syncAll();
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
  workspace.syncAll();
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
  sidebar.clearStudySearch();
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
  } else {
    quizEngine.startNewRound(null, { abandonReason: 'deck_changed' });
  }

  const count = state.activeDeck ? state.activeDeck.featureIds.size : state.features.length;
  const deckSummary = state.activeDeck
    ? summarizeCustomDeckContents(state.pack, state.activeDeck.featureIds)
    : null;
  if (reason === 'saved') {
    analytics.trackEvent('custom_deck_saved', {
      pack_id: state.pack.id,
      pack_title: getPresetPackTitle(state.pack),
      subject_id: state.pack.subject,
      ...(deckSummary || { item_count: count }),
    });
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
    analytics.trackEvent('custom_deck_opened', {
      pack_id: state.pack.id,
      pack_title: getPresetPackTitle(state.pack),
      subject_id: state.pack.subject,
      ...(deckSummary || { item_count: count }),
      surface: reason === 'local' ? 'hub' : 'sidebar',
    });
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
  sidebar.clearStudySearch();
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
  } else {
    quizEngine.startNewRound(null, { abandonReason: 'deck_changed' });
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
  } else {
    quizEngine.startNewRound(null, { abandonReason: 'filter_changed' });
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
    workspace.syncAll();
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
  sidebar.clearStudySearch();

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

  quizEngine.flushStudySession('pack_switched');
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
      const completed = findMatchingCompletedRound(nextProgress, state);
      if (!quizEngine.restoreCompletedRound(completed)) {
        quizEngine.startNewRound();
      }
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

function setMode(mode, shouldPersist = true) {
  if (mode === state.mode && shouldPersist) return;

  if (!confirmLeaveRunningExam()) return;

  const prevMode = state.mode;
  if (prevMode === 'study' && mode !== 'study') {
    quizEngine.flushStudySession('mode_changed');
  }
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

  if (mode !== prevMode) {
    analytics.trackEvent('mode_changed', {
      pack_id: state.pack.id,
      pack_title: getPresetPackTitle(state.pack),
      subject_id: state.pack.subject,
      from_mode: prevMode,
      to_mode: mode,
      level: state.selectedLevel,
      deck_source: getDeckSource(state.activeDeck),
    });
  }

  if (mode === 'exam') {
    quizEngine.prepareExamIdle();
  } else if (mode === 'practice') {
    if (prevMode === 'exam' || state.roundPool.length === 0) {
      const restoredSnap = quizEngine.restorePracticeSnapshot();
      if (!restoredSnap) {
        const stored = loadProgress(state.pack.id, state.pack);
        const scopeKey = buildRoundSessionKey(state);
        const storedRound = stored.activeRounds?.[scopeKey] || stored.activeRound;
        const restoredSaved = quizEngine.restoreRound(storedRound);
        if (!restoredSaved) {
          const completed = stored.completedRounds?.[scopeKey] || null;
          if (!quizEngine.restoreCompletedRound(completed)) {
            quizEngine.startNewRound();
          }
        }
      }
    } else if (state.quizFiltersDirty) {
      quizEngine.startNewRound();
    } else {
      mapView.updateFeatureVisuals();
      hud.updateHUD();
      if (isCompletedPracticeRoundInState(state)) {
        hud.showSummaryModal();
      } else if (isReverseMode(state) && state.currentTarget) {
        quizEngine.focusCurrentTarget();
      }
    }
  } else {
    mapView.updateFeatureVisuals();
    hud.updateHUD();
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
  } else {
    quizEngine.startNewRound();
  }

  workspace.syncAll();
  hud.showToast('info', t('toast.storageResetTitle'), t('toast.storageResetSub'), 2800);
  sidebar.closeMobileSidebar();
}

function isPerfLabRequested() {
  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.has('perf') && searchParams.get('perf') !== '0') return true;
  const hash = window.location.hash || '';
  const qIdx = hash.indexOf('?');
  if (qIdx !== -1) {
    const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
    if (hashParams.has('perf') && hashParams.get('perf') !== '0') return true;
  }
  return false;
}

function maybeMountPerfLab() {
  if (!__FEATURE_PERF_LAB__ || !mapInitialized || !isPerfLabRequested()) return;
  import('./utils/perfLab.js').then(({ mountPerfLab }) => {
    mountPerfLab({ dom, state, mapView });
  });
}

async function ensureMapInitialized() {
  if (mapInitialized) return true;
  if (mapInitPromise) return mapInitPromise;
  mapInitPromise = (async () => {
    const ok = await mapView.init();
    if (ok) {
      mapInitialized = true;
      maybeMountPerfLab();
    } else {
      mapInitPromise = null;
    }
    return ok;
  })();
  return mapInitPromise;
}

function showHubView(route) {
  if (!__FEATURE_SUITE_HUB__ || !hubController || !dom.suiteHub) return;

  examConfirm.closeModal();
  if (currentView === 'workspace' && mapInitialized) {
    quizEngine.flushStudySession('returned_to_hub');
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
  currentHubRouteView = route?.view || 'landing';
  if (typeof document !== 'undefined') {
    if (currentHubRouteView === 'profile') {
      document.title = `${t('profile.title')} | ${t('hub.suiteTitle')}`;
    } else if (currentHubRouteView === 'subject' || currentHubRouteView === 'track') {
      const subTitle = subjectRegistry.getSubjectById(route?.subjectId)?.title || 'Földrajz';
      document.title = `${subTitle} | ${t('hub.suiteTitle')}`;
    } else {
      document.title = `${t('hub.suiteTitle')} | ${t('hub.suiteSubtitle')}`;
    }
  }
  delete document.documentElement.dataset.bootView;
  document.body.classList.add('is-hub-view');
  dom.suiteHub.classList.remove('is-hidden');
  hubController.render(route);
  window.scrollTo(0, 0);
  analytics.trackPageview({
    view: currentHubRouteView,
    subjectId: route?.subjectId || null,
    trackId: route?.trackId || null,
  });
}

function bootInitialWorkspaceRound() {
  if (sharedDeckOnBoot) {
    analytics.trackEvent('shared_deck_opened', {
      pack_id: state.pack.id,
      pack_title: getPresetPackTitle(state.pack),
      subject_id: state.pack.subject,
      ...summarizeCustomDeckContents(state.pack, sharedDeckOnBoot.featureIds),
      entry: 'boot',
    });
  }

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
      const completed = findMatchingCompletedRound(savedProgress, state);
      if (!quizEngine.restoreCompletedRound(completed)) {
        quizEngine.startNewRound();
      }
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
    const completed = findMatchingCompletedRound(savedProgress, state);
    if (!quizEngine.restoreCompletedRound(completed)) {
      quizEngine.startNewRound();
    }
  }
}

async function enterWorkspace({
  packId = null,
  mode = null,
  deck = null,
  reason = null,
  source = null,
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
  delete document.documentElement.dataset.bootView;
  document.body.classList.remove('is-hub-view');
  if (dom.suiteHub) dom.suiteHub.classList.add('is-hidden');
  if (__FEATURE_SUITE_HUB__) {
    workspace.setShowBackToHub(true);
  }

  const ok = await ensureMapInitialized();
  if (!ok) return;

  if (examTier && EXAM_TIERS[examTier]) {
    state.examTier = examTier;
    workspace.syncAll();
  }

  const targetPackId = packId || state.pack.id;
  const targetPack = packRegistry.getPackById(targetPackId);
  analytics.trackPageview({
    view: 'workspace',
    subjectId: targetPack.subject,
    packId: targetPack.id,
  });
  analytics.trackEvent('pack_opened', {
    pack_id: targetPack.id,
    pack_title: getPresetPackTitle(targetPack),
    subject_id: targetPack.subject,
    mode: mode || state.mode,
    level: state.selectedLevel,
    source:
      source ||
      (isInitialBoot
        ? 'boot'
        : resumeActiveRound
          ? 'continue'
          : autoStartExam
            ? 'exam'
            : deck
              ? 'deck'
              : 'hub'),
    deck_source: deck
      ? getDeckSource(deck)
      : targetPackId === state.pack.id
        ? getDeckSource(state.activeDeck)
        : 'preset',
  });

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
    if (
      isCompletedPracticeRoundInState(state) ||
      (state.mode === 'exam' && state.examStatus === 'finished')
    ) {
      hud.showSummaryModal();
    }
  }
}

function openExamConfirmModal({ packId = null, trackId = null } = {}) {
  examConfirm.openModal({
    packId,
    trackId,
    fromHub: currentView === 'hub',
  });
}

async function confirmAndStartExam(draft) {
  if (!draft) return;
  examConfirm.closeModal();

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
  maybeMountPerfLab();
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
      const sharedPack = packRegistry.getPackById(decoded.packId);
      analytics.trackEvent('shared_deck_opened', {
        pack_id: decoded.packId,
        pack_title: getPresetPackTitle(sharedPack),
        subject_id: sharedPack?.subject || 'geography',
        ...summarizeCustomDeckContents(sharedPack, decoded.featureIds),
        entry: 'hashchange',
      });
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
        source: launch?.source || null,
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
  const sharedPack = packRegistry.getPackById(decoded.packId);
  analytics.trackEvent('shared_deck_opened', {
    pack_id: decoded.packId,
    pack_title: getPresetPackTitle(sharedPack),
    subject_id: sharedPack?.subject || 'geography',
    ...summarizeCustomDeckContents(sharedPack, decoded.featureIds),
    entry: 'hashchange',
  });
  if (decoded.packId !== state.pack.id) {
    switchPack(decoded.packId, { deck: decoded, reason: 'shared', shouldClearHash: false });
  } else {
    activateDeck(decoded, 'shared');
  }
}

function bindGlobalEvents() {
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

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      quizEngine.flushStudySession('page_hidden');
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && examConfirm.isOpen()) {
      examConfirm.closeModal();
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
      } else if (hud.isStudyDetailOpen()) {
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
        triggerHint();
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
}

async function init() {
  analytics.init({ enabled: state.analyticsEnabled !== false });
  analytics.installErrorHandlers();
  applyAppearance({ redrawMap: false });
  refreshPackUI();
  sidebar.syncResponsiveState();
  hud.setModeUI(state.mode);
  bindGlobalEvents();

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
      onOpenProfile: () => {
        window.location.hash = buildRouteHash({ view: 'profile' });
      },
      onBackFromProfile: () => {
        const subjects = subjectRegistry.getEnabledSubjects();
        const target =
          subjects.length > 1
            ? buildRouteHash({ view: 'landing' })
            : buildRouteHash({ view: 'subject', subjectId: subjects[0]?.id || 'geography' });
        window.location.hash = target;
      },
      onOpenPack: ({ packId, level = null, practiceTier = null, recommendation = null }) => {
        if (!packRegistry.hasPack(packId)) return;
        const pack = packRegistry.getPackById(packId);
        let settingsChanged = false;
        if (level && isValidEducationLevel(level) && level !== state.selectedLevel) {
          state.selectedLevel = level;
          settingsChanged = true;
        }
        if (practiceTier && PRACTICE_PRESETS[practiceTier] && practiceTier !== state.practiceTier) {
          state.practiceTier = practiceTier;
          state.practiceRules = { ...PRACTICE_PRESETS[practiceTier] };
          settingsChanged = true;
        }
        if (settingsChanged) {
          state.quizFiltersDirty = true;
          persistSettings();
          refreshPackUI();
        }
        if (recommendation) {
          analytics.trackEvent('hub_recommendation_clicked', {
            track_id: recommendation.trackId || null,
            kind: recommendation.kind || null,
            action_type: recommendation.actionType || 'pack',
            pack_id: pack.id,
            pack_title: getPresetPackTitle(pack),
            subject_id: pack.subject,
            level: recommendation.level || state.selectedLevel,
            practice_tier: recommendation.practiceTier || null,
          });
        }
        const learningMode = state.mode === 'study' ? 'study' : 'practice';
        const launchSource = recommendation ? 'recommendation' : null;
        pendingHubLaunch = { mode: learningMode, source: launchSource };
        const nextHash = buildRouteHash({
          view: 'workspace',
          subjectId: pack.subject,
          packId: pack.id,
        });
        if (window.location.hash === nextHash) {
          pendingHubLaunch = null;
          enterWorkspace({ packId: pack.id, mode: learningMode, source: launchSource });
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
        if (packRegistry.hasPack(packId)) {
          const pack = packRegistry.getPackById(packId);
          const saved = loadProgress(packId, pack);
          const dismissed = saved?.activeRounds?.[sessionKey];
          const total = Array.isArray(dismissed?.roundPoolIds) ? dismissed.roundPoolIds.length : 0;
          const foundCount = Array.isArray(dismissed?.foundIds) ? dismissed.foundIds.length : 0;
          const skippedCount = Array.isArray(dismissed?.skippedIds) ? dismissed.skippedIds.length : 0;
          const everSkippedCount = Array.isArray(dismissed?.everSkippedIds)
            ? dismissed.everSkippedIds.length
            : 0;
          if (
            total > 0 &&
            (foundCount > 0 || (dismissed.totalClicks || 0) > 0 || everSkippedCount > 0)
          ) {
            analytics.trackEvent('practice_round_abandoned', {
              pack_id: pack.id,
              pack_title: getPresetPackTitle(pack),
              subject_id: pack.subject,
              question_type: dismissed.questionType || 'find',
              practice_tier: state.practiceTier,
              level: dismissed.selectedLevel || 'all',
              item_count: total,
              found_count: foundCount,
              skipped_count: skippedCount,
              completion_pct: Math.round((foundCount / total) * 100),
              is_subset_drill: Boolean(
                Array.isArray(dismissed.practiceSubsetIds) && dismissed.practiceSubsetIds.length > 0
              ),
              is_custom_deck: Boolean(dismissed.deckId),
              deck_source: dismissed.deckId ? 'custom_deck' : 'preset',
              reason: 'hub_dismissed',
            });
          }
        }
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
      onOpenExamConfirm: ({ trackId, recommendation = null }) => {
        if (recommendation) {
          const recPack =
            recommendation.packId && packRegistry.hasPack(recommendation.packId)
              ? packRegistry.getPackById(recommendation.packId)
              : null;
          analytics.trackEvent('hub_recommendation_clicked', {
            track_id: recommendation.trackId || trackId || null,
            kind: recommendation.kind || null,
            action_type: recommendation.actionType || 'exam',
            pack_id: recommendation.packId || null,
            pack_title: getPresetPackTitle(recPack),
            subject_id: 'geography',
            level: recommendation.level || state.selectedLevel,
            practice_tier: recommendation.practiceTier || null,
          });
        }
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
        analytics.trackEvent('education_level_changed', {
          level,
          surface: currentHubRouteView === 'profile' ? 'profile' : 'hub',
        });
      },
      onToggleTheme: () => {
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
        applyAppearance();
        persistSettings();
        analytics.trackEvent('appearance_changed', {
          setting: 'theme',
          value: state.theme,
        });
      },
      onToggleColorblind: () => {
        state.colorblindMode = !state.colorblindMode;
        applyAppearance();
        persistSettings();
        analytics.trackEvent('appearance_changed', {
          setting: 'colorblind',
          value: state.colorblindMode,
        });
      },
      onToggleAnalytics: () => {
        state.analyticsEnabled = !(state.analyticsEnabled !== false);
        analytics.setEnabled(state.analyticsEnabled);
        persistSettings();
        if (hubController) hubController.syncAppearance();
      },
      onResetPackProgress: (packId) => {
        if (!packRegistry.hasPack(packId)) return;
        const pack = packRegistry.getPackById(packId);
        clearPackProgress(packId);
        if (state.pack.id === packId) {
          state.itemStats = {};
          state.lifetime = { ...DEFAULT_LIFETIME };
          state.roundScope = null;
          state.roundPool = [];
          state.queue = [];
          state.skippedQueue = [];
          state.currentTarget = null;
          state.foundIds.clear();
          state.missedIds.clear();
          state.skippedIds.clear();
          state.everSkippedIds.clear();
          state.firstTryIds.clear();
          state.quizFiltersDirty = true;
        }
        if (hubController) hubController.syncAppearance();
        hud.showToast(
          'info',
          t('profile.packResetToastTitle'),
          t('profile.packResetToastSub', { name: pack.hubTitle || pack.title }),
          2600
        );
      },
      onResetSubjectProgress: (subjectId) => {
        if (!subjectRegistry.hasSubject(subjectId)) return;
        const sub = subjectRegistry.getSubjectById(subjectId);
        clearSubjectProgress(subjectId, packRegistry);
        if (state.pack.subject === subjectId) {
          state.itemStats = {};
          state.lifetime = { ...DEFAULT_LIFETIME };
          state.roundScope = null;
          state.roundPool = [];
          state.queue = [];
          state.skippedQueue = [];
          state.currentTarget = null;
          state.foundIds.clear();
          state.missedIds.clear();
          state.skippedIds.clear();
          state.everSkippedIds.clear();
          state.firstTryIds.clear();
          state.quizFiltersDirty = true;
        }
        if (hubController) hubController.syncAppearance();
        hud.showToast(
          'info',
          t('profile.subjectResetToastTitle'),
          t('profile.subjectResetToastSub', { name: sub.title }),
          2800
        );
      },
      onClearProgress: () => {
        clearProgressStorage();
        state.itemStats = {};
        state.lifetime = { ...DEFAULT_LIFETIME };
        state.roundScope = null;
        state.roundPool = [];
        state.queue = [];
        state.skippedQueue = [];
        state.currentTarget = null;
        state.foundIds.clear();
        state.missedIds.clear();
        state.skippedIds.clear();
        state.everSkippedIds.clear();
        state.firstTryIds.clear();
        state.quizFiltersDirty = true;
        if (hubController) hubController.syncAppearance();
        hud.showToast('info', t('toast.storageResetTitle'), t('toast.storageResetSub'), 2800);
      },
      onClearAllData: () => {
        clearAllStorage();
        state.itemStats = {};
        state.lifetime = { ...DEFAULT_LIFETIME };
        state.activeDeck = null;
        state.selectedLevel = DEFAULT_SETTINGS.selectedLevel;
        state.selectedCat = DEFAULT_SETTINGS.selectedCat;
        state.selectedSubcat = DEFAULT_SETTINGS.selectedSubcat;
        state.selectedContinent = DEFAULT_SETTINGS.selectedContinent;
        state.theme = DEFAULT_SETTINGS.theme;
        state.colorblindMode = DEFAULT_SETTINGS.colorblindMode;
        state.analyticsEnabled = DEFAULT_SETTINGS.analyticsEnabled;
        analytics.setEnabled(state.analyticsEnabled);
        state.baseOpacity = DEFAULT_SETTINGS.baseOpacity;
        state.practiceTier = DEFAULT_SETTINGS.practiceTier;
        state.practiceRules = { ...DEFAULT_SETTINGS.practiceRules };
        state.examTier = DEFAULT_SETTINGS.examTier;
        state.examTimerMode = DEFAULT_SETTINGS.examTimerMode;
        state.examQuestionCount = DEFAULT_SETTINGS.examQuestionCount;
        state.examFixedTimeSec = DEFAULT_SETTINGS.examFixedTimeSec;
        state.roundScope = null;
        state.roundPool = [];
        state.queue = [];
        state.skippedQueue = [];
        state.currentTarget = null;
        state.foundIds.clear();
        state.missedIds.clear();
        state.skippedIds.clear();
        state.everSkippedIds.clear();
        state.firstTryIds.clear();
        state.quizFiltersDirty = true;
        applyAppearance();
        refreshPackUI();
        if (hubController) hubController.syncAppearance();
        hud.showToast(
          'info',
          t('profile.allClearedToastTitle'),
          t('profile.allClearedToastSub'),
          3000
        );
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
  analytics.trackPageview({
    view: 'workspace',
    subjectId: state.pack.subject,
    packId: state.pack.id,
  });
  analytics.trackEvent('pack_opened', {
    pack_id: state.pack.id,
    pack_title: getPresetPackTitle(state.pack),
    subject_id: state.pack.subject,
    mode: state.mode,
    level: state.selectedLevel,
    source: 'boot',
    deck_source: getDeckSource(state.activeDeck),
  });
  bootInitialWorkspaceRound();
}

init();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      analytics.trackError({
        errorType: 'sw_register_failed',
        source: 'service_worker',
        message: err?.message || err?.name || 'Service worker registration failed',
      });
    });
  });
}
