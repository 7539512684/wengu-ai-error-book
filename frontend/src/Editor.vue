<script setup lang="ts">
import { ask } from './confirm';
import { computed, ref, reactive, nextTick, watch } from 'vue';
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
const note = reactive({ ...initial });
const layout = useLayoutStore();
const options = computed(() => [
  ...new Set(
    [...subjects, ...(layout.overview?.subjects.map((b) => b.name) ?? []), initial.subject].filter(Boolean),
  ),
]);
const savedFolders = ref<string[]>([]);
const addingFolder = ref(false),
  newFolder = ref('');
const folderChoices = computed(() => [
  ...new Set([...savedFolders.value, ...(note.folder ? [note.folder] : [])]),
]);
watch(
  () => note.subject,
  async (subject, _, cleanup) => {
    savedFolders.value = [];
    addingFolder.value = false;
    newFolder.value = '';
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
      if (!controller.signal.aborted)
        savedFolders.value = (data.folders || []).map((f) => f.name).filter(Boolean);
    } catch {
      /* A saved folder remains selectable if loading the other choices fails. */
    }
  },
  { immediate: true },
);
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
    (addingFolder.value && !!newFolder.value.trim()) ||
    tags.value !== original.knowledgePoints.join('、') ||
    fields.some((key) => note[key] !== original[key]),
);
const busy = ref(false),
  error = ref(''),
  picker = ref<HTMLInputElement>(),
  questionBox = ref<HTMLTextAreaElement>();
const hasPrefill = !!(initial.questionText || initial.originalImageUrl || initial.wrongAnswerText);
const allowClose = useUnsaved(
  () => dirty.value || (!initial.id && hasPrefill),
  () => busy.value,
);
// Dictation lands at the caret so a long question can be completed without retyping the start.
const speech = useSpeech(
  () => lang.value,
  (text) => {
    const box = questionBox.value;
    const value = note.questionText;
    if (!box) {
      note.questionText = value + text;
      return;
    }
    const start = box.selectionStart ?? value.length,
      end = box.selectionEnd ?? value.length;
    note.questionText = value.slice(0, start) + text + value.slice(end);
    void nextTick(() => {
      const caret = start + text.length;
      box.setSelectionRange(caret, caret);
      box.focus();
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
async function dismiss() {
  if (await allowClose()) dialog.value = null;
}
async function reset(restore: boolean) {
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
async function save() {
  if (busy.value || !note.subject || !note.questionText.trim()) return;
  busy.value = true;
  error.value = '';
  try {
    if (points.value.length > 50 || points.value.some((v) => v.length > 200)) throw Error('tooLong');
    if (
      addingFolder.value &&
      (!newFolder.value.trim() ||
        newFolder.value.trim() === '未分类' ||
        folderChoices.value.includes(newFolder.value.trim()))
    ) {
      error.value = lang.value === 'zh' ? '请填写新的分类名称。' : 'Enter a new folder name.';
      return;
    }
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
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    class="study-modal editor-modal"
    :title="old ? t.edit : t.add"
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
      </div>
    </div>
    <form id="note-editor" @submit.prevent="save">
      <fieldset :disabled="busy" class="edit-column">
        <section class="edit-block">
          <h3 class="row"><Bookmark />{{ t.general }}</h3>
          <div class="edit-pair">
            <label class="field"
              >{{ t.subject }} *
              <select required v-model="note.subject" name="subject" @change="note.folder = null">
                <option value="">{{ t.choose }}</option>
                <option v-for="s in options" :key="s" :value="s">
                  {{ subjectName(s) }}
                </option>
              </select>
            </label>
            <label class="field"
              >{{ t.category }}
              <select v-model="note.errorType" name="cause">
                <option v-for="c in causes" :key="c" :value="c">
                  {{ causeName(c) }}
                </option>
              </select>
            </label>
          </div>
          <label class="field"
            >{{ t.folders }}
            <input
              v-if="addingFolder"
              v-model="newFolder"
              name="newFolder"
              maxlength="40"
              required
              :placeholder="lang === 'zh' ? '保存错题时创建分类' : 'Create folder on save'"
            />
            <select v-else name="folder" v-model="note.folder" :disabled="!note.subject">
              <option :value="null">
                {{ lang === 'zh' ? '跟随第一个知识点' : 'Use the first knowledge point' }}
              </option>
              <option v-for="f in folderChoices" :key="f" :value="f">
                {{ f }}
              </option>
              <option value="">{{ t.unfiled }}</option>
            </select>
          </label>
          <button
            v-if="note.subject"
            type="button"
            class="link studio-new-folder"
            @click="addingFolder = !addingFolder"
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
              ref="questionBox"
              v-model="note.questionText"
              name="questionText"
              rows="4"
              required
              maxlength="20000"
              :placeholder="t.inputQuestion"
            />
          </label>
          <FormulaPreview :value="note.questionText" />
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
          <label class="field"
            >{{ t.answer
            }}<textarea
              name="answerText"
              rows="2"
              v-model="note.answerText"
              maxlength="20000"
              :placeholder="t.enterAnswer"
            />
          </label>
          <FormulaPreview v-if="note.answerText.includes('$')" :value="note.answerText" />
          <label class="field"
            >{{ t.analysis
            }}<textarea
              name="analysis"
              rows="5"
              v-model="note.analysis"
              maxlength="50000"
              :placeholder="t.enterSteps"
            />
          </label>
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
      <small v-if="dirty" class="unsaved-hint">{{ t.dirtyLabel }}</small>
      <button class="link foot-clear" :disabled="busy" @click="reset(false)"><Eraser />{{ t.clear }}</button>
      <button class="secondary" :disabled="busy" @click="dismiss">
        {{ t.cancel }}
      </button>
      <button
        class="primary"
        form="note-editor"
        :disabled="busy || !note.subject || !note.questionText.trim()"
      >
        <LoaderCircle v-if="busy" class="spinning" /><Check v-else />{{ busy ? t.getting : t.save }}
      </button>
    </template>
  </Modal>
</template>
