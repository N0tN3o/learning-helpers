// Okabe–Ito colorblind-safe categorical & status palette
// Categories stay strictly distinct from quiz status colors (found / missed / reverse-target)
const COLORBLIND_CATS = {
  vulkan: { color: '#d55e00', stroke: '#8f3d00' },
  osfold: { color: '#cc79a7', stroke: '#8c3f6b' },
  rog: { color: '#e69f00', stroke: '#996700' },
  lanc: { color: '#0072b2', stroke: '#004b75' },
  siksag: { color: '#d4c43b', stroke: '#8a7d10' },
  folyo: { color: '#0072b2', stroke: '#004b75' },
  to: { color: '#56b4e9', stroke: '#1b6d9c' },
};

const COLORBLIND_SUBCATS = {
  kaledoniai: { color: '#c98800', stroke: '#7a5200' },
  variszkuszi: { color: '#e69f00', stroke: '#996700' },
  eurazsiai: { color: '#0072b2', stroke: '#004b75' },
  pacifikus: { color: '#56b4e9', stroke: '#1b6d9c' },
};

export function getCategoryColors(pack, catId, subcatId = null, colorblindMode = false) {
  const cat = pack?.categories?.[catId];
  const sub = subcatId ? pack?.subcategories?.[subcatId] : null;

  if (colorblindMode) {
    if (subcatId && COLORBLIND_SUBCATS[subcatId]) {
      return COLORBLIND_SUBCATS[subcatId];
    }
    if (COLORBLIND_CATS[catId]) {
      return COLORBLIND_CATS[catId];
    }
  }

  return {
    color: sub?.color || cat?.color || '#0284c7',
    stroke: cat?.stroke || '#1e293b',
  };
}

export function getStatusColors(colorblindMode = false) {
  if (colorblindMode) {
    return {
      foundFill: '#009e73',
      foundStroke: '#00664a',
      missedFill: '#b2182b',
      missedStroke: '#67001f',
      reverseFill: '#f0e442',
      reverseStroke: '#111827',
    };
  }
  return {
    foundFill: '#2f9e66',
    foundStroke: '#1e784b',
    missedFill: '#f43f5e',
    missedStroke: '#be123c',
    reverseFill: '#f59e0b',
    reverseStroke: '#b45309',
  };
}
