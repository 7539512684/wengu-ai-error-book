<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { CircleAlert, ListTodo, LoaderCircle, ScanLine, Sparkles } from 'lucide-vue-next';
import { current, open, t } from '../state';
import { useCaptureStore } from '../stores/capture';
import { useSolveStore, type SolveTask } from '../stores/solve';

const capture = useCaptureStore();
const solve = useSolveStore();
const route = useRoute();
const router = useRouter();
const panelOpen = ref(false);
const wrap = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();

const hasTasks = computed(() => capture.hasTask || solve.tasks.length > 0);
const captureStatus = computed(() => {
  if (capture.adding) return t.value.imageWait;
  if (capture.reading) return `${t.value.queueReading} · ${capture.finished}/${capture.items.length}`;
  if (capture.completed) return t.value.queueDone;
  return t.value.queueWaiting;
});

function title(task: SolveTask) {
  const text = task.questionText.replace(/\s+/g, ' ').trim();
  return text || t.value.taskSolve;
}
function solveStatus(task: SolveTask) {
  if (task.status === 'running') return t.value.taskSolveRunning;
  if (task.status === 'done') return t.value.taskSolveDone;
  return t.value.taskSolveFailed;
}
function toggle() {
  panelOpen.value = !panelOpen.value;
}
function resume() {
  panelOpen.value = false;
  open('photo', capture.snapshot?.context ?? {});
}
function openResult(task: SolveTask) {
  if (!task.result) return;
  panelOpen.value = false;
  const result = task.result;
  solve.remove(task.id);
  current.value = result;
  void router.push('/notes/' + result.id);
}
// 解析中的任务点击后重新打开智能解析的等待界面，完成后自动进入结果页。
function openTask(task: SolveTask) {
  panelOpen.value = false;
  open(task.kind === 'manual' ? 'text' : 'photo', task.context, task.id);
}
// 失败的解析任务回到智能解析，把原图、题干和错误一起带回，方便直接重试。
function retrySolve(task: SolveTask) {
  panelOpen.value = false;
  if (task.kind === 'manual') {
    solve.remove(task.id);
    open('text', {
      ...task.context,
      questionText: task.questionText,
      wrongAnswerText: task.wrongAnswerText,
      originalImageUrl: task.image,
    });
    return;
  }
  if (!capture.hasTask) capture.resetIdle();
  capture.restoreItem({
    name: task.name,
    size: task.size,
    image: task.image,
    questionText: task.questionText,
    wrongAnswerText: task.wrongAnswerText,
  });
  const previous = capture.snapshot;
  capture.saveSnapshot({
    tab: 'photo',
    q: previous?.q ?? '',
    wrong: previous?.wrong ?? '',
    image: previous?.image ?? '',
    context: JSON.parse(JSON.stringify(task.context)),
  });
  capture.error = task.error || '';
  capture.errorCode = task.errorCode || '';
  solve.remove(task.id);
  open('photo', JSON.parse(JSON.stringify(task.context)));
}
function outside(e: PointerEvent) {
  if (panelOpen.value && e.target instanceof Node && !wrap.value?.contains(e.target)) panelOpen.value = false;
}
function escape(e: KeyboardEvent) {
  if (e.key === 'Escape' && panelOpen.value) {
    e.preventDefault();
    panelOpen.value = false;
    trigger.value?.focus();
  }
}
watch(
  () => route.fullPath,
  () => {
    panelOpen.value = false;
  },
);
onMounted(() => {
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', escape);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', escape);
});
</script>
<template>
  <div ref="wrap" class="task-queue">
    <button
      ref="trigger"
      type="button"
      class="task-trigger"
      aria-controls="task-queue-panel"
      :aria-expanded="panelOpen"
      :aria-label="t.taskQueue"
      :title="t.taskQueue"
      @click="toggle"
    >
      <ListTodo aria-hidden="true" /><span>{{ t.taskQueue }}</span
      ><i v-if="hasTasks" class="task-dot" aria-hidden="true"></i>
    </button>
    <Transition name="add-pop">
      <div v-if="panelOpen" id="task-queue-panel" class="task-panel" role="region" :aria-label="t.taskQueue">
        <h3>{{ t.taskQueue }}</h3>
        <div v-if="hasTasks" class="task-list">
          <button v-if="capture.hasTask" type="button" class="task-row" @click="resume">
            <span class="task-icon" :class="{ busy: capture.busy }" aria-hidden="true">
              <LoaderCircle v-if="capture.busy" class="spinning" /><ScanLine v-else />
            </span>
            <span class="task-copy">
              <b>{{ t.modeImage }}</b>
              <small>{{ captureStatus }}</small>
            </span>
          </button>
          <button
            v-for="task in solve.tasks"
            :key="task.id"
            type="button"
            class="task-row"
            :class="'is-' + task.status"
            :title="task.questionText"
            @click="
              task.status === 'running'
                ? openTask(task)
                : task.status === 'done'
                  ? openResult(task)
                  : retrySolve(task)
            "
          >
            <span class="task-icon" aria-hidden="true">
              <LoaderCircle v-if="task.status === 'running'" class="spinning" />
              <Sparkles v-else-if="task.status === 'done'" /><CircleAlert v-else />
            </span>
            <span class="task-copy">
              <b>{{ title(task) }}</b>
              <small>{{ solveStatus(task) }}</small>
            </span>
          </button>
        </div>
        <p v-else class="task-empty">{{ t.taskQueueEmpty }}</p>
      </div>
    </Transition>
  </div>
</template>
