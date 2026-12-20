<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { ArrowLeft, ArrowRight, Plus } from 'lucide-vue-next';
import { api, failure, lang, notify, open, subjectName, t, tutorId } from '../state';
import type { Entry, Overview, ReviewPreview, Summary } from '../model';
import { useCovers } from '../stores/covers';
import { useLayoutStore } from '../stores/layout';
import StartReview from './StartReview.vue';
import XiaowenImage from './XiaowenImage.vue';

const Content = defineAsyncComponent(() => import('../Content.vue'));
const layout = useLayoutStore();
const covers = useCovers();
const props = defineProps<{ info: Overview; preview?: ReviewPreview }>();
const emit = defineEmits<{ refresh: []; focusNote: [id: string] }>();
const remaining = computed(() => Math.max(0, props.info.total - props.info.mastered));
const zh = computed(() => lang.value === 'zh');
type ReviewState = 'empty' | 'review' | 'done' | 'idle';
const state = computed<ReviewState>(() => {
  if (!props.info.total) return 'empty';
  if (!remaining.value) return 'done';
  return props.preview ? 'review' : 'idle';
});
const art = computed(() => {
  if (state.value === 'empty') return 'welcome' as const;
  if (state.value === 'done') return 'celebrate' as const;
  if (state.value === 'idle') return 'rest' as const;
  return 'homeReview' as const;
});
const position = ref(0),
  loading = ref(false),
  starting = ref(false);
const selected = shallowRef<Entry>();
const question = computed(() => selected.value || props.preview);
const noteId = computed(() => selected.value?.id || props.preview?.noteId || '');
const excerpt = computed(() => {
  const text = question.value?.questionText?.trim();
  return text || (zh.value ? '图片题目' : 'Photo question');
});
const labelPoint = computed(() => question.value?.knowledgePoints?.[0] || '');
const heading = computed(() => {
  if (state.value === 'empty') return t.value.shell.readyTitle;
  if (state.value === 'done') return t.value.reviewDoneTitle;
  if (state.value === 'idle') return t.value.idleTitle;
  return '';
});
const description = computed(() => {
  if (state.value === 'empty') return t.value.emptyDesc;
  if (state.value === 'done')
    return zh.value
      ? `全部 ${props.info.total} 道错题都已掌握，保持这个节奏。`
      : `All ${props.info.total} notes are mastered. Keep it up.`;
  if (state.value === 'idle') return t.value.idleDesc;
  return zh.value
    ? `还有 ${remaining.value} 道错题等你复习。`
    : remaining.value === 1
      ? '1 note is waiting for your review.'
      : `${remaining.value} notes are waiting for your review.`;
});
const reviewLabel = computed(() =>
  props.preview?.round ? t.value.shell.resume : t.value.beginReview,
);

// Keep quantities such as “12 km/h” together in the preview. Leave source text and KaTeX untouched.
const readable = computed(() =>
  excerpt.value.replace(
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
    if (id) emit('focusNote', id);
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
    document.querySelector('dialog[open]')
  )
    return;
  if (
    e.target instanceof HTMLElement &&
    (e.target.isContentEditable || e.target.closest('input,textarea,select,[role=slider]'))
  )
    return;
  if (state.value !== 'review' || !props.preview || remaining.value < 2) return;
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
  <section class="today-review" aria-labelledby="review-title">
    <div class="review-copy">
      <h2 id="review-title" class="review-title" :class="{ 'has-marker': state === 'review' && !!t.reviewTitleMark }">
        <template v-if="state === 'review' && t.reviewTitleMark"
          >{{ t.reviewTitleBefore
          }}<span class="review-marker"
            ><span class="review-marker-text">{{ t.reviewTitleMark }}</span
            ><svg class="review-marker-svg" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M5 16C31 10 56 12 83 8c29-4 60 1 87-3 11-1 20 1 26-1l-2 9c-20 3-42 1-66 5-29 4-56 1-82 4-16 2-31-1-43 0Z"
                fill="#C9EFF1"
              /></svg></span
          >{{ t.reviewTitleAfter }}</template
        >
        <template v-else>{{ state === 'review' ? t.reviewTitleAfter : heading }}</template>
      </h2>
      <p class="review-desc">{{ description }}</p>

      <div v-if="state === 'review' && question" class="review-focus" aria-live="polite">
        <div class="review-label">
          <i :style="{ background: covers.accent(question.subject) }" aria-hidden="true"></i>
          <span>{{ subjectName(question.subject) }}</span>
          <template v-if="labelPoint"
            ><span class="label-sep" aria-hidden="true">/</span
            ><span class="review-point">{{ labelPoint }}</span></template
          >
          <span v-if="preview?.round" class="round-progress"
            >{{ zh ? '继续上次复习' : 'Resume last review' }} · {{ preview.finished }} / {{ preview.total }}</span
          >
        </div>
        <div class="question-excerpt" :title="excerpt">
          <Content v-if="excerpt.includes('$')" :value="excerpt" />
          <template v-else>{{ readable }}</template>
        </div>
      </div>

      <div class="review-actions row">
        <template v-if="state === 'review'">
          <StartReview
            today
            :filters="{}"
            :first="noteId"
            :disabled="loading"
            class="primary review-action"
            @busy="starting = $event"
            @empty="emit('refresh')"
          >
            {{ reviewLabel }}
          </StartReview>
          <div v-if="preview && remaining > 1" class="question-pager row" :aria-busy="loading">
            <button
              type="button"
              :aria-label="zh ? '上一题' : 'Previous question'"
              aria-keyshortcuts="ArrowLeft"
              :disabled="!position || loading || starting"
              @click="move(-1)"
            >
              <ArrowLeft aria-hidden="true" />
            </button>
            <span
              ><b :key="position">{{ two(position + 1) }}</b
              ><i>/</i>{{ two(remaining) }}</span
            >
            <button
              type="button"
              :aria-label="zh ? '下一题' : 'Next question'"
              aria-keyshortcuts="ArrowRight"
              :disabled="position + 1 === remaining || loading || starting"
              @click="move(1)"
            >
              <ArrowRight aria-hidden="true" />
            </button>
          </div>
        </template>
        <button v-else-if="state === 'empty'" type="button" class="primary review-action" @click="open('photo')">
          {{ t.addQuestion }}<Plus aria-hidden="true" />
        </button>
        <RouterLink v-else class="primary review-action" to="/notebooks">
          {{ t.viewNotebook }}<ArrowRight aria-hidden="true" />
        </RouterLink>
      </div>
    </div>
    <div class="review-art" aria-hidden="true">
      <XiaowenImage class="review-mascot" :name="art" :width="190" decorative />
    </div>
  </section>
</template>
