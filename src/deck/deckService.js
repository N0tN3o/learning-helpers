import { t } from '../i18n/index.js';

function decksKey(packId) {
  return `lh:v1:decks:${packId}`;
}

function readDecksRaw(packId) {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(decksKey(packId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function writeDecksRaw(packId, decks) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(decksKey(packId), JSON.stringify(decks));
    return true;
  } catch (_) {
    return false;
  }
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url) {
  if (typeof b64url !== 'string' || !/^[A-Za-z0-9\-_]+$/.test(b64url)) {
    throw new Error('Invalid base64url string');
  }
  let padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) padded += '=';
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function utf8ToBase64Url(str) {
  return bytesToBase64Url(new TextEncoder().encode(str));
}

function base64UrlToUtf8(b64url) {
  return new TextDecoder().decode(base64UrlToBytes(b64url));
}

function generateDeckId(existingDecks = []) {
  const existingIds = new Set(existingDecks.map((d) => d.id));
  for (let attempt = 0; attempt < 20; attempt++) {
    let suffix = '';
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
    } else {
      suffix = (Math.random().toString(36) + '00000000').slice(2, 10);
    }
    const candidate = `dk_${suffix}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  return `dk_${Date.now().toString(36)}`;
}

export function loadSavedDecks(packId, pack = null) {
  const validIds = pack ? new Set(pack.features.map((f) => f.id)) : null;
  const list = readDecksRaw(packId);
  const clean = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.id !== 'string' || !Array.isArray(item.featureIds)) continue;
    const featureIds = item.featureIds.filter(
      (id) => typeof id === 'string' && (!validIds || validIds.has(id))
    );
    if (featureIds.length === 0) continue;

    clean.push({
      id: item.id,
      packId,
      name:
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim().slice(0, 60)
          : t('deck.defaultName'),
      featureIds: [...new Set(featureIds)],
      updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0,
      isCustom: true,
      isShared: false,
    });
  }

  return clean.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveCustomDeck(packId, { id = null, name = '', featureIds = [] }, pack = null) {
  const validIds = pack ? new Set(pack.features.map((f) => f.id)) : null;
  const uniqueIds = [...new Set(featureIds)].filter(
    (fid) => typeof fid === 'string' && (!validIds || validIds.has(fid))
  );
  if (uniqueIds.length === 0) return null;

  const existing = loadSavedDecks(packId, pack);
  const cleanName = (name || '').trim().slice(0, 60) || t('deck.defaultName');
  const deckId = id && id !== 'shared' ? id : generateDeckId(existing);

  const saved = {
    id: deckId,
    packId,
    name: cleanName,
    featureIds: uniqueIds,
    updatedAt: Date.now(),
    isCustom: true,
    isShared: false,
  };

  const next = [saved, ...existing.filter((d) => d.id !== deckId)];
  if (!writeDecksRaw(packId, next)) {
    return null;
  }
  return saved;
}

export function deleteCustomDeck(packId, deckId) {
  const existing = loadSavedDecks(packId);
  const next = existing.filter((d) => d.id !== deckId);
  const ok = writeDecksRaw(packId, next);
  return { ok, decks: ok ? next : existing };
}

export function clearSavedDecks(packId) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(decksKey(packId));
  } catch (_) {
    // Ignore storage removal errors
  }
}

export function encodeDeckToken({ name = '', featureIds = [] }, pack) {
  if (!pack || !Array.isArray(pack.features) || pack.features.length === 0) {
    throw new Error('Pack is required to encode deck token');
  }
  const idSet = new Set(featureIds);
  const bytes = new Uint8Array(Math.ceil(pack.features.length / 8));
  let selectedCount = 0;

  for (let i = 0; i < pack.features.length; i++) {
    if (idSet.has(pack.features[i].id)) {
      bytes[i >> 3] |= 1 << (i & 7);
      selectedCount++;
    }
  }

  if (selectedCount === 0) {
    throw new Error('At least one feature must be selected');
  }

  const payload = {
    v: 1,
    p: pack.id,
    n: (name || '').trim().slice(0, 60),
    b: bytesToBase64Url(bytes),
  };

  return `v1.${utf8ToBase64Url(JSON.stringify(payload))}`;
}

export function decodeDeckToken(token, registry) {
  try {
    if (typeof token !== 'string' || !token.startsWith('v1.')) return null;
    const rawJson = base64UrlToUtf8(token.slice(3));
    const payload = JSON.parse(rawJson);

    if (!payload || payload.v !== 1 || typeof payload.p !== 'string' || typeof payload.b !== 'string') {
      return null;
    }
    if (!registry || !registry.hasPack(payload.p)) return null;

    const pack = registry.getPackById(payload.p);
    const bytes = base64UrlToBytes(payload.b);
    const featureIds = [];

    for (let i = 0; i < pack.features.length; i++) {
      const byteIdx = i >> 3;
      if (byteIdx < bytes.length && (bytes[byteIdx] & (1 << (i & 7))) !== 0) {
        featureIds.push(pack.features[i].id);
      }
    }

    if (featureIds.length === 0) return null;

    return {
      id: 'shared',
      packId: pack.id,
      name:
        typeof payload.n === 'string' && payload.n.trim()
          ? payload.n.trim().slice(0, 60)
          : t('deck.defaultName'),
      featureIds,
      isCustom: true,
      isShared: true,
    };
  } catch (_) {
    return null;
  }
}

export function extractDeckTokenFromHash(hash) {
  if (typeof hash !== 'string' || !hash) return null;
  const clean = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(clean);
  const token = params.get('deck');
  return token ? token.trim() : null;
}

export function buildDeckShareUrl(deck, pack, locationHref) {
  const token = encodeDeckToken(deck, pack);
  const url = new URL(locationHref || 'http://localhost/');
  url.hash = `deck=${token}`;
  return url.toString();
}

/**
 * Unified deck loader abstraction.
 * Designed so server-stored short IDs or signed JWTs can drop in later
 * without changing any caller code.
 */
export function loadDeck(ref, registry) {
  if (!ref || typeof ref !== 'object') return null;

  if (ref.type === 'url') {
    const token = extractDeckTokenFromHash(ref.hash);
    if (!token) return null;
    return decodeDeckToken(token, registry);
  }

  if (ref.type === 'local') {
    if (!registry?.hasPack(ref.packId) || !ref.deckId) return null;
    const pack = registry.getPackById(ref.packId);
    const saved = loadSavedDecks(ref.packId, pack);
    return saved.find((d) => d.id === ref.deckId) || null;
  }

  if (ref.type === 'full') {
    if (!registry?.hasPack(ref.packId)) return null;
    const pack = registry.getPackById(ref.packId);
    return {
      id: null,
      packId: pack.id,
      name: pack.title,
      featureIds: pack.features.map((f) => f.id),
      isCustom: false,
      isShared: false,
    };
  }

  return null;
}
