<template>
  <!-- overflow-x-auto: many tabs scroll sideways on phones instead of wrapping/clipping (from pilot t211) -->
  <div ref="root" role="tablist" class="flex gap-1 border-b border-zinc-800 mb-4 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    <button
      v-for="tab in tabs"
      :key="tab.value"
      type="button"
      role="tab"
      :aria-selected="modelValue === tab.value"
      :tabindex="modelValue === tab.value ? 0 : -1"
      :class="modelValue === tab.value ? 'text-zinc-100 border-zinc-100' : 'text-zinc-400 border-transparent hover:text-zinc-300'"
      class="shrink-0 whitespace-nowrap px-3 h-9 text-sm font-medium border-b-2 -mb-px transition-colors"
      @click="emit('update:modelValue', tab.value)"
      @keydown.right.prevent="step(1)"
      @keydown.left.prevent="step(-1)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
// WAI-ARIA tablist: role/aria-selected, roving tabindex (one Tab stop), arrow keys move the selection and focus
// follows it — ported back from roomfit (t2110).
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain Vite consumers (t2109).
import { nextTick, ref } from 'vue'

const props = defineProps<{
  tabs: { label: string; value: string }[]
  modelValue: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const root = ref<HTMLElement | null>(null)
async function step(d: number) {
  const i = props.tabs.findIndex((t) => t.value === props.modelValue)
  const next = props.tabs[(i + d + props.tabs.length) % props.tabs.length]
  if (!next) return
  emit('update:modelValue', next.value)
  await nextTick()
  root.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
}
</script>
