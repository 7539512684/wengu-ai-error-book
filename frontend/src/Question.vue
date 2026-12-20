<script setup lang="ts">
import { ask } from './confirm';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowRight,
  Check,
  Crop,
  FolderOpen,
  ImageUp,
  Info,
  Keyboard,
  LoaderCircle,
  Mic,
  MicOff,
  RotateCw,
  ScanLine,
  Sparkles,
  Undo2,
  X,
} from 'lucide-vue-next';
import Cropper from 'cropperjs';
import 'cropperjs/dist/cropper.css';
import { storeToRefs } from 'pinia';
import Modal from './Modal.vue';
import {
  api,
  t,
  authorize,
  dialog,
  lang,
  user,
  failure,
  open,
  current as activeNote,
  type DialogState,
} from './state';
import { example, type Note } from './model';
import { toPhoto } from './image';
import { useCaptureStore, type CaptureItem } from './stores/capture';
import { useSolveStore, type SolveTask } from './stores/solve';
import FormulaPreview from './components/FormulaPreview.vue';
import XiaowenImage from './components/XiaowenImage.vue';
import { useUnsaved } from './useUnsaved';
import { joinSpeech, useSpeech } from './useSpeech';

const { input } = defineProps<{ input: DialogState }>();
const router = useRouter();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

const capture = useCaptureStore();
const solve = useSolveStore();
const { items, activeId, active, adding, reading } = storeToRefs(capture);
// 只在以图片识别打开弹窗时接回后台任务；文字录入仍是一份独立表单。
const restored = input.type === 'photo' && capture.hasTask ? capture.snapshot : null;
if (input.type === 'photo' && !capture.hasTask) capture.resetIdle();
const tab = ref<'photo' | 'manual'>(restored?.tab ?? (input.type === 'photo' ? 'photo' : 'manual'));
const attached = ref(input.type === 'photo' || tab.value === 'photo');
const q = ref(restored?.q ?? input.initial.questionText);
const wrong = ref(restored?.wrong ?? input.initial.wrongAnswerText);
const image = ref(restored?.image ?? input.initial.originalImageUrl);
const crop = ref(false),
  cropReady = ref(false),
  dragging = ref(false);
const original = ref<HTMLImageElement>(),
  picker = ref<HTMLInputElement>(),
  folder = ref<HTMLInputElement>(),
  manualInput = ref<HTMLTextAreaElement>();
const working = ref<'' | 'manual' | 'photo'>('');
const foregroundTaskId = ref<number | null>(null);
const manualError = ref('');
const manualErrorCode = ref('');
const error = computed<string>({
  get: () => (tab.value === 'photo' ? capture.error : manualError.value),
  set: (value) => {
    if (tab.value === 'photo') capture.error = value;
    else manualError.value = value;
  },
});
const errorCode = computed<string>({
  get: () => (tab.value === 'photo' ? capture.errorCode : manualErrorCode.value),
  set: (value) => {
    if (tab.value === 'photo') capture.errorCode = value;
    else manualErrorCode.value = value;
  },
});

const solving = computed(() => !!working.value);
const modalBusy = computed(() => working.value === 'manual');
const busy = computed(
  () => solving.value || (tab.value === 'photo' && (adding.value || reading.value)),
);
// 真正等待 /tutor/solve 返回时才展示分析中状态；不伪造进度或思考步骤。
const workingLabel = computed(() =>
  solving.value
    ? user.value?.configured
      ? t.value.solving
      : t.value.localCalculatingWait
    : tab.value === 'photo' && adding.value
      ? t.value.imageWait
      : tab.value === 'photo' && reading.value
        ? t.value.ocrBusy
        : '',
);
const dirty = computed(
  () =>
    (attached.value && items.value.length > 0) ||
    q.value !== input.initial.questionText ||
    wrong.value !== input.initial.wrongAnswerText ||
    image.value !== input.initial.originalImageUrl,
);
const canClose = useUnsaved(
  () => dirty.value,
  () => busy.value,
);

// 图片识别：选择图片 → 识别与校对 → 解析。文字输入没有虚构的核对步骤。
const photoSteps = computed(() => [t.value.scanSelect, t.value.stepRecognize, t.value.solveNow]);
const stepIndex = computed(() => {
  if (solving.value) return 2;
  return items.value.length ? 1 : 0;
});

// 本地模式只处理整系数一元方程与部分二次方程，与后端 EquationSolver 的规则保持一致。
function normalizeLocal(text: string) {
  return text
    .replace(/\s/g, '')
    .replace(/^(?:请?解方程|请?求解|请?解|solve)[:：]?/i, '')
    .replace(/[。？?]$/, '')
    .replace(/＋/g, '+')
    .replace(/－/g, '-')
    .replace(/−/g, '-')
    .replace(/＝/g, '=')
    .replace(/^\$\$(.+)\$\$/, '$1')
    .replace(/^\$(.+)\$/, '$1')
    .replace('^{2}', '^2')
    .replace(/²/g, '^2');
}
function localSupports(text: string) {
  const form = /^([+-]?\d{0,5})x(\^2(?:[+-]\d{0,5}x)?)?([+-]\d{1,5})?=([+-]?\d{1,5})$/i.exec(
    normalizeLocal(text),
  );
  if (!form) return false;
  const coefficient = (raw: string) => (raw === '' || raw === '+' ? 1 : raw === '-' ? -1 : Number(raw));
  const a = coefficient(form[1]),
    constant = Number(form[3] || 0),
    rhs = Number(form[4]),
    c = constant - rhs;
  if (a === 0) return false;
  if (form[2]) {
    const b = form[2].length > 2 ? coefficient(form[2].slice(2, -1)) : 0;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return false;
    const root = Math.sqrt(disc);
    if (!Number.isInteger(root)) return false;
    return (-b - root) % (2 * a) === 0 && (-b + root) % (2 * a) === 0;
  }
  return c % a === 0;
}

const currentText = computed(() =>
  tab.value === 'photo' ? (active.value?.questionText || '').trim() : q.value.trim(),
);
const analyzeLabel = computed(() => (user.value?.configured ? t.value.startAnalyze : t.value.localParse));
const primaryLabel = computed(() =>
  tab.value === 'photo' && active.value?.status !== 'done' ? t.value.read : analyzeLabel.value,
);
const canSubmit = computed(() => {
  if (tab.value === 'manual') {
    if (!q.value.trim()) return false;
    return !!user.value?.configured || localSupports(q.value);
  }
  const item = active.value;
  if (!item) return false;
  if (item.status === 'reading') return false;
  if (item.status !== 'done') return true;
  if (!(item.questionText || '').trim()) return false;
  return !!user.value?.configured || localSupports(item.questionText);
});
// Only the page being read blocks the main button; a finished page can be solved while the
// remaining pages continue recognizing.
const primaryBusy = computed(
  () =>
    solving.value ||
    (tab.value === 'photo' && capture.busy && active.value?.status !== 'done'),
);
const primaryDisabled = computed(() => {
  if (solving.value) return true;
  if (tab.value === 'manual') return !canSubmit.value;
  const item = active.value;
  if (!item) return true;
  if (item.status !== 'done' && capture.busy) return true;
  return !canSubmit.value;
});
const parseNotice = computed<{ kind: 'info' | 'warn'; text: string; direct?: boolean } | null>(() => {
  if (user.value?.configured) return null;
  if (tab.value === 'photo' && active.value?.status !== 'done') return null;
  const text = currentText.value;
  if (!text) {
    return tab.value === 'manual' ? { kind: 'info', text: t.value.localHelp } : null;
  }
  if (errorCode.value === 'localError' || !localSupports(text)) {
    return { kind: 'warn', text: t.value.localUnsupported, direct: true };
  }
  return { kind: 'info', text: t.value.localReady };
});

const speech = useSpeech(
  () => lang.value,
  (text) => insertSpeech(text),
);
const speechError = computed(() =>
  speech.failure.value === 'denied'
    ? t.value.voiceDenied
    : speech.failure.value === 'failed'
      ? t.value.voiceFailed
      : '',
);

function clearError() {
  if (tab.value === 'photo') capture.clearErrors();
  else {
    manualError.value = '';
    manualErrorCode.value = '';
  }
}
function insertSpeech(text: string) {
  const el = manualInput.value;
  if (!el) {
    q.value = joinSpeech(q.value, text);
    return;
  }
  const start = el.selectionStart ?? q.value.length;
  const end = el.selectionEnd ?? start;
  const before = q.value.slice(0, start);
  const after = q.value.slice(end);
  const left = joinSpeech(before, text);
  const gap = after && /[A-Za-z0-9]$/.test(text) && /^[A-Za-z0-9]/.test(after) ? ' ' : '';
  q.value = left + gap + after;
  clearError();
  const caret = left.length;
  void nextTick(() => {
    el.focus();
    el.setSelectionRange(caret, caret);
  });
}
function toggleSpeech() {
  if (busy.value) return;
  if (speech.listening.value) speech.stop();
  else speech.start();
}
function switchTab(next: 'photo' | 'manual') {
  if (busy.value || crop.value || tab.value === next) return;
  if (tab.value === 'manual' && speech.listening.value) speech.stop();
  if (next === 'manual' && active.value?.status === 'done') {
    if (!q.value.trim() && active.value.questionText) {
      q.value = active.value.questionText;
      if (!wrong.value.trim()) wrong.value = active.value.wrongAnswerText;
    }
  }
  capture.clearErrors();
  manualError.value = '';
  manualErrorCode.value = '';
  tab.value = next;
  if (next === 'photo') attached.value = true;
}
watch(tab, (value) => {
  if (value !== 'manual' && speech.listening.value) speech.stop();
});

let cropper: Cropper | undefined;
let mounted = true;

function size(bytes: number) {
  return bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}
function statusLabel(item: CaptureItem) {
  if (item.status === 'reading')
    return item.progress > 0 ? t.value.queueReading + ' ' + Math.round(item.progress * 100) + '%' : t.value.queueReading + '…';
  if (item.status === 'done') return t.value.queueDone;
  if (item.status === 'failed') return t.value.queueFailed;
  return t.value.queueWaiting;
}
const footerError = computed(() => {
  if (errorCode.value === 'localError') return '';
  if (tab.value === 'photo' && active.value?.status === 'failed' && active.value.error === error.value)
    return '';
  return error.value;
});
function width(item: CaptureItem) {
  if (item.status === 'done') return '100%';
  if (item.status === 'reading') return Math.round(item.progress * 100) + '%';
  return '0%';
}
function selectItem(item: CaptureItem) {
  activeId.value = item.id;
  error.value = item.error || '';
  errorCode.value = '';
}
function setActive(key: 'questionText' | 'wrongAnswerText', event: Event) {
  const item = active.value;
  if (item) item[key] = (event.target as HTMLTextAreaElement).value;
  clearError();
}

async function close() {
  if (crop.value) {
    end();
    return;
  }
  // 识别或图片解析进行中直接收起弹窗，任务继续在后台运行，已选图片和校对内容保留在 snapshot 中。
  if (tab.value === 'photo' && (capture.busy || working.value === 'photo')) {
    if (capture.hasTask) {
      capture.saveSnapshot({
        tab: tab.value,
        q: q.value,
        wrong: wrong.value,
        image: image.value,
        context: clone(input.initial),
      });
    }
    dialog.value = null;
    return;
  }
  if (await canClose()) {
    if (attached.value) capture.discard();
    dialog.value = null;
  }
}

// 离开弹窗去解析或录入时，只带走当前这张图；未处理的图片继续留在任务队列。
function preserveRemaining() {
  if (!attached.value) return;
  if (capture.hasTask) {
    capture.saveSnapshot({
      tab: 'photo',
      q: q.value,
      wrong: wrong.value,
      image: image.value,
      context: clone(input.initial),
    });
  } else {
    capture.discard();
  }
}

async function addFiles(list: FileList | File[] | null | undefined) {
  dragging.value = false;
  if (!list || busy.value || crop.value || tab.value !== 'photo') return;
  await capture.addFiles(list);
}

function pick(e: Event) {
  const el = e.target as HTMLInputElement;
  void addFiles(el.files);
  el.value = '';
}
function drop(e: DragEvent) {
  void addFiles(e.dataTransfer?.files);
}
function dragLeave(e: DragEvent) {
  const next = e.relatedTarget as Node | null;
  const box = e.currentTarget as HTMLElement;
  if (!next || !box.contains(next)) dragging.value = false;
}
function paste(e: ClipboardEvent) {
  const files = e.clipboardData?.files;
  if (files?.length && tab.value === 'photo' && !crop.value) {
    e.preventDefault();
    void addFiles(files);
  }
}
onMounted(() => document.addEventListener('paste', paste));
onBeforeUnmount(() => {
  mounted = false;
  solve.background(input.seq);
  document.removeEventListener('paste', paste);
  cropper?.destroy();
  speech.release();
});

function removeItem(item: CaptureItem) {
  if (busy.value) return;
  const wasActive = activeId.value === item.id;
  capture.removeItem(item);
  if (wasActive) clearError();
}

async function reread(item: CaptureItem) {
  if (busy.value) return;
  if (item.questionText && !(await ask(t.value.replaceInput, t.value.shell.replace, true))) return;
  capture.requeue(item);
  clearError();
  void capture.readPending();
}

async function begin() {
  if (!active.value) return;
  crop.value = true;
  cropReady.value = false;
  error.value = '';
  errorCode.value = '';
  await nextTick();
  if (!original.value) return;
  cropper = new Cropper(original.value, {
    autoCropArea: 0.96,
    viewMode: 1,
    background: false,
    ready() {
      cropReady.value = true;
    },
  });
}
function rotate() {
  if (!cropper || !cropReady.value) return;
  const selection = cropper.getData();
  const frame = cropper.getContainerData();
  // The old crop box would force a landscape image to zoom in after a quarter turn.
  cropper.clear().rotate(90);
  const { naturalWidth, naturalHeight } = cropper.getCanvasData();
  const scale = Math.min(frame.width / naturalWidth, frame.height / naturalHeight);
  cropper
    .setCanvasData({
      width: naturalWidth * scale,
      left: (frame.width - naturalWidth * scale) / 2,
      top: (frame.height - naturalHeight * scale) / 2,
    })
    .crop()
    .setData({
      x: naturalWidth - selection.y - selection.height,
      y: selection.x,
      width: selection.height,
      height: selection.width,
    });
}
function end(apply = false) {
  const item = active.value;
  if (apply && cropper && item) {
    try {
      item.image = toPhoto(
        cropper.getCroppedCanvas({ maxWidth: 2100, maxHeight: 2100, fillColor: '#fff' }),
      );
      // A new crop invalidates the previous text, so the page is read again.
      item.status = 'pending';
      item.progress = 0;
      item.questionText = '';
      item.wrongAnswerText = '';
      item.error = '';
    } catch (e) {
      error.value = failure(e);
      return;
    }
  }
  cropper?.destroy();
  cropper = undefined;
  crop.value = false;
  error.value = '';
  errorCode.value = '';
  if (apply && item) void capture.readPending();
}

async function sample() {
  if (busy.value) return;
  if ((q.value || wrong.value) && !(await ask(t.value.replacedPrompt, t.value.shell.replace, true))) return;
  q.value = example;
  wrong.value = 'x = −2, x = −3';
  clearError();
}

function toDirect() {
  const item = tab.value === 'photo' ? active.value : undefined;
  const questionText = (item ? item.questionText : q.value).trim();
  const wrongAnswerText = (item ? item.wrongAnswerText : wrong.value).trim();
  if (item) {
    capture.removeItem(item);
    capture.clearErrors();
  }
  preserveRemaining();
  open('edit', {
    ...(input.initial.subject ? { subject: input.initial.subject, folder: input.initial.folder } : {}),
    questionText,
    wrongAnswerText,
    originalImageUrl: item ? item.image : image.value,
  });
}

function restoreTaskItem(task: SolveTask) {
  capture.restoreItem({
    name: task.name,
    size: task.size,
    image: task.image,
    questionText: task.questionText,
    wrongAnswerText: task.wrongAnswerText,
  });
}

async function handleForegroundSolve() {
  const id = foregroundTaskId.value;
  if (id == null || !mounted) return;
  const task = solve.tasks.find((entry) => entry.id === id);
  if (!task || task.status === 'running' || !task.foreground) return;
  if (task.status === 'done' && task.result) {
    const result = task.result;
    solve.remove(task.id);
    foregroundTaskId.value = null;
    working.value = '';
    activeNote.value = result;
    preserveRemaining();
    dialog.value = null;
    await nextTick();
    await router.push('/notes/' + result.id);
  } else if (task.status === 'failed') {
    restoreTaskItem(task);
    solve.remove(task.id);
    foregroundTaskId.value = null;
    working.value = '';
    error.value = task.error || t.value.failed;
    errorCode.value = task.errorCode || '';
  }
}

watch(
  () => {
    const id = foregroundTaskId.value;
    if (id == null) return '';
    const task = solve.tasks.find((entry) => entry.id === id);
    return task ? `${task.id}:${task.status}` : '';
  },
  () => {
    void handleForegroundSolve();
  },
);

async function startPhotoSolve(item: CaptureItem, questionText: string) {
  working.value = 'photo';
  try {
    if (!(await authorize()) || !mounted) {
      working.value = '';
      return;
    }
    const task = solve.start({
      owner: input.seq,
      foreground: true,
      questionText,
      wrongAnswerText: (item.wrongAnswerText || '').trim(),
      image: item.image,
      name: item.name,
      size: item.size,
      context: clone(input.initial),
    });
    foregroundTaskId.value = task.id;
    capture.detachItem(item);
    capture.clearErrors();
    preserveRemaining();
  } catch (e) {
    working.value = '';
    error.value = failure(e);
    errorCode.value = e instanceof Error ? e.message : '';
  }
}

async function submit() {
  if (solving.value) return;
  if (crop.value) return;
  error.value = '';
  errorCode.value = '';
  if (tab.value === 'photo') {
    const item = active.value;
    if (!item) return;
    if (item.status !== 'done') {
      if (capture.busy) return;
      void capture.readPending();
      return;
    }
    const questionText = (item.questionText || '').trim();
    if (!questionText) {
      error.value = t.value.ocrFailed;
      return;
    }
    if (!user.value?.configured && !localSupports(questionText)) {
      error.value = t.value.localUnsupported;
      errorCode.value = 'localError';
      return;
    }
    await startPhotoSolve(item, questionText);
    return;
  }
  if (!q.value.trim()) return;
  const questionText = q.value.trim();
  if (!user.value?.configured && !localSupports(questionText)) {
    error.value = t.value.localUnsupported;
    errorCode.value = 'localError';
    return;
  }
  working.value = 'manual';
  try {
    if (!(await authorize()) || !mounted) return;
    const result = await api<Note>('/tutor/solve', 'POST', {
      ...(input.initial.subject ? { subject: input.initial.subject, folder: input.initial.folder } : {}),
      questionText,
      wrongAnswerText: wrong.value.trim(),
      originalImageUrl: image.value,
      lang: lang.value,
    });
    if (!mounted) return;
    // 先更新当前题目，结果页可直接显示本次最新的解析，不会短暂读到旧草稿。
    activeNote.value = result;
    preserveRemaining();
    dialog.value = null;
    await nextTick();
    await router.push('/notes/' + result.id);
  } catch (e) {
    error.value = failure(e);
    errorCode.value = e instanceof Error ? e.message : '';
  } finally {
    working.value = '';
  }
}
</script>
<template>
  <Modal
    class="study-modal capture-modal upload-modal"
    :title="t.smartParse"
    :busy="modalBusy"
    :error="footerError"
    @close="close"
  >
    <input ref="picker" hidden type="file" accept="image/*" multiple @change="pick" />
    <input ref="folder" hidden type="file" webkitdirectory multiple @change="pick" />

    <template v-if="solving">
      <div class="solve-stage" role="status" aria-live="polite">
        <XiaowenImage class="solve-mascot" name="thinking" :width="90" decorative />
        <h3>{{ user?.configured ? t.analyzing : t.localCalculating }}</h3>
        <p>{{ user?.configured ? t.analyzingHint : t.localCalculatingHint }}</p>
        <span class="solve-wait">
          <LoaderCircle class="spinning" aria-hidden="true" />{{
            user?.configured ? t.analyzingWait : t.localCalculatingWait
          }}
        </span>
      </div>
    </template>
    <template v-else-if="crop">
      <div class="crop-area">
        <img ref="original" :src="active?.image" :alt="t.original" />
      </div>
      <div class="line wrap image-tools">
        <button type="button" class="link" :disabled="!cropReady" @click="rotate">
          <RotateCw />{{ t.rotate }}</button
        >
        <button type="button" class="link" :disabled="!cropReady" @click="cropper?.reset()">
          <Undo2 />{{ t.cropReset }}
        </button>
      </div>
    </template>

    <template v-else>
      <div class="mode-tabs" role="tablist" :aria-label="t.smartParse">
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'photo'"
          :class="{ on: tab === 'photo' }"
          :disabled="busy"
          @click="switchTab('photo')"
        >
          {{ t.modeImage }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'manual'"
          :class="{ on: tab === 'manual' }"
          :disabled="busy"
          @click="switchTab('manual')"
        >
          {{ t.modeText }}
        </button>
      </div>

      <!-- 图片识别 -->
      <template v-if="tab === 'photo'">
        <ol class="read-steps" :aria-label="t.modeImage">
          <li
            v-for="(label, i) in photoSteps"
            :key="label"
            :class="{ done: i < stepIndex, active: i === stepIndex }"
            :aria-current="i === stepIndex ? 'step' : undefined"
          >
            <span class="step-mark"
              ><Check v-if="i < stepIndex" aria-hidden="true" /><template v-else>{{ i + 1 }}</template></span
            ><span>{{ label }}</span>
          </li>
        </ol>

        <div
          class="capture-area"
          @dragover.prevent="dragging = true"
          @dragleave="dragLeave"
          @drop.prevent="drop"
        >
          <template v-if="!items.length">
            <button
              type="button"
              class="drop-zone"
              :class="{ dragging }"
              :disabled="busy"
              @click="picker?.click()"
            >
              <ImageUp class="drop-glyph" aria-hidden="true" />
              <strong>{{ dragging ? t.dropRelease : t.dropTitle }}</strong>
              <span class="drop-sub">{{ t.dropSub }}</span>
            </button>
            <div class="pick-row">
              <button type="button" class="pick-btn" :disabled="busy" @click="picker?.click()">
                <ImageUp aria-hidden="true" />{{ t.pickFile }}
              </button>
              <button type="button" class="pick-btn" :disabled="busy" @click="folder?.click()">
                <FolderOpen aria-hidden="true" />{{ t.pickFolder }}
              </button>
            </div>
            <p class="image-rules">{{ t.imageRules }}</p>
            <p class="ocr-tip"><Info aria-hidden="true" />{{ t.ocrHint }}</p>
          </template>

          <div v-else class="capture-grid split">
            <div class="photo-stack stack">
              <div class="image-stage" :class="{ scanning: active?.status === 'reading' }">
                <img :src="active?.image" :alt="t.original" />
                <button
                  v-if="active"
                  type="button"
                  class="iconbtn image-remove"
                  :disabled="busy"
                  :aria-label="t.queueRemove"
                  @click="removeItem(active)"
                >
                  <X />
                </button>
              </div>
              <div class="line wrap image-tools">
                <button type="button" class="link" :disabled="busy" @click="begin">
                  <Crop />{{ t.crop }}
                </button>
                <button v-if="active" type="button" class="link" :disabled="busy" @click="reread(active)">
                  <ScanLine />{{ t.queueRetry }}
                </button>
              </div>
              <ul class="upload-queue">
                <li
                  v-for="item in items"
                  :key="item.id"
                  class="queue-row"
                  :class="{ on: item.id === active?.id }"
                  @click="selectItem(item)"
                >
                  <button type="button" class="queue-thumb" :aria-label="item.name" @click.stop="selectItem(item)">
                    <img :src="item.image" alt="" />
                  </button>
                  <span class="queue-name"
                    >{{ item.name }}<small>{{ size(item.size) }}</small></span
                  >
                  <span class="queue-progress">
                    <span class="queue-bar"><i :style="{ width: width(item) }"></i></span>
                    <small>{{ statusLabel(item) }}</small>
                  </span>
                  <button
                    type="button"
                    class="iconbtn"
                    :disabled="busy"
                    :aria-label="t.queueRemove"
                    @click.stop="removeItem(item)"
                  >
                    <X />
                  </button>
                </li>
              </ul>
            </div>

            <div class="stack text-question proof-side">
              <template v-if="active?.status === 'reading'">
                <div class="ocr-stage" role="status" aria-live="polite">
                  <XiaowenImage class="ocr-mascot" name="reading" :width="96" decorative />
                  <b>{{ t.ocrRunning }}</b>
                  <p>{{ t.ocrRunningHint }}</p>
                  <div v-if="active.progress > 0" class="ocr-progress">
                    <span class="ocr-bar" aria-hidden="true"
                      ><i :style="{ width: Math.round(active.progress * 100) + '%' }"></i
                    ></span>
                    <small>{{ t.queueReading }} {{ Math.round(active.progress * 100) }}%</small>
                  </div>
                  <div v-else class="ocr-loading">
                    <LoaderCircle class="spinning" aria-hidden="true" />{{ t.ocrBusy }}
                  </div>
                </div>
              </template>

              <template v-else-if="active?.status === 'failed'">
                <div class="ocr-failed" role="alert">
                  <b>{{ t.queueFailed }}</b>
                  <p>{{ active.error || error || t.ocrFailed }}</p>
                  <div class="line wrap">
                    <button type="button" class="pick-btn" :disabled="busy" @click="reread(active)">
                      <ScanLine aria-hidden="true" />{{ t.readAgain }}
                    </button>
                    <button type="button" class="link" :disabled="busy" @click="switchTab('manual')">
                      <Keyboard aria-hidden="true" />{{ t.switchToText }}
                    </button>
                  </div>
                </div>
              </template>

              <template v-else>
                <p class="proof-tip">{{ t.proofTip }}</p>
                <div class="field-block">
                  <div class="field-heading line">
                    <label for="photo-question">{{ t.question }} <em>*</em></label>
                  </div>
                  <textarea
                    id="photo-question"
                    class="question-input"
                    :value="active?.questionText ?? ''"
                    rows="5"
                    maxlength="20000"
                    :disabled="solving"
                    :placeholder="t.inputQuestionPlaceholder"
                    @input="setActive('questionText', $event)"
                  />
                  <small class="formula-hint">{{ t.formulaTip }}</small>
                  <FormulaPreview :value="active?.questionText ?? ''" />
                </div>
                <label class="field wrong-field">
                  <span class="field-label">{{ t.wrong }} <small class="optional-tag">{{ t.optional }}</small></span>
                  <textarea
                    :value="active?.wrongAnswerText ?? ''"
                    rows="3"
                    maxlength="20000"
                    :placeholder="t.inputWrong"
                    :disabled="solving"
                    @input="setActive('wrongAnswerText', $event)"
                  />
                </label>
              </template>
            </div>
          </div>
        </div>
      </template>

      <!-- 文字输入 -->
      <div v-else class="text-input stack">
        <div class="field-block">
          <div class="field-heading line">
            <label for="manual-question">{{ t.question }} <em>*</em></label>
            <button type="button" class="sample-btn" :disabled="busy" @click="sample">
              <Sparkles aria-hidden="true" />{{ t.useSample }}
            </button>
          </div>
          <textarea
            id="manual-question"
            ref="manualInput"
            class="question-input manual-question"
            v-model="q"
            rows="6"
            maxlength="20000"
            :disabled="busy"
            :placeholder="t.inputQuestionPlaceholder"
            @input="clearError"
          />
          <div class="input-tools">
            <small class="formula-hint">{{ t.formulaTip }}</small>
            <button
              v-if="speech.supported.value"
              type="button"
              class="voice-toggle"
              :class="{ on: speech.listening.value }"
              :aria-label="speech.listening.value ? t.voiceStop : t.voiceInput"
              :aria-pressed="speech.listening.value"
              :disabled="busy"
              @click="toggleSpeech"
            >
              <MicOff v-if="speech.listening.value" aria-hidden="true" /><Mic v-else aria-hidden="true" />
              <span>{{ speech.listening.value ? t.voiceStop : t.voiceInput }}</span>
            </button>
          </div>
          <p v-if="!speech.supported.value" class="voice-note">{{ t.voiceUnsupported }}</p>
          <p v-if="speechError" class="voice-note danger" role="alert">{{ speechError }}</p>
          <div v-if="speech.listening.value" class="voice-recording" role="status" aria-live="polite">
            <span class="voice-pulse" aria-hidden="true"></span>
            <span>{{ t.voiceListening }}</span>
            <span class="voice-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
            <small>{{ t.voiceHint }}</small>
          </div>
          <FormulaPreview :value="q" />
        </div>
        <label class="field wrong-field">
          <span class="field-label">{{ t.wrong }} <small class="optional-tag">{{ t.optional }}</small></span>
          <textarea
            v-model="wrong"
            rows="3"
            maxlength="20000"
            :placeholder="t.inputWrong"
            :disabled="busy"
            @input="clearError"
          />
        </label>
      </div>

      <div v-if="parseNotice" class="parse-status" :class="parseNotice.kind" role="status">
        <Info aria-hidden="true" />
        <span class="parse-status-copy">
          {{ parseNotice.text
          }}<button
            v-if="parseNotice.direct"
            type="button"
            class="inline-direct"
            :disabled="busy"
            @click="toDirect"
          >
            {{ t.directEntry }}<ArrowRight aria-hidden="true" /></button
          ></span
        >
      </div>
    </template>

    <template #foot>
      <template v-if="crop">
        <button type="button" class="secondary" @click="end()">{{ t.cancel }}</button>
        <button type="button" class="primary" :disabled="!cropReady" @click="end(true)">
          <Check aria-hidden="true" />{{ t.apply }}
        </button>
      </template>
      <template v-else>
        <button type="button" class="secondary" :disabled="modalBusy" @click="close">{{ t.cancel }}</button>
        <button type="button" class="primary" :disabled="primaryDisabled" @click="submit">
          <template v-if="primaryBusy"><LoaderCircle class="spinning" aria-hidden="true" />{{ workingLabel }}</template>
          <template v-else
            >{{ primaryLabel
            }}<ArrowRight v-if="tab === 'manual' || active?.status === 'done'" aria-hidden="true" /><ScanLine
              v-else
              aria-hidden="true"
          /></template>
        </button>
      </template>
    </template>
  </Modal>
</template>
