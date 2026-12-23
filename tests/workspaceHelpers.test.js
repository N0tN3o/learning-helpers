import { describe, expect, it } from 'vitest';
import * as examTracks from '../src/data/examTracks.js';
import * as packRegistry from '../src/data/packRegistry.js';
import { HUNGARY_COUNTIES_PACK } from '../src/data/packs/hungary-counties.js';
import { HUNGARY_COUNTY_SEATS_PACK } from '../src/data/packs/hungary-county-seats.js';
import { HUNGARY_PHYSICAL_PACK } from '../src/data/packs/hungary-physical.js';
import { WORLD_ERETTSEGI_COMBINED_PACK } from '../src/data/packs/world-erettsegi-combined.js';
import { WORLD_LANDFORMS_PACK } from '../src/data/packs/world-landforms-101.js';
import { createState } from '../src/state/store.js';
import {
  applyPresetToDraft,
  buildExamRuleChips,
  buildSummaryViewModel,
  computeAccuracy,
  computeExamConfirmMeta,
  computeProgressMetrics,
  computeTimerViewState,
  createExamConfirmDraft,
  findMatchingPreset,
} from '../src/views/workspaceHelpers.js';

function makeState(pack = WORLD_LANDFORMS_PACK) {
  return createState(pack, null, null, null);
}

describe('workspaceHelpers', () => {
  it('computes accuracy for practice and exam modes including zero denominator', () => {
    const s = makeState();
    s.mode = 'practice';
    s.totalClicks = 0;
    s.correctClicks = 0;
    s.skippedIds = new Set();
    expect(computeAccuracy(s)).toBe(100);

    s.totalClicks = 4;
    s.correctClicks = 3;
    s.skippedIds = new Set(['a']);
    expect(computeAccuracy(s)).toBe(60);

    s.mode = 'exam';
    s.foundIds = new Set(['a', 'b', 'c']);
    s.examWrongIds = new Set(['d']);
    s.skippedIds = new Set(['e']);
    expect(computeAccuracy(s)).toBe(60);

    s.foundIds = new Set();
    s.examWrongIds = new Set();
    s.skippedIds = new Set();
    expect(computeAccuracy(s)).toBe(100);
  });

  it('computes multi-segment progress metrics and zeros bar in study or exam idle', () => {
    const s = makeState();
    const pool = s.features.slice(0, 10);
    s.mode = 'practice';
    s.roundPool = pool;
    s.foundIds = new Set([pool[0].id, pool[1].id, pool[2].id]);
    s.skippedIds = new Set([pool[3].id]);
    s.skippedQueue = [pool[4]];
    s.currentTarget = pool[5];
    s.everSkippedIds = new Set([pool[4].id, pool[5].id]);

    const m = computeProgressMetrics(s);
    expect(m.showBarProgress).toBe(true);
    expect(m.total).toBe(10);
    expect(m.found).toBe(3);
    expect(m.abandonedCount).toBe(1);
    expect(m.deferredCount).toBe(2);
    expect(m.remaining).toBe(6);
    expect(m.pct).toBe(40);
    expect(m.solvedPct).toBe('30.00%');
    expect(m.abandonedPct).toBe('10.00%');
    expect(m.deferredPct).toBe('20.00%');
    expect(m.summaryText).toContain('3');

    s.mode = 'study';
    const studyMetrics = computeProgressMetrics(s);
    expect(studyMetrics.showBarProgress).toBe(false);
    expect(studyMetrics.solvedPct).toBe('0%');
    expect(studyMetrics.pct).toBe(0);

    s.mode = 'exam';
    s.examStatus = 'idle';
    const examIdleMetrics = computeProgressMetrics(s);
    expect(examIdleMetrics.showBarProgress).toBe(false);
    expect(examIdleMetrics.total).toBe(s.features.length);
  });

  it('computes exam timer view state for idle, running warn/danger, and untimed modes', () => {
    const s = makeState();
    s.mode = 'practice';
    expect(computeTimerViewState(s)).toEqual({
      active: false,
      text: '--:--',
      isDanger: false,
      isWarn: false,
    });

    s.mode = 'exam';
    s.examStatus = 'running';
    s.examTimeLimitSec = 100;
    s.examRemainingSec = 50;
    expect(computeTimerViewState(s)).toEqual({
      active: true,
      text: '00:50',
      isDanger: false,
      isWarn: false,
    });

    s.examRemainingSec = 20;
    expect(computeTimerViewState(s).isWarn).toBe(true);
    expect(computeTimerViewState(s).isDanger).toBe(false);

    s.examRemainingSec = 10;
    expect(computeTimerViewState(s).isDanger).toBe(true);
    expect(computeTimerViewState(s).isWarn).toBe(false);

    s.examTimeLimitSec = 0;
    s.examElapsedSec = 75;
    expect(computeTimerViewState(s)).toEqual({
      active: true,
      text: '01:15',
      isDanger: false,
      isWarn: false,
    });
  });

  it('builds summary view model for combined pack exam and practice rounds', () => {
    const s = makeState(WORLD_ERETTSEGI_COMBINED_PACK);
    const landformItem = s.features.find((f) => f.sourcePackId === 'world-landforms-erettsegi');
    const hydroItem = s.features.find((f) => f.sourcePackId === 'world-hydrography-20');
    const secondLandform = s.features.find(
      (f) => f.sourcePackId === 'world-landforms-erettsegi' && f.id !== landformItem.id
    );

    s.mode = 'exam';
    s.examStatus = 'finished';
    s.examTier = 'medium';
    s.examElapsedSec = 90;
    s.examTimeLimitSec = 300;
    s.roundPool = [landformItem, hydroItem, secondLandform];
    s.foundIds = new Set([landformItem.id]);
    s.firstTryIds = new Set([landformItem.id]);
    s.missedIds = new Set([hydroItem.id]);
    s.examWrongIds = new Set([hydroItem.id]);
    s.skippedIds = new Set([secondLandform.id]);
    s.examAnswers = [
      { targetId: hydroItem.id, clickedId: landformItem.id, questionType: 'find' },
    ];

    const vm = buildSummaryViewModel(s);
    expect(vm.isExam).toBe(true);
    expect(vm.examHero).not.toBeNull();
    expect(vm.topicBreakdown.length).toBe(2);
    expect(vm.missedItems).toHaveLength(1);
    expect(vm.missedItems[0].detail).toContain(landformItem.name);
    expect(vm.skippedItems).toHaveLength(1);
    expect(vm.skippedItems[0].unresolved).toBe(true);
    expect(vm.isPerfect).toBe(false);

    // Perfect practice round
    const p = makeState();
    const items = p.features.slice(0, 2);
    p.mode = 'practice';
    p.roundPool = items;
    p.foundIds = new Set(items.map((f) => f.id));
    p.firstTryIds = new Set(items.map((f) => f.id));
    p.totalClicks = 2;
    p.correctClicks = 2;
    const pvm = buildSummaryViewModel(p);
    expect(pvm.isExam).toBe(false);
    expect(pvm.isPerfect).toBe(true);
    expect(pvm.examHero).toBeNull();
  });

  it('creates exam confirm draft, applies track presets, and computes meta accurately', () => {
    const s = makeState();
    const draft = createExamConfirmDraft({
      trackId: 'hu-erettsegi-geo',
      fromHub: true,
      state: s,
      packRegistry,
      examTracks,
    });
    expect(draft.presets.length).toBeGreaterThan(0);
    expect(draft.activePresetId).toBe(draft.presets[0].id);
    expect(findMatchingPreset(draft)?.id).toBe(draft.presets[0].id);

    const meta = computeExamConfirmMeta(draft, s, packRegistry);
    expect(meta.canStart).toBe(true);
    expect(meta.effectiveCount).toBeGreaterThan(0);
    expect(meta.subtitle).toContain(meta.targetPack.title);

    if (draft.presets.length > 1) {
      applyPresetToDraft(draft, draft.presets[1], packRegistry);
      expect(draft.activePresetId).toBe(draft.presets[1].id);
    }
  });

  it('builds contextual border rule chips for packs with and without sub-national borders', () => {
    const hu = makeState(HUNGARY_PHYSICAL_PACK);
    hu.mode = 'exam';

    hu.examTier = 'easy';
    expect(buildExamRuleChips(hu).map((c) => c.text)).toContain('Megyehatárokkal');

    hu.examTier = 'medium';
    expect(buildExamRuleChips(hu).map((c) => c.text)).toContain('Megyehatárok nélkül');

    hu.examTier = 'hard';
    expect(buildExamRuleChips(hu).map((c) => c.text)).toContain('Határok nélkül');

    const seats = makeState(HUNGARY_COUNTY_SEATS_PACK);
    seats.mode = 'exam';
    seats.examTier = 'easy';
    expect(buildExamRuleChips(seats).map((c) => c.text)).toContain('Megyehatárokkal');
    seats.examTier = 'medium';
    expect(buildExamRuleChips(seats).map((c) => c.text)).toContain('Megyehatárok nélkül');

    const counties = makeState(HUNGARY_COUNTIES_PACK);
    counties.mode = 'exam';
    counties.examTier = 'medium';
    expect(buildExamRuleChips(counties).map((c) => c.text)).toContain('Országhatárokkal');

    const world = makeState(WORLD_LANDFORMS_PACK);
    world.mode = 'exam';
    world.examTier = 'medium';
    expect(buildExamRuleChips(world).map((c) => c.text)).toContain('Országhatárokkal');
  });
});
