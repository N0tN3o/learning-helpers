<script>
  import { t } from '../../i18n/index.js';

  let { ws, onClose } = $props();

  let isOpen = $derived(ws.activeModal === 'shortcuts');
</script>

{#if isOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    id="shortcuts-modal"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    aria-labelledby="shortcuts-modal-title"
    tabindex="-1"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose?.();
    }}
  >
    <div class="modal-card shortcuts-modal-card">
      <div class="modal-header">
        <button
          id="btn-shortcuts-close"
          type="button"
          class="modal-close-btn"
          aria-label={t('modal.close')}
          onclick={() => onClose?.()}
        >
          <svg class="ui-icon" aria-hidden="true" focusable="false">
            <use href="#icon-x"></use>
          </svg>
        </button>
        <h2 id="shortcuts-modal-title" class="modal-title">{t('shortcuts.title')}</h2>
        <p class="modal-subtitle">{t('shortcuts.subtitle')}</p>
      </div>
      <div class="modal-body">
        <div class="shortcuts-list">
          <div class="shortcut-row">
            <span class="shortcut-keys"><kbd>H</kbd></span>
            <span>{t('shortcuts.hint')}</span>
          </div>
          <div class="shortcut-row">
            <span class="shortcut-keys"><kbd>S</kbd></span>
            <span>{t('shortcuts.skip')}</span>
          </div>
          <div class="shortcut-row">
            <span class="shortcut-keys"><kbd>B</kbd></span>
            <span>{t('shortcuts.revisit')}</span>
          </div>
          <div class="shortcut-row">
            <span class="shortcut-keys"><kbd>F</kbd></span>
            <span>{t('shortcuts.focus')}</span>
          </div>
          <div class="shortcut-row">
            <span class="shortcut-keys"><kbd>1</kbd>–<kbd>4</kbd></span>
            <span>{t('shortcuts.choices')}</span>
          </div>
          <div class="shortcut-row">
            <span class="shortcut-keys"><kbd>+</kbd> / <kbd>-</kbd> / <kbd>0</kbd></span>
            <span>{t('shortcuts.zoom')}</span>
          </div>
          <div class="shortcut-row">
            <span class="shortcut-keys"><kbd>?</kbd></span>
            <span>{t('shortcuts.help')}</span>
          </div>
          <div class="shortcut-row">
            <span class="shortcut-keys"><kbd>Esc</kbd></span>
            <span>{t('shortcuts.escape')}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
{/if}
