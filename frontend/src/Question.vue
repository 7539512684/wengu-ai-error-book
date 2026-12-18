<script setup lang="ts">
import { ask } from './confirm';
import { ref, nextTick, onMounted, onBeforeUnmount, computed } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowRight,
  Camera,
  Crop,
  ImagePlus,
  RotateCw,
  ScanLine,
  Sparkles,
  X,
  LoaderCircle,
  PencilLine,
  Undo2,
  ImageUp,
  Keyboard,
  Check,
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
const ready = ref(input.type === 'text'),
  error = ref(''),
  dragging = ref(false);
const working = ref<'' | 'image' | 'ocr' | 'solve'>('');
const busy = computed(() => !!working.value);
const workingLabel = computed(() =>
  working.value === 'solve' ? t.value.solving : working.value === 'ocr' ? t.value.reading : t.value.imageWait,
);
const q = ref(input.initial.questionText),
  wrong = ref(input.initial.wrongAnswerText),
  image = ref(input.initial.originalImageUrl);
const crop = ref(false),
  cropReady = ref(false),
  original = ref<HTMLImageElement>(),
  picker = ref<HTMLInputElement>(),
  camera = ref<HTMLInputElement>();
const dirty = computed(
  () =>
    q.value !== input.initial.questionText ||
    wrong.value !== input.initial.wrongAnswerText ||
    image.value !== input.initial.originalImageUrl,
);
const canClose = useUnsaved(
  () => dirty.value,
  () => busy.value,
);
let cropper: Cropper | undefined;
let active = true;
async function close() {
  if (crop.value) end();
  else if (await canClose()) dialog.value = null;
}
async function file(f?: File) {
  dragging.value = false;
  if (!f || busy.value || crop.value) return;
  if (
    (image.value || q.value || wrong.value) &&
    !(await ask(t.value.replaceInput, t.value.shell.replace, true))
  )
    return;
  working.value = 'image';
  error.value = '';
  try {
    image.value = await photo(f);
    ready.value = false;
    q.value = '';
    wrong.value = '';
  } catch (e) {
    error.value = failure(e);
  } finally {
    working.value = '';
  }
}
function pick(e: Event) {
  const el = e.target as HTMLInputElement;
  void file(el.files?.[0]);
  el.value = '';
}
function drop(e: DragEvent) {
  void file(e.dataTransfer?.files[0]);
}
function paste(e: ClipboardEvent) {
  const f = e.clipboardData?.files[0];
  if (f) {
    e.preventDefault();
    void file(f);
  }
}
onMounted(() => document.addEventListener('paste', paste));
onBeforeUnmount(() => {
  active = false;
  document.removeEventListener('paste', paste);
  cropper?.destroy();
});
async function begin() {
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
  if (apply && cropper) {
    try {
      image.value = toPhoto(
        cropper.getCroppedCanvas({
          maxWidth: 2100,
          maxHeight: 2100,
          fillColor: '#fff',
        }),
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
  image.value = '';
  ready.value = !!q.value || !!wrong.value || input.type === 'text';
  error.value = '';
}
async function sample() {
  if ((q.value || wrong.value) && !(await ask(t.value.replacedPrompt, t.value.shell.replace, true))) return;
  q.value = example;
  wrong.value = 'x = −2, x = −3';
  error.value = '';
}
function fields() {
  return {
    ...(input.initial.subject ? { subject: input.initial.subject, folder: input.initial.folder } : {}),
    questionText: q.value.trim(),
    wrongAnswerText: wrong.value.trim(),
    originalImageUrl: image.value,
  };
}
async function submit(read = false) {
  if (busy.value || (read ? !image.value : !q.value.trim())) return;
  if (
    read &&
    ready.value &&
    (q.value || wrong.value) &&
    !(await ask(t.value.replaceInput, t.value.shell.replace, true))
  )
    return;
  error.value = '';
  working.value = read ? 'ocr' : 'solve';
  try {
    if (!(await authorize()) || !active) return;
    const body = { ...fields(), lang: lang.value };
    if (read) {
      const result = user.value?.configured
        ? await api<Note>('/tutor/read', 'POST', body)
        : await recognize(image.value);
      q.value = result.questionText;
      wrong.value = result.wrongAnswerText;
      ready.value = true;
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
    :class="{ proofing: image && ready && !crop }"
    :title="crop ? t.crop : ready ? (image ? t.proof : t.text) : t.photo"
    :busy="busy"
    :error="error"
    @close="close"
  >
    <template #icon
      ><span class="title-icon"><ScanLine v-if="image || !ready" /><Keyboard v-else /></span
    ></template>
    <input ref="picker" hidden type="file" accept="image/*" @change="pick" />
    <input ref="camera" hidden type="file" accept="image/*" capture="environment" @change="pick" />
    <template v-if="crop">
      <div class="crop-area">
        <img ref="original" :src="image" :alt="t.original" />
      </div>
      <div class="line wrap">
        <button class="link" :disabled="!cropReady" @click="rotate"><RotateCw />{{ t.rotate }}</button>
        <button class="link" :disabled="!cropReady" @click="cropper?.reset()">
          <Undo2 />{{ t.cropReset }}
        </button>
      </div>
    </template>
    <template v-else>
      <div v-if="image || !ready" class="read-phases">
        <div
          v-for="(label, i) in [t.scanSelect, t.proofLabel, t.solveNow]"
          :key="i"
          :class="{ active: i <= (working === 'solve' ? 2 : ready ? 1 : 0) }"
        >
          <span>{{ i + 1 }}</span>{{ label }}
        </div>
      </div>
      <div class="capture-grid" :class="{ split: image && ready }">
        <div
          class="photo-stack stack"
          v-if="image || !ready"
          @dragover.prevent="dragging = true"
          @dragleave.self="dragging = false"
          @drop.prevent="drop"
        >
          <template v-if="image">
            <div class="image-stage" :class="{ scanning: working === 'ocr', dragging }">
              <img :src="image" :alt="t.original" />
              <button class="iconbtn image-remove" :disabled="busy" :aria-label="t.removeImg" @click="remove">
                <X />
              </button>
            </div>
            <div class="line wrap image-tools">
              <button class="link" :disabled="busy" @click="begin"><Crop />{{ t.crop }}</button>
              <button v-if="ready" class="link" :disabled="busy" @click="submit(true)">
                <ScanLine />{{ t.readAgain }}
              </button>
              <button v-else class="link" :disabled="busy" @click="picker?.click()">
                <ImageUp />{{ t.replaceImage }}
              </button>
            </div>
          </template>
          <template v-else>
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
            <button class="secondary" :disabled="busy" @click="camera?.click()">
              <Camera />{{ t.capture }}
            </button>
          </template>
        </div>
        <div v-if="ready" class="stack text-question">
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
      <div v-if="busy" class="reading-status row" role="status">
        <LoaderCircle class="spinning" />{{ workingLabel }}
      </div>
      <div v-else-if="!user?.configured" class="mini-hint">
        {{ ready ? t.localHelp : t.ocr + ' · ' + t.ocrHint }}
      </div>
    </template>
    <template #foot>
      <template v-if="crop">
        <button class="secondary" @click="end()">{{ t.cancel }}</button>
        <button class="primary" :disabled="!cropReady" @click="end(true)"><Check />{{ t.apply }}</button>
      </template>
      <template v-else>
        <button class="link" :disabled="busy" @click="open('edit', fields())">
          <PencilLine />{{ t.manual }}
        </button>
        <button
          v-if="image && !ready"
          class="link"
          :disabled="busy"
          @click="
            ready = true;
            error = '';
          "
        >
          {{ t.manualProof }}
        </button>
        <button class="primary" :disabled="busy || (ready ? !q.trim() : !image)" @click="submit(!ready)">
          {{ ready ? t.solve : t.read }}<ArrowRight v-if="ready" /><ScanLine v-else />
        </button>
      </template>
    </template>
  </Modal>
</template>
