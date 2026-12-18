<script setup lang="ts">
import { ask } from './confirm';
import { ref, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowLeft,
  BookPlus,
  CircleCheck,
  MessagesSquare,
  Pencil,
  Trash2,
  Tags,
  Lightbulb,
  ZoomIn,
  FileText,
  ListOrdered,
  NotebookPen,
  CalendarDays,
  X,
} from 'lucide-vue-next';
import {
  api,
  t,
  current as note,
  causeName,
  subjectName,
  open,
  failure,
  notify,
  chatOpen,
  tutorId,
  localDate,
} from './state';
import type { Note } from './model';
import { useCovers } from './stores/covers';
import SavedSheet from './components/SavedSheet.vue';
import SolutionSteps from './components/SolutionSteps.vue';
import SubjectIcon from './components/SubjectIcon.vue';
import TutorAvatar from './components/TutorAvatar.vue';
import Content from './Content.vue';
const viewer = ref<HTMLDialogElement>();
const covers = useCovers();
const route = useRoute(),
  router = useRouter();
const id = String(route.params.id),
  error = ref(''),
  busy = ref(false);
const ctrl = new AbortController();
async function load() {
  error.value = '';
  try {
    const value = await api<Note>('/notes/' + id, 'GET', undefined, ctrl.signal);
    if (!ctrl.signal.aborted) note.value = value;
  } catch (e) {
    if (!ctrl.signal.aborted) error.value = failure(e);
  }
}
onMounted(load);
onUnmounted(() => ctrl.abort());
function back() {
  const from = String(route.query.from || '/');
  router.push(from.startsWith('/notebooks') || from.startsWith('/review/') ? from : '/');
}
async function change(remove = false) {
  const n = note.value;
  if (
    !n ||
    busy.value ||
    (remove &&
      !(await ask(n.draft ? t.value.discardConfirm : t.value.reallyDelete, t.value.shell.delete, true)))
  )
    return;
  busy.value = true;
  try {
    if (remove) {
      await api('/notes/' + id + '?version=' + n.version, 'DELETE');
      if (ctrl.signal.aborted) return;
      if (tutorId.value === id) tutorId.value = '';
      back();
    } else {
      const updated = await api<Note>('/notes/' + id, 'PATCH', {
        version: n.version,
        masteryLevel: n.masteryLevel === 2 ? 0 : 2,
      });
      if (!ctrl.signal.aborted) note.value = updated;
    }
  } catch (e) {
    notify(failure(e));
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <SavedSheet
    v-if="note && !note.draft"
    :note="note"
    :busy="busy"
    @back="back"
    @mark="change()"
    @remove="change(true)"
  />
  <template v-else>
    <div class="line detail-tools">
      <div class="row">
        <button class="link back" @click="back"><ArrowLeft />{{ t.back }}</button>
        <span v-if="note" class="tag gray">{{ t.pending }}</span>
      </div>
      <button v-if="note?.draft" class="secondary" @click="open('text', note)">
        <Pencil />{{ t.change }}
      </button>
    </div>
    <div v-if="error" class="panel stack padded">
      <p role="alert">{{ error }}</p>
      <button class="link" @click="load">{{ t.retry }}</button>
    </div>
    <div v-else-if="!note" class="page-skeleton" role="status" :aria-label="t.loading">
      <i v-for="n in 5" :key="n"></i>
    </div>
    <div v-else class="work" :style="{ '--subject': covers.accent(note.subject) }">
      <section class="panel task-card">
        <div class="line wrap">
          <h2 class="row">
            <span class="title-icon"><FileText /></span>{{ t.original }}
          </h2>
          <span class="tag subject-badge"
            ><SubjectIcon :subject="note.subject" />{{ subjectName(note.subject) }}</span
          >
        </div>
        <button
          v-if="note.originalImageUrl"
          class="image-stage enlarge"
          :aria-label="t.photoView"
          @click="viewer?.showModal()"
        >
          <img :src="note.originalImageUrl" :alt="t.original" /><span><ZoomIn /></span>
        </button>
        <dialog
          v-if="note.originalImageUrl"
          ref="viewer"
          class="original-viewer"
          :aria-label="t.original"
          @click.self="viewer?.close()"
        >
          <button class="iconbtn" :aria-label="t.close" @click="viewer?.close()"><X /></button>
          <img :src="note.originalImageUrl" :alt="t.original" />
        </dialog>
        <Content class="task-question" :value="note.questionText" />
        <div v-if="note.wrongAnswerText" class="attempt-box">
          <h3>{{ t.wrong }}</h3>
          <Content :value="note.wrongAnswerText" />
        </div>
        <section class="knowledge-area" v-if="note.knowledgePoints.length">
          <h3 class="row"><Tags />{{ t.tags }}</h3>
          <div class="row wrap">
            <span class="tag" v-for="tag in note.knowledgePoints" :key="tag">{{ tag }}</span>
          </div>
        </section>
        <section v-if="note.userNotes" class="knowledge-area">
          <h3 class="row"><NotebookPen />{{ t.notes }}</h3>
          <Content :value="note.userNotes" />
        </section>
        <div v-if="note.source" class="task-source">{{ t.source }} · {{ note.source }}</div>
        <div v-if="note.reviewCount" class="row wrap review-history">
          <small>{{ t.practice.times }} · {{ note.reviewCount }}</small>
          <small v-if="note.lastReviewedAt"
            >{{ t.practice.previous }} · {{ localDate(note.lastReviewedAt) }}</small
          >
        </div>
        <footer class="line task-footer">
          <small class="row"><CalendarDays />{{ localDate(note.createdAt) }}</small>
          <button class="link danger" :disabled="busy" @click="change(true)">
            <Trash2 />{{ t.discard }}
          </button>
        </footer>
      </section>
      <section class="panel solution-panel">
        <div class="solution-head line">
          <div class="row">
            <TutorAvatar />
            <h2>{{ note.local ? t.local : t.ai }}</h2>
          </div>
        </div>
        <div class="solution-inner">
          <div class="answer-box">
            <h3 class="row"><CircleCheck />{{ t.answer }}</h3>
            <Content :value="note.answerText || t.missing" />
          </div>
          <section class="solution-method">
            <h3 class="row"><ListOrdered />{{ t.solutionSteps }}</h3>
            <SolutionSteps :value="note.analysis" />
          </section>
          <section class="reason-box">
            <div class="line wrap">
              <h3 class="row"><Lightbulb />{{ t.reason }}</h3>
              <span class="tag review">{{ causeName(note.errorType) }}</span>
            </div>
            <Content
              :value="note.mistakeAnalysis || (note.wrongAnswerText ? t.wrongUnclear : t.checkWrong)"
            />
          </section>
          <small class="review-hint">{{ t.check }}</small>
        </div>
        <div class="solution-actions">
          <button class="secondary" @click="chatOpen = true"><MessagesSquare />{{ t.ask }}</button>
          <button class="primary" :disabled="busy" @click="open('edit', note)">
            <BookPlus />{{ t.entry }}
          </button>
        </div>
      </section>
    </div>
  </template>
</template>
