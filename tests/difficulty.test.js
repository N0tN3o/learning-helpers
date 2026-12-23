import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRACTICE_RULES,
  PRACTICE_PRESETS,
  computeExamTimeLimit,
  computeHungarianGrade,
  detectPracticeTier,
  formatDuration,
  getEffectiveRules,
  resolveEffectiveExamCount,
  resolveExamTimeLimitSec,
  sanitizeExamFixedTimeSec,
  sanitizeExamQuestionCount,
  sanitizeExamTimerMode,
  sanitizePracticeRules,
} from '../src/quiz/difficulty.js';

describe('difficulty & grading', () => {
  it('sanitizes practice rules with defaults and legacy fallback', () => {
    expect(sanitizePracticeRules(null)).toEqual(DEFAULT_PRACTICE_RULES);
    expect(
      sanitizePracticeRules({ uniformColor: true }, { showBorders: false, showContinentHint: false })
    ).toEqual({
      ...DEFAULT_PRACTICE_RULES,
      uniformColor: true,
      showBorders: false,
      showSubBorders: false,
      showContinentHint: false,
    });
    // Legacy medium preset without saved showSubBorders stays medium
    expect(
      detectPracticeTier(
        sanitizePracticeRules({
          showCategoryBadge: false,
          showContinentHint: false,
          showBorders: true,
          uniformColor: false,
          autoHintOnWrong: true,
        })
      )
    ).toBe('medium');
  });

  it('detects preset tiers and custom configurations', () => {
    expect(detectPracticeTier(PRACTICE_PRESETS.easy)).toBe('easy');
    expect(detectPracticeTier(PRACTICE_PRESETS.medium)).toBe('medium');
    expect(detectPracticeTier(PRACTICE_PRESETS.hard)).toBe('hard');
    expect(detectPracticeTier({ ...PRACTICE_PRESETS.easy, showBorders: false })).toBe('custom');
    expect(detectPracticeTier({ ...PRACTICE_PRESETS.easy, showSubBorders: false })).toBe('custom');
    expect(detectPracticeTier({ ...PRACTICE_PRESETS.medium, showSubBorders: true })).toBe('custom');
  });

  it('resolves effective rules across study, practice, and exam modes', () => {
    const study = getEffectiveRules({ mode: 'study', practiceRules: PRACTICE_PRESETS.hard });
    expect(study.allowHint).toBe(false);
    expect(study.allowSkip).toBe(false);
    expect(study.uniformColor).toBe(false);
    expect(study.showBorders).toBe(false);
    expect(study.showSubBorders).toBe(false);

    const studyEasy = getEffectiveRules({ mode: 'study', practiceRules: PRACTICE_PRESETS.easy });
    expect(studyEasy.showSubBorders).toBe(true);

    const practiceEasy = getEffectiveRules({ mode: 'practice', practiceRules: PRACTICE_PRESETS.easy });
    expect(practiceEasy.allowHint).toBe(true);
    expect(practiceEasy.autoHintAfter).toBe(2);
    expect(practiceEasy.typeAssistMode).toBe('remaining');
    expect(practiceEasy.showSubBorders).toBe(true);

    const practiceMedium = getEffectiveRules({
      mode: 'practice',
      practiceRules: PRACTICE_PRESETS.medium,
    });
    expect(practiceMedium.showBorders).toBe(true);
    expect(practiceMedium.showSubBorders).toBe(false);

    const practiceHard = getEffectiveRules({ mode: 'practice', practiceRules: PRACTICE_PRESETS.hard });
    expect(practiceHard.autoHintAfter).toBeNull();
    expect(practiceHard.uniformColor).toBe(true);
    expect(practiceHard.typeAssistMode).toBe('spellcheck');
    expect(practiceHard.showSubBorders).toBe(false);

    const examEasy = getEffectiveRules({ mode: 'exam', examTier: 'easy' });
    expect(examEasy.showBorders).toBe(true);
    expect(examEasy.showSubBorders).toBe(true);

    const examMedium = getEffectiveRules({ mode: 'exam', examTier: 'medium' });
    expect(examMedium.showBorders).toBe(true);
    expect(examMedium.showSubBorders).toBe(false);

    const examHard = getEffectiveRules({ mode: 'exam', examTier: 'hard' });
    expect(examHard.maxAttempts).toBe(1);
    expect(examHard.allowHint).toBe(false);
    expect(examHard.allowSkip).toBe(true);
    expect(examHard.showSolvedTooltip).toBe(false);
    expect(examHard.typeAssistMode).toBe('spellcheck');
    expect(examHard.secPerItem).toBe(9);
    expect(examHard.showSubBorders).toBe(false);
  });

  it('computes exam time limit with 30s minimum floor', () => {
    expect(computeExamTimeLimit(0, 'easy')).toBe(0);
    expect(computeExamTimeLimit(-5, 'medium')).toBe(0);
    expect(computeExamTimeLimit(1, 'hard')).toBe(30);
    expect(computeExamTimeLimit(10, 'easy')).toBe(200);
    expect(computeExamTimeLimit(10, 'medium')).toBe(140);
    expect(computeExamTimeLimit(10, 'hard')).toBe(90);
  });

  it('computes Hungarian 1-5 exam grades at exact boundaries', () => {
    expect(computeHungarianGrade(100).grade).toBe(5);
    expect(computeHungarianGrade(90).grade).toBe(5);
    expect(computeHungarianGrade(89).grade).toBe(4);
    expect(computeHungarianGrade(75).grade).toBe(4);
    expect(computeHungarianGrade(74).grade).toBe(3);
    expect(computeHungarianGrade(60).grade).toBe(3);
    expect(computeHungarianGrade(59).grade).toBe(2);
    expect(computeHungarianGrade(40).grade).toBe(2);
    expect(computeHungarianGrade(39).grade).toBe(1);
    expect(computeHungarianGrade(NaN).grade).toBe(1);
  });

  it('formats durations safely', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(65)).toBe('01:05');
    expect(formatDuration(3661)).toBe('61:01');
    expect(formatDuration(-10)).toBe('00:00');
    expect(formatDuration(NaN)).toBe('00:00');
  });

  it('sanitizes flexible exam count, timer mode, and fixed duration options', () => {
    expect(sanitizeExamQuestionCount('all')).toBe('all');
    expect(sanitizeExamQuestionCount(null)).toBe('all');
    expect(sanitizeExamQuestionCount(0)).toBe('all');
    expect(sanitizeExamQuestionCount(20)).toBe(20);
    expect(sanitizeExamQuestionCount(999)).toBe(500);
    expect(sanitizeExamQuestionCount(12.8)).toBe(12);

    expect(sanitizeExamTimerMode('fixed')).toBe('fixed');
    expect(sanitizeExamTimerMode('auto')).toBe('auto');
    expect(sanitizeExamTimerMode('off')).toBe('off');
    expect(sanitizeExamTimerMode(undefined, false)).toBe('off');
    expect(sanitizeExamTimerMode(undefined, true)).toBe('auto');

    expect(sanitizeExamFixedTimeSec(1200)).toBe(1200);
    expect(sanitizeExamFixedTimeSec(10)).toBe(60);
    expect(sanitizeExamFixedTimeSec(99999)).toBe(10800);
    expect(sanitizeExamFixedTimeSec(NaN)).toBe(1200);

    expect(resolveEffectiveExamCount(0, 20)).toBe(0);
    expect(resolveEffectiveExamCount(150, 'all')).toBe(150);
    expect(resolveEffectiveExamCount(150, 20)).toBe(20);
    expect(resolveEffectiveExamCount(12, 30)).toBe(12);

    expect(
      resolveExamTimeLimitSec({ itemCount: 20, tierId: 'medium', timerMode: 'auto' })
    ).toBe(280);
    expect(
      resolveExamTimeLimitSec({
        itemCount: 20,
        tierId: 'medium',
        timerMode: 'fixed',
        fixedTimeSec: 1200,
      })
    ).toBe(1200);
    expect(
      resolveExamTimeLimitSec({ itemCount: 20, tierId: 'medium', timerMode: 'off' })
    ).toBe(0);
    expect(
      resolveExamTimeLimitSec({
        itemCount: 20,
        tierId: 'medium',
        timerMode: undefined,
        timerEnabled: false,
      })
    ).toBe(0);
  });
});
