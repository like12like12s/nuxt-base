<script setup lang="ts">
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports (t2511).
import { computed, onMounted, onUnmounted, ref } from 'vue'
import Tooltip from './Tooltip.vue'
// Overflow / action menu — shared template (zinc palette since t393). 2026-10-16 from pilot t219: Esc closes, align prop, aria, 36px trigger, slot close().
// The default icon-only trigger is wrapped in Tooltip + aria-label (t1308, ported back from pilot t2151) — no native
// title=, which covers neither touch nor focus and would double-bubble on top of the real tooltip. A custom #trigger
// (visible text, or a control that brings its own tooltip) skips the wrapper: the bubble is for the icon-only form only.
// t2166: `label` has no prop default — the 'More actions' default applies to the icon-only trigger only. On a custom
// #trigger an implicit default would become the accessible name next to the visible slot text (WCAG 2.5.3 Label-in-Name),
// so aria-label binds only when the consumer passed `label` explicitly.
// Items go in the default slot; call `close()` from the slot after an action. Esc and outside-tap close it.
const props = withDefaults(defineProps<{ align?: 'left' | 'right'; label?: string }>(), { align: 'right' })
const triggerLabel = computed(() => props.label ?? 'More actions')

const open = ref(false)
const el = ref<HTMLElement>()

function onClickOutside(e: Event) {
  if (el.value && !el.value.contains(e.target as Node)) open.value = false
}
function onKey(e: KeyboardEvent) { if (e.key === 'Escape') open.value = false }
onMounted(() => { document.addEventListener('click', onClickOutside); document.addEventListener('keydown', onKey) })
onUnmounted(() => { document.removeEventListener('click', onClickOutside); document.removeEventListener('keydown', onKey) })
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
    <Transition
      enter-from-class="opacity-0 scale-95"
      enter-active-class="transition duration-100"
      leave-to-class="opacity-0 scale-95"
      leave-active-class="transition duration-100"
    >
      <div
        v-if="open"
        role="menu"
        class="absolute top-full z-50 mt-1 min-w-[180px] overflow-hidden rounded-xl border border-zinc-700 bg-zinc-800 py-1 shadow-xl"
        :class="align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'"
      >
        <slot :close="() => (open = false)" />
      </div>
    </Transition>
  </div>
</template>
