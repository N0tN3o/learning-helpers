import { t } from '../i18n/index.js';

export const DESKTOP_BREAKPOINT = 1024;

export function createWorkspaceState(initial = {}) {
  let revision = $state(0);
  let timerTick = $state(0);
  let decksRevision = $state(0);

  let showBackToHub = $state(Boolean(initial.showBackToHub));
  let isDesktop = $state(
    typeof window !== 'undefined' ? window.innerWidth >= DESKTOP_BREAKPOINT : true
  );
  let sidebarOpenMobile = $state(false);
  let sidebarCollapsedDesktop = $state(false);

  let loadingVisible = $state(true);
  let loadingText = $state(initial.loadingText || t('map.loading'));
  let activeZoomRegion = $state(initial.activeZoomRegion || null);

  let studySearchQuery = $state('');
  let studySelectionRevision = $state(0);
  let studyDetailFeatureId = $state(null);

  let openPopover = $state(null);
  let activeModal = $state('none');
  let deckBuilderDraft = $state({ existingDeck: null, nonce: 0 });
  let examConfirmDraft = $state(null);

  let toast = $state({
    visible: false,
    type: 'info',
    title: '',
    sub: '',
  });

  let tooltip = $state({
    visible: false,
    x: 0,
    y: 0,
    catLabel: '',
    catColor: '',
    continent: '',
    name: '',
    note: '',
  });

  return {
    get revision() {
      return revision;
    },
    bump() {
      revision += 1;
    },

    get timerTick() {
      return timerTick;
    },
    bumpTimer() {
      timerTick += 1;
    },

    get decksRevision() {
      return decksRevision;
    },
    bumpDecks() {
      decksRevision += 1;
    },

    get showBackToHub() {
      return showBackToHub;
    },
    set showBackToHub(val) {
      showBackToHub = Boolean(val);
    },

    get isDesktop() {
      return isDesktop;
    },
    set isDesktop(val) {
      isDesktop = Boolean(val);
    },

    get sidebarOpenMobile() {
      return sidebarOpenMobile;
    },
    set sidebarOpenMobile(val) {
      sidebarOpenMobile = Boolean(val);
    },

    get sidebarCollapsedDesktop() {
      return sidebarCollapsedDesktop;
    },
    set sidebarCollapsedDesktop(val) {
      sidebarCollapsedDesktop = Boolean(val);
    },

    get loadingVisible() {
      return loadingVisible;
    },
    set loadingVisible(val) {
      loadingVisible = Boolean(val);
    },

    get loadingText() {
      return loadingText;
    },
    set loadingText(val) {
      loadingText = String(val || '');
    },

    get activeZoomRegion() {
      return activeZoomRegion;
    },
    set activeZoomRegion(val) {
      activeZoomRegion = val;
    },

    get studySearchQuery() {
      return studySearchQuery;
    },
    set studySearchQuery(val) {
      studySearchQuery = String(val ?? '');
    },

    get studySelectionRevision() {
      return studySelectionRevision;
    },
    bumpStudySelection() {
      studySelectionRevision += 1;
    },

    get studyDetailFeatureId() {
      return studyDetailFeatureId;
    },
    set studyDetailFeatureId(val) {
      studyDetailFeatureId = val;
    },

    get openPopover() {
      return openPopover;
    },
    set openPopover(val) {
      openPopover = val;
    },

    get activeModal() {
      return activeModal;
    },
    set activeModal(val) {
      activeModal = val;
    },

    get deckBuilderDraft() {
      return deckBuilderDraft;
    },
    openDeckBuilderDraft(existingDeck = null) {
      deckBuilderDraft = {
        existingDeck,
        nonce: deckBuilderDraft.nonce + 1,
      };
    },

    get examConfirmDraft() {
      return examConfirmDraft;
    },
    set examConfirmDraft(val) {
      examConfirmDraft = val;
    },

    get toast() {
      return toast;
    },
    setToast(next) {
      toast = next;
    },

    get tooltip() {
      return tooltip;
    },
    setTooltip(next) {
      tooltip = next;
    },
  };
}
