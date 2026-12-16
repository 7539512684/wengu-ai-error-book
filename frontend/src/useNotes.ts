import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { api, failure } from './state';
import { useLayoutStore } from './stores/layout';
import type { Summary } from './model';

export function useNotes(query: () => URLSearchParams) {
  const layout = useLayoutStore();
  const url = computed(() => '/notes?' + query().toString());
  const data = shallowRef<Summary>();
  const busy = ref(false);
  const error = ref('');
  let active: AbortController | undefined;
  async function load() {
    active?.abort();
    const controller = (active = new AbortController());
    busy.value = true;
    error.value = '';
    try {
      const result = await api<Summary>(url.value, 'GET', undefined, controller.signal);
      if (!controller.signal.aborted) {
        data.value = result;
        layout.overview = result.overview;
      }
    } catch (e) {
      if (!controller.signal.aborted) error.value = failure(e);
    } finally {
      if (!controller.signal.aborted) busy.value = false;
    }
  }
  watch(url, load, { immediate: true });
  onScopeDispose(() => active?.abort());
  return { data, busy, error, load };
}

export function useSmallScreen(width = 760) {
  const media = matchMedia(`(max-width: ${width}px)`);
  const small = ref(media.matches);
  const update = () => {
    small.value = media.matches;
  };
  media.addEventListener('change', update);
  onScopeDispose(() => media.removeEventListener('change', update));
  return small;
}
