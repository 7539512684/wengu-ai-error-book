<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue';
import { useRoute } from 'vue-router';
import { ChevronRight, Clock3, CircleCheck } from 'lucide-vue-next';
import { Tag as TTag } from 'tdesign-vue-next/es/tag';
import type { Entry } from '../model';
import { noteTitle } from '../notebookScope';
import { useCovers } from '../stores/covers';
import { causeName, lang, subjectName, t } from '../state';

const Content = defineAsyncComponent(() => import('../Content.vue'));
const props = defineProps<{
  items: Entry[];
  today: string;
  recent?: boolean;
  previewId?: string;
  cards?: boolean;
}>();
const route = useRoute();
const covers = useCovers();
const yesterday = computed(() => new Date(Date.parse(props.today) - 86400000).toISOString().slice(0, 10));
function dateLabel(item: Entry) {
  if (item.date === props.today) return props.recent ? item.time : t.value.today + ' ' + item.time;
  if (item.date === yesterday.value) return t.value.yesterday;
  if (item.date.slice(0, 4) !== props.today.slice(0, 4)) return item.date;
  return new Date(item.date).toLocaleDateString(lang.value === 'zh' ? 'zh-CN' : 'en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
</script>
<template>
  <div class="items" :class="{ 'recent-items': recent, 'note-cards': cards }">
    <RouterLink
      v-for="item in items"
      :key="item.id"
      class="item"
      :style="{ '--subject': covers.accent(item.subject), '--cover': covers.tone(item.subject) }"
      :to="{ path: '/notes/' + item.id, query: { from: route.fullPath } }"
    >
      <span class="subject-icon"
        ><i></i><span>{{ subjectName(item.subject) }}</span></span
      >

      <div
        class="note-copy"
        :title="
          recent
            ? item.questionText
            : [item.questionText, item.knowledgePoints.join('、'), causeName(item.errorType), item.date]
                .filter(Boolean)
                .join('\n')
        "
      >
        <template v-if="!recent">
          <div v-if="noteTitle(item)" class="note-name">{{ noteTitle(item) }}</div>
          <div class="note-excerpt">
            <Content v-if="item.questionText.includes('$')" :value="item.questionText" />
            <template v-else>{{ item.questionText }}</template>
          </div>
        </template>
        <template v-else-if="item.knowledgePoints.length">
          <div class="note-name">{{ item.knowledgePoints.slice(0, 2).join(' · ') }}</div>
          <div class="recent-subtitle">
            <template v-if="item.id === previewId && item.errorType !== '待确认'">{{
              [causeName(item.errorType), item.knowledgePoints[2]].filter(Boolean).join(' · ')
            }}</template>
            <Content v-else-if="item.questionText.includes('$')" :value="item.questionText" />
            <template v-else>{{ item.questionText }}</template>
          </div>
        </template>
        <template v-else>
          <div class="note-name">
            <Content v-if="item.questionText.includes('$')" :value="item.questionText" />
            <template v-else>{{ item.questionText }}</template>
          </div>
          <small>{{
            item.knowledgePoints.length ? item.knowledgePoints.join('、') : subjectName(item.subject)
          }}</small>
        </template>
      </div>
      <span v-if="!recent" class="note-cause">{{ causeName(item.errorType) }}</span>
      <component
        :is="recent ? 'span' : TTag"
        :title="recent ? undefined : false"
        :class="[recent ? 'recent-state' : 'tag', item.masteryLevel === 2 ? 'ok' : 'review']"
      >
          <CircleCheck v-if="item.masteryLevel === 2" aria-hidden="true" /><Clock3
            v-else
            aria-hidden="true"
          />
        {{ item.masteryLevel === 2 ? t.mastered : item.masteryLevel === 1 ? t.practice.grades[1] : t.review }}
      </component>
      <time :datetime="item.date" :title="item.date + ' ' + item.time">{{ dateLabel(item) }}</time>
      <ChevronRight class="chev" aria-hidden="true" />
    </RouterLink>
  </div>
</template>
