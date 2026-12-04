<template>
  <input
    :type="type"
    :value="modelValue"
    :placeholder="placeholder"
    :disabled="disabled"
    :min="min"
    :max="max"
    @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    class="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 h-9 text-sm text-zinc-200 placeholder-zinc-400 focus:outline-none focus-visible:border-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-500/40 transition disabled:opacity-50"
  />
</template>

<script setup lang="ts">
// min/max pass through to the native attribute (number bounds, month ceilings) — ported back from dcasim (t2153).
defineProps<{
  modelValue: string | number
  type?: 'text' | 'number' | 'month' | 'search' | 'email' | 'password'
  placeholder?: string
  disabled?: boolean
  min?: string | number
  max?: string | number
}>()
defineEmits<{ 'update:modelValue': [value: string] }>()
</script>
