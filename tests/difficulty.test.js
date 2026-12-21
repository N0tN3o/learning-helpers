import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRACTICE_RULES,
  PRACTICE_PRESETS,
  computeExamTimeLimit,
  computeHungarianGrade,
  detectPracticeTier,
  formatDuration,
  getEffectiveRules,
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
      showContinentHint: false,
    });
  });

  it('detects preset tiers and custom configurations', () => {
    expect(detectPracticeTier(PRACTICE_PRESETS.easy)).toBe('easy');
    expect(detectPracticeTier(PRACTICE_PRESETS.medium)).toBe('medium');
    expect(detectPracticeTier(PRACTICE_PRESETS.hard)).toBe('hard');
    expect(detectPracticeTier({ ...PRACTICE_PRESETS.easy, showBorders: false })).toBe('custom');
  });

  it('resolves effective rules across study, practice, and exam modes', () => {
    const study = getEffectiveRules({ mode: 'study', practiceRules: PRACTICE_PRESETS.hard });
    expect(study.allowHint).toBe(false);
    expect(study.allowSkip).toBe(false);
    expect(study.uniformColor).toBe(false);
    expect(study.showBorders).toBe(false);

    const practiceEasy = getEffectiveRules({ mode: 'practice', practiceRules: PRACTICE_PRESETS.easy });
    expect(practiceEasy.allowHint).toBe(true);
    expect(practiceEasy.autoHintAfter).toBe(2);
    expect(practiceEasy.typeAssistMode).toBe('remaining');

    const practiceHard = getEffectiveRules({ mode: 'practice', practiceRules: PRACTICE_PRESETS.hard });
    expect(practiceHard.autoHintAfter).toBeNull();
    expect(practiceHard.uniformColor).toBe(true);
    expect(practiceHard.typeAssistMode).toBe('spellcheck');

    const examHard = getEffectiveRules({ mode: 'exam', examTier: 'hard' });
    expect(examHard.maxAttempts).toBe(1);
    expect(examHard.allowHint).toBe(false);
    expect(examHard.allowSkip).toBe(true);
    expect(examHard.showSolvedTooltip).toBe(false);
    expect(examHard.typeAssistMode).toBe('spellcheck');
    expect(examHard.secPerItem).toBe(9);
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
});
