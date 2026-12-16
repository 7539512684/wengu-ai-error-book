<script setup lang="ts">
import { computed } from 'vue';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { lang, t } from '../state';
const props = defineProps<{ page: number; size: number; total: number }>();
defineEmits<{ pick: [page: number] }>();
const pages = computed(() => Math.ceil(props.total / props.size));
const numbers = computed(() => {
  const count = Math.min(4, pages.value);
  const first = Math.max(1, Math.min(props.page - 1, pages.value - count + 1));
  return Array.from({ length: count }, (_, i) => first + i);
});
const range = computed(
  () => (props.page - 1) * props.size + 1 + '–' + Math.min(props.page * props.size, props.total),
);
</script>
<template>
  <div class="line book-footer">
    <small>{{ lang === 'zh' ? '第 ' + range + ' 道，共 ' + total + ' 道' : range + ' of ' + total }}</small>
    <div v-if="pages > 1" class="row page-buttons" role="group" :aria-label="t.pagination">
      <button :aria-label="t.previous" :disabled="page <= 1" @click="$emit('pick', page - 1)">
        <ChevronLeft />
      </button>
      <button
        v-for="n in numbers"
        :key="n"
        :aria-current="n === page ? 'page' : undefined"
        @click="$emit('pick', n)"
      >
        {{ n }}
      </button>
      <button :aria-label="t.next" :disabled="page >= pages" @click="$emit('pick', page + 1)">
        <ChevronRight />
      </button>
    </div>
  </div>
</template>
