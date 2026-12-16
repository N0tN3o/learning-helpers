export const PRACTICE_TIER_ORDER = ['easy', 'medium', 'hard'];

export const DEFAULT_PRACTICE_RULES = {
  showCategoryBadge: true,
  showContinentHint: true,
  showBorders: true,
  uniformColor: false,
  autoHintOnWrong: true,
};

export const PRACTICE_PRESETS = {
  easy: {
    id: 'easy',
    showCategoryBadge: true,
    showContinentHint: true,
    showBorders: true,
    uniformColor: false,
    autoHintOnWrong: true,
  },
  medium: {
    id: 'medium',
    showCategoryBadge: true,
    showContinentHint: false,
    showBorders: true,
    uniformColor: false,
    autoHintOnWrong: true,
  },
  hard: {
    id: 'hard',
    showCategoryBadge: false,
    showContinentHint: false,
    showBorders: false,
    uniformColor: true,
    autoHintOnWrong: false,
  },
};

export const EXAM_TIER_ORDER = ['easy', 'medium', 'hard'];

export const EXAM_TIERS = {
  easy: {
    id: 'easy',
    showCategoryBadge: true,
    showContinentHint: false,
    showBorders: true,
    uniformColor: false,
    typeAssistMode: 'remaining',
    secPerItem: 20,
  },
  medium: {
    id: 'medium',
    showCategoryBadge: false,
    showContinentHint: false,
    showBorders: true,
    uniformColor: true,
    typeAssistMode: 'all',
    secPerItem: 12,
  },
  hard: {
    id: 'hard',
    showCategoryBadge: false,
    showContinentHint: false,
    showBorders: false,
    uniformColor: true,
    typeAssistMode: 'spellcheck',
    secPerItem: 8,
  },
};

const PRACTICE_RULE_KEYS = [
  'showCategoryBadge',
  'showContinentHint',
  'showBorders',
  'uniformColor',
  'autoHintOnWrong',
];

export function sanitizePracticeRules(rawRules, legacyFallback = null) {
  const src = rawRules && typeof rawRules === 'object' ? rawRules : {};
  const legacy = legacyFallback && typeof legacyFallback === 'object' ? legacyFallback : {};
  const out = { ...DEFAULT_PRACTICE_RULES };

  for (const key of PRACTICE_RULE_KEYS) {
    if (typeof src[key] === 'boolean') {
      out[key] = src[key];
    } else if (typeof legacy[key] === 'boolean') {
      out[key] = legacy[key];
    }
  }
  return out;
}

export function detectPracticeTier(rules) {
  const safe = sanitizePracticeRules(rules);
  for (const tierId of PRACTICE_TIER_ORDER) {
    const preset = PRACTICE_PRESETS[tierId];
    if (PRACTICE_RULE_KEYS.every((k) => safe[k] === preset[k])) {
      return tierId;
    }
  }
  return 'custom';
}

export function getEffectiveRules(state) {
  const pr = sanitizePracticeRules(state?.practiceRules);

  if (state?.mode === 'study') {
    return {
      showCategoryBadge: true,
      showContinentHint: true,
      showBorders: pr.showBorders,
      uniformColor: false,
      allowHint: false,
      autoHintAfter: null,
      allowSkip: false,
      maxAttempts: Infinity,
      showSolvedTooltip: true,
      typeAssistMode: null,
    };
  }

  if (state?.mode === 'exam') {
    const tier = EXAM_TIERS[state.examTier] || EXAM_TIERS.medium;
    return {
      showCategoryBadge: tier.showCategoryBadge,
      showContinentHint: tier.showContinentHint,
      showBorders: tier.showBorders,
      uniformColor: tier.uniformColor,
      allowHint: false,
      autoHintAfter: null,
      allowSkip: false,
      maxAttempts: 1,
      showSolvedTooltip: false,
      secPerItem: tier.secPerItem,
      typeAssistMode: tier.typeAssistMode,
    };
  }

  const practiceTier = detectPracticeTier(pr);
  const typeAssistMode =
    practiceTier === 'easy'
      ? 'remaining'
      : practiceTier === 'medium'
        ? 'all'
        : practiceTier === 'hard'
          ? 'spellcheck'
          : pr.uniformColor
            ? 'spellcheck'
            : pr.showContinentHint
              ? 'remaining'
              : 'all';

  return {
    showCategoryBadge: pr.showCategoryBadge,
    showContinentHint: pr.showContinentHint,
    showBorders: pr.showBorders,
    uniformColor: pr.uniformColor,
    allowHint: true,
    autoHintAfter: pr.autoHintOnWrong ? 2 : null,
    allowSkip: true,
    maxAttempts: Infinity,
    showSolvedTooltip: true,
    typeAssistMode,
  };
}

export function computeExamTimeLimit(poolSize, tierId) {
  const n = Number(poolSize);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const tier = EXAM_TIERS[tierId] || EXAM_TIERS.medium;
  return Math.max(30, Math.round(n * tier.secPerItem));
}

export function computeHungarianGrade(pct) {
  const score = Number.isFinite(pct) ? pct : 0;
  if (score >= 90) return { grade: 5, key: 'grade5', cssClass: 'grade--5' };
  if (score >= 75) return { grade: 4, key: 'grade4', cssClass: 'grade--4' };
  if (score >= 60) return { grade: 3, key: 'grade3', cssClass: 'grade--3' };
  if (score >= 40) return { grade: 2, key: 'grade2', cssClass: 'grade--2' };
  return { grade: 1, key: 'grade1', cssClass: 'grade--1' };
}

export function formatDuration(totalSeconds) {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
