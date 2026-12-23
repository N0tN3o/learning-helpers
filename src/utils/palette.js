// WCAG-verified 4-mode cartographic & status palettes:
// Light Standard, Light Colorblind (Okabe–Ito), Dark Standard, Dark Colorblind (Okabe–Ito)
// Every category stroke achieves >= 4.5:1 against its landmass, and quiz status colors stay distinct.

const LIGHT_STD_CATS = {
  vulkan: { color: '#c23252', stroke: '#881337' },
  osfold: { color: '#7e5ea6', stroke: '#573b7d' },
  rog: { color: '#b86535', stroke: '#7c3e18' },
  lanc: { color: '#2e7da3', stroke: '#1c5675' },
  siksag: { color: '#d4ab35', stroke: '#8c6910' },
  folyo: { color: '#0369a1', stroke: '#075985' },
  to: { color: '#0f766e', stroke: '#115e59' },
  tenger: { color: '#2563eb', stroke: '#1d4ed8' },
  szoros: { color: '#b45309', stroke: '#78350f' },
  'nyugat-eu': { color: '#2563eb', stroke: '#1d4ed8' },
  'kozep-eu': { color: '#d4ab35', stroke: '#8c6910' },
  'eszak-eu': { color: '#2e7da3', stroke: '#1c5675' },
  'del-eu': { color: '#b86535', stroke: '#7c3e18' },
  'kelet-eu': { color: '#7e5ea6', stroke: '#573b7d' },
  dombsag: { color: '#7e5ea6', stroke: '#573b7d' },
  hegyseg: { color: '#b86535', stroke: '#7c3e18' },
  'to-hu': { color: '#2563eb', stroke: '#1d4ed8' },
  'kozep-mo': { color: '#d4ab35', stroke: '#8c6910' },
  dunantul: { color: '#2563eb', stroke: '#1d4ed8' },
  'eszak-mo': { color: '#b86535', stroke: '#7c3e18' },
  alfold: { color: '#7e5ea6', stroke: '#573b7d' },
  europa: { color: '#d4ab35', stroke: '#8c6910' },
  azsia: { color: '#b86535', stroke: '#7c3e18' },
  afrika: { color: '#7e5ea6', stroke: '#573b7d' },
  'eszak-amerika': { color: '#2563eb', stroke: '#1d4ed8' },
  'del-amerika': { color: '#c23252', stroke: '#881337' },
  oceania: { color: '#0284c7', stroke: '#075985' },
};

const LIGHT_STD_SUBCATS = {
  kaledoniai: { color: '#a35529', stroke: '#6e3414' },
  variszkuszi: { color: '#c47240', stroke: '#7c3e18' },
  eurazsiai: { color: '#256f96', stroke: '#184d69' },
  pacifikus: { color: '#1f8a9c', stroke: '#145b69' },
};

const LIGHT_CB_CATS = {
  vulkan: { color: '#d55e00', stroke: '#8f3d00' },
  osfold: { color: '#b55d90', stroke: '#7a2e5c' },
  rog: { color: '#d98a00', stroke: '#804e00' },
  lanc: { color: '#0072b2', stroke: '#004b75' },
  siksag: { color: '#a6961e', stroke: '#6b6008' },
  folyo: { color: '#0072b2', stroke: '#004b75' },
  to: { color: '#1b85c2', stroke: '#004b75' },
  tenger: { color: '#005b96', stroke: '#00385e' },
  szoros: { color: '#d55e00', stroke: '#8f3d00' },
  'nyugat-eu': { color: '#005b96', stroke: '#00385e' },
  'kozep-eu': { color: '#a6961e', stroke: '#6b6008' },
  'eszak-eu': { color: '#0072b2', stroke: '#004b75' },
  'del-eu': { color: '#d98a00', stroke: '#804e00' },
  'kelet-eu': { color: '#b55d90', stroke: '#7a2e5c' },
  dombsag: { color: '#b55d90', stroke: '#7a2e5c' },
  hegyseg: { color: '#d98a00', stroke: '#804e00' },
  'to-hu': { color: '#005b96', stroke: '#00385e' },
  'kozep-mo': { color: '#a6961e', stroke: '#6b6008' },
  dunantul: { color: '#005b96', stroke: '#00385e' },
  'eszak-mo': { color: '#d98a00', stroke: '#804e00' },
  alfold: { color: '#b55d90', stroke: '#7a2e5c' },
  europa: { color: '#a6961e', stroke: '#6b6008' },
  azsia: { color: '#d98a00', stroke: '#804e00' },
  afrika: { color: '#b55d90', stroke: '#7a2e5c' },
  'eszak-amerika': { color: '#005b96', stroke: '#00385e' },
  'del-amerika': { color: '#d55e00', stroke: '#8f3d00' },
  oceania: { color: '#0072b2', stroke: '#004b75' },
};

const LIGHT_CB_SUBCATS = {
  kaledoniai: { color: '#b87000', stroke: '#734400' },
  variszkuszi: { color: '#e09300', stroke: '#804e00' },
  eurazsiai: { color: '#0072b2', stroke: '#004b75' },
  pacifikus: { color: '#1b85c2', stroke: '#004b75' },
};

const DARK_STD_CATS = {
  vulkan: { color: '#fb7185', stroke: '#fda4af' },
  osfold: { color: '#c084fc', stroke: '#d8b4fe' },
  rog: { color: '#fb923c', stroke: '#fdba74' },
  lanc: { color: '#38bdf8', stroke: '#7dd3fc' },
  siksag: { color: '#facc15', stroke: '#fde047' },
  folyo: { color: '#38bdf8', stroke: '#7dd3fc' },
  to: { color: '#2dd4bf', stroke: '#5eead4' },
  tenger: { color: '#60a5fa', stroke: '#93c5fd' },
  szoros: { color: '#fbbf24', stroke: '#fde68a' },
  'nyugat-eu': { color: '#60a5fa', stroke: '#93c5fd' },
  'kozep-eu': { color: '#facc15', stroke: '#fde047' },
  'eszak-eu': { color: '#38bdf8', stroke: '#7dd3fc' },
  'del-eu': { color: '#fb923c', stroke: '#fdba74' },
  'kelet-eu': { color: '#c084fc', stroke: '#d8b4fe' },
  dombsag: { color: '#c084fc', stroke: '#d8b4fe' },
  hegyseg: { color: '#fb923c', stroke: '#fdba74' },
  'to-hu': { color: '#60a5fa', stroke: '#93c5fd' },
  'kozep-mo': { color: '#facc15', stroke: '#fde047' },
  dunantul: { color: '#60a5fa', stroke: '#93c5fd' },
  'eszak-mo': { color: '#fb923c', stroke: '#fdba74' },
  alfold: { color: '#c084fc', stroke: '#d8b4fe' },
  europa: { color: '#facc15', stroke: '#fde047' },
  azsia: { color: '#fb923c', stroke: '#fdba74' },
  afrika: { color: '#c084fc', stroke: '#d8b4fe' },
  'eszak-amerika': { color: '#60a5fa', stroke: '#93c5fd' },
  'del-amerika': { color: '#fb7185', stroke: '#fda4af' },
  oceania: { color: '#38bdf8', stroke: '#7dd3fc' },
};

const DARK_STD_SUBCATS = {
  kaledoniai: { color: '#f59e0b', stroke: '#fcd34d' },
  variszkuszi: { color: '#fb923c', stroke: '#fdba74' },
  eurazsiai: { color: '#38bdf8', stroke: '#7dd3fc' },
  pacifikus: { color: '#2dd4bf', stroke: '#5eead4' },
};

const DARK_CB_CATS = {
  vulkan: { color: '#ff7a33', stroke: '#ffb085' },
  osfold: { color: '#f0a3cf', stroke: '#f5c2e0' },
  rog: { color: '#ffb733', stroke: '#ffd680' },
  lanc: { color: '#56b4e9', stroke: '#93d5fa' },
  siksag: { color: '#d9d45b', stroke: '#ece88a' },
  folyo: { color: '#56b4e9', stroke: '#93d5fa' },
  to: { color: '#93d5fa', stroke: '#bae6fd' },
  tenger: { color: '#38bdf8', stroke: '#7dd3fc' },
  szoros: { color: '#ff7a33', stroke: '#ffb085' },
  'nyugat-eu': { color: '#38bdf8', stroke: '#7dd3fc' },
  'kozep-eu': { color: '#d9d45b', stroke: '#ece88a' },
  'eszak-eu': { color: '#56b4e9', stroke: '#93d5fa' },
  'del-eu': { color: '#ffb733', stroke: '#ffd680' },
  'kelet-eu': { color: '#f0a3cf', stroke: '#f5c2e0' },
  dombsag: { color: '#f0a3cf', stroke: '#f5c2e0' },
  hegyseg: { color: '#ffb733', stroke: '#ffd680' },
  'to-hu': { color: '#38bdf8', stroke: '#7dd3fc' },
  'kozep-mo': { color: '#d9d45b', stroke: '#ece88a' },
  dunantul: { color: '#38bdf8', stroke: '#7dd3fc' },
  'eszak-mo': { color: '#ffb733', stroke: '#ffd680' },
  alfold: { color: '#f0a3cf', stroke: '#f5c2e0' },
  europa: { color: '#d9d45b', stroke: '#ece88a' },
  azsia: { color: '#ffb733', stroke: '#ffd680' },
  afrika: { color: '#f0a3cf', stroke: '#f5c2e0' },
  'eszak-amerika': { color: '#38bdf8', stroke: '#7dd3fc' },
  'del-amerika': { color: '#ff7a33', stroke: '#ffb085' },
  oceania: { color: '#56b4e9', stroke: '#93d5fa' },
};

const DARK_CB_SUBCATS = {
  kaledoniai: { color: '#f5a623', stroke: '#fcd38d' },
  variszkuszi: { color: '#ffc04d', stroke: '#ffd680' },
  eurazsiai: { color: '#56b4e9', stroke: '#93d5fa' },
  pacifikus: { color: '#7dd3fc', stroke: '#bae6fd' },
};

function normalizePaletteOpts(opts) {
  if (typeof opts === 'boolean') {
    return { colorblindMode: opts, theme: 'light' };
  }
  return {
    colorblindMode: Boolean(opts?.colorblindMode),
    theme: opts?.theme === 'dark' ? 'dark' : 'light',
  };
}

export function getCategoryColors(pack, catId, subcatId = null, opts = {}) {
  const { colorblindMode, theme } = normalizePaletteOpts(opts);
  const isDark = theme === 'dark';

  const catTable = isDark
    ? colorblindMode
      ? DARK_CB_CATS
      : DARK_STD_CATS
    : colorblindMode
      ? LIGHT_CB_CATS
      : LIGHT_STD_CATS;

  const subTable = isDark
    ? colorblindMode
      ? DARK_CB_SUBCATS
      : DARK_STD_SUBCATS
    : colorblindMode
      ? LIGHT_CB_SUBCATS
      : LIGHT_STD_SUBCATS;

  if (subcatId && subTable[subcatId]) {
    return subTable[subcatId];
  }
  if (catTable[catId]) {
    return catTable[catId];
  }

  const cat = pack?.categories?.[catId];
  const sub = subcatId ? pack?.subcategories?.[subcatId] : null;
  return {
    color: sub?.color || cat?.color || (isDark ? '#38bdf8' : '#0284c7'),
    stroke: cat?.stroke || (isDark ? '#cbd5e1' : '#1e293b'),
  };
}

export function getStatusColors(opts = {}) {
  const { colorblindMode, theme } = normalizePaletteOpts(opts);
  const isDark = theme === 'dark';

  if (isDark && colorblindMode) {
    return {
      foundFill: '#2dd4a8',
      foundStroke: '#5eead4',
      missedFill: '#ff5c77',
      missedStroke: '#ff99aa',
      reverseFill: '#fff066',
      reverseStroke: '#ffffff',
    };
  }
  if (isDark) {
    return {
      foundFill: '#34d399',
      foundStroke: '#6ee7b7',
      missedFill: '#fb7185',
      missedStroke: '#fda4af',
      reverseFill: '#fbbf24',
      reverseStroke: '#fef08a',
    };
  }
  if (colorblindMode) {
    return {
      foundFill: '#009e73',
      foundStroke: '#005c43',
      missedFill: '#a81326',
      missedStroke: '#6b0816',
      reverseFill: '#f0e442',
      reverseStroke: '#111827',
    };
  }
  return {
    foundFill: '#2f9e66',
    foundStroke: '#146c43',
    missedFill: '#e11d48',
    missedStroke: '#9f1239',
    reverseFill: '#f59e0b',
    reverseStroke: '#92400e',
  };
}
