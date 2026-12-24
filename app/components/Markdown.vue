<template>
  <div class="text-sm text-zinc-300 leading-relaxed" v-html="html" />
</template>

<script setup>
import { computed } from 'vue';
// Rules and escaping live in the shared package (an app outside the layer installs it: packages/web-shared/README.md).
import { renderMarkdown } from '@like12like12s/web-shared/markdown';

const props = defineProps({ source: { type: String, default: '' } });

// full class names, here: Tailwind finds them by scanning this file
const classes = {
  headings: ['text-lg font-semibold text-zinc-50 mt-4 mb-1', 'text-base font-semibold text-zinc-100 mt-4 mb-1', 'text-sm font-semibold text-zinc-200 mt-3 mb-1', 'text-sm font-semibold text-zinc-300 mt-3 mb-1'],
  p: 'my-2',
  code: 'px-1 py-0.5 rounded bg-zinc-800 text-zinc-200 text-xs font-mono',
  pre: 'rounded-lg bg-zinc-950 border border-zinc-800 p-3 my-2 overflow-x-auto text-xs font-mono text-zinc-300',
  strong: 'text-zinc-100 font-semibold',
  em: 'text-zinc-200',
  del: 'text-zinc-400',
  mark: 'rounded px-0.5 bg-amber-500/25 text-amber-100',
  a: 'text-blue-400 hover:text-blue-300 underline underline-offset-2',
  ul: 'list-disc pl-5 space-y-1 my-2',
  ol: 'list-decimal pl-5 space-y-1 my-2',
  ulNested: 'list-disc pl-5 space-y-1 my-1',
  olNested: 'list-decimal pl-5 space-y-1 my-1',
  taskItem: 'list-none -ml-5 flex items-start gap-1.5',
  taskBox: 'mt-1 size-3.5 shrink-0 accent-emerald-600',
  quote: 'border-l-2 border-zinc-700 pl-3 my-2 text-zinc-400',
  quoteP: 'my-1',
  hr: 'border-zinc-800 my-3',
  tableWrap: 'overflow-x-auto my-2',
  table: 'w-full text-xs border-collapse',
  th: 'border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-left font-semibold text-zinc-200 whitespace-nowrap',
  td: 'border border-zinc-800 px-2.5 py-1.5 align-top text-zinc-300',
};

const html = computed(() => renderMarkdown(props.source, { classes }));
</script>
