import { computed, onMounted, onScopeDispose, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, failure, lang, notify, t } from './state';
import type { Note, Summary } from './model';
import { bookName, compactPageSize, desktopPageSize, listParams, notebookScope } from './notebookScope';

// Resolve the same sorted and filtered page even after a refresh or a link from global search.
export function useNoteSequence(note: () => Note) {
  const router = useRouter(),
    route = useRoute();
  const from = String(route.query.from || '/');
  const origin = router.resolve(/^\/(notebooks|review\/[^/?#]+)(?:[?#]|$)/.test(from) ? from : '/');
  const { page, filters } = notebookScope(origin.query);
  const size = matchMedia('(max-width:760px)').matches ? compactPageSize : desktopPageSize;
  const backLabel = computed(() => {
    const name =
      origin.name === 'book'
        ? bookName(filters.subject)
        : origin.name === 'practice'
          ? t.value.practice.title
          : t.value.today;
    return lang.value === 'zh' ? '返回' + name : 'Back to ' + name;
  });

  const ctrl = new AbortController();
  const records = shallowRef<Summary>();
  const moving = ref(false);
  const index = computed(() => records.value?.items.findIndex((item) => item.id === note().id) ?? -1);
  const position = computed(() => (index.value < 0 ? 0 : (page - 1) * size + index.value + 1));
  const total = computed(() => records.value?.total || 0);
  function load(p: number) {
    return api<Summary>('/notes?' + listParams(filters, p, size), 'GET', undefined, ctrl.signal);
  }
  onMounted(async () => {
    if (origin.name !== 'book') return;
    try {
      records.value = await load(page);
    } catch {
      // A failed list lookup shouldn't hide a successfully loaded question.
    }
  });
  onScopeDispose(() => ctrl.abort());
  async function move(delta: -1 | 1) {
    if (moving.value || !position.value || !records.value) return;
    const next = position.value + delta;
    if (next < 1 || next > total.value) return;
    moving.value = true;
    try {
      // Marking the current question may remove it from the filtered list.
      // The next question then occupies its former place, including at a page boundary.
      const dropped =
        filters.status === 'review'
          ? note().masteryLevel === 2
          : filters.status === 'mastered' && note().masteryLevel !== 2;
      const offset = next - 1 - (dropped && delta > 0 ? 1 : 0);
      const nextPage = Math.floor(offset / size) + 1;
      const cached = records.value.items[index.value + delta];
      const item = cached ?? (await load(nextPage)).items[offset % size];
      if (ctrl.signal.aborted) return;
      if (!item || item.id === note().id) {
        notify(t.value.empty);
        return;
      }
      const target = router.resolve({
        name: 'book',
        query: { ...origin.query, page: nextPage > 1 ? String(nextPage) : undefined },
      });
      await router.replace({
        name: 'detail',
        params: { id: item.id },
        query: { from: target.fullPath, retry: route.query.retry === '1' ? '1' : undefined },
      });
    } catch (e) {
      if (!ctrl.signal.aborted) notify(failure(e));
    } finally {
      moving.value = false;
    }
  }
  return { backLabel, moving, position, total, move };
}
