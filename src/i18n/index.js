import { hu } from './hu.js';

const LOCALES = { hu };
let currentLocale = 'hu';

export function getLocale() {
  return currentLocale;
}

export function setLocale(code) {
  if (LOCALES[code]) {
    currentLocale = code;
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = code;
    }
    return true;
  }
  return false;
}

export function t(key, params = {}) {
  const dict = LOCALES[currentLocale] || LOCALES.hu;
  let template = dict[key];
  if (typeof template !== 'string') {
    template = LOCALES.hu[key] ?? key;
  }
  return template.replace(/\{(\w+)\}/g, (_match, name) =>
    params[name] !== undefined && params[name] !== null ? String(params[name]) : `{${name}}`
  );
}

export function applyI18nToDom(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;

  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });

  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key));
  });

  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key));
  });

  root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria-label');
    if (key) el.setAttribute('aria-label', t(key));
  });
}
