export const PRACTICE_TIER_ORDER = ['easy', 'medium', 'hard'];

export const DEFAULT_PRACTICE_RULES = {
  showCategoryBadge: true,
  showContinentHint: true,
  showBorders: true,
  showSubBorders: true,
  uniformColor: false,
  autoHintOnWrong: true,
};

export const PRACTICE_PRESETS = {
  easy: {
    id: 'easy',
    showCategoryBadge: true,
    showContinentHint: true,
    showBorders: true,
    showSubBorders: true,
    uniformColor: false,
    autoHintOnWrong: true,
  },
  medium: {
    id: 'medium',
    showCategoryBadge: false,
    showContinentHint: false,
    showBorders: true,
    showSubBorders: false,
    uniformColor: false,
    autoHintOnWrong: true,
  },
  hard: {
    id: 'hard',
    showCategoryBadge: false,
    showContinentHint: false,
    showBorders: false,
    showSubBorders: false,
    uniformColor: true,
    autoHintOnWrong: false,
  },
};

export const EXAM_TIER_ORDER = ['easy', 'medium', 'hard'];

export const EXAM_TIERS = {
  easy: {
    id: 'easy',
    showCategoryBadge: true,
    showContinentHint: true,
    showBorders: true,
    showSubBorders: true,
    uniformColor: false,
    typeAssistMode: 'remaining',
    secPerItem: 20,
  },
  medium: {
    id: 'medium',
    showCategoryBadge: false,
    showContinentHint: false,
    showBorders: true,
    showSubBorders: false,
    uniformColor: false,
    typeAssistMode: 'all',
    secPerItem: 14,
  },
  hard: {
    id: 'hard',
    showCategoryBadge: false,
    showContinentHint: false,
    showBorders: false,
    showSubBorders: false,
    uniformColor: true,
    typeAssistMode: 'spellcheck',
    secPerItem: 9,
  },
};

const PRACTICE_RULE_KEYS = [
  'showCategoryBadge',
  'showContinentHint',
  'showBorders',
  'showSubBorders',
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
  if (typeof src.showSubBorders !== 'boolean' && typeof legacy.showSubBorders !== 'boolean') {
    out.showSubBorders = out.showBorders && out.showCategoryBadge;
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
      showSubBorders: pr.showSubBorders,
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
      showSubBorders: tier.showSubBorders,
      uniformColor: tier.uniformColor,
      allowHint: false,
      autoHintAfter: null,
      allowSkip: true,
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
    showSubBorders: pr.showSubBorders,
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

export const EXAM_COUNT_PRESETS = [10, 20, 30, 50, 'all'];
export const EXAM_FIXED_MINUTE_PRESETS = [10, 15, 20, 30];

export function sanitizeExamQuestionCount(raw) {
  if (raw === 'all' || raw === null || raw === undefined || raw === '') return 'all';
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 'all';
  return Math.min(500, Math.max(1, Math.floor(n)));
}

export function sanitizeExamTimerMode(raw, legacyEnabled = true) {
  if (raw === 'auto' || raw === 'fixed' || raw === 'off') return raw;
  return legacyEnabled === false ? 'off' : 'auto';
}

export function sanitizeExamFixedTimeSec(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 1200;
  return Math.min(10800, Math.max(60, Math.floor(n)));
}

export function resolveEffectiveExamCount(availableCount, requestedCount = 'all') {
  const avail = Number(availableCount);
  if (!Number.isFinite(avail) || avail <= 0) return 0;
  const safeAvail = Math.floor(avail);
  const sanitized = sanitizeExamQuestionCount(requestedCount);
  if (sanitized === 'all') return safeAvail;
  return Math.min(safeAvail, sanitized);
}

export function resolveExamTimeLimitSec({
  itemCount,
  tierId,
  timerMode,
  timerEnabled = true,
  fixedTimeSec = 1200,
}) {
  const count = Number(itemCount);
  if (!Number.isFinite(count) || count <= 0) return 0;
  const resolvedMode = sanitizeExamTimerMode(timerMode, timerEnabled);
  if (resolvedMode === 'off') return 0;
  if (resolvedMode === 'fixed') return sanitizeExamFixedTimeSec(fixedTimeSec);
  return computeExamTimeLimit(count, tierId);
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
