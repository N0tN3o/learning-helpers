<script>
  import { tick, untrack } from 'svelte';
  import { saveCustomDeck } from '../../deck/deckService.js';
  import { t } from '../../i18n/index.js';
  import { getShortContinent } from '../../utils/geo.js';
  import { getCategoryColors } from '../../utils/palette.js';
  import { normalizeText } from '../../utils/text.js';

  let {
    ws,
    appState,
    onClose,
    onActivateDeck,
    onRenameActiveDeck,
    onShareDeck,
    onNotify,
  } = $props();

  let editingDeckId = $state(null);
  let deckName = $state('');
  let searchQuery = $state('');
  let onlySelected = $state(false);
  let selectedIds = $state(new Set());
  let collapsedCats = $state(new Set());

  let nameInputEl = $state(null);
  let searchInputEl = $state(null);
  let lastInitNonce = -1;

  let isOpen = $derived(ws.activeModal === 'deckBuilder');

  function setsEqual(setA, arrOrSetB) {
    const b = arrOrSetB instanceof Set ? arrOrSetB : new Set(arrOrSetB);
    if (setA.size !== b.size) return false;
    for (const id of setA) {
      if (!b.has(id)) return false;
    }
    return true;
  }

  $effect(() => {
    const open = isOpen;
    const nonce = ws.deckBuilderDraft.nonce;
    if (!open) {
      lastInitNonce = -1;
      return;
    }
    if (nonce === lastInitNonce) return;
    lastInitNonce = nonce;

    untrack(() => {
      const existingDeck = ws.deckBuilderDraft.existingDeck;
      collapsedCats = new Set();
      searchQuery = '';
      onlySelected = false;

      if (existingDeck && existingDeck.isCustom) {
        editingDeckId = existingDeck.isShared ? null : existingDeck.id;
        deckName = existingDeck.name || '';
        selectedIds = new Set(
          existingDeck.featureIds instanceof Set
            ? [...existingDeck.featureIds]
            : existingDeck.featureIds
        );
      } else {
        editingDeckId = null;
        deckName = '';
        selectedIds = new Set();
      }

      const canHover =
        typeof window === 'undefined' ||
        typeof window.matchMedia !== 'function' ||
        window.matchMedia('(hover: hover)').matches;
      if (canHover) {
        tick().then(() => nameInputEl?.focus());
      }
    });
  });

  let isFiltered = $derived(Boolean(searchQuery.trim()) || onlySelected);

  let visibleFeatures = $derived.by(() => {
    void ws.revision;
    if (!isOpen) return [];
    const q = normalizeText(searchQuery.trim());
    return appState.features.filter((f) => {
      if (onlySelected && !selectedIds.has(f.id)) return false;
      if (!q) return true;
      return (
        normalizeText(f.name).includes(q) ||
        normalizeText(f.continent).includes(q) ||
        normalizeText(f.note).includes(q)
      );
    });
  });

  let groupedChecklist = $derived.by(() => {
    void ws.revision;
    if (!isOpen) return [];
    const pack = appState.pack;
    const byCat = new Map();
    for (const f of visibleFeatures) {
      if (!byCat.has(f.cat)) byCat.set(f.cat, []);
      byCat.get(f.cat).push(f);
    }

    const groups = [];
    for (const cid of pack.categoryOrder) {
      const items = byCat.get(cid);
      if (!items || items.length === 0) continue;
      const cat = pack.categories[cid];
      const catColors = getCategoryColors(pack, cid, null, {
        colorblindMode: appState.colorblindMode,
        theme: appState.theme,
      });
      const checkedCount = items.filter((f) => selectedIds.has(f.id)).length;
      const allChecked = checkedCount === items.length;
      const indeterminate = checkedCount > 0 && checkedCount < items.length;
      const isCollapsed = collapsedCats.has(cid) && !isFiltered;

      groups.push({
        cid,
        label: cat.label,
        color: catColors.color,
        checkedCount,
        total: items.length,
        allChecked,
        indeterminate,
        isCollapsed,
        items: items.map((f) => ({
          id: f.id,
          name: f.name,
          shortCont:
            pack.continents.length > 1
              ? getShortContinent(f.continent)
              : pack.categories[f.cat]?.short || '',
          checked: selectedIds.has(f.id),
        })),
      });
    }
    return groups;
  });

  let totalFeaturesCount = $derived.by(() => {
    void ws.revision;
    return appState.features.length;
  });

  function toggleFeature(fid, checked) {
    const next = new Set(selectedIds);
    if (checked) next.add(fid);
    else next.delete(fid);
    selectedIds = next;
  }

  function toggleCategory(group, checked) {
    const next = new Set(selectedIds);
    for (const item of group.items) {
      if (checked) next.add(item.id);
      else next.delete(item.id);
    }
    selectedIds = next;
  }

  function toggleCollapse(cid) {
    const next = new Set(collapsedCats);
    if (next.has(cid)) next.delete(cid);
    else next.add(cid);
    collapsedCats = next;
  }

  function selectAllVisible() {
    const targets = isFiltered ? visibleFeatures : appState.features;
    const next = new Set(selectedIds);
    for (const f of targets) next.add(f.id);
    selectedIds = next;
  }

  function clearAllVisible() {
    const targets = isFiltered ? visibleFeatures : appState.features;
    const next = new Set(selectedIds);
    for (const f of targets) next.delete(f.id);
    selectedIds = next;
  }

  function handleSaveDraft() {
    if (selectedIds.size === 0) {
      onNotify?.('wrong', t('deck.needOneItem'), '');
      return;
    }

    const wasEditingActive =
      Boolean(editingDeckId) &&
      appState.activeDeck &&
      !appState.activeDeck.isShared &&
      appState.activeDeck.id === editingDeckId;
    const featuresUnchanged =
      wasEditingActive && setsEqual(appState.activeDeck.featureIds, selectedIds);

    const saved = saveCustomDeck(
      appState.pack.id,
      {
        id: editingDeckId,
        name: deckName,
        featureIds: [...selectedIds],
      },
      appState.pack
    );

    if (!saved) {
      onNotify?.('wrong', t('toast.storageErrorTitle'), t('toast.storageErrorSub'));
      return;
    }

    onClose?.();
    if (featuresUnchanged) {
      onRenameActiveDeck?.(saved);
    } else {
      onActivateDeck?.(saved, 'saved');
    }
  }

  function handleShareDraft() {
    if (selectedIds.size === 0) {
      onNotify?.('wrong', t('deck.needOneItem'), '');
      return;
    }
    onShareDeck?.({
      packId: appState.pack.id,
      name: deckName.trim() || t('deck.defaultName'),
      featureIds: [...selectedIds],
    });
  }
</script>

{#if isOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    id="deck-builder-modal"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    aria-labelledby="deck-modal-title"
    tabindex="-1"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose?.();
    }}
  >
    <div class="modal-card deck-modal-card">
      <div class="modal-header">
        <button
          id="btn-deck-close"
          type="button"
          class="modal-close-btn"
          aria-label={t('modal.close')}
          onclick={() => onClose?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-x"></use>
          </svg>
        </button>
        <h2 id="deck-modal-title" class="modal-title">
          {editingDeckId ? t('deck.modalTitleEdit') : t('deck.modalTitle')}
        </h2>
        <p class="modal-subtitle">{t('deck.modalSubtitle')}</p>
      </div>

      <div class="modal-body">
        <div class="deck-field">
          <label for="deck-name-input" class="section-label section-label--spaced">
            {t('deck.nameLabel')}
          </label>
          <input
            id="deck-name-input"
            bind:this={nameInputEl}
            type="text"
            maxlength="60"
            class="text-input"
            placeholder={t('deck.namePlaceholder')}
            bind:value={deckName}
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveDraft();
              }
            }}
          />
        </div>

        <div class="deck-toolbar">
          <div class="search-box deck-search-grow">
            <input
              id="deck-search-input"
              bind:this={searchInputEl}
              type="text"
              class="search-input"
              aria-label={t('deck.searchPlaceholder')}
              placeholder={t('deck.searchPlaceholder')}
              bind:value={searchQuery}
            />
            <svg class="search-icon ui-icon" aria-hidden="true" focusable="false">
              <use href="#icon-search"></use>
            </svg>
            {#if searchQuery.trim()}
              <button
                id="btn-deck-search-clear"
                type="button"
                class="search-clear-btn"
                aria-label={t('search.clear')}
                onclick={() => {
                  searchQuery = '';
                  searchInputEl?.focus();
                }}
              >
                <svg class="ui-icon" aria-hidden="true" focusable="false">
                  <use href="#icon-x"></use>
                </svg>
              </button>
            {/if}
          </div>

          <div class="deck-toolbar-actions">
            <span id="deck-selected-count" class="deck-selected-badge">
              {t('deck.selectedCount', { count: selectedIds.size, total: totalFeaturesCount })}
            </span>
            <label class="deck-only-selected">
              <input
                id="toggle-deck-only-selected"
                type="checkbox"
                class="toggle-checkbox"
                bind:checked={onlySelected}
              />
              <span>{t('deck.onlySelected')}</span>
            </label>
            <button
              id="btn-deck-select-all"
              type="button"
              class="btn btn--secondary btn--xs"
              onclick={selectAllVisible}
            >
              {isFiltered ? t('deck.selectVisible') : t('deck.selectAll')}
            </button>
            <button
              id="btn-deck-clear-all"
              type="button"
              class="btn btn--secondary btn--xs"
              onclick={clearAllVisible}
            >
              {isFiltered ? t('deck.clearVisible') : t('deck.clearAll')}
            </button>
          </div>
        </div>

        <div id="deck-checklist" class="deck-checklist">
          {#if groupedChecklist.length === 0}
            <div class="study-empty">{t('sidebar.studyEmpty')}</div>
          {:else}
            {#each groupedChecklist as group (group.cid)}
              <div class={['deck-group', group.isCollapsed && 'is-collapsed']}>
                <div class="deck-group-header">
                  <label class="deck-group-title">
                    <input
                      type="checkbox"
                      class="toggle-checkbox"
                      checked={group.allChecked}
                      {@attach (node) => {
                        node.indeterminate = group.indeterminate;
                      }}
                      onchange={(e) => toggleCategory(group, e.currentTarget.checked)}
                    />
                    <span class="cat-swatch" style:background={group.color}></span>
                    <span class="truncate">{group.label}</span>
                  </label>
                  <div class="deck-group-meta">
                    <span class="deck-group-count">{group.checkedCount} / {group.total}</span>
                    <button
                      type="button"
                      class="deck-collapse-btn"
                      aria-expanded={String(!group.isCollapsed)}
                      aria-label={group.label}
                      onclick={() => toggleCollapse(group.cid)}
                    >
                      <svg class="ui-icon" aria-hidden="true" focusable="false">
                        <use href="#icon-chevron-down"></use>
                      </svg>
                    </button>
                  </div>
                </div>
                <div class="deck-group-items">
                  {#each group.items as item (item.id)}
                    <label
                      class={['deck-check-item', item.checked && 'is-checked']}
                      title={item.name}
                    >
                      <input
                        type="checkbox"
                        class="toggle-checkbox"
                        checked={item.checked}
                        onchange={(e) => toggleFeature(item.id, e.currentTarget.checked)}
                      />
                      <span class="deck-check-name truncate">{item.name}</span>
                      <span class="deck-check-continent">{item.shortCont}</span>
                    </label>
                  {/each}
                </div>
              </div>
            {/each}
          {/if}
        </div>
      </div>

      <div class="modal-footer">
        <button
          id="btn-deck-cancel"
          type="button"
          class="btn btn--secondary"
          onclick={() => onClose?.()}
        >
          {t('deck.cancelBtn')}
        </button>
        <button
          id="btn-deck-share-draft"
          type="button"
          class="btn btn--hint"
          onclick={handleShareDraft}
        >
          {t('deck.shareBtn')}
        </button>
        <button
          id="btn-deck-save"
          type="button"
          class="btn btn--primary"
          onclick={handleSaveDraft}
        >
          {t('deck.saveBtn')}
        </button>
      </div>
    </div>
  </div>
{/if}
