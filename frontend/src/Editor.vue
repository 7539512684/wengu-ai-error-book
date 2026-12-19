<script setup lang="ts">
import { ask } from './confirm';
import { computed, ref, reactive, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import {
  Camera,
  Check,
  Eraser,
  ImagePlus,
  X,
  Undo2,
  NotebookPen,
  LoaderCircle,
  Mic,
  Square,
  Sparkles,
  Tags,
  FileText,
  BookCheck,
  Bookmark,
} from 'lucide-vue-next';
import {
  t,
  api,
  current,
  dialog,
  causeName,
  subjectName,
  failure,
  notify,
  open,
  chatOpen,
  tutorId,
  editorAi,
} from './state';
import { blank, subjects, causes, type Note, type Fields } from './model';
import { photo } from './image';
import Modal from './Modal.vue';
import { Button as TButton } from 'tdesign-vue-next/es/button';
import { useDictation } from './useDictation';
import { useUnsaved } from './useUnsaved';
import FormulaPreview from './components/FormulaPreview.vue';
const { initial } = defineProps<{ initial: Fields & Partial<Note> }>();
const note = reactive({ ...initial });
const router = useRouter(),
  route = useRoute();
const tags = ref(note.knowledgePoints.join('、'));
const points = computed(() => [
  ...new Set(
    tags.value
      .split(/[、,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
]);
const old = !!initial.id && !initial.draft;
// Suggestions brought in from chat are still unsaved. Restore the stored entry, not the suggestion.
const original = old && current.value && current.value.id === initial.id ? current.value : initial;
const fields = (Object.keys(blank) as (keyof Fields)[]).filter((key) => key !== 'knowledgePoints');
const dirty = computed(
  () =>
    tags.value !== original.knowledgePoints.join('、') || fields.some((key) => note[key] !== original[key]),
);
const busy = ref(false),
  error = ref(''),
  picker = ref<HTMLInputElement>();
const questionEl = ref<HTMLTextAreaElement>();
const {
  listening: voiceOn,
  error: voiceError,
  toggle: toggleVoice,
  stop: stopVoice,
  rememberCursor,
} = useDictation({
  element: questionEl,
  getText: () => note.questionText,
  setText: (value) => {
    note.questionText = value;
  },
});
const hasPrefill = !!(initial.questionText || initial.originalImageUrl || initial.wrongAnswerText);
const allowClose = useUnsaved(
  () => dirty.value || (!initial.id && hasPrefill),
  () => busy.value,
);
async function dismiss() {
  if (await allowClose()) dialog.value = null;
}
async function reset(restore: boolean) {
  if (voiceOn.value) stopVoice();
  if (
    !(await ask(
      restore ? t.value.restoreConfirm : t.value.clearConfirm,
      restore ? t.value.shell.restore : t.value.shell.clear,
      true,
    ))
  )
    return;
  Object.assign(note, restore ? original : blank);
  tags.value = note.knowledgePoints.join('、');
  error.value = '';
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
function removePoint(tag: string) {
  tags.value = points.value.filter((v) => v !== tag).join('、');
}
function toPhoto() {
  if (voiceOn.value) stopVoice();
  open('photo', { ...note, knowledgePoints: points.value });
}
async function askAI() {
  if (busy.value) return;
  if (!note.subject || !note.questionText.trim()) {
    error.value = t.value.aiNeed;
    return;
  }
  if (voiceOn.value) stopVoice();
  error.value = '';
  busy.value = true;
  try {
    const snapshot = { ...note, knowledgePoints: points.value };
    const draft = await api<Note>('/notes/draft', 'POST', snapshot);
    editorAi.value = {
      snapshot,
      draftId: draft.id,
      draftVersion: draft.version,
      prevCurrent: current.value,
      prevTutorId: tutorId.value,
    };
    current.value = draft;
    tutorId.value = draft.id;
    dialog.value = null;
    chatOpen.value = true;
  } catch (e) {
    error.value = failure(e);
  } finally {
    busy.value = false;
  }
}
async function save() {
  if (busy.value || !note.subject || !note.questionText.trim()) return;
  if (voiceOn.value) stopVoice();
  busy.value = true;
  error.value = '';
  try {
    if (points.value.length > 50 || points.value.some((v) => v.length > 200)) throw Error('tooLong');
    const result = await api<Note>(
      '/notes' + (initial.id ? '/' + initial.id : ''),
      initial.id ? 'PUT' : 'POST',
      {
        ...note,
        knowledgePoints: points.value,
      },
    );
    dialog.value = null;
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
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    class="study-modal editor-modal"
    :title="old ? t.edit : t.entry"
    :error="error"
    :busy="busy"
    @close="dismiss"
  >
    <template #icon
      ><span class="title-icon"><NotebookPen /></span
    ></template>
    <div class="edit-toolbar line wrap">
      <small>{{ initial.draft ? t.prefill : old ? t.edit : t.noAI }} · * {{ t.required }}</small>
      <div class="row wrap">
        <button class="link" v-if="hasPrefill" :disabled="busy" @click="reset(true)">
          <Undo2 />{{ initial.draft ? t.restore : t.originalAgain }}
        </button>
        <button class="link" :disabled="busy" @click="reset(false)"><Eraser />{{ t.clear }}</button>
      </div>
    </div>
    <form id="note-editor" @submit.prevent="save">
      <fieldset :disabled="busy" class="edit-column">
        <section class="edit-block">
          <h3 class="row"><Bookmark />{{ t.general }}</h3>
          <div class="edit-pair">
            <label class="field"
              >{{ t.subject }} *
              <select required v-model="note.subject" name="subject">
                <option value="">{{ t.choose }}</option>
                <option v-for="s in subjects" :key="s" :value="s">{{ subjectName(s) }}</option>
              </select>
            </label>
            <label class="field"
              >{{ t.category }}
              <select v-model="note.errorType" name="cause">
                <option v-for="c in causes" :key="c" :value="c">{{ causeName(c) }}</option>
              </select>
            </label>
          </div>
          <label class="field"
            >{{ t.source
            }}<input name="source" v-model="note.source" maxlength="512" :placeholder="t.sourceHint"
          /></label>
        </section>
        <section class="edit-block">
          <div class="line wrap">
            <h3 class="row"><FileText />{{ t.problemBlock }}</h3>
            <button class="link" type="button" @click="picker?.click()">
              <ImagePlus />{{ note.originalImageUrl ? t.replaceImage : t.addImage }}
            </button>
            <input hidden ref="picker" type="file" accept="image/*" @change="pick" />
          </div>
          <div v-if="note.originalImageUrl" class="image-stage">
            <img :src="note.originalImageUrl" :alt="t.original" />
            <button
              class="iconbtn image-remove"
              type="button"
              :aria-label="t.removeImg"
              @click="note.originalImageUrl = ''"
            >
              <X />
            </button>
          </div>
          <label class="field"
            >{{ t.question }} *<textarea
              v-model="note.questionText"
              ref="questionEl"
              name="questionText"
              rows="4"
              required
              :readonly="voiceOn"
              maxlength="20000"
              :placeholder="t.inputQuestion"
              @focus="rememberCursor"
              @click="rememberCursor"
              @keyup="rememberCursor"
              @select="rememberCursor"
              @input="rememberCursor"
              @blur="rememberCursor"
            />
          </label>
          <div class="voice-box">
            <button
              type="button"
              class="voice-bar"
              :class="{ listening: voiceOn }"
              :aria-pressed="voiceOn"
              :aria-label="voiceOn ? t.voiceListening : t.voiceStart"
              :disabled="busy"
              @click="toggleVoice"
            >
              <span class="voice-icon">
                <Mic v-if="!voiceOn" aria-hidden="true" /><Square v-else aria-hidden="true" />
              </span>
              <strong>{{ voiceOn ? t.voiceListening : t.voiceStart }}</strong>
              <small>{{ t.voiceHint }}</small>
            </button>
            <p v-if="voiceError" class="voice-error" role="alert">{{ voiceError }}</p>
          </div>
          <FormulaPreview :value="note.questionText" />
          <label class="field"
            >{{ t.wrong
            }}<textarea
              name="wrongAnswerText"
              rows="2"
              v-model="note.wrongAnswerText"
              maxlength="20000"
              :placeholder="t.optional"
            />
          </label>
        </section>
      </fieldset>
      <fieldset :disabled="busy" class="edit-column">
        <section class="edit-block">
          <h3 class="row"><BookCheck />{{ t.fixBlock }}</h3>
          <div class="field">
            <div class="field-head">
              <label for="editor-answer">{{ t.answer }}</label>
              <button type="button" class="link ai-solve" :disabled="busy" @click="askAI">
                <Sparkles aria-hidden="true" />{{ t.aiSolve }}
              </button>
            </div>
            <textarea
              id="editor-answer"
              name="answerText"
              rows="2"
              v-model="note.answerText"
              maxlength="20000"
              :placeholder="t.enterAnswer"
            />
          </div>
          <FormulaPreview v-if="note.answerText.includes('$')" :value="note.answerText" />
          <div class="field">
            <div class="field-head">
              <label for="editor-analysis">{{ t.analysis }}</label>
              <button type="button" class="link ai-solve" :disabled="busy" @click="askAI">
                <Sparkles aria-hidden="true" />{{ t.aiSolve }}
              </button>
            </div>
            <textarea
              id="editor-analysis"
              name="analysis"
              rows="5"
              v-model="note.analysis"
              maxlength="50000"
              :placeholder="t.enterSteps"
            />
          </div>
          <label class="field"
            >{{ t.reason
            }}<textarea
              name="mistakeAnalysis"
              rows="2"
              v-model="note.mistakeAnalysis"
              maxlength="50000"
              :placeholder="t.enterReason"
            />
          </label>
        </section>
        <section class="edit-block">
          <h3 class="row"><Tags />{{ t.noteBlock }}</h3>
          <label class="field"
            >{{ t.tags }}<input name="tags" v-model="tags" :placeholder="t.tagHelp"
          /></label>
          <div v-if="points.length" class="row wrap tag-choices">
            <button
              type="button"
              v-for="tag in points"
              :key="tag"
              class="tag"
              :aria-label="t.delete + ' ' + tag"
              @click="removePoint(tag)"
            >
              {{ tag }}<X />
            </button>
          </div>
          <label class="field"
            >{{ t.notes
            }}<textarea
              name="userNotes"
              rows="2"
              v-model="note.userNotes"
              maxlength="10000"
              :placeholder="t.noteHint"
            />
          </label>
        </section>
      </fieldset>
    </form>
    <template #foot>
      <div class="foot-start">
        <button v-if="!old" type="button" class="link photo-switch" :disabled="busy" @click="toPhoto">
          <Camera aria-hidden="true" />{{ t.toPhoto }}
        </button>
        <small v-if="dirty" class="unsaved-hint">{{ t.dirtyLabel }}</small>
      </div>
      <t-button
        variant="text"
        theme="default"
        type="button"
        class="secondary"
        :disabled="busy"
        @click="dismiss"
        >{{ t.cancel }}</t-button
      >
      <t-button
        variant="text"
        theme="default"
        type="submit"
        class="primary"
        form="note-editor"
        :disabled="busy || !note.subject || !note.questionText.trim()"
      >
        <LoaderCircle v-if="busy" class="spinning" /><Check v-else />{{ busy ? t.getting : t.save }}
      </t-button>
    </template>
  </Modal>
</template>
