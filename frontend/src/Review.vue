<script setup lang="ts">
import { useLayoutStore } from './stores/layout';
import { ask } from './confirm';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import {
  ArrowLeft,
  BookOpen,
  CheckCheck,
  CircleCheck,
  Eye,
  Lightbulb,
  LoaderCircle,
  RotateCcw,
  ChevronRight,
  PencilLine,
  Image,
  Target,
  RefreshCw,
} from 'lucide-vue-next';
import { t, lang, api, failure, localDate, subjectName, tutorId } from './state';
import { Tag as TTag } from 'tdesign-vue-next/es/tag';
import type { Round } from './model';
import { useCovers } from './stores/covers';
import { useUnsaved } from './useUnsaved';
import Content from './Content.vue';
import StartReview from './components/StartReview.vue';
import SolutionSteps from './components/SolutionSteps.vue';
import SubjectIcon from './components/SubjectIcon.vue';
import FormulaPreview from './components/FormulaPreview.vue';
import TutorAvatar from './components/TutorAvatar.vue';

const route = useRoute();
const layout = useLayoutStore();
const covers = useCovers();
const source = String(route.query.from || '');
const back = source === '/' || /^\/(stats|notebooks)(\?|$)/.test(source) ? source : '/stats';
const stats = back.startsWith('/stats') ? back : '/stats';
const path = '/reviews/' + encodeURIComponent(String(route.params.round));
const c = computed(() => t.value.practice);
const round = ref<Round>(),
  answer = ref(''),
  visible = ref(false),
  error = ref(''),
  loading = ref(false),
  saving = ref(false);
const question = computed(() => round.value?.current);
const finished = computed(() => round.value?.items.filter((i) => i.rating != null).length || 0);
const ctrl = new AbortController(),
  panel = ref<HTMLElement>(),
  comparison = ref<HTMLElement>();
const replay = ref(false);
useUnsaved(
  () => !!answer.value.trim(),
  () => saving.value,
  () => c.value.leave,
);
onBeforeUnmount(() => ctrl.abort());
async function show(next: Round) {
  if (ctrl.signal.aborted) return;
  round.value = next;
  tutorId.value = next.current?.id || '';
  answer.value = '';
  visible.value = false;
  replay.value = false;
  await nextTick();
  window.scrollTo({ top: 0 });
  panel.value?.focus({ preventScroll: true });
}
async function load() {
  if (loading.value || saving.value) return;
  if (answer.value.trim() && !(await ask(c.value.leave, t.value.shell.leave, true))) return;
  loading.value = true;
  error.value = '';
  try {
    const result = await api<Round>(path, 'GET', undefined, ctrl.signal);
    layout.revision++;
    await show(result);
  } catch (e) {
    error.value = e instanceof Error && e.message === 'missing' ? c.value.notFound : failure(e);
  } finally {
    loading.value = false;
  }
}
onMounted(load);
async function reveal() {
  visible.value = true;
  await nextTick();
  comparison.value?.focus({ preventScroll: true });
  comparison.value?.scrollIntoView({ block: 'nearest' });
}
async function grade(rating: number) {
  const n = question.value;
  if (!n || !visible.value || loading.value || saving.value || replay.value) return;
  saving.value = true;
  error.value = '';
  try {
    const result = await api<Round>(
      path + '/grade',
      'POST',
      { noteId: n.id, version: n.version, answerText: answer.value, rating },
      ctrl.signal,
    );
    await show(result);
  } catch (e) {
    replay.value = e instanceof Error && ['stale', 'missing'].includes(e.message);
    error.value = e instanceof Error && e.message === 'missing' ? c.value.notFound : failure(e);
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <div class="practice-page" ref="panel" tabindex="-1">
    <div class="line wrap practice-head">
      <RouterLink :to="back" class="link"><ArrowLeft />{{ back === '/' ? t.today : t.back }}</RouterLink>
      <span v-if="round" class="row small muted" aria-live="polite"
        >{{ c.completed }} <b>{{ finished }} / {{ round.items.length }}</b></span
      >
    </div>
    <div v-if="error && !round" role="alert" class="panel empty stack">
      <span>{{ error }}</span><button class="link" @click="load"><RefreshCw />{{ t.retry }}</button>
    </div>
    <div v-else-if="!round" class="page-skeleton" role="status" :aria-label="t.loading">
      <i v-for="n in 5" :key="n"></i>
    </div>
    <template v-else-if="question">
      <div
        class="practice-progress"
        role="progressbar"
        :aria-label="c.progress"
        :aria-valuenow="finished"
        :aria-valuemax="round.items.length"
        aria-valuemin="0"
      >
        <i
          v-for="item in round.items"
          :key="item.noteId"
          :class="{ done: item.rating != null, current: item.noteId === question.id }"
        ></i>
      </div>
      <div class="exercise" :class="{ revealed: visible }" :key="question.id">
        <section class="panel practice-card practice-task">
          <div class="line wrap">
            <h2 class="row">
              <span class="title-icon"><BookOpen /></span
              >{{ lang === 'zh' ? '第 ' + (finished + 1) + ' 题' : 'Question ' + (finished + 1) }}
            </h2>
            <t-tag class="tag" :title="false" :style="{ backgroundColor: covers.accent(question.subject) + '22' }"
              ><SubjectIcon :subject="question.subject" />{{ subjectName(question.subject) }}</t-tag
            >
          </div>
          <Content :value="question.questionText" class="practice-question" />
          <details class="review-image" v-if="question.originalImageUrl">
            <summary><Image />{{ c.picture }}</summary>
            <img :src="question.originalImageUrl" :alt="t.original" />
          </details>
          <div v-if="visible" class="my-attempt">
            <h3 class="row"><PencilLine />{{ c.attempt }}</h3>
            <Content :value="answer.trim() || c.onPaper" />
          </div>
          <template v-else>
            <label class="field" for="practice-answer"
              ><span class="row"><PencilLine />{{ c.attempt }}</span>
              <textarea
                v-model="answer"
                rows="5"
                id="practice-answer"
                :placeholder="c.prompt"
                maxlength="20000"
              />
            </label>
            <FormulaPreview :value="answer" />
          </template>
          <div class="line wrap practice-bottom">
            <span class="row wrap">
              <small>{{ c.times }} · {{ question.reviewCount || 0 }}</small>
              <small v-if="question.lastReviewedAt"
                >{{ c.previous }} · {{ localDate(question.lastReviewedAt) }}</small
              >
            </span>
            <button v-if="!visible" class="primary" @click="reveal"><Eye />{{ c.reveal }}</button>
          </div>
        </section>
        <section v-if="visible" ref="comparison" tabindex="-1" class="panel practice-card comparison">
          <h2 class="row"><TutorAvatar />{{ c.comparison }}</h2>
          <div class="answer-box">
            <h3 class="row"><CircleCheck />{{ t.answer }}</h3>
            <Content :value="question.answerText || t.missing" />
          </div>
          <section v-if="question.analysis" class="solution-method">
            <h3>{{ t.solutionSteps }}</h3>
            <SolutionSteps :value="question.analysis" />
          </section>
          <p v-if="!question.answerText && !question.analysis" class="muted">{{ c.noSolution }}</p>
          <section v-if="question.mistakeAnalysis" class="reason-box">
            <h3 class="row"><Lightbulb />{{ t.reason }}</h3>
            <Content :value="question.mistakeAnalysis" />
          </section>
          <div class="row wrap" v-if="question.knowledgePoints.length">
            <t-tag class="tag" :title="false" v-for="point in question.knowledgePoints" :key="point">{{ point }}</t-tag>
          </div>
        </section>
        <section class="panel self-rating wide" v-if="visible" :aria-busy="saving">
          <div>
            <h3>{{ c.assess }}</h3>
            <small>{{ c.saveHint }}</small>
          </div>
          <div class="grade-actions">
            <button
              v-for="(label, i) in c.grades"
              :key="i"
              :class="'grade-' + i"
              :disabled="loading || saving || replay"
              @click="grade(i)"
            >
              <component :is="[RotateCcw, Target, CheckCheck][i]" />{{ label }}
            </button>
          </div>
          <div v-if="loading || saving" class="row muted" role="status">
            <LoaderCircle class="spinning" />{{ saving ? t.getting : t.loading }}
          </div>
          <div v-if="error" class="row wrap danger" role="alert">
            {{ error }}<button v-if="replay" class="link" @click="load">{{ c.refresh }}</button>
          </div>
        </section>
      </div>
    </template>
    <template v-else>
      <section class="panel review-report practice-card">
        <div class="row report-title">
          <TutorAvatar />
          <div>
            <h2>{{ c.result }}</h2>
            <small>{{ c.saved }}</small>
          </div>
        </div>
        <div class="result-cards">
          <div>
            <small>{{ c.count }}</small><strong>{{ finished }}</strong>
          </div>
          <div v-for="(label, i) in c.grades" :key="i" :class="'grade-' + i">
            <small>{{ label }}</small><strong>{{
              round.items.filter((item) => item.rating === i).length
            }}</strong>
          </div>
        </div>
        <div class="line wrap report-next">
          <StartReview
            v-if="round.items.some((i) => i.rating !== 2)"
            class="primary"
            :filters="{ retry: round.id }"
            :return-to="back"
            >{{ c.retry }}</StartReview
          >
          <span v-else class="row success-text"><CheckCheck />{{ c.cleared }}</span>
          <RouterLink :to="stats" class="link">{{ c.back }}<ChevronRight /></RouterLink>
        </div>
      </section>
      <section class="panel practice-card result-questions">
        <h2>{{ c.results }}</h2>
        <RouterLink
          v-for="(item, index) in round.items"
          :key="item.noteId"
          :to="{ name: 'detail', params: { id: item.noteId }, query: { from: route.fullPath } }"
          class="review-row"
        >
          <b>{{ index + 1 }}</b>
          <div>
            <Content :value="item.title" />
            <Content class="small muted" :value="item.attempt || c.onPaper" />
          </div>
          <t-tag class="tag" :title="false" :class="'grade-' + item.rating">{{
            c.grades[item.rating ?? 0]
          }}</t-tag>
          <ChevronRight />
        </RouterLink>
      </section>
    </template>
  </div>
</template>
