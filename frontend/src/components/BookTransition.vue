<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { type Book, jacket, num, clamp, mix, smooth } from './bookArt';
import { bookName } from '../notebookScope';
import { lang } from '../state';
const props = defineProps<{ book: Book; index: number; opening: boolean; keyboard: boolean }>();
const emit = defineEmits<{ switch: []; done: [] }>();
const stage = ref<HTMLElement>();
const art = jacket(props.book, props.index);
let raf = 0,
  changed = false;
let resize: ResizeObserver | undefined;
function swap() {
  if (changed) return;
  changed = true;
  emit('switch');
}
function skip() {
  cancelAnimationFrame(raf);
  swap();
  emit('done');
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    skip();
  }
}
function rect(el: HTMLElement, parent: HTMLElement) {
  const b = el.getBoundingClientRect(),
    root = parent.getBoundingClientRect();
  return { x: b.left - root.left, y: b.top - root.top, w: b.width, h: b.height };
}
onMounted(() => {
  const root = stage.value!,
    host = root.parentElement!,
    opening = props.opening;
  let box = host.getBoundingClientRect();
  const q = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
  let cover: { x: number; y: number; w: number } | undefined, stamp: typeof cover;
  // Measure each endpoint only when its route is visible. Both share the same page coordinates.
  function measure() {
    const slot = host.querySelector<HTMLElement>('.wb-slot[aria-pressed=true]');
    const mini = host.querySelector<HTMLElement>('.wb-mini');
    if (slot?.offsetWidth) {
      const b = rect(slot, host),
        w = slot.offsetWidth;
      cover = { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - w * 0.75, w };
    }
    if (mini?.offsetWidth) stamp = rect(mini, host);
  }
  measure();
  // Changing the list can add/remove a scrollbar. Track the new endpoints
  // without interrupting the turn or starting its timeline over.
  resize = new ResizeObserver(() => {
    box = host.getBoundingClientRect();
    measure();
  });
  resize.observe(host);
  if (props.keyboard) q('button').focus({ preventScroll: true });
  document.addEventListener('keydown', key, true);
  const wipe = q('.wb-wipe'),
    codex = q('.wb-codex'),
    board = q('.wb-board'),
    pages = all('.wb-turnpage'),
    shadow = q('.wb-soil'),
    wash = q('.wb-wash'),
    mini = q('.wb-postage');
  const place = (el: HTMLElement, x: number, y: number, w: number) => {
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
  };
  const cy = Math.max(219, Math.min(255, Math.min(box.height, window.innerHeight) * 0.31));
  const paint = (t: number) => {
    const width = box.width,
      maxW = Math.min(238, width * 0.393),
      hinge = width / 2,
      top = cy - maxW * 0.75;
    const segment = (a: number, b: number) => smooth((t - a) / (b - a));
    const withdraw = segment(0, 0.225),
      unfold = segment(0.27, 0.66),
      rise = segment(0.015, 0.335),
      spread = segment(0.736, 0.935);
    const closed = cover || { x: hinge, y: top, w: maxW };
    const w = mix(closed.w, maxW, rise),
      x = mix(closed.x, hinge, rise),
      y = mix(closed.y, top, rise) - Math.sin(Math.PI * rise) * 17;
    wipe.style.opacity = String(withdraw * (1 - segment(0.78, 0.96)));
    place(codex, x, y, w);
    codex.style.fontSize = w / 14 + 'px';
    codex.style.transform =
      'perspective(1200px) rotateZ(' + (-3 + rise * 3) + 'deg) rotateY(' + (9 - 9 * rise) + 'deg)';
    board.style.transform = 'translateZ(' + (3 - 6 * unfold) + 'px) rotateY(' + -180 * unfold + 'deg)';
    board.style.setProperty('--shade', String(Math.sin(unfold * Math.PI)));
    pages.forEach((leaf, j) => {
      const angle = segment(0.414 + 0.041 * j, 0.685 + 0.039 * j);
      const z = mix(1.9 - j * 0.7, j * 0.75, angle);
      leaf.style.transform = 'translateZ(' + z + 'px) rotateY(' + -180 * angle + 'deg)';
      leaf.style.setProperty('--shade', String(Math.sin(angle * Math.PI)));
    });
    place(shadow, x - w * unfold - 12, y + w * 1.5 - 8, w * (1 + unfold) + 24);
    shadow.style.opacity = String(1 - spread);
    const end = stamp || { x: 0, y: 0, w: 1 };
    place(wash, mix(hinge - maxW, 0, spread), mix(top, 0, spread), mix(maxW * 2, width, spread));
    wash.style.height = mix(maxW * 1.5, box.height, spread) + 'px';
    wash.style.borderRadius = (1 - spread) * 9 + 'px';
    wash.style.opacity = String(segment(0.741, 0.832) * (1 - segment(0.838, 0.94)));
    codex.style.opacity = String(1 - segment(0.74, 0.8));
    const fly = segment(0.747, 0.975);
    place(
      mini,
      mix(hinge - maxW, end.x, fly),
      mix(top, end.y, fly) - 16 * Math.sin(fly * Math.PI),
      mix(maxW, end.w, fly),
    );
    mini.style.transform = 'rotate(' + -5 * Math.sin(Math.PI * fly) + 'deg)';
    mini.style.opacity = String(segment(0.785, 0.841));
  };
  const duration = opening ? 1150 : 760;
  let previous: number | undefined, played = 0;
  function tick(now: number) {
    // Don't consume the entire flip in one frame while a cover is being decoded.
    if (previous !== undefined) played += Math.min(now - previous, 64);
    previous = now;
    const elapsed = clamp(played / duration),
      t = opening ? elapsed : 1 - elapsed;
    if (elapsed >= 1) {
      skip();
      return;
    }
    // Switch the query while the opaque paper covers the list.
    if (!changed && (opening ? t > 0.32 : t < 0.66)) swap();
    if (changed && (!cover || !stamp)) measure();
    paint(t);
    raf = requestAnimationFrame(tick);
  }
  paint(opening ? 0 : 1);
  raf = requestAnimationFrame(tick);
});
onBeforeUnmount(() => {
  resize?.disconnect();
  cancelAnimationFrame(raf);
  document.removeEventListener('keydown', key, true);
});
</script>
<template>
  <div
    ref="stage"
    class="wb-stage"
    :style="{ '--cloth': art.base, '--dye': art.ivory, '--art': 'url(' + art.image + ')' }"
  >
    <div class="wb-wipe"></div>
    <div class="wb-soil"></div>
    <div class="wb-codex" aria-hidden="true">
      <div class="wb-hard"></div>
      <div class="wb-frontispiece">
        <span>{{ num(index + 1) }} &nbsp; / &nbsp; {{ art.title }}</span>
        <h2>{{ bookName(book.name) }}</h2>
        <p>
          {{
            lang === 'zh'
              ? '共 ' + book.count + ' 道 · ' + (book.count - book.mastered) + ' 道待复习'
              : book.count + ' notes · ' + (book.count - book.mastered) + ' pending'
          }}
        </p>
      </div>
      <section v-for="k in 3" :key="k" class="wb-turnpage"></section>
      <div class="wb-board">
        <div class="wb-innerboard"><img :src="art.image" alt="" /></div>
        <div class="wb-exterior"><img :src="art.image" alt="" /></div>
      </div>
    </div>
    <div class="wb-wash"></div>
    <div class="wb-postage"><img :src="art.image" alt="" /></div>
    <button class="wb-skip" @click="skip">{{ lang === 'zh' ? '跳过动画' : 'Skip animation' }}</button>
  </div>
</template>
