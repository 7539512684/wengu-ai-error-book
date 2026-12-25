<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowRight, CheckCircle2, Eye, LoaderCircle, RotateCcw, Save, Sparkles, XCircle } from 'lucide-vue-next';
import Modal from '../Modal.vue';
import Content from '../Content.vue';
import SolutionSteps from './SolutionSteps.vue';
import type { Note } from '../model';
import { api, authorize, current, failure, lang, notify, t } from '../state';

type Difficulty = 'easy' | 'medium' | 'hard' | 'harder';

type PracticeQuestion = {
  difficulty: Difficulty;
  questionText: string;
  answerText: string;
  analysis: string;
  knowledgePoints: string[];
};

type PracticeResult = { correct: boolean; reason: string };

type RawQuestion = {
  difficulty?: unknown;
  questionText?: unknown;
  answerText?: unknown;
  analysis?: unknown;
  knowledgePoints?: unknown;
};

type SimilarResponse = { question?: RawQuestion | null } | null;

type GradeResponse = { correct?: unknown; reason?: unknown } | null;

const props = defineProps<{ note: Note }>();
const emit = defineEmits<{ close: [] }>();
const router = useRouter();

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'harder'];

const difficulty = ref<Difficulty>('medium');
const question = ref<PracticeQuestion | null>(null);
const userAnswer = ref('');
const result = ref<PracticeResult | null>(null);
const savedId = ref('');
const generating = ref(false);
const grading = ref(false);
const saving = ref(false);
const error = ref('');

const difficultyLabels = computed<Record<Difficulty, string>>(() => ({
  easy: t.value.practiceEasy,
  medium: t.value.practiceMedium,
  hard: t.value.practiceHard,
  harder: t.value.practiceHarder,
}));

const questionText = computed(() => question.value?.questionText ?? '');
const answerText = computed(() => question.value?.answerText ?? '');
const analysisText = computed(() => question.value?.analysis ?? '');
const questionPoints = computed(() => question.value?.knowledgePoints ?? []);
const questionLevel = computed(() => {
  const asked = question.value;
  return asked ? difficultyLabels.value[asked.difficulty] : '';
});
const resultCorrect = computed(() => result.value?.correct === true);
const resultReason = computed(() => result.value?.reason ?? '');
const hasReason = computed(() => resultReason.value.trim().length > 0);
const hasAnalysis = computed(() => analysisText.value.trim().length > 0);

let disposed = false;
let authorizing = false;
let generatingCtrl: AbortController | null = null;
let gradingCtrl: AbortController | null = null;
let savingCtrl: AbortController | null = null;
// The note created by POST /api/notes; only written into `current` right before navigating to it.
let savedNote: Note | null = null;

function isAbort(cause: unknown, signal: AbortSignal) {
  return signal.aborted || (cause instanceof Error && cause.name === 'AbortError');
}

function requestLang(): 'zh' | 'en' {
  return lang.value === 'en' ? 'en' : 'zh';
}

function resetAttempt() {
  userAnswer.value = '';
  result.value = null;
  savedId.value = '';
  savedNote = null;
}

function normalizeQuestion(raw: RawQuestion | null | undefined, fallback: Difficulty): PracticeQuestion | null {
  if (!raw || typeof raw.questionText !== 'string' || !raw.questionText.trim()) return null;
  const asked = raw.difficulty;
  const level: Difficulty =
    asked === 'easy' || asked === 'medium' || asked === 'hard' || asked === 'harder' ? asked : fallback;
  const notes = Array.isArray(raw.knowledgePoints)
    ? raw.knowledgePoints.filter((point): point is string => typeof point === 'string' && point.trim().length > 0)
    : [];
  return {
    difficulty: level,
    questionText: raw.questionText,
    answerText: typeof raw.answerText === 'string' ? raw.answerText : '',
    analysis: typeof raw.analysis === 'string' ? raw.analysis : '',
    knowledgePoints: notes,
  };
}

// Shared consent gate for the two AI calls: a declined consent simply cancels the request silently.
async function consent(): Promise<boolean> {
  if (authorizing) return false;
  authorizing = true;
  try {
    const allowed = await authorize();
    return allowed && !disposed;
  } catch (cause) {
    if (!disposed) error.value = failure(cause);
    return false;
  } finally {
    authorizing = false;
  }
}

async function generate() {
  if (generating.value || grading.value || saving.value || authorizing) return;
  error.value = '';
  const requested = difficulty.value;
  if (!(await consent())) return;
  generating.value = true;
  const ctrl = new AbortController();
  generatingCtrl = ctrl;
  try {
    const data = await api<SimilarResponse>(
      '/tutor/' + encodeURIComponent(props.note.id) + '/similar',
      'POST',
      { difficulty: requested, lang: requestLang() },
      ctrl.signal,
    );
    if (disposed || ctrl.signal.aborted) return;
    const next = normalizeQuestion(data?.question, requested);
    if (!next) {
      // Keep the previous question, if any, so the user can retry.
      error.value = t.value.failed;
      return;
    }
    question.value = next;
    resetAttempt();
  } catch (cause) {
    if (!disposed && !isAbort(cause, ctrl.signal)) error.value = failure(cause);
  } finally {
    if (generatingCtrl === ctrl) {
      generatingCtrl = null;
      generating.value = false;
    }
  }
}

async function submit() {
  const asked = question.value;
  if (!asked || result.value || generating.value || grading.value || saving.value || authorizing) return;
  error.value = '';
  const answer = userAnswer.value.trim();
  if (!answer) {
    error.value = t.value.practiceEmptyAnswer;
    return;
  }
  if (!(await consent())) return;
  grading.value = true;
  const ctrl = new AbortController();
  gradingCtrl = ctrl;
  try {
    const data = await api<GradeResponse>(
      '/tutor/' + encodeURIComponent(props.note.id) + '/grade',
      'POST',
      {
        questionText: asked.questionText,
        answerText: asked.answerText,
        analysis: asked.analysis,
        userAnswer: answer,
        difficulty: asked.difficulty,
        lang: requestLang(),
      },
      ctrl.signal,
    );
    if (disposed || ctrl.signal.aborted) return;
    if (!data || typeof data.correct !== 'boolean') {
      error.value = t.value.failed;
      return;
    }
    result.value = { correct: data.correct, reason: typeof data.reason === 'string' ? data.reason : '' };
  } catch (cause) {
    if (!disposed && !isAbort(cause, ctrl.signal)) error.value = failure(cause);
  } finally {
    if (gradingCtrl === ctrl) {
      gradingCtrl = null;
      grading.value = false;
    }
  }
}

async function save() {
  const asked = question.value;
  const graded = result.value;
  if (!asked || !graded || generating.value || grading.value || saving.value || savedId.value) return;
  error.value = '';
  const wrong = !graded.correct;
  const fallbackPoints = Array.isArray(props.note.knowledgePoints)
    ? props.note.knowledgePoints.filter((point) => typeof point === 'string' && point.trim().length > 0)
    : [];
  const payload = {
    subject: props.note.subject || '',
    questionText: asked.questionText,
    answerText: asked.answerText,
    analysis: asked.analysis,
    wrongAnswerText: wrong ? userAnswer.value.trim() : '',
    mistakeAnalysis: wrong ? graded.reason : '',
    errorType: props.note.errorType || '',
    knowledgePoints: asked.knowledgePoints.length ? [...asked.knowledgePoints] : [...fallbackPoints],
    source: 'AI举一反三',
    userNotes: '',
    originalImageUrl: '',
  };
  saving.value = true;
  const ctrl = new AbortController();
  savingCtrl = ctrl;
  try {
    const created = await api<Note>('/notes', 'POST', payload, ctrl.signal);
    if (disposed || ctrl.signal.aborted) return;
    if (!created || typeof created.id !== 'string' || !created.id) {
      error.value = t.value.failed;
      return;
    }
    savedNote = created;
    savedId.value = created.id;
    notify(t.value.practiceSaved);
  } catch (cause) {
    if (!disposed && !isAbort(cause, ctrl.signal)) error.value = failure(cause);
  } finally {
    if (savingCtrl === ctrl) {
      savingCtrl = null;
      saving.value = false;
    }
  }
}

async function continuePractice() {
  if (generating.value || grading.value || saving.value || authorizing) return;
  resetAttempt();
  error.value = '';
  await generate();
}

async function viewSaved() {
  const id = savedId.value;
  if (!id || saving.value) return;
  error.value = '';
  try {
    await router.push('/notes/' + id);
  } catch (cause) {
    error.value = failure(cause);
    return;
  }
  // Hand the freshly created note to the detail view immediately, so it never flashes the old note
  // while GET /api/notes/:id is still in flight.
  if (savedNote) current.value = savedNote;
  emit('close');
}

function chooseDifficulty(level: Difficulty) {
  if (generating.value || grading.value || saving.value) return;
  difficulty.value = level;
}

function close() {
  if (saving.value) return;
  generatingCtrl?.abort();
  gradingCtrl?.abort();
  emit('close');
}

onBeforeUnmount(() => {
  disposed = true;
  generatingCtrl?.abort();
  gradingCtrl?.abort();
  savingCtrl?.abort();
});
</script>

<template>
  <Modal class="practice-dialog" :title="t.practiceMore" :error="error" :busy="saving" @close="close">
    <section class="practice-levels" :aria-label="t.practiceDifficulty">
      <span class="practice-levels-label" aria-hidden="true">{{ t.practiceDifficulty }}</span>
      <div class="practice-difficulties" role="group" :aria-label="t.practiceDifficulty">
        <button
          v-for="level in DIFFICULTIES"
          :key="level"
          type="button"
          class="practice-difficulty"
          :class="{ selected: difficulty === level }"
          :aria-pressed="difficulty === level ? 'true' : 'false'"
          :disabled="generating || grading || saving"
          @click="chooseDifficulty(level)"
        >
          {{ difficultyLabels[level] }}
        </button>
      </div>
    </section>

    <div v-if="generating" class="practice-loading" role="status" aria-live="polite">
      <LoaderCircle class="practice-spinner" aria-hidden="true" />
      <span>{{ t.practiceGenerating }}</span>
    </div>

    <template v-else-if="question">
      <section class="practice-question">
        <div class="practice-question-head">
          <span class="practice-question-title">{{ t.practiceQuestion }}</span>
          <span v-if="questionLevel" class="practice-badge">{{ questionLevel }}</span>
        </div>
        <div v-if="questionPoints.length" class="practice-tags">
          <span v-for="(point, index) in questionPoints" :key="index" class="practice-tag">{{ point }}</span>
        </div>
        <Content :value="questionText" />
      </section>

      <div class="practice-answer">
        <label class="practice-answer-label" for="practice-answer-input">{{ t.practiceYourAnswer }}</label>
        <textarea
          id="practice-answer-input"
          v-model="userAnswer"
          class="practice-answer-input"
          rows="5"
          :placeholder="t.practiceAnswerPlaceholder"
          :disabled="grading || saving || !!result"
          :readonly="!!result"
          @input="error = ''"
        ></textarea>
      </div>

      <div v-if="result" class="practice-result" :class="resultCorrect ? 'correct' : 'wrong'" role="status">
        <div class="practice-result-head">
          <CheckCircle2 v-if="resultCorrect" aria-hidden="true" />
          <XCircle v-else aria-hidden="true" />
          <strong class="practice-result-title">{{ resultCorrect ? t.practiceCorrect : t.practiceWrong }}</strong>
        </div>
        <div v-if="hasReason" class="practice-reason">
          <Content :value="resultReason" />
        </div>
        <div class="practice-review">
          <h3 class="practice-review-title">{{ t.practiceReviewHint }}</h3>
          <div class="practice-review-block">
            <span class="practice-review-label">{{ t.answer }}</span>
            <Content :value="answerText" />
          </div>
          <div class="practice-review-block">
            <span class="practice-review-label">{{ t.analysis }}</span>
            <SolutionSteps v-if="hasAnalysis" :value="analysisText" />
            <Content v-else :value="analysisText" />
          </div>
        </div>
      </div>
    </template>

    <div v-else class="practice-empty">
      <p class="practice-intro">{{ t.practiceIntro }}</p>
      <p class="practice-save-hint">{{ t.practiceSaveHint }}</p>
    </div>

    <template #foot>
      <div v-if="result" class="practice-foot-note">
        <span v-if="savedId" class="practice-saved">
          <CheckCircle2 aria-hidden="true" />
          {{ t.practiceSaved }}
        </span>
        <span class="practice-save-hint">{{ t.practiceSaveHint }}</span>
      </div>

      <button type="button" class="secondary practice-close" :disabled="saving" @click="close">
        {{ t.close }}
      </button>

      <template v-if="result">
        <button
          type="button"
          class="secondary practice-again"
          :disabled="saving || generating || grading"
          @click="continuePractice"
        >
          <Sparkles aria-hidden="true" />
          {{ t.practiceContinue }}
        </button>
        <button v-if="savedId" type="button" class="primary practice-view" :disabled="saving" @click="viewSaved">
          <Eye aria-hidden="true" />
          {{ t.practiceView }}
        </button>
        <button v-else type="button" class="primary practice-save" :disabled="saving" @click="save">
          <LoaderCircle v-if="saving" class="practice-spinner" aria-hidden="true" />
          <Save v-else aria-hidden="true" />
          {{ saving ? t.practiceSaving : t.practiceSave }}
        </button>
      </template>

      <template v-else-if="question">
        <button
          type="button"
          class="secondary practice-generate practice-regenerate"
          :disabled="generating || grading || saving"
          @click="generate"
        >
          <RotateCcw aria-hidden="true" />
          {{ t.practiceRegenerate }}
        </button>
        <button
          type="button"
          class="primary practice-submit"
          :disabled="generating || grading || saving"
          @click="submit"
        >
          <LoaderCircle v-if="grading" class="practice-spinner" aria-hidden="true" />
          <ArrowRight v-else aria-hidden="true" />
          {{ grading ? t.practiceGrading : t.practiceSubmit }}
        </button>
      </template>

      <template v-else>
        <button
          type="button"
          class="primary practice-generate"
          :disabled="generating || grading || saving"
          @click="generate"
        >
          <Sparkles aria-hidden="true" />
          {{ t.practiceGenerate }}
        </button>
      </template>
    </template>
  </Modal>
</template>

<style src="../styles/practice.css"></style>
