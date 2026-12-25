<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Check, ChevronLeft, ChevronRight, LoaderCircle, Sparkles, X } from 'lucide-vue-next';
import { api, failure, lang, profile, t, user } from '../state';
import { ask } from '../confirm';
import type { Folder, SubjectBook } from '../model';
import { useLayoutStore } from '../stores/layout';

type Suggestion = { id: string; version: number; text: string; from: string; folder: string; reason: string };
type Row = Suggestion & { to: string; checked: boolean; custom: boolean };
type Plan = { items: Suggestion[]; provider: 'local' | 'deepseek'; limit: number };
const props = defineProps<{ book: SubjectBook; folders: Folder[]; automatic: number }>();
const emit = defineEmits<{
  cancel: [];
  reload: [];
  preview: [changes: Map<string, number>];
  done: [batch: string, count: number];
}>();
const zh = computed(() => lang.value === 'zh');
const layout = useLayoutStore();
const unfiled = computed(() => props.folders.find((f) => !f.name)?.count ?? 0);
const scope = ref(unfiled.value ? 'unfiled' : 'automatic');
const count = computed(() => (scope.value === 'unfiled' ? unfiled.value : props.automatic));
const rows = ref<Row[]>([]);
const opened = ref('');
const page = ref(1),
  limit = ref(20);
const pages = computed(() => Math.ceil(count.value / limit.value));
const remote = ref(false);
const loading = ref(false),
  saving = ref(false),
  touched = ref(false);
const message = ref(''),
  stale = ref(false);
const panel = ref<HTMLElement>();
const base = '/library/' + props.book.id;
const revision = props.book.revision;
const existing = computed(() => new Map(props.folders.filter((f) => f.name).map((f) => [f.name, f.id])));
const proposed = computed(() =>
  Array.from(new Set(rows.value.map((r) => r.folder).filter((name) => name && !existing.value.has(name)))),
);
const valid = (r: Row) =>
  !!r.to &&
  r.to !== r.from &&
  (existing.value.has(r.to) || (r.to !== '未分类' && r.to.toLowerCase() !== 'unfiled' && r.to.length <= 40));
const selected = computed(() => rows.value.filter((r) => r.checked && valid(r)));
const canSave = computed(
  () =>
    !loading.value &&
    !saving.value &&
    !stale.value &&
    !!selected.value.length &&
    !rows.value.some((r) => r.checked && !valid(r)),
);
const all = computed(() => selected.value.length > 0 && rows.value.every((r) => !valid(r) || r.checked));
const draft = computed(() => {
  const changes = new Map<string, number>();
  for (const item of selected.value) {
    changes.set(item.from, (changes.get(item.from) ?? 0) - 1);
    changes.set(item.to, (changes.get(item.to) ?? 0) + 1);
  }
  return changes;
});
watch(draft, (changes) => emit('preview', changes), { immediate: true });
const reduced = () => layout.paused || matchMedia('(prefers-reduced-motion: reduce)').matches;
let request: AbortController | undefined;
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
  request?.abort();
});
function report(e: unknown) {
  stale.value = e instanceof Error && ['stale', 'missing'].includes(e.message);
  message.value = stale.value
    ? zh.value
      ? '书本或题目已更新，请刷新后重新整理。'
      : 'The book or questions changed. Refresh and try again.'
    : failure(e);
}
async function suggest(usingAI = false) {
  if (!count.value || saving.value || loading.value) return;
  if (usingAI) {
    const role = user.value?.aiConsent
      ? ''
      : zh.value
        ? '同时开启 AI 数据授权，可在个人管理中撤回。'
        : 'This enables AI access. You can revoke it in Profile.';
    const consent = zh.value
      ? '将本批题干、知识点、学科和分类名称发给 DeepSeek 生成建议。不会发送答案、原图或对话。' +
        role +
        (touched.value ? '这将替换当前未提交的建议。' : '')
      : 'Send the questions, topics, subject and folder names in this batch to DeepSeek? This replaces the current suggestions. ' +
        role;
    if (!(await ask(consent, zh.value ? '使用 DeepSeek' : 'Use DeepSeek')) || disposed) return;
  }
  message.value = '';
  stale.value = false;
  loading.value = true;
  const controller = (request = new AbortController());
  try {
    if (usingAI && !user.value?.aiConsent) await profile({ aiConsent: true });
    const result = await api<Plan>(
      base + '/suggest',
      'POST',
      { scope: scope.value, remote: usingAI, revision, page: page.value, lang: lang.value },
      controller.signal,
    );
    if (disposed) return;
    if (!result.items.length) throw Error('stale');
    remote.value = result.provider === 'deepseek';
    limit.value = result.limit;
    rows.value = result.items.map((r) => ({
      ...r,
      to: r.folder === r.from ? '' : r.folder,
      checked: !!r.folder && r.folder !== r.from,
      custom: false,
    }));
    touched.value = false;
    opened.value = '';
  } catch (e) {
    if (!disposed) report(e);
  } finally {
    loading.value = false;
  }
}
async function changeScope(next: string, current = 1) {
  if (loading.value || saving.value || (next === scope.value && current === page.value)) return;
  if (
    touched.value &&
    !(await ask(
      zh.value ? '切换后将放弃本批未提交的调整。' : 'Discard unsaved changes in this batch?',
      zh.value ? '切换' : 'Continue',
    ))
  )
    return;
  if (disposed) return;
  scope.value = next;
  page.value = current;
  remote.value = false;
  rows.value = [];
  touched.value = false;
  await suggest();
}
function toggleAll() {
  const on = !all.value;
  for (const r of rows.value) r.checked = on && valid(r);
  touched.value = true;
}
function choose(r: Row, event: Event) {
  const select = event.target as HTMLSelectElement;
  r.custom = select.selectedOptions[0].hasAttribute('data-new');
  r.to = r.custom ? '' : select.value;
  r.checked = !!r.to || r.custom;
  touched.value = true;
}
async function animateFiling(items: Row[]) {
  const inside = panel.value?.closest('.wb-inside');
  if (!inside || reduced()) return;
  const targets = new Map(
    Array.from(inside.querySelectorAll<HTMLElement>('.volume')).map((el) => [el.dataset.topic, el]),
  );
  const origins = new Map(
    Array.from(inside.querySelectorAll<HTMLElement>('.organize-row')).map((el) => [el.dataset.note, el]),
  );
  const flights: Promise<unknown>[] = [],
    receiving = new Set<HTMLElement>();
  for (const item of items) {
    const target = targets.get(item.to);
    const to = target?.querySelector('.volume-cover')?.getBoundingClientRect();
    const from = origins.get(item.id)?.getBoundingClientRect();
    if (!from || !to || !target || to.bottom < 0 || to.top > innerHeight) continue;
    target.classList.add('studio-receive');
    receiving.add(target);
    const paper = document.createElement('div');
    paper.className = 'studio-slip organize-slip';
    paper.setAttribute('aria-hidden', 'true');
    const x = from.left + 46,
      y = Math.min(innerHeight - 44, from.top + 8);
    const dx = to.left + to.width / 2 - 18 - x,
      dy = to.top + to.height / 2 - 24 - y;
    paper.style.left = x + 'px';
    paper.style.top = y + 'px';
    document.body.append(paper);
    const anim = paper.animate(
      [
        { transform: 'rotate(-6deg)', opacity: 0 },
        { opacity: 1, offset: 0.12 },
        {
          transform: 'translate(' + (dx * 0.52 + 40) + 'px,' + (dy * 0.65 - 24) + 'px) rotate(12deg)',
          opacity: 1,
          offset: 0.55,
        },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.35)', opacity: 0 },
      ],
      { duration: 620, delay: Math.min(flights.length, 7) * 72, easing: 'ease-in-out' },
    );
    flights.push(anim.finished.finally(() => paper.remove()));
  }
  await Promise.allSettled(flights);
  for (const target of receiving) target.classList.remove('studio-receive');
}
async function apply() {
  if (!canSave.value) return;
  saving.value = true;
  message.value = '';
  const items = selected.value;
  const moves = items.map(({ id, version, from, to }) => ({
    id,
    version,
    from,
    to,
    target: existing.value.get(to),
  }));
  try {
    const result = await api<{ batch: string }>(base + '/organize', 'POST', { revision, moves });
    if (!disposed) {
      // Persisted results must still be shown if animation is unavailable.
      try {
        await animateFiling(items);
      } finally {
        if (!disposed) emit('done', result.batch, items.length);
      }
    }
  } catch (e) {
    if (!disposed) report(e);
  } finally {
    saving.value = false;
  }
}
onMounted(async () => {
  await nextTick();
  if (disposed) return;
  panel.value?.querySelector<HTMLButtonElement>('.organize-close')?.focus({ preventScroll: true });
  if (panel.value && panel.value.getBoundingClientRect().top > innerHeight - 210)
    panel.value.scrollIntoView({ block: 'start', behavior: reduced() ? 'instant' : 'smooth' });
  await suggest();
});
</script>

<template>
  <section ref="panel" class="organizer" aria-labelledby="organize-title" :aria-busy="saving || loading">
    <div class="organize-banner row wrap">
      <h2 id="organize-title" class="row"><Sparkles />{{ zh ? 'AI 智能整理' : 'AI organize' }}</h2>
      <span v-if="count" class="organize-provider">
        {{ remote ? (zh ? 'DeepSeek 建议' : 'DeepSeek') : zh ? '本地建议' : 'Local suggestions' }}
      </span>
      <button class="link organize-close" :disabled="saving" @click="emit('cancel')">
        <X />{{ zh ? '退出整理' : 'Close' }}
      </button>
    </div>
    <div v-if="count" class="organize-controls row wrap">
      <button
        v-if="unfiled"
        :disabled="saving || loading"
        :aria-pressed="scope === 'unfiled'"
        @click="changeScope('unfiled')"
      >
        {{ t.unfiled }} · {{ unfiled }}
      </button>
      <button
        v-if="automatic"
        :disabled="saving || loading"
        :aria-pressed="scope === 'automatic'"
        @click="changeScope('automatic')"
      >
        {{ zh ? '按知识点自动分组' : 'Grouped by topic' }} · {{ automatic }}
      </button>
      <small>{{ zh ? '保留手动分类' : 'Manual assignments are kept' }}</small>
      <button
        v-if="user?.configured"
        class="link organize-remote"
        :disabled="loading || saving || stale"
        @click="suggest(true)"
      >
        <Sparkles />{{ zh ? '使用 DeepSeek 分析' : 'Use DeepSeek' }}
      </button>
      <small v-else class="organize-remote">{{
        zh ? 'DeepSeek 未配置，使用本地规则' : 'DeepSeek not configured · local rules'
      }}</small>
    </div>
    <div v-else class="empty">
      {{
        zh
          ? '没有可整理的题目。已手动归类的题目会保留原分类。'
          : 'No eligible notes. Manual assignments are kept.'
      }}
    </div>
    <div v-if="message" class="organize-warning row wrap" role="alert">
      {{ message }}
      <button v-if="stale" class="link" @click="emit('reload')">{{ zh ? '刷新书本' : 'Refresh' }}</button>
      <button v-else-if="!rows.length" class="link" @click="suggest()">{{ t.retry }}</button>
    </div>
    <div v-if="loading" class="organize-loading row" role="status">
      <LoaderCircle />{{ zh ? '正在分析本批错题…' : 'Reviewing this batch…' }}
    </div>
    <div v-else-if="rows.length" class="panel organize-plan">
      <div class="line wrap organize-head">
        <div class="row wrap">
          <strong>{{ zh ? '分类建议' : 'Suggestions' }}</strong>
          <small aria-live="polite"
            >{{ zh ? '已选 ' : 'Selected ' }}{{ selected.length }} / {{ rows.length }}</small
          >
        </div>
        <button class="link" :disabled="saving" @click="toggleAll">
          {{ all ? (zh ? '取消全选' : 'Deselect all') : zh ? '全选建议' : 'Select all' }}
        </button>
        <button class="primary" :disabled="!canSave" @click="apply">
          <LoaderCircle v-if="saving" /><Check v-else />
          {{
            saving
              ? zh
                ? '正在归类…'
                : 'Filing…'
              : zh
                ? '确认归类 ' + selected.length + ' 题'
                : 'File ' + selected.length + ' notes'
          }}
        </button>
      </div>
      <div v-for="(r, i) in rows" :key="r.id" class="organize-row" :data-note="r.id">
        <input
          type="checkbox"
          v-model="r.checked"
          :disabled="saving || !valid(r)"
          :aria-label="zh ? '选择第 ' + (i + 1) + ' 题' : 'Select note ' + (i + 1)"
          @change="touched = true"
        />
        <div class="organize-detail">
          <button
            :aria-expanded="opened === r.id"
            :class="{ expanded: opened === r.id }"
            @click="opened = opened === r.id ? '' : r.id"
          >
            {{ r.text }}
          </button>
          <small>
            <span v-if="r.from">{{ r.from }} · </span>
            {{
              r.to && r.to !== r.folder
                ? zh
                  ? '手动调整'
                  : 'Manually adjusted'
                : r.folder && r.from === r.folder && !r.to
                  ? zh
                    ? '保留当前分类'
                    : 'Keep current folder'
                  : r.reason
            }}
          </small>
        </div>
        <div class="organize-dest">
          <select
            :value="r.custom ? ' ' : r.to"
            :aria-label="zh ? '第 ' + (i + 1) + ' 题的分类' : 'Folder for note ' + (i + 1)"
            :disabled="saving"
            @change="choose(r, $event)"
          >
            <option value="">{{ zh ? '暂不整理' : 'Skip' }}</option>
            <option v-for="name in existing.keys()" :key="name" :value="name" :disabled="r.from === name">
              {{ name }}
            </option>
            <option v-for="name in proposed" :key="name" :value="name">
              {{ name }}{{ zh ? '（新建）' : ' (new)' }}
            </option>
            <option data-new value=" ">{{ zh ? '＋ 新建分类' : '+ New folder' }}</option>
          </select>
          <input
            v-if="r.custom"
            v-model.trim="r.to"
            :disabled="saving"
            maxlength="40"
            :aria-label="zh ? '新分类名称' : 'New folder name'"
            :placeholder="zh ? '新分类名称' : 'Folder name'"
            @input="r.checked = true"
          />
          <small v-if="r.custom && !valid(r)" role="alert">{{
            zh ? '请输入有效的新名称' : 'Enter a new name'
          }}</small>
        </div>
      </div>
      <div v-if="pages > 1 || rows.length > 6" class="line wrap organize-foot">
        <div v-if="pages > 1" class="row">
          <button
            class="iconbtn"
            :disabled="saving || page === 1"
            :aria-label="zh ? '上一批' : 'Previous batch'"
            @click="changeScope(scope, page - 1)"
          >
            <ChevronLeft />
          </button>
          <small>{{ page }} / {{ pages }}</small>
          <button
            class="iconbtn"
            :disabled="saving || page >= pages"
            :aria-label="zh ? '下一批' : 'Next batch'"
            @click="changeScope(scope, page + 1)"
          >
            <ChevronRight />
          </button>
        </div>
        <button class="primary" :disabled="!canSave" @click="apply">
          {{ zh ? '确认归类 ' + selected.length + ' 题' : 'File ' + selected.length + ' notes' }}
        </button>
      </div>
    </div>
  </section>
</template>
