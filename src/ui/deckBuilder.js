import {
  deleteCustomDeck,
  loadSavedDecks,
  saveCustomDeck,
} from '../deck/deckService.js';
import { t } from '../i18n/index.js';
import { isExamRunning } from '../state/store.js';
import { getShortContinent } from '../utils/geo.js';
import { iconSvg } from '../utils/icons.js';
import { getCategoryColors } from '../utils/palette.js';
import { escapeHtml, normalizeText } from '../utils/text.js';

function setsEqual(setA, arrOrSetB) {
  const b = arrOrSetB instanceof Set ? arrOrSetB : new Set(arrOrSetB);
  if (setA.size !== b.size) return false;
  for (const id of setA) {
    if (!b.has(id)) return false;
  }
  return true;
}

export function createDeckBuilder({
  dom,
  state,
  onActivateDeck,
  onRenameActiveDeck,
  onExitDeck,
  onShareDeck,
  onNotify,
  onModalOpen,
}) {
  let editingDeckId = null;
  let draftSelectedIds = new Set();
  const collapsedCats = new Set();

  function isOpen() {
    return !dom.deckBuilderModal.classList.contains('is-hidden');
  }

  function closeModal() {
    dom.deckBuilderModal.classList.add('is-hidden');
    editingDeckId = null;
  }

  function isListFiltered() {
    return Boolean((dom.deckSearchInput.value || '').trim()) || dom.toggleDeckOnlySelected.checked;
  }

  function getVisibleFeatures() {
    const q = normalizeText((dom.deckSearchInput.value || '').trim());
    const onlySelected = dom.toggleDeckOnlySelected.checked;

    return state.features.filter((f) => {
      if (onlySelected && !draftSelectedIds.has(f.id)) return false;
      if (!q) return true;
      return (
        normalizeText(f.name).includes(q) ||
        normalizeText(f.continent).includes(q) ||
        normalizeText(f.note).includes(q)
      );
    });
  }

  function updateToolbarState() {
    const hasSearch = Boolean((dom.deckSearchInput.value || '').trim());
    dom.btnDeckSearchClear.classList.toggle('is-hidden', !hasSearch);

    dom.deckSelectedCount.textContent = t('deck.selectedCount', {
      count: draftSelectedIds.size,
      total: state.features.length,
    });

    const filtered = isListFiltered();
    dom.btnDeckSelectAll.textContent = filtered ? t('deck.selectVisible') : t('deck.selectAll');
    dom.btnDeckClearAll.textContent = filtered ? t('deck.clearVisible') : t('deck.clearAll');
  }

  function syncGroupHeaderState(groupEl) {
    const itemInputs = groupEl.querySelectorAll('input[data-feature-id]');
    let checkedCount = 0;
    itemInputs.forEach((cb) => {
      if (cb.checked) checkedCount++;
    });

    const countEl = groupEl.querySelector('.deck-group-count');
    if (countEl) countEl.textContent = `${checkedCount} / ${itemInputs.length}`;

    const catToggle = groupEl.querySelector('input[data-cat-toggle]');
    if (catToggle) {
      catToggle.checked = itemInputs.length > 0 && checkedCount === itemInputs.length;
      catToggle.indeterminate = checkedCount > 0 && checkedCount < itemInputs.length;
    }
  }

  function renderChecklist() {
    const pack = state.pack;
    const visibleAll = getVisibleFeatures();
    const visibleByCat = new Map();
    for (const f of visibleAll) {
      if (!visibleByCat.has(f.cat)) visibleByCat.set(f.cat, []);
      visibleByCat.get(f.cat).push(f);
    }

    let html = '';

    pack.categoryOrder.forEach((cid) => {
      const visible = visibleByCat.get(cid);
      if (!visible || visible.length === 0) return;

      const cat = pack.categories[cid];
      const catColors = getCategoryColors(pack, cid, null, {
        colorblindMode: state.colorblindMode,
        theme: state.theme,
      });
      const selectedInVisible = visible.filter((f) => draftSelectedIds.has(f.id)).length;
      const allChecked = selectedInVisible === visible.length;
      const isCollapsed = collapsedCats.has(cid) && !isListFiltered();

      html += `
        <div class="deck-group${isCollapsed ? ' is-collapsed' : ''}" data-cat-group="${escapeHtml(cid)}">
          <div class="deck-group-header">
            <label class="deck-group-title">
              <input type="checkbox" class="toggle-checkbox" data-cat-toggle="${escapeHtml(cid)}" ${allChecked ? 'checked' : ''} />
              <span class="cat-swatch" style="background:${catColors.color}"></span>
              <span class="truncate">${escapeHtml(cat.label)}</span>
            </label>
            <div class="deck-group-meta">
              <span class="deck-group-count">${selectedInVisible} / ${visible.length}</span>
              <button type="button" class="deck-collapse-btn" data-collapse-cat="${escapeHtml(cid)}" aria-expanded="${String(!isCollapsed)}" aria-label="${escapeHtml(cat.label)}">
                ${iconSvg('chevron-down')}
              </button>
            </div>
          </div>
          <div class="deck-group-items">
            ${visible
              .map((f) => {
                const checked = draftSelectedIds.has(f.id);
                const shortCont = getShortContinent(f.continent);
                return `
                  <label class="deck-check-item${checked ? ' is-checked' : ''}" title="${escapeHtml(f.name)}">
                    <input type="checkbox" class="toggle-checkbox" data-feature-id="${escapeHtml(f.id)}" ${checked ? 'checked' : ''} />
                    <span class="deck-check-name truncate">${escapeHtml(f.name)}</span>
                    <span class="deck-check-continent">${escapeHtml(shortCont)}</span>
                  </label>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    });

    dom.deckChecklist.innerHTML =
      html || `<div class="study-empty">${escapeHtml(t('sidebar.studyEmpty'))}</div>`;

    // Set indeterminate states on initial render
    dom.deckChecklist.querySelectorAll('.deck-group').forEach((groupEl) => {
      syncGroupHeaderState(groupEl);
    });

    dom.deckChecklist.querySelectorAll('input[data-feature-id]').forEach((input) => {
      input.addEventListener('change', () => {
        const fid = input.dataset.featureId;
        if (input.checked) draftSelectedIds.add(fid);
        else draftSelectedIds.delete(fid);

        if (dom.toggleDeckOnlySelected.checked && !input.checked) {
          updateToolbarState();
          renderChecklist();
          return;
        }

        const row = input.closest('.deck-check-item');
        if (row) row.classList.toggle('is-checked', input.checked);

        const groupEl = input.closest('.deck-group');
        if (groupEl) syncGroupHeaderState(groupEl);

        updateToolbarState();
      });
    });

    dom.deckChecklist.querySelectorAll('input[data-cat-toggle]').forEach((input) => {
      input.addEventListener('change', () => {
        const groupEl = input.closest('.deck-group');
        if (!groupEl) return;
        const checked = input.checked;

        groupEl.querySelectorAll('input[data-feature-id]').forEach((cb) => {
          const fid = cb.dataset.featureId;
          cb.checked = checked;
          if (checked) draftSelectedIds.add(fid);
          else draftSelectedIds.delete(fid);
          const row = cb.closest('.deck-check-item');
          if (row) row.classList.toggle('is-checked', checked);
        });

        syncGroupHeaderState(groupEl);
        updateToolbarState();

        if (dom.toggleDeckOnlySelected.checked && !checked) {
          renderChecklist();
        }
      });
    });

    dom.deckChecklist.querySelectorAll('button[data-collapse-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.collapseCat;
        const groupEl = btn.closest('.deck-group');
        if (!groupEl) return;
        const willCollapse = !groupEl.classList.contains('is-collapsed');
        groupEl.classList.toggle('is-collapsed', willCollapse);
        btn.setAttribute('aria-expanded', String(!willCollapse));
        if (willCollapse) collapsedCats.add(cid);
        else collapsedCats.delete(cid);
      });
    });
  }

  function openModal(existingDeck = null) {
    if (isExamRunning(state)) return;
    if (typeof onModalOpen === 'function') {
      onModalOpen();
    }
    if (dom.shortcutsModal) {
      dom.shortcutsModal.classList.add('is-hidden');
    }
    collapsedCats.clear();
    if (existingDeck && existingDeck.isCustom) {
      editingDeckId = existingDeck.isShared ? null : existingDeck.id;
      dom.deckModalTitle.textContent = editingDeckId
        ? t('deck.modalTitleEdit')
        : t('deck.modalTitle');
      dom.deckNameInput.value = existingDeck.name || '';
      draftSelectedIds = new Set(
        existingDeck.featureIds instanceof Set
          ? [...existingDeck.featureIds]
          : existingDeck.featureIds
      );
    } else {
      editingDeckId = null;
      dom.deckModalTitle.textContent = t('deck.modalTitle');
      dom.deckNameInput.value = '';
      draftSelectedIds = new Set();
    }

    dom.deckSearchInput.value = '';
    dom.toggleDeckOnlySelected.checked = false;
    updateToolbarState();
    renderChecklist();
    dom.deckBuilderModal.classList.remove('is-hidden');
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(hover: hover)').matches
    ) {
      dom.deckNameInput.focus();
    }
  }

  function handleSaveDraft() {
    if (draftSelectedIds.size === 0) {
      onNotify('wrong', t('deck.needOneItem'), '');
      return;
    }

    const wasEditingActive =
      Boolean(editingDeckId) &&
      state.activeDeck &&
      !state.activeDeck.isShared &&
      state.activeDeck.id === editingDeckId;
    const featuresUnchanged =
      wasEditingActive && setsEqual(state.activeDeck.featureIds, draftSelectedIds);

    const saved = saveCustomDeck(
      state.pack.id,
      {
        id: editingDeckId,
        name: dom.deckNameInput.value,
        featureIds: [...draftSelectedIds],
      },
      state.pack
    );

    if (!saved) {
      onNotify('wrong', t('toast.storageErrorTitle'), t('toast.storageErrorSub'));
      return;
    }

    closeModal();
    if (featuresUnchanged) {
      onRenameActiveDeck(saved);
    } else {
      onActivateDeck(saved, 'saved');
    }
  }

  function renderSidebarDecks() {
    const pack = state.pack;
    const savedDecks = loadSavedDecks(pack.id, pack);

    if (state.activeDeck) {
      const active = state.activeDeck;
      const badgeText = active.isShared ? t('deck.sharedBadge') : t('deck.activeBadge');
      dom.activeDeckBanner.classList.remove('is-hidden');
      dom.activeDeckBanner.innerHTML = `
        <div class="deck-banner-top">
          <span class="deck-banner-badge">${escapeHtml(badgeText)}</span>
          <span class="deck-banner-count">${escapeHtml(t('sidebar.filteredCount', { count: active.featureIds.size }))}</span>
        </div>
        <div class="deck-banner-name truncate" title="${escapeHtml(active.name)}">${escapeHtml(active.name)}</div>
        <div class="deck-banner-actions">
          <button type="button" class="btn btn--secondary btn--xs" data-deck-action="share">
            ${escapeHtml(t('deck.shareBtn'))}
          </button>
          ${
            active.isShared
              ? `<button type="button" class="btn btn--primary btn--xs" data-deck-action="save-shared">${escapeHtml(t('deck.saveSharedBtn'))}</button>`
              : `<button type="button" class="btn btn--secondary btn--xs" data-deck-action="edit">${escapeHtml(t('deck.editBtn'))}</button>`
          }
          <button type="button" class="btn btn--ghost-danger btn--xs" data-deck-action="exit">
            ${escapeHtml(t('deck.exitBtn'))}
          </button>
        </div>
      `;

      dom.activeDeckBanner
        .querySelector('[data-deck-action="share"]')
        ?.addEventListener('click', () => {
          onShareDeck({
            packId: pack.id,
            name: active.name,
            featureIds: [...active.featureIds],
          });
        });

      dom.activeDeckBanner
        .querySelector('[data-deck-action="save-shared"]')
        ?.addEventListener('click', () => {
          if (isExamRunning(state)) return;
          const saved = saveCustomDeck(
            pack.id,
            { name: active.name, featureIds: [...active.featureIds] },
            pack
          );
          if (!saved) {
            onNotify('wrong', t('toast.storageErrorTitle'), t('toast.storageErrorSub'));
            return;
          }
          onActivateDeck(saved, 'saved');
        });

      dom.activeDeckBanner
        .querySelector('[data-deck-action="edit"]')
        ?.addEventListener('click', () => openModal(active));

      dom.activeDeckBanner
        .querySelector('[data-deck-action="exit"]')
        ?.addEventListener('click', () => onExitDeck());
    } else {
      dom.activeDeckBanner.classList.add('is-hidden');
      dom.activeDeckBanner.innerHTML = '';
    }

    if (savedDecks.length === 0) {
      dom.savedDecksList.innerHTML = `<div class="deck-empty">${escapeHtml(t('deck.emptySaved'))}</div>`;
      return;
    }

    dom.savedDecksList.innerHTML = savedDecks
      .map((deck) => {
        const isActive =
          state.activeDeck && !state.activeDeck.isShared && state.activeDeck.id === deck.id;
        return `
          <div class="deck-row${isActive ? ' is-active' : ''}">
            <button type="button" class="deck-row-load" data-load-deck="${escapeHtml(deck.id)}" title="${escapeHtml(deck.name)}">
              <span class="truncate">${escapeHtml(deck.name)}</span>
              <span class="deck-row-count">${deck.featureIds.length}</span>
            </button>
            <button type="button" class="deck-row-icon" data-edit-deck="${escapeHtml(deck.id)}" title="${escapeHtml(t('deck.editTitle'))}" aria-label="${escapeHtml(t('deck.editTitle'))}">
              ${iconSvg('edit')}
            </button>
            <button type="button" class="deck-row-icon" data-share-deck="${escapeHtml(deck.id)}" title="${escapeHtml(t('deck.shareTitle'))}" aria-label="${escapeHtml(t('deck.shareTitle'))}">
              ${iconSvg('share')}
            </button>
            <button type="button" class="deck-row-icon deck-row-icon--danger" data-delete-deck="${escapeHtml(deck.id)}" title="${escapeHtml(t('deck.deleteTitle'))}" aria-label="${escapeHtml(t('deck.deleteTitle'))}">
              ${iconSvg('trash')}
            </button>
          </div>
        `;
      })
      .join('');

    dom.savedDecksList.querySelectorAll('[data-load-deck]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isExamRunning(state)) return;
        const deck = savedDecks.find((d) => d.id === btn.dataset.loadDeck);
        if (!deck) return;
        // Clicking the already-active deck should not wipe the current round
        if (state.activeDeck && !state.activeDeck.isShared && state.activeDeck.id === deck.id) {
          return;
        }
        onActivateDeck(deck, 'loaded');
      });
    });

    dom.savedDecksList.querySelectorAll('[data-edit-deck]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isExamRunning(state)) return;
        const deck = savedDecks.find((d) => d.id === btn.dataset.editDeck);
        if (deck) openModal(deck);
      });
    });

    dom.savedDecksList.querySelectorAll('[data-share-deck]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deck = savedDecks.find((d) => d.id === btn.dataset.shareDeck);
        if (deck) onShareDeck(deck);
      });
    });

    dom.savedDecksList.querySelectorAll('[data-delete-deck]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isExamRunning(state)) return;
        const deck = savedDecks.find((d) => d.id === btn.dataset.deleteDeck);
        if (!deck) return;
        const ok = window.confirm(t('confirm.deleteDeck', { name: deck.name }));
        if (!ok) return;
        const result = deleteCustomDeck(pack.id, deck.id);
        if (!result.ok) {
          onNotify('wrong', t('toast.storageErrorTitle'), t('toast.storageErrorSub'));
          return;
        }
        if (state.activeDeck && state.activeDeck.id === deck.id) {
          onExitDeck();
        } else {
          renderSidebarDecks();
        }
      });
    });
  }

  function bindModalEvents() {
    dom.btnOpenDeckBuilder.addEventListener('click', () => openModal(null));
    dom.btnDeckCancel.addEventListener('click', () => closeModal());
    dom.btnDeckClose.addEventListener('click', () => closeModal());
    dom.deckBuilderModal.addEventListener('click', (e) => {
      if (e.target === dom.deckBuilderModal) closeModal();
    });

    dom.deckNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSaveDraft();
      }
    });

    dom.deckSearchInput.addEventListener('input', () => {
      updateToolbarState();
      renderChecklist();
    });

    dom.btnDeckSearchClear.addEventListener('click', () => {
      dom.deckSearchInput.value = '';
      updateToolbarState();
      renderChecklist();
      dom.deckSearchInput.focus();
    });

    dom.toggleDeckOnlySelected.addEventListener('change', () => {
      updateToolbarState();
      renderChecklist();
    });

    dom.btnDeckSelectAll.addEventListener('click', () => {
      const targets = isListFiltered() ? getVisibleFeatures() : state.features;
      targets.forEach((f) => draftSelectedIds.add(f.id));
      updateToolbarState();
      renderChecklist();
    });

    dom.btnDeckClearAll.addEventListener('click', () => {
      const targets = isListFiltered() ? getVisibleFeatures() : state.features;
      targets.forEach((f) => draftSelectedIds.delete(f.id));
      updateToolbarState();
      renderChecklist();
    });

    dom.btnDeckSave.addEventListener('click', handleSaveDraft);

    dom.btnDeckShareDraft.addEventListener('click', () => {
      if (draftSelectedIds.size === 0) {
        onNotify('wrong', t('deck.needOneItem'), '');
        return;
      }
      onShareDeck({
        packId: state.pack.id,
        name: dom.deckNameInput.value.trim() || t('deck.defaultName'),
        featureIds: [...draftSelectedIds],
      });
    });
  }

  function refreshColors() {
    if (isOpen()) {
      renderChecklist();
    }
  }

  return {
    isOpen,
    openModal,
    closeModal,
    refreshColors,
    renderSidebarDecks,
    bindModalEvents,
  };
}
