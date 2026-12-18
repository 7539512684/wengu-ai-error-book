<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { ArrowRight, ArrowLeft, Camera } from 'lucide-vue-next';
import { t, lang, open, subjectName, tutorId, notify, failure, api, chatOpen, dialog } from '../state';
import type { Entry, Overview, ReviewPreview, Summary } from '../model';
import { useCovers } from '../stores/covers';
import { useSmallScreen } from '../useNotes';
import { useLayoutStore } from '../stores/layout';
import StartReview from './StartReview.vue';
import TodayFigure from './TodayFigure.vue';

const small = useSmallScreen();
const layout = useLayoutStore();
const covers = useCovers();
const Content = defineAsyncComponent(() => import('../Content.vue'));
const props = defineProps<{ info: Overview; preview?: ReviewPreview }>();
const emit = defineEmits<{ refresh: []; focusNote: [id: string] }>();
const remaining = computed(() => props.info.total - props.info.mastered);
const position = ref(0),
  reverse = ref(false),
  loading = ref(false),
  starting = ref(false);
const selected = shallowRef<Entry>();
const question = computed(() => selected.value || props.preview);
const noteId = computed(() => selected.value?.id || props.preview?.noteId || '');
const zh = computed(() => lang.value === 'zh');
const single = computed(() => !!props.preview?.round && !!position.value);
const title = computed(() => {
  if (!props.info.total) return t.value.shell.readyTitle;
  if (!remaining.value) return t.value.shell.doneTitle;
  const q = question.value;
  if (q) return q.knowledgePoints[0] || subjectName(q.subject);
  return !zh.value && remaining.value === 1 ? '1 note to review' : remaining.value + t.value.shell.reviewUnit;
});
const description = computed(() => {
  if (!props.info.total) return t.value.newNotebook;
  if (!remaining.value) return t.value.shell.doneHint;
  return question.value?.questionText || t.value.shell.reviewHint;
});
// Keep quantities such as “12 km/h” together in the preview. Leave source text and KaTeX untouched.
const readable = computed(() =>
  description.value.replace(
    /(\d)[ \t]+(?=(?:km\/h|m\/s²?|km|cm|mm|kg|mg|mL|kWh|Hz|m|g|s|h|L|V|A|N|W|J|°C|℃)(?![a-zA-Z]))/g,
    '$1\u00a0',
  ),
);
const two = (v: number) => String(v).padStart(2, '0');
const size = 24;
const pages = new Map<number, Entry[]>();
let ctrl: AbortController | undefined;
watch(
  () => props.info,
  () => {
    ctrl?.abort();
    pages.clear();
    selected.value = undefined;
    position.value = 0;
    loading.value = false;
  },
);
watch(
  noteId,
  (id) => {
    tutorId.value = id;
    emit('focusNote', id);
  },
  { immediate: true },
);
watch(selected, (note) => {
  layout.featured = note
    ? { noteId: note.id, subject: note.subject, knowledgePoints: note.knowledgePoints }
    : undefined;
});

async function move(delta: number) {
  const next = position.value + delta,
    first = props.preview?.noteId;
  if (!first || next < 0 || next >= remaining.value || loading.value || starting.value) return;
  let note: Entry | undefined;
  if (next > 0) {
    const page = Math.floor(next / size) + 1;
    if (!pages.has(page)) {
      const request = (ctrl = new AbortController());
      loading.value = true;
      try {
        const params = new URLSearchParams({
          status: 'review',
          first,
          page: String(page),
          limit: String(size),
        });
        const result = await api<Summary>('/notes?' + params, 'GET', undefined, request.signal);
        if (request.signal.aborted) return;
        if (result.total !== remaining.value || (page === 1 && result.items[0]?.id !== first)) {
          emit('refresh');
          return;
        }
        pages.set(page, result.items);
      } catch (e) {
        if (!request.signal.aborted) notify(failure(e));
        return;
      } finally {
        if (!request.signal.aborted) loading.value = false;
      }
    }
    note = pages.get(page)?.[next % size];
    if (!note) {
      emit('refresh');
      return;
    }
  }
  reverse.value = delta < 0;
  selected.value = note;
  position.value = next;
}
function key(e: KeyboardEvent) {
  if (
    !['ArrowLeft', 'ArrowRight'].includes(e.key) ||
    e.repeat ||
    e.isComposing ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.shiftKey ||
    dialog.value ||
    chatOpen.value ||
    document.querySelector('dialog[open]')
  )
    return;
  if (
    e.target instanceof HTMLElement &&
    (e.target.isContentEditable || e.target.closest('input,textarea,select,[role=slider]'))
  )
    return;
  if (!props.preview || remaining.value < 2) return;
  e.preventDefault();
  void move(e.key === 'ArrowRight' ? 1 : -1);
}
onMounted(() => window.addEventListener('keydown', key));
onBeforeUnmount(() => {
  ctrl?.abort();
  layout.featured = undefined;
  window.removeEventListener('keydown', key);
});
</script>
<template>
  <section class="welcome-banner" aria-labelledby="review-title" :class="{ reverse }">
    <div class="welcome-sky" aria-hidden="true"></div>
    <div class="welcome-copy">
      <div class="copy-slot" aria-live="polite" aria-atomic="true">
        <Transition name="turn-copy" mode="out-in">
          <div :key="noteId" class="printed-copy">
            <div class="row review-label">
              <template v-if="question">
                <i :style="{ background: covers.accent(question.subject) }"></i
                >{{ subjectName(question.subject) }}
                <span class="label-separator" aria-hidden="true">/</span>
                <span v-if="preview?.round && preview.finished && !position" class="round-progress"
                  >{{ t.shell.resume }} · {{ preview.finished }} / {{ preview.total }}</span
                >
                <span v-else>{{ single ? (zh ? '单题复习' : 'One question') : t.shell.todayGoal }}</span>
              </template>
              <template v-else>{{ t.shell.todayGoal }}</template>
            </div>
            <h2 id="review-title" :title="title" :class="{ 'long-title': title.length > (zh ? 7 : 15) }">
              {{ title }}
            </h2>
            <div class="question-excerpt" :title="description">
              <Content v-if="description.includes('$')" :value="description" />
              <template v-else>{{ readable }}</template>
            </div>
          </div>
        </Transition>
      </div>
      <div class="row review-actions">
        <StartReview
          v-if="remaining"
          today
          :filters="{}"
          :first="noteId"
          :disabled="loading"
          @busy="starting = $event"
          class="primary review-action"
          @empty="emit('refresh')"
        >
          {{
            single
              ? zh
                ? '复习这道题'
                : 'Practice this one'
              : preview?.round
                ? t.shell.resume
                : t.beginReview
          }}
        </StartReview>
        <RouterLink class="primary review-action" v-else-if="info.total" to="/stats">
          {{ t.viewStats }}<ArrowRight aria-hidden="true" />
        </RouterLink>
        <button v-else class="primary review-action" @click="open('edit')">
          {{ t.addFirst }}<ArrowRight aria-hidden="true" />
        </button>
        <button v-if="!small" class="secondary photo-action" @click="open('photo')">
          <Camera />{{ t.photo }}
        </button>
      </div>
      <div class="question-pager row" v-if="preview && remaining > 1" :aria-busy="loading">
        <button
          :aria-label="zh ? '上一题' : 'Previous question'"
          aria-keyshortcuts="ArrowLeft"
          :disabled="!position || loading || starting"
          @click="move(-1)"
        >
          <ArrowLeft />
        </button>
        <span
          ><b :key="position">{{ two(position + 1) }}</b
          ><i>/</i>{{ two(remaining) }}</span
        >
        <button
          :aria-label="zh ? '下一题' : 'Next question'"
          aria-keyshortcuts="ArrowRight"
          :disabled="position + 1 === remaining || loading || starting"
          @click="move(1)"
        >
          <ArrowRight />
        </button>
      </div>
    </div>
    <TodayFigure :index="position" />
  </section>
</template>
