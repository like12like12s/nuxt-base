<template>
  <div class="relative" v-bind="wrapperAttrs">
    <select
      :aria-label="label"
      v-bind="controlAttrs"
      :value="modelValue"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
      :class="['w-full appearance-none bg-zinc-800 border border-zinc-500 rounded-lg focus:outline-none focus-visible:border-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-500/40 transition disabled:cursor-not-allowed disabled:opacity-50', sizes[size]]"
    >
      <slot />
    </select>
    <ChevronDown :class="['absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500 pointer-events-none', chevron[size]]" />
  </div>
</template>

<script setup lang="ts">
// label is bound before the attrs: after them, an unset label removed the aria-label a consumer passed (t6938).
// label renders as aria-label only — for selects with no visible <label> next to them (filter bars) (t2108).
// size sm = compact inline (tight rows); geometry only, the surface/border stay the layer standard.
// Fallthrough attrs: class/style (layout) stay on the wrapper div; everything else (disabled, name, id,
// required, data-*, aria-*, listeners) lands on the native <select> — on the div, :disabled did nothing
// and the select stayed usable (t2546).
import { computed, useAttrs } from 'vue'
import { ChevronDown } from 'lucide-vue-next'

defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{ modelValue: string | number; label?: string; size?: 'sm' | 'md' }>(), { size: 'md' })
defineEmits<{ 'update:modelValue': [value: string] }>()

// Split in script, bound with v-bind: `:style="$attrs.style"` in the template typechecks against the layer's own
// vue copy when an app extends a local checkout of the layer (kit gate), and fails there (t3418).
const attrs = useAttrs()
const wrapperAttrs = computed<Record<string, any>>(() => ({ class: attrs.class, style: attrs.style }))
const controlAttrs = computed(() => {
  const { class: _c, style: _s, ...rest } = attrs
  return rest
})

const sizes = {
  md: 'h-9 px-3 py-0 pr-8 text-sm', // h-9 = Input/Btn md height, so mixed form rows line up (ported from roomfit, t2110)
  sm: 'px-2.5 py-1 pr-7 text-xs',
}
const chevron = {
  md: 'right-2.5',
  sm: 'right-2',
}
</script>
