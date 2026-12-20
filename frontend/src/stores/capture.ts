import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { api, authorize, failure, lang, t, user } from '../state';
import type { Fields, Note } from '../model';
import { createReader, photo } from '../image';

export type CaptureItem = {
  id: number;
  name: string;
  size: number;
  image: string;
  status: 'pending' | 'reading' | 'done' | 'failed';
  progress: number;
  questionText: string;
  wrongAnswerText: string;
  error?: string;
};

export type CaptureSnapshot = {
  tab: 'photo' | 'manual';
  q: string;
  wrong: string;
  image: string;
  context: Fields & Partial<Note>;
};

type Reader = Awaited<ReturnType<typeof createReader>>;

// Every page keeps a decoded image in memory, so a folder upload needs a ceiling.
export const CAPTURE_LIMIT = 12;

export const useCaptureStore = defineStore('capture', () => {
  const items = ref<CaptureItem[]>([]);
  const activeId = ref(0);
  const adding = ref(false);
  const reading = ref(false);
  const error = ref('');
  const errorCode = ref('');
  // The fields outside the image queue (text input, remaining input, context) are kept here so
  // closing the dialog during recognition does not lose what has already been edited.
  const snapshot = ref<CaptureSnapshot | null>(null);

  const active = computed<CaptureItem | undefined>(
    () => items.value.find((item) => item.id === activeId.value) || items.value[0],
  );
  const busy = computed(() => adding.value || reading.value);
  const hasTask = computed(() => items.value.length > 0 || adding.value);
  const finished = computed(
    () => items.value.filter((item) => item.status === 'done' || item.status === 'failed').length,
  );
  const completed = computed(
    () =>
      items.value.length > 0 &&
      !busy.value &&
      items.value.every((item) => item.status === 'done' || item.status === 'failed'),
  );

  let seq = 0;
  let current: CaptureItem | undefined;
  let reader: Reader | undefined;
  let readerTask: Promise<Reader> | undefined;
  // Invalidate callbacks from a previous session after it is discarded or the account changes.
  let epoch = 0;

  function clearErrors() {
    error.value = '';
    errorCode.value = '';
  }

  function disposeReader() {
    const old = reader;
    reader = undefined;
    readerTask = undefined;
    if (old) void old.dispose();
  }

  function discard() {
    epoch++;
    items.value = [];
    activeId.value = 0;
    adding.value = false;
    reading.value = false;
    current = undefined;
    snapshot.value = null;
    clearErrors();
    disposeReader();
  }

  // A fresh dialog with no background task starts clean; a minimized one keeps its draft.
  function resetIdle() {
    if (hasTask.value || busy.value) return;
    snapshot.value = null;
    clearErrors();
    disposeReader();
  }

  function saveSnapshot(data: CaptureSnapshot) {
    snapshot.value = data;
  }

  async function getReader() {
    if (reader) return reader;
    if (!readerTask) {
      const mine = epoch;
      readerTask = createReader((ratio) => {
        if (mine === epoch && current) current.progress = ratio;
      })
        .then((created) => {
          if (mine !== epoch) {
            void created.dispose();
            throw Error('ocrFailed');
          }
          reader = created;
          return created;
        })
        .finally(() => {
          if (mine === epoch) readerTask = undefined;
        });
    }
    return readerTask;
  }

  async function readItem(item: CaptureItem) {
    const mine = epoch;
    if (activeId.value === item.id) clearErrors();
    item.status = 'reading';
    item.progress = 0;
    item.error = '';
    try {
      if (user.value?.configured) {
        const result = await api<Note>('/tutor/read', 'POST', {
          originalImageUrl: item.image,
          lang: lang.value,
        });
        if (mine !== epoch) return;
        item.questionText = result.questionText;
        item.wrongAnswerText = result.wrongAnswerText;
      } else {
        const worker = await getReader();
        if (mine !== epoch) return;
        item.questionText = await worker.read(item.image);
        if (mine !== epoch) return;
      }
      item.status = 'done';
    } catch (e) {
      if (mine !== epoch) return;
      item.status = 'failed';
      item.error = failure(e);
    }
  }

  // Recognition runs page by page so the queue always shows which page is being read.
  async function readPending() {
    if (reading.value) return;
    const mine = epoch;
    reading.value = true;
    try {
      if (!(await authorize()) || mine !== epoch) return;
      // Snapshot the ids so removing a finished page while the queue is still reading cannot
      // make the loop skip the next queued page.
      const queue = items.value
        .filter((item) => item.status !== 'done' && item.status !== 'reading')
        .map((item) => item.id);
      for (const id of queue) {
        if (mine !== epoch) return;
        const item = items.value.find((entry) => entry.id === id);
        if (!item) continue;
        if (item.status === 'done' || item.status === 'reading') continue;
        current = item;
        await readItem(item);
      }
    } finally {
      if (mine === epoch) {
        reading.value = false;
        current = undefined;
      }
    }
  }

  async function addFiles(list: FileList | File[] | null | undefined) {
    if (!list || busy.value) return;
    const files = Array.from(list).filter((file) => file.type.startsWith('image/'));
    if (!files.length) {
      error.value = t.value.imgError;
      errorCode.value = '';
      return;
    }
    const room = CAPTURE_LIMIT - items.value.length;
    if (room <= 0) {
      error.value = t.value.queueLimit;
      return;
    }
    // Keep the overflow warning visible while the accepted pages are still being decoded.
    error.value = files.length > room ? t.value.queueLimit : '';
    errorCode.value = '';
    const mine = epoch;
    adding.value = true;
    try {
      for (const file of files.slice(0, room)) {
        if (mine !== epoch) return;
        try {
          const image = await photo(file);
          if (mine !== epoch) return;
          items.value.push({
            id: ++seq,
            name: file.name,
            size: file.size,
            image,
            status: 'pending',
            progress: 0,
            questionText: '',
            wrongAnswerText: '',
          });
        } catch (e) {
          if (mine === epoch) error.value = failure(e);
        }
      }
    } finally {
      if (mine === epoch) adding.value = false;
    }
    if (mine !== epoch) return;
    if (!items.value.some((item) => item.id === activeId.value)) activeId.value = items.value[0]?.id ?? 0;
    if (items.value.length) void readPending();
  }

  function removeItem(item: CaptureItem) {
    if (busy.value) return;
    detachItem(item);
  }

  // Used when a finished page is handed to analysis: the rest of the OCR queue keeps running.
  function detachItem(item: CaptureItem) {
    const wasActive = activeId.value === item.id;
    items.value = items.value.filter((entry) => entry.id !== item.id);
    if (wasActive) activeId.value = items.value[0]?.id ?? 0;
  }

  function restoreItem(item: Pick<CaptureItem, 'name' | 'size' | 'image' | 'questionText' | 'wrongAnswerText'>) {
    const restored: CaptureItem = {
      id: ++seq,
      name: item.name,
      size: item.size,
      image: item.image,
      status: 'done',
      progress: 0,
      questionText: item.questionText,
      wrongAnswerText: item.wrongAnswerText,
    };
    items.value.push(restored);
    activeId.value = restored.id;
    return restored;
  }

  function requeue(item: CaptureItem) {
    if (busy.value) return;
    item.status = 'pending';
    item.progress = 0;
    item.questionText = '';
    item.wrongAnswerText = '';
    item.error = '';
  }

  watch(
    () => user.value?.id,
    () => discard(),
  );

  return {
    items,
    activeId,
    active,
    adding,
    reading,
    busy,
    hasTask,
    finished,
    completed,
    error,
    errorCode,
    snapshot,
    clearErrors,
    resetIdle,
    saveSnapshot,
    discard,
    readPending,
    addFiles,
    removeItem,
    detachItem,
    restoreItem,
    requeue,
  };
});
