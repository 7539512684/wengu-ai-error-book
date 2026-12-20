<script setup lang="ts">
import { ask } from './confirm';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowRight,
  Camera,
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
import { photo, toPhoto, createReader } from './image';
import FormulaPreview from './components/FormulaPreview.vue';
import XiaowenImage from './components/XiaowenImage.vue';
import { useUnsaved } from './useUnsaved';
import { joinSpeech, useSpeech } from './useSpeech';

type Item = {
  id: number;
  name: string;
  size: number;
  image: string;
  status: 'pending' | 'reading' | 'done' | 'failed';
  progress: number;
  questionText: string;
  wrongAnswerText: string;
  error?: string;
};

// Every page keeps a decoded image in memory, so a folder upload needs a ceiling.
const LIMIT = 12;

const { input } = defineProps<{ input: DialogState }>();
const router = useRouter();

const tab = ref<'photo' | 'manual'>(input.type === 'photo' ? 'photo' : 'manual');
const items = ref<Item[]>([]);
const activeId = ref(0);
const q = ref(input.initial.questionText);
const wrong = ref(input.initial.wrongAnswerText);
const image = ref(input.initial.originalImageUrl);
const crop = ref(false),
  cropReady = ref(false),
  dragging = ref(false);
const original = ref<HTMLImageElement>(),
  picker = ref<HTMLInputElement>(),
  folder = ref<HTMLInputElement>(),
  camera = ref<HTMLInputElement>(),
  manualInput = ref<HTMLTextAreaElement>();
const working = ref<'' | 'image' | 'solve'>('');
const reading = ref(false);
const error = ref('');
const errorCode = ref('');

const busy = computed(() => !!working.value || reading.value);
// 真正等待 /tutor/solve 返回时才展示分析中状态；不伪造进度或思考步骤。
const solving = computed(() => working.value === 'solve');
const active = computed(() => items.value.find((item) => item.id === activeId.value) || items.value[0]);
const workingLabel = computed(() =>
  working.value === 'solve'
    ? user.value?.configured
      ? t.value.solving
      : t.value.localCalculatingWait
    : working.value === 'image'
      ? t.value.imageWait
      : t.value.ocrBusy,
);
const dirty = computed(
  () =>
    items.value.length > 0 ||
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
  if (working.value === 'solve') return 2;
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
  error.value = '';
  errorCode.value = '';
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
  clearError();
  tab.value = next;
}
watch(tab, (value) => {
  if (value !== 'manual' && speech.listening.value) speech.stop();
});

let cropper: Cropper | undefined;
let reader: Awaited<ReturnType<typeof createReader>> | undefined;
let current: Item | undefined;
let mounted = true;
let seq = 0;

function size(bytes: number) {
  return bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}
function statusLabel(item: Item) {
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
function width(item: Item) {
  if (item.status === 'done') return '100%';
  if (item.status === 'reading') return Math.round(item.progress * 100) + '%';
  return '0%';
}
function selectItem(item: Item) {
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
  if (crop.value) end();
  else if (await canClose()) dialog.value = null;
}

async function readItem(item: Item) {
  item.status = 'reading';
  item.progress = 0;
  item.error = '';
  if (active.value?.id === item.id) {
    error.value = '';
    errorCode.value = '';
  }
  try {
    if (user.value?.configured) {
      const result = await api<Note>('/tutor/read', 'POST', {
        originalImageUrl: item.image,
        lang: lang.value,
      });
      item.questionText = result.questionText;
      item.wrongAnswerText = result.wrongAnswerText;
    } else {
      reader ??= await createReader((ratio) => {
        if (current) current.progress = ratio;
      });
      item.questionText = await reader.read(item.image);
    }
    item.status = 'done';
  } catch (e) {
    item.status = 'failed';
    item.error = failure(e);
    if (active.value?.id === item.id) {
      error.value = item.error;
      errorCode.value = e instanceof Error ? e.message : '';
    }
  }
}

// Recognition runs page by page so the queue always shows which page is being read.
async function readPending() {
  if (reading.value) return;
  reading.value = true;
  try {
    if (!(await authorize()) || !mounted) return;
    for (const item of items.value) {
      if (!mounted) return;
      if (item.status === 'done' || item.status === 'reading') continue;
      current = item;
      await readItem(item);
    }
  } finally {
    reading.value = false;
    current = undefined;
  }
}

async function addFiles(list: FileList | File[] | null | undefined) {
  dragging.value = false;
  if (!list || busy.value || crop.value) return;
  const files = Array.from(list).filter((file) => file.type.startsWith('image/'));
  if (!files.length) {
    error.value = t.value.imgError;
    return;
  }
  const room = LIMIT - items.value.length;
  if (room <= 0) {
    error.value = t.value.queueLimit;
    return;
  }
  // Keep the overflow warning visible while the accepted pages are still being decoded.
  error.value = files.length > room ? t.value.queueLimit : '';
  errorCode.value = '';
  working.value = 'image';
  try {
    for (const file of files.slice(0, room)) {
      try {
        items.value.push({
          id: ++seq,
          name: file.name,
          size: file.size,
          image: await photo(file),
          status: 'pending',
          progress: 0,
          questionText: '',
          wrongAnswerText: '',
        });
      } catch (e) {
        error.value = failure(e);
      }
    }
  } finally {
    working.value = '';
  }
  if (!items.value.some((item) => item.id === activeId.value)) activeId.value = items.value[0]?.id ?? 0;
  if (items.value.length) void readPending();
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
  document.removeEventListener('paste', paste);
  cropper?.destroy();
  speech.release();
  void reader?.dispose();
});

function removeItem(item: Item) {
  if (busy.value) return;
  items.value = items.value.filter((entry) => entry.id !== item.id);
  if (activeId.value === item.id) {
    activeId.value = items.value[0]?.id ?? 0;
    clearError();
  }
}

async function reread(item: Item) {
  if (busy.value) return;
  if (item.questionText && !(await ask(t.value.replaceInput, t.value.shell.replace, true))) return;
  item.status = 'pending';
  item.progress = 0;
  item.questionText = '';
  item.wrongAnswerText = '';
  item.error = '';
  clearError();
  void readPending();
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
  if (apply && item) void readPending();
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
  open('edit', {
    ...(input.initial.subject ? { subject: input.initial.subject, folder: input.initial.folder } : {}),
    questionText,
    wrongAnswerText,
    originalImageUrl: item ? item.image : image.value,
  });
}

async function submit() {
  if (busy.value) return;
  if (crop.value) return;
  error.value = '';
  errorCode.value = '';
  const item = tab.value === 'photo' ? active.value : undefined;
  if (tab.value === 'photo') {
    if (!item) return;
    if (item.status !== 'done') {
      void readPending();
      return;
    }
  } else if (!q.value.trim()) return;
  const questionText = (item ? item.questionText : q.value).trim();
  if (!questionText) {
    error.value = t.value.ocrFailed;
    return;
  }
  if (!user.value?.configured && !localSupports(questionText)) {
    error.value = t.value.localUnsupported;
    errorCode.value = 'localError';
    return;
  }
  working.value = 'solve';
  try {
    if (!(await authorize()) || !mounted) return;
    const result = await api<Note>('/tutor/solve', 'POST', {
      ...(input.initial.subject ? { subject: input.initial.subject, folder: input.initial.folder } : {}),
      questionText,
      wrongAnswerText: (item ? item.wrongAnswerText : wrong.value).trim(),
      originalImageUrl: item ? item.image : image.value,
      lang: lang.value,
    });
    if (!mounted) return;
    // 先更新当前题目，结果页可直接显示本次最新的解析，不会短暂读到旧草稿。
    activeNote.value = result;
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
    :busy="busy"
    :error="footerError"
    @close="close"
  >
    <input ref="picker" hidden type="file" accept="image/*" multiple @change="pick" />
    <input ref="folder" hidden type="file" webkitdirectory multiple @change="pick" />
    <input ref="camera" hidden type="file" accept="image/*" capture="environment" @change="pick" />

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
              <button type="button" class="pick-btn" :disabled="busy" @click="camera?.click()">
                <Camera aria-hidden="true" />{{ t.capture }}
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
                <li v-for="item in items" :key="item.id" class="queue-row" :class="{ on: item.id === active?.id }">
                  <button type="button" class="queue-thumb" :aria-label="item.name" @click="selectItem(item)">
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
                    @click="removeItem(item)"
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
                    :disabled="busy"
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
                    :disabled="busy"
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
        <button type="button" class="secondary" :disabled="busy" @click="close">{{ t.cancel }}</button>
        <button type="button" class="primary" :disabled="busy || !canSubmit" @click="submit">
          <template v-if="busy"><LoaderCircle class="spinning" aria-hidden="true" />{{ workingLabel }}</template>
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
