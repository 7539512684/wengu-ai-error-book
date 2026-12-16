<script setup lang="ts">
import { ask } from './confirm';
import { ref, watch, nextTick, onMounted, onBeforeUnmount, computed } from 'vue';
import {
  BookOpen,
  Check,
  Pencil,
  Send,
  X,
  SkipForward,
  MessageCircleQuestion,
  ChevronRight,
  ScanSearch,
  Lightbulb,
  Repeat2,
  BookPlus,
  CircleCheck,
} from 'lucide-vue-next';
import { t, lang, current, tutorId, authorize, api, chatOpen, user, open, failure, notify } from './state';
import type { Message, Note, Suggestion } from './model';
import Content from './Content.vue';
import TutorAvatar from './components/TutorAvatar.vue';
import { useUnsaved } from './useUnsaved';
type Key = keyof Suggestion;
const keys: Key[] = ['analysis', 'answerText', 'mistakeAnalysis'];
const titles = { analysis: 'analysis', answerText: 'answer', mistakeAnalysis: 'reason' } as const;
const prompts = [
  ['another', Repeat2],
  ['whyStep', Lightbulb],
  ['diagnose', ScanSearch],
  ['similar', BookPlus],
  ['verify', CircleCheck],
] as const;
const panel = ref<HTMLDialogElement>(),
  box = ref<HTMLElement>(),
  input = ref<HTMLTextAreaElement>();
const note = ref(current.value);
const target = note.value?.id || tutorId.value;
const history = ref<Message[]>([]),
  selected = ref<Record<number, Key[]>>({});
const text = ref(''),
  error = ref(''),
  typing = ref(''),
  revealing = ref(false),
  sending = ref(''),
  adopting = ref(false),
  loading = ref(false);
const busy = computed(() => !!sending.value || loading.value || adopting.value);
const ctrl = new AbortController();
const canClose = useUnsaved(
  () => !!text.value.trim(),
  () => adopting.value,
  () => t.value.unsent,
);
let frame = 0;
async function close() {
  if (await canClose()) chatOpen.value = false;
}
function show(messages: Message[]) {
  history.value = messages;
  selected.value = Object.fromEntries(messages.map((m, i) => [i, keys.filter((k) => !!m.suggestion?.[k])]));
}
async function load() {
  if (!target) return;
  loading.value = true;
  error.value = '';
  try {
    if (!note.value)
      note.value = await api<Note>('/notes/' + encodeURIComponent(target), 'GET', undefined, ctrl.signal);
    show(
      await api<Message[]>(
        '/notes/' + encodeURIComponent(target) + '/messages',
        'GET',
        undefined,
        ctrl.signal,
      ),
    );
  } catch (e) {
    if (!ctrl.signal.aborted) {
      if (e instanceof Error && e.message === 'missing' && !current.value) {
        tutorId.value = '';
        note.value = null;
      } else error.value = failure(e);
    }
  } finally {
    loading.value = false;
  }
}
onMounted(async () => {
  panel.value?.showModal();
  await load();
  if (window.matchMedia('(min-width:761px)').matches) input.value?.focus();
});
onBeforeUnmount(() => {
  ctrl.abort();
  cancelAnimationFrame(frame);
  panel.value?.close();
});
async function bottom() {
  await nextTick();
  if (box.value) box.value.scrollTop = box.value.scrollHeight;
}
watch([busy, history], bottom);
function finish() {
  cancelAnimationFrame(frame);
  revealing.value = false;
  typing.value = '';
  void bottom();
}
function reveal(value: string) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  revealing.value = true;
  const letters = Array.from(value);
  const started = performance.now(),
    duration = Math.min(3800, letters.length * 29);
  function next(now: number) {
    if (now - started >= duration) {
      finish();
      return;
    }
    const atBottom = box.value && box.value.scrollHeight - box.value.clientHeight - box.value.scrollTop < 65;
    typing.value = letters.slice(0, Math.ceil(((now - started) * letters.length) / duration)).join('');
    if (atBottom) void bottom();
    frame = requestAnimationFrame(next);
  }
  frame = requestAnimationFrame(next);
}
async function send(message: string, quick = false) {
  const n = note.value;
  if (!n || busy.value || !message.trim()) return;
  if (revealing.value) finish();
  error.value = '';
  sending.value = message.trim();
  try {
    if (!(await authorize()) || ctrl.signal.aborted) return;
    const answer = await api<Message>(
      '/tutor/' + n.id + '/chat',
      'POST',
      { version: n.version, message: sending.value, lang: lang.value },
      ctrl.signal,
    );
    if (ctrl.signal.aborted || note.value?.id !== n.id) return;
    show([...history.value, { role: 'user', content: sending.value }, answer]);
    if (!quick) text.value = '';
    reveal(answer.content);
  } catch (e) {
    if (!ctrl.signal.aborted) error.value = failure(e);
  } finally {
    sending.value = '';
    await nextTick();
    if (!quick) input.value?.focus();
  }
}
function enter(e: KeyboardEvent) {
  if (e.isComposing || e.shiftKey || e.keyCode === 229) return;
  e.preventDefault();
  void send(text.value);
}
async function adopt(index: number) {
  const n = note.value,
    m = history.value[index],
    suggestion = m?.suggestion;
  if (!n || !suggestion || busy.value || m.baseVersion !== n.version || !selected.value[index]?.length)
    return;
  if (!(await canClose())) return;
  const patch = Object.fromEntries(selected.value[index].map((key) => [key, suggestion[key]]));
  if (!n.draft) {
    open('edit', { ...n, ...patch });
    return;
  }
  adopting.value = true;
  error.value = '';
  try {
    const result = await api<Note>('/notes/' + n.id, 'PATCH', { version: n.version, ...patch });
    if (note.value?.id === n.id) {
      note.value = result;
      if (current.value?.id === result.id) current.value = result;
      chatOpen.value = false;
      notify(t.value.adopted);
    }
  } catch (e) {
    error.value = failure(e);
  } finally {
    adopting.value = false;
  }
}
</script>
<template>
  <dialog id="chat" ref="panel" :aria-label="t.tutor" @cancel.prevent="close" @click.self="close">
    <div class="chat-drawer">
      <header class="line chat-title">
        <div class="row">
          <TutorAvatar />
          <div>
            <h2>{{ t.assistant }}</h2>
            <small class="row"><i></i>{{ user?.configured ? t.doubao : t.local }}</small>
          </div>
        </div>
        <button :aria-label="t.close" class="iconbtn" :disabled="adopting" @click="close"><X /></button>
      </header>
      <div v-if="note" class="chat-context row">
        <BookOpen /><span>{{ note.questionText }}</span>
      </div>
      <div id="history" ref="box" role="log" aria-live="polite">
        <div class="bubble hello-bubble">
          {{ loading && !note ? t.loading : !note ? t.chooseQ : user?.configured ? t.greeting : t.localChat }}
        </div>
        <div class="start-chat stack" v-if="!note">
          <div v-if="error" role="alert" class="line mini-hint danger">
            {{ error }}<button class="link" @click="load">{{ t.retry }}</button>
          </div>
          <button class="secondary" @click="open('text')"><Pencil />{{ t.text }}<ChevronRight /></button>
          <RouterLink class="secondary" to="/notebooks"><BookOpen />{{ t.book }}<ChevronRight /></RouterLink>
        </div>
        <template v-else>
          <small v-if="loading" role="status">{{ t.loading }}</small>
          <div v-for="(m, i) in history" :key="i" class="bubble" :class="{ me: m.role === 'user' }">
            <template v-if="revealing && i === history.length - 1">
              <div class="typing-copy">{{ typing }}</div>
              <button class="link finish" @click="finish"><SkipForward />{{ t.finishReply }}</button>
            </template>
            <template v-else>
              <Content :value="m.content" />
              <div class="suggestion" v-if="m.suggestion">
                <strong class="row"><MessageCircleQuestion />{{ t.suggestion }}</strong>
                <template v-for="key in keys" :key="key">
                  <section v-if="m.suggestion[key]" class="patch-choice">
                    <label class="row">
                      <input
                        type="checkbox"
                        v-if="m.baseVersion === note.version"
                        :value="key"
                        v-model="selected[i]"
                      />
                      {{ t[titles[key]] }}
                    </label>
                    <Content :value="m.suggestion[key] || ''" />
                  </section>
                </template>
                <template v-if="m.baseVersion === note.version">
                  <small v-if="!note.draft">{{ t.savedSuggest }}</small>
                  <button class="primary" :disabled="busy || !selected[i]?.length" @click="adopt(i)">
                    <Check />{{ note.draft ? t.adopt : t.accept }}
                  </button>
                </template>
                <small v-else>{{ t.oldSuggestion }}</small>
              </div>
            </template>
          </div>
          <template v-if="sending"
            ><div class="bubble me typing-copy">{{ sending }}</div>
            <div class="bubble thinking row" role="status">
              {{ t.thinking }}<span><i></i><i></i><i></i></span></div
          ></template>
        </template>
      </div>
      <div v-if="note" class="chat-compose">
        <div v-if="error" role="alert" class="line mini-hint danger">
          {{ error }}<button class="link" @click="load">{{ t.retry }}</button>
        </div>
        <div class="chat-prompts">
          <button
            v-for="[key, icon] in prompts"
            :key="key"
            class="prompt"
            :disabled="busy"
            @click="send(t[key], true)"
          >
            <component :is="icon" />{{ t[key] }}
          </button>
        </div>
        <form class="chat-input" @submit.prevent="send(text)">
          <textarea
            ref="input"
            v-model="text"
            rows="2"
            maxlength="4000"
            :placeholder="t.askHint"
            :aria-label="t.nextAsk"
            @keydown.enter="enter"
            :disabled="busy"
          ></textarea>
          <button class="primary" :aria-label="t.send" :title="t.send" :disabled="!text.trim() || busy">
            <Send />
          </button>
        </form>
        <small>{{ t.sendHint }}</small>
      </div>
    </div>
  </dialog>
</template>
