<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-vue-next';
import { causes } from '../model';
import { t, causeName, subjectName } from '../state';
const props = defineProps<{ filters: Record<string, string>; cards: boolean }>();
const emit = defineEmits<{ change: [filters: Record<string, string>]; reset: []; toggleView: [cards: boolean] }>();
const term = ref(props.filters.q);
const extra = ref(false);
const advanced = ref({ cause: '', from: '', to: '' });
let pending: number | undefined;
watch(
  () => props.filters.q,
  (q) => {
    clearTimeout(pending);
    term.value = q;
  },
  { immediate: true },
);
watch(
  [() => props.filters.cause, () => props.filters.from, () => props.filters.to],
  ([cause, from, to]) => {
    advanced.value = { cause, from, to };
  },
  { immediate: true },
);
onUnmounted(() => clearTimeout(pending));
function submit(values: Record<string, string> = {}) {
  clearTimeout(pending);
  emit('change', { q: term.value.trim(), ...values });
}
function search(e: Event) {
  clearTimeout(pending);
  if (!(e as InputEvent).isComposing) pending = window.setTimeout(() => submit(), 350);
}
function clear() {
  term.value = '';
  submit();
}
function reset() {
  clearTimeout(pending);
  term.value = '';
  advanced.value = { cause: '', from: '', to: '' };
  emit('reset');
}
const invalidDates = computed(() => advanced.value.to && advanced.value.from > advanced.value.to);
const chips = computed(() => {
  const { subject, tag, cause, from, to } = props.filters;
  return [
    { key: 'subject', label: subjectName(subject) },
    { key: 'tag', label: tag },
    { key: 'cause', label: causeName(cause) },
    { key: 'from', label: from ? t.value.start + ' ' + from : '' },
    { key: 'to', label: to ? t.value.end + ' ' + to : '' },
  ].filter((chip) => chip.label);
});
const statusTabs = ['', 'review', 'mastered'] as const;
</script>
<template>
  <div class="book-toolbar">
    <form class="book-search" @submit.prevent="submit()">
      <button type="submit" :aria-label="t.search"><Search /></button>
      <input
        v-model="term"
        type="search"
        :placeholder="t.search"
        :aria-label="t.search"
        maxlength="200"
        @input="search"
        @compositionend="search"
      />
      <button v-if="term" type="button" :aria-label="t.clearSearch" @click="clear"><X /></button>
      <button
        type="button"
        :aria-label="t.moreFilters"
        :title="t.moreFilters"
        :aria-expanded="extra"
        aria-controls="filter-options"
        :class="{ active: extra || filters.cause || filters.from || filters.to }"
        @click="extra = !extra"
      >
        <SlidersHorizontal />
      </button>
    </form>
    <div class="status-options segments" role="group" :aria-label="t.status">
      <button
        v-for="key in statusTabs"
        :key="key"
        :aria-pressed="filters.status === key"
        @click="submit({ status: key })"
      >
        {{ key ? t[key] : t.allLabel }}
      </button>
    </div>
    <div class="row book-display">
      <button
        class="sort-notes"
        :title="t.sortByTime"
        @click="submit({ order: filters.order === 'oldest' ? '' : 'oldest' })"
      >
        <ArrowUpNarrowWide v-if="filters.order === 'oldest'" /><ArrowDownWideNarrow v-else />
        {{ filters.order === 'oldest' ? t.oldest : t.newest }}
      </button>
      <div class="view-options segments">
        <button
          :aria-pressed="!cards"
          :aria-label="t.listView"
          :title="t.listView"
          @click="emit('toggleView', false)"
        >
          <List />
        </button>
        <button
          :aria-pressed="cards"
          :aria-label="t.cardView"
          :title="t.cardView"
          @click="emit('toggleView', true)"
        >
          <LayoutGrid />
        </button>
      </div>
    </div>
  </div>
  <form
    v-show="extra"
    id="filter-options"
    class="advanced-options row wrap"
    @submit.prevent="!invalidDates && submit(advanced)"
  >
    <label class="field"
      >{{ t.category }}
      <select v-model="advanced.cause">
        <option value="">{{ t.causesAll }}</option>
        <option v-for="cause in causes" :key="cause" :value="cause">{{ causeName(cause) }}</option>
      </select>
    </label>
    <label class="field">{{ t.start }}<input type="date" v-model="advanced.from" :max="advanced.to" /></label>
    <label class="field">{{ t.end }}<input type="date" v-model="advanced.to" :min="advanced.from" /></label>
    <button class="primary" :disabled="!!invalidDates">{{ t.apply }}</button>
    <button type="button" class="secondary" @click="reset">{{ t.clearFilters }}</button>
    <span v-if="invalidDates" class="danger" role="alert">{{ t.dateOrder }}</span>
  </form>
  <div v-if="chips.length" class="active-filters row wrap">
    <button
      v-for="chip in chips"
      :key="chip.key"
      class="tag"
      :aria-label="t.removeFilter + ' ' + chip.label"
      @click="submit({ [chip.key]: '' })"
    >
      {{ chip.label }}<X />
    </button>
  </div>
  <slot :reset="reset" />
</template>
