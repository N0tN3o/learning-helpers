export function createHubState(initial = {}) {
  let route = $state(initial.route || null);
  let selectedLevel = $state(initial.selectedLevel || 'all');
  let practiceTier = $state(initial.practiceTier || 'easy');
  let theme = $state(initial.theme || 'light');
  let colorblindMode = $state(Boolean(initial.colorblindMode));
  let analyticsEnabled = $state(initial.analyticsEnabled !== false);
  let revision = $state(0);

  return {
    get route() {
      return route;
    },
    set route(val) {
      route = val;
    },
    get selectedLevel() {
      return selectedLevel;
    },
    set selectedLevel(val) {
      selectedLevel = val;
    },
    get practiceTier() {
      return practiceTier;
    },
    set practiceTier(val) {
      practiceTier = val || 'easy';
    },
    get theme() {
      return theme;
    },
    set theme(val) {
      theme = val;
    },
    get colorblindMode() {
      return colorblindMode;
    },
    set colorblindMode(val) {
      colorblindMode = Boolean(val);
    },
    get analyticsEnabled() {
      return analyticsEnabled;
    },
    set analyticsEnabled(val) {
      analyticsEnabled = Boolean(val);
    },
    get revision() {
      return revision;
    },
    bump() {
      revision += 1;
    },
  };
}
