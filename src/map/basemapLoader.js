const BASEMAP_LOADERS = {
  'hungary-10m': () => import('../data/basemaps/hungary-10m.json'),
  'europe-10m': () => import('../data/basemaps/europe-10m.json'),
};

const basemapCache = new Map();

export function hasRegionalBasemap(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(BASEMAP_LOADERS, id);
}

export function isRegionalBasemapCached(id) {
  return basemapCache.has(id);
}

export function loadRegionalBasemap(id) {
  if (!hasRegionalBasemap(id)) {
    return Promise.resolve(null);
  }
  if (basemapCache.has(id)) {
    return basemapCache.get(id);
  }
  const promise = BASEMAP_LOADERS[id]()
    .then((mod) => mod?.default || mod)
    .catch((err) => {
      basemapCache.delete(id);
      console.warn(`Failed to load regional basemap "${id}":`, err);
      return null;
    });
  basemapCache.set(id, promise);
  return promise;
}
