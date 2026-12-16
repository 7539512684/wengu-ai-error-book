<script setup lang="ts">
import { computed } from 'vue';
import katex from 'katex';
import 'katex/dist/katex.min.css';
const props = defineProps<{ value: string }>();
// 普通文本由 Vue 转义。只有本地 KaTeX 生成的公式标记进入 v-html。
const chunks = computed(() =>
  props.value.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+\$)/g).map((part, i) => {
    if (i % 2 === 0) return { text: part };
    const displayMode = part.startsWith('$$'),
      offset = displayMode ? 2 : 1;
    try {
      return {
        math: katex.renderToString(part.slice(offset, -offset), {
          displayMode,
          trust: false,
          throwOnError: true,
          maxSize: 10,
          maxExpand: 500,
        }),
      };
    } catch {
      return { text: part };
    }
  }),
);
</script>
<template>
  <div class="article">
    <template v-for="(p, i) in chunks" :key="i"
      ><span v-if="p.math" v-html="p.math" /><template v-else>{{ p.text }}</template></template
    >
  </div>
</template>
