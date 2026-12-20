import { computed, reactive, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { api, failure, lang, user } from '../state';
import type { Fields, Note } from '../model';

export type SolveTask = {
  id: number;
  owner: number;
  foreground: boolean;
  status: 'running' | 'done' | 'failed';
  questionText: string;
  wrongAnswerText: string;
  image: string;
  name: string;
  size: number;
  context: Fields & Partial<Note>;
  result?: Note;
  error?: string;
  errorCode?: string;
};

type SolveInput = Pick<
  SolveTask,
  'owner' | 'questionText' | 'wrongAnswerText' | 'image' | 'name' | 'size' | 'context'
> & { foreground?: boolean };

export const useSolveStore = defineStore('solve', () => {
  const tasks = ref<SolveTask[]>([]);
  let seq = 0;
  let epoch = 0;

  const running = computed(() => tasks.value.filter((task) => task.status === 'running').length);

  async function run(task: SolveTask) {
    const mine = epoch;
    try {
      const result = await api<Note>('/tutor/solve', 'POST', {
        ...(task.context.subject
          ? { subject: task.context.subject, folder: task.context.folder }
          : {}),
        questionText: task.questionText,
        wrongAnswerText: task.wrongAnswerText,
        originalImageUrl: task.image,
        lang: lang.value,
      });
      if (mine !== epoch) return;
      task.result = result;
      task.status = 'done';
    } catch (e) {
      if (mine !== epoch) return;
      task.error = failure(e);
      task.errorCode = e instanceof Error ? e.message : '';
      task.status = 'failed';
    }
  }

  function start(input: SolveInput) {
    const task = reactive<SolveTask>({
      id: ++seq,
      status: 'running',
      foreground: input.foreground ?? true,
      questionText: input.questionText,
      wrongAnswerText: input.wrongAnswerText,
      image: input.image,
      name: input.name,
      size: input.size,
      context: input.context,
      owner: input.owner,
    });
    tasks.value.push(task);
    void run(task);
    return task;
  }

  function remove(id: number) {
    tasks.value = tasks.value.filter((task) => task.id !== id);
  }

  // A closed dialog no longer owns its task: it keeps running, but will not auto-open the result.
  function background(owner: number) {
    for (const task of tasks.value) {
      if (task.owner === owner) task.foreground = false;
    }
  }

  watch(
    () => user.value?.id,
    () => {
      epoch++;
      tasks.value = [];
    },
  );

  return { tasks, running, start, remove, background };
});
