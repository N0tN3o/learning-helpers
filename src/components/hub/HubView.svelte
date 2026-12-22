<script>
  import { EDUCATION_LEVEL_ORDER, EDUCATION_LEVELS } from '../../data/educationLevels.js';
  import { loadSavedDecks } from '../../deck/deckService.js';
  import { t } from '../../i18n/index.js';
  import { findContinuableRound, groupPacks } from '../../views/hubProgress.js';
  import ExamTrackCard from './ExamTrackCard.svelte';
  import HubTopBar from './HubTopBar.svelte';
  import TopicPackCard from './TopicPackCard.svelte';

  let {
    hubState,
    subjectRegistry,
    packRegistry,
    examTracks,
    onSelectSubject,
    onBackToSubjects,
    onOpenPack,
    onContinueRound,
    onOpenExamConfirm,
    onOpenDeck,
    onShareDeck,
    onSelectLevel,
    onToggleTheme,
    onToggleColorblind,
  } = $props();

  let isLanding = $derived(hubState.route?.view === 'landing');
  let subjects = $derived(subjectRegistry.getEnabledSubjects());
  let subjectCards = $derived(
    subjects.map((sub) => {
      const subPacks = packRegistry.getPacksBySubject(sub.id);
      const totalItems = subPacks.reduce((s, p) => s + p.features.length, 0);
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
    isLanding ? [] : examTracks.getExamTracksBySubject(activeSubject.id)
  );
  let groupedPacks = $derived(groupPacks(subjectPacks));

  let continueInfo = $derived.by(() => {
    void hubState.revision;
    const foundRound = findContinuableRound(subjectPacks, packRegistry);
    if (!foundRound) return null;

    const ar = foundRound.activeRound;
    const parts = [
      t('hub.continueRoundMeta', {
        found: foundRound.found,
        total: foundRound.total,
      }),
    ];
    if (ar.selectedLevel && ar.selectedLevel !== 'all' && EDUCATION_LEVELS[ar.selectedLevel]) {
      parts.push(t(EDUCATION_LEVELS[ar.selectedLevel].shortKey));
    }
    const qtypeKey =
      ar.questionType === 'identify-choice'
        ? 'questionType.choice'
        : ar.questionType === 'identify-type'
          ? 'questionType.type'
          : 'questionType.find';
    parts.push(t(qtypeKey));

    return {
      pack: foundRound.pack,
      metaText: parts.join(' • '),
    };
  });

  let savedDecks = $derived.by(() => {
    void hubState.revision;
    if (isLanding) return [];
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
</script>

<HubTopBar
  title={isLanding ? t('hub.suiteTitle') : activeSubject.title}
  subtitle={isLanding ? t('hub.suiteSubtitle') : activeSubject.subtitle}
  showBackToSubjects={!isLanding && subjects.length > 1}
  icon={isLanding ? 'globe' : activeSubject.icon || 'globe'}
  theme={hubState.theme}
  colorblindMode={hubState.colorblindMode}
  {onBackToSubjects}
  {onToggleTheme}
  {onToggleColorblind}
/>

<main class="hub-content">
  {#if !isLanding}
    <div class="level-bar" role="region" aria-label={t('hub.levelFilterLabel')}>
      <span class="level-label">{t('hub.levelFilterLabel')}</span>
      <div class="level-pills" role="group" aria-label={t('hub.levelFilterLabel')}>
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
  {/if}

  {#if continueInfo}
    <div class="continue-card">
      <div>
        <div class="continue-kicker">{t('hub.continueTitle')}</div>
        <div class="continue-name">
          {continueInfo.pack.hubTitle || continueInfo.pack.title}
        </div>
        <div class="continue-meta">{continueInfo.metaText}</div>
      </div>
      <button
        type="button"
        class="btn btn--primary"
        onclick={() => onContinueRound?.({ packId: continueInfo.pack.id })}
      >
        {t('hub.continueBtn')} &rarr;
      </button>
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
      <div class="section-head">
        <h2 class="section-title">{t('hub.topicsHeading')}</h2>
      </div>
      {#each groupedPacks as grp (grp.key)}
        <div class="group-block">
          {#if groupedPacks.length > 1}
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
</main>

<style>
  .hub-content {
    width: 100%;
    max-width: 68rem;
    margin: 0 auto;
    padding: 1.4rem 1.25rem 3rem;
    display: flex;
    flex-direction: column;
    gap: 1.75rem;
  }

  .hub-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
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
    gap: 0.75rem;
  }

  .group-label {
    font-size: 0.9rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .hub-grid {
    display: grid;
    gap: 1rem;
  }

  .hub-grid--tracks {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 36rem));
  }

  .hub-grid--packs {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 25rem), 1fr));
  }

  /* Education Level Filter Bar */
  .level-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 0.6rem 0.9rem;
  }

  .level-label {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--text-secondary);
  }

  .level-pills {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
    background-color: var(--surface-muted);
    padding: 0.2rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
  }

  .level-pill {
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-secondary);
    border-radius: var(--radius-sm);
    padding: 0.28rem 0.65rem;
    font-size: 0.75rem;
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

  /* Continue Banner */
  .continue-card {
    background-color: var(--panel-bg);
    border: 1px solid var(--border-subtle);
    border-left: 3px solid var(--accent-sky);
    border-radius: var(--radius-lg);
    padding: 0.9rem 1.15rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    box-shadow: var(--shadow-xs);
  }

  .continue-kicker {
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--accent-sky-text);
  }

  .continue-name {
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--text-strong);
    margin-top: 0.1rem;
  }

  .continue-meta {
    font-size: 0.78rem;
    color: var(--text-secondary);
    margin-top: 0.1rem;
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
</style>
