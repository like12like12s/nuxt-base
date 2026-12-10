<template>
  <template v-if="loading">
    <span class="nb-skeleton-sr" role="status">{{ text }}</span>
    <!-- display:contents: the masked markup lays out exactly where the real content will (same grid/flex parent) -->
    <div ref="root" class="nb-skeleton" aria-busy="true" aria-hidden="true" inert>
      <slot />
    </div>
  </template>
  <slot v-else />
</template>

<script setup lang="ts">
// Skeleton derived from the real component (t3729): wrap the real markup and feed it placeholder data while pending
// (skeletonItems(sample, n)); every text run, control and media box turns into a grey block of its own size, so the
// placeholder cannot differ in shape from what replaces it and nothing moves when the data lands. Self-contained (the
// masking CSS is below, unscoped) so the ~/.dev-mem/templates mirror works in plain Vue apps too.
// Text runs are painted through the CSS Custom Highlight API (the grey follows each line of glyphs, like the real text);
// browsers without it get the text's parent element filled instead (data-skeleton-text). Only attributes are added -
// the DOM Vue owns is never restructured. Rules: ui-rules-always/references/loading-and-stability.md.
//   <Skeleton :loading="pending"><Row v-for="r in pending ? skeletonItems(SAMPLE, 5) : rows" :key="r.id" :row="r" /></Skeleton>
// Placeholder rows are real mounted components: keep their side effects off sample data (no per-row fetch, no real
// image src - inert blocks input, not network or onMounted). Loading -> loaded remounts the rows (a new subtree).
// Borders that fall back to currentColor turn transparent with the text; give frames an explicit border colour.
import { computed, inject, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ loading?: boolean; label?: string }>(), { loading: true, label: undefined })
const nb = inject<{ loading?: string }>('nb-labels', {})
const text = computed(() => props.label ?? nb.loading ?? 'กำลังโหลด…')
const root = ref<HTMLElement | null>(null)

type HighlightRegistry = { get(k: string): { add(r: Range): void; delete(r: Range): void } | undefined; set(k: string, h: unknown): void }
const registry = (): HighlightRegistry | null => {
  const css = (globalThis as { CSS?: { highlights?: HighlightRegistry } }).CSS
  return css?.highlights && typeof (globalThis as { Highlight?: unknown }).Highlight === 'function' ? css.highlights : null
}
let ranges: Range[] = []
function clear() {
  const reg = registry()
  for (const r of ranges) reg?.get('nb-skeleton')?.delete(r)
  ranges = []
}
function mark() {
  clear()
  const el = root.value
  if (!el || !props.loading) return
  const reg = registry()
  let hl = reg?.get('nb-skeleton')
  if (reg && !hl) { hl = new (globalThis as unknown as { Highlight: new () => NonNullable<typeof hl> }).Highlight(); reg.set('nb-skeleton', hl) }
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue || !n.nodeValue.trim()) continue
    if (hl) { const r = document.createRange(); r.selectNodeContents(n); hl.add(r); ranges.push(r) }
    else n.parentElement?.setAttribute('data-skeleton-text', '')
  }
}
onMounted(mark)
onUpdated(mark)
watch(() => props.loading, () => nextTick(mark))
onBeforeUnmount(clear)
</script>

<style>
.nb-skeleton { display: contents; }
.nb-skeleton-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
/* <Skeleton> (t3729): the real component rendered with placeholder data, masked. Text turns transparent and every
 * text run (Custom Highlight API; fallback: its parent element), control and media box gets a grey fill of its own
 * size; frames (explicit border colours, card backgrounds) stay, so the skeleton has the loaded layout's exact shape. */
.nb-skeleton * { color: transparent !important; caret-color: transparent; text-decoration-color: transparent !important; pointer-events: none; user-select: none; }
.nb-skeleton :where(button, input, select, textarea, img, svg, video, canvas, progress, meter, [data-skeleton-text], [data-skeleton-block]) {
  background-color: var(--color-skeleton, rgb(113 113 122 / 0.28)) !important; box-shadow: none !important;
  animation: nb-skeleton-pulse 1.6s ease-in-out infinite;
}
.nb-skeleton :where([data-skeleton-text]:not(button, input, select, textarea)) { border-radius: 0.25rem; }
.nb-skeleton :where(img, video) { object-position: -99999px 0; }
.nb-skeleton svg * { fill: transparent !important; stroke: transparent !important; }
.nb-skeleton ::placeholder { color: transparent; }
::highlight(nb-skeleton) { background-color: var(--color-skeleton, rgb(113 113 122 / 0.28)); color: transparent; }
@keyframes nb-skeleton-pulse { 50% { opacity: 0.55; } }
@media (prefers-reduced-motion: reduce) { .nb-skeleton * { animation: none !important; } }
</style>
