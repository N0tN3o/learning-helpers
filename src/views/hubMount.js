import { mount, unmount } from 'svelte';
import HubView from '../components/hub/HubView.svelte';
import { createHubState } from './hubState.svelte.js';

export function mountHubView({
  root,
  state,
  subjectRegistry,
  packRegistry,
  examTracks,
  onSelectSubject,
  onBackToSubjects,
  onOpenProfile,
  onBackFromProfile,
  onOpenPack,
  onContinueRound,
  onDismissRound,
  onOpenExamConfirm,
  onOpenDeck,
  onShareDeck,
  onSelectLevel,
  onToggleTheme,
  onToggleColorblind,
  onToggleAnalytics,
  onResetPackProgress,
  onResetSubjectProgress,
  onClearProgress,
  onClearAllData,
}) {
  if (!root) {
    return {
      render() {},
      syncAppearance() {},
      destroy() {},
    };
  }

  const hubState = createHubState({
    route: null,
    selectedLevel: state.selectedLevel || 'all',
    practiceTier: state.practiceTier || 'easy',
    theme: state.theme || 'light',
    colorblindMode: Boolean(state.colorblindMode),
    analyticsEnabled: state.analyticsEnabled !== false,
  });

  root.innerHTML = '';
  let mounted = mount(HubView, {
    target: root,
    props: {
      hubState,
      subjectRegistry,
      packRegistry,
      examTracks,
      onSelectSubject,
      onBackToSubjects,
      onOpenProfile,
      onBackFromProfile,
      onOpenPack,
      onContinueRound,
      onDismissRound,
      onOpenExamConfirm,
      onOpenDeck,
      onShareDeck,
      onSelectLevel,
      onToggleTheme,
      onToggleColorblind,
      onToggleAnalytics,
      onResetPackProgress,
      onResetSubjectProgress,
      onClearProgress,
      onClearAllData,
    },
  });

  function syncFromAppState() {
    hubState.selectedLevel = state.selectedLevel || 'all';
    hubState.practiceTier = state.practiceTier || 'easy';
    hubState.theme = state.theme || 'light';
    hubState.colorblindMode = Boolean(state.colorblindMode);
    hubState.analyticsEnabled = state.analyticsEnabled !== false;
    hubState.bump();
  }

  return {
    render(route) {
      hubState.route = route;
      syncFromAppState();
    },
    syncAppearance() {
      syncFromAppState();
    },
    destroy() {
      if (mounted) {
        unmount(mounted);
        mounted = null;
      }
    },
  };
}
