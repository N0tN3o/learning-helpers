/**
 * Central feature-rollout & content-visibility configuration.
 *
 * Stages:
 * - 'prod' : Enabled in both development and deployed production builds
 * - 'dev'  : Enabled only in local dev (`npm run dev`) and dev builds (`npm run build:dev`)
 * - 'off'  : Disabled in all environments
 */
export const RELEASE_CONFIG = {
  features: {
    // Opt-in ?perf=1 mobile/desktop performance profiler overlay
    perfLab: 'dev',
    // Subject Hub / Suite Landing shell & hash routing
    suiteHub: 'prod',
  },

  // Subject visibility by subject ID
  subjects: {
    geography: 'prod',
  },

  // Exam track / curriculum visibility by track ID
  examTracks: {
    'hu-erettsegi-geo': 'prod',
  },

  // Pack visibility by pack ID (future subjects & exam tracks follow the same stages)
  packs: {
    'world-landforms-101': 'prod',
    'world-landforms-erettsegi': 'prod',
    'world-hydrography-20': 'prod',
    'world-erettsegi-combined': 'prod',
    'europe-countries': 'prod',
    'europe-capitals': 'prod',
    'hungary-physical': 'prod',
    'hungary-counties': 'prod',
    'hungary-county-seats': 'prod',
    'world-countries': 'prod',
    'world-capitals': 'prod',
  },
};

export function isStageEnabled(stage, channel) {
  if (stage === 'prod') return true;
  if (stage === 'dev') return channel === 'dev';
  return false;
}
