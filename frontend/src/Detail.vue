<script setup lang="ts">
import { ask } from './confirm';
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowLeft,
  BookPlus,
  CalendarDays,
  CircleCheck,
  Clock3,
  Lightbulb,
  MessagesSquare,
  NotebookPen,
  Pencil,
  Tags,
  Trash2,
  X,
  ZoomIn,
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
import PracticeDialog from './components/PracticeDialog.vue';
import SvgAnimation from './components/SvgAnimation.vue';
import SolutionSteps from './components/SolutionSteps.vue';
import SubjectIcon from './components/SubjectIcon.vue';
import XiaowenImage from './components/XiaowenImage.vue';
import Content from './Content.vue';
const viewer = ref<HTMLDialogElement>();
const covers = useCovers();
const route = useRoute(),
  router = useRouter();
const id = String(route.params.id),
  error = ref(''),
  busy = ref(false);
const practiceOpen = ref(false),
  svgOpen = ref(false);
const ctrl = new AbortController();
// 只有真实返回的错因信息才展示原因区，不用空内容推测学生的错误。
const hasCauseType = computed(() => {
  const n = note.value;
  return !!n && !!n.errorType && n.errorType !== '待确认';
});
const hasReason = computed(() => {
  const n = note.value;
  if (!n) return false;
  return !!n.mistakeAnalysis?.trim() || (!!n.wrongAnswerText?.trim() && hasCauseType.value);
});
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
    @practice="practiceOpen = true"
    @svg="svgOpen = true"
  />
  <div v-else class="result-page" :style="{ '--subject': covers.accent(note?.subject || '') }">
    <div class="line result-tools">
      <button class="link back" @click="back"><ArrowLeft />{{ t.back }}</button>
      <div v-if="note" class="result-tool-right">
        <span class="result-status" :class="{ saved: !note.draft }" role="status">
          <Clock3 v-if="note.draft" aria-hidden="true" />{{ note.draft ? t.pending : t.statusSaved }}
        </span>
        <button v-if="note.draft" type="button" class="result-edit" :disabled="busy" @click="open('text', note)">
          <Pencil aria-hidden="true" />{{ t.change }}
        </button>
      </div>
    </div>

    <div v-if="error" class="result-state" role="alert">
      <p>{{ error }}</p>
      <div class="line wrap">
        <button type="button" class="result-edit" @click="load">{{ t.retry }}</button>
        <button type="button" class="link back" @click="back"><ArrowLeft />{{ t.back }}</button>
      </div>
    </div>
    <div v-else-if="!note" class="page-skeleton" role="status" :aria-label="t.loading">
      <i v-for="n in 5" :key="n"></i>
    </div>
    <div v-else class="result-grid">
      <!-- 左侧：原题学习笔记 -->
      <section class="panel result-card source-card">
        <header class="result-card-head">
          <h2>{{ t.original }}</h2>
          <span class="result-subject">
            <SubjectIcon :subject="note.subject" />{{ subjectName(note.subject) }}
          </span>
        </header>

        <button
          v-if="note.originalImageUrl"
          type="button"
          class="result-photo"
          :aria-label="t.photoView"
          @click="viewer?.showModal()"
        >
          <img :src="note.originalImageUrl" :alt="t.original" />
          <span class="photo-zoom"><ZoomIn aria-hidden="true" />{{ t.photoView }}</span>
        </button>
        <dialog
          v-if="note.originalImageUrl"
          ref="viewer"
          class="original-viewer result-viewer"
          :aria-label="t.original"
          @click.self="viewer?.close()"
        >
          <button type="button" class="iconbtn" :aria-label="t.close" @click="viewer?.close()"><X /></button>
          <img :src="note.originalImageUrl" :alt="t.original" />
        </dialog>

        <Content class="task-question result-question" :value="note.questionText" />

        <div v-if="note.wrongAnswerText" class="result-wrong">
          <h3>{{ t.myAnswer }}</h3>
          <Content :value="note.wrongAnswerText" />
        </div>

        <section v-if="note.knowledgePoints.length" class="result-tags">
          <h3><Tags aria-hidden="true" />{{ t.tags }}</h3>
          <div class="result-tag-list">
            <span v-for="tag in note.knowledgePoints" :key="tag" class="result-tag">{{ tag }}</span>
          </div>
        </section>

        <section v-if="note.userNotes" class="result-notes">
          <h3><NotebookPen aria-hidden="true" />{{ t.notes }}</h3>
          <Content :value="note.userNotes" />
        </section>

        <div class="result-meta">
          <span v-if="note.createdAt"><CalendarDays aria-hidden="true" />{{ localDate(note.createdAt) }}</span>
          <span v-if="note.reviewCount">{{ t.practice.times }} · {{ note.reviewCount }}</span>
        </div>
        <footer class="result-source-foot">
          <button type="button" class="delete-draft" :disabled="busy" @click="change(true)">
            <Trash2 aria-hidden="true" />{{ t.discard }}
          </button>
        </footer>
      </section>

      <!-- 右侧：解析结果 -->
      <section class="panel result-card solution-card solution-panel">
        <header class="result-card-head result-solution-head">
          <div class="result-brand">
            <XiaowenImage name="correcting" :height="40" decorative />
            <div>
              <h2>{{ note.local ? t.localResult : t.aiResult }}</h2>
              <small>{{ note.local ? t.localResultNote : t.aiResultNote }}</small>
            </div>
          </div>
        </header>

        <div class="result-solution">
          <section class="result-correct answer-box">
            <h3><CircleCheck aria-hidden="true" />{{ t.answer }}</h3>
            <Content :value="note.answerText || t.missing" />
          </section>

          <section v-if="hasReason" class="result-reason">
            <div class="result-reason-head">
              <h3><Lightbulb aria-hidden="true" />{{ t.whyWrong }}</h3>
              <span v-if="hasCauseType" class="result-cause">{{ causeName(note.errorType) }}</span>
            </div>
            <Content v-if="note.mistakeAnalysis" :value="note.mistakeAnalysis" />
          </section>

          <section class="result-steps">
            <h3>{{ t.solutionProcess }}</h3>
            <SolutionSteps :value="note.analysis" />
          </section>
        </div>

        <footer class="result-actions">
          <button type="button" class="result-ask" @click="chatOpen = true">
            <MessagesSquare aria-hidden="true" />{{ t.tutor }}
          </button>
          <button type="button" class="result-save" :disabled="busy" @click="open('edit', note)">
            <BookPlus aria-hidden="true" />{{ t.saveToBook }}
          </button>
        </footer>
      </section>
    </div>
  </div>
  <PracticeDialog
    v-if="practiceOpen && note && !note.draft"
    :note="note"
    @close="practiceOpen = false"
  />
  <SvgAnimation v-if="svgOpen && note && !note.draft" :note="note" @close="svgOpen = false" />
</template>
