export const ICON_IDS = new Set([
  'menu',
  'globe',
  'timer',
  'flame',
  'moon',
  'sun',
  'eye',
  'keyboard',
  'crosshair',
  'lightbulb',
  'lock',
  'search',
  'refresh',
  'x',
  'check-circle',
  'x-circle',
  'info',
  'award',
  'trophy',
  'clipboard',
  'book',
  'edit',
  'share',
  'trash',
  'chevron-down',
  'corner-up-left',
  'skip-forward',
]);

export function iconSvg(name, extraClass = '') {
  const safeName = ICON_IDS.has(name) ? name : 'info';
  const cls = extraClass ? `ui-icon ${extraClass}` : 'ui-icon';
  return `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#icon-${safeName}"></use></svg>`;
}

export function setIcon(el, name, extraClass = '') {
  if (!el) return;
  el.innerHTML = iconSvg(name, extraClass);
}
