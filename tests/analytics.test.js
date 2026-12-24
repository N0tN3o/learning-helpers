import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_POSTHOG_HOST,
  MAX_ANALYTICS_FEATURE_IDS,
  capFeatureIds,
  createAnalyticsClient,
  extractSafeAttribution,
  getDeckSource,
  getEnvironmentProps,
  sanitizeErrorText,
  sanitizeVirtualUrl,
  summarizeGesturePerf,
} from '../src/utils/analytics.js';

function createFakePosthog() {
  return {
    init: vi.fn(),
    capture: vi.fn(),
    opt_out_capturing: vi.fn(),
  };
}

describe('analytics (cookieless PostHog wrapper)', () => {
  it('stays completely idle when apiKey is blank or missing', async () => {
    const loader = vi.fn(async () => createFakePosthog());
    const scheduleInit = vi.fn((fn) => fn());
    const client = createAnalyticsClient({
      apiKey: '   ',
      releaseChannel: 'prod',
      loader,
      scheduleInit,
    });

    expect(client.isConfigured()).toBe(false);
    expect(client.isEnabled()).toBe(false);

    client.init({ enabled: true });
    client.trackPageview({ view: 'subject', subjectId: 'geography' });
    client.trackEvent('pack_opened', { pack_id: 'world-countries' });
    await Promise.resolve();

    expect(scheduleInit).not.toHaveBeenCalled();
    expect(loader).not.toHaveBeenCalled();
  });

  it('never loads SDK when initialized with enabled=false', async () => {
    const loader = vi.fn(async () => createFakePosthog());
    const scheduleInit = vi.fn((fn) => fn());
    const client = createAnalyticsClient({
      apiKey: 'phc_test_key',
      releaseChannel: 'prod',
      loader,
      scheduleInit,
    });

    client.init({ enabled: false });
    client.trackEvent('pack_opened', { pack_id: 'world-countries' });
    await Promise.resolve();

    expect(client.isConfigured()).toBe(true);
    expect(client.isEnabled()).toBe(false);
    expect(scheduleInit).not.toHaveBeenCalled();
    expect(loader).not.toHaveBeenCalled();
  });

  it('buffers events pre-load, initializes in strict EU cookieless mode, and flushes in order', async () => {
    const fakePh = createFakePosthog();
    let triggerScheduled = null;
    const loader = vi.fn(async () => fakePh);
    const scheduleInit = vi.fn((fn) => {
      triggerScheduled = fn;
    });

    const client = createAnalyticsClient({
      apiKey: ' phc_live_token ',
      apiHost: '',
      releaseChannel: 'prod',
      loader,
      scheduleInit,
      getLocation: () => ({
        origin: 'https://example.github.io',
        pathname: '/learning-helpers/',
      }),
    });

    client.init({ enabled: true });
    expect(loader).not.toHaveBeenCalled();

    client.trackPageview({ view: 'workspace', subjectId: 'geography', packId: 'world-countries' });
    client.trackEvent('pack_opened', { pack_id: 'world-countries', unused: undefined });

    triggerScheduled();
    await vi.waitFor(() => {
      expect(fakePh.init).toHaveBeenCalledTimes(1);
    });

    expect(fakePh.init).toHaveBeenCalledWith('phc_live_token', {
      api_host: DEFAULT_POSTHOG_HOST,
      cookieless_mode: 'always',
      person_profiles: 'never',
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: true,
      disable_session_recording: true,
      enable_heatmaps: false,
      capture_performance: { web_vitals: true },
    });

    expect(fakePh.capture).toHaveBeenCalledTimes(2);
    expect(fakePh.capture.mock.calls[0]).toEqual([
      '$pageview',
      {
        release_channel: 'prod',
        $current_url: 'https://example.github.io/learning-helpers/#/geography/world-countries',
        view: 'workspace',
        subject_id: 'geography',
        pack_id: 'world-countries',
        track_id: null,
      },
    ]);
    expect(fakePh.capture.mock.calls[1]).toEqual([
      'pack_opened',
      {
        release_channel: 'prod',
        pack_id: 'world-countries',
      },
    ]);
  });

  it('stops capturing immediately on setEnabled(false) without calling PostHog storage opt-out, and resumes cleanly', async () => {
    const fakePh = createFakePosthog();
    const loader = vi.fn(async () => fakePh);
    const client = createAnalyticsClient({
      apiKey: 'phc_live_token',
      releaseChannel: 'dev',
      loader,
      scheduleInit: (fn) => fn(),
    });

    client.init({ enabled: true });
    await vi.waitFor(() => expect(fakePh.init).toHaveBeenCalledTimes(1));

    client.setEnabled(false);
    expect(fakePh.opt_out_capturing).not.toHaveBeenCalled();
    client.trackEvent('exam_started', { pack_id: 'hungary-counties' });
    expect(fakePh.capture).not.toHaveBeenCalled();

    client.setEnabled(true);
    client.trackEvent('exam_started', { pack_id: 'hungary-counties' });
    expect(fakePh.capture).toHaveBeenCalledTimes(1);
  });

  it('deduplicates consecutive identical pageviews and strips raw hashes or share tokens', async () => {
    const fakePh = createFakePosthog();
    const client = createAnalyticsClient({
      apiKey: 'phc_live_token',
      loader: async () => fakePh,
      scheduleInit: (fn) => fn(),
      getLocation: () => ({
        origin: 'https://example.com',
        pathname: '/app/',
        hash: '#deck=secret-user-payload',
        search: '?foo=bar',
      }),
    });

    client.init({ enabled: true });
    await vi.waitFor(() => expect(fakePh.init).toHaveBeenCalledTimes(1));

    client.trackPageview({ view: 'profile' });
    client.trackPageview({ view: 'profile' });
    client.trackPageview({ view: 'subject', subjectId: 'geography' });

    expect(fakePh.capture).toHaveBeenCalledTimes(2);
    expect(fakePh.capture.mock.calls[0][1].$current_url).toBe('https://example.com/app/#/profile');
    expect(fakePh.capture.mock.calls[1][1].$current_url).toBe(
      'https://example.com/app/#/geography'
    );
    expect(
      sanitizeVirtualUrl(
        { view: 'workspace', subjectId: 'geography', packId: 'europe-capitals' },
        { origin: 'https://example.com', pathname: '/', hash: '#deck=abc', search: '?x=1' }
      )
    ).toBe('https://example.com/#/geography/europe-capitals');
  });

  it('swallows loader and capture errors silently', async () => {
    const failingLoader = vi.fn(async () => {
      throw new Error('Blocked by adblocker');
    });
    const client = createAnalyticsClient({
      apiKey: 'phc_live_token',
      loader: failingLoader,
      scheduleInit: (fn) => fn(),
    });

    expect(() => {
      client.init({ enabled: true });
      client.trackEvent('pack_opened', { pack_id: 'world-countries' });
    }).not.toThrow();

    await vi.waitFor(() => expect(failingLoader).toHaveBeenCalledTimes(1));

    const throwingPh = createFakePosthog();
    throwingPh.capture.mockImplementation(() => {
      throw new Error('Network offline');
    });
    const client2 = createAnalyticsClient({
      apiKey: 'phc_live_token',
      loader: async () => throwingPh,
      scheduleInit: (fn) => fn(),
    });
    client2.init({ enabled: true });
    await vi.waitFor(() => expect(throwingPh.init).toHaveBeenCalledTimes(1));
    expect(() => client2.trackEvent('exam_completed', { grade: 5 })).not.toThrow();
  });

  it('classifies deck source into preset, custom_deck, or shared_deck', () => {
    expect(getDeckSource(null)).toBe('preset');
    expect(getDeckSource(undefined)).toBe('preset');
    expect(getDeckSource({ id: 'd1', isShared: false })).toBe('custom_deck');
    expect(getDeckSource({ id: 'd2' })).toBe('custom_deck');
    expect(getDeckSource({ id: 'shared', isShared: true })).toBe('shared_deck');
  });

  it('caps and sanitizes feature ID lists cleanly', () => {
    expect(capFeatureIds(null)).toEqual([]);
    expect(capFeatureIds(undefined)).toEqual([]);

    const mixed = ['', null, 42, 'f-1', 'f-2', 'f-3', 'f-4'];
    expect(capFeatureIds(mixed, 2)).toEqual(['f-1', 'f-2']);

    const many = Array.from({ length: MAX_ANALYTICS_FEATURE_IDS + 10 }, (_, i) => `feat-${i}`);
    const capped = capFeatureIds(new Set(many));
    expect(capped).toHaveLength(MAX_ANALYTICS_FEATURE_IDS);
    expect(capped[0]).toBe('feat-0');
    expect(capped[capped.length - 1]).toBe(`feat-${MAX_ANALYTICS_FEATURE_IDS - 1}`);
  });

  it('extracts coarse non-fingerprinting environment properties', () => {
    const mobileWin = {
      matchMedia: (q) => ({
        matches: q.includes('coarse') || q.includes('standalone'),
      }),
      devicePixelRatio: 2.75,
    };
    const mobileNav = { onLine: false, standalone: false };
    expect(getEnvironmentProps(mobileWin, mobileNav)).toEqual({
      pointer_type: 'coarse',
      display_mode: 'standalone',
      dpr_bucket: '3x+',
      is_offline: true,
    });

    const desktopWin = {
      matchMedia: () => ({ matches: false }),
      devicePixelRatio: 1,
    };
    const desktopNav = { onLine: true };
    expect(getEnvironmentProps(desktopWin, desktopNav)).toEqual({
      pointer_type: 'fine',
      display_mode: 'browser',
      dpr_bucket: '1x',
      is_offline: false,
    });

    expect(
      getEnvironmentProps(
        { matchMedia: () => ({ matches: false }), devicePixelRatio: 2 },
        { onLine: true }
      ).dpr_bucket
    ).toBe('2x');
  });

  it('allow-lists UTM campaign parameters and external referrer domains only', () => {
    expect(
      extractSafeAttribution(
        {
          origin: 'https://example.github.io',
          search: '?utm_source=reddit&utm_medium=social&utm_campaign=erettsegi&email=user@test.com&fbclid=xyz',
        },
        'https://www.reddit.com/r/hungary/comments/12345?secret=1'
      )
    ).toEqual({
      utm_source: 'reddit',
      utm_medium: 'social',
      utm_campaign: 'erettsegi',
      referrer_domain: 'www.reddit.com',
    });

    // Same-origin referrer is ignored
    expect(
      extractSafeAttribution(
        { origin: 'https://example.github.io', search: '' },
        'https://example.github.io/learning-helpers/#/profile'
      )
    ).toEqual({});

    // Invalid referrer and whitespace-only UTM are ignored
    expect(
      extractSafeAttribution(
        { origin: 'https://example.com', search: '?utm_source=%20%20' },
        'not-a-url'
      )
    ).toEqual({});
  });

  it('attaches allow-listed attribution once on the first pageview and merges environment context', async () => {
    const fakePh = createFakePosthog();
    const client = createAnalyticsClient({
      apiKey: 'phc_live_token',
      releaseChannel: 'prod',
      loader: async () => fakePh,
      scheduleInit: (fn) => fn(),
      getLocation: () => ({
        origin: 'https://example.github.io',
        pathname: '/learning-helpers/',
        search: '?utm_source=facebook&token=should-strip',
      }),
      getReferrer: () => 'https://l.facebook.com/l.php?u=secret',
      getContext: () => ({
        pointer_type: 'coarse',
        display_mode: 'browser',
        dpr_bucket: '2x',
        is_offline: false,
      }),
    });

    client.init({ enabled: true });
    await vi.waitFor(() => expect(fakePh.init).toHaveBeenCalledTimes(1));

    client.trackPageview({ view: 'subject', subjectId: 'geography' });
    client.trackPageview({ view: 'workspace', subjectId: 'geography', packId: 'hungary-counties' });

    expect(fakePh.capture).toHaveBeenCalledTimes(2);
    expect(fakePh.capture.mock.calls[0][1]).toMatchObject({
      release_channel: 'prod',
      pointer_type: 'coarse',
      display_mode: 'browser',
      dpr_bucket: '2x',
      is_offline: false,
      utm_source: 'facebook',
      referrer_domain: 'l.facebook.com',
    });
    expect(fakePh.capture.mock.calls[0][1].token).toBeUndefined();

    // Second pageview keeps context but does NOT re-attach attribution
    expect(fakePh.capture.mock.calls[1][1]).toMatchObject({
      pointer_type: 'coarse',
      is_offline: false,
    });
    expect(fakePh.capture.mock.calls[1][1].utm_source).toBeUndefined();
    expect(fakePh.capture.mock.calls[1][1].referrer_domain).toBeUndefined();
  });

  it('scrubs URLs, deck hashes, queries, and emails from anonymous error messages', () => {
    const scrubbed = sanitizeErrorText(
      'Failed loading https://example.com/a.js?k=1 for user@example.com #deck=secretPayload123'
    );
    expect(scrubbed).not.toContain('example.com');
    expect(scrubbed).not.toContain('user@example.com');
    expect(scrubbed).not.toContain('secretPayload123');
    expect(scrubbed).toContain('[url]');
    expect(scrubbed).toContain('[email]');
    expect(scrubbed).toContain('#deck=[redacted]');

    expect(sanitizeErrorText('x'.repeat(300), 40)).toHaveLength(40);
    expect(sanitizeErrorText('')).toBe('Unknown error');
  });

  it('deduplicates, caps anonymous errors at 5 per session, and uninstalls global handlers', async () => {
    const fakePh = createFakePosthog();
    const client = createAnalyticsClient({
      apiKey: 'phc_live_token',
      loader: async () => fakePh,
      scheduleInit: (fn) => fn(),
    });
    client.init({ enabled: true });
    await vi.waitFor(() => expect(fakePh.init).toHaveBeenCalledTimes(1));

    const listeners = {};
    const fakeWin = {
      addEventListener: vi.fn((type, fn) => {
        listeners[type] = fn;
      }),
      removeEventListener: vi.fn((type, fn) => {
        if (listeners[type] === fn) delete listeners[type];
      }),
    };

    const cleanup = client.installErrorHandlers(fakeWin);
    expect(fakeWin.addEventListener).toHaveBeenCalledTimes(2);

    // Duplicate window error counted once
    listeners.error({ message: 'Chunk failed https://x.test/chunk.js' });
    listeners.error({ message: 'Chunk failed https://x.test/chunk.js' });
    listeners.unhandledrejection({ reason: new Error('Promise failed for me@mail.hu') });

    expect(fakePh.capture).toHaveBeenCalledTimes(2);
    expect(fakePh.capture.mock.calls[0][0]).toBe('app_error');
    expect(fakePh.capture.mock.calls[0][1]).toMatchObject({
      error_type: 'uncaught_error',
      source: 'window',
      message: 'Chunk failed [url]',
    });
    expect(fakePh.capture.mock.calls[1][1]).toMatchObject({
      error_type: 'unhandled_rejection',
      source: 'promise',
      message: 'Promise failed for [email]',
    });

    // Cap at 5 total errors per session
    for (let i = 0; i < 6; i += 1) {
      client.trackError({ errorType: 'runtime', source: 'app', message: `err-${i}` });
    }
    expect(fakePh.capture).toHaveBeenCalledTimes(5);

    cleanup();
    expect(fakeWin.removeEventListener).toHaveBeenCalledTimes(2);
    expect(listeners.error).toBeUndefined();
    expect(listeners.unhandledrejection).toBeUndefined();
  });

  it('buckets gesture FPS samples accurately and flags sub-30 FPS regressions', () => {
    expect(summarizeGesturePerf({ frames: 0, totalDeltaMs: 1000 })).toBeNull();
    expect(summarizeGesturePerf({ frames: 30, totalDeltaMs: 0 })).toBeNull();

    expect(
      summarizeGesturePerf({ frames: 60, slowFrames: 0, totalDeltaMs: 1000 })
    ).toEqual({
      fps_bucket: '60+',
      dropped_below_30fps: false,
      slow_frame_pct: 0,
      sample_frames: 60,
    });

    expect(
      summarizeGesturePerf({ frames: 50, slowFrames: 2, totalDeltaMs: 1000 })
    ).toEqual({
      fps_bucket: '45-54',
      dropped_below_30fps: false,
      slow_frame_pct: 4,
      sample_frames: 50,
    });

    expect(
      summarizeGesturePerf({ frames: 40, slowFrames: 10, totalDeltaMs: 1000 })
    ).toEqual({
      fps_bucket: '30-44',
      dropped_below_30fps: true,
      slow_frame_pct: 25,
      sample_frames: 40,
    });

    expect(
      summarizeGesturePerf({ frames: 20, slowFrames: 20, totalDeltaMs: 1000 })
    ).toEqual({
      fps_bucket: '<30',
      dropped_below_30fps: true,
      slow_frame_pct: 100,
      sample_frames: 20,
    });
  });
});
