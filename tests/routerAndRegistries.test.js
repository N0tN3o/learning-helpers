import { describe, expect, it } from 'vitest';
import { RELEASE_CONFIG } from '../release.config.js';
import * as examTracks from '../src/data/examTracks.js';
import * as packRegistry from '../src/data/packRegistry.js';
import * as subjectRegistry from '../src/data/subjectRegistry.js';
import { buildRouteHash, parseHashRoute } from '../src/router/hashRouter.js';

const MULTI_SUBJECT_REGISTRY = {
  getEnabledSubjects: () => [
    { id: 'geography', title: 'Földrajz' },
    { id: 'anatomy', title: 'Anatómia' },
  ],
  hasSubject: (id) => id === 'geography' || id === 'anatomy',
};

describe('hashRouter allow-listing & Option B entry', () => {
  const deps = { subjectRegistry, packRegistry, examTracks };

  it('resolves #/ directly to the single enabled Subject Hub (Option B) and to Landing when 2+ subjects exist', () => {
    expect(parseHashRoute('', deps)).toEqual({
      view: 'subject',
      subjectId: 'geography',
      invalid: false,
    });
    expect(parseHashRoute('#/', deps)).toEqual({
      view: 'subject',
      subjectId: 'geography',
      invalid: false,
    });

    const multiDeps = { ...deps, subjectRegistry: MULTI_SUBJECT_REGISTRY };
    expect(parseHashRoute('#/', multiDeps)).toEqual({
      view: 'landing',
      invalid: false,
    });
    expect(parseHashRoute('#/subjects', multiDeps)).toEqual({
      view: 'landing',
      invalid: false,
    });
  });

  it('parses valid subject, workspace, exam track, and legacy #deck share hashes', () => {
    expect(parseHashRoute('#/geography', deps)).toEqual({
      view: 'subject',
      subjectId: 'geography',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/world-landforms-101', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'world-landforms-101',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/europe-countries', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'europe-countries',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/europe-capitals', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'europe-capitals',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/hungary-physical', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'hungary-physical',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/hungary-counties', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'hungary-counties',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/hungary-county-seats', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'hungary-county-seats',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/world-countries', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'world-countries',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/world-capitals', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'world-capitals',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/world-countries?perf=1', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'world-countries',
      invalid: false,
    });

    expect(parseHashRoute('#/geography/world-countries?perf', deps)).toEqual({
      view: 'workspace',
      subjectId: 'geography',
      packId: 'world-countries',
      invalid: false,
    });

    expect(parseHashRoute('#/profile', deps)).toEqual({
      view: 'profile',
      invalid: false,
    });

    expect(parseHashRoute('#/track/hu-erettsegi-geo', deps)).toEqual({
      view: 'track',
      trackId: 'hu-erettsegi-geo',
      subjectId: 'geography',
      invalid: false,
    });

    expect(parseHashRoute('#deck=v1.abc123', deps)).toEqual({
      view: 'shared-deck',
      token: 'v1.abc123',
      invalid: false,
    });
  });

  it('rejects malicious, malformed, disabled, and out-of-scope hashes back to safe home fallback', () => {
    const maliciousInputs = [
      '#/<script>alert(1)</script>',
      '#/javascript:alert(1)',
      '#/geography/../secret',
      '#/unknown-subject',
      '#/geography/nonexistent-pack',
      '#/geography/world-landforms-101/extra',
      '#/track/nonexistent-track',
      '#raw-no-slash',
      '#/Geography/world-landforms-101',
      '#/geography/world-countries?foo=<script>',
    ];

    for (const hash of maliciousInputs) {
      const parsed = parseHashRoute(hash, deps);
      expect(parsed.invalid, `Expected "${hash}" to be marked invalid`).toBe(true);
      expect(parsed.view).toBe('subject');
      expect(parsed.subjectId).toBe('geography');
    }

    // Cross-subject mismatch: anatomy + geography pack must be rejected
    const crossMismatch = parseHashRoute('#/anatomy/world-landforms-101', {
      ...deps,
      subjectRegistry: MULTI_SUBJECT_REGISTRY,
    });
    expect(crossMismatch.invalid).toBe(true);
    expect(crossMismatch.view).toBe('landing');
  });

  it('builds canonical route hashes cleanly', () => {
    expect(buildRouteHash({ view: 'landing' })).toBe('#/');
    expect(buildRouteHash({ view: 'profile' })).toBe('#/profile');
    expect(buildRouteHash({ view: 'subject', subjectId: 'geography' })).toBe('#/geography');
    expect(
      buildRouteHash({ view: 'workspace', subjectId: 'geography', packId: 'world-landforms-101' })
    ).toBe('#/geography/world-landforms-101');
    expect(buildRouteHash({ view: 'track', trackId: 'hu-erettsegi-geo' })).toBe(
      '#/track/hu-erettsegi-geo'
    );
  });
});

describe('registries & contextual pack grouping', () => {
  it('groups related packs together while excluding unrelated packGroups', () => {
    const syntheticPacks = [
      { id: 'world-landforms-101', packGroup: 'world-physical' },
      { id: 'world-hydrography-20', packGroup: 'world-physical' },
      { id: 'europe-capitals', packGroup: 'europe-political' },
      { id: 'us-states', packGroup: 'us-states' },
    ];

    expect(
      packRegistry.getPacksInGroup(syntheticPacks[0], syntheticPacks).map((p) => p.id)
    ).toEqual(['world-landforms-101', 'world-hydrography-20']);

    expect(
      packRegistry.getPacksInGroup(syntheticPacks[2], syntheticPacks).map((p) => p.id)
    ).toEqual(['europe-capitals']);

    // Live registry packs group cleanly by packGroup
    const liveGroup = packRegistry.getPacksInGroup(packRegistry.getPackById('world-landforms-101'));
    expect(liveGroup.map((p) => p.id)).toEqual([
      'world-landforms-101',
      'world-landforms-erettsegi',
      'world-hydrography-20',
      'world-erettsegi-combined',
    ]);

    const europeGroup = packRegistry.getPacksInGroup(packRegistry.getPackById('europe-countries'));
    expect(europeGroup.map((p) => p.id)).toEqual(['europe-countries', 'europe-capitals']);

    const hungaryGroup = packRegistry.getPacksInGroup(packRegistry.getPackById('hungary-physical'));
    expect(hungaryGroup.map((p) => p.id)).toEqual([
      'hungary-physical',
      'hungary-counties',
      'hungary-county-seats',
    ]);

    const worldPoliticalGroup = packRegistry.getPacksInGroup(
      packRegistry.getPackById('world-countries')
    );
    expect(worldPoliticalGroup.map((p) => p.id)).toEqual(['world-countries', 'world-capitals']);
  });

  it('keeps subjects, exam tracks, and release.config.js in sync', () => {
    const validStages = new Set(['prod', 'dev', 'off']);

    for (const sub of subjectRegistry.getEnabledSubjects()) {
      expect(validStages.has(RELEASE_CONFIG.subjects[sub.id])).toBe(true);
    }

    for (const track of examTracks.EXAM_TRACKS) {
      expect(validStages.has(RELEASE_CONFIG.examTracks[track.id])).toBe(true);
      expect(subjectRegistry.hasSubject(track.subject)).toBe(true);
      expect(track.packIds.length).toBeGreaterThan(0);
      for (const pid of track.packIds) {
        expect(packRegistry.hasPack(pid)).toBe(true);
        expect(packRegistry.getPackById(pid).subject).toBe(track.subject);
      }
      if (track.combinedPackId) {
        expect(packRegistry.hasPack(track.combinedPackId)).toBe(true);
        expect(packRegistry.getPackById(track.combinedPackId).isCombined).toBe(true);
        expect(
          examTracks.getExamTracksForPack(track.combinedPackId).map((t) => t.id)
        ).toContain(track.id);
      }
      if (Array.isArray(track.presets)) {
        expect(track.presets.length).toBeGreaterThan(0);
        for (const preset of track.presets) {
          if (preset.packId) {
            expect(packRegistry.hasPack(preset.packId)).toBe(true);
          }
        }
      }
    }
    expect(
      examTracks.getExamTracksForPack('world-landforms-erettsegi').map((t) => t.id)
    ).toContain('hu-erettsegi-geo');
    const erettsegi = examTracks.getExamTrackById('hu-erettsegi-geo');
    expect(erettsegi?.packIds).toEqual([
      'world-landforms-erettsegi',
      'world-hydrography-20',
      'hungary-physical',
      'hungary-counties',
      'hungary-county-seats',
      'europe-countries',
      'europe-capitals',
      'world-countries',
      'world-capitals',
    ]);
    expect(examTracks.GENERIC_EXAM_PRESETS.length).toBeGreaterThanOrEqual(3);
  });
});
