<script setup lang="ts">
import { computed } from 'vue';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { t } from '../state';
const props = defineProps<{ page: number; size: number; total: number }>();
defineEmits<{ pick: [page: number] }>();
const pages = computed(() => Math.ceil(props.total / props.size));
const numbers = computed(() => {
  const count = Math.min(4, pages.value);
  const first = Math.max(1, Math.min(props.page - 1, pages.value - count + 1));
  return Array.from({ length: count }, (_, i) => first + i);
});
</script>
<template>
  <div v-if="pages > 1" class="line book-footer">
    <div class="row page-buttons" role="group" :aria-label="t.pagination">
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
