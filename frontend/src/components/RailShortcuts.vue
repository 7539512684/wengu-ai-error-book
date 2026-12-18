<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowRight, ArrowUpRight, ArrowDownRight, Camera } from 'lucide-vue-next';
import { t, lang, open, subjectName, localDate } from '../state';
import { useLayoutStore } from '../stores/layout';
import StartReview from './StartReview.vue';

const props = defineProps<{ section: 'home' | 'book' | 'stats'; title: string }>();
const emit = defineEmits<{ dismiss: [] }>();
const layout = useLayoutStore();
const route = useRoute();
const zh = computed(() => lang.value === 'zh');
const info = computed(() => layout.overview);
const day = computed(() => layout.summaryDay || layout.today);
const pending = computed(() => (info.value ? info.value.total - info.value.mastered : 0));
const selected = computed(() => (props.section === 'home' ? layout.featured : undefined));
const note = computed(() => selected.value || layout.reviewPreview);
const reviewLabel = computed(() => {
  if (!layout.reviewPreview?.round) return t.value.beginReview;
  return selected.value ? t.value.shell.practiceOne : t.value.shell.resume;
});
const headline = computed(() => {
  if (!info.value) return t.value.loading;
  if (!info.value.total) return t.value.shell.readyTitle;
  if (!pending.value) return t.value.shell.doneTitle;
  return (
    note.value?.knowledgePoints?.[0] ||
    (note.value?.subject ? subjectName(note.value.subject) : reviewLabel.value)
  );
});
const caption = computed(() => {
  const label =
    props.section === 'home'
      ? t.value.shell.todayGoal
      : layout.reviewPreview?.round
        ? t.value.shell.lastReview
        : t.value.shell.nextReview;
  return note.value?.subject && pending.value ? label + ' · ' + subjectName(note.value.subject) : props.title;
});
const progress = computed(() => {
  if (!info.value) return '';
  const { mastered, total } = info.value;
  return zh.value
    ? '已掌握 ' + mastered + ' 道，共 ' + total + ' 道'
    : mastered + ' of ' + total + ' mastered';
});
const filters = computed(() => [
  { text: t.value.allQuestions, count: info.value?.total, query: {} },
  { text: t.value.review, count: info.value ? pending.value : undefined, query: { status: 'review' } },
  { text: t.value.mastered, count: info.value?.mastered, query: { status: 'mastered' } },
  {
    text: t.value.shell.addedToday,
    count: info.value?.addedToday,
    query: { from: day.value, to: day.value },
  },
]);
function period(days: number) {
  const from = localDate(Date.parse(day.value) - (days - 1) * 86400000);
  return { name: 'stats', query: { from, to: day.value } };
}
function add(kind: 'photo' | 'edit') {
  emit('dismiss');
  open(kind);
}
</script>

<template>
  <div class="fly-layout">
    <div class="fly-links" @click="($event.target as Element).closest('a') && emit('dismiss')">
      <h3>{{ title }}</h3>
      <template v-if="section === 'home'">
        <button @click="add('photo')">{{ t.photo }}<Camera aria-hidden="true" /></button>
        <RouterLink :to="{ name: 'book', query: { status: 'review' } }">
          {{ t.shell.queue }}<small>{{ info ? pending : '—' }}</small>
        </RouterLink>
        <RouterLink :to="{ name: 'home', hash: '#recent' }">
          {{ t.recent }}<ArrowDownRight aria-hidden="true" />
        </RouterLink>
      </template>
      <template v-else-if="section === 'book'">
        <RouterLink v-for="item in filters" :key="item.text" :to="{ name: 'book', query: item.query }">
          {{ item.text }}<small>{{ item.count ?? '—' }}</small>
        </RouterLink>
      </template>
      <template v-else>
        <RouterLink v-for="n in [7, 30]" :key="n" :to="period(n)">
          {{ n === 7 ? t.last7 : t.last30 }}<ArrowUpRight aria-hidden="true" />
        </RouterLink>
        <RouterLink
          :to="{ name: 'stats', query: route.name === 'stats' ? route.query : {}, hash: '#subjects' }"
        >
          {{ t.shell.bySubject }}<ArrowDownRight aria-hidden="true" />
        </RouterLink>
      </template>
    </div>
    <div v-if="section === 'stats'" class="fly-feature">
      <span>{{ t.shell.allMastery }}</span>
      <div>
        <strong>{{ info?.total ? Math.round((100 * info.mastered) / info.total) + '%' : '—' }}</strong>
        <p v-if="info?.total">{{ progress }}</p>
      </div>
      <button v-if="info && !info.total" class="fly-action" @click="add('edit')">
        {{ t.addFirst }}<ArrowRight aria-hidden="true" />
      </button>
      <RouterLink v-else class="fly-action" to="/stats" @click="emit('dismiss')">
        {{ t.viewStats }}<ArrowRight aria-hidden="true" />
      </RouterLink>
    </div>
    <div v-else class="fly-feature">
      <span>{{ caption }}</span>
      <div>
        <strong :title="headline" :class="{ 'long-heading': headline.length > (zh ? 8 : 16) }">{{
          headline
        }}</strong>
        <p v-if="pending && section === 'book'">
          {{
            zh
              ? '还有 ' + pending + ' 道待复习'
              : pending + (pending === 1 ? ' note to review' : ' notes to review')
          }}
        </p>
      </div>
      <StartReview
        v-if="pending"
        class="fly-action"
        today
        :first="note?.noteId"
        :filters="{}"
        :return-to="route.name === 'book' || route.name === 'stats' ? route.fullPath.split('#')[0] : '/'"
        @empty="
          layout.revision++;
          emit('dismiss');
        "
        >{{ reviewLabel }}</StartReview
      >
      <button v-else-if="info && !info.total" class="fly-action" @click="add('edit')">
        {{ t.addFirst }}<ArrowRight aria-hidden="true" />
      </button>
      <RouterLink v-else class="fly-action" to="/notebooks" @click="emit('dismiss')">
        {{ t.allQuestions }}<ArrowRight aria-hidden="true" />
      </RouterLink>
    </div>
  </div>
</template>
