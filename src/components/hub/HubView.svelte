<script>
  import { EDUCATION_LEVEL_ORDER, EDUCATION_LEVELS } from '../../data/educationLevels.js';
  import { loadSavedDecks } from '../../deck/deckService.js';
  import { t } from '../../i18n/index.js';
  import {
    findAllContinuableRounds,
    groupPacks,
    summarizeSubjectProgress,
  } from '../../views/hubProgress.js';
  import ExamTrackCard from './ExamTrackCard.svelte';
  import HubTopBar from './HubTopBar.svelte';
  import ProfileView from './ProfileView.svelte';
  import TopicPackCard from './TopicPackCard.svelte';

  let {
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
  } = $props();

  let activeGroupFilter = $state('all');

  let isProfile = $derived(hubState.route?.view === 'profile');
  let isLanding = $derived(hubState.route?.view === 'landing');
  let subjects = $derived(subjectRegistry.getEnabledSubjects());
  let subjectCards = $derived(
    subjects.map((sub) => {
      const subPacks = packRegistry.getPacksBySubject(sub.id);
      const totalItems = subPacks.reduce((s, p) => s + (p.isCombined ? 0 : p.features.length), 0);
      return { sub, packCount: subPacks.length, totalItems };
    })
  );
  let levelItems = $derived(
    EDUCATION_LEVEL_ORDER.map((id) => ({
      id,
      meta: EDUCATION_LEVELS[id],
      active: hubState.selectedLevel === id,
    }))
  );
  let activeSubjectId = $derived(
    hubState.route?.subjectId || subjectRegistry.DEFAULT_SUBJECT_ID
  );
  let highlightTrackId = $derived(
    hubState.route?.view === 'track' ? hubState.route.trackId : null
  );
  let activeSubject = $derived(subjectRegistry.getSubjectById(activeSubjectId));
  let subjectPacks = $derived(
    isLanding ? packRegistry.getAllPacks() : packRegistry.getPacksBySubject(activeSubject.id)
  );
  let subjectTracks = $derived(
    isLanding || isProfile ? [] : examTracks.getExamTracksBySubject(activeSubject.id)
  );
  let groupedPacks = $derived(groupPacks(subjectPacks));
  let visibleGroups = $derived.by(() => {
    if (activeGroupFilter === 'all') return groupedPacks;
    const matched = groupedPacks.filter((g) => g.key === activeGroupFilter);
    return matched.length > 0 ? matched : groupedPacks;
  });

  let subjectOverview = $derived.by(() => {
    void hubState.revision;
    if (isLanding || isProfile) return null;
    return summarizeSubjectProgress(activeSubject.id, packRegistry, hubState.selectedLevel);
  });

  let continuableRounds = $derived.by(() => {
    void hubState.revision;
    if (isProfile) return [];
    const all = findAllContinuableRounds(subjectPacks, packRegistry);
    const packCounts = new Map();
    for (const item of all) {
      packCounts.set(item.pack.id, (packCounts.get(item.pack.id) || 0) + 1);
    }

    return all.map((item) => {
      const ar = item.activeRound;
      const parts = [
        t('hub.continueRoundMeta', {
          found: item.found,
          total: item.total,
        }),
      ];

      const lvl = ar.selectedLevel || 'all';
      if (lvl !== 'all' && EDUCATION_LEVELS[lvl]) {
        parts.push(t(EDUCATION_LEVELS[lvl].shortKey));
      } else if ((packCounts.get(item.pack.id) || 0) > 1) {
        parts.push(t(EDUCATION_LEVELS.all.shortKey));
      }

      if (ar.weakSubsetMode) {
        parts.push(t('hub.continueScopeWeak'));
      } else if (ar.skippedSubsetMode) {
        parts.push(t('hub.continueScopeSkipped'));
      } else if (Array.isArray(ar.practiceSubsetIds) && ar.practiceSubsetIds.length > 0) {
        parts.push(t('hub.continueScopeMissed'));
      }

      if (ar.selectedCat && ar.selectedCat !== 'all' && item.pack.categories?.[ar.selectedCat]) {
        parts.push(
          item.pack.categories[ar.selectedCat].short || item.pack.categories[ar.selectedCat].label
        );
      }
      if (ar.selectedContinent && ar.selectedContinent !== 'all') {
        parts.push(ar.selectedContinent);
      }

      const qtypeKey =
        ar.questionType === 'identify-choice'
          ? 'questionType.choice'
          : ar.questionType === 'identify-type'
            ? 'questionType.type'
            : 'questionType.find';
      parts.push(t(qtypeKey));

      return {
        ...item,
        metaText: parts.join(' • '),
      };
    });
  });

  let savedDecks = $derived.by(() => {
    void hubState.revision;
    if (isLanding || isProfile) return [];
    const list = [];
    for (const pack of subjectPacks) {
      const saved = loadSavedDecks(pack.id, pack);
      for (const deck of saved) {
        list.push({ deck, pack });
      }
    }
    list.sort((a, b) => (b.deck.updatedAt || 0) - (a.deck.updatedAt || 0));
    return list;
  });

  let topBarTitle = $derived(
    isProfile ? t('profile.title') : isLanding ? t('hub.suiteTitle') : activeSubject.title
  );
  let topBarSubtitle = $derived(
    isProfile
      ? t('profile.subtitle')
      : isLanding
        ? t('hub.suiteSubtitle')
        : activeSubject.subtitle
  );
  let topBarIcon = $derived(isProfile ? 'user' : isLanding ? 'globe' : activeSubject.icon || 'globe');
</script>

<HubTopBar
  title={topBarTitle}
  subtitle={topBarSubtitle}
  showBackToSubjects={!isLanding && !isProfile && subjects.length > 1}
  isProfileView={isProfile}
  icon={topBarIcon}
  selectedLevel={hubState.selectedLevel}
  theme={hubState.theme}
  colorblindMode={hubState.colorblindMode}
  {onBackToSubjects}
  {onOpenProfile}
  {onBackFromProfile}
  {onToggleTheme}
  {onToggleColorblind}
/>

<main class="hub-content">
  {#if isProfile}
    <ProfileView
      {hubState}
      {subjectRegistry}
      {packRegistry}
      {onSelectLevel}
      {onToggleTheme}
      {onToggleColorblind}
      {onToggleAnalytics}
      {onOpenPack}
      {onResetPackProgress}
      {onResetSubjectProgress}
      {onClearProgress}
      {onClearAllData}
    />
  {:else}
    {#if !isLanding && subjectOverview}
      <section class="overview-card" aria-label={t('hub.overviewKicker')}>
        <div class="overview-top">
          <div class="overview-left">
            <span class="overview-kicker">{t('hub.overviewKicker')}</span>
            <div class="overview-headline">
              <span class="overview-pct">{subjectOverview.pct}%</span>
              <span class="overview-sub">
                {t('hub.overviewMastery', {
                  practiced: subjectOverview.practicedItems,
                  total: subjectOverview.totalItems,
                })}
              </span>
            </div>
          </div>

          <div class="overview-metrics">
            <div class="overview-metric">
              <span class="overview-metric-val">{subjectOverview.completedRounds}</span>
              <span class="overview-metric-lbl">{t('hub.overviewRounds')}</span>
            </div>
            <div class="overview-metric">
              <span class="overview-metric-val">{subjectOverview.completedExams}</span>
              <span class="overview-metric-lbl">{t('hub.overviewExams')}</span>
            </div>
            <div class="overview-metric">
              <span class="overview-metric-val">{subjectOverview.weakCount}</span>
              <span class="overview-metric-lbl">{t('hub.overviewWeak')}</span>
            </div>
          </div>
        </div>

        <div class="overview-bar">
          <div class="overview-bar-fill" style:width={`${subjectOverview.pct}%`}></div>
        </div>

        <div class="overview-foot">
          <div class="level-inline" role="group" aria-label={t('hub.levelFilterLabel')}>
            <span class="level-label">{t('hub.levelFilterLabel')}</span>
            <div class="level-pills">
              {#each levelItems as item (item.id)}
                <button
                  type="button"
                  class={['level-pill', item.active && 'is-active']}
                  aria-pressed={String(item.active)}
                  onclick={() => onSelectLevel?.(item.id)}
                >
                  {t(item.meta.shortKey)}
                </button>
              {/each}
            </div>
          </div>

          <button
            type="button"
            class="overview-profile-link"
            onclick={() => onOpenProfile?.()}
          >
            <svg class="ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-bar-chart"></use>
            </svg>
            <span>{t('hub.overviewProfileLink')} &rarr;</span>
          </button>
        </div>
      </section>
    {/if}

    {#if continuableRounds.length > 0}
      <div class="continue-card">
        <div class="continue-head">
          <span class="continue-kicker">{t('hub.continueTitle')}</span>
          {#if continuableRounds.length > 1}
            <span class="continue-count">
              {t('hub.continueActiveCount', { count: continuableRounds.length })}
            </span>
          {/if}
        </div>
        <div class="continue-list">
          {#each continuableRounds as item (`${item.pack.id}:${item.sessionKey}`)}
            <div class="continue-row">
              <div class="continue-row-info">
                <div class="continue-name">
                  {item.pack.hubTitle || item.pack.title}
                </div>
                <div class="continue-meta">{item.metaText}</div>
              </div>
              <div class="continue-row-actions">
                <button
                  type="button"
                  class="btn btn--primary btn--xs"
                  onclick={() =>
                    onContinueRound?.({
                      packId: item.pack.id,
                      sessionKey: item.sessionKey,
                    })}
                >
                  {t('hub.continueBtn')} &rarr;
                </button>
                <button
                  type="button"
                  class="continue-dismiss-btn"
                  title={t('hub.continueDismissTitle')}
                  aria-label={t('hub.continueDismissTitle')}
                  onclick={() =>
                    onDismissRound?.({
                      packId: item.pack.id,
                      sessionKey: item.sessionKey,
                    })}
                >
                  <svg class="ui-icon" aria-hidden="true" focusable="false">
                    <use href="#icon-x"></use>
                  </svg>
                </button>
              </div>
            </div>
          {/each}
        </div>
      </div>
    {/if}

    {#if isLanding}
      <section class="hub-section">
        <div class="section-head">
          <h2 class="section-title">{t('hub.subjectsHeading')}</h2>
        </div>
        <div class="hub-grid hub-grid--packs">
          {#each subjectCards as { sub, packCount, totalItems } (sub.id)}
            <button
              type="button"
              class="subject-card"
              onclick={() => onSelectSubject?.(sub.id)}
            >
              <div class="subject-top">
                <div class="brand-icon" aria-hidden="true">
                  <svg class="ui-icon" aria-hidden="true" focusable="false">
                    <use href={`#icon-${sub.icon || 'globe'}`}></use>
                  </svg>
                </div>
                <span class="subject-pill">
                  {t('hub.subjectPacksCount', { packs: packCount, items: totalItems })}
                </span>
              </div>
              <div class="subject-body">
                <h3 class="subject-title">{sub.title}</h3>
                <p class="subject-sub">{sub.subtitle}</p>
              </div>
              <div class="subject-footer">
                <span class="subject-cta">{t('hub.openPackBtn')} &rarr;</span>
              </div>
            </button>
          {/each}
        </div>
      </section>
    {:else}
      {#if subjectTracks.length > 0}
        <section class="hub-section">
          <div class="section-head">
            <h2 class="section-title">{t('hub.examTracksHeading')}</h2>
          </div>
          <div class="hub-grid hub-grid--tracks">
            {#each subjectTracks as track (track.id)}
              <ExamTrackCard
                {track}
                {hubState}
                {packRegistry}
                isHighlighted={highlightTrackId === track.id}
                {onOpenPack}
                {onOpenExamConfirm}
              />
            {/each}
          </div>
        </section>
      {/if}

      <section class="hub-section">
        <div class="section-head section-head--wrap">
          <h2 class="section-title">{t('hub.topicsHeading')}</h2>
          {#if groupedPacks.length > 1}
            <div class="group-tabs" role="tablist" aria-label={t('hub.topicsHeading')}>
              <button
                type="button"
                role="tab"
                class={['group-tab', activeGroupFilter === 'all' && 'is-active']}
                aria-selected={String(activeGroupFilter === 'all')}
                onclick={() => {
                  activeGroupFilter = 'all';
                }}
              >
                {t('hub.filterAllGroups', { count: subjectPacks.length })}
              </button>
              {#each groupedPacks as grp (grp.key)}
                <button
                  type="button"
                  role="tab"
                  class={['group-tab', activeGroupFilter === grp.key && 'is-active']}
                  aria-selected={String(activeGroupFilter === grp.key)}
                  onclick={() => {
                    activeGroupFilter = grp.key;
                  }}
                >
                  {grp.label} ({grp.packs.length})
                </button>
              {/each}
            </div>
          {/if}
        </div>

        {#each visibleGroups as grp (grp.key)}
          <div class="group-block">
            {#if groupedPacks.length > 1 && activeGroupFilter === 'all'}
              <h3 class="group-label">{grp.label}</h3>
            {/if}
            <div class="hub-grid hub-grid--packs">
              {#each grp.packs as pack (pack.id)}
                <TopicPackCard {pack} {hubState} {onOpenPack} />
              {/each}
            </div>
          </div>
        {/each}
      </section>

      {#if savedDecks.length > 0}
        <section class="hub-section">
          <div class="section-head">
            <h2 class="section-title">{t('hub.customDecksHeading')}</h2>
          </div>
          <div class="decks-list">
            {#each savedDecks as { deck, pack } (`${pack.id}:${deck.id}`)}
              <div class="deck-row">
                <div class="deck-info">
                  <div class="deck-name truncate">{deck.name}</div>
                  <div class="deck-sub truncate">
                    {pack.hubTitle || pack.title} • {deck.featureIds.length} elem
                  </div>
                </div>
                <div class="deck-actions">
                  <button
                    type="button"
                    class="btn btn--primary btn--xs"
                    onclick={() => onOpenDeck?.({ packId: pack.id, deckId: deck.id })}
                  >
                    {t('hub.customDeckOpenBtn')}
                  </button>
                  <button
                    type="button"
                    class="btn btn--secondary btn--xs"
                    title={t('hub.customDeckShareBtn')}
                    aria-label={t('hub.customDeckShareBtn')}
                    onclick={() => onShareDeck?.({ packId: pack.id, deckId: deck.id })}
                  >
                    <svg class="ui-icon" aria-hidden="true" focusable="false">
                      <use href="#icon-share"></use>
                    </svg>
                  </button>
                </div>
              </div>
            {/each}
          </div>
        </section>
      {/if}
    {/if}
  {/if}
</main>

<style>
  .hub-content {
    width: 100%;
    max-width: 72rem;
    margin: 0 auto;
    padding: 1.4rem 1.25rem 3rem;
    display: flex;
    flex-direction: column;
    gap: 1.75rem;
  }

  .hub-section {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.65rem;
  }

  .section-head--wrap {
    flex-wrap: wrap;
    align-items: center;
  }

  .section-title {
    font-size: 0.76rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
  }

  .group-block {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .group-label {
    font-size: 0.9rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .group-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .group-tab {
    border: 1px solid var(--border-subtle);
    background-color: var(--panel-bg);
    color: var(--text-secondary);
    border-radius: var(--radius-full);
    padding: 0.25rem 0.68rem;
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }

  .group-tab:hover {
    color: var(--text-strong);
    border-color: var(--accent-sky-border);
  }

  .group-tab.is-active {
    background-color: var(--accent-sky-bg);
    border-color: var(--accent-sky-border);
    color: var(--accent-sky-text);
  }

  .hub-grid {
    display: grid;
    gap: 0.95rem;
  }

  .hub-grid--tracks {
    grid-template-columns: 1fr;
  }

  .hub-grid--packs {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 21.5rem), 1fr));
  }

  /* Subject Overview Hero Card */
  .overview-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 1.05rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    box-shadow: var(--shadow-xs);
  }

  .overview-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1.25rem;
  }

  .overview-left {
    display: flex;
    flex-direction: column;
    gap: 0.16rem;
  }

  .overview-kicker {
    font-size: 0.69rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
  }

  .overview-headline {
    display: flex;
    align-items: baseline;
    gap: 0.55rem;
    flex-wrap: wrap;
  }

  .overview-pct {
    font-size: 1.35rem;
    font-weight: 800;
    color: var(--text-strong);
    line-height: 1.1;
  }

  .overview-sub {
    font-size: 0.82rem;
    color: var(--text-secondary);
    font-weight: 500;
  }

  .overview-metrics {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .overview-metric {
    background-color: var(--surface-subtle);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 0.35rem 0.65rem;
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
  }

  .overview-metric-val {
    font-size: 0.88rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .overview-metric-lbl {
    font-size: 0.7rem;
    color: var(--text-secondary);
    font-weight: 500;
  }

  .overview-bar {
    height: 0.42rem;
    border-radius: var(--radius-full);
    background-color: var(--surface-muted);
    overflow: hidden;
  }

  .overview-bar-fill {
    height: 100%;
    border-radius: var(--radius-full);
    background-color: var(--solved-fill);
    transition: width 0.25s ease;
  }

  .overview-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem 1rem;
    padding-top: 0.45rem;
    border-top: 1px solid var(--border-subtle);
  }

  .level-inline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
  }

  .level-label {
    font-size: 0.76rem;
    font-weight: 700;
    color: var(--text-secondary);
  }

  .level-pills {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem;
    background-color: var(--surface-muted);
    padding: 0.18rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
  }

  .level-pill {
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-secondary);
    border-radius: var(--radius-sm);
    padding: 0.24rem 0.6rem;
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
  }

  .level-pill:hover {
    color: var(--text-strong);
  }

  .level-pill.is-active {
    background-color: var(--panel-bg);
    color: var(--accent-sky-text);
    border-color: var(--border-subtle);
    box-shadow: var(--shadow-xs);
  }

  .overview-profile-link {
    border: none;
    background: transparent;
    color: var(--accent-sky);
    font-size: 0.78rem;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    cursor: pointer;
    padding: 0.2rem 0;
  }

  .overview-profile-link:hover {
    color: var(--accent-sky-hover);
  }

  .overview-profile-link .ui-icon {
    width: 0.92rem;
    height: 0.92rem;
  }

  /* Continue Banner */
  .continue-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-left: 3px solid var(--accent-sky);
    border-radius: var(--radius-lg);
    padding: 0.85rem 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    box-shadow: var(--shadow-xs);
  }

  .continue-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .continue-kicker {
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--accent-sky-text);
  }

  .continue-count {
    font-size: 0.7rem;
    font-weight: 600;
    padding: 0.12rem 0.45rem;
    border-radius: var(--radius-md);
    background-color: var(--accent-sky-bg);
    color: var(--accent-sky-text);
  }

  .continue-list {
    display: flex;
    flex-direction: column;
  }

  .continue-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem 1rem;
    padding: 0.5rem 0;
    border-top: 1px solid var(--border-subtle);
  }

  .continue-row:first-child {
    border-top: none;
    padding-top: 0.1rem;
  }

  .continue-row:last-child {
    padding-bottom: 0.1rem;
  }

  .continue-row-info {
    min-width: 0;
  }

  .continue-name {
    font-size: 0.92rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .continue-meta {
    font-size: 0.76rem;
    color: var(--text-secondary);
    margin-top: 0.08rem;
  }

  .continue-row-actions {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-shrink: 0;
  }

  .continue-dismiss-btn {
    width: 1.85rem;
    height: 1.85rem;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
  }

  .continue-dismiss-btn:hover {
    background-color: var(--surface-muted);
    border-color: var(--border-subtle);
    color: var(--text-strong);
  }

  .continue-dismiss-btn .ui-icon {
    width: 0.9rem;
    height: 0.9rem;
  }

  /* Subject Landing Cards */
  .subject-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 1.1rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    box-shadow: var(--shadow-xs);
    cursor: pointer;
    text-align: left;
    width: 100%;
    font: inherit;
    color: inherit;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .subject-card:hover {
    border-color: var(--accent-sky-border);
    box-shadow: var(--shadow-md);
  }

  .subject-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .subject-pill {
    display: inline-flex;
    align-items: center;
    padding: 0.18rem 0.5rem;
    border-radius: var(--radius-md);
    font-size: 0.72rem;
    font-weight: 600;
    background-color: var(--surface-muted);
    color: var(--text-secondary);
  }

  .subject-title {
    font-size: 0.98rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .subject-sub {
    font-size: 0.78rem;
    color: var(--text-secondary);
    margin-top: 0.15rem;
  }

  .subject-footer {
    margin-top: auto;
    padding-top: 0.6rem;
    border-top: 1px solid var(--border-subtle);
    display: flex;
    justify-content: flex-end;
  }

  .subject-cta {
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--accent-sky);
  }

  /* Custom Decks */
  .decks-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
    gap: 0.75rem;
  }

  .deck-row {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 0.8rem 1rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .deck-info {
    min-width: 0;
  }

  .deck-name {
    font-size: 0.86rem;
    font-weight: 700;
    color: var(--text-strong);
  }

  .deck-sub {
    font-size: 0.74rem;
    color: var(--text-secondary);
    margin-top: 0.08rem;
  }

  .deck-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  @media (max-width: 640px) {
    .hub-content {
      padding: 1rem 0.9rem 2.5rem;
      gap: 1.35rem;
    }

    .overview-card {
      padding: 0.95rem 1rem;
      gap: 0.7rem;
    }

    .overview-metrics {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      width: 100%;
      gap: 0.45rem;
    }

    .overview-metric {
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 0.1rem;
      padding: 0.48rem 0.35rem;
    }

    .overview-foot {
      flex-direction: column;
      align-items: stretch;
      gap: 0.7rem;
    }

    .level-inline {
      flex-direction: column;
      align-items: stretch;
      width: 100%;
      gap: 0.45rem;
    }

    .level-pills {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.25rem;
      padding: 0.24rem;
      width: 100%;
    }

    .level-pill {
      width: 100%;
      min-height: 2.35rem;
      padding: 0.45rem 0.55rem;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      font-size: 0.78rem;
    }

    .overview-profile-link {
      justify-content: flex-start;
      padding: 0.3rem 0;
    }
  }
</style>
