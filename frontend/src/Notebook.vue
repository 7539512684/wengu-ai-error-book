<script setup lang="ts">
import { computed, ref, watch, nextTick, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { t, lang, tutorId, open, user, notify, failure, api } from './state';
import { useNotes } from './useNotes';
import { bookName, desktopPageSize, listParams, notebookScope } from './notebookScope';
import { RotateCcw, ArrowLeft, Plus, Sparkles, CheckCircle, X, FileDown } from 'lucide-vue-next';
import OrganizePanel from './components/OrganizePanel.vue';
import BookRack from './components/BookRack.vue';
import BookTransition from './components/BookTransition.vue';
import LibraryManager from './components/LibraryManager.vue';
import BookDesigner from './components/BookDesigner.vue';
import Modal from './Modal.vue';
import type { Entry, Folder, Note } from './model';
import { reorder, updateNode } from './components/library';
import { GripVertical, Ellipsis, Undo2 } from 'lucide-vue-next';
import { jacket, num, type Book } from './components/bookArt';
import { useLayoutStore } from './stores/layout';
import StartReview from './components/StartReview.vue';
import SubjectShelf from './components/SubjectShelf.vue';
import BookToolbar from './components/BookToolbar.vue';
import BookPages from './components/BookPages.vue';
import NoteItems from './components/NoteItems.vue';
import ExportPdf from './components/ExportPdf.vue';

const route = useRoute();
const router = useRouter();
const layout = useLayoutStore();
const pageSize = desktopPageSize;
const cards = ref(localStorage.getItem('wengu-notes-view') === 'cards');
function setView(value: boolean) {
  cards.value = value;
  localStorage.setItem('wengu-notes-view', value ? 'cards' : 'list');
}
const scope = computed(() => notebookScope(route.query));
const filters = computed(() => scope.value.filters);
const page = computed(() => scope.value.page);
const { data, busy, error, load } = useNotes(() => {
  const params = listParams(filters.value, page.value, pageSize);
  params.set('preview', 'review');
  if (filters.value.subject) params.set('sections', '1');
  return params;
});
const folder = computed(() => (filters.value.unfiled === '1' ? '' : filters.value.folder || undefined));
const books = computed(() => data.value?.overview.subjects ?? []);
const archived = computed(() => data.value?.overview.archived ?? []);
const currentBook = computed(() =>
  books.value.concat(archived.value).find((b) => b.name === filters.value.subject),
);
const bookIndex = computed(() =>
  Math.max(
    0,
    books.value.findIndex((b) => b.name === filters.value.subject),
  ),
);
const cover = computed(() => (currentBook.value ? jacket(currentBook.value, bookIndex.value) : null));
const focusKey = 'wengu-library-focus:' + user.value?.id;
const focus = ref(filters.value.subject || sessionStorage.getItem(focusKey) || '');
watch(focus, (name) => sessionStorage.setItem(focusKey, name));
const selectedFolder = computed(() => data.value?.folders?.find((f) => f.name === folder.value));
const creating = ref(false),
  designBook = ref<Book>(),
  editFolder = ref<Folder>();
const manager = ref<'books' | 'menu' | 'folders' | 'folder'>();
const zh = computed(() => lang.value === 'zh');
const rackIndex = computed(() =>
  Math.max(
    0,
    books.value.findIndex((b) => b.name === focus.value),
  ),
);
const folders = computed(() => data.value?.folders ?? []);
const batch = ref(false),
  picks = ref(new Map<string, Entry>()),
  moving = ref(false),
  destination = ref(false);
const exportOpen = ref(false),
  exporting = ref(false),
  exportNotes = ref<Note[]>([]);
let dragged: Entry | undefined, timeout: number | undefined;
const undo = ref<{ batch: string; name?: string; count?: number }>();
const organizing = ref(false);
const deltas = ref(new Map<string, number>());
function closeOrganizer() {
  organizing.value = false;
  deltas.value.clear();
}
function startOrganizer() {
  endBatch();
  organizing.value = true;
}
async function organized(batch: string, count: number) {
  closeOrganizer();
  clearUndo();
  undo.value = { batch, count };
  await load();
  await nextTick();
  const result = library.value?.querySelector('.organize-result');
  if (
    result &&
    (result.getBoundingClientRect().top < 90 || result.getBoundingClientRect().bottom > innerHeight)
  )
    result.scrollIntoView({ block: 'center' });
}
function endBatch() {
  batch.value = destination.value = exportOpen.value = false;
  picks.value.clear();
  exportNotes.value = [];
  dragged = undefined;
}
function toggle(item: Entry) {
  if (picks.value.has(item.id)) picks.value.delete(item.id);
  else if (picks.value.size < 500) picks.value.set(item.id, item);
  else notify(zh.value ? '每次最多选择 500 道题' : 'Select up to 500 notes');
}
const pagePicked = computed(
  () => !!data.value?.items.length && data.value.items.every((n) => picks.value.has(n.id)),
);
function togglePage() {
  const remove = pagePicked.value;
  data.value?.items.forEach((n) => {
    if (remove) picks.value.delete(n.id);
    else if (!picks.value.has(n.id)) toggle(n);
  });
}
async function startExport() {
  if (exporting.value || !picks.value.size) return;
  exporting.value = true;
  try {
    const result = await api<{ items: Note[] }>('/notes/batch', 'POST', {
      ids: [...picks.value.keys()],
    });
    if (!result.items?.length) {
      notify(zh.value ? '所选错题不存在或已删除' : 'The selected notes no longer exist');
      endBatch();
      await load();
      return;
    }
    if (result.items.length < picks.value.size)
      notify(zh.value ? '部分错题已不存在，已自动跳过' : 'Some deleted notes were skipped');
    exportNotes.value = result.items;
    exportOpen.value = true;
  } catch (e) {
    notify(failure(e));
  } finally {
    exporting.value = false;
  }
}
function openExport() {
  if (!batch.value) {
    batch.value = true;
    notify(zh.value ? '请勾选要导出的错题' : 'Select the notes to export');
    return;
  }
  if (!picks.value.size) {
    notify(zh.value ? '请先勾选要导出的错题' : 'Select notes to export first');
    return;
  }
  startExport();
}
function openManager(b?: Book) {
  designBook.value = b;
  manager.value = b ? 'menu' : 'books';
}
function design(b?: Book) {
  manager.value = undefined;
  designBook.value = b;
  creating.value = true;
}
function manageFolders(f?: Folder) {
  editFolder.value = f;
  manager.value = f ? 'folder' : 'folders';
}
function clearUndo() {
  clearTimeout(timeout);
  undo.value = undefined;
}
onBeforeUnmount(clearUndo);
watch(
  () => filters.value.subject,
  () => {
    closeOrganizer();
    endBatch();
    clearUndo();
    manager.value = undefined;
  },
);
async function saved(changeSet?: { subject?: string; folder?: string; previous?: string; focus?: string }) {
  manager.value = undefined;
  clearUndo();
  endBatch();
  if (changeSet?.focus) focus.value = changeSet.focus;
  if (changeSet?.subject === '') {
    await change({ subject: '', folder: '', unfiled: '' });
    return;
  }
  if (
    changeSet?.folder !== undefined &&
    changeSet.previous === folder.value &&
    changeSet.folder !== folder.value
  ) {
    await classify(changeSet.folder);
    return;
  }
  await load();
}
async function orderFolders(from: number, to: number) {
  if (moving.value || from === to) return;
  moving.value = true;
  try {
    const old = new Map(
      Array.from(library.value!.querySelectorAll('.volume')).map((el) => [
        el.querySelector('strong')!.textContent,
        el.getBoundingClientRect(),
      ]),
    );
    await reorder(
      folders.value.filter((f) => f.name),
      from,
      to,
    );
    await load();
    await nextTick();
    if (!layout.paused && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      library.value?.querySelectorAll('.volume').forEach((el) => {
        const a = old.get(el.querySelector('strong')!.textContent),
          b = el.getBoundingClientRect();
        if (a)
          el.animate(
            [
              {
                transform: 'translate(' + (a.x - b.x) + 'px,' + (a.y - b.y) + 'px)',
              },
              { transform: 'none' },
            ],
            { duration: 320, easing: 'ease-out' },
          );
      });
  } catch (e) {
    notify(failure(e));
  } finally {
    moving.value = false;
  }
}
async function moveTo(dest: Folder) {
  const items = dragged && !picks.value.has(dragged.id) ? [dragged] : [...picks.value.values()];
  if (!items.length || moving.value) return;
  moving.value = true;
  destination.value = false;
  const target =
    library.value?.querySelectorAll<HTMLElement>('.volume-cover')[
      folders.value.findIndex((f) => f.id === dest.id)
    ];
  const label = dest.name || t.value.unfiled;
  const source = dragged;
  try {
    const result = await updateNode(dest, 'move', {
      notes: items.map(({ id, version }) => ({ id, version })),
    });
    if (!result.batch) {
      notify(zh.value ? '题目已在该分类中' : 'Already in this folder');
      return;
    }
    if (target && !layout.paused && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (source) {
        const box = target.getBoundingClientRect();
        const leaf = document.createElement('div');
        leaf.className = 'studio-slip';
        leaf.style.left = box.left + box.width / 2 - 18 + 'px';
        leaf.style.top = box.top + box.height / 2 - 25 + 'px';
        document.body.appendChild(leaf);
        leaf.animate(
          [{ transform: 'translate(20px,-45px) rotate(-9deg)' }, { transform: 'scale(.32)', opacity: 0 }],
          { duration: 260, easing: 'ease-in' },
        ).onfinish = () => leaf.remove();
      }
      target.animate([{ transform: 'scale(.9)' }, { transform: 'scale(1.07)' }, { transform: 'none' }], {
        duration: 430,
        delay: 120,
      });
    }
    endBatch();
    clearUndo();
    undo.value = { batch: result.batch, name: label };
    timeout = window.setTimeout(clearUndo, 8500);
    await load();
  } catch (e) {
    notify(failure(e));
    endBatch();
    await load();
  } finally {
    moving.value = false;
  }
}
async function revert() {
  if (!undo.value || moving.value) return;
  moving.value = true;
  const subject = filters.value.subject;
  const ticket = undo.value;
  try {
    await api('/library/undo', 'POST', { batch: ticket.batch });
    notify(zh.value ? (ticket.count ? '已撤销整理' : '已撤销移动') : 'Move undone');
  } catch (e) {
    notify(failure(e));
  } finally {
    if (undo.value === ticket) clearUndo();
    moving.value = false;
    await load();
    if (
      ticket.count &&
      filters.value.subject === subject &&
      folder.value &&
      !selectedFolder.value &&
      !error.value
    )
      await classify();
  }
}
const flip = ref<{
  book: Book;
  index: number;
  opening: boolean;
  keyboard: boolean;
}>();
const library = ref<HTMLElement>();
let priorShelf: { page: number; filters: Record<string, string> } | undefined;
function classify(name?: string) {
  return change({ folder: name ?? '', unfiled: name === '' ? '1' : '' });
}
async function created(name: string, from: DOMRect) {
  const prior = designBook.value?.name;
  creating.value = false;
  focus.value = name;
  if (filters.value.subject && filters.value.subject === prior && name !== prior)
    await change({ subject: name });
  await load();
  await nextTick();
  const book = library.value?.querySelector<HTMLElement>(
    filters.value.subject ? '.wb-mini' : '.wb-slot[aria-pressed=true]',
  );
  if (book && !layout.paused && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const dest = book.getBoundingClientRect(),
      slot = book.querySelector<HTMLElement>('.wb-lift') || book;
    const dx = from.x + from.width / 2 - dest.x - dest.width / 2,
      dy = from.y + from.height / 2 - dest.y - dest.height / 2;
    slot.animate(
      [
        {
          transform:
            'translate(' + dx + 'px,' + dy + 'px) scale(' + from.width / dest.width + ') rotate(-6deg)',
        },
        { transform: 'translateY(-13px)', offset: 0.74 },
        { transform: 'none' },
      ],
      { duration: 630, easing: 'cubic-bezier(.2,.8,.24,1)' },
    );
    if (!prior)
      library.value?.querySelectorAll('.wb-slot:not([aria-pressed=true]) .wb-lift').forEach((el) =>
        el.animate(
          [
            {
              transform:
                'translateX(' + -Math.sign(el.getBoundingClientRect().x - dest.x) * dest.width * 0.36 + 'px)',
              opacity: 0.45,
            },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 540, easing: 'ease-out' },
        ),
      );
  }
  notify(zh.value ? (prior ? '书本已更新' : '已添加' + name + '错题本') : 'Book saved');
}
function addNote() {
  open('edit', {
    subject:
      filters.value.subject ||
      books.value.find((b) => b.name === focus.value)?.name ||
      books.value[0]?.name ||
      '',
    folder: folder.value ?? null,
  });
}
function switchView() {
  const action = flip.value;
  if (!action) return;
  if (!action.opening && priorShelf) {
    change(priorShelf.filters, priorShelf.page);
    priorShelf = undefined;
    return;
  }
  change({
    subject: action.opening ? action.book.name : '',
    folder: '',
    unfiled: '',
  });
}
function finish() {
  const action = flip.value;
  flip.value = undefined;
  if (action?.keyboard)
    nextTick(() =>
      library.value
        ?.querySelector<HTMLElement>(action.opening ? '.wb-return' : '.wb-slot[aria-pressed=true]')
        ?.focus({ preventScroll: true }),
    );
}
function turn(book: Book, opening: boolean, keyboard = false) {
  if (flip.value) return;
  focus.value = book.name;
  if (opening) priorShelf = { page: page.value, filters: { ...filters.value } };
  flip.value = {
    book,
    index: Math.max(
      0,
      books.value.findIndex((b) => b.name === book.name),
    ),
    opening,
    keyboard,
  };
  // Pausing Today's illustration should not suppress a deliberate book turn.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    switchView();
    finish();
  }
}
function returnToShelf(keyboard: boolean) {
  if (currentBook.value) turn(currentBook.value, false, keyboard);
  else reset();
}
watch(
  () => filters.value.subject,
  (name, previous) => {
    if (!name || previous) priorShelf = undefined;
    if (flip.value && name !== (flip.value.opening ? flip.value.book.name : '')) finish();
    if (name) focus.value = name;
    creating.value = false;
  },
);
const summary = computed(() => {
  const overview = data.value?.overview;
  const subject = filters.value.subject;
  const selected = folder.value !== undefined ? selectedFolder.value : currentBook.value;
  const count = (subject ? selected?.count : overview?.total) ?? 0;
  const mastered = (subject ? selected?.mastered : overview?.mastered) ?? 0;
  return {
    count,
    pending: count - mastered,
    rate: count ? Math.round((100 * mastered) / count) : 0,
  };
});
const filtered = computed(() => ['q', 'cause', 'tag', 'from', 'to'].some((key) => filters.value[key]));
watch([() => layout.today, () => layout.revision], load);
function change(patch: Record<string, string>, next = 1) {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...filters.value, ...patch })) if (value) query[key] = value;
  if (next > 1) query.page = String(next);
  return router.replace({ name: 'book', query });
}
function reset() {
  return router.replace({
    name: 'book',
    query: currentBook.value ? { subject: filters.value.subject } : {},
  });
}
const panel = ref<HTMLElement>();
async function pick(n: number) {
  await change({}, n);
  if (panel.value && panel.value.getBoundingClientRect().top < 0)
    panel.value.scrollIntoView({ block: 'start' });
}
watch(data, (value) => {
  if (value) tutorId.value = value.items[0]?.id || '';
  // The last record of a page may have been deleted or marked as mastered in detail.
  if (value && page.value > 1 && !value.items.length)
    change({}, Math.max(1, Math.ceil(value.total / pageSize)));
});
</script>

<template>
  <div
    class="book-content"
    ref="library"
    :class="{ turning: flip, 'inside-ready': flip?.opening && filters.subject }"
  >
    <template v-if="data">
      <BookRack
        v-show="!filters.subject"
        :books="books"
        :focus="focus"
        :active="!filters.subject && !flip && !creating && !manager"
        :inert="!!flip"
        @focus="focus = $event"
        @open="(book, key) => turn(book, true, key)"
        @create="design()"
        @manage="openManager"
      />
      <section v-if="filters.subject" class="wb-inside" :inert="!!flip">
        <button v-if="!organizing" class="wb-return link" @click="returnToShelf($event.detail === 0)">
          <ArrowLeft />{{ lang === 'zh' ? '返回书架' : 'Back to shelf' }}
        </button>
        <div v-if="currentBook && cover" class="wb-title">
          <div class="wb-mini"><img :src="cover.image" alt="" /></div>
          <div class="wb-label">
            <small>{{ num(bookIndex + 1) }} &nbsp; / &nbsp; {{ cover.title }}</small>
            <h2>{{ bookName(currentBook.name) }}</h2>
          </div>
          <button
            v-if="!currentBook.archived && !organizing"
            class="wb-create"
            @click="openManager(currentBook)"
          >
            <Ellipsis />{{ zh ? '管理书本' : 'Manage book' }}
          </button>
          <div v-if="!organizing" class="wb-actions row wrap">
            <button
              v-if="currentBook.id && !currentBook.archived"
              class="wb-organize secondary"
              :disabled="busy || moving || !!error"
              @click="startOrganizer"
            >
              <Sparkles />{{ zh ? 'AI 智能整理' : 'AI organize' }}
            </button>
            <button class="primary" @click="addNote"><Plus />{{ t.add }}</button>
          </div>
        </div>
        <SubjectShelf
          v-if="currentBook"
          :selected="filters.subject"
          :folder="folder"
          :folders="data.folders"
          :changes="organizing ? deltas : undefined"
          @classify="classify"
          @create="
            editFolder = undefined;
            manager = 'folder';
          "
          @manage="manageFolders"
          @reload="load"
          @reorder="orderFolders"
          @drop="moveTo"
        />
        <OrganizePanel
          v-if="organizing && currentBook"
          :key="currentBook.id"
          :book="currentBook"
          :folders="folders"
          :automatic="data.automaticCount ?? 0"
          @preview="deltas = $event"
          @done="organized"
          @cancel="closeOrganizer"
          @reload="
            closeOrganizer();
            load();
          "
        />
        <div v-else-if="undo?.count" class="organize-result row wrap" role="status">
          <CheckCircle />{{ zh ? '已整理 ' + undo.count + ' 道错题' : 'Organized ' + undo.count + ' notes' }}
          <button class="link" :disabled="moving" @click="revert"><Undo2 />{{ zh ? '撤销' : 'Undo' }}</button>
          <button class="iconbtn" :aria-label="t.close" :disabled="moving" @click="clearUndo"><X /></button>
        </div>
      </section>
      <BookDesigner
        v-if="creating"
        :book="designBook"
        :after="books[rackIndex]?.id"
        :index="
          designBook ? books.findIndex((b) => b.id === designBook?.id) : books.length ? rackIndex + 1 : 0
        "
        @close="creating = false"
        @saved="created"
      />
      <LibraryManager
        v-if="manager"
        :mode="manager"
        :book="designBook"
        :folder="editFolder"
        :subject="filters.subject"
        :books="books"
        :archived="archived"
        :folders="folders"
        @close="manager = undefined"
        @design="design"
        @saved="saved"
        @reload="load"
      />
      <Modal
        v-if="destination"
        class="studio-manager"
        :title="zh ? '移动 ' + picks.size + ' 道错题' : 'Move notes'"
        @close="destination = false"
      >
        <div class="studio-menu">
          <button v-for="f in folders" :key="f.id" @click="moveTo(f)">
            {{ f.name || t.unfiled }}
          </button>
        </div>
      </Modal>
      <ExportPdf
        v-if="exportOpen"
        :notes="exportNotes"
        :title="currentBook ? bookName(filters.subject) : t.allQuestions"
        @close="endBatch"
        @exported="endBatch"
      />
      <div v-if="undo?.name" class="studio-toast" role="status">
        {{ zh ? '已移入「' + undo.name + '」' : 'Moved to ' + undo.name
        }}<button :disabled="moving" @click="revert"><Undo2 />{{ zh ? '撤销' : 'Undo' }}</button>
      </div>
      <BookTransition v-if="flip" v-bind="flip" @switch="switchView" @done="finish" />
    </template>
    <div
      v-if="data || error"
      v-show="!organizing || !currentBook || !!error"
      ref="panel"
      class="book-list"
      :inert="!!flip"
    >
      <header class="book-result line wrap" v-if="data && !error">
        <div class="row wrap summary-counts" aria-live="polite">
          <h2>
            {{
              folder !== undefined
                ? folder || t.unfiled
                : t.allQuestions
            }}
          </h2>
        </div>
        <StartReview
          v-if="data.total && filters.status !== 'mastered' && (data.reviewTotal ?? summary.pending) > 0"
          :filters="filters"
          :disabled="busy"
          class="primary"
          :title="t.practice.filters"
          >{{ filtered ? t.practice.title : t.beginReview }}</StartReview
        >
        <RouterLink
          v-else-if="!busy && data.items.length"
          class="primary"
          :to="{
            name: 'detail',
            params: { id: data.items[0].id },
            query: { from: route.fullPath, retry: '1' },
          }"
        >
          <RotateCcw />{{ t.tryAgain }}
        </RouterLink>
      </header>
      <section class="panel notebook-panel" :aria-busy="busy">
        <BookToolbar
          :filters="filters"
          :cards="cards"
          @change="change"
          @reset="reset"
          @toggle-view="setView"
          v-slot="{ reset: clearFilters }"
        >
          <div
            v-if="filtered || filters.status || filters.order"
            class="line filter-result"
            aria-live="polite"
          >
            <small v-if="data && !error && (filtered || filters.status)">{{
              lang === 'zh'
                ? '筛选结果 · ' + data.total + ' 道'
                : data.total + (data.total === 1 ? ' result' : ' results')
            }}</small>
            <button class="link" @click="clearFilters">
              {{ t.reset }}
            </button>
          </div>
        </BookToolbar>
        <div v-if="error" class="empty stack">
          <p role="alert">{{ error }}</p>
          <button class="link" @click="load">{{ t.retry }}</button>
        </div>
        <template v-else-if="data">
          <div v-if="currentBook && data.items.length" class="studio-batch row wrap">
            <template v-if="batch">
              <button class="link" @click="togglePage">
                {{ pagePicked ? (zh ? '取消本页' : 'Deselect page') : zh ? '全选本页' : 'Select page' }}
              </button>
              <small>{{ zh ? '已选 ' + picks.size + ' 道' : picks.size + ' selected' }}</small>
            </template>
            <small v-else-if="folders.length" class="row"
              ><GripVertical />{{ zh ? '拖动题目到上方文件夹归类' : 'Drag a note into a folder' }}</small
            >
            <div class="studio-batch-actions row wrap">
              <button
                v-if="batch && folders.length"
                class="secondary"
                :disabled="!picks.size || moving || exporting"
                @click="destination = true"
              >
                {{ zh ? '移动到…' : 'Move to…' }}
              </button>
              <button
                v-if="batch"
                class="secondary"
                :disabled="!picks.size || moving || exporting"
                @click="openExport"
              >
                <FileDown />{{
                  exporting ? (zh ? '读取中…' : 'Loading…') : zh ? '导出 PDF' : 'Export PDF'
                }}
              </button>
              <button
                v-if="folders.length || batch"
                class="link"
                @click="batch ? endBatch() : (batch = true)"
              >
                {{ batch ? t.cancel : zh ? '批量移动' : 'Move multiple' }}
              </button>
              <button v-if="!batch" class="link" @click="openExport">
                <FileDown />{{ zh ? '导出 PDF' : 'Export PDF' }}
              </button>
            </div>
          </div>
          <NoteItems
            v-if="data.items.length"
            :folders="currentBook && folders.length ? folders : undefined"
            :batch="batch"
            :picks="picks"
            @toggle="toggle"
            @drag="dragged = $event"
            @end="dragged = undefined"
            :key="data.items.map((item) => item.id).join(',')"
            :items="data.items"
            :today="data.today"
            :cards="cards"
          />
          <div v-else-if="currentBook && !summary.count && !busy" class="empty stack">
            <span>{{
              data.overview.total ? (lang === 'zh' ? '这里还没有错题' : 'No notes here yet') : t.emptyBook
            }}</span>
            <button class="link" @click="addNote"><Plus />{{ t.add }}</button>
          </div>
          <div v-else class="empty">
            {{ data.overview.total ? t.empty : t.emptyBook }}
          </div>
        </template>
      </section>
      <BookPages
        v-if="data?.total && !error"
        :page="page"
        :size="pageSize"
        :total="data.total"
        @pick="pick"
      />
    </div>
    <div v-else class="page-skeleton" role="status" :aria-label="t.loading">
      <i v-for="n in 5" :key="n"></i>
    </div>
  </div>
</template>
