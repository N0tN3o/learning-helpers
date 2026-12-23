<script>
  import {
    EDUCATION_LEVEL_ORDER,
    EDUCATION_LEVELS,
    featureMatchesLevel,
  } from '../../data/educationLevels.js';
  import {
    deleteCustomDeck,
    loadSavedDecks,
    saveCustomDeck,
  } from '../../deck/deckService.js';
  import { t } from '../../i18n/index.js';
  import { getWeakFeatures } from '../../quiz/spacedRepetition.js';
  import {
    featureMatchesContinent,
    getFeaturesForContinent,
    getFilteredFeatures,
    getLevelScopedFeatures,
    getPackScopedFeatures,
    isExamRunning,
  } from '../../state/store.js';
  import { getShortContinent } from '../../utils/geo.js';
  import { getCategoryColors } from '../../utils/palette.js';
  import { normalizeText } from '../../utils/text.js';
  import {
    buildExamRuleChips,
    formatExamTimerBudgetText,
  } from '../../views/workspaceHelpers.js';

  let {
    ws,
    appState,
    packRegistry,
    onCloseMobileSidebar,
    onSetQuestionType,
    onSetPracticeTier,
    onSetExamTier,
    onToggleExamTimer,
    onSwitchPack,
    onOpenDeckBuilder,
    onActivateDeck,
    onExitDeck,
    onShareDeck,
    onNotify,
    onSelectLevel,
    onSelectCategory,
    onSelectSubcategory,
    onSelectContinent,
    onStudySelect,
    onTogglePracticeRule,
    onToggleSmartOrder,
    onToggleFocusMode,
    onToggleSound,
    onToggleDarkMode,
    onPracticeWeak,
    onResetStorage,
    onRestartQuiz,
  } = $props();

  let studySearchInputEl = $state(null);
  let studyListEl = $state(null);

  let vm = $derived.by(() => {
    void ws.revision;
    void ws.decksRevision;
    const pack = appState.pack;
    const locked = isExamRunning(appState);
    const isStudy = appState.mode === 'study';
    const isPractice = appState.mode === 'practice';
    const isExam = appState.mode === 'exam';

    const hasSuiteHub = typeof __FEATURE_SUITE_HUB__ !== 'undefined' && __FEATURE_SUITE_HUB__;
    const sameGroupPacks = hasSuiteHub
      ? packRegistry.getPacksInGroup(pack)
      : packRegistry.getAllPacks();
    const packScoped = getPackScopedFeatures(appState);
    const levelScoped = getLevelScopedFeatures(appState);
    const continentScoped = getFeaturesForContinent(appState);
    const filtered = getFilteredFeatures(appState);
    const weakCount = getWeakFeatures(packScoped, appState.itemStats).length;

    const levelOptions = EDUCATION_LEVEL_ORDER.map((levelId) => {
      const meta = EDUCATION_LEVELS[levelId];
      const count = packScoped.filter((f) => featureMatchesLevel(f, levelId)).length;
      return {
        id: levelId,
        label: `${t(meta.labelKey)} (${count})`,
        disabled: count === 0 && appState.selectedLevel !== levelId,
      };
    });

    const continentOptions = [
      {
        id: 'all',
        label: `${t('sidebar.allContinents')} (${levelScoped.length})`,
        disabled: false,
      },
      ...pack.continents.map((c) => {
        const count = levelScoped.filter((f) => featureMatchesContinent(f, c)).length;
        return {
          id: c,
          label: `${c} (${count})`,
          disabled: count === 0 && appState.selectedContinent !== c,
        };
      }),
    ];

    const categoryPills = [
      {
        id: 'all',
        label: t('sidebar.allItems', { count: continentScoped.length }),
        color: '#0284c7',
        count: continentScoped.length,
        active: appState.selectedCat === 'all',
        empty: continentScoped.length === 0,
      },
      ...pack.categoryOrder.map((cid) => {
        const cat = pack.categories[cid];
        const colors = getCategoryColors(pack, cid, null, {
          colorblindMode: appState.colorblindMode,
          theme: appState.theme,
        });
        const count = continentScoped.filter((f) => f.cat === cid).length;
        return {
          id: cid,
          label: cat.label,
          color: colors.color,
          count,
          active: appState.selectedCat === cid,
          empty: count === 0,
        };
      }),
    ];

    const childSubcats = Object.values(pack.subcategories || {}).filter(
      (sub) => sub.parentCat === appState.selectedCat
    );
    let subcatOptions = [];
    if (childSubcats.length > 0) {
      const allInCatCount = continentScoped.filter((f) => f.cat === appState.selectedCat).length;
      const catMeta = pack.categories[appState.selectedCat];
      const allLabel = catMeta?.allSubcatLabel
        ? `${catMeta.allSubcatLabel} (${allInCatCount})`
        : t('sidebar.allCatGeneric', { count: allInCatCount });
      subcatOptions = [
        {
          id: 'all',
          label: allLabel,
          count: allInCatCount,
          active: appState.selectedSubcat === 'all',
          empty: allInCatCount === 0,
        },
        ...childSubcats.map((sub) => {
          const count = continentScoped.filter((f) => f.subcat === sub.id).length;
          return {
            id: sub.id,
            label: `${sub.shortLabel} (${count})`,
            count,
            active: appState.selectedSubcat === sub.id,
            empty: count === 0,
          };
        }),
      ];
    }

    const activeDeck = appState.activeDeck;
    const savedDecks = loadSavedDecks(pack.id, pack).map((deck) => ({
      deck,
      isActive: Boolean(activeDeck && !activeDeck.isShared && activeDeck.id === deck.id),
    }));

    const examRuleChips = isExam ? buildExamRuleChips(appState) : [];
    const examTimerBudget = isExam ? formatExamTimerBudgetText(appState, filtered.length) : '';

    const hasExams = appState.lifetime.completedExams > 0;
    const bestGrade = appState.lifetime.bestExamGrade;
    const bestGradeText = bestGrade > 0 ? `${bestGrade} (${t(`grade.grade${bestGrade}`)})` : '-';

    return {
      pack,
      locked,
      isStudy,
      isPractice,
      isExam,
      questionType: appState.questionType,
      practiceTier: appState.practiceTier,
      examTier: appState.examTier,
      examTimerChecked: appState.examTimerMode !== 'off',
      examRuleChips,
      examTimerBudget,
      sameGroupPacks,
      selectedLevel: appState.selectedLevel || 'all',
      selectedCat: appState.selectedCat,
      selectedSubcat: appState.selectedSubcat,
      selectedContinent: pack.continents.includes(appState.selectedContinent)
        ? appState.selectedContinent
        : 'all',
      selectedStudyId: appState.selectedStudyId,
      levelOptions,
      continentOptions,
      categoryPills,
      subcatOptions,
      filteredCount: filtered.length,
      filtered,
      savedDecks,
      activeDeck,
      weakCount,
      practiceRules: { ...appState.practiceRules },
      smartOrder: Boolean(appState.smartOrder),
      focusMode: Boolean(appState.focusMode),
      soundEnabled: Boolean(appState.soundEnabled),
      isDark: appState.theme === 'dark',
      colorblindMode: Boolean(appState.colorblindMode),
      theme: appState.theme,
      lifetime: { ...appState.lifetime },
      hasExams,
      bestGradeText,
    };
  });

  let studyGroups = $derived.by(() => {
    if (!vm.isStudy) return { count: 0, groups: [] };
    const rawQuery = (ws.studySearchQuery || '').trim();
    const q = normalizeText(rawQuery);
    const items = vm.filtered.filter((f) => {
      if (!q) return true;
      return (
        normalizeText(f.name).includes(q) ||
        normalizeText(f.note).includes(q) ||
        normalizeText(f.continent).includes(q)
      );
    });
    const groups = [];
    for (const cid of vm.pack.categoryOrder) {
      const group = items.filter((f) => f.cat === cid);
      if (group.length === 0) continue;
      groups.push({
        cid,
        label: vm.pack.categories[cid].label,
        items: group.map((f) => ({
          feature: f,
          dotColor: getCategoryColors(vm.pack, f.cat, f.subcat, {
            colorblindMode: vm.colorblindMode,
            theme: vm.theme,
          }).color,
          shortCont:
            vm.pack.continents.length > 1
              ? getShortContinent(f.continent)
              : vm.pack.categories[f.cat]?.short || '',
        })),
      });
    }
    return { count: items.length, groups };
  });

  $effect(() => {
    void ws.studySelectionRevision;
    const selectedId = appState.selectedStudyId;
    if (!selectedId || !studyListEl) return;
    const btn = Array.from(studyListEl.querySelectorAll('button[data-study-id]')).find(
      (el) => el.dataset.studyId === selectedId
    );
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ block: 'nearest' });
    }
  });

  function handleSaveSharedDeck() {
    if (vm.locked || !vm.activeDeck) return;
    const saved = saveCustomDeck(
      vm.pack.id,
      { name: vm.activeDeck.name, featureIds: [...vm.activeDeck.featureIds] },
      vm.pack
    );
    if (!saved) {
      onNotify?.('wrong', t('toast.storageErrorTitle'), t('toast.storageErrorSub'));
      return;
    }
    onActivateDeck?.(saved, 'saved');
  }

  function handleDeleteDeck(deck) {
    if (vm.locked) return;
    const ok = window.confirm(t('confirm.deleteDeck', { name: deck.name }));
    if (!ok) return;
    const result = deleteCustomDeck(vm.pack.id, deck.id);
    if (!result.ok) {
      onNotify?.('wrong', t('toast.storageErrorTitle'), t('toast.storageErrorSub'));
      return;
    }
    if (appState.activeDeck && appState.activeDeck.id === deck.id) {
      onExitDeck?.();
    } else {
      ws.bumpDecks();
    }
  }
</script>

<aside
  id="sidebar"
  class={[
    'sidebar',
    !ws.isDesktop && ws.sidebarOpenMobile && 'is-open',
    ws.isDesktop && ws.sidebarCollapsedDesktop && 'is-collapsed',
  ]}
>
  <div class="sidebar-drawer-header">
    <div class="sidebar-drawer-brand">
      <span class="brand-icon brand-icon--sm" aria-hidden="true">
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-globe"></use>
        </svg>
      </span>
      <span id="sidebar-brand-title" class="sidebar-drawer-title truncate">{vm.pack.title}</span>
    </div>
    <button
      id="btn-close-sidebar"
      type="button"
      class="icon-btn sidebar-close-btn"
      aria-label={t('modal.close')}
      onclick={() => onCloseMobileSidebar?.()}
    >
      <svg class="ui-icon" aria-hidden="true" focusable="false">
        <use href="#icon-x"></use>
      </svg>
    </button>
  </div>

  <div class="sidebar-scroll">
    {#if vm.locked}
      <div id="exam-lock-notice" class="exam-lock-notice" role="status">
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-lock"></use>
        </svg>
        <span>{t('sidebar.examLockedNotice')}</span>
      </div>
    {/if}

    {#if !vm.isStudy}
      <section id="difficulty-section" class="sidebar-section">
        <div
          id="question-type-panel"
          class={['tier-panel', 'tier-panel--spaced', vm.locked && 'is-exam-locked']}
        >
          <div class="sidebar-section-header sidebar-section-header--compact">
            <h2 id="heading-question-type" class="section-label">{t('questionType.label')}</h2>
          </div>
          <div id="question-type-bar" class="tier-bar" role="group" aria-labelledby="heading-question-type">
            {#each [
              { id: 'find', label: t('questionType.find') },
              { id: 'identify-choice', label: t('questionType.choice') },
              { id: 'identify-type', label: t('questionType.type') },
            ] as opt (opt.id)}
              <button
                type="button"
                class={['tier-pill', vm.questionType === opt.id && 'is-active']}
                aria-pressed={String(vm.questionType === opt.id)}
                disabled={vm.locked}
                onclick={() => onSetQuestionType?.(opt.id)}
              >
                {opt.label}
              </button>
            {/each}
          </div>
        </div>

        {#if vm.isPractice}
          <div id="practice-tier-panel" class="tier-panel">
            <div class="sidebar-section-header sidebar-section-header--compact">
              <h2 id="heading-practice-tier" class="section-label">
                {t('sidebar.practiceDifficultyLabel')}
              </h2>
              {#if vm.practiceTier === 'custom'}
                <span id="practice-custom-badge" class="tier-custom-badge">{t('tier.custom')}</span>
              {/if}
            </div>
            <div id="practice-tier-bar" class="tier-bar" role="group" aria-labelledby="heading-practice-tier">
              {#each ['easy', 'medium', 'hard'] as tierId (tierId)}
                <button
                  type="button"
                  class={['tier-pill', vm.practiceTier === tierId && 'is-active']}
                  aria-pressed={String(vm.practiceTier === tierId)}
                  onclick={() => onSetPracticeTier?.(tierId)}
                >
                  {t(`tier.${tierId}`)}
                </button>
              {/each}
            </div>
          </div>
        {/if}

        {#if vm.isExam}
          <div id="exam-tier-panel" class={['tier-panel', vm.locked && 'is-exam-locked']}>
            <div class="sidebar-section-header sidebar-section-header--compact">
              <h2 id="heading-exam-tier" class="section-label section-label--indigo">
                {t('sidebar.examDifficultyLabel')}
              </h2>
            </div>
            <div
              id="exam-tier-bar"
              class="tier-bar tier-bar--exam"
              role="group"
              aria-labelledby="heading-exam-tier"
            >
              {#each ['easy', 'medium', 'hard'] as tierId (tierId)}
                <button
                  type="button"
                  class={['tier-pill', vm.examTier === tierId && 'is-active']}
                  aria-pressed={String(vm.examTier === tierId)}
                  disabled={vm.locked}
                  onclick={() => onSetExamTier?.(tierId)}
                >
                  {t(`tier.${tierId}`)}
                </button>
              {/each}
            </div>
            <div id="exam-rules-summary" class="exam-rule-chips">
              {#each vm.examRuleChips as chip (chip.text)}
                <span class={['exam-rule-chip', chip.strict && 'exam-rule-chip--strict']}>
                  {chip.text}
                </span>
              {/each}
            </div>
            <label class="toggle-row toggle-row--exam-timer">
              <span>
                <span>{t('sidebar.settingExamTimer')}</span>
                <span id="exam-timer-budget" class="exam-timer-budget">{vm.examTimerBudget}</span>
              </span>
              <input
                type="checkbox"
                id="toggle-exam-timer"
                class="toggle-checkbox"
                checked={vm.examTimerChecked}
                disabled={vm.locked}
                onchange={(e) => onToggleExamTimer?.(e.currentTarget.checked)}
              />
            </label>
          </div>
        {/if}
      </section>
    {/if}

    {#if vm.sameGroupPacks.length > 1}
      <section
        id="pack-selector-section"
        class={['sidebar-section', 'sidebar-section--divided', vm.locked && 'is-exam-locked']}
      >
        <label for="pack-select" class="section-label section-label--spaced">
          {t('sidebar.packLabel')}
        </label>
        <select
          id="pack-select"
          class="select-input"
          value={vm.pack.id}
          disabled={vm.locked}
          onchange={(e) => {
            const nextId = e.currentTarget.value;
            onSwitchPack?.(nextId);
            e.currentTarget.value = appState.pack.id;
          }}
        >
          {#each vm.sameGroupPacks as p (p.id)}
            <option value={p.id}>{p.title} ({p.features.length})</option>
          {/each}
        </select>
      </section>
    {/if}

    <!-- Custom Decks & Sharing -->
    <section class={['sidebar-section', 'sidebar-section--divided', vm.locked && 'is-exam-locked']}>
      <div class="sidebar-section-header sidebar-section-header--compact">
        <h2 class="section-label">{t('sidebar.decksLabel')}</h2>
        <button
          id="btn-open-deck-builder"
          type="button"
          class="btn btn--secondary btn--xs"
          disabled={vm.locked}
          onclick={() => onOpenDeckBuilder?.(null)}
        >
          {t('sidebar.deckBuilderBtn')}
        </button>
      </div>

      {#if vm.activeDeck}
        <div id="active-deck-banner" class="deck-banner">
          <div class="deck-banner-top">
            <span class="deck-banner-badge">
              {vm.activeDeck.isShared ? t('deck.sharedBadge') : t('deck.activeBadge')}
            </span>
            <span class="deck-banner-count">
              {t('sidebar.filteredCount', { count: vm.activeDeck.featureIds.size })}
            </span>
          </div>
          <div class="deck-banner-name truncate" title={vm.activeDeck.name}>
            {vm.activeDeck.name}
          </div>
          <div class="deck-banner-actions">
            <button
              type="button"
              class="btn btn--secondary btn--xs"
              disabled={vm.locked}
              onclick={() =>
                onShareDeck?.({
                  packId: vm.pack.id,
                  name: vm.activeDeck.name,
                  featureIds: [...vm.activeDeck.featureIds],
                })}
            >
              {t('deck.shareBtn')}
            </button>
            {#if vm.activeDeck.isShared}
              <button
                type="button"
                class="btn btn--primary btn--xs"
                disabled={vm.locked}
                onclick={handleSaveSharedDeck}
              >
                {t('deck.saveSharedBtn')}
              </button>
            {:else}
              <button
                type="button"
                class="btn btn--secondary btn--xs"
                disabled={vm.locked}
                onclick={() => onOpenDeckBuilder?.(vm.activeDeck)}
              >
                {t('deck.editBtn')}
              </button>
            {/if}
            <button
              type="button"
              class="btn btn--ghost-danger btn--xs"
              disabled={vm.locked}
              onclick={() => onExitDeck?.()}
            >
              {t('deck.exitBtn')}
            </button>
          </div>
        </div>
      {/if}

      <div id="saved-decks-list" class="deck-list">
        {#if vm.savedDecks.length === 0}
          <div class="deck-empty">{t('deck.emptySaved')}</div>
        {:else}
          {#each vm.savedDecks as item (item.deck.id)}
            <div class={['deck-row', item.isActive && 'is-active']}>
              <button
                type="button"
                class="deck-row-load"
                title={item.deck.name}
                disabled={vm.locked}
                onclick={() => {
                  if (vm.locked || item.isActive) return;
                  onActivateDeck?.(item.deck, 'loaded');
                }}
              >
                <span class="truncate">{item.deck.name}</span>
                <span class="deck-row-count">{item.deck.featureIds.length}</span>
              </button>
              <button
                type="button"
                class="deck-row-icon"
                title={t('deck.editTitle')}
                aria-label={t('deck.editTitle')}
                disabled={vm.locked}
                onclick={() => !vm.locked && onOpenDeckBuilder?.(item.deck)}
              >
                <svg class="ui-icon" aria-hidden="true" focusable="false">
                  <use href="#icon-edit"></use>
                </svg>
              </button>
              <button
                type="button"
                class="deck-row-icon"
                title={t('deck.shareTitle')}
                aria-label={t('deck.shareTitle')}
                disabled={vm.locked}
                onclick={() => onShareDeck?.(item.deck)}
              >
                <svg class="ui-icon" aria-hidden="true" focusable="false">
                  <use href="#icon-share"></use>
                </svg>
              </button>
              <button
                type="button"
                class="deck-row-icon deck-row-icon--danger"
                title={t('deck.deleteTitle')}
                aria-label={t('deck.deleteTitle')}
                disabled={vm.locked}
                onclick={() => handleDeleteDeck(item.deck)}
              >
                <svg class="ui-icon" aria-hidden="true" focusable="false">
                  <use href="#icon-trash"></use>
                </svg>
              </button>
            </div>
          {/each}
        {/if}
      </div>
    </section>

    <!-- Education Level Filter -->
    <section class={['sidebar-section', 'sidebar-section--divided', vm.locked && 'is-exam-locked']}>
      <label for="level-select" class="section-label section-label--spaced">
        {t('sidebar.levelLabel')}
      </label>
      <select
        id="level-select"
        class="select-input"
        value={vm.selectedLevel}
        disabled={vm.locked}
        onchange={(e) => onSelectLevel?.(e.currentTarget.value)}
      >
        {#each vm.levelOptions as opt (opt.id)}
          <option value={opt.id} disabled={opt.disabled}>{opt.label}</option>
        {/each}
      </select>
    </section>

    <!-- Category Filter Pills -->
    <section class={['sidebar-section', 'sidebar-section--divided', vm.locked && 'is-exam-locked']}>
      <div class="sidebar-section-header">
        <h2 class="section-label">{t('sidebar.categoriesLabel')}</h2>
        <span id="filtered-count-badge" class="section-count">
          {t('sidebar.filteredCount', { count: vm.filteredCount })}
        </span>
      </div>
      <div id="category-pills" class="category-pills">
        {#each vm.categoryPills as pill (pill.id)}
          <button
            type="button"
            class={['cat-pill', pill.active && 'is-active', pill.empty && 'is-empty']}
            aria-pressed={String(pill.active)}
            disabled={vm.locked || (pill.empty && !pill.active)}
            onclick={() => onSelectCategory?.(pill.id)}
          >
            <span class="cat-pill-label">
              <span class="cat-swatch" style:background={pill.color}></span>
              <span class="truncate">{pill.label}</span>
            </span>
            <span class="cat-pill-count">{pill.count}</span>
          </button>
        {/each}
      </div>

      {#if vm.subcatOptions.length > 0}
        <div id="subcategory-pills" class="subcat-group">
          {#each vm.subcatOptions as opt (opt.id)}
            <button
              type="button"
              class={['subcat-pill', opt.active && 'is-active', opt.empty && 'is-empty']}
              aria-pressed={String(opt.active)}
              disabled={vm.locked || (opt.empty && !opt.active)}
              onclick={() => onSelectSubcategory?.(opt.id)}
            >
              {opt.label}
            </button>
          {/each}
        </div>
      {/if}
    </section>

    <!-- Continent Filter (shown for multi-continent packs) -->
    {#if vm.pack.continents.length > 1}
      <section class={['sidebar-section', vm.locked && 'is-exam-locked']}>
        <label for="continent-select" class="section-label section-label--spaced">
          {t('sidebar.continentLabel')}
        </label>
        <select
          id="continent-select"
          class="select-input"
          value={vm.selectedContinent}
          disabled={vm.locked}
          onchange={(e) => onSelectContinent?.(e.currentTarget.value)}
        >
          {#each vm.continentOptions as opt (opt.id)}
            <option value={opt.id} disabled={opt.disabled}>{opt.label}</option>
          {/each}
        </select>
      </section>
    {/if}

    <!-- Study Mode Searchable List -->
    {#if vm.isStudy}
      <section id="study-list-section" class="sidebar-section sidebar-section--divided">
        <div class="sidebar-section-header sidebar-section-header--compact">
          <h2 class="section-label section-label--teal">{t('sidebar.studySearchLabel')}</h2>
          <span id="study-list-count" class="section-count section-count--muted">
            {studyGroups.count}
          </span>
        </div>
        <div class="search-box">
          <input
            id="study-search-input"
            bind:this={studySearchInputEl}
            type="text"
            class="search-input"
            aria-label={t('sidebar.studySearchLabel')}
            placeholder={t('sidebar.studySearchPlaceholder')}
            value={ws.studySearchQuery}
            oninput={(e) => {
              ws.studySearchQuery = e.currentTarget.value;
            }}
          />
          <svg class="search-icon ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-search"></use>
          </svg>
          {#if ws.studySearchQuery.trim()}
            <button
              id="btn-study-search-clear"
              type="button"
              class="search-clear-btn"
              aria-label={t('search.clear')}
              onclick={() => {
                ws.studySearchQuery = '';
                studySearchInputEl?.focus();
              }}
            >
              <svg class="ui-icon" aria-hidden="true" focusable="false">
                <use href="#icon-x"></use>
              </svg>
            </button>
          {/if}
        </div>
        <div id="study-items-list" bind:this={studyListEl} class="study-list">
          {#if studyGroups.groups.length === 0}
            <div class="study-empty">{t('sidebar.studyEmpty')}</div>
          {:else}
            {#each studyGroups.groups as group (group.cid)}
              <div class="study-group-heading">
                {group.label} ({group.items.length})
              </div>
              {#each group.items as item (item.feature.id)}
                <button
                  type="button"
                  data-study-id={item.feature.id}
                  title={item.feature.name}
                  class={[
                    'study-item-btn',
                    vm.selectedStudyId === item.feature.id && 'is-selected',
                  ]}
                  onclick={() => {
                    onStudySelect?.(item.feature);
                    onCloseMobileSidebar?.();
                  }}
                >
                  <span class="study-item-main">
                    <span class="study-item-dot" style:background={item.dotColor}></span>
                    <span class="truncate">{item.feature.name}</span>
                  </span>
                  <span class="study-item-continent">{item.shortCont}</span>
                </button>
              {/each}
            {/each}
          {/if}
        </div>
      </section>
    {/if}

    <!-- Settings Toggles -->
    <section id="settings-section" class="sidebar-section sidebar-section--divided">
      <h2 class="section-label">{t('sidebar.settingsLabel')}</h2>

      {#if vm.isPractice}
        <label class="toggle-row setting-practice-only">
          <span>{t('sidebar.settingCategoryBadge')}</span>
          <input
            type="checkbox"
            id="toggle-category-badge"
            class="toggle-checkbox"
            checked={vm.practiceRules.showCategoryBadge}
            onchange={(e) => onTogglePracticeRule?.('showCategoryBadge', e.currentTarget.checked)}
          />
        </label>

        <label class="toggle-row setting-practice-only">
          <span>{t('sidebar.settingContinentHint')}</span>
          <input
            type="checkbox"
            id="toggle-continent-hint"
            class="toggle-checkbox"
            checked={vm.practiceRules.showContinentHint}
            onchange={(e) => onTogglePracticeRule?.('showContinentHint', e.currentTarget.checked)}
          />
        </label>
      {/if}

      {#if !vm.isExam}
        <label class="toggle-row setting-borders-row">
          <span>{t('sidebar.settingBorders')}</span>
          <input
            type="checkbox"
            id="toggle-borders"
            class="toggle-checkbox"
            checked={vm.practiceRules.showBorders}
            onchange={(e) => onTogglePracticeRule?.('showBorders', e.currentTarget.checked)}
          />
        </label>

        {#if vm.pack.hasSubBorders}
          <label class="toggle-row setting-sub-borders-row">
            <span>{t('sidebar.settingSubBorders')}</span>
            <input
              type="checkbox"
              id="toggle-sub-borders"
              class="toggle-checkbox"
              checked={vm.practiceRules.showSubBorders}
              onchange={(e) => onTogglePracticeRule?.('showSubBorders', e.currentTarget.checked)}
            />
          </label>
        {/if}
      {/if}

      {#if vm.isPractice}
        <label class="toggle-row setting-practice-only">
          <span>{t('sidebar.settingUniformColor')}</span>
          <input
            type="checkbox"
            id="toggle-uniform-color"
            class="toggle-checkbox"
            checked={vm.practiceRules.uniformColor}
            onchange={(e) => onTogglePracticeRule?.('uniformColor', e.currentTarget.checked)}
          />
        </label>

        <label class="toggle-row setting-practice-only">
          <span>{t('sidebar.settingAutoHint')}</span>
          <input
            type="checkbox"
            id="toggle-auto-hint"
            class="toggle-checkbox"
            checked={vm.practiceRules.autoHintOnWrong}
            onchange={(e) => onTogglePracticeRule?.('autoHintOnWrong', e.currentTarget.checked)}
          />
        </label>

        <label class="toggle-row setting-practice-only">
          <span>{t('sidebar.settingSmartOrder')}</span>
          <input
            type="checkbox"
            id="toggle-smart-order"
            class="toggle-checkbox"
            checked={vm.smartOrder}
            onchange={(e) => onToggleSmartOrder?.(e.currentTarget.checked)}
          />
        </label>
      {/if}

      <label class={['toggle-row', vm.locked && 'is-exam-locked']}>
        <span>{t('sidebar.settingFocus')}</span>
        <input
          type="checkbox"
          id="toggle-focus-mode"
          class="toggle-checkbox"
          checked={vm.focusMode}
          disabled={vm.locked}
          onchange={(e) => onToggleFocusMode?.(e.currentTarget.checked)}
        />
      </label>

      <label class="toggle-row">
        <span>{t('sidebar.settingSound')}</span>
        <input
          type="checkbox"
          id="toggle-sound"
          class="toggle-checkbox"
          checked={vm.soundEnabled}
          onchange={(e) => onToggleSound?.(e.currentTarget.checked)}
        />
      </label>

      <label class="toggle-row">
        <span>{t('sidebar.settingDarkMode')}</span>
        <input
          type="checkbox"
          id="toggle-dark-mode"
          class="toggle-checkbox"
          checked={vm.isDark}
          onchange={(e) => onToggleDarkMode?.(e.currentTarget.checked)}
        />
      </label>
    </section>

    <!-- Saved Progress Summary -->
    <section class="sidebar-section sidebar-section--divided">
      <h2 class="section-label">{t('sidebar.savedProgressLabel')}</h2>
      <div class="lifetime-card">
        <div class="lifetime-stats">
          <div class="lifetime-stat">
            <span class="lifetime-stat-label">{t('sidebar.lifetimeRounds')}</span>
            <span id="lifetime-rounds" class="lifetime-stat-value">
              {vm.lifetime.completedRounds}
            </span>
          </div>
          <div class="lifetime-stat">
            <span class="lifetime-stat-label">{t('sidebar.lifetimeBestStreak')}</span>
            <span class="lifetime-stat-value lifetime-stat-value--streak">
              <svg class="ui-icon" aria-hidden="true" focusable="false">
                <use href="#icon-flame"></use>
              </svg>
              <span id="lifetime-best-streak">{vm.lifetime.bestStreak}</span>
            </span>
          </div>
          <div class="lifetime-stat">
            <span class="lifetime-stat-label">{t('sidebar.lifetimeBestAccuracy')}</span>
            <span id="lifetime-best-accuracy" class="lifetime-stat-value lifetime-stat-value--acc">
              {vm.lifetime.bestAccuracy}%
            </span>
          </div>
        </div>
        {#if vm.hasExams}
          <div id="lifetime-exam-row" class="lifetime-exam-row">
            <span>
              <span>{t('sidebar.lifetimeExams')}</span>:
              <strong id="lifetime-exams">{vm.lifetime.completedExams}</strong>
            </span>
            <span>
              <span>{t('sidebar.lifetimeBestGrade')}</span>:
              <strong id="lifetime-best-grade" class="lifetime-grade-val">
                {vm.bestGradeText}
              </strong>
            </span>
          </div>
        {/if}
        {#if vm.weakCount > 0}
          <button
            id="btn-practice-weak"
            type="button"
            class={['btn', 'btn--weak', 'btn--full', vm.locked && 'is-exam-locked']}
            disabled={vm.locked}
            onclick={() => onPracticeWeak?.()}
          >
            {t('sidebar.practiceWeakBtn', { count: vm.weakCount })}
          </button>
        {/if}
        <button
          id="btn-reset-storage"
          type="button"
          class="btn btn--ghost-danger btn--full"
          disabled={vm.locked}
          onclick={() => onResetStorage?.()}
        >
          {t('sidebar.resetStorageBtn')}
        </button>
      </div>
    </section>

    {#if !vm.isStudy}
      <button
        id="btn-restart-quiz"
        type="button"
        class={['btn', vm.isExam ? 'btn--exam' : 'btn--primary', 'btn--full']}
        disabled={vm.locked || (vm.isExam && vm.filteredCount === 0)}
        onclick={() => onRestartQuiz?.()}
      >
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-refresh"></use>
        </svg>
        <span id="btn-restart-label">
          {vm.isExam ? t('sidebar.startExamBtn') : t('sidebar.restartBtn')}
        </span>
      </button>
    {/if}
  </div>
</aside>

<!-- Mobile / Tablet Sidebar Backdrop -->
{#if !ws.isDesktop && ws.sidebarOpenMobile}
  <div
    id="sidebar-backdrop"
    class="sidebar-backdrop"
    role="presentation"
    onclick={() => onCloseMobileSidebar?.()}
  ></div>
{/if}
