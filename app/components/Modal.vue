<script setup lang="ts">
// Dialog shell — shared template (zinc palette since t393): Esc closes, scrolls when tall, aria, `wide` like components-react/modal.tsx.
// Focus: the [autofocus] control or the first one on open, Tab stays inside, back to the opener on close (FocusTrap).
// explicit sibling import for plain-Vite consumers of the template mirror (t2510).
import FocusTrap from './FocusTrap.vue'

withDefaults(defineProps<{ modelValue: boolean; wide?: boolean; label?: string }>(), { wide: false })
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

function close() { emit('update:modelValue', false) }
</script>

<template>
  <Teleport to="body">
    <div v-if="modelValue" class="fixed inset-0 z-50 flex items-center justify-center">
      <div class="absolute inset-0 bg-black/60" @click="close" />
      <FocusTrap
        :aria-label="label"
        class="relative bg-zinc-900 border border-zinc-800 rounded-xl p-6 w-full mx-4 max-h-[85vh] overflow-y-auto shadow-xl"
        :class="wide ? 'max-w-2xl' : 'max-w-md'"
        @escape="close"
      >
        <slot :close="close" />
      </FocusTrap>
    </div>
  </Teleport>
</template>
