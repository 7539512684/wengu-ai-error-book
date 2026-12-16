<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { t, lang, subjectName, tutorId } from './state';
import { useNotes, useSmallScreen } from './useNotes';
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
const pageSize = computed(() => (small.value ? 5 : 6));
const cards = ref(localStorage.getItem('wengu-notes-view') === 'cards');
function setView(value: boolean) {
  cards.value = value;
  localStorage.setItem('wengu-notes-view', value ? 'cards' : 'list');
}
const keys = ['subject', 'status', 'q', 'tag', 'cause', 'from', 'to', 'order'];
const filters = computed(() => Object.fromEntries(keys.map((key) => [key, String(route.query[key] || '')])));
const page = computed(() => {
  const value = Number(route.query.page);
  return Number.isInteger(value) && value > 0 && value <= 100000 ? value : 1;
});
const { data, busy, error, load } = useNotes(() => {
  const params = new URLSearchParams({ limit: String(pageSize.value), page: String(page.value) });
  if (!small.value) params.set('preview', 'review');
  for (const [key, value] of Object.entries(filters.value)) if (value) params.set(key, value);
  return params;
});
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
    <section v-if="data || error" ref="panel" class="panel notebook-panel" :aria-busy="busy">
      <BookToolbar
        :filters="filters"
        :cards="cards"
        @change="change"
        @reset="reset"
        @toggle-view="setView"
        v-slot="{ reset: clearFilters }"
      >
        <div class="row wrap book-result" aria-live="polite">
          <template v-if="data && !error">
            <h3>
              {{
                filters.subject
                  ? subjectName(filters.subject)
                  : filters.status === 'review'
                    ? t.review
                    : filters.status === 'mastered'
                      ? t.mastered
                      : t.allQuestions
              }}
            </h3>
            <small>{{
              lang === 'zh'
                ? '共 ' + data.total + ' 道'
                : data.total + (data.total === 1 ? ' note' : ' notes')
            }}</small>
          </template>
          <StartReview
            v-if="
              !busy &&
              data?.total &&
              !error &&
              filters.status !== 'mastered' &&
              (data.reviewTotal ?? data.overview.total - data.overview.mastered) > 0
            "
            :filters="filters"
            class="secondary"
            :title="t.practice.filters"
            >{{ t.practice.title }}</StartReview
          >
          <button v-if="Object.values(filters).some(Boolean)" class="link" @click="clearFilters">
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
          :items="data.items"
          :today="data.today"
          :cards="cards && !small"
        />
        <div v-else class="empty">{{ data.overview.total ? t.empty : t.emptyBook }}</div>
        <BookPages v-if="data.total" :page="page" :size="pageSize" :total="data.total" @pick="pick" />
      </template>
    </section>
    <div v-else class="page-skeleton" role="status" :aria-label="t.loading">
      <i v-for="n in 5" :key="n"></i>
    </div>
  </div>
</template>
