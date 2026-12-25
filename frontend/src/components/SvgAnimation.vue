<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  LoaderCircle,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-vue-next';
import Modal from '../Modal.vue';
import type { Note } from '../model';
import { api, authorize, failure, lang, t } from '../state';

interface SvgAnimationPayload {
  svgAnimation?: string | null;
  cached?: boolean;
}

const props = defineProps<{ note: Note }>();
const emit = defineEmits<{ close: [] }>();

/** 自动播放延迟：等 iframe 里的 SMIL 文档稳定后再起播，避免第一帧被截断。 */
const AUTO_PLAY_DELAY = 250;
/** 播放器时长上限（秒），防止 AI 写出的超长动画把进度条撑坏。 */
const MAX_DURATION = 120;
/** 判定“已播到结尾”的容差（秒）。 */
const END_EPSILON = 0.02;

const svg = ref('');
const loading = ref(true);
const error = ref('');
const duration = ref(0);
const current = ref(0);
const playing = ref(false);
const ended = ref(false);
const frameReady = ref(false);
const fullscreen = ref(false);

const stage = ref<HTMLElement | null>(null);
const frame = ref<HTMLIFrameElement | null>(null);

let svgEl: SVGSVGElement | null = null;
let tickId = 0;
let autoTimer: number | undefined;
let userTouched = false;
let requestSeq = 0;
let requestCtrl: AbortController | undefined;

const canPlay = computed(() => frameReady.value && duration.value > 0);

const documentHtml = computed(
  () =>
    '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:;">' +
    '<style>html,body{margin:0;height:100%;background:#fff;overflow:hidden}svg{display:block;width:100%;height:100%}</style>' +
    `</head><body>${svg.value}</body></html>`,
);

function langCode(): 'zh' | 'en' {
  return lang.value === 'en' ? 'en' : 'zh';
}

function endpoint(): string {
  return `/tutor/${encodeURIComponent(props.note.id)}/svg-animation`;
}

function isAbort(value: unknown): boolean {
  return typeof value === 'object' && value !== null && (value as { name?: string }).name === 'AbortError';
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

const CLOCK_UNITS: Record<string, number> = { h: 3600, min: 60, s: 1, ms: 0.001 };

/** 解析 SMIL 的时间值：`0s` / `4s` / `500ms` / `1.5s` / `0:04` / `1:02:03`；无意义值返回 null。 */
function parseClock(value: string | null): number | null {
  if (!value) return null;
  const raw = value.trim().toLowerCase();
  if (!raw || raw === 'indefinite' || raw === 'click' || raw === 'accesskey') return null;
  const clock = raw.match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
  if (clock) {
    return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  }
  const timed = raw.match(/^(\d+(?:\.\d+)?)(h|min|s|ms)?$/);
  if (!timed) return null;
  const unit = timed[2] ?? 's';
  return Number(timed[1]) * (CLOCK_UNITS[unit] ?? 1);
}

/**
 * 从净化后的 SVG 里推算动画总时长：只看 SMIL 元素（animate/set/animateTransform/animateMotion）的
 * begin、dur、repeatCount，取最大结束时间，四舍五入到 0.1s，并以 MAX_DURATION 兜底。
 * 没有可解析的动画、或 repeatCount/repeatDur 为 indefinite 时不计入，返回 0（静态展示）。
 */
function computeDuration(root: SVGSVGElement): number {
  let total = 0;
  const nodes = Array.from(
    root.querySelectorAll('animate, set, animateTransform, animateMotion'),
  );
  for (const node of nodes) {
    const durRaw = node.getAttribute('dur');
    if (durRaw !== null && durRaw.trim().toLowerCase() === 'indefinite') continue;
    const repeatRaw = node.getAttribute('repeatCount')?.trim().toLowerCase() ?? '';
    if (repeatRaw === 'indefinite') continue;
    if (node.getAttribute('repeatDur')?.trim().toLowerCase() === 'indefinite') continue;
    const dur = parseClock(durRaw) ?? 0;
    const repeats = repeatRaw ? Number(repeatRaw) : 1;
    const count = Number.isFinite(repeats) && repeats > 0 ? repeats : 1;
    const beginRaw = node.getAttribute('begin');
    // SMIL 的 begin 支持分号分隔的多个起始时间（如 `0s;2s`）；缺省为 0。
    const begins: Array<number | null> =
      beginRaw === null ? [0] : beginRaw.split(';').map(parseClock);
    for (const begin of begins) {
      if (begin === null) continue;
      total = Math.max(total, begin + dur * count);
    }
  }
  if (!(total > 0)) return 0;
  return Math.round(Math.min(total, MAX_DURATION) * 10) / 10;
}

function clearAutoTimer() {
  if (autoTimer !== undefined) {
    window.clearTimeout(autoTimer);
    autoTimer = undefined;
  }
}

function stopTick() {
  if (tickId) {
    cancelAnimationFrame(tickId);
    tickId = 0;
  }
}

/** 清空播放器状态（不触碰 svg 内容与网络请求）；iframe 重载/重新生成前调用。 */
function resetPlayback() {
  stopTick();
  clearAutoTimer();
  svgEl = null;
  userTouched = false;
  frameReady.value = false;
  duration.value = 0;
  current.value = 0;
  playing.value = false;
  ended.value = false;
}

function tick() {
  tickId = 0;
  const el = svgEl;
  if (!el || !playing.value) return;
  const end = duration.value;
  const time = el.getCurrentTime();
  if (end > 0 && time >= end - END_EPSILON) {
    el.pauseAnimations();
    el.setCurrentTime(end);
    current.value = end;
    playing.value = false;
    ended.value = true;
    return;
  }
  current.value = Math.max(0, end > 0 ? Math.min(time, end) : time);
  tickId = requestAnimationFrame(tick);
}

function play() {
  const el = svgEl;
  if (!el || duration.value <= 0) return;
  // 已到结尾（或已拖到结尾附近）时从头开始，否则从当前位置继续。
  if (ended.value || current.value >= duration.value - END_EPSILON) {
    el.pauseAnimations();
    el.setCurrentTime(0);
    current.value = 0;
    ended.value = false;
  }
  el.unpauseAnimations();
  playing.value = true;
  stopTick();
  tickId = requestAnimationFrame(tick);
}

function pause() {
  stopTick();
  const el = svgEl;
  if (el) {
    el.pauseAnimations();
    if (duration.value > 0) {
      current.value = Math.max(0, Math.min(el.getCurrentTime(), duration.value));
    }
  }
  playing.value = false;
}

function toggle() {
  userTouched = true;
  clearAutoTimer();
  if (playing.value) pause();
  else play();
}

function replay() {
  userTouched = true;
  clearAutoTimer();
  const el = svgEl;
  if (!el || duration.value <= 0) return;
  stopTick();
  el.pauseAnimations();
  el.setCurrentTime(0);
  current.value = 0;
  ended.value = false;
  playing.value = false;
  play();
}

/** 拖动进度条：暂停、跳到目标时间；不自动续播（点播放时若未到结尾则从该位置继续）。 */
function seek(event: Event) {
  const el = svgEl;
  if (!el || duration.value <= 0) return;
  const input = event.target as HTMLInputElement | null;
  const value = Number(input?.value);
  if (!Number.isFinite(value)) return;
  userTouched = true;
  clearAutoTimer();
  const next = Math.max(0, Math.min(value, duration.value));
  stopTick();
  el.pauseAnimations();
  el.setCurrentTime(next);
  current.value = next;
  playing.value = false;
  ended.value = next >= duration.value;
}

/** iframe 的 srcdoc 文档加载完成：抓取 SVG 根元素、归零、量时长、延迟自动播放。 */
function onFrameLoad() {
  stopTick();
  clearAutoTimer();
  let el: SVGSVGElement | null = null;
  try {
    el = (frame.value?.contentDocument?.querySelector('svg') as SVGSVGElement | null) ?? null;
  } catch {
    el = null;
  }
  svgEl = el;
  playing.value = false;
  ended.value = false;
  current.value = 0;
  userTouched = false;
  if (!el) {
    duration.value = 0;
    frameReady.value = true;
    return;
  }
  el.pauseAnimations();
  el.setCurrentTime(0);
  duration.value = computeDuration(el);
  frameReady.value = true;
  if (duration.value > 0) {
    autoTimer = window.setTimeout(() => {
      autoTimer = undefined;
      if (!userTouched && !playing.value) play();
    }, AUTO_PLAY_DELAY);
  }
}

function syncFullscreen() {
  fullscreen.value = !!stage.value && document.fullscreenElement === stage.value;
}

async function exitFullscreen() {
  if (!stage.value || document.fullscreenElement !== stage.value) return;
  if (typeof document.exitFullscreen !== 'function') return;
  try {
    await document.exitFullscreen();
  } catch {
    // 浏览器拒绝退出全屏时保持现有状态。
  }
  syncFullscreen();
}

async function toggleFullscreen() {
  const el = stage.value;
  if (!el) return;
  try {
    if (document.fullscreenElement === el) {
      if (typeof document.exitFullscreen === 'function') await document.exitFullscreen();
    } else if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen();
    }
  } catch {
    // 浏览器拒绝进入/退出全屏时保持现有状态。
  }
  syncFullscreen();
}

/**
 * 全屏时按 Esc 退出全屏并拦下事件：弹层内按 Esc 本应只退全屏，不应连带关闭整个弹层。
 * 真实浏览器通常先由全屏逻辑消费 Esc；这里同时覆盖无头浏览器等不自动处理 Esc 的场景。
 */
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !fullscreen.value) return;
  event.preventDefault();
  event.stopPropagation();
  void exitFullscreen();
}

function abortRequest() {
  if (requestCtrl) {
    requestCtrl.abort();
    requestCtrl = undefined;
  }
}

/**
 * 打开弹层：先读缓存（GET）。有缓存直接展示；没有缓存则走 AI 生成（先授权，再 POST regenerate=false）。
 * 请求用序号 + AbortController 保证竞态下只有最新一次能写状态。
 */
async function load() {
  const seq = ++requestSeq;
  abortRequest();
  const controller = new AbortController();
  requestCtrl = controller;
  const { signal } = controller;
  loading.value = true;
  error.value = '';
  try {
    const res = await api<SvgAnimationPayload | null>(
      `${endpoint()}?lang=${langCode()}`,
      'GET',
      undefined,
      signal,
    );
    if (signal.aborted || seq !== requestSeq) return;
    const cached = res?.svgAnimation ?? '';
    if (cached) {
      resetPlayback();
      svg.value = cached;
      error.value = '';
      loading.value = false;
      if (requestCtrl === controller) requestCtrl = undefined;
      return;
    }
  } catch (e) {
    if (isAbort(e) || signal.aborted || seq !== requestSeq) return;
    error.value = failure(e);
    loading.value = false;
    if (requestCtrl === controller) requestCtrl = undefined;
    return;
  }
  await generate(false);
}

/**
 * 生成/重新生成：先 authorize()（false 时不发请求也不报错），再 POST。
 * 重新生成期间保留旧 svg，失败时旧动画仍在、仅显示 error；成功后替换并重载播放器。
 */
async function generate(regenerate: boolean) {
  const seq = ++requestSeq;
  abortRequest();
  const controller = new AbortController();
  requestCtrl = controller;
  const { signal } = controller;
  loading.value = true;
  error.value = '';
  resetPlayback();
  try {
    const allowed = await authorize();
    if (!allowed || signal.aborted || seq !== requestSeq) return;
    const res = await api<SvgAnimationPayload | null>(
      endpoint(),
      'POST',
      { lang: langCode(), regenerate },
      signal,
    );
    if (signal.aborted || seq !== requestSeq) return;
    const next = res?.svgAnimation ?? '';
    if (!next) {
      error.value = t.value.svgFailed;
      return;
    }
    resetPlayback();
    svg.value = next;
    error.value = '';
  } catch (e) {
    if (isAbort(e) || signal.aborted || seq !== requestSeq) return;
    error.value = failure(e);
  } finally {
    // 仅当本次请求仍是最新且未被取消时才复位 loading，避免旧请求覆盖新请求的状态。
    if (seq === requestSeq && !signal.aborted) loading.value = false;
    if (requestCtrl === controller) requestCtrl = undefined;
  }
}

function requestGeneration() {
  if (loading.value) return;
  // 已有动画 → 重新生成；空态 → 首次生成（不强制 regenerate，后端可先回缓存）。
  void generate(!!svg.value);
}

onMounted(() => {
  document.addEventListener('fullscreenchange', syncFullscreen);
  window.addEventListener('keydown', onKeydown, true);
  void load();
});

onBeforeUnmount(() => {
  stopTick();
  clearAutoTimer();
  abortRequest();
  document.removeEventListener('fullscreenchange', syncFullscreen);
  window.removeEventListener('keydown', onKeydown, true);
  void exitFullscreen();
});

// 弹层换题时重置播放器并重新加载（正常由父组件换 key 卸载重建，这里兜底）。
watch(
  () => props.note.id,
  () => {
    resetPlayback();
    svg.value = '';
    void load();
  },
);
</script>

<template>
  <Modal class="svg-dialog" :title="t.svgTitle" :error="error" @close="emit('close')">
    <div v-if="loading" class="svg-loading" role="status" aria-live="polite">
      <LoaderCircle class="svg-spin" aria-hidden="true" />
      <p class="svg-loading-title">{{ t.svgGenerating }}</p>
      <p class="svg-loading-hint">{{ t.svgGeneratingHint }}</p>
    </div>

    <div v-else-if="!svg" class="svg-empty">
      <span class="svg-empty-icon" aria-hidden="true">
        <Sparkles />
      </span>
      <p class="svg-empty-text">{{ t.svgIntro }}</p>
    </div>

    <template v-else>
      <div ref="stage" class="svg-stage">
        <iframe
          ref="frame"
          class="svg-frame"
          sandbox="allow-same-origin"
          :srcdoc="documentHtml"
          :title="t.svgTitle"
          @load="onFrameLoad"
        ></iframe>
      </div>

      <p v-if="frameReady && duration <= 0" class="svg-static" role="status">
        {{ t.svgStatic }}
      </p>

      <div class="svg-controls">
        <button
          type="button"
          class="iconbtn svg-play"
          :disabled="!canPlay"
          :aria-label="playing ? t.svgPause : t.svgPlay"
          :title="playing ? t.svgPause : t.svgPlay"
          @click="toggle"
        >
          <Pause v-if="playing" aria-hidden="true" />
          <Play v-else aria-hidden="true" />
        </button>
        <button
          type="button"
          class="iconbtn svg-replay"
          :disabled="!canPlay"
          :aria-label="t.svgReplay"
          :title="t.svgReplay"
          @click="replay"
        >
          <RotateCcw aria-hidden="true" />
        </button>
        <input
          class="svg-range"
          type="range"
          min="0"
          :max="duration"
          step="0.1"
          :value="current"
          :disabled="!canPlay"
          :aria-label="t.svgTitle"
          @input="seek"
        />
        <span class="svg-time">{{ formatTime(current) }} / {{ formatTime(duration) }}</span>
        <button
          type="button"
          class="iconbtn svg-fullscreen"
          :disabled="!frameReady"
          :aria-label="fullscreen ? t.svgExitFullscreen : t.svgFullscreen"
          :title="fullscreen ? t.svgExitFullscreen : t.svgFullscreen"
          @click="toggleFullscreen"
        >
          <Minimize2 v-if="fullscreen" aria-hidden="true" />
          <Maximize2 v-else aria-hidden="true" />
        </button>
      </div>
    </template>

    <template #foot>
      <button type="button" class="secondary" @click="emit('close')">{{ t.close }}</button>
      <button
        type="button"
        :class="['primary', svg ? 'svg-regenerate' : 'svg-generate']"
        :disabled="loading"
        @click="requestGeneration"
      >
        <LoaderCircle v-if="loading" class="svg-spin" aria-hidden="true" />
        {{ loading ? t.svgGenerating : svg ? t.svgRegenerate : t.svgGenerate }}
      </button>
    </template>
  </Modal>
</template>

<style src="../styles/svg.css"></style>
