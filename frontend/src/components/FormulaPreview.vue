<script setup lang="ts">
import { computed } from 'vue';
import { Sigma } from 'lucide-vue-next';
import Content from '../Content.vue';
import { t } from '../state';
const props = defineProps<{ value: string }>();
// Recognise simple plain-text equations for preview without altering the original question.
const math = computed(() => {
  const raw = props.value.trim();
  if (!raw || raw.length > 2500) return '';
  if (raw.includes('$')) return raw;
  const line = raw.replace(/^(?:请?解方程|求解|solve)\s*[:：]?\s*/i, '').replace(/[。？?]$/, '');
  if (!/^[\d\sA-Za-z²³^+\-−×*/=()÷√.]+$/.test(line) || !/[=^²³]/.test(line)) return '';
  return (
    '$' +
    line.replaceAll('²', '^2').replaceAll('³', '^3').replaceAll('×', '\\times ').replaceAll('÷', '\\div ') +
    '$'
  );
});
</script>
<template>
  <div class="formula-preview" v-if="math">
    <span class="row"><Sigma />{{ t.formula }}</span
    ><Content :value="math" />
  </div>
</template>
