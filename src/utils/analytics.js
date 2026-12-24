export const DEFAULT_POSTHOG_HOST = 'https://eu.i.posthog.com';
export const MAX_ANALYTICS_FEATURE_IDS = 20;

const MAX_QUEUED_EVENTS = 30;

export function getDeckSource(activeDeck) {
  if (!activeDeck) return 'preset';
  return activeDeck.isShared ? 'shared_deck' : 'custom_deck';
}

export function capFeatureIds(ids, limit = MAX_ANALYTICS_FEATURE_IDS) {
  if (!ids) return [];
  const out = [];
  for (const id of ids) {
    if (typeof id === 'string' && id) {
      out.push(id);
      if (out.length >= limit) break;
    }
  }
  return out;
}

function defaultLoader() {
  return import('posthog-js').then((mod) => mod.default || mod);
}

function defaultScheduleInit(fn) {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => fn(), { timeout: 2500 });
    return;
  }
  setTimeout(fn, 1200);
}

function defaultGetLocation() {
  return typeof window !== 'undefined' ? window.location : null;
}

/**
 * Builds a clean, allow-listed virtual URL for hash routes without exposing
 * query strings or shareable `#deck=...` payloads.
 */
export function sanitizeVirtualUrl(route = {}, loc = null) {
  const view = route?.view || 'landing';
  let virtualHash = '#/';

  if (view === 'profile') {
    virtualHash = '#/profile';
  } else if (view === 'subject') {
    virtualHash = `#/${route.subjectId || 'geography'}`;
  } else if (view === 'track') {
    virtualHash = route.trackId
      ? `#/track/${route.trackId}`
      : `#/${route.subjectId || 'geography'}`;
  } else if (view === 'workspace') {
    virtualHash = `#/${route.subjectId || 'geography'}/${route.packId || 'default'}`;
  }

  if (loc && typeof loc.origin === 'string' && loc.origin && loc.origin !== 'null') {
    const pathname = typeof loc.pathname === 'string' && loc.pathname ? loc.pathname : '/';
    return `${loc.origin}${pathname}${virtualHash}`;
  }
  return virtualHash;
}

function cleanEventProps(props, releaseChannel) {
  const out = { release_channel: releaseChannel };
  if (props && typeof props === 'object') {
    for (const [key, val] of Object.entries(props)) {
      if (val !== undefined) {
        out[key] = val;
      }
    }
  }
  return out;
}

export function createAnalyticsClient({
  apiKey = '',
  apiHost = DEFAULT_POSTHOG_HOST,
  releaseChannel = 'dev',
  loader = defaultLoader,
  scheduleInit = defaultScheduleInit,
  getLocation = defaultGetLocation,
} = {}) {
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  const trimmedHost =
    (typeof apiHost === 'string' ? apiHost.trim() : '') || DEFAULT_POSTHOG_HOST;

  let enabled = true;
  let client = null;
  let loading = false;
  let scheduled = false;
  let lastPageviewUrl = null;
  const queue = [];

  function safeCapture(name, payload) {
    if (!client || typeof client.capture !== 'function' || !enabled) return;
    try {
      client.capture(name, payload);
    } catch {
      // Ignore network/adblocker/runtime failures silently.
    }
  }

  function startLoad() {
    if (!trimmedKey || !enabled || client || loading) {
      return Promise.resolve(Boolean(client));
    }
    loading = true;
    return Promise.resolve()
      .then(() => loader())
      .then((ph) => {
        if (!ph || typeof ph.init !== 'function' || !enabled) {
          return false;
        }
        ph.init(trimmedKey, {
          api_host: trimmedHost,
          cookieless_mode: 'always',
          person_profiles: 'never',
          autocapture: false,
          capture_pageview: false,
          capture_pageleave: true,
          disable_session_recording: true,
          enable_heatmaps: false,
          capture_performance: { web_vitals: true },
        });
        client = ph;
        const pending = queue.splice(0, queue.length);
        for (const item of pending) {
          if (!enabled) break;
          safeCapture(item.name, item.payload);
        }
        return true;
      })
      .catch(() => false)
      .finally(() => {
        loading = false;
      });
  }

  function init({ enabled: initialEnabled = true } = {}) {
    enabled = Boolean(initialEnabled);
    if (!trimmedKey || !enabled || client || loading || scheduled) return;
    scheduled = true;
    scheduleInit(() => {
      scheduled = false;
      if (enabled) {
        startLoad();
      }
    });
  }

  function setEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
    if (!enabled) {
      queue.length = 0;
      lastPageviewUrl = null;
      return;
    }
    if (trimmedKey && !client && !loading) {
      startLoad();
    }
  }

  function trackEvent(name, props = {}) {
    if (!trimmedKey || !enabled || typeof name !== 'string' || !name) return;
    const payload = cleanEventProps(props, releaseChannel);
    if (client) {
      safeCapture(name, payload);
    } else if (queue.length < MAX_QUEUED_EVENTS) {
      queue.push({ name, payload });
    }
  }

  function trackPageview({ view = 'landing', subjectId = null, packId = null, trackId = null } = {}) {
    if (!trimmedKey || !enabled) return;
    const url = sanitizeVirtualUrl({ view, subjectId, packId, trackId }, getLocation());
    if (url === lastPageviewUrl) return;
    lastPageviewUrl = url;
    trackEvent('$pageview', {
      $current_url: url,
      view,
      subject_id: subjectId,
      pack_id: packId,
      track_id: trackId,
    });
  }

  return {
    init,
    setEnabled,
    isEnabled: () => Boolean(trimmedKey) && enabled,
    isConfigured: () => Boolean(trimmedKey),
    trackEvent,
    trackPageview,
  };
}

const envKey = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_POSTHOG_KEY : '';
const envHost = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_POSTHOG_HOST : '';
const channel = typeof __RELEASE_CHANNEL__ !== 'undefined' ? __RELEASE_CHANNEL__ : 'dev';

export const analytics = createAnalyticsClient({
  apiKey: envKey || '',
  apiHost: envHost || DEFAULT_POSTHOG_HOST,
  releaseChannel: channel,
});
