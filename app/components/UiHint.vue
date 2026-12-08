<script setup lang="ts">
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports (t2511).
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
// UiHint — "!" icon opening a small popup bubble (the CMS items-editor tooltip
// look, without its radix dependency): click to toggle, click-outside/Esc to
// close. The bubble is clamped to the viewport (arrow re-aimed at the icon)
// so a field near the left edge — settings' Database — can't fall off-screen.
// It is teleported to <body> with position:fixed — absolute inside the icon it was clipped by any
// overflow:hidden/auto ancestor (form panes, table cells), same as the old Tooltip (t2546, t3424); it flips below
// the icon when there is no room above. Document/window listeners exist only while open (t3424).
defineProps<{ message: string }>()
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const bubble = ref<HTMLElement | null>(null)
const pos = ref<{ left: number; top: number; arrow: number; below: boolean } | null>(null)
let frame = 0
let listening = false

// Position after render (viewport coords): centre the bubble on the icon, clamp to the viewport
// (8px margin), then aim the arrow back at wherever the icon actually ended up.
function position() {
  frame = 0
  const r = root.value?.getBoundingClientRect()
  const b = bubble.value
  if (!r || !b) return
  const w = b.offsetWidth
  const h = b.offsetHeight
  const vw = window.innerWidth
  const vh = window.innerHeight
  const iconCenter = r.left + r.width / 2
  const left = Math.min(Math.max(iconCenter - w / 2, 8), Math.max(8, vw - 8 - w))
  const below = r.top - 8 - h < 8 && r.bottom + 8 + h <= vh - 8
  pos.value = {
    left,
    top: below ? r.bottom + 8 : r.top - 8 - h,
    arrow: Math.min(Math.max(iconCenter - left, 10), w - 10),
    below,
  }
}
function schedule() { if (!frame) frame = requestAnimationFrame(position) }

function toggle() { open.value = !open.value }
function onDoc(e: Event) {
  const t = e.target as Node
  if (root.value?.contains(t) || bubble.value?.contains(t)) return
  open.value = false
}
function onKey(e: Event) {
  if ((e as KeyboardEvent).key === 'Escape') open.value = false
}

function listen(on: boolean) {
  if (on === listening) return
  listening = on
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('mousedown', onDoc)
  window[method]('keydown', onKey)
  window[method]('resize', schedule)
  // capture: reposition on any ancestor's scroll, not just the window's
  document[method]('scroll', schedule, { capture: true, passive: true } as AddEventListenerOptions)
  if (!on && frame) { cancelAnimationFrame(frame); frame = 0 }
}

watch(open, async (v) => {
  listen(v)
  if (!v) { pos.value = null; return }
  await nextTick()
  position()
})
onBeforeUnmount(() => listen(false))
</script>

<template>
  <span ref="root" class="relative inline-flex">
    <button
      type="button"
      class="text-zinc-400 dark:text-zinc-500 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
      :aria-expanded="open"
      aria-label="info"
      @click="toggle"
    >
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
    </button>
    <Teleport to="body">
      <transition name="hint">
        <span
          v-if="open"
          ref="bubble"
          role="tooltip"
          class="fixed z-[250] w-56 max-w-[70vw] rounded-lg bg-zinc-900 dark:bg-zinc-100 px-3 py-2 text-[11px] leading-snug text-zinc-100 dark:text-zinc-900 shadow-lg text-left whitespace-normal"
          :style="pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { left: '0px', top: '0px', visibility: 'hidden' }"
        >
          {{ message }}
          <span
            class="absolute -translate-x-1/2 border-4 border-transparent"
            :class="pos?.below ? 'bottom-full -mb-1 border-b-zinc-900 dark:border-b-zinc-100' : 'top-full -mt-1 border-t-zinc-900 dark:border-t-zinc-100'"
            :style="pos ? { left: `${pos.arrow}px` } : undefined"
          />
        </span>
      </transition>
    </Teleport>
  </span>
</template>

<style scoped>
.hint-enter-active, .hint-leave-active { transition: opacity 0.12s ease; }
.hint-enter-from, .hint-leave-to { opacity: 0; }
</style>
