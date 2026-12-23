import {
  EDUCATION_LEVELS,
  featureMatchesLevel,
  isValidEducationLevel,
} from '../data/educationLevels.js';
import { t } from '../i18n/index.js';
import {
  EXAM_COUNT_PRESETS,
  EXAM_FIXED_MINUTE_PRESETS,
  EXAM_TIERS,
  computeHungarianGrade,
  formatDuration,
  getEffectiveRules,
  resolveEffectiveExamCount,
  resolveExamTimeLimitSec,
  sanitizeExamFixedTimeSec,
  sanitizeExamQuestionCount,
  sanitizeExamTimerMode,
} from '../quiz/difficulty.js';
import { getFilteredFeatures } from '../state/store.js';
import { getCategoryColors } from '../utils/palette.js';

export function getCategoryLabel(pack, feature) {
  if (!pack || !feature) return '';
  if (feature.subcat && pack.subcategories?.[feature.subcat]) {
    return pack.subcategories[feature.subcat].label;
  }
  return pack.categories?.[feature.cat]?.label || '';
}

export function computeAccuracy(state) {
  if (state.mode === 'exam') {
    const answered = state.foundIds.size + state.examWrongIds.size + state.skippedIds.size;
    if (answered === 0) return 100;
    return Math.round((state.foundIds.size / answered) * 100);
  }
  const denom = state.totalClicks + state.skippedIds.size;
  if (denom === 0) return 100;
  return Math.round((state.correctClicks / denom) * 100);
}

export function getActiveScopeLabel(state) {
  if (state.mode === 'practice' && state.practiceSubsetIds) {
    if (state.skippedSubsetMode) {
      return t('scope.practiceSkipped', { count: state.practiceSubsetIds.size });
    }
    return state.weakSubsetMode
      ? t('scope.weakSpots', { count: state.practiceSubsetIds.size })
      : t('scope.practiceMissed', { count: state.practiceSubsetIds.size });
  }
  const parts = [];
  if (state.mode === 'exam' && state.examActivePresetLabel) {
    parts.push(state.examActivePresetLabel);
  }
  if (state.mode === 'exam' && state.selectedLevel && state.selectedLevel !== 'all') {
    const levelMeta = EDUCATION_LEVELS[state.selectedLevel];
    if (levelMeta) parts.push(t(levelMeta.shortKey));
  }
  if (state.activeDeck) {
    parts.push(t('scope.deck', { name: state.activeDeck.name }));
  }
  if (state.selectedCat !== 'all') {
    const cat = state.pack.categories[state.selectedCat];
    if (cat) parts.push(cat.short || cat.label);
  }
  if (state.selectedContinent !== 'all') {
    parts.push(state.selectedContinent);
  }
  return parts.join(' • ');
}

export function getQuestionTypeLabel(qt) {
  if (qt === 'identify-choice') return t('questionType.choice');
  if (qt === 'identify-type') return t('questionType.type');
  return t('questionType.find');
}

export function getTypeAssistRuleLabel(assistMode) {
  if (assistMode === 'remaining') return t('exam.ruleSuggestRemaining');
  if (assistMode === 'all') return t('exam.ruleSuggestAll');
  return t('exam.ruleSpellcheckOnly');
}

function getExamBorderRuleLabel(tier, pack) {
  if (!tier.showBorders) return t('exam.ruleNoBorders');
  if (pack?.hasSubBorders) {
    return tier.showSubBorders ? t('exam.ruleSubBorders') : t('exam.ruleNoSubBorders');
  }
  return t('exam.ruleBorders');
}

export function buildExamSetupRulesText(state, poolCount) {
  const tier = EXAM_TIERS[state.examTier] || EXAM_TIERS.medium;
  const effectiveCount = resolveEffectiveExamCount(poolCount, state.examQuestionCount);
  const items = [
    getQuestionTypeLabel(state.questionType),
    tier.uniformColor ? t('exam.ruleMonochrome') : t('exam.ruleColored'),
    getExamBorderRuleLabel(tier, state.pack),
    t('exam.ruleOneTry'),
  ];
  if (state.questionType === 'identify-type') {
    items.push(getTypeAssistRuleLabel(tier.typeAssistMode));
  }
  const limit = resolveExamTimeLimitSec({
    itemCount: effectiveCount,
    tierId: state.examTier,
    timerMode: state.examTimerMode,
    timerEnabled: state.examTimerEnabled,
    fixedTimeSec: state.examFixedTimeSec,
  });
  if (limit > 0 && state.examTimerMode === 'fixed') {
    items.push(t('exam.ruleFixedTime', { total: formatDuration(limit) }));
  } else if (limit > 0) {
    items.push(formatDuration(limit));
  } else {
    items.push(t('exam.ruleUntimed'));
  }
  return items.join(' • ');
}

export function buildExamRuleChips(state) {
  const tier = EXAM_TIERS[state.examTier] || EXAM_TIERS.medium;
  const chips = [
    { text: t('exam.ruleOneTry'), strict: true },
    { text: t('exam.ruleNoHint'), strict: true },
    { text: t('exam.ruleSkipAllowed'), strict: false },
    {
      text: tier.uniformColor ? t('exam.ruleMonochrome') : t('exam.ruleColored'),
      strict: tier.uniformColor,
    },
    {
      text: getExamBorderRuleLabel(tier, state.pack),
      strict: !tier.showBorders || (Boolean(state.pack?.hasSubBorders) && !tier.showSubBorders),
    },
    {
      text: tier.showCategoryBadge ? t('exam.ruleWithCat') : t('exam.ruleNoCat'),
      strict: !tier.showCategoryBadge,
    },
    ...(tier.showContinentHint
      ? [{ text: t('exam.ruleWithContinent'), strict: false }]
      : []),
  ];
  if (state.questionType === 'identify-type') {
    const assistKey =
      tier.typeAssistMode === 'remaining'
        ? 'exam.ruleSuggestRemaining'
        : tier.typeAssistMode === 'all'
          ? 'exam.ruleSuggestAll'
          : 'exam.ruleSpellcheckOnly';
    chips.push({
      text: t(assistKey),
      strict: tier.typeAssistMode === 'spellcheck',
    });
  }
  return chips;
}

export function formatExamTimerBudgetText(state, availableCount) {
  const tier = EXAM_TIERS[state.examTier] || EXAM_TIERS.medium;
  const effectiveCount = resolveEffectiveExamCount(availableCount, state.examQuestionCount);
  const totalSec = resolveExamTimeLimitSec({
    itemCount: effectiveCount,
    tierId: state.examTier,
    timerMode: state.examTimerMode,
    timerEnabled: state.examTimerEnabled,
    fixedTimeSec: state.examFixedTimeSec,
  });
  if (totalSec > 0 && state.examTimerMode === 'fixed') {
    return t('exam.ruleFixedTime', { total: formatDuration(totalSec) });
  }
  if (totalSec > 0) {
    return t('exam.ruleTimed', {
      sec: tier.secPerItem,
      total: formatDuration(totalSec),
    });
  }
  return t('exam.ruleUntimed');
}

export function computeProgressMetrics(state) {
  const filteredCount = getFilteredFeatures(state).length;
  const isExam = state.mode === 'exam';
  const isExamIdle = isExam && state.examStatus === 'idle';
  const isStudy = state.mode === 'study';

  const total = isExamIdle
    ? filteredCount
    : isStudy && state.roundPool.length === 0
      ? filteredCount
      : state.roundPool.length;
  const found = state.foundIds.size;
  const wrongCount = isExam ? state.examWrongIds.size : 0;
  const abandonedCount = state.skippedIds.size;
  const resolved = isExam ? found + wrongCount + abandonedCount : found + abandonedCount;
  const remaining = Math.max(0, total - resolved);
  const acc = computeAccuracy(state);
  const pct = total === 0 ? 0 : Math.round((resolved / total) * 100);
  const showBarProgress = !isStudy && !isExamIdle && total > 0;

  let deferredCount = 0;
  let solvedPct = '0%';
  let wrongPct = '0%';
  let abandonedPct = '0%';
  let deferredPct = '0%';
  let summaryText = '';

  if (showBarProgress) {
    const activeIsDeferred = Boolean(
      state.currentTarget &&
        state.everSkippedIds.has(state.currentTarget.id) &&
        !state.foundIds.has(state.currentTarget.id) &&
        !state.examWrongIds.has(state.currentTarget.id) &&
        !state.skippedIds.has(state.currentTarget.id)
    );
    deferredCount = state.skippedQueue.length + (activeIsDeferred ? 1 : 0);
    const toPct = (n) => `${((n / total) * 100).toFixed(2)}%`;

    solvedPct = toPct(found);
    wrongPct = toPct(wrongCount);
    abandonedPct = toPct(abandonedCount);
    deferredPct = toPct(deferredCount);

    const parts = [t('progress.solved', { count: found })];
    if (wrongCount > 0) parts.push(t('progress.wrong', { count: wrongCount }));
    if (deferredCount > 0) parts.push(t('progress.deferred', { count: deferredCount }));
    if (abandonedCount > 0) parts.push(t('progress.abandoned', { count: abandonedCount }));
    summaryText = parts.join(' • ');
  }

  return {
    filteredCount,
    total,
    found,
    wrongCount,
    abandonedCount,
    deferredCount,
    remaining,
    acc,
    pct: showBarProgress ? pct : 0,
    showBarProgress,
    solvedPct,
    wrongPct,
    abandonedPct,
    deferredPct,
    summaryText,
  };
}

export function computeTimerViewState(state) {
  const active =
    state.mode === 'exam' &&
    (state.examStatus === 'running' || state.examStatus === 'finished');

  if (!active) {
    return { active: false, text: '--:--', isDanger: false, isWarn: false };
  }

  const isCountdown = state.examTimeLimitSec > 0;
  const displaySec = isCountdown ? state.examRemainingSec : state.examElapsedSec;
  const isRunning = state.examStatus === 'running';
  const isDanger = isRunning && isCountdown && state.examRemainingSec <= 15;
  const isWarn =
    isRunning &&
    isCountdown &&
    !isDanger &&
    state.examRemainingSec <= Math.max(20, Math.round(state.examTimeLimitSec * 0.2));

  return {
    active: true,
    text: formatDuration(displaySec),
    isDanger,
    isWarn,
  };
}

export function buildSummaryViewModel(state) {
  const pack = state.pack;
  const isExam = state.mode === 'exam';
  const total = state.roundPool.length;
  const acc = computeAccuracy(state);
  const firstTryText = `${state.firstTryIds.size} / ${total}`;

  let headerIcon = 'award';
  let title = t('summary.title');
  let subtitle = t('summary.subtitle');
  let examHero = null;
  let statFirstLabel = t('summary.firstTry');
  let breakdownHeading = t('summary.catBreakdown');
  let perfectMsg = t('summary.perfectMsg');
  let playAgainLabel = t('summary.playAgainBtn');

  if (isExam) {
    const pct = total > 0 ? Math.round((state.foundIds.size / total) * 100) : 0;
    const gradeInfo = computeHungarianGrade(pct);
    const tierLabel = t(`tier.${state.examTier}`);
    const labelPrefix = state.examActivePresetLabel
      ? `${state.examActivePresetLabel} • ${tierLabel}`
      : tierLabel;
    const dur = formatDuration(state.examElapsedSec);

    headerIcon = gradeInfo.grade >= 4 ? 'trophy' : gradeInfo.grade >= 2 ? 'clipboard' : 'book';
    title = t('exam.summaryTitle');
    subtitle =
      state.examTimeLimitSec > 0
        ? t('exam.summarySubtitleWithLimit', {
            tier: labelPrefix,
            duration: dur,
            limit: formatDuration(state.examTimeLimitSec),
          })
        : t('exam.summarySubtitle', {
            tier: labelPrefix,
            duration: dur,
          });
    examHero = {
      grade: gradeInfo.grade,
      cssClass: gradeInfo.cssClass,
      gradeLabel: t(`grade.${gradeInfo.key}`),
      meta: `${state.foundIds.size} / ${total} (${pct}%) • ${tierLabel}`,
      timedOut: Boolean(state.examFinishedByTimeout),
    };
    statFirstLabel = t('exam.correctCountLabel');
    breakdownHeading = t('exam.catBreakdown');
    perfectMsg = t('exam.perfectMsg');
    playAgainLabel = t('exam.newExamBtn');
  }

  const topicBreakdown = [];
  if (pack.isCombined && Array.isArray(pack.sourcePacks)) {
    const presentSources = pack.sourcePacks
      .map((sp) => ({
        sp,
        inSource: state.roundPool.filter((f) => f.sourcePackId === sp.id),
      }))
      .filter((entry) => entry.inSource.length > 0);
    if (presentSources.length >= 2) {
      for (const { sp, inSource } of presentSources) {
        const first = inSource.filter((f) => state.firstTryIds.has(f.id)).length;
        const pct = Math.round((first / inSource.length) * 100);
        topicBreakdown.push({
          id: sp.id,
          title: sp.title,
          first,
          total: inSource.length,
          pct,
          perfect: pct === 100,
        });
      }
    }
  }

  const categoryBreakdown = [];
  for (const cid of pack.categoryOrder) {
    const inRound = state.roundPool.filter((f) => f.cat === cid);
    if (inRound.length === 0) continue;
    const first = inRound.filter((f) => state.firstTryIds.has(f.id)).length;
    const pct = Math.round((first / inRound.length) * 100);
    const cat = pack.categories[cid];
    const colors = getCategoryColors(pack, cid, null, {
      colorblindMode: state.colorblindMode,
      theme: state.theme,
    });
    categoryBreakdown.push({
      id: cid,
      label: cat.label,
      color: colors.color,
      first,
      total: inRound.length,
      pct,
      perfect: pct === 100,
    });
  }

  const byId = isExam ? new Map(state.features.map((f) => [f.id, f])) : null;
  const answerByTarget = isExam
    ? new Map((state.examAnswers || []).map((a) => [a.targetId, a]))
    : null;

  const missedItems = state.roundPool
    .filter((f) => state.missedIds.has(f.id))
    .map((f) => {
      let detail = '';
      if (isExam && answerByTarget) {
        const ans = answerByTarget.get(f.id);
        if (ans?.timedOut) {
          detail = t('exam.timedOutItem');
        } else if (ans?.questionType === 'identify-type') {
          const typedText = ans.typedAnswer ? ans.typedAnswer : t('exam.emptyTyped');
          detail = t('exam.typedInstead', { text: typedText });
        } else if (ans?.clickedId) {
          const clickedFeat = byId.get(ans.clickedId);
          if (clickedFeat) {
            const key =
              ans.questionType === 'identify-choice'
                ? 'exam.chosenInstead'
                : 'exam.clickedInstead';
            detail = t(key, { name: clickedFeat.name });
          }
        }
      }
      return {
        id: f.id,
        name: f.name,
        catShort: pack.categories[f.cat]?.short || '',
        detail,
      };
    });

  const skippedPool = isExam
    ? state.roundPool.filter((f) => state.skippedIds.has(f.id))
    : state.roundPool.filter((f) => state.everSkippedIds.has(f.id));

  const skippedItems = skippedPool.map((f) => {
    const unresolved = isExam || state.skippedIds.has(f.id);
    const tagLabel = isExam
      ? t('exam.skippedBlankTag')
      : unresolved
        ? t('summary.skippedUnresolved')
        : t('summary.skippedResolved');
    return {
      id: f.id,
      name: f.name,
      catShort: pack.categories[f.cat]?.short || '',
      unresolved,
      tagLabel,
    };
  });

  return {
    isExam,
    headerIcon,
    title,
    subtitle,
    examHero,
    accuracyText: `${acc}%`,
    firstTryText,
    maxStreak: state.maxStreak,
    statFirstLabel,
    breakdownHeading,
    perfectMsg,
    playAgainLabel,
    topicBreakdown,
    categoryBreakdown,
    missedItems,
    skippedItems,
    isPerfect: missedItems.length === 0 && skippedItems.length === 0,
  };
}

export function getPresetsForPack(packId, track, examTracks) {
  const activeTrack = track || examTracks.getExamTracksForPack(packId)[0] || null;
  if (activeTrack && Array.isArray(activeTrack.presets) && activeTrack.presets.length > 0) {
    return activeTrack.presets;
  }
  return examTracks.GENERIC_EXAM_PRESETS;
}

export function findMatchingPreset(draft) {
  if (!draft || !Array.isArray(draft.presets)) return null;
  for (const preset of draft.presets) {
    if (preset.packId && preset.packId !== draft.packId) continue;
    if (
      Array.isArray(preset.allowedLevels) &&
      preset.allowedLevels.length > 0 &&
      !preset.allowedLevels.includes(draft.selectedLevel)
    ) {
      continue;
    }
    if (sanitizeExamQuestionCount(preset.questionCount) !== draft.questionCount) continue;
    if (preset.timerMode && sanitizeExamTimerMode(preset.timerMode) !== draft.timerMode) continue;
    if (
      preset.timerMode === 'fixed' &&
      preset.fixedTimeSec &&
      sanitizeExamFixedTimeSec(preset.fixedTimeSec) !== draft.fixedTimeSec
    ) {
      continue;
    }
    if (preset.examTier && preset.examTier !== draft.examTier) continue;
    return preset;
  }
  return null;
}

export function syncDraftPresetMatch(draft) {
  if (!draft) return;
  const matched = findMatchingPreset(draft);
  draft.activePresetId = matched ? matched.id : null;
  draft.presetLabel = matched?.summaryLabelKey ? t(matched.summaryLabelKey) : null;
}

export function applyPresetToDraft(draft, preset, packRegistry) {
  if (!draft || !preset) return;
  if (preset.packId && packRegistry.hasPack(preset.packId)) {
    draft.packId = preset.packId;
    if (!draft.availablePacks.some((p) => p.id === preset.packId)) {
      draft.availablePacks = [packRegistry.getPackById(preset.packId), ...draft.availablePacks];
    }
  }
  if (preset.defaultLevel && isValidEducationLevel(preset.defaultLevel)) {
    if (Array.isArray(preset.allowedLevels) && preset.allowedLevels.length > 0) {
      if (!preset.allowedLevels.includes(draft.selectedLevel)) {
        draft.selectedLevel = preset.defaultLevel;
      }
    } else if (draft.selectedLevel === 'all') {
      draft.selectedLevel = preset.defaultLevel;
    }
  }
  draft.questionCount = sanitizeExamQuestionCount(preset.questionCount);
  draft.customCountActive = false;
  if (preset.timerMode) {
    draft.timerMode = sanitizeExamTimerMode(preset.timerMode);
  }
  if (preset.fixedTimeSec) {
    draft.fixedTimeSec = sanitizeExamFixedTimeSec(preset.fixedTimeSec);
  }
  if (preset.examTier && EXAM_TIERS[preset.examTier]) {
    draft.examTier = preset.examTier;
  }
  draft.activePresetId = preset.id;
  draft.presetLabel = preset.summaryLabelKey ? t(preset.summaryLabelKey) : null;
}

export function createExamConfirmDraft({
  packId = null,
  trackId = null,
  fromHub = false,
  state,
  packRegistry,
  examTracks,
}) {
  const track =
    trackId && examTracks.hasExamTrack(trackId)
      ? examTracks.getExamTrackById(trackId)
      : null;

  const availablePacks = [];
  let selectedPackId = packId || state.pack.id;
  let presets = [];

  if (track) {
    const seen = new Set();
    const candidateIds = [
      ...(track.combinedPackId ? [track.combinedPackId] : []),
      ...track.packIds,
    ];
    for (const pid of candidateIds) {
      if (seen.has(pid) || !packRegistry.hasPack(pid)) continue;
      seen.add(pid);
      availablePacks.push(packRegistry.getPackById(pid));
    }
    if (!packId && availablePacks.length > 0) {
      selectedPackId = availablePacks[0].id;
    }
    presets = getPresetsForPack(selectedPackId, track, examTracks);
  } else {
    const groupPacks = packRegistry.getPacksInGroup(state.pack);
    const seen = new Set();
    for (const p of groupPacks) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      availablePacks.push(p);
    }
    if (!seen.has(state.pack.id)) {
      availablePacks.unshift(state.pack);
    }
    presets = getPresetsForPack(selectedPackId, null, examTracks);
  }

  const baseLevel = state.selectedLevel || 'all';
  const baseTimerMode = sanitizeExamTimerMode(state.examTimerMode, state.examTimerEnabled);

  const draft = {
    packId: selectedPackId,
    availablePacks,
    presets,
    activePresetId: null,
    presetLabel: null,
    selectedLevel: baseLevel,
    questionCount: sanitizeExamQuestionCount(state.examQuestionCount),
    customCountActive: false,
    questionType: state.questionType,
    examTier: EXAM_TIERS[state.examTier] ? state.examTier : 'medium',
    timerMode: baseTimerMode,
    fixedTimeSec: sanitizeExamFixedTimeSec(state.examFixedTimeSec),
    fromHub,
  };

  if (track && presets.length > 0) {
    applyPresetToDraft(draft, presets[0], packRegistry);
  } else {
    syncDraftPresetMatch(draft);
  }

  return draft;
}

export function computeExamConfirmMeta(draft, state, packRegistry) {
  const targetPack = packRegistry.getPackById(draft.packId);
  const draftLevel = draft.selectedLevel || 'all';
  const availableCount =
    !draft.fromHub && targetPack.id === state.pack.id
      ? getFilteredFeatures({ ...state, selectedLevel: draftLevel }).length
      : targetPack.features.filter((f) => featureMatchesLevel(f, draftLevel)).length;
  const effectiveCount = resolveEffectiveExamCount(availableCount, draft.questionCount);

  const subtitle =
    effectiveCount > 0 && effectiveCount < availableCount
      ? t('examModal.subtitleSampled', {
          pack: targetPack.title,
          count: effectiveCount,
          available: availableCount,
        })
      : t('examModal.subtitle', {
          pack: targetPack.title,
          count: availableCount,
        });

  const isPresetCount =
    draft.questionCount === 'all' || EXAM_COUNT_PRESETS.includes(draft.questionCount);
  const showCustomCount =
    Boolean(draft.customCountActive) || (!isPresetCount && draft.questionCount !== 'all');

  const tier = EXAM_TIERS[draft.examTier] || EXAM_TIERS.medium;
  let rulesText;
  if (availableCount === 0) {
    rulesText = t('examModal.emptyPack');
  } else {
    const parts = [
      t('exam.ruleOneTry'),
      t('exam.ruleNoHint'),
      t('exam.ruleSkipAllowed'),
      tier.uniformColor ? t('exam.ruleMonochrome') : t('exam.ruleColored'),
      getExamBorderRuleLabel(tier, targetPack),
    ];
    if (targetPack.isCombined && effectiveCount < availableCount) {
      parts.push(t('examModal.ruleMixed'));
    }
    rulesText = parts.join(' • ');
  }

  const isFixedTimer = draft.timerMode === 'fixed';
  const fixedMins = Math.max(1, Math.round(draft.fixedTimeSec / 60));
  const isFixedPresetActive = EXAM_FIXED_MINUTE_PRESETS.includes(fixedMins);

  const limitSec = resolveExamTimeLimitSec({
    itemCount: effectiveCount,
    tierId: draft.examTier,
    timerMode: draft.timerMode,
    timerEnabled: draft.timerMode !== 'off',
    fixedTimeSec: draft.fixedTimeSec,
  });
  let timerBudgetText;
  if (limitSec > 0 && draft.timerMode === 'fixed') {
    timerBudgetText = t('exam.ruleFixedTime', { total: formatDuration(limitSec) });
  } else if (limitSec > 0) {
    timerBudgetText = `(${formatDuration(limitSec)})`;
  } else {
    timerBudgetText = t('exam.ruleUntimed');
  }

  const startBtnLabel =
    effectiveCount > 0 && effectiveCount < availableCount
      ? t('examModal.startBtnCount', { count: effectiveCount })
      : t('examModal.startBtn');

  return {
    targetPack,
    draftLevel,
    availableCount,
    effectiveCount,
    subtitle,
    showCustomCount,
    rulesText,
    isFixedTimer,
    fixedMins,
    isFixedPresetActive,
    timerBudgetText,
    startBtnLabel,
    canStart: availableCount > 0,
  };
}

export function getEffectiveRulesSafe(state) {
  return getEffectiveRules(state);
}
