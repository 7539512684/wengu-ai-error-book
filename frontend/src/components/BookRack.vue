<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount, onMounted, nextTick } from 'vue';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Pause,
  Play,
  Plus,
  Ellipsis,
  SlidersHorizontal,
} from 'lucide-vue-next';
import { bookName } from '../notebookScope';
import { t, lang, dialog } from '../state';
import { useLayoutStore } from '../stores/layout';
import { type Book, jacket, num, mix, smooth, clamp, bookInfo } from './bookArt';
const props = defineProps<{ books: Book[]; focus: string; active: boolean }>();
const emit = defineEmits<{
  focus: [name: string];
  open: [book: Book, keyboard: boolean];
  create: [];
  manage: [book?: Book];
  add: [];
}>();
const zh = computed(() => lang.value === 'zh');
const layout = useLayoutStore();
const rack = ref<HTMLElement>();
const selected = computed(() =>
  Math.max(
    0,
    props.books.findIndex((book) => book.name === props.focus),
  ),
);
const position = ref(selected.value);
const current = computed(() => props.books[selected.value]);
const total = computed(() => props.books.length);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const wrap = (n: number) => ((n % total.value) + total.value) % total.value;
const playing = ref(false),
  rolling = ref(false),
  dragging = ref(false);
let timer: number | undefined,
  frame = 0;
let drag: { id: number; x: number; start: number; step: number } | undefined;
let suppress = false;
function stop() {
  clearInterval(timer);
  playing.value = false;
}
function cancel() {
  cancelAnimationFrame(frame);
  rolling.value = false;
}
function reset() {
  cancel();
  stop();
  drag = undefined;
  dragging.value = false;
  position.value = selected.value;
}
watch([() => props.active, () => props.books.map((b) => b.name).join('\u0000'), () => layout.paused], reset);
watch(selected, (n) => {
  if (!rolling.value && !dragging.value) position.value = n;
});
const span = ref(3),
  pitch = ref(21.7);
const observer = new ResizeObserver(() => {
  const el = rack.value;
  if (!el?.clientWidth) return;
  const room = (el.clientWidth / parseFloat(getComputedStyle(el).fontSize) - 70) / 2;
  span.value = Math.max(1, Math.round(room / 21.7));
  pitch.value = Math.max(20, Math.min(25, room / span.value));
});
watch(
  rack,
  (el) => {
    observer.disconnect();
    if (el) observer.observe(el);
  },
  { flush: 'post' },
);
const visible = computed(() => {
  // Render only the spines that fit, with a buffer at both ends. Absolute slots
  // let even a second copy of the same subject glide into the centre.
  if (!total.value) return [];
  const result = [];
  const mid = Math.round(position.value);
  const radius = span.value + 1;
  for (let slot = mid - radius; slot <= mid + radius; slot++) {
    const i = wrap(slot),
      offset = slot - position.value;
    const distance = Math.abs(offset),
      gap = smooth(distance),
      face = 1 - gap;
    const degree = mix(offset < 0 ? 87.4 : 90, 9, face ** 1.6),
      radians = (degree * Math.PI) / 180;
    const x = offset * pitch.value + Math.sign(offset) * gap * 26;
    const sin = Math.sin(radians),
      cos = Math.cos(radians);
    const book = props.books[i],
      art = jacket(book, i);
    result.push({
      slot,
      center: slot === mid,
      book,
      i,
      art,
      style: {
        transform: 'translate3d(' + x + 'em,' + (1 - face) * 1.3 + 'em,0) rotate(' + -3 * face + 'deg)',
        zIndex: Math.round(100 * face + 40 - distance),
        '--turn': degree + 'deg',
        '--recede': -(33.25 * sin + 8.5 * cos) + 'em',
        '--width': 17 * sin + 65 * cos + 'em',
        '--print': smooth(gap * 3),
        '--light': 1 - 0.55 * gap,
        '--cloth': art.base,
        '--dye': art.ivory,
      },
    });
  }
  return result;
});
const indices = computed(() => {
  const start = Math.max(0, Math.min(total.value - 8, selected.value - 3));
  return props.books.map((book, i) => ({ book, i })).slice(start, start + 8);
});
function select(index: number, auto = false, exact = false) {
  if (!props.active || !total.value || (total.value === 1 && !exact)) return;
  if (!auto) stop();
  cancel();
  const start = position.value,
    target = wrap(index),
    half = total.value / 2;
  let diff = wrap(target - start + half) - half;
  if (Math.abs(diff) === half && index > selected.value) diff = half;
  if (exact) diff = index - start;
  emit('focus', props.books[target].name);
  if (reduce.matches || layout.paused || Math.abs(diff) < 0.001) {
    position.value = target;
    return;
  }
  const duration = Math.min(1100, 540 + 100 * Math.abs(diff));
  const begin = performance.now();
  rolling.value = true;
  function step(now: number) {
    const f = clamp((now - begin) / duration);
    if (f === 1) {
      cancel();
      position.value = start + diff;
      return;
    }
    position.value = start + diff * (1 - (1 - f) ** 4 * (1 + 4 * f));
    frame = requestAnimationFrame(step);
  }
  frame = requestAnimationFrame(step);
}
function click(index: number, keyboard: boolean, slot: number) {
  if (suppress && !keyboard) {
    suppress = false;
    return;
  }
  if (slot !== Math.round(position.value) || index !== selected.value) select(slot, false, true);
  else {
    reset();
    emit('open', current.value, keyboard);
  }
}
function autoPlay() {
  if (playing.value) {
    stop();
    return;
  }
  playing.value = true;
  timer = window.setInterval(() => {
    if (
      !document.hidden &&
      !dialog.value &&
      !rack.value?.matches(':hover,:focus-within') &&
      !rolling.value &&
      !drag
    )
      select(selected.value + 1, true);
  }, 4000);
}
function down(e: PointerEvent) {
  if (e.button !== 0 || !e.isPrimary || !rack.value) return;
  suppress = false;
  if (!total.value) return;
  stop();
  drag = {
    id: e.pointerId,
    x: e.clientX,
    start: position.value,
    step: Math.max(44, rack.value.offsetHeight * 0.32),
  };
}
function move(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id || !rack.value) return;
  const dx = drag.x - e.clientX;
  if (!dragging.value) {
    if (Math.abs(dx) < 5) return;
    cancel();
    dragging.value = true;
    rack.value.setPointerCapture(e.pointerId);
  }
  position.value = drag.start + dx / drag.step;
  const nearest = wrap(Math.round(position.value));
  if (nearest !== selected.value) emit('focus', props.books[nearest].name);
}
function release(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  const start = drag.start;
  drag = undefined;
  if (!dragging.value) return;
  dragging.value = false;
  suppress = true;
  const delta = position.value - start;
  select(
    Math.abs(delta) > 0.22 && Math.abs(delta) < 0.5
      ? Math.round(start) + Math.sign(delta)
      : Math.round(position.value),
    false,
    true,
  );
}
function keys(e: KeyboardEvent) {
  if (
    !props.active ||
    !['ArrowLeft', 'ArrowRight'].includes(e.key) ||
    e.isComposing ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    drag
  )
    return;
  if (
    (e.target as Element)?.closest(
      'input,textarea,select,dialog,aside,nav,[contenteditable],.book-list,.shell-header',
    )
  )
    return;
  e.preventDefault();
  select(selected.value + (e.key === 'ArrowRight' ? 1 : -1));
  if (rack.value?.contains(e.target as Node))
    nextTick(() =>
      rack.value?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true }),
    );
}
onMounted(() => {
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('keydown', keys);
});
onBeforeUnmount(() => {
  observer.disconnect();
  reset();
  window.removeEventListener('pointermove', move);
  window.removeEventListener('pointerup', release);
  window.removeEventListener('pointercancel', release);
  window.removeEventListener('keydown', keys);
});
</script>
<template>
  <section class="wb-home" :aria-label="t.bookshelf">
    <div class="row wrap wb-top">
      <h2>{{ zh ? '我的书架' : 'My bookshelf' }}</h2>
      <small>{{ total }} {{ zh ? '本' : total === 1 ? 'book' : 'books' }}</small>
      <button
        class="wb-create"
        @click="
          stop();
          emit('create');
        "
      >
        <Plus />{{ zh ? '新增学科' : 'Add subject' }}
      </button>
      <button
        v-if="total"
        class="wb-create"
        @click="
          stop();
          emit('manage');
        "
      >
        <SlidersHorizontal />{{ zh ? '管理书架' : 'Manage shelf' }}
      </button>
      <div v-if="total > 1" class="wb-index">
        <button
          v-for="{ book, i } in indices"
          :key="book.name"
          :aria-pressed="selected === i"
          :aria-label="bookName(book.name)"
          @click="select(i)"
        >
          {{ num(i + 1) }}
        </button>
        <button
          :aria-pressed="playing"
          :aria-label="playing ? (zh ? '暂停轮播' : 'Pause') : zh ? '自动轮播' : 'Auto play'"
          @click="autoPlay"
        >
          <Pause v-if="playing" /><Play v-else />
        </button>
      </div>
      <button
        class="primary"
        @click="
          stop();
          emit('add');
        "
      >
        <Plus />{{ t.add }}
      </button>
    </div>
    <template v-if="current">
      <div class="studio-band">
        <div
          ref="rack"
          class="wb-rack"
          :class="{
            'wb-long': total > 6,
            'wb-rolling': rolling,
            'wb-drag': dragging,
          }"
          @pointerdown="down"
          @lostpointercapture="release"
        >
          <button
            v-for="{ book, i, art, style, slot, center } in visible"
            :key="slot"
            :data-slot="slot"
            :tabindex="center ? 0 : -1"
            class="wb-slot"
            :style="style"
            :aria-pressed="center"
            :aria-label="(center ? (zh ? '打开' : 'Open ') : zh ? '切换到' : 'Show ') + bookName(book.name)"
            @click="click(i, !$event.detail, slot)"
          >
            <span class="wb-lift" aria-hidden="true"
              ><span class="wb-solid">
                <span class="wb-spine"
                  ><span class="wb-imprint"
                    ><img :src="art.image" draggable="false" alt="" /><b
                      :style="{
                        fontSize: Math.min(6.6, 49 / (book.name.length + 3)) + 'em',
                      }"
                      >{{ book.name }}错题本</b
                    ><i>{{ num(i + 1) }}</i></span
                  ></span
                >
                <span class="wb-face"><img :src="art.image" draggable="false" alt="" /></span> </span
            ></span>
          </button>
        </div>
        <button
          class="studio-more"
          :aria-label="zh ? '管理当前书本' : 'Manage current book'"
          @click="
            stop();
            emit('manage', current);
          "
        >
          <Ellipsis />
        </button>
      </div>
      <div class="wb-caption">
        <button
          v-if="total > 1"
          class="wb-arrow"
          :aria-label="zh ? '上一本' : 'Previous book'"
          @click="select(selected - 1)"
        >
          <ArrowLeft />
        </button>
        <button
          class="wb-name"
          aria-live="polite"
          @click="
            reset();
            emit('open', current, !$event.detail);
          "
        >
          <b>{{ bookName(current.name) }}<ChevronRight /></b><small>{{ bookInfo(current, zh) }}</small>
        </button>
        <button
          v-if="total > 1"
          class="wb-arrow"
          :aria-label="zh ? '下一本' : 'Next book'"
          @click="select(selected + 1)"
        >
          <ArrowRight />
        </button>
      </div>
    </template>
    <div v-else class="panel empty shelf-empty">{{ t.noBooks }}</div>
  </section>
</template>
