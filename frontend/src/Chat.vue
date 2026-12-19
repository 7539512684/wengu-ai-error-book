<script setup lang="ts">
import { confirmation } from './confirm';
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
import {
  t,
  lang,
  current,
  tutorId,
  tutorDrafts,
  authorize,
  api,
  chatOpen,
  user,
  open,
  failure,
  notify,
  editorAi,
} from './state';
import { askTutor, createReplyPlayer } from './tutorReply';
import { useSmallScreen } from './useNotes';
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
const compact = useSmallScreen(960);
const panel = ref<HTMLElement>(),
  box = ref<HTMLElement>(),
  input = ref<HTMLTextAreaElement>();
const note = ref(current.value);
const target = note.value?.id || tutorId.value;
const fromEditor = () => (editorAi.value?.draftId === target ? editorAi.value : null);
const bridgeMode = computed(() => !!fromEditor());
const history = ref<Message[]>([]),
  selected = ref<Record<number, Key[]>>({});
const owner = user.value?.id;
const text = ref(tutorDrafts.get(target) || ''),
  error = ref(''),
  received = ref(false),
  sending = ref(''),
  adopting = ref(false),
  loading = ref(false);
const busy = computed(() => !!sending.value || loading.value || adopting.value);
const ctrl = new AbortController();
const player = createReplyPlayer(ctrl.signal);
const typing = player.visible;
watch(current, (value) => {
  if (value?.id === target) note.value = value;
});
const canClose = useUnsaved(
  () => !!text.value.trim(),
  () => adopting.value,
  () => t.value.unsent,
);
let discarded = false;
async function close() {
  if (!(await canClose()) || ctrl.signal.aborted) return;
  discarded = true;
  const bridge = fromEditor();
  if (bridge) {
    editorAi.value = null;
    current.value = bridge.prevCurrent;
    tutorId.value = bridge.prevTutorId;
    void removeDraft(bridge.draftId, note.value?.version ?? bridge.draftVersion);
    open('edit', bridge.snapshot);
    return;
  }
  chatOpen.value = false;
  await nextTick();
  document.querySelector<HTMLButtonElement>('.tutor-button')?.focus({ preventScroll: true });
}
function escape(event: KeyboardEvent) {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    event.isComposing ||
    compact.value ||
    confirmation.value ||
    document.querySelector('dialog[open], .rail-flyout:not(.rail-pop-leave-active)')
  )
    return;
  event.preventDefault();
  void close();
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
watch(
  panel,
  (el) => {
    if (el instanceof HTMLDialogElement && !el.open) el.showModal();
  },
  { flush: 'post' },
);
onMounted(async () => {
  document.addEventListener('keydown', escape, { signal: ctrl.signal });
  await load();
  if (!ctrl.signal.aborted && bridgeMode.value && !history.value.length)
    void send(t.value.aiSolveAsk);
  if (!compact.value && !ctrl.signal.aborted && document.activeElement === document.body)
    input.value?.focus({ preventScroll: true });
});
function removeDraft(id: string, version: number) {
  void api('/notes/' + encodeURIComponent(id) + '?version=' + version, 'DELETE').catch(() => {});
}
onBeforeUnmount(() => {
  if (target && owner === user.value?.id) {
    if (!discarded && text.value.trim()) tutorDrafts.set(target, text.value);
    else tutorDrafts.delete(target);
  }
  ctrl.abort();
  if (panel.value instanceof HTMLDialogElement) panel.value.close();
});
async function bottom() {
  await nextTick();
  if (box.value) box.value.scrollTop = box.value.scrollHeight;
}
watch([typing, history, received], () => {
  const el = box.value;
  if (!el || el.scrollHeight - el.clientHeight - el.scrollTop < 65) void bottom();
});
async function send(message: string, quick = false) {
  const n = note.value;
  if (!n || busy.value || !message.trim()) return;
  error.value = '';
  const submitted = message.trim();
  sending.value = submitted;
  void bottom();
  try {
    if (!(await authorize()) || ctrl.signal.aborted) return;
    const answer = await askTutor(
      n.id,
      { version: n.version, message: submitted, lang: lang.value },
      ctrl.signal,
      player.append,
    );
    if (ctrl.signal.aborted || note.value?.id !== n.id) return;
    received.value = true;
    if (!quick) text.value = '';
    await player.finish(answer.content);
    if (!ctrl.signal.aborted) show([...history.value, { role: 'user', content: submitted }, answer]);
  } catch (e) {
    if (!ctrl.signal.aborted) error.value = failure(e);
  } finally {
    player.reset();
    received.value = false;
    sending.value = '';
    await nextTick();
    if (!quick && document.activeElement === document.body) input.value?.focus({ preventScroll: true });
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
  const bridge = fromEditor();
  if (bridge) {
    discarded = true;
    editorAi.value = null;
    current.value = bridge.prevCurrent;
    tutorId.value = bridge.prevTutorId;
    removeDraft(bridge.draftId, n.version);
    open('edit', { ...bridge.snapshot, ...patch });
    notify(t.value.adopted);
    return;
  }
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
  <component
    :is="compact ? 'dialog' : 'aside'"
    id="chat"
    ref="panel"
    :aria-label="t.tutor"
    @cancel.prevent="close"
    @click.self="close"
  >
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
        <BookOpen /><span :title="note.questionText">{{ note.questionText }}</span>
      </div>
      <div id="history" ref="box" role="log" aria-live="polite">
        <div v-if="!history.length && !sending" class="chat-welcome">
          <div class="tutor-portrait"><TutorAvatar /></div>
          <h3>{{ lang === 'zh' ? '这题想从哪儿开始？' : 'Where should we start?' }}</h3>
          <p>
            {{
              loading && !note ? t.loading : !note ? t.chooseQ : user?.configured ? t.greeting : t.localChat
            }}
          </p>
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
                <small v-if="bridgeMode">{{ t.aiReturnHint }}</small>
                <small v-else-if="!note.draft">{{ t.savedSuggest }}</small>
                <button class="primary" :disabled="busy || !selected[i]?.length" @click="adopt(i)">
                  <Check />{{ note.draft ? t.adopt : t.accept }}
                </button>
              </template>
              <small v-else>{{ t.oldSuggestion }}</small>
            </div>
          </div>
          <template v-if="sending">
            <div class="bubble me typing-copy">{{ sending }}</div>
            <div v-if="typing" class="bubble live-reply" aria-live="off">
              <Content class="typing-copy" :value="typing" />
              <button v-if="received" class="link finish" @click="player.skip">
                <SkipForward />{{ t.finishReply }}
              </button>
            </div>
            <div v-else class="bubble thinking row" role="status">
              {{ t.thinking }}<span><i></i><i></i><i></i></span>
            </div>
          </template>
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
  </component>
</template>
