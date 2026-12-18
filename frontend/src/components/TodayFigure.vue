<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Pause, Play } from 'lucide-vue-next';
import { chatOpen, dialog, lang } from '../state';
import { useLayoutStore } from '../stores/layout';
import { storeToRefs } from 'pinia';
import Collage from './Collage.vue';
import poster from '../assets/wengu/open-book.webp';
import type { createScene } from './bookScene';

const props = defineProps<{ index: number }>();
const frame = ref<HTMLDivElement>(),
  canvas = ref<HTMLCanvasElement>();
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const quiet = ref(reduced.matches);
const { paused } = storeToRefs(useLayoutStore());
const visible = ref(false),
  ready = ref(false),
  offscreen = ref(document.hidden);
const blocked = computed(
  () => quiet.value || paused.value || !visible.value || offscreen.value || !!dialog.value || chatOpen.value,
);
const label = computed(() =>
  lang.value === 'zh'
    ? paused.value
      ? '播放插画'
      : '暂停插画'
    : paused.value
      ? 'Play illustration'
      : 'Pause illustration',
);
let scene: ReturnType<typeof createScene>, observer: IntersectionObserver, resize: ResizeObserver;
let raf = 0,
  last = 0,
  elapsed = 0,
  dx = 0,
  dy = 0,
  tx = 0,
  ty = 0,
  turn = 1,
  direction = 1;
let disposed = false,
  failed = false,
  loading = false;
let idleHandle: number | undefined,
  idleTimer: number | undefined;
type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};
function cancelScheduled() {
  const win = window as IdleWindow;
  if (idleHandle !== undefined) {
    win.cancelIdleCallback?.(idleHandle);
    idleHandle = undefined;
  }
  if (idleTimer !== undefined) {
    window.clearTimeout(idleTimer);
    idleTimer = undefined;
  }
}
function scheduleScene() {
  cancelScheduled();
  if (disposed || failed || loading || scene || blocked.value) return;
  const win = window as IdleWindow;
  if (win.requestIdleCallback) {
    idleHandle = win.requestIdleCallback(
      () => {
        idleHandle = undefined;
        if (!disposed && !failed && !loading && !scene && !blocked.value) void createSceneNow();
      },
      { timeout: 400 },
    );
  } else {
    idleTimer = window.setTimeout(
      () => {
        idleTimer = undefined;
        if (!disposed && !failed && !loading && !scene && !blocked.value) void createSceneNow();
      },
      160,
    );
  }
}
function pause() {
  paused.value = !paused.value;
}
function aim(e: PointerEvent) {
  if (!frame.value || blocked.value) return;
  const bounds = frame.value.getBoundingClientRect();
  tx = (2 * (e.clientX - bounds.left)) / bounds.width - 1;
  ty = 1 - (2 * (e.clientY - bounds.top)) / bounds.height;
}
function reset() {
  tx = ty = 0;
}
function onFrame(now: number) {
  if (!scene || blocked.value) return;
  raf = requestAnimationFrame(onFrame);
  if (last && now - last < (turn < 1 ? 14 : 30)) return;
  const dt = last ? Math.min((now - last) / 1000, 0.09) : 0;
  last = now;
  elapsed += dt;
  turn = Math.min(1, turn + dt / 0.48);
  const mix = 1 - Math.exp(-dt * 7.8);
  dx += (tx - dx) * mix;
  dy += (ty - dy) * mix;
  scene.draw(elapsed, dx, dy, (1 - Math.cos(Math.PI * turn)) / 2, direction);
}
function paint() {
  if (!scene || !canvas.value) return;
  const w = Math.min(1450, Math.round(canvas.value.clientWidth * Math.min(2, window.devicePixelRatio)));
  if (!w) return;
  scene.resize(w);
  scene.draw(elapsed, dx, dy, 0, 1);
}
function fallback() {
  cancelScheduled();
  failed = true;
  ready.value = false;
  cancelAnimationFrame(raf);
}
async function createSceneNow() {
  if (disposed || failed || loading || scene || blocked.value || !canvas.value) return;
  loading = true;
  try {
    const { createScene } = await import('./bookScene');
    if (disposed || failed || !canvas.value || blocked.value) return;
    scene = createScene(canvas.value);
    if (!scene) {
      fallback();
      return;
    }
    paint();
    ready.value = true;
  } catch {
    fallback();
    return;
  } finally {
    loading = false;
  }
  if (!blocked.value && !disposed && scene) {
    last = 0;
    raf = requestAnimationFrame(onFrame);
  }
}
function sync() {
  cancelAnimationFrame(raf);
  last = 0;
  if (failed || disposed) return;
  if (blocked.value || loading) {
    cancelScheduled();
    turn = 1;
    reset();
    if (!offscreen.value && visible.value) scene?.draw(elapsed, dx, dy, 0, 1);
    return;
  }
  if (scene) {
    cancelScheduled();
    raf = requestAnimationFrame(onFrame);
    return;
  }
  scheduleScene();
}
function change() {
  quiet.value = reduced.matches;
  offscreen.value = document.hidden;
}
watch(blocked, sync);
watch(
  () => props.index,
  (next, prev) => {
    if (!blocked.value) {
      direction = next > prev ? 1 : -1;
      turn = 0;
    }
  },
);
onMounted(() => {
  observer = new IntersectionObserver(([entry]) => {
    visible.value = entry.isIntersecting;
  });
  observer.observe(frame.value!);
  resize = new ResizeObserver(paint);
  resize.observe(canvas.value!);
  document.addEventListener('visibilitychange', change);
  reduced.addEventListener('change', change);
});
onBeforeUnmount(() => {
  disposed = true;
  cancelScheduled();
  cancelAnimationFrame(raf);
  observer?.disconnect();
  resize?.disconnect();
  document.removeEventListener('visibilitychange', change);
  reduced.removeEventListener('change', change);
  scene?.dispose();
});
</script>
<template>
  <div
    ref="frame"
    class="book-scene"
    :class="{ 'is-paused': blocked }"
    @pointermove="aim"
    @pointerleave="reset"
  >
    <Collage />
    <div class="book-ground" aria-hidden="true"></div>
    <div class="book-art" aria-hidden="true">
      <img v-show="!ready" :src="poster" alt="" width="1400" height="980" draggable="false" />
      <canvas
        ref="canvas"
        :style="{ visibility: ready ? 'visible' : 'hidden' }"
        @webglcontextlost="fallback"
      ></canvas>
    </div>
    <button v-if="!quiet" class="pause-scene" :aria-label="label" :title="label" @click="pause">
      <Play v-if="paused" /><Pause v-else />
    </button>
  </div>
</template>

<style>
.wg .book-scene {
  width: 100%;
  aspect-ratio: 620/460;
  position: relative;
  isolation: isolate;
  align-self: center;
  grid-column: 2;
}
.wg .book-ground {
  position: absolute;
  left: 22%;
  bottom: 10.4%;
  width: 58%;
  height: 16%;
  background: radial-gradient(ellipse closest-side, #2804409c 8%, #210d5563 47%, transparent);
  transform: rotate(10deg);
  animation: ground-float 5s ease-in-out infinite;
}
.wg .book-art {
  position: absolute;
  top: 13%;
  left: 12%;
  width: 80%;
  aspect-ratio: 10/7;
  pointer-events: none;
  filter: url(#page-frost) drop-shadow(1px 9px 7px rgb(14 7 60 / 0.22));
}
.wg .book-art :is(canvas, img) {
  position: absolute;
  width: 100%;
  height: 100%;
  inset: 0;
}
.wg .book-art img {
  animation: gentle-float 5s ease-in-out infinite alternate;
}
.wg .pause-scene {
  position: absolute;
  top: 88%;
  left: 93%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  width: 33px;
  height: 33px;
  color: #fff;
  background: #171639b8;
  border: 1.5px solid #fff;
  box-shadow: 0 1px 5px #13084150;
}
.wg .pause-scene:hover {
  background: #15143e;
}
.wg .pause-scene:enabled:active {
  transform: translate(-50%, -50%) scale(0.96);
}
.wg .pause-scene::after {
  content: attr(aria-label);
  position: absolute;
  bottom: calc(100% + 8px);
  right: 0;
  font-size: 12px;
  white-space: nowrap;
  background: #111827;
  color: white;
  padding: 5px 10px;
  border-radius: 6px;
  opacity: 0;
  transition: opacity 0.15s;
  pointer-events: none;
}
.wg .pause-scene:is(:hover, :focus-visible)::after {
  opacity: 1;
}
.wg .pause-scene .lucide {
  width: 14px;
  height: 14px;
  fill: currentColor;
}
.wg .book-scene.is-paused :is(.book-ground, img) {
  animation-play-state: paused;
}
@keyframes ground-float {
  50% {
    opacity: 0.68;
  }
}
@keyframes gentle-float {
  to {
    transform: translateY(-1.6%);
  }
}
</style>
