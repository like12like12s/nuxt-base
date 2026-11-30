<template>
  <!-- the label wraps the control so screen readers tie them together (port from modelforge, t192) -->
  <label class="block">
    <span v-if="label" class="text-sm text-zinc-300 block mb-1">{{ label }}</span>
    <p v-if="desc" class="text-xs text-zinc-400 mb-2">{{ desc }}</p>
    <slot />
    <p v-if="error" class="text-xs text-red-400 mt-1">{{ error }}</p>
  </label>
</template>

<script setup lang="ts">
// error = inline validation message under the control — ported back from dcasim (t2153).
defineProps<{ label?: string; desc?: string; error?: string }>()
</script>
