<script setup lang="ts">
import { computed } from 'vue';
import { ArrowUpRight } from 'lucide-vue-next';
import { lang, t } from '../state';
import type { Overview } from '../model';
const props = defineProps<{ info: Overview; today: string }>();
const pending = computed(() => props.info.total - props.info.mastered);
</script>
<template>
  <section v-if="info.total" class="today-summary" :aria-label="t.overview">
    <RouterLink
      :class="{ 'today-added': info.addedToday }"
      :to="{ name: 'book', query: { from: today, to: today } }"
    >
      <span>{{ lang === 'zh' ? '今日录入' : 'Added today' }}<ArrowUpRight /></span>
      <strong>{{ info.addedToday }}</strong>
    </RouterLink>
    <RouterLink
      :class="{ 'today-pending': pending }"
      :to="{ name: 'book', query: { status: 'review' } }"
      :aria-label="lang === 'zh' ? '待复习 ' + pending + ' 道' : pending + ' to review'"
    >
      <span>{{ t.review }}<ArrowUpRight /></span>
      <strong>{{ pending }}</strong>
    </RouterLink>
    <RouterLink to="/stats" class="today-mastery">
      <span>{{ t.rate }}<ArrowUpRight /></span>
      <strong>{{ Math.round((info.mastered * 100) / info.total) }}%</strong>
    </RouterLink>
  </section>
</template>
