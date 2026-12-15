import { t } from '../i18n/index.js';
import { getFeaturesForContinent, getFilteredFeatures } from '../state/store.js';
import { escapeHtml, normalizeText } from '../utils/text.js';

export function createSidebar({ dom, state, onFilterChange, onStudySelect }) {
  function updateAriaExpanded() {
    const isDesktop = window.innerWidth >= 640;
    const expanded = isDesktop
      ? !dom.sidebar.classList.contains('is-collapsed')
      : dom.sidebar.classList.contains('is-open');
    dom.btnToggleSidebar.setAttribute('aria-expanded', String(expanded));
  }

  function closeMobileSidebar() {
    if (window.innerWidth < 640) {
      dom.sidebar.classList.remove('is-open');
      dom.sidebarBackdrop.classList.add('is-hidden');
      updateAriaExpanded();
    }
  }

  function syncResponsiveState() {
    if (window.innerWidth >= 640) {
      dom.sidebar.classList.remove('is-open');
      dom.sidebarBackdrop.classList.add('is-hidden');
    } else if (!dom.sidebar.classList.contains('is-open')) {
      dom.sidebarBackdrop.classList.add('is-hidden');
    }
    updateAriaExpanded();
  }

  function toggleSidebar() {
    if (window.innerWidth < 640) {
      const opening = !dom.sidebar.classList.contains('is-open');
      dom.sidebar.classList.toggle('is-open', opening);
      dom.sidebarBackdrop.classList.toggle('is-hidden', !opening);
    } else {
      dom.sidebar.classList.toggle('is-collapsed');
    }
    updateAriaExpanded();
  }

  function renderPackSelector(packs, activePackId) {
    dom.packSelect.innerHTML = packs
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}"${p.id === activePackId ? ' selected' : ''}>${escapeHtml(p.title)} (${p.features.length})</option>`
      )
      .join('');
    dom.packSelect.value = activePackId;
  }

  function renderContinentOptions() {
    const pack = state.pack;
    const options = [
      `<option value="all">${escapeHtml(t('sidebar.allContinents'))}</option>`,
      ...pack.continents.map(
        (c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
      ),
    ];
    dom.continentSelect.innerHTML = options.join('');
    dom.continentSelect.value = pack.continents.includes(state.selectedContinent)
      ? state.selectedContinent
      : 'all';
  }

  function renderCategoryPills() {
    const pack = state.pack;
    const scopedFeatures = getFeaturesForContinent(state);
    const pills = [
      {
        id: 'all',
        label: t('sidebar.allItems', { count: scopedFeatures.length }),
        color: '#0284c7',
        count: scopedFeatures.length,
      },
      ...pack.categoryOrder.map((cid) => {
        const cat = pack.categories[cid];
        const count = scopedFeatures.filter((f) => f.cat === cid).length;
        return {
          id: cid,
          label: cat.label,
          color: cat.color,
          count,
        };
      }),
    ];

    dom.categoryPills.innerHTML = pills
      .map((p) => {
        const active = state.selectedCat === p.id;
        const empty = p.count === 0;
        const classes = `cat-pill${active ? ' is-active' : ''}${empty ? ' is-empty' : ''}`;
        return `
          <button type="button" data-cat="${escapeHtml(p.id)}" class="${classes}">
            <span class="cat-pill-label">
              <span class="cat-swatch" style="background:${p.color}"></span>
              <span class="truncate">${escapeHtml(p.label)}</span>
            </span>
            <span class="cat-pill-count">${p.count}</span>
          </button>
        `;
      })
      .join('');

    dom.categoryPills.querySelectorAll('button[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedCat = btn.dataset.cat;
        state.selectedSubcat = 'all';
        renderCategoryPills();
        renderSubcategoryPills();
        onFilterChange();
      });
    });
  }

  function renderSubcategoryPills() {
    const pack = state.pack;
    const childSubcats = Object.values(pack.subcategories || {}).filter(
      (sub) => sub.parentCat === state.selectedCat
    );

    if (childSubcats.length === 0) {
      dom.subcategoryPills.classList.add('is-hidden');
      dom.subcategoryPills.innerHTML = '';
      return;
    }

    const scopedFeatures = getFeaturesForContinent(state);
    const allInCatCount = scopedFeatures.filter((f) => f.cat === state.selectedCat).length;
    const allLabel =
      state.selectedCat === 'rog'
        ? t('sidebar.allCatRog', { count: allInCatCount })
        : state.selectedCat === 'lanc'
          ? t('sidebar.allCatLanc', { count: allInCatCount })
          : t('sidebar.allCatGeneric', { count: allInCatCount });

    const subOptions = [
      { id: 'all', label: allLabel, count: allInCatCount },
      ...childSubcats.map((sub) => {
        const count = scopedFeatures.filter((f) => f.subcat === sub.id).length;
        return { id: sub.id, label: `${sub.shortLabel} (${count})`, count };
      }),
    ];

    dom.subcategoryPills.classList.remove('is-hidden');
    dom.subcategoryPills.innerHTML = subOptions
      .map((opt) => {
        const active = state.selectedSubcat === opt.id;
        const empty = opt.count === 0;
        const classes = `subcat-pill${active ? ' is-active' : ''}${empty ? ' is-empty' : ''}`;
        return `
          <button type="button" data-subcat="${escapeHtml(opt.id)}" class="${classes}">
            ${escapeHtml(opt.label)}
          </button>
        `;
      })
      .join('');

    dom.subcategoryPills.querySelectorAll('button[data-subcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedSubcat = btn.dataset.subcat;
        renderSubcategoryPills();
        onFilterChange();
      });
    });
  }

  function updateStudyList() {
    const pack = state.pack;
    const q = normalizeText((dom.studySearchInput.value || '').trim());
    const items = getFilteredFeatures(state).filter((f) => {
      if (!q) return true;
      return (
        normalizeText(f.name).includes(q) ||
        normalizeText(f.note).includes(q) ||
        normalizeText(f.continent).includes(q)
      );
    });
    dom.studyListCount.textContent = items.length;

    let html = '';
    pack.categoryOrder.forEach((cid) => {
      const group = items.filter((f) => f.cat === cid);
      if (group.length === 0) return;

      html += `<div class="study-group-heading">${escapeHtml(pack.categories[cid].label)} (${group.length})</div>`;
      html += group
        .map((f) => {
          const sel = state.selectedStudyId === f.id;
          const dotColor =
            f.subcat && pack.subcategories?.[f.subcat]?.color
              ? pack.subcategories[f.subcat].color
              : pack.categories[f.cat].color;

          return `
            <button type="button" data-study-id="${escapeHtml(f.id)}" class="study-item-btn${sel ? ' is-selected' : ''}">
              <span class="study-item-main">
                <span class="study-item-dot" style="background:${dotColor}"></span>
                <span class="truncate">${escapeHtml(f.name)}</span>
              </span>
              <span class="study-item-continent">${escapeHtml(f.continent.split(' ')[0])}</span>
            </button>
          `;
        })
        .join('');
    });

    dom.studyItemsList.innerHTML =
      html || `<div class="study-empty">${escapeHtml(t('sidebar.studyEmpty'))}</div>`;

    dom.studyItemsList.querySelectorAll('button[data-study-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const feat = state.features.find((item) => item.id === btn.dataset.studyId);
        if (!feat) return;
        onStudySelect(feat);
        closeMobileSidebar();
      });
    });
  }

  return {
    toggleSidebar,
    closeMobileSidebar,
    syncResponsiveState,
    renderPackSelector,
    renderContinentOptions,
    renderCategoryPills,
    renderSubcategoryPills,
    updateStudyList,
  };
}
