<script>
  import AppHeader from './AppHeader.svelte';
  import DeckBuilderModal from './DeckBuilderModal.svelte';
  import ExamConfirmModal from './ExamConfirmModal.svelte';
  import FeedbackToast from './FeedbackToast.svelte';
  import MapStage from './MapStage.svelte';
  import MapTooltip from './MapTooltip.svelte';
  import ShortcutsModal from './ShortcutsModal.svelte';
  import Sidebar from './Sidebar.svelte';
  import SummaryModal from './SummaryModal.svelte';

  let {
    ws,
    appState,
    packRegistry,
    examTracks,
    callbacks,
    onCanvasReady,
    registerPromptApi,
  } = $props();

  $effect(() => {
    function handleDocumentClick(e) {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      if (callbacks.isTypeSuggestionsOpen?.() && !target.closest('.reverse-input-wrap')) {
        callbacks.closeTypeSuggestions?.();
      }
      if (ws.openPopover === 'skipped' && !target.closest('.skip-revisit-wrap')) {
        ws.openPopover = null;
      }
      if (ws.openPopover === 'giveUp' && !target.closest('.give-up-wrap')) {
        ws.openPopover = null;
      }
      if (ws.openPopover === 'opacity' && !target.closest('.opacity-wrap')) {
        ws.openPopover = null;
      }
    }

    function handlePointerDown(e) {
      const target = e.target;
      if (target && typeof target.closest === 'function' && target.closest('#map-canvas')) {
        if (ws.openPopover) ws.openPopover = null;
      }
    }

    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  });
</script>

<AppHeader
  {ws}
  {appState}
  onToggleSidebar={callbacks.onToggleSidebar}
  onBackToHub={callbacks.onBackToHub}
  onSelectMode={callbacks.onSelectMode}
  onOpenExamConfirm={callbacks.onOpenExamConfirm}
  onToggleColorblind={callbacks.onToggleColorblind}
  onToggleTheme={callbacks.onToggleTheme}
  onToggleShortcuts={callbacks.onToggleShortcuts}
  onStartExam={callbacks.onStartExam}
  onFocusTarget={callbacks.onFocusTarget}
  onReopenSummary={callbacks.onReopenSummary}
  onNewExam={callbacks.onNewExam}
  onClearFilters={callbacks.onClearFilters}
  onShowHint={callbacks.onShowHint}
  onRevisitSkipped={callbacks.onRevisitSkipped}
  onSkipItem={callbacks.onSkipItem}
  onGiveUpItem={callbacks.onGiveUpItem}
  onFinishRemainingSkipped={callbacks.onFinishRemainingSkipped}
  onAbortExam={callbacks.onAbortExam}
  onStartSkippedReview={callbacks.onStartSkippedReview}
  onSubmitReverseChoice={callbacks.onSubmitReverseChoice}
  onSubmitReverseTyped={callbacks.onSubmitReverseTyped}
  {registerPromptApi}
/>

<div class="workspace">
  <Sidebar
    {ws}
    {appState}
    {packRegistry}
    onCloseMobileSidebar={callbacks.onCloseMobileSidebar}
    onSetQuestionType={callbacks.onSetQuestionType}
    onSetPracticeTier={callbacks.onSetPracticeTier}
    onSetExamTier={callbacks.onSetExamTier}
    onToggleExamTimer={callbacks.onToggleExamTimer}
    onSwitchPack={callbacks.onSwitchPack}
    onOpenDeckBuilder={callbacks.onOpenDeckBuilder}
    onActivateDeck={callbacks.onActivateDeck}
    onExitDeck={callbacks.onExitDeck}
    onShareDeck={callbacks.onShareDeck}
    onNotify={callbacks.onNotify}
    onSelectLevel={callbacks.onSelectLevel}
    onSelectCategory={callbacks.onSelectCategory}
    onSelectSubcategory={callbacks.onSelectSubcategory}
    onSelectContinent={callbacks.onSelectContinent}
    onStudySelect={callbacks.onStudySelect}
    onTogglePracticeRule={callbacks.onTogglePracticeRule}
    onToggleSmartOrder={callbacks.onToggleSmartOrder}
    onToggleFocusMode={callbacks.onToggleFocusMode}
    onToggleSound={callbacks.onToggleSound}
    onToggleDarkMode={callbacks.onToggleDarkMode}
    onPracticeWeak={callbacks.onPracticeWeak}
    onResetStorage={callbacks.onResetStorage}
    onRestartQuiz={callbacks.onRestartQuiz}
  />

  <MapStage
    {ws}
    {appState}
    {onCanvasReady}
    onZoomRegion={callbacks.onZoomRegion}
    onZoomIn={callbacks.onZoomIn}
    onZoomOut={callbacks.onZoomOut}
    onZoomReset={callbacks.onZoomReset}
    onStudyDetailZoom={callbacks.onStudyDetailZoom}
    onStudyDetailClose={callbacks.onStudyDetailClose}
    onOpacityInput={callbacks.onOpacityInput}
    onOpacityCommit={callbacks.onOpacityCommit}
  />
</div>

<SummaryModal
  {ws}
  {appState}
  onClose={callbacks.onCloseSummary}
  onBackToHub={callbacks.onBackToHub}
  onPracticeMissed={callbacks.onPracticeMissed}
  onPracticeSkipped={callbacks.onPracticeSkipped}
  onPlayAgain={callbacks.onPlayAgain}
/>

<DeckBuilderModal
  {ws}
  {appState}
  onClose={callbacks.onCloseDeckBuilder}
  onActivateDeck={callbacks.onActivateDeck}
  onRenameActiveDeck={callbacks.onRenameActiveDeck}
  onShareDeck={callbacks.onShareDeck}
  onNotify={callbacks.onNotify}
/>

<ShortcutsModal {ws} onClose={callbacks.onCloseShortcuts} />

<ExamConfirmModal
  {ws}
  {appState}
  {packRegistry}
  {examTracks}
  onClose={callbacks.onCloseExamConfirm}
  onConfirmStart={callbacks.onConfirmStartExam}
/>

<MapTooltip {ws} />
<FeedbackToast {ws} />
