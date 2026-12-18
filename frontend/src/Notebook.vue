<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { t, lang, tutorId } from './state';
import { useNotes, useSmallScreen } from './useNotes';
import { bookName, compactPageSize, desktopPageSize, listParams, notebookScope } from './notebookScope';
import { RotateCcw } from 'lucide-vue-next';
import { useLayoutStore } from './stores/layout';
import StartReview from './components/StartReview.vue';
import SubjectShelf from './components/SubjectShelf.vue';
import BookToolbar from './components/BookToolbar.vue';
import BookPages from './components/BookPages.vue';
import NoteItems from './components/NoteItems.vue';

const route = useRoute();
const router = useRouter();
const small = useSmallScreen();
const layout = useLayoutStore();
const pageSize = computed(() => (small.value ? compactPageSize : desktopPageSize));
const cards = ref(localStorage.getItem('wengu-notes-view') === 'cards');
function setView(value: boolean) {
  cards.value = value;
  localStorage.setItem('wengu-notes-view', value ? 'cards' : 'list');
}
const scope = computed(() => notebookScope(route.query));
const filters = computed(() => scope.value.filters);
const page = computed(() => scope.value.page);
const { data, busy, error, load } = useNotes(() => {
  const params = listParams(filters.value, page.value, pageSize.value);
  if (!small.value) params.set('preview', 'review');
  return params;
});
const summary = computed(() => {
  const overview = data.value?.overview;
  const subject = filters.value.subject;
  const selected = overview?.subjects.find((item) => item.name === subject);
  const count = (subject ? selected?.count : overview?.total) ?? 0;
  const mastered = (subject ? selected?.mastered : overview?.mastered) ?? 0;
  return { count, pending: count - mastered, rate: count ? Math.round((100 * mastered) / count) : 0 };
});
const filtered = computed(() => ['q', 'cause', 'tag', 'from', 'to'].some((key) => filters.value[key]));
watch([() => layout.today, () => layout.revision], load);
function change(patch: Record<string, string>, next = 1) {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...filters.value, ...patch })) if (value) query[key] = value;
  if (next > 1) query.page = String(next);
  return router.replace({ name: 'book', query });
}
function reset() {
  return router.replace({ name: 'book' });
}
const panel = ref<HTMLElement>();
async function pick(n: number) {
  await change({}, n);
  if (panel.value && panel.value.getBoundingClientRect().top < 0)
    panel.value.scrollIntoView({ block: 'start' });
}
watch(data, (value) => {
  if (value) tutorId.value = value.items[0]?.id || '';
  // The last record of a page may have been deleted or marked as mastered in detail.
  if (value && page.value > 1 && !value.items.length)
    change({}, Math.max(1, Math.ceil(value.total / pageSize.value)));
});
</script>

<template>
  <div class="book-content">
    <SubjectShelf
      :small="small"
      v-if="data"
      :info="data.overview"
      :selected="filters.subject"
      @select="change({ subject: $event })"
    />
    <div v-if="data || error" ref="panel" class="book-list">
      <header class="book-result line wrap" v-if="data && !error">
        <div class="row wrap summary-counts" aria-live="polite">
          <h2>{{ filters.subject ? bookName(filters.subject) : t.allQuestions }}</h2>
          <small>{{
            lang === 'zh'
              ? '共 ' + summary.count + ' 道'
              : summary.count + (summary.count === 1 ? ' note' : ' notes')
          }}</small>
          <small
            >{{ t.review }} <b>{{ summary.pending }}</b>{{ lang === 'zh' ? ' 道' : '' }}</small
          >
          <small
            >{{ t.rate }} <b>{{ summary.rate }}%</b></small
          >
        </div>
        <StartReview
          v-if="data.total && filters.status !== 'mastered' && (data.reviewTotal ?? summary.pending) > 0"
          :filters="filters"
          :disabled="busy"
          class="primary"
          :title="t.practice.filters"
          >{{ filtered || small ? t.practice.title : t.beginReview }}</StartReview
        >
        <RouterLink
          v-else-if="!small && !busy && data.items.length"
          class="primary"
          :to="{
            name: 'detail',
            params: { id: data.items[0].id },
            query: { from: route.fullPath, retry: '1' },
          }"
        >
          <RotateCcw />{{ t.tryAgain }}
        </RouterLink>
      </header>
      <section class="panel notebook-panel" :aria-busy="busy">
        <BookToolbar
          :filters="filters"
          :cards="cards"
          @change="change"
          @reset="reset"
          @toggle-view="setView"
          v-slot="{ reset: clearFilters }"
        >
          <div
            v-if="filtered || filters.status || filters.order"
            class="line filter-result"
            aria-live="polite"
          >
            <small v-if="data && !error && (filtered || filters.status)">{{
              lang === 'zh'
                ? '筛选结果 · ' + data.total + ' 道'
                : data.total + (data.total === 1 ? ' result' : ' results')
            }}</small>
            <button class="link" @click="clearFilters">
              {{ t.reset }}
            </button>
          </div>
        </BookToolbar>
        <div v-if="error" class="empty stack">
          <p role="alert">{{ error }}</p>
          <button class="link" @click="load">{{ t.retry }}</button>
        </div>
        <template v-else-if="data">
          <NoteItems
            v-if="data.items.length"
            :key="data.items.map((item) => item.id).join(',')"
            :items="data.items"
            :today="data.today"
            :cards="cards && !small"
          />
          <div v-else class="empty">{{ data.overview.total ? t.empty : t.emptyBook }}</div>
        </template>
      </section>
      <BookPages
        v-if="data?.total && !error"
        :page="page"
        :size="pageSize"
        :total="data.total"
        @pick="pick"
      />
    </div>
    <div v-else class="page-skeleton" role="status" :aria-label="t.loading">
      <i v-for="n in 5" :key="n"></i>
    </div>
  </div>
</template>
