export function createHubState(initial = {}) {
  let route = $state(initial.route || null);
  let selectedLevel = $state(initial.selectedLevel || 'all');
  let theme = $state(initial.theme || 'light');
  let colorblindMode = $state(Boolean(initial.colorblindMode));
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
    get revision() {
      return revision;
    },
    bump() {
      revision += 1;
    },
  };
}
