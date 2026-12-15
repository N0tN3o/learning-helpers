import {
  deleteCustomDeck,
  loadSavedDecks,
  saveCustomDeck,
} from '../deck/deckService.js';
import { t } from '../i18n/index.js';
import { escapeHtml, normalizeText } from '../utils/text.js';

export function createDeckBuilder({
  dom,
  state,
  onActivateDeck,
  onExitDeck,
  onShareDeck,
  onNotify,
}) {
  let editingDeckId = null;
  let draftSelectedIds = new Set();

  function isOpen() {
    return !dom.deckBuilderModal.classList.contains('is-hidden');
  }

  function closeModal() {
    dom.deckBuilderModal.classList.add('is-hidden');
    editingDeckId = null;
  }

  function updateSelectionCounter() {
    dom.deckSelectedCount.textContent = t('deck.selectedCount', {
      count: draftSelectedIds.size,
      total: state.features.length,
    });
  }

  function renderChecklist() {
    const q = normalizeText((dom.deckSearchInput.value || '').trim());
    const pack = state.pack;
    let html = '';

    pack.categoryOrder.forEach((cid) => {
      const cat = pack.categories[cid];
      const allInCat = state.features.filter((f) => f.cat === cid);
      const visible = allInCat.filter((f) => {
        if (!q) return true;
        return (
          normalizeText(f.name).includes(q) ||
          normalizeText(f.continent).includes(q) ||
          normalizeText(f.note).includes(q)
        );
      });

      if (visible.length === 0) return;

      const selectedInVisible = visible.filter((f) => draftSelectedIds.has(f.id)).length;
      const allChecked = selectedInVisible === visible.length;

      html += `
        <div class="deck-group">
          <label class="deck-group-header">
            <span class="deck-group-title">
              <input type="checkbox" class="toggle-checkbox" data-cat-toggle="${escapeHtml(cid)}" ${allChecked ? 'checked' : ''} />
              <span class="cat-swatch" style="background:${cat.color}"></span>
              <span>${escapeHtml(cat.label)}</span>
            </span>
            <span class="deck-group-count">${selectedInVisible} / ${visible.length}</span>
          </label>
          <div class="deck-group-items">
            ${visible
              .map((f) => {
                const checked = draftSelectedIds.has(f.id);
                return `
                  <label class="deck-check-item${checked ? ' is-checked' : ''}">
                    <input type="checkbox" class="toggle-checkbox" data-feature-id="${escapeHtml(f.id)}" ${checked ? 'checked' : ''} />
                    <span class="deck-check-name truncate">${escapeHtml(f.name)}</span>
                    <span class="deck-check-continent">${escapeHtml(f.continent.split(' ')[0])}</span>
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

    dom.deckChecklist.querySelectorAll('input[data-feature-id]').forEach((input) => {
      input.addEventListener('change', () => {
        const fid = input.dataset.featureId;
        if (input.checked) draftSelectedIds.add(fid);
        else draftSelectedIds.delete(fid);

        const row = input.closest('.deck-check-item');
        if (row) row.classList.toggle('is-checked', input.checked);

        const group = input.closest('.deck-group');
        if (group) {
          const itemInputs = group.querySelectorAll('input[data-feature-id]');
          let checkedCount = 0;
          itemInputs.forEach((cb) => {
            if (cb.checked) checkedCount++;
          });
          const countEl = group.querySelector('.deck-group-count');
          if (countEl) countEl.textContent = `${checkedCount} / ${itemInputs.length}`;
          const catToggle = group.querySelector('input[data-cat-toggle]');
          if (catToggle) catToggle.checked = checkedCount === itemInputs.length;
        }

        updateSelectionCounter();
      });
    });

    dom.deckChecklist.querySelectorAll('input[data-cat-toggle]').forEach((input) => {
      input.addEventListener('change', () => {
        const cid = input.dataset.catToggle;
        const qNow = normalizeText((dom.deckSearchInput.value || '').trim());
        const targets = state.features.filter((f) => {
          if (f.cat !== cid) return false;
          if (!qNow) return true;
          return (
            normalizeText(f.name).includes(qNow) ||
            normalizeText(f.continent).includes(qNow) ||
            normalizeText(f.note).includes(qNow)
          );
        });
        targets.forEach((f) => {
          if (input.checked) draftSelectedIds.add(f.id);
          else draftSelectedIds.delete(f.id);
        });
        updateSelectionCounter();
        renderChecklist();
      });
    });
  }

  function openModal(existingDeck = null) {
    if (existingDeck && existingDeck.isCustom) {
      editingDeckId = existingDeck.isShared ? null : existingDeck.id;
      dom.deckNameInput.value = existingDeck.name || '';
      draftSelectedIds = new Set(
        existingDeck.featureIds instanceof Set
          ? [...existingDeck.featureIds]
          : existingDeck.featureIds
      );
    } else {
      editingDeckId = null;
      dom.deckNameInput.value = '';
      draftSelectedIds = new Set();
    }
    dom.deckSearchInput.value = '';
    updateSelectionCounter();
    renderChecklist();
    dom.deckBuilderModal.classList.remove('is-hidden');
    dom.deckNameInput.focus();
  }

  function renderSidebarDecks() {
    const pack = state.pack;
    const savedDecks = loadSavedDecks(pack.id, pack);

    // Active custom/shared deck banner
    if (state.activeDeck) {
      const active = state.activeDeck;
      const badgeText = active.isShared ? t('deck.sharedBadge') : t('deck.activeBadge');
      dom.activeDeckBanner.classList.remove('is-hidden');
      dom.activeDeckBanner.innerHTML = `
        <div class="deck-banner-top">
          <span class="deck-banner-badge">${escapeHtml(badgeText)}</span>
          <span class="deck-banner-count">${escapeHtml(t('sidebar.filteredCount', { count: active.featureIds.size }))}</span>
        </div>
        <div class="deck-banner-name truncate">${escapeHtml(active.name)}</div>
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
          const saved = saveCustomDeck(
            pack.id,
            { name: active.name, featureIds: [...active.featureIds] },
            pack
          );
          if (saved) {
            onActivateDeck(saved, 'saved');
          }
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

    // Saved local decks list
    if (savedDecks.length === 0) {
      dom.savedDecksList.innerHTML = `<div class="deck-empty">${escapeHtml(t('deck.emptySaved'))}</div>`;
      return;
    }

    dom.savedDecksList.innerHTML = savedDecks
      .map((deck) => {
        const isActive = state.activeDeck && !state.activeDeck.isShared && state.activeDeck.id === deck.id;
        return `
          <div class="deck-row${isActive ? ' is-active' : ''}">
            <button type="button" class="deck-row-load" data-load-deck="${escapeHtml(deck.id)}">
              <span class="truncate">${escapeHtml(deck.name)}</span>
              <span class="deck-row-count">${deck.featureIds.length}</span>
            </button>
            <button type="button" class="deck-row-icon" data-share-deck="${escapeHtml(deck.id)}" title="${escapeHtml(t('deck.shareBtn'))}" aria-label="${escapeHtml(t('deck.shareBtn'))}">
              🔗
            </button>
            <button type="button" class="deck-row-icon deck-row-icon--danger" data-delete-deck="${escapeHtml(deck.id)}" title="${escapeHtml(t('deck.deleteTitle'))}" aria-label="${escapeHtml(t('deck.deleteTitle'))}">
              ✕
            </button>
          </div>
        `;
      })
      .join('');

    dom.savedDecksList.querySelectorAll('[data-load-deck]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deck = savedDecks.find((d) => d.id === btn.dataset.loadDeck);
        if (deck) onActivateDeck(deck, 'loaded');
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
        const deck = savedDecks.find((d) => d.id === btn.dataset.deleteDeck);
        if (!deck) return;
        const ok = window.confirm(t('confirm.deleteDeck', { name: deck.name }));
        if (!ok) return;
        deleteCustomDeck(pack.id, deck.id);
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
    dom.deckBuilderModal.addEventListener('click', (e) => {
      if (e.target === dom.deckBuilderModal) closeModal();
    });

    dom.deckSearchInput.addEventListener('input', () => renderChecklist());

    dom.btnDeckSelectAll.addEventListener('click', () => {
      state.features.forEach((f) => draftSelectedIds.add(f.id));
      updateSelectionCounter();
      renderChecklist();
    });

    dom.btnDeckClearAll.addEventListener('click', () => {
      draftSelectedIds.clear();
      updateSelectionCounter();
      renderChecklist();
    });

    dom.btnDeckSave.addEventListener('click', () => {
      if (draftSelectedIds.size === 0) {
        onNotify('wrong', t('deck.needOneItem'), '');
        return;
      }
      const saved = saveCustomDeck(
        state.pack.id,
        {
          id: editingDeckId,
          name: dom.deckNameInput.value,
          featureIds: [...draftSelectedIds],
        },
        state.pack
      );
      if (saved) {
        closeModal();
        onActivateDeck(saved, 'saved');
      }
    });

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

  return {
    isOpen,
    openModal,
    closeModal,
    renderSidebarDecks,
    bindModalEvents,
  };
}
