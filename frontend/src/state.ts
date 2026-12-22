import { ask } from './confirm';
import { computed, ref, shallowRef, watch, watchEffect } from 'vue';
import type { Note, Student, Fields } from './model';
import { subjects, causes, blank } from './model';
import { learnEn } from './learn-en';
import { learnZh } from './learn-zh';

export const user = ref<Student | null>(null);
export const lang = computed(
  () => user.value?.lang || (localStorage.getItem('wengu-lang') === 'en' ? 'en' : 'zh'),
);
export const t = computed(() => (lang.value === 'zh' ? learnZh : learnEn));
export const subjectName = (s: string) => t.value.subjects[subjects.findIndex((x) => x === s)] || s;
export const causeName = (s: string) => t.value.causes[causes.findIndex((x) => x === s)] || s;
watchEffect(() => {
  document.documentElement.lang = lang.value === 'zh' ? 'zh-CN' : 'en';
  if (user.value) localStorage.setItem('wengu-lang', lang.value);
});
export const current = shallowRef<Note | null>(null);
export const chatOpen = ref(false);
// A docked conversation can change questions while a message is being typed.
// Keep unfinished input per question in memory only, scoped to this account.
export const tutorDrafts = new Map<string, string>();
// Only fetch the full note when the drawer opens. Browsing previews must not download solutions.
export const tutorId = ref('');
watch(current, (note) => {
  if (note) tutorId.value = note.id;
});
watch(
  () => user.value?.id,
  () => {
    tutorId.value = '';
    tutorDrafts.clear();
    chatOpen.value = false;
  },
);
export type DialogState = {
  type: 'edit' | 'text' | 'photo';
  seq: number;
  initial: Fields & Partial<Note>;
  /** 从任务队列重新打开时，接回仍在解析中的任务 */
  taskId?: number;
};
export const dialog = shallowRef<DialogState | null>(null);
let dialogSeq = 0;
export function open(type: DialogState['type'], initial: Partial<Note> = {}, taskId?: number) {
  chatOpen.value = false;
  // Deep-copy the payload so a form can never mutate the note it was opened from,
  // and every open starts from a fresh object instead of reusing the previous draft.
  const source = JSON.parse(JSON.stringify({ ...blank, ...initial }));
  source.knowledgePoints = Array.isArray(source.knowledgePoints) ? [...source.knowledgePoints] : [];
  dialog.value = { type, seq: ++dialogSeq, initial: source, ...(taskId == null ? {} : { taskId }) };
}
export const notice = ref('');
let timer: number | undefined;
export function notify(text: string) {
  notice.value = text;
  clearTimeout(timer);
  timer = window.setTimeout(() => (notice.value = ''), 3200);
}
export function failure(error: unknown) {
  const key = error instanceof Error ? error.message : '';
  const value = t.value[key as keyof typeof learnZh];
  return typeof value === 'string' ? value : t.value.failed;
}
export async function request(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  const response = await fetch('/api' + path, {
    method,
    signal,
    headers: { 'X-Wengu': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401 && user.value) {
      user.value = null;
      current.value = null;
      dialog.value = null;
      location.hash = '/login';
    }
    throw Error(data?.code || 'failed');
  }
  return response;
}
export async function api<T = void>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await request(path, method, body, signal);
  return response.json().catch(() => null);
}
// The API replaces the entire profile. Always merge with the most recent saved version.
let updates = Promise.resolve();
export function profile(patch: Partial<Student>) {
  const id = user.value?.id;
  const request = updates.then(async () => {
    if (!id || user.value?.id !== id) throw Error('loginFailed');
    const saved = await api<Student>('/me', 'PUT', { ...user.value, ...patch });
    if (user.value?.id === id) user.value = saved;
  });
  updates = request.catch(() => {});
  return request;
}
export async function authorize() {
  if (!user.value?.configured || user.value.aiConsent) return true;
  if (!(await ask(t.value.consentAsk, t.value.shell.allow))) return false;
  await profile({ aiConsent: true });
  return true;
}
export function localDate(time = Date.now()) {
  return new Date(time + 8 * 3600000).toISOString().slice(0, 10);
}
