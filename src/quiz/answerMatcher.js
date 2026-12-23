import { normalizeText } from '../utils/text.js';

const NON_SYNONYM_PARENS = new Set([
  'cseh medence',
  'irani medence',
  'kilimandzsaro csoport',
  'magyar',
  'usa',
  'e amerika',
  'fennsik',
  'hegysegei',
  'kozephegyseg',
]);

const DIRECTIONAL_PARENS = new Map([
  ['deli resze', 'deli'],
  ['eszaki resze', 'eszaki'],
]);

export function normalizeAnswer(str) {
  return normalizeText(str)
    .replace(/[().,/\\–—\-_:;!?'"„”]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandAbbreviations(normStr) {
  const variants = new Set([normStr]);
  const add = (s) => {
    const clean = s.replace(/\s+/g, ' ').trim();
    if (clean) variants.add(clean);
  };

  for (const v of [...variants]) {
    if (/\bhg\b/.test(v)) add(v.replace(/\bhg\b/g, 'hegyseg'));
    if (/\bhegyseg\b/.test(v)) add(v.replace(/\bhegyseg\b/g, 'hg'));
    if (/\bkhg\b/.test(v)) add(v.replace(/\bkhg\b/g, 'kozephegyseg'));
    if (/\bkozephegyseg\b/.test(v)) add(v.replace(/\bkozephegyseg\b/g, 'khg'));
    if (/\bmt\b/.test(v)) {
      add(v.replace(/\bmt\b/g, 'mount'));
      add(v.replace(/^mt\s+/, ''));
    }
    if (/\bmount\b/.test(v)) {
      add(v.replace(/\bmount\b/g, 'mt'));
      add(v.replace(/^mount\s+/, ''));
    }
  }

  return [...variants];
}

export function buildAcceptedAnswers(feature) {
  const rawName = String(feature?.name || '');
  const fullNorm = normalizeAnswer(rawName);
  const candidates = new Set();

  const addWithExpansions = (text) => {
    const norm = normalizeAnswer(text);
    if (!norm) return;
    for (const v of expandAbbreviations(norm)) {
      candidates.add(v);
    }
  };

  const addAliases = () => {
    if (!Array.isArray(feature?.aliases)) return;
    for (const alias of feature.aliases) {
      if (typeof alias === 'string' && alias.trim()) {
        addWithExpansions(alias);
      }
    }
  };

  const parenMatch = rawName.match(/\(([^)]+)\)/);
  if (!parenMatch) {
    addWithExpansions(rawName);
    addAliases();
    return [...candidates];
  }

  const parenRaw = parenMatch[1];
  const parenNorm = normalizeAnswer(parenRaw);
  const baseRaw = rawName.replace(/\([^)]*\)/g, '').trim();
  const baseNorm = normalizeAnswer(baseRaw);

  // Directional splits (e.g. Nagy-Vízválasztó-hg. (déli része) vs (északi része))
  if (DIRECTIONAL_PARENS.has(parenNorm)) {
    const dirWord = DIRECTIONAL_PARENS.get(parenNorm);
    addWithExpansions(`${baseNorm} ${parenNorm}`);
    addWithExpansions(`${baseNorm} ${dirWord}`);
    const withoutHg = baseNorm.replace(/\bhg\b/g, '').replace(/\s+/g, ' ').trim();
    if (withoutHg && withoutHg !== baseNorm) {
      addWithExpansions(`${withoutHg} ${parenNorm}`);
      addWithExpansions(`${withoutHg} ${dirWord}`);
    }
    addAliases();
    return [...candidates];
  }

  // Always accept full name & base name outside parentheses
  addWithExpansions(fullNorm);
  addWithExpansions(baseNorm);

  // Accept parenthetical text ONLY if it is a genuine alternate name / synonym
  if (parenNorm && !NON_SYNONYM_PARENS.has(parenNorm)) {
    addWithExpansions(parenRaw);
  }

  addAliases();
  return [...candidates];
}

export function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 4) return Math.abs(m - n);

  const prev = new Array(n + 1);
  const curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

export function matchFeatureAnswer(userInput, feature, allFeatures = null) {
  const input = normalizeAnswer(userInput);
  if (!input || !feature) return { matched: false, exact: false };

  const accepted = buildAcceptedAnswers(feature);
  for (const cand of accepted) {
    if (input === cand) return { matched: true, exact: true };
  }

  // Never fuzzy-match if the user typed an exact accepted answer for a DIFFERENT feature in the pack
  // (e.g. "Kínai-alföld" must never fuzzy-match "Kínai-ősföld")
  if (Array.isArray(allFeatures)) {
    for (const other of allFeatures) {
      if (!other || other.id === feature.id) continue;
      const otherAccepted = buildAcceptedAnswers(other);
      if (otherAccepted.includes(input)) {
        return { matched: false, exact: false };
      }
    }
  }

  // Prevent directional mismatches (deli vs eszaki) from ever fuzzy-matching
  const targetNorm = normalizeAnswer(feature.name);
  if (targetNorm.includes('deli resze') && !/\bdeli\b/.test(input)) {
    return { matched: false, exact: false };
  }
  if (targetNorm.includes('eszaki resze') && !/\beszaki\b/.test(input)) {
    return { matched: false, exact: false };
  }

  if (input.length < 4) return { matched: false, exact: false };

  for (const cand of accepted) {
    if (cand.length < 6) continue;
    const maxDist = cand.length >= 12 ? 2 : 1;
    if (Math.abs(input.length - cand.length) > maxDist) continue;
    if (levenshtein(input, cand) <= maxDist) {
      return { matched: true, exact: false };
    }
  }

  return { matched: false, exact: false };
}

function maskSegment(seg) {
  if (!seg) return '';
  if (seg.length <= 2) return seg[0] + '•';
  const keep = seg.length >= 7 ? 2 : 1;
  return seg.slice(0, keep) + '•'.repeat(Math.min(5, seg.length - keep));
}

function maskWords(text) {
  return text
    .split(/\s+/)
    .map((word) => word.split('-').map(maskSegment).join('-'))
    .join(' ');
}

export function buildFirstLetterHint(feature) {
  const name = String(feature?.name || '').trim();
  if (!name) return '';

  const parenMatch = name.match(/\(([^)]+)\)/);
  const base = name.replace(/\s*\([^)]*\)\s*/g, '').trim() || name;
  const maskedBase = maskWords(base);

  if (parenMatch && DIRECTIONAL_PARENS.has(normalizeAnswer(parenMatch[1]))) {
    return `${maskedBase} (${maskWords(parenMatch[1].trim())})`;
  }
  return maskedBase;
}

function shuffleArray(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildChoiceOptions(target, allFeatures, count = 4) {
  if (!target || !Array.isArray(allFeatures) || allFeatures.length === 0) return [];
  const others = allFeatures.filter((f) => f.id !== target.id);
  const needed = Math.max(0, Math.min(count - 1, others.length));

  const tier1 = shuffleArray(
    others.filter((f) => f.cat === target.cat && f.continent === target.continent)
  );
  const tier2 = shuffleArray(
    others.filter((f) => f.cat === target.cat && f.continent !== target.continent)
  );
  const tier3 = shuffleArray(
    others.filter((f) => f.cat !== target.cat && f.continent === target.continent)
  );
  const tier4 = shuffleArray(
    others.filter((f) => f.cat !== target.cat && f.continent !== target.continent)
  );

  const picked = [];
  const used = new Set([target.id]);
  for (const bucket of [tier1, tier2, tier3, tier4]) {
    for (const f of bucket) {
      if (picked.length >= needed) break;
      if (used.has(f.id)) continue;
      used.add(f.id);
      picked.push(f);
    }
    if (picked.length >= needed) break;
  }

  return shuffleArray([target, ...picked]);
}

export function isExactMatchForAnyFeature(userInput, allFeatures) {
  const input = normalizeAnswer(userInput);
  if (!input || !Array.isArray(allFeatures)) return null;
  for (const f of allFeatures) {
    if (!f) continue;
    const accepted = buildAcceptedAnswers(f);
    if (accepted.includes(input)) return f;
  }
  return null;
}

export function buildTypeSuggestions(query, pool, limit = 6) {
  const q = normalizeAnswer(query);
  if (!q || !Array.isArray(pool) || pool.length === 0) return [];

  const seen = new Set();
  const scored = [];

  for (const f of pool) {
    if (!f || seen.has(f.id)) continue;
    seen.add(f.id);

    const canon = normalizeAnswer(f.name);
    const accepted = buildAcceptedAnswers(f);
    let rank = Infinity;

    if (canon.startsWith(q)) {
      rank = 0;
    } else if (accepted.some((a) => a.startsWith(q))) {
      rank = 1;
    } else if (
      canon.split(' ').some((w) => w.startsWith(q)) ||
      accepted.some((a) => a.split(' ').some((w) => w.startsWith(q)))
    ) {
      rank = 2;
    } else if (q.length >= 2 && (canon.includes(q) || accepted.some((a) => a.includes(q)))) {
      rank = 3;
    }

    if (rank < Infinity) {
      scored.push({ feature: f, rank });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.feature.name.length !== b.feature.name.length) {
      return a.feature.name.length - b.feature.name.length;
    }
    return a.feature.name.localeCompare(b.feature.name, 'hu');
  });

  return scored.slice(0, limit).map((s) => s.feature);
}

export function findClosestFeatureSuggestion(userInput, allFeatures) {
  const input = normalizeAnswer(userInput);
  if (input.length < 3 || !Array.isArray(allFeatures) || allFeatures.length === 0) {
    return null;
  }

  let best = null;

  for (const f of allFeatures) {
    if (!f) continue;
    const accepted = buildAcceptedAnswers(f);
    for (const cand of accepted) {
      if (!cand) continue;
      const maxDist = cand.length <= 5 ? 1 : cand.length <= 8 ? 2 : cand.length <= 11 ? 3 : 4;
      if (Math.abs(input.length - cand.length) > maxDist) continue;
      const dist = levenshtein(input, cand);
      if (dist > maxDist) continue;

      const ratio = dist / Math.max(input.length, cand.length);
      const lenDiff = Math.abs(input.length - cand.length);
      if (
        !best ||
        ratio < best.ratio - 1e-6 ||
        (Math.abs(ratio - best.ratio) <= 1e-6 &&
          (dist < best.dist || (dist === best.dist && lenDiff < best.lenDiff)))
      ) {
        best = { feature: f, dist, ratio, lenDiff };
      }
    }
  }

  return best ? { feature: best.feature, dist: best.dist } : null;
}
