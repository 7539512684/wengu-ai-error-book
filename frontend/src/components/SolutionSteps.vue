<script setup lang="ts">
import { computed } from 'vue';
import Content from '../Content.vue';
import { t } from '../state';
const props = defineProps<{ value: string }>();
const steps = computed(() => {
  const text = props.value.trim().replaceAll('\r\n', '\n');
  if (!text) return [];
  // Preserve multiline display equations, even when an author leaves a blank line inside one.
  const chunks: string[] = [];
  let display = false;
  let block: string[] = [];
  function flush() {
    const part = block.join('\n').trim();
    if (part) chunks.push(part);
    block = [];
  }
  for (const line of text.split('\n')) {
    if (
      !display &&
      (!line.trim() || /^(?:第[一二三四五六七八九十\d]+步|step\s+\d+|\d+[、.)]\s+)/i.test(line.trim()))
    )
      flush();
    if ((line.match(/\$\$/g)?.length || 0) % 2) display = !display;
    block.push(line);
  }
  flush();
  return chunks.map((part, i) => part.replace(new RegExp('^' + (i + 1) + '[、.)]\\s+(?=\\S)'), ''));
});
</script>
<template>
  <ol class="solution-steps" v-if="steps.length">
    <li v-for="(step, i) in steps" :key="i">
      <span aria-hidden="true">{{ i + 1 }}</span>
      <Content :value="step" />
    </li>
  </ol>
  <p v-else class="muted">{{ t.missing }}</p>
</template>
