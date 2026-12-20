<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import {
  Search,
  ArrowRight,
  X,
  LoaderCircle,
  RotateCw,
  CircleCheck,
  Clock3,
  CircleAlert,
} from 'lucide-vue-next';
import { api, t, causeName, subjectName } from '../state';
import type { Entry, Summary } from '../model';
import { useCovers } from '../stores/covers';
import XiaowenImage from './XiaowenImage.vue';

type Segment = { text: string; hit: boolean };
type Row = {
  item: Entry;
  subject: string;
  tone: string;
  accent: string;
  question: Segment[];
  helper: Segment[];
  state: string;
  mastered: boolean;
};

const emit = defineEmits<{ close: [restoreFocus?: boolean] }>();
const router = useRouter();
const covers = useCovers();
const popup = ref<HTMLDialogElement>();
const field = ref<HTMLInputElement>();
const query = ref('');
const results = ref<Summary>();
const loading = ref(true);
const failed = ref(false);
const active = ref(-1);
const composing = ref(false);
const narrow = ref(false);
const viewportHeight = ref(0);
let composedAt = 0;
let timer: number | undefined;
let controller: AbortController | undefined;
let seq = 0;

const trimmed = computed(() => query.value.trim());
const path = computed(() => ({ name: 'book', query: trimmed.value ? { q: trimmed.value } : {} }));
const items = computed(() => results.value?.items ?? []);
const total = computed(() => results.value?.total ?? 0);
const dialogStyle = computed(() =>
  narrow.value && viewportHeight.value
    ? { height: viewportHeight.value + 'px', maxHeight: viewportHeight.value + 'px' }
    : undefined,
);

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function segments(text: string, keyword: string): Segment[] {
  const kw = keyword.trim();
  if (!kw) return [{ text, hit: false }];
  const re = new RegExp(escapeRegExp(kw), 'gi');
  const out: Segment[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) && out.length < 80) {
    if (match.index > last) out.push({ text: text.slice(last, match.index), hit: false });
    out.push({ text: match[0], hit: true });
    last = match.index + match[0].length;
    if (!match[0].length) re.lastIndex += 1;
  }
  if (last < text.length) out.push({ text: text.slice(last), hit: false });
  return out;
}
function helperText(item: Entry) {
  const points = Array.isArray(item.knowledgePoints) ? item.knowledgePoints.filter(Boolean) : [];
  const cause = item.errorType && item.errorType !== '待确认' ? causeName(item.errorType) : '';
  const kw = trimmed.value.toLowerCase();
  const parts: string[] = [];
  if (points.length) parts.push(points.slice(0, 2).join(' · '));
  if (cause && (!points.length || (kw && cause.toLowerCase().includes(kw)))) parts.push(cause);
  return parts.join(' · ');
}
function stateLabel(item: Entry) {
  return item.masteryLevel === 2
    ? t.value.mastered
    : item.masteryLevel === 1
      ? t.value.practice.grades[1]
      : t.value.review;
}
const rows = computed<Row[]>(() =>
  items.value.map((item) => {
    const helper = helperText(item);
    return {
      item,
      subject: subjectName(item.subject),
      tone: covers.tone(item.subject),
      accent: covers.accent(item.subject),
      question: segments(item.questionText || '', trimmed.value),
      helper: helper ? segments(helper, trimmed.value) : [],
      state: stateLabel(item),
      mastered: item.masteryLevel === 2,
    };
  }),
);

function schedule(q: string, immediate = false) {
  window.clearTimeout(timer);
  controller?.abort();
  const ticket = ++seq;
  loading.value = true;
  failed.value = false;
  active.value = -1;
  results.value = undefined;
  const wait = immediate || !q ? 0 : 240;
  timer = window.setTimeout(async () => {
    const ctrl = new AbortController();
    controller = ctrl;
    try {
      const params = new URLSearchParams({ limit: '5' });
      if (q) params.set('q', q);
      const reply = await api<Summary>('/notes?' + params, 'GET', undefined, ctrl.signal);
      if (ticket !== seq || ctrl.signal.aborted) return;
      results.value = reply;
      loading.value = false;
    } catch {
      if (ticket !== seq || ctrl.signal.aborted) return;
      failed.value = true;
      loading.value = false;
    }
  }, wait);
}
function onInput(e: Event) {
  query.value = (e.target as HTMLInputElement).value;
  if (composing.value) return;
  schedule(trimmed.value);
}
function onCompositionStart() {
  composing.value = true;
}
function onCompositionEnd(e: CompositionEvent) {
  composing.value = false;
  composedAt = Date.now();
  query.value = (e.target as HTMLInputElement).value;
  schedule(trimmed.value);
}
function clear() {
  composing.value = false;
  composedAt = 0;
  query.value = '';
  field.value?.focus();
  schedule('', true);
}
function retry() {
  schedule(trimmed.value, true);
  field.value?.focus();
}
function close() {
  emit('close', true);
}
function move(direction: number) {
  const len = rows.value.length;
  if (!len) return;
  active.value =
    active.value < 0 ? (direction > 0 ? 0 : len - 1) : (active.value + len + direction) % len;
  nextTick(() =>
    popup.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }),
  );
}
function jump(i = -1) {
  const id = rows.value[i]?.item.id;
  emit('close', false);
  router.push(
    id
      ? { name: 'detail', params: { id }, query: { from: router.resolve(path.value).fullPath } }
      : path.value,
  );
}
function onKey(e: KeyboardEvent) {
  if (e.isComposing || composing.value || e.keyCode === 229) return;
  if (e.key === 'Tab') {
    const el = popup.value;
    if (!el) return;
    const focusables = Array.from(el.querySelectorAll<HTMLElement>('input, button:not(:disabled)'));
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const index = focusables.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey) {
      if (index <= 0) {
        e.preventDefault();
        last.focus();
      }
    } else if (index === -1 || index === focusables.length - 1) {
      e.preventDefault();
      first.focus();
    }
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    move(e.key === 'ArrowDown' ? 1 : -1);
    field.value?.focus();
    return;
  }
  if (e.key === 'Enter' && e.target === field.value) {
    e.preventDefault();
    // Safari can commit an IME candidate just before the Enter keydown arrives.
    if (Date.now() - composedAt < 80) return;
    jump(active.value);
  }
}
function syncViewport() {
  narrow.value = window.innerWidth <= 760;
  viewportHeight.value = Math.round(window.visualViewport?.height || window.innerHeight);
}

onMounted(() => {
  popup.value?.showModal();
  field.value?.focus();
  syncViewport();
  window.addEventListener('resize', syncViewport);
  window.visualViewport?.addEventListener('resize', syncViewport);
  schedule('');
});
onBeforeUnmount(() => {
  window.clearTimeout(timer);
  controller?.abort();
  window.removeEventListener('resize', syncViewport);
  window.visualViewport?.removeEventListener('resize', syncViewport);
  popup.value?.close();
});
</script>

<template>
  <dialog
    class="omni"
    ref="popup"
    :aria-label="t.shell.search"
    :style="dialogStyle"
    @cancel.prevent="close"
    @click.self="close"
    @keydown="onKey"
  >
    <div class="omni-field">
      <Search class="omni-icon" aria-hidden="true" />
      <input
        ref="field"
        type="text"
        inputmode="search"
        enterkeyhint="search"
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        :aria-label="t.shell.search"
        aria-controls="quick-matches"
        :aria-expanded="true"
        :aria-activedescendant="active >= 0 && rows[active] ? 'match-' + active : undefined"
        :placeholder="t.shell.searchHint"
        :value="query"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        maxlength="200"
        @input="onInput"
        @compositionstart="onCompositionStart"
        @compositionend="onCompositionEnd"
      />
      <button
        v-if="query"
        type="button"
        class="omni-iconbtn"
        :aria-label="t.shell.searchClearKeyword"
        :title="t.shell.searchClearKeyword"
        @click="clear"
      >
        <X aria-hidden="true" />
      </button>
      <button
        type="button"
        class="omni-close"
        :aria-label="t.close"
        :title="t.close"
        @click="close"
      >
        <X aria-hidden="true" />
      </button>
    </div>

    <div class="omni-head">
      <span>{{ trimmed ? t.shell.searchResults : t.shell.recent }}</span>
      <span v-if="trimmed && results && !loading && !failed" class="omni-count">{{ total }}</span>
    </div>

    <div class="omni-results" id="quick-matches" role="listbox" :aria-label="t.shell.search">
      <div v-if="loading" class="search-status" role="status">
        <LoaderCircle class="spinning" aria-hidden="true" />{{ t.shell.searching }}
      </div>

      <div v-else-if="failed" class="search-state" role="alert">
        <CircleAlert aria-hidden="true" />
        <strong>{{ t.shell.searchFailed }}</strong>
        <button type="button" class="search-retry" @click="retry">
          <RotateCw aria-hidden="true" />{{ t.shell.searchRetry }}
        </button>
      </div>

      <div v-else-if="!rows.length" class="search-empty" :class="{ plain: !trimmed }">
        <template v-if="trimmed">
          <XiaowenImage class="search-art" name="search" :width="92" decorative />
          <strong>{{ t.shell.noMatch }}</strong>
          <p>{{ t.shell.noMatchHint }}</p>
          <button type="button" class="search-clear-link" @click="clear">
            {{ t.shell.searchClearKeyword }}
          </button>
        </template>
        <template v-else>
          <strong>{{ t.shell.searchEmptyRecent }}</strong>
          <p>{{ t.recentEmpty }}</p>
        </template>
      </div>

      <template v-else>
        <button
          v-for="(row, i) in rows"
          :id="'match-' + i"
          :key="row.item.id"
          type="button"
          class="hit"
          role="option"
          :aria-selected="i === active"
          @click="jump(i)"
          @pointermove="active = i"
          @focus="active = i"
        >
          <span
            class="hit-subject"
            :style="{ background: row.tone, color: row.accent }"
            aria-hidden="true"
            >{{ row.subject }}</span
          >
          <span class="hit-copy">
            <span class="hit-question"
              ><template v-for="(seg, si) in row.question" :key="si"
                ><mark v-if="seg.hit" class="search-hit">{{ seg.text }}</mark
                ><template v-else>{{ seg.text }}</template></template
              ></span
            >
            <small v-if="row.helper.length" class="hit-helper"
              ><template v-for="(seg, si) in row.helper" :key="si"
                ><mark v-if="seg.hit" class="search-hit">{{ seg.text }}</mark
                ><template v-else>{{ seg.text }}</template></template
              ></small
            >
          </span>
          <span class="hit-state" :class="row.mastered ? 'ok' : 'review'">
            <CircleCheck v-if="row.mastered" aria-hidden="true" />
            <Clock3 v-else aria-hidden="true" />
            {{ row.state }}
          </span>
          <ArrowRight class="hit-arrow" aria-hidden="true" />
        </button>
      </template>
    </div>

    <footer class="omni-foot">
      <div class="omni-keys" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd>{{ t.shell.keySelect }}</span>
        <span><kbd>Enter</kbd>{{ t.shell.keyOpen }}</span>
        <span><kbd>Esc</kbd>{{ t.shell.keyClose }}</span>
      </div>
      <button type="button" class="show-results" @click="jump()">
        {{ t.shell.viewAll }}<ArrowRight aria-hidden="true" />
      </button>
    </footer>
  </dialog>
</template>
