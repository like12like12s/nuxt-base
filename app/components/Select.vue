<template>
  <div class="relative">
    <select
      :value="modelValue"
      :aria-label="label"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
      :class="['w-full appearance-none bg-zinc-800 border border-zinc-700 rounded-lg focus:outline-none focus:border-zinc-600 transition', sizes[size]]"
    >
      <slot />
    </select>
    <ChevronDown :class="['absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500 pointer-events-none', chevron[size]]" />
  </div>
</template>

<script setup lang="ts">
// label renders as aria-label only — for selects with no visible <label> next to them (filter bars) (t2108).
// size sm = compact inline (tight rows); geometry only, the surface/border stay the layer standard.
import { ChevronDown } from 'lucide-vue-next'

withDefaults(defineProps<{ modelValue: string | number; label?: string; size?: 'sm' | 'md' }>(), { size: 'md' })
defineEmits<{ 'update:modelValue': [value: string] }>()

const sizes = {
  md: 'px-3 py-2 pr-8 text-sm',
  sm: 'px-2.5 py-1 pr-7 text-xs',
}
const chevron = {
  md: 'right-2.5',
  sm: 'right-2',
}
</script>
