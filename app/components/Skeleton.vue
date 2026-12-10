<template>
  <template v-if="loading">
    <span class="sr-only" role="status">{{ text }}</span>
    <!-- display:contents: the masked markup lays out exactly where the real content will (same grid/flex parent) -->
    <div ref="root" class="nb-skeleton contents" aria-busy="true" aria-hidden="true" inert>
      <slot />
    </div>
  </template>
  <slot v-else />
</template>

<script setup lang="ts">
// Skeleton derived from the real component (t3729): wrap the real markup and feed it placeholder data while pending
// (skeletonItems(sample, n)); every text run, control and media box turns into a grey block of its own size, so the
// placeholder cannot differ in shape from what replaces it and nothing moves when the data lands.
// Text runs are painted through the CSS Custom Highlight API (the grey follows each line of glyphs, like the real text);
// browsers without it get the text's parent element filled instead (data-skeleton-text). Only attributes are added -
// the DOM Vue owns is never restructured. Masking CSS: base.css (.nb-skeleton). Rules: ui-rules-always/references/loading-and-stability.md.
//   <Skeleton :loading="pending"><Row v-for="r in pending ? skeletonItems(SAMPLE, 5) : rows" :key="r.id" :row="r" /></Skeleton>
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
