<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clapperboard,
  Clock3,
  Eye,
  Lightbulb,
  MessagesSquare,
  NotebookPen,
  Pencil,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Tags,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-vue-next';
import { useRoute } from 'vue-router';
import { t, chatOpen, dialog, open, subjectName, causeName, localDate } from '../state';
import { confirmation } from '../confirm';
import { useCovers } from '../stores/covers';
import { noteTitle } from '../notebookScope';
import { useNoteSequence } from '../useNoteSequence';
import { useUnsaved } from '../useUnsaved';
import type { Note } from '../model';
import Content from '../Content.vue';
import SolutionSteps from './SolutionSteps.vue';

const props = defineProps<{ note: Note; busy: boolean }>();
defineEmits<{ back: []; mark: []; remove: []; practice: []; svg: [] }>();
const covers = useCovers();
const { backLabel, position, total, move, moving } = useNoteSequence(() => props.note);
const mastered = computed(() => props.note.masteryLevel === 2);
const locked = computed(() => moving.value || props.busy);
const expanded = ref(true);
const viewer = ref<HTMLDialogElement>();
const writing = ref(useRoute().query.retry === '1');
const attempt = ref('');
const compared = ref(false);
const input = ref<HTMLTextAreaElement>();
const compare = ref<HTMLElement>();
const allowClose = useUnsaved(
  () => writing.value && !!attempt.value.trim(),
  () => false,
  () => t.value.leave,
);

async function retry() {
  writing.value = true;
  compared.value = false;
  expanded.value = true;
  await nextTick();
  input.value?.focus();
}
async function reveal(showAttempt: boolean) {
  if (!showAttempt && !(await allowClose())) return;
  if (!showAttempt) attempt.value = '';
  compared.value = showAttempt;
  writing.value = false;
  await nextTick();
  compare.value?.focus({ preventScroll: true });
  compare.value?.scrollIntoView({ block: 'nearest' });
}

function key(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    locked.value ||
    dialog.value ||
    confirmation.value ||
    document.querySelector('dialog[open]')
  )
    return;
  if (
    event.target instanceof HTMLElement &&
    (event.target.isContentEditable ||
      event.target.closest('input, textarea, select, #chat, .rail, [role="menu"]'))
  )
    return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  if (window.getSelection()?.toString()) return;
  if (position.value) {
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  }
}
onMounted(() => {
  window.addEventListener('keydown', key);
  if (writing.value) input.value?.focus({ preventScroll: true });
});
onBeforeUnmount(() => window.removeEventListener('keydown', key));
</script>

<template>
  <div class="saved-sheet" :style="{ '--cover': covers.tone(note.subject) }">
    <nav class="detail-tools line" :aria-label="t.detail">
      <button
        class="link back"
        :aria-label="t.back"
        :title="backLabel"
        :disabled="locked"
        @click="$emit('back')"
      >
        <ArrowLeft />{{ backLabel }}
      </button>
      <div v-if="position" class="question-position row">
        <button
          :aria-label="t.previousNote"
          :title="t.previousNote + ' (←)'"
          aria-keyshortcuts="ArrowLeft"
          :disabled="locked || position === 1"
          @click="move(-1)"
        >
          <ChevronLeft />
        </button>
        <small aria-live="polite"
          ><b>{{ String(position).padStart(2, '0') }}</b> / {{ String(total).padStart(2, '0') }}</small
        >
        <button
          :aria-label="t.nextNote"
          :title="t.nextNote + ' (→)'"
          aria-keyshortcuts="ArrowRight"
          :disabled="locked || position >= total"
          @click="move(1)"
        >
          <ChevronRight />
        </button>
      </div>
    </nav>
    <article class="panel question-sheet">
      <header class="line wrap">
        <div class="row wrap">
          <span class="sheet-subject">{{ subjectName(note.subject) }}</span>
          <small v-if="writing || compared">{{ t.redo }}</small>
          <small v-if="note.createdAt">{{ t.practice.date }} · {{ localDate(note.createdAt) }}</small>
          <small v-if="note.reviewCount">{{ t.practice.times }} · {{ note.reviewCount }}</small>
          <small v-if="note.lastReviewedAt"
            >{{ t.practice.previous }} · {{ localDate(note.lastReviewedAt) }}</small
          >
        </div>
        <span class="row sheet-status" :class="{ mastered }" role="status">
          <CircleCheck v-if="mastered" /><Clock3 v-else />
          {{ mastered ? t.mastered : note.masteryLevel === 1 ? t.practice.grades[1] : t.review }}
        </span>
      </header>
      <div class="sheet-prompt">
        <div class="sheet-text">
          <h2 v-if="noteTitle(note)">{{ noteTitle(note) }}</h2>
          <Content class="task-question" :value="note.questionText" />
        </div>
        <button
          v-if="note.originalImageUrl"
          class="sheet-photo"
          :aria-label="t.photoView"
          @click="viewer?.showModal()"
        >
          <img v-if="!writing" :src="note.originalImageUrl" :alt="t.original" />
          <span class="row"><ZoomIn />{{ writing ? t.practice.picture : t.photoView }}</span>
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
      </div>
      <label class="field answer-field" v-if="writing">
        {{ t.practice.attempt }}
        <textarea ref="input" v-model="attempt" rows="6" maxlength="2000" :placeholder="t.practice.prompt" />
      </label>
      <section v-else class="sheet-blocks" ref="compare" tabindex="-1" :aria-label="t.corrections">
        <div class="sheet-block wide my-response" v-if="compared && attempt.trim()">
          <h3 class="row"><Pencil />{{ t.practice.attempt }}</h3>
          <Content :value="attempt" />
        </div>
        <div class="sheet-block sheet-wrong">
          <h3 class="row"><CircleX />{{ t.wrong }}</h3>
          <Content v-if="note.wrongAnswerText" :value="note.wrongAnswerText" />
          <small v-else>{{ t.missing }}</small>
        </div>
        <div class="sheet-block sheet-reason">
          <div class="line wrap">
            <h3 class="row"><ScanSearch />{{ t.diagnosis }}</h3>
            <small v-if="note.errorType && note.errorType !== '待确认'">{{
              causeName(note.errorType)
            }}</small>
          </div>
          <Content v-if="note.mistakeAnalysis" :value="note.mistakeAnalysis" />
          <small v-else>{{ t.missing }}</small>
        </div>
        <div class="sheet-block wide row wrap sheet-tags">
          <h3 class="row"><Tags />{{ t.tags }}</h3>
          <div class="row wrap" v-if="note.knowledgePoints.length">
            <span v-for="point in note.knowledgePoints" :key="point">{{ point }}</span>
          </div>
          <small v-else>{{ t.missing }}</small>
        </div>
        <div class="sheet-block wide sheet-method">
          <h3>
            <button
              class="row"
              :aria-expanded="expanded"
              aria-controls="note-steps"
              @click="expanded = !expanded"
            >
              <Lightbulb />{{ t.strategy }}<ChevronDown />
            </button>
          </h3>
          <div id="note-steps" :inert="!expanded" class="sheet-fold" :class="{ expanded }">
            <div><SolutionSteps :value="note.analysis" /></div>
          </div>
        </div>
        <div class="sheet-block wide sheet-answer">
          <h3 class="row"><CircleCheck />{{ t.answer }}</h3>
          <Content v-if="note.answerText" :value="note.answerText" />
          <small v-else>{{ t.missing }}</small>
        </div>
        <div class="sheet-block wide my-response" v-if="note.userNotes">
          <h3 class="row"><NotebookPen />{{ t.notes }}</h3>
          <Content :value="note.userNotes" />
        </div>
      </section>
    </article>
    <footer class="sheet-actions row wrap">
      <template v-if="writing">
        <button class="secondary" @click="reveal(false)">{{ t.readNote }}</button>
        <button class="primary push" @click="reveal(true)"><Eye />{{ t.compare }}</button>
      </template>
      <template v-else>
        <button class="secondary edit-note" :disabled="locked" @click="open('edit', note)">
          <Pencil />{{ t.edit }}
        </button>
        <button
          class="delete-note"
          :title="t.delete"
          :aria-label="t.delete"
          :disabled="locked"
          @click="$emit('remove')"
        >
          <Trash2 />
        </button>
        <button class="ask-tutor" @click="chatOpen = true"><MessagesSquare />{{ t.ask }}</button>
        <button class="secondary practice-entry push" :disabled="locked" @click="$emit('practice')">
          <Sparkles />{{ t.practiceMore }}
        </button>
        <button class="secondary svg-entry" :disabled="locked" @click="$emit('svg')">
          <Clapperboard />{{ t.svgExplain }}
        </button>
        <button class="secondary redo-note" :disabled="locked" @click="retry">
          <RotateCcw />{{ t.redo }}
        </button>
        <button
          class="primary mastery-button"
          :class="{ marked: mastered }"
          :disabled="locked"
          @click="$emit('mark')"
        >
          <CircleCheck :key="note.masteryLevel" />{{ mastered ? t.undoMark : t.mark }}
        </button>
      </template>
    </footer>
  </div>
</template>
<style src="../styles/sheet.css"></style>
