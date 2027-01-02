<script lang="ts">
// Was the last input a touch? A tap also sends mouseenter and focus, and nothing ends either until the next tap
// elsewhere, so the bubble would stay on the page. Kept per document, not per tooltip: a dialog that closes after a
// tap gives the focus back to the button that opened it. One pair of listeners for all tooltips, added by the first.
let touched = false
// Any pointer, for focus: only the keyboard shows the bubble by focus (like :focus-visible). A closing dialog gives the
// focus back to the clicked icon button, and nothing would end that bubble once the mouse has left.
let pointed = false
let tracking = false
function trackInput() {
  if (tracking) return
  tracking = true
  document.addEventListener('pointerdown', (e) => { touched = e.pointerType === 'touch'; pointed = true }, { capture: true, passive: true })
  document.addEventListener('keydown', () => { touched = pointed = false }, { capture: true, passive: true })
}
</script>

<script setup lang="ts">
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports (t2511).
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
// Tooltip — visible label for icon-only controls: shows on hover AND keyboard focus,
// unlike native title= which does not cover focus. Not after a touch: see `touched`.
// The trigger should carry the same text as aria-label (IconButton wires both).
// Rule t1308: every icon-only button/link needs a tooltip + aria-label.
//
// The bubble is teleported to <body> with position:fixed — an absolute bubble inside the trigger was
// clipped by any overflow:hidden/auto ancestor (scroll panes, media bins, table cells, t2546).
// It only exists while shown: nothing at rest, so a page of 200 row actions pays for no listeners
// and no layout reads until one is hovered/focused (the old per-instance document scroll/resize
// listeners forced a layout read per instance on every scroll, t2546).
//
// Positioning (viewport coords): centred on the trigger, clamped to the viewport on both axes and
// flipped to the other side when there is no room (t1307 follow-up, t1329). Width is capped at
// min(20rem, viewport - 16px) and long labels wrap, so the clamp always has room (t1325).
// Hidden while the trigger's own menu is open (aria-expanded="true" on the trigger, e.g. a dropdown
// button) so the bubble never sits on top of the open menu.
const props = withDefaults(defineProps<{ label: string; side?: 'top' | 'bottom' }>(), { side: 'top' })

const root = ref<HTMLElement | null>(null)
const tip = ref<HTMLElement | null>(null)
const hovered = ref(false)
const focused = ref(false)
const menuOpen = ref(false)
const pos = ref<{ left: number; top: number } | null>(null) // null until measured: rendered invisible meanwhile
const shown = computed(() => (hovered.value || focused.value) && !menuOpen.value)

let observer: MutationObserver | null = null
let frame = 0
let listening = false

function position() {
  frame = 0
  const r = root.value?.getBoundingClientRect()
  const t = tip.value
  if (!r || !t) return
  const w = t.offsetWidth
  const h = t.offsetHeight
  const vw = window.innerWidth
  const vh = window.innerHeight
  const left = Math.min(Math.max(r.left + r.width / 2 - w / 2, 8), Math.max(8, vw - 8 - w))
  const flipped = props.side === 'top' ? r.top - h - 8 < 0 : r.bottom + h + 8 > vh
  const above = props.side === 'top' ? !flipped : flipped
  const want = above ? r.top - h - 6 : r.bottom + 6
  const top = Math.min(Math.max(want, 8), Math.max(8, vh - 8 - h))
  pos.value = { left, top }
}
// scroll fires many times per frame — one layout read per frame at most
function schedule() { if (!frame) frame = requestAnimationFrame(position) }

function listen(on: boolean) {
  if (on === listening) return
  listening = on
  const method = on ? 'addEventListener' : 'removeEventListener'
  window[method]('resize', schedule)
  document[method]('scroll', schedule, { capture: true, passive: true } as AddEventListenerOptions)
  if (!on && frame) { cancelAnimationFrame(frame); frame = 0 }
}

function trigger(): Element | null { return root.value?.firstElementChild ?? null }
function syncMenu() { menuOpen.value = trigger()?.getAttribute('aria-expanded') === 'true' }

async function update() {
  const active = hovered.value || focused.value
  if (active && !observer) {
    // aria-expanded flips without events near the tooltip (a click opening a menu) — watch while active
    const el = trigger()
    if (el) {
      observer = new MutationObserver(() => { update() })
      observer.observe(el, { attributes: true, attributeFilter: ['aria-expanded'] })
    }
  } else if (!active) {
    observer?.disconnect()
    observer = null
  }
  syncMenu()
  listen(shown.value)
  if (!shown.value) { pos.value = null; return }
  await nextTick()
  position()
}

// comes before mouseenter; a mouse used right after a tap on the same control sends only this one
function onPointerEnter(e: PointerEvent) { touched = e.pointerType === 'touch'; onEnter() }
// a bubble that a mouse or the keyboard opened ends with the tap
function onPointerDown(e: PointerEvent) {
  if (e.pointerType !== 'touch' || !(hovered.value || focused.value)) return
  hovered.value = false
  focused.value = false
  update()
}
function onEnter() { if (touched) return; hovered.value = true; update() }
function onLeave() { hovered.value = false; update() }
function onFocusIn() { if (pointed) return; focused.value = true; update() }
function onFocusOut(e: FocusEvent) {
  if (root.value?.contains(e.relatedTarget as Node | null)) return // focus moved within the trigger
  focused.value = false
  update()
}

onMounted(trackInput)
onBeforeUnmount(() => {
  hovered.value = false
  focused.value = false
  observer?.disconnect()
  observer = null
  listen(false)
})
</script>

<template>
  <span ref="root" class="relative inline-flex" @pointerenter="onPointerEnter" @pointerdown="onPointerDown" @mouseenter="onEnter" @mouseleave="onLeave" @focusin="onFocusIn" @focusout="onFocusOut">
    <slot />
    <Teleport to="body">
      <span
        v-if="shown"
        ref="tip"
        role="tooltip"
        class="pointer-events-none fixed z-[300] w-max max-w-[min(20rem,calc(100vw-16px))] break-words rounded-md bg-zinc-100 px-2 py-1 text-[11px] font-medium text-zinc-900 shadow-lg"
        :style="pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { left: '0px', top: '0px', visibility: 'hidden' }"
      >
        {{ label }}
      </span>
    </Teleport>
  </span>
</template>
