<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue';
import { useRoute } from 'vue-router';
import { ChevronRight, CircleCheck, Clock3 } from 'lucide-vue-next';
import type { Entry } from '../model';
import { useCovers } from '../stores/covers';
import { lang, subjectName, t } from '../state';

const Content = defineAsyncComponent(() => import('../Content.vue'));
const props = defineProps<{ items: Entry[]; today: string }>();
const route = useRoute();
const covers = useCovers();
const yesterday = computed(() => new Date(Date.parse(props.today) - 86400000).toISOString().slice(0, 10));
function dateLabel(item: Entry) {
  if (item.date === props.today) return item.time;
  if (item.date === yesterday.value) return t.value.yesterday;
  if (item.date.slice(0, 4) !== props.today.slice(0, 4)) return item.date;
  return new Date(item.date).toLocaleDateString(lang.value === 'zh' ? 'zh-CN' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
function detail(item: Entry) {
  if (item.knowledgePoints.length) return item.knowledgePoints.slice(0, 2).join(' · ');
  return (item as Entry & { source?: string }).source || '';
}
function stateLabel(item: Entry) {
  return item.masteryLevel === 2
    ? t.value.mastered
    : item.masteryLevel === 1
      ? t.value.practice.grades[1]
      : t.value.review;
}
</script>
<template>
  <div class="recent-list">
    <RouterLink
      v-for="item in items"
      :key="item.id"
      class="recent-row"
      :to="{ path: '/notes/' + item.id, query: { from: route.fullPath } }"
      :style="{ '--subject-tone': covers.tone(item.subject), '--subject-accent': covers.accent(item.subject) }"
    >
      <span class="recent-subject">{{ subjectName(item.subject) }}</span>
      <span class="recent-copy">
        <span class="recent-title" :title="item.questionText">
          <Content v-if="item.questionText.includes('$')" :value="item.questionText" />
          <template v-else>{{ item.questionText }}</template>
        </span>
        <small v-if="detail(item)" class="recent-detail">{{ detail(item) }}</small>
      </span>
      <span class="recent-state" :class="item.masteryLevel === 2 ? 'ok' : 'review'">
        <CircleCheck v-if="item.masteryLevel === 2" aria-hidden="true" />
        <Clock3 v-else aria-hidden="true" />
        {{ stateLabel(item) }}
      </span>
      <time class="recent-time" :datetime="item.date" :title="item.date + ' ' + item.time">{{
        dateLabel(item)
      }}</time>
      <ChevronRight class="recent-chev" aria-hidden="true" />
    </RouterLink>
  </div>
</template>
