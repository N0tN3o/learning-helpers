export const DEFAULT_POSTHOG_HOST = 'https://eu.i.posthog.com';
export const MAX_ANALYTICS_FEATURE_IDS = 20;

const MAX_QUEUED_EVENTS = 30;
const MAX_ERRORS_PER_SESSION = 5;
const ALLOWED_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'];
const MAX_UTM_LEN = 64;

export const FORBIDDEN_ANALYTICS_KEYS = Object.freeze([
  'email',
  'user_email',
  'username',
  'user_name',
  'deck_name',
  'custom_deck_name',
  'typed_answer',
  'raw_answer',
  'raw_input',
  'raw_hash',
  'deck_token',
  'distinct_id',
  'user_id',
  'ip',
  'ip_address',
]);
const FORBIDDEN_KEY_SET = new Set(FORBIDDEN_ANALYTICS_KEYS);

function sanitizePropValue(val) {
  if (typeof val === 'string') {
    return val.replace(/#deck=(?!\[redacted\])[^\s&)]+/gi, '#deck=[redacted]');
  }
  return val;
}

export function getDeckSource(activeDeck) {
  if (!activeDeck) return 'preset';
  return activeDeck.isShared ? 'shared_deck' : 'custom_deck';
}

export function getPresetPackTitle(pack) {
  if (!pack || typeof pack.title !== 'string') return null;
  const title = pack.title.trim();
  return title || null;
}

export function summarizeCustomDeckContents(pack, featureIds) {
  const features = Array.isArray(pack?.features) ? pack.features : [];
  const byId = new Map(features.map((f) => [f.id, f]));
  const seen = new Set();
  const matchedIds = [];
  const categories = new Set();
  const continents = new Set();
  const levels = new Set();

  if (featureIds) {
    for (const id of featureIds) {
      if (typeof id !== 'string' || seen.has(id)) continue;
      const feat = byId.get(id);
      if (!feat) continue;
      seen.add(id);
      matchedIds.push(id);
      if (typeof feat.cat === 'string' && feat.cat) categories.add(feat.cat);
      if (Array.isArray(feat.continents) && feat.continents.length > 0) {
        for (const c of feat.continents) {
          if (typeof c === 'string' && c) continents.add(c);
        }
      } else if (typeof feat.continent === 'string' && feat.continent) {
        continents.add(feat.continent);
      }
      if (Array.isArray(feat.levels)) {
        for (const lvl of feat.levels) {
          if (typeof lvl === 'string' && lvl) levels.add(lvl);
        }
      }
    }
  }

  const packTotal = features.length;
  const itemCount = matchedIds.length;
  const out = {
    item_count: itemCount,
    pack_total_items: packTotal,
    coverage_pct: packTotal > 0 ? Math.round((itemCount / packTotal) * 100) : 0,
    category_count: categories.size,
    categories: [...categories],
    feature_ids: capFeatureIds(matchedIds),
  };
  if (Array.isArray(pack?.continents) && pack.continents.length > 1 && continents.size > 0) {
    out.continents = [...continents];
  }
  if (levels.size > 0) {
    out.levels = [...levels];
  }
  return out;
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

function defaultGetReferrer() {
  return typeof document !== 'undefined' ? document.referrer || '' : '';
}

export function getEnvironmentProps(win = null, nav = null) {
  const w = win !== null ? win : typeof window !== 'undefined' ? window : null;
  const n = nav !== null ? nav : typeof navigator !== 'undefined' ? navigator : null;
  const out = {};
  if (w && typeof w.matchMedia === 'function') {
    out.pointer_type = w.matchMedia('(pointer: coarse)').matches ? 'coarse' : 'fine';
    out.display_mode =
      w.matchMedia('(display-mode: standalone)').matches || n?.standalone === true
        ? 'standalone'
        : 'browser';
  }
  if (w && Number.isFinite(w.devicePixelRatio) && w.devicePixelRatio > 0) {
    const dpr = w.devicePixelRatio;
    out.dpr_bucket = dpr <= 1.25 ? '1x' : dpr <= 2.25 ? '2x' : '3x+';
  }
  if (n && typeof n.onLine === 'boolean') {
    out.is_offline = !n.onLine;
  }
  return out;
}

function defaultGetContext() {
  return getEnvironmentProps();
}

function sanitizeUtmValue(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_UTM_LEN);
  return cleaned || null;
}

export function extractSafeAttribution(loc = null, referrer = '') {
  const out = {};
  if (loc && typeof loc.search === 'string' && loc.search) {
    try {
      const params = new URLSearchParams(loc.search);
      for (const key of ALLOWED_UTM_KEYS) {
        const val = sanitizeUtmValue(params.get(key));
        if (val) out[key] = val;
      }
    } catch {
      // Ignore malformed query strings.
    }
  }
  if (typeof referrer === 'string' && referrer.trim()) {
    try {
      const refUrl = new URL(referrer.trim());
      const sameOrigin =
        loc && typeof loc.origin === 'string' && loc.origin && refUrl.origin === loc.origin;
      if (
        !sameOrigin &&
        (refUrl.protocol === 'http:' || refUrl.protocol === 'https:') &&
        refUrl.hostname
      ) {
        out.referrer_domain = refUrl.hostname.toLowerCase().slice(0, 128);
      }
    } catch {
      // Ignore invalid referrer URLs.
    }
  }
  return out;
}

export function sanitizeErrorText(raw, maxLen = 160) {
  if (raw === null || raw === undefined) return 'Unknown error';
  const cleaned = String(raw)
    .replace(/https?:\/\/[^\s)]+/gi, '[url]')
    .replace(/#deck=[^\s&)]+/gi, '#deck=[redacted]')
    .replace(/#(?!deck=\[redacted\])[^\s)]+/g, '[hash]')
    .replace(/\?[^\s)]+/g, '[query]')
    .replace(/\S+@\S+\.\S+/g, '[email]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || 'Unknown error';
}

export function summarizeGesturePerf({ frames = 0, slowFrames = 0, totalDeltaMs = 0 } = {}) {
  if (
    !Number.isFinite(frames) ||
    frames <= 0 ||
    !Number.isFinite(totalDeltaMs) ||
    totalDeltaMs <= 0
  ) {
    return null;
  }
  const avgFps = Math.round((frames * 1000) / totalDeltaMs);
  const safeSlow = Math.max(0, Math.min(frames, Number.isFinite(slowFrames) ? slowFrames : 0));
  const slowRatio = safeSlow / frames;
  const fpsBucket =
    avgFps >= 55 ? '60+' : avgFps >= 45 ? '45-54' : avgFps >= 30 ? '30-44' : '<30';
  return {
    fps_bucket: fpsBucket,
    dropped_below_30fps: avgFps < 30 || slowRatio >= 0.2,
    slow_frame_pct: Math.round(slowRatio * 100),
    sample_frames: Math.round(frames),
  };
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

function cleanEventProps(props, releaseChannel, contextProps = null) {
  const out = {};
  if (contextProps && typeof contextProps === 'object') {
    for (const [key, val] of Object.entries(contextProps)) {
      if (val !== undefined && !FORBIDDEN_KEY_SET.has(String(key).toLowerCase())) {
        out[key] = sanitizePropValue(val);
      }
    }
  }
  out.release_channel = releaseChannel;
  if (props && typeof props === 'object') {
    for (const [key, val] of Object.entries(props)) {
      if (val !== undefined && !FORBIDDEN_KEY_SET.has(String(key).toLowerCase())) {
        out[key] = sanitizePropValue(val);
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
  getReferrer = defaultGetReferrer,
  getContext = defaultGetContext,
} = {}) {
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  const trimmedHost =
    (typeof apiHost === 'string' ? apiHost.trim() : '') || DEFAULT_POSTHOG_HOST;

  let enabled = true;
  let client = null;
  let loading = false;
  let scheduled = false;
  let lastPageviewUrl = null;
  let attributionSent = false;
  let errorCount = 0;
  let removeErrorHandlers = null;
  const seenErrors = new Set();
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
    let contextProps = null;
    try {
      contextProps = typeof getContext === 'function' ? getContext() : null;
    } catch {
      contextProps = null;
    }
    const payload = cleanEventProps(props, releaseChannel, contextProps);
    if (client) {
      safeCapture(name, payload);
    } else if (queue.length < MAX_QUEUED_EVENTS) {
      queue.push({ name, payload });
    }
  }

  function trackPageview({ view = 'landing', subjectId = null, packId = null, trackId = null } = {}) {
    if (!trimmedKey || !enabled) return;
    const loc = getLocation();
    const url = sanitizeVirtualUrl({ view, subjectId, packId, trackId }, loc);
    if (url === lastPageviewUrl) return;
    lastPageviewUrl = url;
    const payload = {
      $current_url: url,
      view,
      subject_id: subjectId,
      pack_id: packId,
      track_id: trackId,
    };
    if (!attributionSent) {
      attributionSent = true;
      Object.assign(payload, extractSafeAttribution(loc, getReferrer()));
    }
    trackEvent('$pageview', payload);
  }

  function trackError({ errorType = 'runtime', source = 'window', message = '', detail = null } = {}) {
    if (!trimmedKey || !enabled || errorCount >= MAX_ERRORS_PER_SESSION) return false;
    const scrubbed = sanitizeErrorText(message);
    const key = `${errorType}|${source}|${scrubbed}`;
    if (seenErrors.has(key)) return false;
    seenErrors.add(key);
    errorCount += 1;
    const props = {
      error_type: errorType,
      source,
      message: scrubbed,
    };
    if (detail) {
      props.detail = detail;
    }
    trackEvent('app_error', props);
    return true;
  }

  function installErrorHandlers(targetWin = null) {
    const w = targetWin || (typeof window !== 'undefined' ? window : null);
    if (!w || typeof w.addEventListener !== 'function') {
      return () => {};
    }
    if (removeErrorHandlers) {
      return removeErrorHandlers;
    }
    const onError = (event) => {
      trackError({
        errorType: 'uncaught_error',
        source: 'window',
        message: event?.message || event?.error?.message || event?.error?.name || 'Error',
      });
    };
    const onRejection = (event) => {
      const reason = event?.reason;
      trackError({
        errorType: 'unhandled_rejection',
        source: 'promise',
        message:
          reason?.message ||
          (typeof reason === 'string' ? reason : reason?.name || 'Unhandled promise rejection'),
      });
    };
    w.addEventListener('error', onError);
    w.addEventListener('unhandledrejection', onRejection);
    removeErrorHandlers = () => {
      if (typeof w.removeEventListener === 'function') {
        w.removeEventListener('error', onError);
        w.removeEventListener('unhandledrejection', onRejection);
      }
      removeErrorHandlers = null;
    };
    return removeErrorHandlers;
  }

  return {
    init,
    setEnabled,
    isEnabled: () => Boolean(trimmedKey) && enabled,
    isConfigured: () => Boolean(trimmedKey),
    trackEvent,
    trackPageview,
    trackError,
    installErrorHandlers,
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
