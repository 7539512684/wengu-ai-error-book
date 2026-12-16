<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { Search, ArrowRight, X, LoaderCircle, FileText } from 'lucide-vue-next';
import { api, t, failure, subjectName } from '../state';
import type { Summary } from '../model';
import { useCovers } from '../stores/covers';

const emit = defineEmits<{ close: [] }>();
const router = useRouter();
const covers = useCovers();
const popup = ref<HTMLDialogElement>(),
  field = ref<HTMLInputElement>();
const query = ref(''),
  results = ref<Summary>(),
  loading = ref(false),
  error = ref(''),
  active = ref(-1);
const trimmed = computed(() => query.value.trim());
const path = computed(() => ({ name: 'book', query: trimmed.value ? { q: trimmed.value } : {} }));
watch(
  trimmed,
  (q, _old, onCleanup) => {
    const controller = new AbortController();
    loading.value = true;
    error.value = '';
    active.value = -1;
    results.value = undefined;
    const timer = window.setTimeout(
      async () => {
        try {
          const params = new URLSearchParams({ limit: '5', q });
          const reply = await api<Summary>('/notes?' + params, 'GET', undefined, controller.signal);
          if (!controller.signal.aborted) results.value = reply;
        } catch (e) {
          if (!controller.signal.aborted) error.value = failure(e);
        } finally {
          if (!controller.signal.aborted) loading.value = false;
        }
      },
      q ? 160 : 0,
    );
    onCleanup(() => {
      clearTimeout(timer);
      controller.abort();
    });
  },
  { immediate: true },
);
onMounted(() => {
  popup.value?.showModal();
  field.value?.focus();
});
onBeforeUnmount(() => popup.value?.close());
function move(direction: number) {
  const len = results.value?.items.length || 0;
  if (!len) return;
  active.value = active.value < 0 ? (direction > 0 ? 0 : len - 1) : (active.value + len + direction) % len;
  nextTick(() => popup.value?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }));
}
function jump(i = -1) {
  const id = results.value?.items[i]?.id;
  emit('close');
  router.push(
    id
      ? { name: 'detail', params: { id }, query: { from: router.resolve(path.value).fullPath } }
      : path.value,
  );
}
function key(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    move(e.key === 'ArrowDown' ? 1 : -1);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    jump(active.value);
  }
}
</script>
<template>
  <dialog
    class="omni"
    ref="popup"
    :aria-label="t.shell.search"
    @cancel.prevent="emit('close')"
    @click.self="emit('close')"
  >
    <div>
      <div class="omni-field row">
        <Search /><input
          ref="field"
          type="text"
          inputmode="search"
          enterkeyhint="search"
          role="combobox"
          aria-autocomplete="list"
          :aria-label="t.shell.search"
          aria-controls="quick-matches"
          :aria-expanded="true"
          :aria-activedescendant="active >= 0 ? 'match-' + active : undefined"
          :placeholder="t.shell.searchHint"
          v-model="query"
          @keydown="key"
          maxlength="200"
        />
        <button class="iconbtn" :aria-label="t.close" @click="emit('close')"><X /></button>
      </div>
      <div class="omni-results">
        <small class="row" v-if="loading" role="status"
          ><LoaderCircle class="spinning" />{{ t.shell.searching }}</small
        >
        <small v-else-if="error" role="alert">{{ error }}</small>
        <small v-else-if="!results?.total">{{ t.shell.noMatch }}</small>
        <small v-else>{{ trimmed ? t.shell.search + ' · ' + results.total : t.shell.recent }}</small>
        <div id="quick-matches" role="listbox" :aria-label="t.shell.search">
          <button
            v-for="(r, i) in results?.items"
            type="button"
            :id="'match-' + i"
            :key="r.id"
            role="option"
            :aria-selected="i === active"
            @click="jump(i)"
            @pointermove="active = i"
          >
            <FileText :style="{ color: covers.accent(r.subject) }" /><span
              ><b>{{ r.questionText }}</b
              ><small>{{ [subjectName(r.subject), ...r.knowledgePoints].join(' · ') }}</small></span
            ><ArrowRight />
          </button>
        </div>
      </div>
      <button class="show-results line" @click="jump()">{{ t.shell.viewAll }}<ArrowRight /></button>
    </div>
  </dialog>
</template>
