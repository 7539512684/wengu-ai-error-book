<script setup lang="ts">
import { ask } from './confirm';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowRight,
  Camera,
  Check,
  Crop,
  FolderOpen,
  ImagePlus,
  ImageUp,
  Keyboard,
  LoaderCircle,
  Mic,
  MicOff,
  RotateCw,
  ScanLine,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-vue-next';
import Cropper from 'cropperjs';
import 'cropperjs/dist/cropper.css';
import Modal from './Modal.vue';
import { api, t, authorize, dialog, lang, user, failure, type DialogState } from './state';
import { example, type Note } from './model';
import { photo, toPhoto, createReader } from './image';
import FormulaPreview from './components/FormulaPreview.vue';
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
  camera = ref<HTMLInputElement>();
const working = ref<'' | 'image' | 'solve'>('');
const reading = ref(false);
const error = ref('');

const busy = computed(() => !!working.value || reading.value);
const active = computed(() => items.value.find((item) => item.id === activeId.value) || items.value[0]);
const workingLabel = computed(() =>
  working.value === 'solve' ? t.value.solving : working.value === 'image' ? t.value.imageWait : t.value.reading,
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

const steps = computed(() =>
  tab.value === 'photo'
    ? [t.value.scanSelect, t.value.stepOcr, t.value.solveNow]
    : [t.value.stepInput, t.value.stepCheck, t.value.solveNow],
);
const phase = computed(() => {
  if (working.value === 'solve') return 3;
  if (tab.value === 'manual') return q.value.trim() ? 2 : 1;
  return items.value.length ? 2 : 1;
});
const primaryLabel = computed(() =>
  tab.value === 'manual' || active.value?.status === 'done' ? t.value.submitAI : t.value.read,
);
const canSubmit = computed(() =>
  tab.value === 'manual' ? !!q.value.trim() : !!active.value && active.value.status !== 'reading',
);

const speech = useSpeech(
  () => lang.value,
  (text) => (q.value = joinSpeech(q.value, text)),
);
const speechError = computed(() =>
  speech.failure.value === 'denied'
    ? t.value.voiceDenied
    : speech.failure.value === 'failed'
      ? t.value.voiceFailed
      : '',
);

let cropper: Cropper | undefined;
let reader: Awaited<ReturnType<typeof createReader>> | undefined;
let current: Item | undefined;
let mounted = true;
let seq = 0;

function size(bytes: number) {
  return bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}
function statusLabel(item: Item) {
  if (item.status === 'reading') return t.value.queueReading + ' ' + Math.round(item.progress * 100) + '%';
  if (item.status === 'done') return t.value.queueDone;
  if (item.status === 'failed') return t.value.queueFailed;
  return t.value.queueWaiting;
}
function width(item: Item) {
  if (item.status === 'done') return '100%';
  if (item.status === 'reading') return Math.round(item.progress * 100) + '%';
  return '0%';
}
function setActive(key: 'questionText' | 'wrongAnswerText', event: Event) {
  const item = active.value;
  if (item) item[key] = (event.target as HTMLTextAreaElement).value;
}

async function close() {
  if (crop.value) end();
  else if (await canClose()) dialog.value = null;
}

async function readItem(item: Item) {
  item.status = 'reading';
  item.progress = 0;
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
    error.value = failure(e);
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
  void readPending();
}

function pick(e: Event) {
  const el = e.target as HTMLInputElement;
  void addFiles(el.files);
  el.value = '';
}
function drop(e: DragEvent) {
  void addFiles(e.dataTransfer?.files);
}
function paste(e: ClipboardEvent) {
  const files = e.clipboardData?.files;
  if (files?.length) {
    e.preventDefault();
    void addFiles(files);
  }
}
onMounted(() => document.addEventListener('paste', paste));
onBeforeUnmount(() => {
  mounted = false;
  document.removeEventListener('paste', paste);
  cropper?.destroy();
  void reader?.dispose();
});

function removeItem(item: Item) {
  if (busy.value) return;
  items.value = items.value.filter((entry) => entry.id !== item.id);
  if (activeId.value === item.id) activeId.value = items.value[0]?.id ?? 0;
}

async function reread(item: Item) {
  if (busy.value) return;
  if (item.questionText && !(await ask(t.value.replaceInput, t.value.shell.replace, true))) return;
  item.status = 'pending';
  item.progress = 0;
  item.questionText = '';
  item.wrongAnswerText = '';
  void readPending();
}

async function begin() {
  if (!active.value) return;
  crop.value = true;
  cropReady.value = false;
  error.value = '';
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
    } catch (e) {
      error.value = failure(e);
      return;
    }
  }
  cropper?.destroy();
  cropper = undefined;
  crop.value = false;
  error.value = '';
  if (apply && item) void readPending();
}

async function sample() {
  if (busy.value) return;
  if ((q.value || wrong.value) && !(await ask(t.value.replacedPrompt, t.value.shell.replace, true))) return;
  q.value = example;
  wrong.value = 'x = −2, x = −3';
  error.value = '';
}

async function submit() {
  if (busy.value) return;
  error.value = '';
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
    dialog.value = null;
    await nextTick();
    await router.push('/notes/' + result.id);
  } catch (e) {
    error.value = failure(e);
  } finally {
    working.value = '';
  }
}
</script>
<template>
  <Modal
    class="study-modal capture-modal upload-modal"
    :title="t.uploadEntry"
    :busy="busy"
    :error="error"
    @close="close"
  >
    <template #icon
      ><span class="title-icon"><Upload /></span
    ></template>
    <input ref="picker" hidden type="file" accept="image/*" multiple @change="pick" />
    <input ref="folder" hidden type="file" webkitdirectory multiple @change="pick" />
    <input ref="camera" hidden type="file" accept="image/*" capture="environment" @change="pick" />

    <div v-if="!crop" class="mode-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'photo'"
        :class="{ on: tab === 'photo' }"
        :disabled="busy"
        @click="tab = 'photo'"
      >
        <Camera />{{ t.uploadPhoto }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'manual'"
        :class="{ on: tab === 'manual' }"
        :disabled="busy"
        @click="tab = 'manual'"
      >
        <Keyboard />{{ t.uploadManual }}
      </button>
    </div>

    <div v-if="!crop" class="read-phases">
      <div v-for="(label, i) in steps" :key="label" :class="{ active: i < phase }">
        <span>{{ i + 1 }}</span>{{ label }}
      </div>
    </div>

    <template v-if="tab === 'photo'">
      <template v-if="crop">
        <div class="crop-area">
          <img ref="original" :src="active?.image" :alt="t.original" />
        </div>
        <div class="line wrap">
          <button class="link" :disabled="!cropReady" @click="rotate"><RotateCw />{{ t.rotate }}</button>
          <button class="link" :disabled="!cropReady" @click="cropper?.reset()">
            <Undo2 />{{ t.cropReset }}
          </button>
        </div>
      </template>
      <div
        v-else-if="!items.length"
        class="photo-stack stack"
        @dragover.prevent="dragging = true"
        @dragleave.self="dragging = false"
        @drop.prevent="drop"
      >
        <button
          type="button"
          class="drop-zone"
          :class="{ dragging }"
          @dragleave="dragging = false"
          :disabled="busy"
          @click="picker?.click()"
        >
          <span class="drop-icon"><ImagePlus /></span
          ><strong>{{ dragging ? t.dropNow : t.dropHere }}</strong
          ><small>{{ t.pasteHint }}</small>
        </button>
        <div class="pick-row">
          <button class="secondary" :disabled="busy" @click="picker?.click()"><ImageUp />{{ t.pickFile }}</button>
          <button class="secondary" :disabled="busy" @click="folder?.click()">
            <FolderOpen />{{ t.pickFolder }}
          </button>
          <button class="secondary" :disabled="busy" @click="camera?.click()"><Camera />{{ t.capture }}</button>
        </div>
      </div>
      <div v-else class="capture-grid split">
        <div class="photo-stack stack">
          <div class="image-stage" :class="{ scanning: active?.status === 'reading', dragging }">
            <img :src="active?.image" :alt="t.original" />
            <button
              v-if="active"
              class="iconbtn image-remove"
              :disabled="busy"
              :aria-label="t.queueRemove"
              @click="removeItem(active)"
            >
              <X />
            </button>
          </div>
          <div class="line wrap image-tools">
            <button class="link" :disabled="busy" @click="begin"><Crop />{{ t.crop }}</button>
            <button v-if="active" class="link" :disabled="busy" @click="reread(active)">
              <ScanLine />{{ t.queueRetry }}
            </button>
          </div>
          <ul class="upload-queue">
            <li v-for="item in items" :key="item.id" class="queue-row" :class="{ on: item.id === active?.id }">
              <button type="button" class="queue-thumb" :aria-label="item.name" @click="activeId = item.id">
                <img :src="item.image" alt="" />
              </button>
              <span class="queue-name"
                >{{ item.name }}<small>{{ size(item.size) }}</small></span
              >
              <span class="queue-progress">
                <span class="queue-bar"><i :style="{ width: width(item) }"></i></span>
                <small>{{ statusLabel(item) }}</small>
              </span>
              <button class="iconbtn" :disabled="busy" :aria-label="t.queueRemove" @click="removeItem(item)">
                <X />
              </button>
            </li>
          </ul>
        </div>
        <div class="stack text-question">
          <div class="mini-hint">{{ t.proofTip }}</div>
          <div class="field-heading line">
            <label for="photo-question">{{ t.question }} <em>*</em></label>
          </div>
          <textarea
            id="photo-question"
            :value="active?.questionText ?? ''"
            rows="4"
            maxlength="20000"
            :disabled="busy || active?.status === 'reading'"
            :placeholder="t.inputQuestion"
            @input="setActive('questionText', $event)"
          />
          <small class="formula-hint">{{ t.mathHint }}</small>
          <FormulaPreview :value="active?.questionText ?? ''" />
          <label class="field"
            >{{ t.wrong
            }}<textarea
              :value="active?.wrongAnswerText ?? ''"
              rows="2"
              maxlength="20000"
              :placeholder="t.inputWrong"
              :disabled="busy"
              @input="setActive('wrongAnswerText', $event)"
            />
          </label>
        </div>
      </div>
    </template>

    <div v-else class="stack text-question">
      <div class="field-heading line">
        <label for="manual-question">{{ t.question }} <em>*</em></label>
        <button class="link" :disabled="busy" @click="sample"><Sparkles />{{ t.useSample }}</button>
      </div>
      <textarea
        id="manual-question"
        v-model="q"
        rows="5"
        maxlength="20000"
        :disabled="busy"
        :placeholder="t.inputQuestion"
      />
      <small class="formula-hint">{{ t.mathHint }}</small>
      <FormulaPreview :value="q" />
      <div v-if="speech.supported.value" class="voice-bar" :class="{ on: speech.listening.value }">
        <button
          type="button"
          class="voice-mic"
          :aria-label="speech.listening.value ? t.voiceStop : t.voiceStart"
          :aria-pressed="speech.listening.value"
          :disabled="busy"
          @click="speech.listening.value ? speech.stop() : speech.start()"
        >
          <MicOff v-if="speech.listening.value" /><Mic v-else />
        </button>
        <div>
          <b>{{ speech.listening.value ? t.voiceListening : t.voiceStart }}</b>
          <small>{{ t.voiceHint }}</small>
        </div>
        <div v-if="speech.listening.value" class="voice-wave" aria-hidden="true">
          <i></i><i></i><i></i><i></i><i></i>
        </div>
      </div>
      <p v-if="speechError" class="mini-hint danger" role="alert">{{ speechError }}</p>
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

    <div v-if="busy" class="reading-status row" role="status">
      <LoaderCircle class="spinning" />{{ workingLabel }}
    </div>
    <div v-else-if="!user?.configured" class="mini-hint">
      {{ tab === 'photo' ? t.ocr + ' · ' + t.ocrHint : t.localHelp }}
    </div>

    <template #foot>
      <template v-if="crop">
        <button class="secondary" @click="end()">{{ t.cancel }}</button>
        <button class="primary" :disabled="!cropReady" @click="end(true)"><Check />{{ t.apply }}</button>
      </template>
      <template v-else>
        <button class="secondary" :disabled="busy" @click="close">{{ t.cancel }}</button>
        <button class="primary" :disabled="busy || !canSubmit" @click="submit">
          <template v-if="busy"><LoaderCircle class="spinning" />{{ workingLabel }}</template>
          <template v-else
            >{{ primaryLabel
            }}<ArrowRight v-if="tab === 'manual' || active?.status === 'done'" /><ScanLine v-else /></template
          >
        </button>
      </template>
    </template>
  </Modal>
</template>
