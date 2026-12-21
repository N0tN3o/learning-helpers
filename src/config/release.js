/* global __RELEASE_CHANNEL__, __RELEASE_FEATURES__, __ENABLED_PACK_IDS__ */

export const RELEASE_CHANNEL =
  typeof __RELEASE_CHANNEL__ !== 'undefined' ? __RELEASE_CHANNEL__ : 'prod';

export const FEATURES =
  typeof __RELEASE_FEATURES__ !== 'undefined' ? __RELEASE_FEATURES__ : {};

export const ENABLED_PACK_IDS = new Set(
  typeof __ENABLED_PACK_IDS__ !== 'undefined' && Array.isArray(__ENABLED_PACK_IDS__)
    ? __ENABLED_PACK_IDS__
    : []
);

export function isFeatureEnabled(key) {
  return Boolean(FEATURES[key]);
}

export function isPackEnabled(packId) {
  if (ENABLED_PACK_IDS.size === 0) return true;
  return ENABLED_PACK_IDS.has(packId);
}
