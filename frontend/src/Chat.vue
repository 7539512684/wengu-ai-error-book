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
  subjectName,
} from './state';
import { askTutor, createReplyPlayer } from './tutorReply';
import { useSmallScreen } from './useNotes';
import type { Message, Note, Suggestion } from './model';
import Content from './Content.vue';
import XiaowenImage from './components/XiaowenImage.vue';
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
const contextExpanded = ref(false);
const viewportStyle = ref<Record<string, string>>({});
const failed = ref<{ message: string; quick: boolean } | null>(null);
const ctrl = new AbortController();
const player = createReplyPlayer(ctrl.signal);
const typing = player.visible;
const subjectLine = computed(() => {
  const n = note.value;
  if (!n) return '';
  const point = n.knowledgePoints?.[0];
  return [n.subject ? subjectName(n.subject) : '', point].filter(Boolean).join(' · ');
});
const questionText = computed(() => note.value?.questionText?.trim() || '');
const longQuestion = computed(() => questionText.value.length > 46 || questionText.value.includes('\n'));
const welcomeTitle = computed(() => {
  if (!note.value) return loading.value ? t.value.loading : t.value.chatGlobalTitle;
  return t.value.chatWelcomeTitle;
});
const welcomeHint = computed(() => {
  if (!note.value) {
    return user.value?.configured ? t.value.chatGlobalHint : t.value.chatGlobalLocal;
  }
  return user.value?.configured ? t.value.chatWelcomeHint : t.value.localChat;
});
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
  failed.value = null;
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
// 移动端键盘弹出时跟随 visualViewport，避免输入区被遮挡。
function syncViewport() {
  const vv = window.visualViewport;
  if (!compact.value || !vv) {
    viewportStyle.value = {};
    return;
  }
  viewportStyle.value = { height: Math.round(vv.height) + 'px', top: Math.round(vv.offsetTop) + 'px' };
}
function grow() {
  const el = input.value;
  if (!el) return;
  el.style.height = 'auto';
  const line = parseFloat(getComputedStyle(el).lineHeight) || 24;
  const max = line * 5 + 4;
  const next = Math.min(Math.max(el.scrollHeight, line), max);
  el.style.height = next + 'px';
  el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
}
watch(compact, syncViewport);
watch(text, () => void nextTick(grow));
onMounted(async () => {
  document.addEventListener('keydown', escape, { signal: ctrl.signal });
  window.visualViewport?.addEventListener('resize', syncViewport);
  window.visualViewport?.addEventListener('scroll', syncViewport);
  syncViewport();
  await load();
  await nextTick();
  grow();
  if (!compact.value && !ctrl.signal.aborted && document.activeElement === document.body)
    input.value?.focus({ preventScroll: true });
});
onBeforeUnmount(() => {
  if (target && owner === user.value?.id) {
    if (!discarded && text.value.trim()) tutorDrafts.set(target, text.value);
    else tutorDrafts.delete(target);
  }
  window.visualViewport?.removeEventListener('resize', syncViewport);
  window.visualViewport?.removeEventListener('scroll', syncViewport);
  ctrl.abort();
  if (panel.value instanceof HTMLDialogElement) panel.value.close();
});
async function bottom() {
  await nextTick();
  if (box.value) box.value.scrollTop = box.value.scrollHeight;
}
watch([typing, history, received, sending], () => {
  const el = box.value;
  if (!el || el.scrollHeight - el.clientHeight - el.scrollTop < 65) void bottom();
});
async function send(message: string, quick = false) {
  const n = note.value;
  if (!n || busy.value || !message.trim()) return;
  error.value = '';
  failed.value = null;
  const submitted = message.trim();
  sending.value = submitted;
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
    if (!quick && text.value.trim() === submitted) text.value = '';
    await player.finish(answer.content);
    if (!ctrl.signal.aborted) show([...history.value, { role: 'user', content: submitted }, answer]);
  } catch (e) {
    if (!ctrl.signal.aborted) {
      error.value = failure(e);
      failed.value = { message: submitted, quick };
    }
  } finally {
    player.reset();
    received.value = false;
    sending.value = '';
    await nextTick();
    if (!quick && document.activeElement === document.body) input.value?.focus({ preventScroll: true });
  }
}
function retry() {
  if (busy.value) return;
  const item = failed.value;
  if (item) void send(item.message, item.quick);
  else void load();
}
function enter(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229 || e.shiftKey) return;
  const el = input.value;
  // 选中文字时按 Enter 不直接发送，避免误触。
  if (el && el.selectionStart != null && el.selectionEnd != null && el.selectionStart !== el.selectionEnd)
    return;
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
  <component
    :is="compact ? 'dialog' : 'aside'"
    id="chat"
    ref="panel"
    :class="{ 'is-compact': compact, 'is-global': !note }"
    :style="compact ? viewportStyle : undefined"
    :aria-label="t.tutor"
    @cancel.prevent="close"
    @click.self="close"
  >
    <div class="chat-drawer">
      <header class="chat-title">
        <div class="chat-identity">
          <XiaowenImage class="chat-brand-avatar" name="assistantAvatar" :height="34" decorative />
          <div class="chat-heading">
            <h2>{{ t.chatTitle }}</h2>
            <small>
              {{ t.chatSubtitle
              }}<template v-if="!user?.configured"> · {{ t.localMode }}</template>
            </small>
          </div>
        </div>
        <button type="button" :aria-label="t.close" class="iconbtn chat-close" :disabled="adopting" @click="close">
          <X />
        </button>
      </header>

      <div v-if="note" class="chat-context" :class="{ expanded: contextExpanded }">
        <div class="context-meta">
          <span class="context-tag">{{ t.contextFollowUp }}</span>
          <span v-if="subjectLine" class="context-subject">{{ subjectLine }}</span>
          <button
            v-if="longQuestion"
            type="button"
            class="context-toggle"
            :aria-expanded="contextExpanded"
            @click="contextExpanded = !contextExpanded"
          >
            {{ contextExpanded ? t.collapseQuestion : t.viewFullQuestion }}
          </button>
        </div>
        <Content class="context-question" :value="questionText" />
      </div>
      <div v-else class="chat-context is-global">
        <div class="context-meta">
          <span class="context-tag">{{ t.contextGlobal }}</span>
        </div>
        <p class="context-global">{{ t.contextNoQuestion }}</p>
      </div>

      <div id="history" ref="box" role="log" aria-live="polite">
        <div v-if="!history.length && !sending" class="chat-welcome">
          <XiaowenImage class="welcome-art" name="chatWelcome" :width="120" decorative />
          <h3>{{ welcomeTitle }}</h3>
          <p>{{ welcomeHint }}</p>
          <div v-if="note" class="welcome-prompts">
            <button
              v-for="[key, icon] in prompts"
              :key="key"
              type="button"
              class="prompt"
              :disabled="busy"
              @click="send(t[key], true)"
            >
              <component :is="icon" aria-hidden="true" />{{ t[key] }}
            </button>
          </div>
          <div v-else class="start-chat">
            <small v-if="loading" role="status">{{ t.loading }}</small>
            <template v-else>
              <div v-if="error" role="alert" class="chat-error">
                <span>{{ error }}</span>
                <button type="button" class="link" :disabled="busy" @click="retry">{{ t.retry }}</button>
              </div>
              <button type="button" class="start-option" @click="open('text')">
                <Pencil aria-hidden="true" /><span>{{ t.chatStartQuestion }}</span><ChevronRight aria-hidden="true" />
              </button>
              <RouterLink class="start-option" to="/notebooks">
                <BookOpen aria-hidden="true" /><span>{{ t.chatPickQuestion }}</span><ChevronRight aria-hidden="true" />
              </RouterLink>
            </template>
          </div>
        </div>

        <template v-else>
          <small v-if="loading" role="status">{{ t.loading }}</small>
          <div
            v-for="(m, i) in history"
            :key="i"
            class="chat-msg"
            :class="{ me: m.role === 'user' }"
          >
            <XiaowenImage
              v-if="m.role !== 'user'"
              class="msg-avatar"
              name="assistantAvatar"
              :height="28"
              decorative
            />
            <div class="bubble" :class="{ me: m.role === 'user' }">
              <Content :value="m.content" />
              <div class="suggestion" v-if="m.suggestion">
                <strong class="row"><MessageCircleQuestion aria-hidden="true" />{{ t.suggestion }}</strong>
                <template v-for="key in keys" :key="key">
                  <section v-if="m.suggestion[key]" class="patch-choice">
                    <label class="row">
                      <input
                        type="checkbox"
                        v-if="m.baseVersion === note?.version"
                        :value="key"
                        v-model="selected[i]"
                      />
                      {{ t[titles[key]] }}
                    </label>
                    <Content :value="m.suggestion[key] || ''" />
                  </section>
                </template>
                <template v-if="m.baseVersion === note?.version">
                  <small v-if="!note?.draft">{{ t.savedSuggest }}</small>
                  <button type="button" class="chat-adopt" :disabled="busy || !selected[i]?.length" @click="adopt(i)">
                    <Check aria-hidden="true" />{{ note?.draft ? t.adopt : t.accept }}
                  </button>
                </template>
                <small v-else>{{ t.oldSuggestion }}</small>
              </div>
            </div>
          </div>
          <template v-if="sending">
            <div class="chat-msg me">
              <div class="bubble me typing-copy">{{ sending }}</div>
            </div>
            <div v-if="typing" class="chat-msg">
              <XiaowenImage class="msg-avatar" name="assistantAvatar" :height="28" decorative />
              <div class="bubble live-reply" aria-live="off">
                <Content class="typing-copy" :value="typing" />
                <button v-if="received" type="button" class="link finish" @click="player.skip">
                  <SkipForward aria-hidden="true" />{{ t.finishReply }}
                </button>
              </div>
            </div>
            <div v-else class="chat-msg">
              <XiaowenImage class="msg-avatar thinking-avatar" name="thinking" :height="28" decorative />
              <div class="bubble thinking row" role="status">
                {{ t.thinking }}<span class="thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>
              </div>
            </div>
          </template>
        </template>
      </div>

      <div v-if="note" class="chat-compose">
        <div v-if="error" role="alert" class="chat-error">
          <span>{{ error }}</span>
          <button type="button" class="link" :disabled="busy" @click="retry">{{ t.retry }}</button>
        </div>
        <form class="chat-input" @submit.prevent="send(text)">
          <textarea
            ref="input"
            v-model="text"
            rows="1"
            maxlength="4000"
            :placeholder="t.askHint"
            :aria-label="t.nextAsk"
            :disabled="busy"
            @input="grow"
            @keydown.enter="enter"
          ></textarea>
          <button type="submit" class="chat-send" :aria-label="t.send" :title="t.send" :disabled="!text.trim() || busy">
            <Send aria-hidden="true" />
          </button>
        </form>
        <small class="chat-hint">{{ user?.configured ? t.sendHint : t.localChatShort }}</small>
      </div>
    </div>
  </component>
</template>
