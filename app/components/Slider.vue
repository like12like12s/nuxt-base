<script setup lang="ts">
// explicit vue imports: mirrored to ~/.dev-mem/templates/components for plain-Vite consumers without auto-imports (t2511).
import { computed, useAttrs } from 'vue'
// Labelled range slider with live value and a reset control (new pattern from the t861 OD design).
// Fallthrough attrs: class/style (layout) stay on the wrapper div; everything else (disabled, name, required, data-*,
// aria-*, listeners) lands on the native range <input> — on the div, :disabled did nothing (same bug as Select, t3424).
// disabled also hides the reset control, which would otherwise still change the value.
import { RotateCcw } from 'lucide-vue-next'
defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{
  modelValue: number; label: string; min?: number; max?: number; step?: number; unit?: string
  reset?: number | null; leftLabel?: string; rightLabel?: string; id?: string
}>(), { min: -100, max: 100, step: 1, unit: '', reset: 0 })
const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

// Split in script, bound with v-bind (template `$attrs.style` fails typecheck on a local layer checkout, t3418).
const attrs = useAttrs()
const wrapperAttrs = computed<Record<string, any>>(() => ({ class: attrs.class, style: attrs.style }))
const controlAttrs = computed(() => {
  const { class: _c, style: _s, ...rest } = attrs
  return rest
})
// boolean attr: present as '' (bare `disabled`) or true counts; false/undefined does not
const disabled = computed(() => attrs.disabled === '' || attrs.disabled === true || attrs.disabled === 'disabled')
</script>

<template>
  <div v-bind="wrapperAttrs">
    <div class="flex items-center justify-between gap-2 text-sm">
      <label :for="id" class="text-zinc-300">{{ label }}</label>
      <span class="flex items-center gap-1 text-zinc-400 tabular-nums">
        {{ modelValue > 0 && min < 0 ? '+' : '' }}{{ modelValue }}{{ unit }}
        <button v-if="reset != null && modelValue !== reset && !disabled" type="button" class="grid size-6 place-items-center rounded-md hover:bg-zinc-800 hover:text-zinc-200" :aria-label="`คืนค่า ${label}`" @click="emit('update:modelValue', reset)">
          <RotateCcw class="size-3.5" />
        </button>
      </span>
    </div>
    <input v-bind="controlAttrs" :id="id" type="range" :min="min" :max="max" :step="step" :value="modelValue" class="mt-1 w-full accent-emerald-600 disabled:cursor-not-allowed disabled:opacity-50" :aria-label="label"
           @input="emit('update:modelValue', Number(($event.target as HTMLInputElement).value))" />
    <div v-if="leftLabel || rightLabel" class="flex justify-between text-xs text-zinc-400"><span>{{ leftLabel }}</span><span>{{ rightLabel }}</span></div>
  </div>
</template>
