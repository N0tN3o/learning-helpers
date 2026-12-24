import { mount, unmount } from 'svelte';
import WorkspaceShell from '../components/workspace/WorkspaceShell.svelte';
import { getEffectiveRules } from '../quiz/difficulty.js';
import { isExamRunning } from '../state/store.js';
import { playSound } from '../utils/audio.js';
import {
  createExamConfirmDraft,
  getCategoryLabel as getCatLabelForPack,
} from './workspaceHelpers.js';
import { DESKTOP_BREAKPOINT, createWorkspaceState } from './workspaceState.svelte.js';

function canHover() {
  return (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function' ||
    window.matchMedia('(hover: hover)').matches
  );
}

export function mountWorkspaceView({
  root,
  suiteHubEl = null,
  state,
  packRegistry,
  examTracks,
  callbacks = {},
}) {
  const firstRegion = state.pack?.regionViews?.[0]?.id || null;
  const ws = createWorkspaceState({
    showBackToHub: false,
    activeZoomRegion: firstRegion,
  });

  let canvasRef = null;
  let promptApi = null;
  let toastTimer = null;

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    if (ws.toast.visible) {
      ws.setToast({ ...ws.toast, visible: false });
    }
  }

  function showToast(type, title, sub = '', duration = 2200) {
    const validTypes = new Set(['correct', 'wrong', 'info', 'hint']);
    const variant = validTypes.has(type) ? type : 'info';
    ws.setToast({
      visible: true,
      type: variant,
      title: String(title || ''),
      sub: String(sub || ''),
    });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = null;
      ws.setToast({ ...ws.toast, visible: false });
    }, duration);
  }

  function moveTooltip(event) {
    if (!ws.tooltip.visible || !event) return;
    ws.setTooltip({
      ...ws.tooltip,
      x: event.clientX,
      y: event.clientY,
    });
  }

  function handleFeatureHover(f, event, show) {
    const rules = getEffectiveRules(state);
    const allowInMode =
      state.mode === 'study' ||
      (state.mode === 'practice' && rules.showSolvedTooltip && state.foundIds.has(f?.id)) ||
      (state.mode === 'practice' &&
        !state.currentTarget &&
        !state.skippedReviewGate &&
        state.roundPool.length > 0) ||
      (state.mode === 'exam' && state.examStatus === 'finished');

    const allowTooltip = Boolean(show && f && canHover() && allowInMode);
    if (!allowTooltip) {
      if (ws.tooltip.visible) {
        ws.setTooltip({ ...ws.tooltip, visible: false });
      }
      return;
    }

    ws.setTooltip({
      visible: true,
      x: event ? event.clientX : ws.tooltip.x,
      y: event ? event.clientY : ws.tooltip.y,
      catLabel: getCatLabelForPack(state.pack, f),
      continent: state.pack.continents.length > 1 ? f.continent || '' : '',
      name: f.name || '',
      note: f.note || '',
    });
  }

  function closeAllPopovers() {
    if (ws.openPopover !== null) {
      ws.openPopover = null;
    }
  }

  function closeTypeSuggestions() {
    promptApi?.closeSuggestions?.();
  }

  function isTypeSuggestionsOpen() {
    return Boolean(promptApi?.isSuggestionsOpen?.());
  }

  function clampTypeSuggestionsHeight() {
    promptApi?.clampSuggestionsHeight?.();
  }

  function syncResponsiveState() {
    const desktop = typeof window !== 'undefined' ? window.innerWidth >= DESKTOP_BREAKPOINT : true;
    ws.isDesktop = desktop;
    if (desktop && ws.sidebarOpenMobile) {
      ws.sidebarOpenMobile = false;
    }
  }

  function closeMobileSidebar() {
    if (typeof window === 'undefined' || window.innerWidth < DESKTOP_BREAKPOINT) {
      ws.sidebarOpenMobile = false;
    }
  }

  function toggleSidebar() {
    if (typeof window !== 'undefined' && window.innerWidth < DESKTOP_BREAKPOINT) {
      if (!ws.sidebarOpenMobile) {
        hideToast();
      }
      ws.sidebarOpenMobile = !ws.sidebarOpenMobile;
    } else {
      ws.sidebarCollapsedDesktop = !ws.sidebarCollapsedDesktop;
    }
  }

  function closeSummaryModal() {
    if (ws.activeModal === 'summary') {
      ws.activeModal = 'none';
    }
  }

  function closeShortcutsModal() {
    if (ws.activeModal === 'shortcuts') {
      ws.activeModal = 'none';
    }
  }

  function closeDeckBuilderModal() {
    if (ws.activeModal === 'deckBuilder') {
      ws.activeModal = 'none';
    }
  }

  function closeExamConfirmModal() {
    ws.examConfirmDraft = null;
    if (ws.activeModal === 'examConfirm') {
      ws.activeModal = 'none';
    }
  }

  const shellCallbacks = {
    ...callbacks,
    onToggleSidebar: () => toggleSidebar(),
    onCloseMobileSidebar: () => closeMobileSidebar(),
    onToggleShortcuts: () => hud.toggleShortcutsModal(),
    onCloseSummary: () => closeSummaryModal(),
    onCloseShortcuts: () => closeShortcutsModal(),
    onCloseDeckBuilder: () => closeDeckBuilderModal(),
    onCloseExamConfirm: () => closeExamConfirmModal(),
    onOpenDeckBuilder: (existingDeck = null) => deckBuilder.openModal(existingDeck),
    onNotify: (type, title, sub) => showToast(type, title, sub, 2400),
    isTypeSuggestionsOpen,
    closeTypeSuggestions,
  };

  root.innerHTML = '';
  let mounted = mount(WorkspaceShell, {
    target: root,
    props: {
      ws,
      appState: state,
      packRegistry,
      examTracks,
      callbacks: shellCallbacks,
      onCanvasReady: (el) => {
        canvasRef = el;
      },
      registerPromptApi: (api) => {
        promptApi = api;
      },
    },
  });

  const dom = {
    get canvas() {
      return canvasRef || root.querySelector('#map-canvas');
    },
    get suiteHub() {
      return suiteHubEl;
    },
  };

  const hud = {
    getCategoryLabel(feature) {
      return getCatLabelForPack(state.pack, feature);
    },
    renderPackHeaderAndLegend() {
      if (typeof document !== 'undefined' && state.pack) {
        document.title = `${state.pack.title} | ${state.pack.subtitle}`;
      }
      const views = Array.isArray(state.pack?.regionViews) ? state.pack.regionViews : [];
      ws.activeZoomRegion = views[0]?.id || null;
      ws.bump();
    },
    renderLegend() {
      ws.bump();
    },
    updateHUD() {
      if (state.mode === 'study' || (state.mode === 'exam' && state.examStatus === 'idle')) {
        closeTypeSuggestions();
        if (ws.openPopover === 'skipped' || ws.openPopover === 'giveUp') {
          ws.openPopover = null;
        }
      }
      ws.bump();
    },
    updateTimerDisplay() {
      ws.bumpTimer();
    },
    showStudyDetail(feature) {
      if (!feature) return;
      ws.studyDetailFeatureId = feature.id;
      ws.bump();
    },
    hideStudyDetail() {
      ws.studyDetailFeatureId = null;
    },
    isStudyDetailOpen() {
      return Boolean(ws.studyDetailFeatureId);
    },
    showToast,
    hideToast,
    moveTooltip,
    handleFeatureHover,
    showSummaryModal({ playFanfare = true } = {}) {
      hideToast();
      closeAllPopovers();
      if (playFanfare) {
        playSound('complete', state.soundEnabled);
      }
      ws.activeModal = 'summary';
      ws.bump();
    },
    hideSummaryModal: closeSummaryModal,
    isSummaryModalOpen() {
      return ws.activeModal === 'summary';
    },
    openShortcutsModal() {
      hideToast();
      closeAllPopovers();
      ws.activeModal = 'shortcuts';
    },
    closeShortcutsModal,
    toggleShortcutsModal() {
      if (ws.activeModal === 'shortcuts') {
        closeShortcutsModal();
      } else {
        hud.openShortcutsModal();
      }
    },
    isShortcutsModalOpen() {
      return ws.activeModal === 'shortcuts';
    },
    setModeUI(mode) {
      if (ws.tooltip.visible) {
        ws.setTooltip({ ...ws.tooltip, visible: false });
      }
      closeAllPopovers();
      closeTypeSuggestions();
      if (mode !== 'study') {
        ws.studyDetailFeatureId = null;
      }
      ws.bump();
    },
    closeSkippedPopover() {
      if (ws.openPopover === 'skipped') ws.openPopover = null;
    },
    closeGiveUpPopover() {
      if (ws.openPopover === 'giveUp') ws.openPopover = null;
    },
    closeOpacityPopover() {
      if (ws.openPopover === 'opacity') ws.openPopover = null;
    },
    isSkippedPopoverOpen() {
      return ws.openPopover === 'skipped';
    },
    isGiveUpPopoverOpen() {
      return ws.openPopover === 'giveUp';
    },
    isOpacityPopoverOpen() {
      return ws.openPopover === 'opacity';
    },
    closeTypeSuggestions,
    isTypeSuggestionsOpen,
    clampTypeSuggestionsHeight,
  };

  const sidebar = {
    toggleSidebar,
    closeMobileSidebar,
    syncResponsiveState,
    renderDifficultyControls() {
      ws.bump();
    },
    setExamLocked() {
      ws.bump();
    },
    renderPackSelector() {
      ws.bump();
    },
    renderLevelOptions() {
      ws.bump();
    },
    renderContinentOptions() {
      ws.bump();
    },
    renderCategoryPills() {
      ws.bump();
    },
    renderSubcategoryPills() {
      ws.bump();
    },
    syncStudySelection() {
      ws.bump();
      ws.bumpStudySelection();
    },
    updateStudyList() {
      ws.bump();
    },
    clearStudySearch() {
      ws.studySearchQuery = '';
    },
  };

  const deckBuilder = {
    isOpen() {
      return ws.activeModal === 'deckBuilder';
    },
    openModal(existingDeck = null) {
      if (isExamRunning(state)) return;
      hideToast();
      closeAllPopovers();
      ws.openDeckBuilderDraft(existingDeck);
      ws.activeModal = 'deckBuilder';
      ws.bump();
      callbacks.onDeckBuilderOpened?.({
        action: existingDeck ? 'edit' : 'create',
        existingItemCount:
          existingDeck?.featureIds instanceof Set
            ? existingDeck.featureIds.size
            : Array.isArray(existingDeck?.featureIds)
              ? existingDeck.featureIds.length
              : 0,
      });
    },
    closeModal: closeDeckBuilderModal,
    refreshColors() {
      ws.bump();
    },
    renderSidebarDecks() {
      ws.bumpDecks();
      ws.bump();
    },
  };

  const examConfirm = {
    isOpen() {
      return ws.activeModal === 'examConfirm';
    },
    openModal({ packId = null, trackId = null, fromHub = false } = {}) {
      if (isExamRunning(state)) return;
      hideToast();
      closeAllPopovers();
      ws.examConfirmDraft = createExamConfirmDraft({
        packId,
        trackId,
        fromHub,
        state,
        packRegistry,
        examTracks,
      });
      ws.activeModal = 'examConfirm';
      ws.bump();
    },
    closeModal: closeExamConfirmModal,
  };

  return {
    ws,
    dom,
    hud,
    sidebar,
    deckBuilder,
    examConfirm,
    setShowBackToHub(show) {
      ws.showBackToHub = Boolean(show);
    },
    setActiveZoomRegion(key) {
      ws.activeZoomRegion = key;
    },
    setLoadState({ loading, errorText }) {
      ws.loadingVisible = Boolean(loading);
      if (errorText) {
        ws.loadingText = errorText;
      }
    },
    syncAll() {
      ws.bump();
    },
    destroy() {
      clearTimeout(toastTimer);
      toastTimer = null;
      if (mounted) {
        unmount(mounted);
        mounted = null;
      }
    },
  };
}
