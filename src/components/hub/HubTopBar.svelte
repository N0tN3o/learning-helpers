<script>
  import { EDUCATION_LEVELS } from '../../data/educationLevels.js';
  import { t } from '../../i18n/index.js';

  let {
    title,
    subtitle,
    showBackToSubjects = false,
    isProfileView = false,
    icon = 'globe',
    selectedLevel = 'all',
    theme = 'light',
    colorblindMode = false,
    onBackToSubjects,
    onOpenProfile,
    onBackFromProfile,
    onToggleTheme,
    onToggleColorblind,
  } = $props();

  let isDark = $derived(theme === 'dark');
  let levelShort = $derived(
    EDUCATION_LEVELS[selectedLevel] ? t(EDUCATION_LEVELS[selectedLevel].shortKey) : ''
  );
</script>

<header class="hub-topbar">
  <div class="hub-topbar-inner">
    <div class="hub-brand">
      {#if isProfileView}
        <button
          type="button"
          class="btn btn--secondary btn--xs"
          onclick={() => onBackFromProfile?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-corner-up-left"></use>
          </svg>
          <span>{t('profile.backToHub')}</span>
        </button>
      {:else if showBackToSubjects}
        <button
          type="button"
          class="btn btn--secondary btn--xs"
          onclick={() => onBackToSubjects?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-corner-up-left"></use>
          </svg>
          <span>{t('hub.backToSubjects')}</span>
        </button>
      {/if}
      <div class="brand-icon" aria-hidden="true">
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href={`#icon-${icon}`}></use>
        </svg>
      </div>
      <div class="hub-brand-titles">
        <h1 class="hub-title truncate">{title}</h1>
        <p class="hub-subtitle truncate">{subtitle}</p>
      </div>
    </div>

    <div class="hub-utils">
      <button
        type="button"
        class={['hub-profile-btn', isProfileView && 'is-active']}
        aria-current={isProfileView ? 'page' : undefined}
        title={t('profile.title')}
        onclick={() => (isProfileView ? onBackFromProfile?.() : onOpenProfile?.())}
      >
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-user"></use>
        </svg>
        <span class="hub-profile-label">{t('hub.profileBtn')}</span>
        {#if levelShort && selectedLevel !== 'all'}
          <span class="hub-profile-level">{levelShort}</span>
        {/if}
      </button>

      <button
        type="button"
        class={['hub-cb-btn', colorblindMode && 'is-active']}
        aria-pressed={String(colorblindMode)}
        title={t('header.colorblindToggleTitle')}
        aria-label={t('header.colorblindToggleTitle')}
        onclick={() => onToggleColorblind?.()}
      >
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href="#icon-eye"></use>
        </svg>
        <span class="hub-cb-label">{t('hub.colorblindShort')}</span>
      </button>

      <button
        type="button"
        class="icon-btn icon-btn--util"
        aria-pressed={String(isDark)}
        title={t('header.themeToggleTitle')}
        aria-label={t('header.themeToggleTitle')}
        onclick={() => onToggleTheme?.()}
      >
        <svg class="ui-icon" aria-hidden="true" focusable="false">
          <use href={isDark ? '#icon-sun' : '#icon-moon'}></use>
        </svg>
      </button>
    </div>
  </div>
</header>

<style>
  .hub-topbar {
    position: sticky;
    top: 0;
    z-index: var(--z-header);
    background-color: var(--panel-bg);
    border-bottom: 1px solid var(--border-subtle);
  }

  .hub-topbar-inner {
    max-width: 72rem;
    margin: 0 auto;
    padding: 0.75rem 1.25rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .hub-brand {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
  }

  .hub-brand-titles {
    min-width: 0;
  }

  .hub-title {
    font-size: 1rem;
    font-weight: 700;
    color: var(--text-strong);
    letter-spacing: -0.015em;
    line-height: 1.25;
  }

  .hub-subtitle {
    font-size: 0.78rem;
    color: var(--text-secondary);
    line-height: 1.35;
  }

  .hub-utils {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-shrink: 0;
  }

  .hub-profile-btn,
  .hub-cb-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    height: 2rem;
    padding: 0 0.65rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-subtle);
    color: var(--text-secondary);
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }

  .hub-profile-btn:hover,
  .hub-cb-btn:hover {
    background-color: var(--surface-muted);
    color: var(--text-primary);
  }

  .hub-profile-btn.is-active,
  .hub-cb-btn.is-active {
    background-color: var(--accent-sky-bg);
    border-color: var(--accent-sky-border);
    color: var(--accent-sky-text);
    box-shadow: 0 0 0 1px var(--accent-sky-border);
  }

  .hub-profile-btn .ui-icon,
  .hub-cb-btn .ui-icon {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
  }

  .hub-profile-level {
    font-size: 0.68rem;
    font-weight: 700;
    padding: 0.08rem 0.38rem;
    border-radius: var(--radius-sm);
    background-color: var(--accent-indigo-bg);
    color: var(--accent-indigo-text);
  }

  @media (max-width: 640px) {
    .hub-profile-level,
    .hub-cb-label {
      display: none;
    }

    .hub-cb-btn {
      padding: 0 0.5rem;
    }
  }

  @media (max-width: 440px) {
    .hub-profile-label {
      display: none;
    }

    .hub-profile-btn {
      padding: 0 0.5rem;
    }
  }
</style>
