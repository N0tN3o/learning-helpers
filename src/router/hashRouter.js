import { extractDeckTokenFromHash } from '../deck/deckService.js';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function getHomeRoute(subjectRegistry) {
  const subjects = subjectRegistry?.getEnabledSubjects?.() || [];
  if (subjects.length > 1) {
    return { view: 'landing' };
  }
  return { view: 'subject', subjectId: subjects[0]?.id || 'geography' };
}

/**
 * Strictly parses window.location.hash against allow-listed slug patterns
 * and active enabled registries. Any unknown, disabled, or malformed hash
 * safely resolves to the canonical home route with `invalid: true`.
 */
export function parseHashRoute(rawHash, { subjectRegistry, packRegistry, examTracks }) {
  const deckToken = extractDeckTokenFromHash(rawHash);
  if (deckToken) {
    return { view: 'shared-deck', token: deckToken, invalid: false };
  }

  const home = getHomeRoute(subjectRegistry);
  const subjects = subjectRegistry?.getEnabledSubjects?.() || [];
  const raw = typeof rawHash === 'string' ? rawHash.trim() : '';
  const bodyRaw = raw.startsWith('#') ? raw.slice(1) : raw;
  const body = bodyRaw.replace(/\?perf(?:=[01])?$/, '');

  if (!body || body === '/') {
    return { ...home, invalid: false };
  }

  if (!body.startsWith('/')) {
    return { ...home, invalid: true };
  }

  const trimmed = body.replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    return { ...home, invalid: false };
  }

  const segments = trimmed.split('/');
  if (segments.length === 0 || segments.length > 2) {
    return { ...home, invalid: true };
  }
  if (!segments.every((seg) => SLUG_RE.test(seg))) {
    return { ...home, invalid: true };
  }

  if (segments.length === 1) {
    const [first] = segments;
    if (first === 'profile') {
      return { view: 'profile', invalid: false };
    }
    if (first === 'subjects' && subjects.length > 1) {
      return { view: 'landing', invalid: false };
    }
    if (subjectRegistry?.hasSubject?.(first)) {
      return { view: 'subject', subjectId: first, invalid: false };
    }
    return { ...home, invalid: true };
  }

  const [first, second] = segments;
  if (first === 'track' && examTracks?.hasExamTrack?.(second)) {
    const track = examTracks.getExamTrackById(second);
    return {
      view: 'track',
      trackId: second,
      subjectId: track.subject,
      invalid: false,
    };
  }

  if (subjectRegistry?.hasSubject?.(first) && packRegistry?.hasPack?.(second)) {
    const pack = packRegistry.getPackById(second);
    if (pack && pack.subject === first) {
      return {
        view: 'workspace',
        subjectId: first,
        packId: second,
        invalid: false,
      };
    }
  }

  return { ...home, invalid: true };
}

export function buildRouteHash(route) {
  if (!route || route.view === 'landing') return '#/';
  if (route.view === 'profile') return '#/profile';
  if (route.view === 'subject' && route.subjectId) {
    return `#/${route.subjectId}`;
  }
  if (route.view === 'workspace' && route.subjectId && route.packId) {
    return `#/${route.subjectId}/${route.packId}`;
  }
  if (route.view === 'track' && route.trackId) {
    return `#/track/${route.trackId}`;
  }
  return '#/';
}
