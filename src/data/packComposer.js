const ROMAN_PREFIX_RE = /^[IVXLCDM]+\.\s+/;

function stripRomanPrefix(text) {
  if (typeof text !== 'string') return '';
  return text.replace(ROMAN_PREFIX_RE, '').trim();
}

/**
 * Composes multiple geography/topic packs into a single non-duplicating combined pack.
 * Source features are shallow-cloned with `sourcePackId` so sampling and summaries can
 * report per-topic breakdowns while reusing identical geometry coordinates.
 */
export function composeCombinedPack(meta, sourcePacks, { layerOrder = null } = {}) {
  if (!Array.isArray(sourcePacks) || sourcePacks.length === 0) {
    throw new Error('composeCombinedPack requires at least one source pack');
  }

  const isMulti = sourcePacks.length > 1;
  const categories = {};
  const subcategories = {};
  const categoryOrder = [];
  const continents = [];
  const continentSet = new Set();
  const features = [];
  const seenFeatureIds = new Set();

  for (const srcPack of sourcePacks) {
    const srcCatOrder = Array.isArray(srcPack.categoryOrder)
      ? srcPack.categoryOrder
      : Object.keys(srcPack.categories || {});

    for (const catId of srcCatOrder) {
      const cat = srcPack.categories?.[catId];
      if (!cat) continue;
      if (!categories[catId]) {
        const nextCat = { ...cat };
        if (isMulti) {
          if (typeof nextCat.label === 'string') {
            nextCat.label = stripRomanPrefix(nextCat.label);
          }
          if (typeof nextCat.short === 'string') {
            nextCat.short = stripRomanPrefix(nextCat.short);
          }
        }
        categories[catId] = nextCat;
        categoryOrder.push(catId);
      }
    }

    for (const [subId, sub] of Object.entries(srcPack.subcategories || {})) {
      if (!subcategories[subId]) {
        subcategories[subId] = { ...sub };
      }
    }

    for (const cont of srcPack.continents || []) {
      if (!continentSet.has(cont)) {
        continentSet.add(cont);
        continents.push(cont);
      }
    }

    for (const f of srcPack.features || []) {
      if (seenFeatureIds.has(f.id)) {
        throw new Error(`Duplicate feature id "${f.id}" while composing pack "${meta?.id || 'combined'}"`);
      }
      seenFeatureIds.add(f.id);
      features.push({ ...f, sourcePackId: srcPack.id });
    }
  }

  const resolvedLayerOrder = Array.isArray(layerOrder) && layerOrder.length > 0
    ? layerOrder.filter((catId) => Boolean(categories[catId]))
    : [
        ...categoryOrder.filter((cid) => categories[cid].geometry === 'polygon'),
        ...categoryOrder.filter((cid) => categories[cid].geometry === 'line'),
        ...categoryOrder.filter((cid) => categories[cid].geometry === 'point'),
      ];

  return {
    ...meta,
    isCombined: true,
    sourcePackIds: sourcePacks.map((p) => p.id),
    sourcePacks: sourcePacks.map((p) => ({ id: p.id, title: p.title })),
    regionViews: meta.regionViews || sourcePacks[0].regionViews,
    categories,
    subcategories,
    categoryOrder,
    layerOrder: resolvedLayerOrder,
    continents,
    features,
  };
}
