<script setup lang="ts">
import { ask } from './confirm';
import { computed, markRaw, nextTick, onMounted, onBeforeUnmount, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Crop,
  Files,
  FolderOpen,
  ImagePlus,
  Keyboard,
  LoaderCircle,
  PencilLine,
  RotateCw,
  ScanLine,
  Sparkles,
  Undo2,
  X,
} from 'lucide-vue-next';
import Cropper from 'cropperjs';
import 'cropperjs/dist/cropper.css';
import Modal from './Modal.vue';
import { api, t, authorize, dialog, lang, user, failure, open, type DialogState } from './state';
import { example, type Note } from './model';
import { photo, toPhoto, recognize } from './image';
import FormulaPreview from './components/FormulaPreview.vue';
import { useUnsaved } from './useUnsaved';
const { input } = defineProps<{ input: DialogState }>();
const router = useRouter();

type ShotStatus = 'pending' | 'reading' | 'done' | 'error' | 'solved';
type Shot = {
  id: string;
  name: string;
  size: number;
  file?: File;
  image: string;
  q: string;
  wrong: string;
  status: ShotStatus;
  progress: number;
  error: string;
  noteId?: string;
};
const MAX_SHOTS = 12;

const isPhoto = computed(() => input.type === 'photo');
const manual = reactive({
  q: input.initial.questionText,
  wrong: input.initial.wrongAnswerText,
  image: input.initial.originalImageUrl,
});
const shots = ref<Shot[]>([]);
const activeId = ref<string | null>(null);
const activeShot = computed(() => shots.value.find((shot) => shot.id === activeId.value) || null);
const crop = ref(false),
  cropReady = ref(false),
  original = ref<HTMLImageElement>(),
  picker = ref<HTMLInputElement>(),
  folder = ref<HTMLInputElement>(),
  camera = ref<HTMLInputElement>();
const dragging = ref(false);
const error = ref('');
const working = ref<'' | 'ocr' | 'solve'>('');
const solving = ref(false);
const queueRunning = ref(false);
const rereadingId = ref<string | null>(null);
let sequence = 0;
let processing = false;
let cropper: Cropper | undefined;
let active = true;

const q = computed({
  get: () => (isPhoto.value ? (activeShot.value?.q ?? '') : manual.q),
  set: (value: string) => {
    if (isPhoto.value) {
      if (activeShot.value) activeShot.value.q = value;
    } else manual.q = value;
  },
});
const wrong = computed({
  get: () => (isPhoto.value ? (activeShot.value?.wrong ?? '') : manual.wrong),
  set: (value: string) => {
    if (isPhoto.value) {
      if (activeShot.value) activeShot.value.wrong = value;
    } else manual.wrong = value;
  },
});
const image = computed({
  get: () => (isPhoto.value ? (activeShot.value?.image ?? '') : manual.image),
  set: (value: string) => {
    if (isPhoto.value) {
      if (activeShot.value) activeShot.value.image = value;
    } else manual.image = value;
  },
});
const busy = computed(
  () => solving.value || queueRunning.value || !!rereadingId.value || !!working.value,
);
const workingLabel = computed(() =>
  working.value === 'solve' ? t.value.solving : t.value.reading,
);
const split = computed(
  () => !crop.value && (isPhoto.value ? !!activeShot.value : !!manual.image),
);
const steps = computed(() => [t.value.scanSelect, t.value.ocrStep, t.value.proofSolve]);
const doneShots = computed(() => shots.value.filter((shot) => shot.status === 'done'));
const solvedShots = computed(() => shots.value.filter((shot) => shot.status === 'solved'));
const failedShots = computed(() => shots.value.filter((shot) => shot.status === 'error'));
const pendingShots = computed(() => shots.value.filter((shot) => shot.status === 'pending'));
const hasUnsolved = computed(() => shots.value.some((shot) => shot.status !== 'solved'));
const canProof = computed(() => !busy.value && doneShots.value.length > 0);
const stepIndex = computed(() => {
  if (!isPhoto.value) return 2;
  if (!shots.value.length) return 0;
  if (queueRunning.value || pendingShots.value.length || shots.value.some((s) => s.status === 'reading'))
    return 1;
  return 2;
});
const queuePrimary = computed<{
  label: string;
  disabled: boolean;
  kind: 'none' | 'read' | 'proof' | 'retry' | 'view';
}>(() => {
  if (queueRunning.value || shots.value.some((shot) => shot.status === 'reading'))
    return { label: t.value.reading, disabled: true, kind: 'none' };
  if (pendingShots.value.length) return { label: t.value.read, disabled: false, kind: 'read' };
  if (doneShots.value.length) return { label: t.value.proofLabel, disabled: false, kind: 'proof' };
  if (failedShots.value.length) return { label: t.value.retry, disabled: false, kind: 'retry' };
  if (solvedShots.value.length) return { label: t.value.viewSolution, disabled: false, kind: 'view' };
  return { label: t.value.proofLabel, disabled: true, kind: 'none' };
});
const dirty = computed(() =>
  isPhoto.value
    ? shots.value.some((shot) => shot.status !== 'solved')
    : manual.q !== input.initial.questionText ||
      manual.wrong !== input.initial.wrongAnswerText ||
      manual.image !== input.initial.originalImageUrl,
);
const canClose = useUnsaved(
  () => dirty.value,
  () => busy.value,
);

function sizeLabel(size: number) {
  if (!size) return '';
  if (size < 1024 * 1024) return Math.max(1, Math.round(size / 1024)) + ' KB';
  return (size / 1024 / 1024).toFixed(1) + ' MB';
}
async function close() {
  if (crop.value) end();
  else if (await canClose()) dialog.value = null;
}
function addFiles(list: File[]) {
  if (!isPhoto.value || activeShot.value || busy.value || crop.value) return;
  dragging.value = false;
  const images = list.filter(
    (file) => file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name),
  );
  if (!images.length) {
    error.value = t.value.imgError;
    return;
  }
  const room = Math.max(0, MAX_SHOTS - shots.value.length);
  if (!room) {
    error.value = t.value.maxImages;
    return;
  }
  error.value = '';
  for (const file of images.slice(0, room)) {
    shots.value.push({
      id: `shot-${++sequence}`,
      name: file.name || `image-${sequence}`,
      size: file.size,
      file: markRaw(file),
      image: '',
      q: '',
      wrong: '',
      status: 'pending',
      progress: 0,
      error: '',
    });
  }
  if (images.length > room) error.value = t.value.maxImages;
  void processQueue();
}
function pick(event: Event) {
  const el = event.target as HTMLInputElement;
  const files = Array.from(el.files ?? []);
  el.value = '';
  addFiles(files);
}
function drop(event: DragEvent) {
  dragging.value = false;
  addFiles(Array.from(event.dataTransfer?.files ?? []));
}
function paste(event: ClipboardEvent) {
  if (!isPhoto.value || activeShot.value || busy.value || crop.value) return;
  const files = Array.from(event.clipboardData?.files ?? []).filter((file) =>
    file.type.startsWith('image/'),
  );
  if (!files.length) return;
  event.preventDefault();
  addFiles(files);
}
onMounted(() => {
  document.addEventListener('paste', paste);
  if (isPhoto.value && input.initial.originalImageUrl) {
    const hasText = !!(input.initial.questionText.trim() || input.initial.wrongAnswerText.trim());
    const shot: Shot = {
      id: `shot-${++sequence}`,
      name: 'image.jpg',
      size: 0,
      image: input.initial.originalImageUrl,
      q: input.initial.questionText,
      wrong: input.initial.wrongAnswerText,
      status: hasText ? 'done' : 'pending',
      progress: hasText ? 100 : 0,
      error: '',
    };
    shots.value.push(shot);
    if (hasText) activeId.value = shot.id;
    else void processQueue();
  }
});
onBeforeUnmount(() => {
  active = false;
  document.removeEventListener('paste', paste);
  cropper?.destroy();
});
async function readShot(shot: Shot) {
  shot.status = 'reading';
  shot.progress = 8;
  shot.error = '';
  let ticker: number | undefined;
  let stage: 'image' | 'ocr' = 'image';
  const bump = (value: number) => {
    if (shot.status === 'reading')
      shot.progress = Math.max(shot.progress, Math.min(99, Math.round(value)));
  };
  try {
    if (!shot.image) {
      if (!shot.file) throw Error('imgError');
      shot.image = await photo(shot.file);
      shot.file = undefined;
      bump(10);
    }
    stage = 'ocr';
    let result: { questionText: string; wrongAnswerText: string };
    if (user.value?.configured) {
      ticker = window.setInterval(() => {
        if (shot.status === 'reading') shot.progress = Math.min(92, shot.progress + 6);
      }, 180);
      const note = await api<Note>('/tutor/read', 'POST', {
        questionText: shot.q,
        wrongAnswerText: shot.wrong,
        originalImageUrl: shot.image,
        lang: lang.value,
      });
      result = { questionText: note.questionText, wrongAnswerText: note.wrongAnswerText || '' };
    } else {
      result = await recognize(shot.image, bump);
    }
    if (!active) return;
    shot.q = result.questionText;
    shot.wrong = result.wrongAnswerText || '';
    shot.status = 'done';
    shot.progress = 100;
  } catch (e) {
    if (!active) return;
    shot.error = stage === 'ocr' && !user.value?.configured ? t.value.ocrFailed : failure(e);
    shot.status = 'error';
    shot.progress = 0;
  } finally {
    if (ticker) clearInterval(ticker);
  }
}
async function processQueue() {
  if (processing || !isPhoto.value || !active) return;
  processing = true;
  queueRunning.value = true;
  error.value = '';
  try {
    if (user.value?.configured && !(await authorize())) {
      error.value = t.value.consentNeeded;
      return;
    }
    while (active) {
      const next = shots.value.find((shot) => shot.status === 'pending');
      if (!next) break;
      await readShot(next);
    }
  } finally {
    processing = false;
    queueRunning.value = false;
  }
}
async function rereadActive() {
  const shot = activeShot.value;
  if (!shot || busy.value) return;
  if (
    (shot.q || shot.wrong) &&
    !(await ask(t.value.replaceInput, t.value.shell.replace, true))
  )
    return;
  error.value = '';
  rereadingId.value = shot.id;
  const previous = { q: shot.q, wrong: shot.wrong };
  shot.status = 'reading';
  shot.progress = 8;
  let ticker: number | undefined;
  try {
    if (user.value?.configured) {
      if (!(await authorize())) {
        shot.status = 'done';
        shot.progress = 100;
        return;
      }
      ticker = window.setInterval(() => {
        if (shot.status === 'reading') shot.progress = Math.min(92, shot.progress + 6);
      }, 180);
      const note = await api<Note>('/tutor/read', 'POST', {
        questionText: previous.q,
        wrongAnswerText: previous.wrong,
        originalImageUrl: shot.image,
        lang: lang.value,
      });
      if (!active) return;
      shot.q = note.questionText;
      shot.wrong = note.wrongAnswerText || '';
    } else {
      const result = await recognize(shot.image, (value) => {
        if (shot.status === 'reading')
          shot.progress = Math.max(shot.progress, Math.min(99, Math.round(value)));
      });
      if (!active) return;
      shot.q = result.questionText;
      shot.wrong = result.wrongAnswerText || '';
    }
    shot.status = 'done';
    shot.progress = 100;
  } catch (e) {
    shot.q = previous.q;
    shot.wrong = previous.wrong;
    shot.status = 'done';
    shot.progress = 100;
    error.value = !user.value?.configured ? t.value.ocrFailed : failure(e);
  } finally {
    if (ticker) clearInterval(ticker);
    rereadingId.value = null;
  }
}
async function solveActive() {
  const shot = activeShot.value;
  if (!shot || busy.value || !shot.q.trim()) return;
  error.value = '';
  solving.value = true;
  try {
    if (!(await authorize()) || !active) return;
    const result = await api<Note>('/tutor/solve', 'POST', {
      questionText: shot.q.trim(),
      wrongAnswerText: shot.wrong.trim(),
      originalImageUrl: shot.image,
      lang: lang.value,
    });
    if (!active) return;
    shot.status = 'solved';
    shot.noteId = result.id;
    shot.progress = 100;
    const remaining = shots.value.some((s) => s.id !== shot.id && s.status !== 'solved');
    if (remaining) {
      activeId.value = null;
      error.value = '';
    } else {
      dialog.value = null;
      await nextTick();
      await router.push('/notes/' + result.id);
    }
  } catch (e) {
    error.value = failure(e);
  } finally {
    solving.value = false;
  }
}
function retryShot(shot: Shot) {
  if (busy.value || shot.status !== 'error') return;
  shot.status = 'pending';
  shot.progress = 0;
  shot.error = '';
  error.value = '';
  void processQueue();
}
async function retryFailed() {
  if (busy.value) return;
  for (const shot of failedShots.value) {
    shot.status = 'pending';
    shot.progress = 0;
    shot.error = '';
  }
  error.value = '';
  await processQueue();
}
function removeShot(shot: Shot) {
  if (busy.value) return;
  shots.value = shots.value.filter((item) => item.id !== shot.id);
  if (activeId.value === shot.id) activeId.value = null;
  error.value = '';
}
function openProof(shot: Shot) {
  if (busy.value || shot.status !== 'done') return;
  activeId.value = shot.id;
  error.value = '';
}
function backToQueue() {
  if (busy.value) return;
  activeId.value = null;
  error.value = '';
}
async function viewSolved(shot: Shot) {
  if (busy.value || !shot.noteId) return;
  if (hasUnsolved.value && !(await ask(t.value.leaveQueueConfirm, t.value.shell.leave, true)))
    return;
  dialog.value = null;
  await nextTick();
  await router.push('/notes/' + shot.noteId);
}
async function runQueuePrimary() {
  const primary = queuePrimary.value;
  if (primary.disabled || busy.value) return;
  if (primary.kind === 'read') await processQueue();
  else if (primary.kind === 'proof') openProof(doneShots.value[0]);
  else if (primary.kind === 'retry') await retryFailed();
  else if (primary.kind === 'view') await viewSolved(solvedShots.value[0]);
}
function begin() {
  if (crop.value || busy.value || !image.value) return;
  crop.value = true;
  cropReady.value = false;
  error.value = '';
  void nextTick().then(() => {
    if (!original.value) return;
    cropper = new Cropper(original.value, {
      autoCropArea: 0.96,
      viewMode: 1,
      background: false,
      ready() {
        cropReady.value = true;
      },
    });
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
  if (apply && cropper) {
    try {
      image.value = toPhoto(
        cropper.getCroppedCanvas({ maxWidth: 2100, maxHeight: 2100, fillColor: '#fff' }),
      );
    } catch (e) {
      error.value = failure(e);
      return;
    }
  }
  cropper?.destroy();
  cropper = undefined;
  crop.value = false;
  error.value = '';
}
function remove() {
  manual.image = '';
  error.value = '';
}
async function sample() {
  if ((q.value || wrong.value) && !(await ask(t.value.replacedPrompt, t.value.shell.replace, true)))
    return;
  q.value = example;
  wrong.value = 'x = −2, x = −3';
  error.value = '';
}
function manualEntry() {
  if (isPhoto.value) {
    const shot = activeShot.value ?? (shots.value.length === 1 ? shots.value[0] : null);
    open('edit', {
      ...input.initial,
      ...(shot
        ? { questionText: shot.q, wrongAnswerText: shot.wrong, originalImageUrl: shot.image }
        : {}),
    });
    return;
  }
  open('edit', {
    ...input.initial,
    questionText: manual.q,
    wrongAnswerText: manual.wrong,
    originalImageUrl: manual.image,
  });
}
async function submit(read = false) {
  if (isPhoto.value) {
    if (read) await rereadActive();
    else await solveActive();
    return;
  }
  if (working.value || (read ? !manual.image : !manual.q.trim())) return;
  if (
    read &&
    (manual.q || manual.wrong) &&
    !(await ask(t.value.replaceInput, t.value.shell.replace, true))
  )
    return;
  error.value = '';
  working.value = read ? 'ocr' : 'solve';
  try {
    if (!(await authorize()) || !active) return;
    const body = {
      questionText: manual.q.trim(),
      wrongAnswerText: manual.wrong.trim(),
      originalImageUrl: manual.image,
      lang: lang.value,
    };
    if (read) {
      const result = user.value?.configured
        ? await api<Note>('/tutor/read', 'POST', body)
        : await recognize(manual.image);
      if (!active) return;
      manual.q = result.questionText;
      manual.wrong = result.wrongAnswerText || '';
    } else {
      const result = await api<Note>('/tutor/solve', 'POST', body);
      if (!active) return;
      dialog.value = null;
      await nextTick();
      await router.push('/notes/' + result.id);
    }
  } catch (e) {
    error.value = read && !user.value?.configured ? t.value.ocrFailed : failure(e);
  } finally {
    working.value = '';
  }
}
</script>
<template>
  <Modal
    class="study-modal capture-modal"
    :class="{ proofing: split }"
    :title="crop ? t.crop : isPhoto ? (activeShot ? t.proof : t.photo) : manual.image ? t.proof : t.text"
    :busy="busy"
    :error="error"
    @close="close"
  >
    <template #icon
      ><span class="title-icon"
        ><ScanLine v-if="crop || isPhoto || manual.image" /><Keyboard v-else /></span
    ></template>
    <input ref="picker" hidden type="file" accept="image/*" multiple @change="pick" />
    <input ref="folder" hidden type="file" accept="image/*" webkitdirectory multiple @change="pick" />
    <input ref="camera" hidden type="file" accept="image/*" capture="environment" @change="pick" />
    <template v-if="crop">
      <div class="crop-area"><img ref="original" :src="image" :alt="t.original" /></div>
      <div class="line wrap">
        <button class="link" :disabled="!cropReady" @click="rotate"><RotateCw />{{ t.rotate }}</button>
        <button class="link" :disabled="!cropReady" @click="cropper?.reset()">
          <Undo2 />{{ t.cropReset }}
        </button>
      </div>
    </template>
    <template v-else>
      <div v-if="isPhoto" class="read-phases">
        <div
          v-for="(label, i) in steps"
          :key="i"
          :class="{ active: i <= stepIndex }"
        >
          <span>{{ i + 1 }}</span>{{ label }}
        </div>
      </div>
      <template v-if="isPhoto && !activeShot">
        <div class="capture-queue">
          <button
            type="button"
            class="drop-zone"
            :class="{ dragging }"
            :disabled="busy"
            @dragover.prevent="dragging = true"
            @dragleave.self="dragging = false"
            @drop.prevent="drop"
            @click="picker?.click()"
          >
            <span class="drop-icon"><ImagePlus /></span
            ><strong>{{ dragging ? t.dropNow : t.dropHere }}</strong
            ><small>{{ t.pasteHint }}</small>
          </button>
          <div class="source-actions">
            <button type="button" class="secondary source-btn" :disabled="busy" @click="picker?.click()">
              <Files />{{ t.chooseFile }}
            </button>
            <button type="button" class="secondary source-btn" :disabled="busy" @click="folder?.click()">
              <FolderOpen />{{ t.chooseFolder }}
            </button>
            <button type="button" class="secondary source-btn" :disabled="busy" @click="camera?.click()">
              <Camera />{{ t.capture }}
            </button>
          </div>
          <ul v-if="shots.length" class="queue-list" :aria-label="t.upload">
            <li v-for="shot in shots" :key="shot.id" class="queue-item" :data-status="shot.status">
              <span class="queue-thumb">
                <img v-if="shot.image" :src="shot.image" alt="" /><ImagePlus v-else />
              </span>
              <div class="queue-main">
                <div class="queue-meta">
                  <strong :title="shot.name">{{ shot.name }}</strong>
                  <small v-if="shot.size">{{ sizeLabel(shot.size) }}</small>
                </div>
                <div
                  class="queue-progress"
                  role="progressbar"
                  :aria-label="shot.name"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  :aria-valuenow="shot.progress"
                >
                  <i :style="{ width: `${shot.progress}%` }"></i>
                </div>
                <div class="queue-state">
                  <span class="queue-status" :class="shot.status">
                    <LoaderCircle v-if="shot.status === 'reading'" class="spinning" />
                    <CheckCircle2 v-else-if="shot.status === 'done' || shot.status === 'solved'" />
                    <AlertCircle v-else-if="shot.status === 'error'" />
                    <span v-if="shot.status === 'reading'">{{ t.queueReading }} {{ shot.progress }}%</span>
                    <span v-else-if="shot.status === 'done'">{{ t.queueDone }}</span>
                    <span v-else-if="shot.status === 'solved'">{{ t.solvedItem }}</span>
                    <span v-else-if="shot.status === 'error'">{{ t.queueFailed }}</span>
                    <span v-else>{{ t.queueWait }}</span>
                  </span>
                  <span class="queue-actions">
                    <button
                      v-if="shot.status === 'done'"
                      type="button"
                      class="secondary queue-btn"
                      :disabled="busy || !canProof"
                      @click="openProof(shot)"
                    >
                      <PencilLine />{{ t.proofItem }}
                    </button>
                    <button
                      v-if="shot.status === 'solved'"
                      type="button"
                      class="link queue-view"
                      :disabled="busy"
                      @click="viewSolved(shot)"
                    >
                      {{ t.viewSolution }}
                    </button>
                    <button
                      v-if="shot.status === 'error'"
                      type="button"
                      class="secondary queue-btn"
                      :disabled="busy"
                      @click="retryShot(shot)"
                    >
                      <RotateCw />{{ t.retry }}
                    </button>
                  </span>
                </div>
                <p v-if="shot.status === 'done' && shot.q" class="queue-excerpt">{{ shot.q }}</p>
                <p v-if="shot.status === 'error' && shot.error" class="queue-error" role="alert">
                  {{ shot.error }}
                </p>
              </div>
              <button
                type="button"
                class="iconbtn queue-remove"
                :disabled="busy"
                :aria-label="t.removeImg"
                :title="t.removeImg"
                @click="removeShot(shot)"
              >
                <X />
              </button>
            </li>
          </ul>
          <div v-if="queueRunning" class="reading-status row" role="status">
            <LoaderCircle class="spinning" />{{ t.readingQueue }}
            {{ Math.min(shots.length, doneShots.length + failedShots.length + 1) }}/{{ shots.length }}
          </div>
          <div v-else-if="shots.length && solvedShots.length && hasUnsolved" class="mini-hint">
            {{ t.solvedNext }}
          </div>
          <div v-else-if="shots.length && doneShots.length" class="mini-hint">
            {{ t.queueHint }}
          </div>
          <div v-else-if="!shots.length && !user?.configured" class="mini-hint">
            {{ t.ocr + ' · ' + t.ocrHint }}
          </div>
        </div>
      </template>
      <template v-else>
        <button
          v-if="isPhoto"
          type="button"
          class="link capture-back"
          :disabled="busy"
          @click="backToQueue"
        >
          <ArrowLeft />{{ t.backToQueue }}
        </button>
        <div class="capture-grid" :class="{ split }">
          <div v-if="isPhoto ? !!activeShot?.image : !!manual.image" class="photo-stack stack">
            <div class="image-stage" :class="{ scanning: activeShot?.status === 'reading' || working === 'ocr' }">
              <img :src="image" :alt="t.original" />
              <button
                v-if="!isPhoto"
                class="iconbtn image-remove"
                :disabled="busy"
                :aria-label="t.removeImg"
                @click="remove"
              >
                <X />
              </button>
            </div>
            <div class="line wrap image-tools">
              <button class="link" :disabled="busy" @click="begin"><Crop />{{ t.crop }}</button>
              <button class="link" :disabled="busy" @click="submit(true)">
                <ScanLine />{{ t.readAgain }}
              </button>
            </div>
            <div v-if="activeShot?.status === 'reading'" class="reading-status row" role="status">
              <LoaderCircle class="spinning" />{{ t.reading }} {{ activeShot.progress }}%
            </div>
          </div>
          <div class="stack text-question">
            <div v-if="image" class="mini-hint">{{ t.proofTip }}</div>
            <div class="field-heading line">
              <label for="question-text">{{ t.question }} <em>*</em></label>
              <button v-if="!image" class="link" :disabled="busy" @click="sample">
                <Sparkles />{{ t.useSample }}
              </button>
            </div>
            <textarea
              id="question-text"
              v-model="q"
              :placeholder="t.inputQuestion"
              rows="4"
              maxlength="20000"
              :disabled="busy"
            />
            <small class="formula-hint">{{ t.mathHint }}</small>
            <FormulaPreview :value="q" />
            <label class="field"
              >{{ t.wrong
              }}<textarea
                v-model="wrong"
                rows="2"
                maxlength="20000"
                :placeholder="t.inputWrong"
                :disabled="busy"
              />
            </label>
          </div>
        </div>
        <div v-if="working" class="reading-status row" role="status">
          <LoaderCircle class="spinning" />{{ workingLabel }}
        </div>
        <div v-else-if="!user?.configured" class="mini-hint">
          {{ image ? t.localHelp : t.ocr + ' · ' + t.ocrHint }}
        </div>
      </template>
    </template>
    <template #foot>
      <template v-if="crop">
        <button class="secondary" @click="end()">{{ t.cancel }}</button>
        <button class="primary" :disabled="!cropReady" @click="end(true)"><Check />{{ t.apply }}</button>
      </template>
      <template v-else-if="isPhoto && !activeShot">
        <button class="link" :disabled="busy" @click="manualEntry">
          <PencilLine />{{ t.manual }}
        </button>
        <button
          class="primary"
          :disabled="busy || queuePrimary.disabled"
          @click="runQueuePrimary"
        >
          <LoaderCircle v-if="queueRunning" class="spinning" />
          <ScanLine v-else-if="queuePrimary.kind === 'read'" />
          <RotateCw v-else-if="queuePrimary.kind === 'retry'" />
          <PencilLine v-else-if="queuePrimary.kind === 'proof'" />
          {{ queuePrimary.label }}
          <ArrowRight v-if="queuePrimary.kind === 'proof' || queuePrimary.kind === 'view'" />
        </button>
      </template>
      <template v-else>
        <button class="link" :disabled="busy" @click="manualEntry">
          <PencilLine />{{ t.manual }}
        </button>
        <button class="primary" :disabled="busy || !q.trim()" @click="submit(false)">
          {{ t.solve }}<ArrowRight />
        </button>
      </template>
    </template>
  </Modal>
</template>
