<script>
  let { ws } = $props();

  let tooltipEl = $state(null);
  let posLeft = $state(0);
  let posTop = $state(0);

  let tip = $derived(ws.tooltip);

  $effect(() => {
    if (!tip.visible || !tooltipEl) return;
    const x = tip.x;
    const y = tip.y;
    const pad = 14;
    const rect = tooltipEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = x + pad;
    let top = y + pad;
    if (left + rect.width > vw - 10) left = x - rect.width - pad;
    if (top + rect.height > vh - 10) top = y - rect.height - pad;

    posLeft = Math.max(8, left);
    posTop = Math.max(8, top);
  });
</script>

<div
  id="map-tooltip"
  bind:this={tooltipEl}
  class={['map-tooltip', !tip.visible && 'is-hidden']}
  style:left={`${posLeft}px`}
  style:top={`${posTop}px`}
>
  <div class="tooltip-meta">
    <span id="tooltip-cat" class="tooltip-cat">{tip.catLabel}</span>
    <span id="tooltip-continent" class="tooltip-continent">{tip.continent}</span>
  </div>
  <div id="tooltip-name" class="tooltip-name">{tip.name}</div>
  <div id="tooltip-note" class="tooltip-note">{tip.note}</div>
</div>
