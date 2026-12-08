<template>
  <!-- "How to read" affordance for pages whose tables encode meaning in
       color/shape (badges, dots, pills): a small header button opening a
       popover whose rows demonstrate with the page's real cell styles
       instead of describing them in prose. Body = one <li> per row.
       Origin: PrintQ roles permission strip (2026-09-08). -->
  <div ref="root" class="relative inline-block">
    <button
      type="button"
      class="inline-flex h-8 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100"
      :aria-expanded="open"
      @click="open = !open"
    >
      <HelpCircle class="size-4" />
      {{ label }}
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        ref="panel"
        role="dialog"
        :aria-label="title"
        class="fixed z-[250] w-80 max-w-[calc(100vw-16px)] rounded-lg border border-zinc-800 bg-zinc-900 p-4 shadow-xl"
        :style="pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { left: '0px', top: '0px', visibility: 'hidden' }"
      >
        <p class="mb-3 text-sm font-medium text-zinc-100">{{ title }}</p>
        <ul class="space-y-2.5 text-xs text-zinc-400">
          <slot />
        </ul>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports (t2511).
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { HelpCircle } from 'lucide-vue-next'

// The panel is teleported to <body> with position:fixed — absolute inside the button it was clipped by any
// overflow:hidden/auto ancestor (table headers in scroll panes, t3424). Click-away/Esc/scroll/resize listeners
// exist only while open; the old click-away listener was added per mount and never removed, and matched any
// `div.relative.inline-block` on the page instead of this popover (t3424).
// Placement: below the button, right edges aligned, clamped to the viewport, flipped above when there is no room.
withDefaults(defineProps<{ title: string; label?: string }>(), {
  label: 'How to read',
})
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const pos = ref<{ left: number; top: number } | null>(null)
let frame = 0
let listening = false

function position() {
  frame = 0
  const r = root.value?.getBoundingClientRect()
  const p = panel.value
  if (!r || !p) return
  const w = p.offsetWidth
  const h = p.offsetHeight
  const vw = window.innerWidth
  const vh = window.innerHeight
  const left = Math.min(Math.max(r.right - w, 8), Math.max(8, vw - 8 - w))
  const above = r.bottom + 8 + h > vh - 8 && r.top - 8 - h >= 8
  pos.value = { left, top: above ? r.top - 8 - h : r.bottom + 8 }
}
function schedule() { if (!frame) frame = requestAnimationFrame(position) }

function onDoc(e: Event) {
  const t = e.target as Node
  if (root.value?.contains(t) || panel.value?.contains(t)) return
  open.value = false
}
function onKey(e: Event) { if ((e as KeyboardEvent).key === 'Escape') open.value = false }

function listen(on: boolean) {
  if (on === listening) return
  listening = on
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('click', onDoc)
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
onBeforeUnmount(() => listen(false))
</script>
