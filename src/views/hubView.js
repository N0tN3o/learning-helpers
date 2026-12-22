import {
  EDUCATION_LEVEL_ORDER,
  EDUCATION_LEVELS,
  featureMatchesLevel,
} from '../data/educationLevels.js';
import { loadSavedDecks } from '../deck/deckService.js';
import { t } from '../i18n/index.js';
import { getWeakFeatures } from '../quiz/spacedRepetition.js';
import { loadActivePackId, loadProgress } from '../state/storage.js';
import { getCategoryColors } from '../utils/palette.js';
import { escapeHtml } from '../utils/text.js';

function summarizePackProgress(pack, selectedLevel = 'all') {
  const progress = loadProgress(pack.id, pack);
  const stats = progress.itemStats || {};
  const scopedFeatures = pack.features.filter((f) => featureMatchesLevel(f, selectedLevel));
  let practiced = 0;
  for (const f of scopedFeatures) {
    const st = stats[f.id];
    if (st && (st.correct > 0 || st.attempts > 0)) {
      practiced += 1;
    }
  }
  const weakCount = getWeakFeatures(scopedFeatures, stats).length;
  const activeFound = Array.isArray(progress.activeRound?.foundIds)
    ? progress.activeRound.foundIds.length
    : 0;
  const activeTotal = Array.isArray(progress.activeRound?.roundPoolIds)
    ? progress.activeRound.roundPoolIds.length
    : 0;
  const pct = scopedFeatures.length > 0 ? Math.round((practiced / scopedFeatures.length) * 100) : 0;

  return {
    progress,
    practiced,
    total: scopedFeatures.length,
    pct,
    weakCount,
    activeFound,
    activeTotal,
    hasActiveRound: activeTotal > 0,
  };
}

function groupPacks(packs) {
  const groups = new Map();
  for (const pack of packs) {
    const key = pack.packGroup || pack.id;
    const label = pack.packGroupLabel || pack.title;
    if (!groups.has(key)) {
      groups.set(key, { key, label, packs: [] });
    }
    groups.get(key).packs.push(pack);
  }
  return [...groups.values()];
}

export function createHubView({
  root,
  state,
  subjectRegistry,
  packRegistry,
  examTracks,
  onSelectSubject,
  onBackToSubjects,
  onOpenPack,
  onOpenExamConfirm,
  onOpenDeck,
  onShareDeck,
  onSelectLevel,
  onToggleTheme,
  onToggleColorblind,
}) {
  let lastRoute = null;

  function renderTopBar({ title, subtitle, showBackToSubjects, icon = 'globe' }) {
    const isDark = state.theme === 'dark';
    const cbActive = Boolean(state.colorblindMode);
    return `
      <header class="hub-topbar">
        <div class="hub-topbar-inner">
          <div class="hub-brand">
            ${
              showBackToSubjects
                ? `<button type="button" class="btn btn--secondary btn--xs" data-hub-action="back-subjects">
                     <svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-corner-up-left"></use></svg>
                     <span>${escapeHtml(t('hub.backToSubjects'))}</span>
                   </button>`
                : ''
            }
            <div class="brand-icon" aria-hidden="true">
              <svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-${escapeHtml(icon)}"></use></svg>
            </div>
            <div class="hub-brand-titles">
              <h1 class="hub-title truncate">${escapeHtml(title)}</h1>
              <p class="hub-subtitle truncate">${escapeHtml(subtitle)}</p>
            </div>
          </div>
          <div class="hub-utils">
            <button type="button" class="hub-cb-btn${cbActive ? ' is-active' : ''}" data-hub-action="toggle-colorblind" aria-pressed="${String(cbActive)}" title="${escapeHtml(t('header.colorblindToggleTitle'))}" aria-label="${escapeHtml(t('header.colorblindToggleTitle'))}">
              <svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-eye"></use></svg>
              <span class="hub-cb-label">${escapeHtml(t('hub.colorblindShort'))}</span>
            </button>
            <button type="button" class="icon-btn icon-btn--util" data-hub-action="toggle-theme" aria-pressed="${String(isDark)}" title="${escapeHtml(t('header.themeToggleTitle'))}" aria-label="${escapeHtml(t('header.themeToggleTitle'))}">
              <svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-${isDark ? 'sun' : 'moon'}"></use></svg>
            </button>
          </div>
        </div>
      </header>
    `;
  }

  function renderContinueBanner(packs) {
    if (packs.length === 0) return '';
    const lastId = loadActivePackId(packRegistry);
    const candidate = packs.find((p) => p.id === lastId) || packs[0];
    if (!candidate) return '';

    const summary = summarizePackProgress(candidate);
    const lt = summary.progress.lifetime;
    if (!summary.hasActiveRound && summary.practiced === 0 && lt.completedRounds === 0) {
      return '';
    }

    const metaText = summary.hasActiveRound
      ? t('hub.continueRoundMeta', { found: summary.activeFound, total: summary.activeTotal })
      : t('hub.continueProgressMeta', { rounds: lt.completedRounds, acc: lt.bestAccuracy });

    return `
      <div class="hub-continue-card">
        <div>
          <div class="hub-continue-kicker">${escapeHtml(t('hub.continueTitle'))}</div>
          <div class="hub-continue-name">${escapeHtml(candidate.title)}</div>
          <div class="hub-continue-meta">${escapeHtml(metaText)}</div>
        </div>
        <button type="button" class="btn btn--primary" data-hub-action="open-pack" data-pack-id="${escapeHtml(candidate.id)}">
          ${escapeHtml(t('hub.continueBtn'))} &rarr;
        </button>
      </div>
    `;
  }

  function renderLandingView() {
    const subjects = subjectRegistry.getEnabledSubjects();
    const allPacks = packRegistry.getAllPacks();

    const cardsHtml = subjects
      .map((sub) => {
        const subPacks = packRegistry.getPacksBySubject(sub.id);
        const totalItems = subPacks.reduce((sum, p) => sum + p.features.length, 0);
        return `
          <button type="button" class="hub-card hub-card--subject" data-hub-action="select-subject" data-subject-id="${escapeHtml(sub.id)}">
            <div class="hub-card-top">
              <div class="brand-icon" aria-hidden="true">
                <svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-${escapeHtml(sub.icon || 'globe')}"></use></svg>
              </div>
              <span class="hub-pill">${escapeHtml(t('hub.subjectPacksCount', { packs: subPacks.length, items: totalItems }))}</span>
            </div>
            <div>
              <h2 class="hub-card-title">${escapeHtml(sub.title)}</h2>
              <p class="hub-card-sub">${escapeHtml(sub.subtitle)}</p>
            </div>
            <div class="hub-card-footer">
              <span class="hub-card-cta">${escapeHtml(t('hub.openPackBtn'))} &rarr;</span>
            </div>
          </button>
        `;
      })
      .join('');

    root.innerHTML = `
      ${renderTopBar({
        title: t('hub.suiteTitle'),
        subtitle: t('hub.suiteSubtitle'),
        showBackToSubjects: false,
        icon: 'globe',
      })}
      <main class="hub-content">
        ${renderContinueBanner(allPacks)}
        <section class="hub-section">
          <div class="hub-section-head">
            <h2 class="hub-section-title">${escapeHtml(t('hub.subjectsHeading'))}</h2>
          </div>
          <div class="hub-grid">${cardsHtml}</div>
        </section>
      </main>
    `;
  }

  function renderLevelFilterBar() {
    const activeLevel = state.selectedLevel || 'all';
    const pills = EDUCATION_LEVEL_ORDER.map((levelId) => {
      const meta = EDUCATION_LEVELS[levelId];
      const active = activeLevel === levelId;
      return `<button type="button" class="hub-level-pill${active ? ' is-active' : ''}" data-hub-action="set-level" data-level="${escapeHtml(levelId)}" aria-pressed="${String(active)}">${escapeHtml(t(meta.shortKey))}</button>`;
    }).join('');

    return `
      <div class="hub-level-bar" role="region" aria-label="${escapeHtml(t('hub.levelFilterLabel'))}">
        <span class="hub-level-label">${escapeHtml(t('hub.levelFilterLabel'))}</span>
        <div class="hub-level-pills" role="group" aria-label="${escapeHtml(t('hub.levelFilterLabel'))}">
          ${pills}
        </div>
      </div>
    `;
  }

  function renderSubjectView(subjectId, highlightTrackId = null) {
    const subject = subjectRegistry.getSubjectById(subjectId);
    const subjects = subjectRegistry.getEnabledSubjects();
    const packs = packRegistry.getPacksBySubject(subject.id);
    const tracks = examTracks.getExamTracksBySubject(subject.id);
    const paletteOpts = { colorblindMode: state.colorblindMode, theme: state.theme };
    const activeLevel = state.selectedLevel || 'all';
    const trackLevel = activeLevel === 'all' ? 'kozep' : activeLevel;

    // Exam Tracks section — unmistakable clickable pack list rows + centered exam confirmation CTA
    const tracksHtml = tracks.length
      ? `
        <section class="hub-section">
          <div class="hub-section-head">
            <h2 class="hub-section-title">${escapeHtml(t('hub.examTracksHeading'))}</h2>
          </div>
          <div class="hub-grid">
            ${tracks
              .map((track) => {
                const trackPacks = track.packIds
                  .map((pid) => (packRegistry.hasPack(pid) ? packRegistry.getPackById(pid) : null))
                  .filter(Boolean);
                const combinedPack =
                  track.combinedPackId && packRegistry.hasPack(track.combinedPackId)
                    ? packRegistry.getPackById(track.combinedPackId)
                    : null;
                const combinedSummary = combinedPack
                  ? summarizePackProgress(combinedPack, trackLevel)
                  : null;
                const bestGrade = combinedSummary?.progress?.lifetime?.bestExamGrade || 0;
                const totalItems = trackPacks.reduce(
                  (s, p) => s + summarizePackProgress(p, trackLevel).total,
                  0
                );
                const practicedItems = trackPacks.reduce(
                  (s, p) => s + summarizePackProgress(p, trackLevel).practiced,
                  0
                );
                const pct = totalItems > 0 ? Math.round((practicedItems / totalItems) * 100) : 0;
                const isHighlighted = highlightTrackId === track.id;

                return `
                  <article class="hub-card hub-card--track${isHighlighted ? ' is-highlighted' : ''}">
                    <div class="hub-card-header">
                      <div class="hub-card-top">
                        <h3 class="hub-card-title">${escapeHtml(track.title)}</h3>
                        <div class="hub-card-badges hub-card-top-badges">
                          ${bestGrade > 0 ? `<span class="hub-pill hub-pill--good">${escapeHtml(t('hub.packBestGrade', { grade: bestGrade }))}</span>` : ''}
                          <span class="hub-pill hub-pill--indigo">${escapeHtml(t(EDUCATION_LEVELS[trackLevel].shortKey))}</span>
                        </div>
                      </div>
                      <p class="hub-card-sub">${escapeHtml(track.subtitle)}</p>
                      ${track.description ? `<p class="hub-card-desc">${escapeHtml(track.description)}</p>` : ''}
                    </div>
                    <div class="hub-track-list" role="list">
                      ${
                        combinedPack && combinedSummary
                          ? `
                            <button type="button" class="hub-track-row hub-track-row--combined" data-hub-action="open-pack" data-pack-id="${escapeHtml(combinedPack.id)}">
                              <span class="hub-track-row-main">
                                <span class="hub-track-row-title">${escapeHtml(t('hub.trackCombinedTitle'))}</span>
                                <span class="hub-track-row-meta">${escapeHtml(t('hub.trackCombinedSub'))} • ${escapeHtml(t('hub.packProgressLabel', { practiced: combinedSummary.practiced, total: combinedSummary.total }))} (${combinedSummary.pct}%)</span>
                              </span>
                              <span class="hub-track-row-arrow" aria-hidden="true">&rarr;</span>
                            </button>
                          `
                          : ''
                      }
                      ${trackPacks
                        .map((p) => {
                          const pSum = summarizePackProgress(p, trackLevel);
                          return `
                            <button type="button" class="hub-track-row" data-hub-action="open-pack" data-pack-id="${escapeHtml(p.id)}">
                              <span class="hub-track-row-main">
                                <span class="hub-track-row-title">${escapeHtml(p.title)}</span>
                                <span class="hub-track-row-meta">${escapeHtml(t('hub.packProgressLabel', { practiced: pSum.practiced, total: pSum.total }))} (${pSum.pct}%)</span>
                              </span>
                              <span class="hub-track-row-arrow" aria-hidden="true">&rarr;</span>
                            </button>
                          `;
                        })
                        .join('')}
                    </div>
                    <div class="hub-card-bottom">
                      <div class="hub-progress-wrap">
                        <div class="hub-progress-meta">
                          <span>${escapeHtml(t('hub.examTrackMeta', { packs: trackPacks.length, items: totalItems }))}</span>
                          <span>${pct}%</span>
                        </div>
                        <div class="hub-progress-bar">
                          <div class="hub-progress-fill" style="width:${pct}%"></div>
                        </div>
                      </div>
                      <div class="hub-track-footer">
                        <button type="button" class="btn btn--exam" data-hub-action="open-exam-confirm" data-track-id="${escapeHtml(track.id)}">
                          ${escapeHtml(t('hub.trackExamBtn'))}
                        </button>
                      </div>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </section>
      `
      : '';

    // Topic Groups & Clean Clickable Pack Cards (no 3 redundant mini-buttons)
    const grouped = groupPacks(packs);
    const groupsHtml = grouped
      .map((grp) => {
        const cards = grp.packs
          .map((pack) => {
            const sum = summarizePackProgress(pack, activeLevel);
            const lt = sum.progress.lifetime;
            const catItems = (pack.categoryOrder || [])
              .map((catId) => {
                const cat = pack.categories[catId];
                if (!cat) return '';
                const col = getCategoryColors(pack, catId, null, paletteOpts).color;
                return `<span class="hub-cat-item"><span class="hub-cat-dot" style="background:${escapeHtml(col)}"></span>${escapeHtml(cat.short || cat.label)}</span>`;
              })
              .join('');

            const badges = [];
            if (lt.bestExamGrade > 0) {
              badges.push(
                `<span class="hub-pill hub-pill--good">${escapeHtml(t('hub.packBestGrade', { grade: lt.bestExamGrade }))}</span>`
              );
            } else if (lt.bestAccuracy > 0) {
              badges.push(
                `<span class="hub-pill hub-pill--good">${escapeHtml(t('hub.packBestAcc', { acc: lt.bestAccuracy }))}</span>`
              );
            }
            if (sum.weakCount > 0) {
              badges.push(
                `<span class="hub-pill hub-pill--warn">${escapeHtml(t('hub.packWeakBadge', { count: sum.weakCount }))}</span>`
              );
            }

            return `
              <button type="button" class="hub-card hub-card--pack" data-hub-action="open-pack" data-pack-id="${escapeHtml(pack.id)}">
                <div class="hub-card-header">
                  <div class="hub-card-top">
                    <h3 class="hub-card-title">${escapeHtml(pack.title)}</h3>
                    <div class="hub-card-badges hub-card-top-badges">
                      ${pack.isCombined ? `<span class="hub-pill hub-pill--combined">${escapeHtml(t('hub.packCombinedBadge'))}</span>` : ''}
                      <span class="hub-pill">${escapeHtml(t('hub.packItemsBadge', { count: sum.total }))}</span>
                    </div>
                  </div>
                  ${pack.subtitle ? `<p class="hub-card-sub">${escapeHtml(pack.subtitle)}</p>` : ''}
                  ${pack.description ? `<p class="hub-card-desc">${escapeHtml(pack.description)}</p>` : ''}
                </div>
                <div class="hub-cat-list">${catItems}</div>
                <div class="hub-card-bottom">
                  <div class="hub-progress-wrap">
                    <div class="hub-progress-meta">
                      <span>${escapeHtml(t('hub.packProgressLabel', { practiced: sum.practiced, total: sum.total }))}</span>
                      <span>${sum.pct}%</span>
                    </div>
                    <div class="hub-progress-bar">
                      <div class="hub-progress-fill" style="width:${sum.pct}%"></div>
                    </div>
                  </div>
                  <div class="hub-card-footer">
                    <div class="hub-card-badges">${badges.join('')}</div>
                    <span class="hub-card-cta">${escapeHtml(t('hub.openPackBtn'))} &rarr;</span>
                  </div>
                </div>
              </button>
            `;
          })
          .join('');

        return `
          <div class="hub-group-block">
            ${grouped.length > 1 ? `<h3 class="hub-group-label">${escapeHtml(grp.label)}</h3>` : ''}
            <div class="hub-grid">${cards}</div>
          </div>
        `;
      })
      .join('');

    // Saved Custom Decks across all packs in this subject
    const allDecks = [];
    for (const pack of packs) {
      const saved = loadSavedDecks(pack.id, pack);
      for (const dk of saved) {
        allDecks.push({ deck: dk, pack });
      }
    }
    allDecks.sort((a, b) => (b.deck.updatedAt || 0) - (a.deck.updatedAt || 0));

    const decksHtml = allDecks.length
      ? `
        <section class="hub-section">
          <div class="hub-section-head">
            <h2 class="hub-section-title">${escapeHtml(t('hub.customDecksHeading'))}</h2>
          </div>
          <div class="hub-decks-list">
            ${allDecks
              .map(
                ({ deck, pack }) => `
                  <div class="hub-deck-row">
                    <div class="hub-deck-info">
                      <div class="hub-deck-name truncate">${escapeHtml(deck.name)}</div>
                      <div class="hub-deck-sub truncate">${escapeHtml(pack.title)} • ${deck.featureIds.length} elem</div>
                    </div>
                    <div class="hub-deck-actions">
                      <button type="button" class="btn btn--primary btn--xs" data-hub-action="open-deck" data-pack-id="${escapeHtml(pack.id)}" data-deck-id="${escapeHtml(deck.id)}">
                        ${escapeHtml(t('hub.customDeckOpenBtn'))}
                      </button>
                      <button type="button" class="btn btn--secondary btn--xs" data-hub-action="share-deck" data-pack-id="${escapeHtml(pack.id)}" data-deck-id="${escapeHtml(deck.id)}" title="${escapeHtml(t('hub.customDeckShareBtn'))}" aria-label="${escapeHtml(t('hub.customDeckShareBtn'))}">
                        <svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-share"></use></svg>
                      </button>
                    </div>
                  </div>
                `
              )
              .join('')}
          </div>
        </section>
      `
      : '';

    root.innerHTML = `
      ${renderTopBar({
        title: subject.title,
        subtitle: subject.subtitle,
        showBackToSubjects: subjects.length > 1,
        icon: subject.icon || 'globe',
      })}
      <main class="hub-content">
        ${renderLevelFilterBar()}
        ${renderContinueBanner(packs)}
        ${tracksHtml}
        <section class="hub-section">
          <div class="hub-section-head">
            <h2 class="hub-section-title">${escapeHtml(t('hub.topicsHeading'))}</h2>
          </div>
          ${groupsHtml}
        </section>
        ${decksHtml}
      </main>
    `;
  }

  function render(route) {
    if (!root) return;
    lastRoute = route;
    if (route?.view === 'landing') {
      renderLandingView();
    } else {
      renderSubjectView(
        route?.subjectId || subjectRegistry.DEFAULT_SUBJECT_ID,
        route?.view === 'track' ? route.trackId : null
      );
    }
  }

  function syncAppearance() {
    if (lastRoute && root && !root.classList.contains('is-hidden')) {
      render(lastRoute);
    }
  }

  if (root) {
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hub-action]');
      if (!btn) return;
      const action = btn.dataset.hubAction;

      if (action === 'set-level') {
        onSelectLevel?.(btn.dataset.level);
        return;
      }
      if (action === 'toggle-theme') {
        onToggleTheme?.();
        return;
      }
      if (action === 'toggle-colorblind') {
        onToggleColorblind?.();
        return;
      }
      if (action === 'back-subjects') {
        onBackToSubjects?.();
        return;
      }
      if (action === 'select-subject') {
        onSelectSubject?.(btn.dataset.subjectId);
        return;
      }
      if (action === 'open-pack') {
        onOpenPack?.({ packId: btn.dataset.packId });
        return;
      }
      if (action === 'open-exam-confirm') {
        onOpenExamConfirm?.({ trackId: btn.dataset.trackId });
        return;
      }
      if (action === 'open-deck') {
        onOpenDeck?.({
          packId: btn.dataset.packId,
          deckId: btn.dataset.deckId,
        });
        return;
      }
      if (action === 'share-deck') {
        onShareDeck?.({
          packId: btn.dataset.packId,
          deckId: btn.dataset.deckId,
        });
      }
    });
  }

  return {
    render,
    syncAppearance,
  };
}
