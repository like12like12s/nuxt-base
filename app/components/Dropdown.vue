<script setup lang="ts">
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports (t2511).
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import Tooltip from './Tooltip.vue'
// Overflow / action menu — shared template (zinc palette since t393). 2026-10-16 from pilot t219: Esc closes, align prop, aria, 36px trigger, slot close().
// The default icon-only trigger is wrapped in Tooltip + aria-label (t1308, ported back from pilot t2151) — no native
// title=, which covers neither touch nor focus and would double-bubble on top of the real tooltip. A custom #trigger
// (visible text, or a control that brings its own tooltip) skips the wrapper: the bubble is for the icon-only form only.
// t2166: `label` has no prop default — the 'More actions' default applies to the icon-only trigger only. On a custom
// #trigger an implicit default would become the accessible name next to the visible slot text (WCAG 2.5.3 Label-in-Name),
// so aria-label binds only when the consumer passed `label` explicitly.
// Items go in the default slot; call `close()` from the slot after an action. Esc and outside-tap close it.
//
// The menu is teleported to <body> with position:fixed — an absolute menu inside the trigger was clipped by any
// overflow:hidden/auto ancestor (table rows, scroll panes), same as the old Tooltip (t2546, t3424). Document
// click/keydown/scroll/resize listeners exist only while the menu is open, so a table of row menus costs nothing at rest.
// Placement: below the trigger, aligned to its left or right edge, clamped to the viewport, flipped above when the
// space below is too small.
const props = withDefaults(defineProps<{ align?: 'left' | 'right'; label?: string }>(), { align: 'right' })
const triggerLabel = computed(() => props.label ?? 'More actions')

const open = ref(false)
const el = ref<HTMLElement>()
const menu = ref<HTMLElement | null>(null)
const pos = ref<{ left: number; top: number; above: boolean } | null>(null) // null until measured: invisible meanwhile
let frame = 0
let listening = false

function position() {
  frame = 0
  const r = el.value?.getBoundingClientRect()
  const m = menu.value
  if (!r || !m) return
  const w = m.offsetWidth
  const h = m.offsetHeight
  const vw = window.innerWidth
  const vh = window.innerHeight
  const want = props.align === 'right' ? r.right - w : r.left
  const left = Math.min(Math.max(want, 8), Math.max(8, vw - 8 - w))
  const above = r.bottom + 4 + h > vh - 8 && r.top - 4 - h >= 8
  const top = above ? r.top - 4 - h : r.bottom + 4
  pos.value = { left, top, above }
}
function schedule() { if (!frame) frame = requestAnimationFrame(position) }

function onClickOutside(e: Event) {
  const t = e.target as Node
  if (el.value?.contains(t) || menu.value?.contains(t)) return
  open.value = false
}
function onKey(e: Event) { if ((e as KeyboardEvent).key === 'Escape') open.value = false }

function listen(on: boolean) {
  if (on === listening) return
  listening = on
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('click', onClickOutside)
  document[method]('keydown', onKey)
  window[method]('resize', schedule)
  document[method]('scroll', schedule, { capture: true, passive: true } as AddEventListenerOptions)
  if (!on && frame) { cancelAnimationFrame(frame); frame = 0 }
}

watch(open, async (v) => {
  listen(v)
  if (!v) { pos.value = null; return }
  await nextTick()
  position()
})
// The items go away: hand the focus to the trigger. Sync: a dialog opened by the same click notes who has the focus
// when it renders, which may be before this component does.
watch(open, (v) => {
  if (!v && menu.value?.contains(document.activeElement)) el.value?.querySelector('button')?.focus({ preventScroll: true })
}, { flush: 'sync' })
onBeforeUnmount(() => listen(false))
</script>

<template>
  <div ref="el" class="relative">
    <Tooltip v-if="!$slots.trigger" :label="triggerLabel">
      <button
        type="button"
        :aria-label="triggerLabel"
        :aria-expanded="open"
        class="inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg px-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        :class="open && 'bg-zinc-800 text-zinc-100'"
        @click.stop="open = !open"
      >
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
    </Tooltip>
    <button
      v-else
      type="button"
      :aria-label="label"
      :aria-expanded="open"
      class="inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg px-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
      :class="open && 'bg-zinc-800 text-zinc-100'"
      @click.stop="open = !open"
    >
      <slot name="trigger" />
    </button>
    <Teleport to="body">
      <Transition
        enter-from-class="opacity-0 scale-95"
        enter-active-class="transition duration-100"
        leave-to-class="opacity-0 scale-95"
        leave-active-class="transition duration-100"
      >
        <div
          v-if="open"
          ref="menu"
          role="menu"
          class="fixed z-[250] min-w-[180px] max-w-[calc(100vw-16px)] overflow-hidden rounded-xl border border-zinc-700 bg-zinc-800 py-1 shadow-xl"
          :class="pos?.above ? (align === 'right' ? 'origin-bottom-right' : 'origin-bottom-left') : (align === 'right' ? 'origin-top-right' : 'origin-top-left')"
          :style="pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { left: '0px', top: '0px', visibility: 'hidden' }"
        >
          <slot :close="() => (open = false)" />
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
