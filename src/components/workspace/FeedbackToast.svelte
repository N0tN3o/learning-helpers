<script>
  let { ws } = $props();

  const ICON_BY_TYPE = {
    correct: 'check-circle',
    wrong: 'x-circle',
    info: 'info',
    hint: 'lightbulb',
  };

  let toast = $derived(ws.toast);
  let variant = $derived(ICON_BY_TYPE[toast.type] ? toast.type : 'info');
  let iconName = $derived(ICON_BY_TYPE[variant] || 'info');
</script>

<div
  id="feedback-toast"
  class={['feedback-toast', toast.visible && 'is-visible']}
  role="status"
  aria-live="polite"
>
  <div id="feedback-toast-inner" class={`toast-card toast-card--${variant}`}>
    <span id="feedback-icon" class="toast-icon" aria-hidden="true">
      <svg class="ui-icon" aria-hidden="true" focusable="false">
        <use href={`#icon-${iconName}`}></use>
      </svg>
    </span>
    <div class="toast-content">
      <div id="feedback-title" class="toast-title">{toast.title}</div>
      <div id="feedback-sub" class={['toast-sub', !toast.sub && 'is-hidden']}>{toast.sub}</div>
    </div>
  </div>
</div>
