<script setup lang="ts">
import { ask } from './confirm';
import { computed, ref, reactive, nextTick, watch, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import {
  Check,
  Eraser,
  ImagePlus,
  X,
  Undo2,
  NotebookPen,
  LoaderCircle,
  Tags,
  FileText,
  BookCheck,
  Bookmark,
  Mic,
  MicOff,
  ChevronDown,
  CircleAlert,
} from 'lucide-vue-next';
import { t, api, current, dialog, causeName, subjectName, failure, notify, lang } from './state';
import { blank, subjects, causes, type Note, type Fields, type Summary } from './model';
import { useLayoutStore } from './stores/layout';
import { photo } from './image';
import Modal from './Modal.vue';
import { useUnsaved } from './useUnsaved';
import { useSpeech } from './useSpeech';
import FormulaPreview from './components/FormulaPreview.vue';

const { initial } = defineProps<{ initial: Fields & Partial<Note> }>();
// The form works on a deep copy so cancelling never touches the note or draft it was opened from.
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const note = reactive<Fields & Partial<Note>>(clone(initial));
const layout = useLayoutStore();
const old = !!initial.id && !initial.draft;
// analysis: prefilled from a solved draft. manual: a fresh entry. edit: changing a saved note.
const mode: 'analysis' | 'manual' | 'edit' = old ? 'edit' : initial.draft ? 'analysis' : 'manual';
const isManual = mode === 'manual';

// The original snapshot stays untouched for "恢复解析/恢复原内容".
const stored = old && current.value && current.value.id === initial.id ? current.value : initial;
const snapshot = clone(stored) as Fields & Partial<Note>;

const options = computed(() => [
  ...new Set(
    [...subjects, ...(layout.overview?.subjects.map((b) => b.name) ?? []), initial.subject].filter(Boolean),
  ),
]);

type ErrorKey = 'subject' | 'questionText' | 'newFolder' | 'tags';
const errors = reactive<Record<ErrorKey, string>>({
  subject: '',
  questionText: '',
  newFolder: '',
  tags: '',
});
const errorOrder: ErrorKey[] = ['subject', 'questionText', 'newFolder', 'tags'];
function clearErrors() {
  errors.subject = '';
  errors.questionText = '';
  errors.newFolder = '';
  errors.tags = '';
}

const savedFolders = ref<string[]>([]);
const foldersLoaded = ref(false);
const addingFolder = ref(false),
  newFolder = ref('');
const folderChoices = computed(() => [
  ...new Set([...savedFolders.value, ...(note.folder ? [note.folder] : [])]),
]);
const folderInvalid = computed(
  () => foldersLoaded.value && !!note.folder && note.folder !== '' && !savedFolders.value.includes(note.folder),
);
watch(
  () => note.subject,
  async (subject, _, cleanup) => {
    savedFolders.value = [];
    foldersLoaded.value = false;
    addingFolder.value = false;
    newFolder.value = '';
    errors.newFolder = '';
    if (!subject) return;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    try {
      const data = await api<Summary>(
        '/notes?sections=1&limit=1&subject=' + encodeURIComponent(subject),
        'GET',
        undefined,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        savedFolders.value = (data.folders || []).map((f) => f.name).filter(Boolean);
        foldersLoaded.value = true;
      }
    } catch {
      /* A saved folder remains selectable if loading the other choices fails. */
    }
  },
  { immediate: true },
);

const router = useRouter(),
  route = useRoute();
const tags = ref((note.knowledgePoints ?? []).join('、'));
const points = computed(() => [
  ...new Set(
    tags.value
      .split(/[、,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
]);

const fields = (Object.keys(blank) as (keyof Fields)[]).filter((key) => key !== 'knowledgePoints');
const dirty = computed(
  () =>
    (addingFolder.value && !!newFolder.value.trim()) ||
    tags.value !== (snapshot.knowledgePoints ?? []).join('、') ||
    fields.some((key) => note[key] !== snapshot[key]),
);

const busy = ref(false),
  error = ref(''),
  picker = ref<HTMLInputElement>(),
  formEl = ref<HTMLFormElement>(),
  subjectBox = ref<HTMLSelectElement>(),
  questionBox = ref<HTMLTextAreaElement>(),
  newFolderBox = ref<HTMLInputElement>(),
  tagsBox = ref<HTMLInputElement>();
const hasPrefill = !!(initial.questionText || initial.originalImageUrl || initial.wrongAnswerText);
const allowClose = useUnsaved(
  () => dirty.value || (!initial.id && hasPrefill),
  () => busy.value,
);

const heading = computed(() =>
  mode === 'analysis' ? t.value.saveToBook : mode === 'manual' ? t.value.add : t.value.edit,
);
const subtitle = computed(() =>
  mode === 'analysis'
    ? t.value.editorSubtitleAnalysis
    : mode === 'manual'
      ? t.value.editorSubtitleManual
      : t.value.editorSubtitleEdit,
);
const canRestore = computed(() => mode === 'analysis' || mode === 'edit' || hasPrefill);
const restoreLabel = computed(() => (mode === 'analysis' ? t.value.restore : t.value.originalAgain));

// Manual entry keeps secondary fields collapsed until something in them needs attention.
const secondaryPrefilled = computed(
  () =>
    !!(
      (note.mistakeAnalysis && note.mistakeAnalysis.trim()) ||
      (note.errorType && note.errorType !== '待确认') ||
      note.folder ||
      (note.source && note.source.trim()) ||
      tags.value.trim() ||
      (note.userNotes && note.userNotes.trim())
    ),
);
const moreOpen = ref(!isManual || secondaryPrefilled.value);

function focusError(key: ErrorKey) {
  const target = {
    subject: subjectBox.value,
    questionText: questionBox.value,
    newFolder: newFolderBox.value,
    tags: tagsBox.value,
  }[key];
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

const hasContent = computed(
  () =>
    !!(
      note.questionText ||
      note.wrongAnswerText ||
      note.answerText ||
      note.analysis ||
      note.mistakeAnalysis ||
      note.userNotes ||
      note.source ||
      note.originalImageUrl ||
      (note.knowledgePoints && note.knowledgePoints.length) ||
      note.folder ||
      (note.errorType && note.errorType !== '待确认') ||
      (addingFolder.value && newFolder.value.trim())
    ),
);

// Textareas grow with their content up to a cap so the dialog keeps one scroll area.
const maxHeight = (el: HTMLTextAreaElement) => Number(el.dataset.max || 240);
function grow(el: HTMLTextAreaElement | null | undefined) {
  if (!el) return;
  const limit = maxHeight(el);
  el.style.height = 'auto';
  const content = el.scrollHeight;
  el.style.height = Math.min(content, limit) + 'px';
  el.style.overflowY = content > limit ? 'auto' : 'hidden';
}
function resizeAll() {
  formEl.value?.querySelectorAll('textarea').forEach((el) => grow(el));
}
function onGrow(e: Event) {
  grow(e.target as HTMLTextAreaElement);
}

// Dictation lands at the caret so a long question can be completed without retyping the start.
const speech = useSpeech(
  () => lang.value,
  (text) => {
    const box = questionBox.value;
    const value = note.questionText || '';
    if (!box) {
      note.questionText = value + text;
      void nextTick(resizeAll);
      return;
    }
    const start = box.selectionStart ?? value.length,
      end = box.selectionEnd ?? value.length;
    note.questionText = value.slice(0, start) + text + value.slice(end);
    void nextTick(() => {
      const caret = start + text.length;
      box.setSelectionRange(caret, caret);
      box.focus();
      grow(box);
    });
  },
);
const speechError = computed(() =>
  speech.failure.value === 'denied'
    ? t.value.voiceDenied
    : speech.failure.value === 'failed'
      ? t.value.voiceFailed
      : '',
);
function toggleSpeech() {
  if (speech.listening.value) speech.stop();
  else speech.start();
}

function onSubjectChange() {
  note.folder = null;
  errors.subject = '';
  errors.newFolder = '';
  newFolder.value = '';
  addingFolder.value = false;
}
function toggleFolder() {
  addingFolder.value = !addingFolder.value;
  newFolder.value = '';
  errors.newFolder = '';
  if (addingFolder.value) void nextTick(() => newFolderBox.value?.focus());
}
function removePoint(tag: string) {
  tags.value = points.value.filter((v) => v !== tag).join('、');
  errors.tags = '';
}

function applyParseSnapshot() {
  note.subject = snapshot.subject ?? '';
  note.questionText = snapshot.questionText ?? '';
  note.originalImageUrl = snapshot.originalImageUrl ?? '';
  note.wrongAnswerText = snapshot.wrongAnswerText ?? '';
  note.answerText = snapshot.answerText ?? '';
  note.analysis = snapshot.analysis ?? '';
  note.mistakeAnalysis = snapshot.mistakeAnalysis ?? '';
  note.errorType = snapshot.errorType ?? '待确认';
  note.knowledgePoints = Array.isArray(snapshot.knowledgePoints) ? [...snapshot.knowledgePoints] : [];
  tags.value = note.knowledgePoints.join('、');
}
async function dismiss() {
  if (busy.value) return;
  if (await allowClose()) dialog.value = null;
}
async function reset(restore: boolean) {
  if (restore && !dirty.value) {
    // Nothing to undo yet; refreshing errors is enough.
    clearErrors();
    error.value = '';
    return;
  }
  if (
    !(await ask(
      restore ? t.value.restoreConfirm : t.value.clearConfirm,
      restore ? t.value.shell.restore : t.value.shell.clear,
      true,
    ))
  )
    return;
  addingFolder.value = false;
  newFolder.value = '';
  if (!restore) {
    Object.assign(note, clone(blank));
    tags.value = '';
    moreOpen.value = !isManual;
  } else if (mode === 'analysis') {
    // Only the solution fields come back; personal notes, source and folder stay as edited.
    applyParseSnapshot();
  } else {
    Object.assign(note, clone(snapshot));
    tags.value = (note.knowledgePoints ?? []).join('、');
  }
  clearErrors();
  error.value = '';
  void nextTick(resizeAll);
}

async function pick(e: Event) {
  const target = e.target as HTMLInputElement;
  const file = target.files?.[0];
  target.value = '';
  if (!file || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    note.originalImageUrl = await photo(file);
  } catch (e) {
    error.value = failure(e);
  } finally {
    busy.value = false;
  }
}

function validate() {
  errors.subject = note.subject ? '' : t.value.errSubject;
  errors.questionText = note.questionText.trim() ? '' : t.value.errQuestion;
  errors.newFolder = '';
  if (addingFolder.value) {
    const name = newFolder.value.trim();
    if (!name || name === '未分类') errors.newFolder = t.value.errFolderName;
    else if (folderChoices.value.includes(name)) errors.newFolder = t.value.sectionExists;
  }
  errors.tags =
    points.value.length > 50 || points.value.some((v) => v.length > 200) ? t.value.errTagLong : '';
  const first = errorOrder.find((key) => errors[key]);
  if (!first) return true;
  if (first === 'newFolder' || first === 'tags') moreOpen.value = true;
  void nextTick(() => {
    resizeAll();
    focusError(first);
  });
  return false;
}

let saving = false;
async function save() {
  if (saving || busy.value) return;
  error.value = '';
  if (!validate()) return;
  saving = true;
  busy.value = true;
  try {
    const result = await api<Note>(
      '/notes' + (initial.id ? '/' + initial.id : ''),
      initial.id ? 'PUT' : 'POST',
      {
        ...note,
        folder: addingFolder.value ? newFolder.value.trim() : note.folder,
        knowledgePoints: points.value,
      },
    );
    dialog.value = null;
    layout.revision++;
    if (route.params.id === result.id) current.value = result;
    else {
      const from = route.fullPath;
      await nextTick();
      await router.push({ path: '/notes/' + result.id, query: { from } });
    }
    notify(t.value.saved);
  } catch (e) {
    error.value = failure(e);
  } finally {
    saving = false;
    busy.value = false;
  }
}

onMounted(() => {
  void nextTick(resizeAll);
});
</script>
<template>
  <Modal
    class="study-modal editor-modal"
    :title="heading"
    :busy="busy"
    :error="error"
    @close="dismiss"
  >
    <template #icon>
      <span v-if="!isManual" class="title-icon"><NotebookPen aria-hidden="true" /></span>
    </template>
    <template #subtitle>
      <p v-if="!isManual" class="editor-subtitle">{{ subtitle }}</p>
    </template>
    <template #hdr>
      <button
        v-if="canRestore"
        type="button"
        class="editor-restore"
        :disabled="busy"
        @click="reset(true)"
      >
        <Undo2 aria-hidden="true" />{{ restoreLabel }}
      </button>
    </template>
    <form
      id="note-editor"
      ref="formEl"
      :class="['mode-' + mode, { 'more-open': moreOpen }]"
      novalidate
      @submit.prevent="save"
    >
      <section class="edit-block" data-group="question">
        <div class="edit-head">
          <h3><FileText aria-hidden="true" />{{ t.groupQuestion }}</h3>
        </div>
        <div class="edit-field" :class="{ invalid: !!errors.subject }">
          <label class="edit-label" for="ed-subject">{{ t.subject }} <em aria-hidden="true">*</em></label>
          <span class="themed-select subject-select">
            <select
              id="ed-subject"
              ref="subjectBox"
              v-model="note.subject"
              name="subject"
              required
              :aria-invalid="!!errors.subject"
              :aria-describedby="errors.subject ? 'ed-subject-err' : undefined"
              @change="onSubjectChange"
            >
              <option value="">{{ t.choose }}</option>
              <option v-for="s in options" :key="s" :value="s">
                {{ subjectName(s) }}
              </option>
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          <p v-if="errors.subject" id="ed-subject-err" class="field-error" role="alert">
            <CircleAlert aria-hidden="true" />{{ errors.subject }}
          </p>
        </div>
        <div class="edit-field" :class="{ invalid: !!errors.questionText }">
          <div class="field-top">
            <label class="edit-label" for="ed-question">{{ t.question }} <em aria-hidden="true">*</em></label>
            <div class="field-tools">
              <button type="button" class="editor-tool" :disabled="busy" @click="picker?.click()">
                <ImagePlus aria-hidden="true" />{{ note.originalImageUrl ? t.replaceImage : t.addImage }}
              </button>
              <button
                v-if="speech.supported.value"
                type="button"
                class="editor-tool"
                :class="{ on: speech.listening.value }"
                :aria-label="speech.listening.value ? t.voiceStop : t.voiceStart"
                :aria-pressed="speech.listening.value"
                :disabled="busy"
                @click="toggleSpeech"
              >
                <MicOff v-if="speech.listening.value" aria-hidden="true" /><Mic v-else aria-hidden="true" />{{
                  speech.listening.value ? t.voiceButtonStop : t.voiceButton
                }}
              </button>
            </div>
          </div>
          <input hidden ref="picker" type="file" accept="image/*" @change="pick" />
          <textarea
            id="ed-question"
            ref="questionBox"
            v-model="note.questionText"
            name="questionText"
            rows="4"
            required
            maxlength="20000"
            data-max="320"
            :placeholder="t.inputQuestion"
            :aria-invalid="!!errors.questionText"
            :aria-describedby="errors.questionText ? 'ed-question-err' : undefined"
            @input="onGrow($event); errors.questionText = ''"
          />
          <p v-if="speech.listening.value" class="voice-status" role="status">
            <i class="voice-dot" aria-hidden="true"></i>{{ t.voiceListening
            }}<span>{{ t.voiceHint }}</span>
          </p>
          <p v-if="speechError" class="field-error" role="alert">
            <CircleAlert aria-hidden="true" />{{ speechError }}
          </p>
          <p v-if="errors.questionText" id="ed-question-err" class="field-error" role="alert">
            <CircleAlert aria-hidden="true" />{{ errors.questionText }}
          </p>
          <FormulaPreview :value="note.questionText" />
          <div v-if="note.originalImageUrl" class="image-stage editor-image">
            <img :src="note.originalImageUrl" :alt="t.original" />
            <button
              class="iconbtn image-remove"
              type="button"
              :aria-label="t.removeImg"
              :disabled="busy"
              @click="note.originalImageUrl = ''"
            >
              <X aria-hidden="true" />
            </button>
          </div>
        </div>
        <div class="edit-field">
          <label class="edit-label" for="ed-wrong">{{ t.wrong }}</label>
          <textarea
            id="ed-wrong"
            v-model="note.wrongAnswerText"
            name="wrongAnswerText"
            rows="2"
            maxlength="20000"
            data-max="200"
            :placeholder="t.optional"
            @input="onGrow"
          />
        </div>
      </section>

      <section class="edit-block" data-group="fix">
        <div class="edit-head">
          <h3><BookCheck aria-hidden="true" />{{ t.groupFix }}</h3>
        </div>
        <div class="edit-field">
          <label class="edit-label" for="ed-answer">{{ t.answer }}</label>
          <textarea
            id="ed-answer"
            v-model="note.answerText"
            name="answerText"
            rows="2"
            maxlength="20000"
            data-max="200"
            :placeholder="t.enterAnswer"
            @input="onGrow"
          />
          <FormulaPreview v-if="note.answerText && note.answerText.includes('$')" :value="note.answerText" />
        </div>
        <div class="edit-field">
          <label class="edit-label" for="ed-analysis">{{ t.analysis }}</label>
          <textarea
            id="ed-analysis"
            v-model="note.analysis"
            name="analysis"
            rows="5"
            maxlength="50000"
            data-max="360"
            :placeholder="t.enterSteps"
            @input="onGrow"
          />
        </div>
        <div v-show="!isManual || moreOpen" class="fix-more">
          <div class="edit-field">
            <label class="edit-label" for="ed-mistake">{{ t.reason }}</label>
            <textarea
              id="ed-mistake"
              v-model="note.mistakeAnalysis"
              name="mistakeAnalysis"
              rows="2"
              maxlength="50000"
              data-max="200"
              :placeholder="t.enterReason"
              @input="onGrow"
            />
          </div>
          <div class="edit-field">
            <label class="edit-label" for="ed-cause">{{ t.category }}</label>
            <select id="ed-cause" v-model="note.errorType" name="cause">
              <option v-for="c in causes" :key="c" :value="c">
                {{ causeName(c) }}
              </option>
            </select>
          </div>
        </div>
      </section>

      <button
        v-if="isManual"
        type="button"
        class="editor-more"
        aria-controls="editor-more-fields"
        :aria-expanded="moreOpen"
        @click="moreOpen = !moreOpen"
      >
        <span>
          <b>{{ t.moreInfo }}</b>
          <small>{{ t.moreInfoSummary }}</small>
        </span>
        <ChevronDown class="chev" aria-hidden="true" />
      </button>

      <section
        v-show="!isManual || moreOpen"
        id="editor-more-fields"
        class="edit-block"
        data-group="classify"
      >
        <div class="edit-head">
          <h3><Bookmark aria-hidden="true" />{{ t.groupClassify }}</h3>
        </div>
        <div class="edit-field" :class="{ invalid: !!errors.newFolder }">
          <label class="edit-label" :for="addingFolder ? 'ed-new-folder' : 'ed-folder'">{{ t.folders }}</label>
          <input
            v-if="addingFolder"
            id="ed-new-folder"
            ref="newFolderBox"
            v-model="newFolder"
            name="newFolder"
            maxlength="40"
            required
            :aria-invalid="!!errors.newFolder"
            :aria-describedby="errors.newFolder ? 'ed-folder-err' : undefined"
            :placeholder="lang === 'zh' ? '保存错题时创建分类' : 'Create folder on save'"
            @input="errors.newFolder = ''"
          />
          <select
            v-else
            id="ed-folder"
            name="folder"
            v-model="note.folder"
            :disabled="!note.subject"
            @change="errors.newFolder = ''"
          >
            <option :value="null">
              {{ lang === 'zh' ? '跟随第一个知识点' : 'Use the first knowledge point' }}
            </option>
            <option v-for="f in folderChoices" :key="f" :value="f">
              {{ f }}
            </option>
            <option value="">{{ t.unfiled }}</option>
          </select>
          <p v-if="errors.newFolder" id="ed-folder-err" class="field-error" role="alert">
            <CircleAlert aria-hidden="true" />{{ errors.newFolder }}
          </p>
          <p v-else-if="folderInvalid" class="field-hint warn" role="status">
            {{ t.sectionMissing }}
          </p>
          <button
            v-if="note.subject"
            type="button"
            class="link studio-new-folder"
            @click="toggleFolder"
          >
            {{
              addingFolder
                ? lang === 'zh'
                  ? '选择已有分类'
                  : 'Choose existing folder'
                : lang === 'zh'
                  ? '＋ 新建分类'
                  : '+ New folder'
            }}
          </button>
        </div>
        <div class="edit-field">
          <label class="edit-label" for="ed-source">{{ t.source }}</label>
          <input
            id="ed-source"
            name="source"
            v-model="note.source"
            maxlength="512"
            :placeholder="t.sourceHint"
          />
        </div>
      </section>

      <section v-show="!isManual || moreOpen" class="edit-block" data-group="notes">
        <div class="edit-head">
          <h3><Tags aria-hidden="true" />{{ t.groupNotes }}</h3>
        </div>
        <div class="edit-field" :class="{ invalid: !!errors.tags }">
          <label class="edit-label" for="ed-tags">{{ t.tags }}</label>
          <input
            id="ed-tags"
            ref="tagsBox"
            name="tags"
            v-model="tags"
            :placeholder="t.tagHelp"
            :aria-invalid="!!errors.tags"
            :aria-describedby="errors.tags ? 'ed-tags-err' : undefined"
            @input="errors.tags = ''"
          />
          <div v-if="points.length" class="row wrap tag-choices">
            <button
              type="button"
              v-for="tag in points"
              :key="tag"
              class="tag"
              :aria-label="t.delete + ' ' + tag"
              @click="removePoint(tag)"
            >
              {{ tag }}<X aria-hidden="true" />
            </button>
          </div>
          <p v-if="errors.tags" id="ed-tags-err" class="field-error" role="alert">
            <CircleAlert aria-hidden="true" />{{ errors.tags }}
          </p>
        </div>
        <div class="edit-field">
          <label class="edit-label" for="ed-notes">{{ t.notes }}</label>
          <textarea
            id="ed-notes"
            v-model="note.userNotes"
            name="userNotes"
            rows="2"
            maxlength="10000"
            data-max="220"
            :placeholder="t.noteHint"
            @input="onGrow"
          />
        </div>
      </section>
    </form>
    <template #foot>
      <div class="editor-foot">
        <div class="foot-left">
          <small v-if="dirty" class="unsaved-hint">{{ t.dirtyLabel }}</small>
          <button
            type="button"
            class="link foot-clear"
            :disabled="busy || !hasContent"
            @click="reset(false)"
          >
            <Eraser aria-hidden="true" />{{ t.clear }}
          </button>
        </div>
        <div class="foot-right">
          <button type="button" class="secondary" :disabled="busy" @click="dismiss">
            {{ t.cancel }}
          </button>
          <button type="submit" form="note-editor" class="primary" :disabled="busy">
            <LoaderCircle v-if="busy" class="spinning" aria-hidden="true" /><Check v-else aria-hidden="true" />{{
              busy ? t.getting : t.save
            }}
          </button>
        </div>
      </div>
    </template>
  </Modal>
</template>
