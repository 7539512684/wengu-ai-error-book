<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ArrowUp,
  ArrowDown,
  GripVertical,
  Ellipsis,
  Palette,
  ListOrdered,
  Archive,
  Trash2,
  FileText,
  Pencil,
  Check,
  Combine,
  Plus,
  Folder as FolderIcon,
} from 'lucide-vue-next';
import { lang, t, api, failure, notify } from '../state';
import type { SubjectBook, Folder, LibraryNode } from '../model';
import { jacket } from './bookArt';
import { swatches } from '../stores/covers';
import { updateNode, reorder, exportBook, reorderArray } from './library';
import Modal from '../Modal.vue';
const props = defineProps<{
  mode: 'books' | 'menu' | 'folders' | 'folder';
  book?: SubjectBook;
  folder?: Folder;
  subject: string;
  books: SubjectBook[];
  archived: SubjectBook[];
  folders: Folder[];
}>();
const emit = defineEmits<{
  close: [];
  design: [book: SubjectBook];
  saved: [change?: { subject?: string; folder?: string; previous?: string; focus?: string }];
  reload: [];
}>();
type Panel = typeof props.mode | 'archive' | 'remove' | 'merge' | 'delete';
const panel = ref<Panel>(props.mode),
  zh = computed(() => lang.value === 'zh');
const book = ref(props.book),
  folder = ref(props.folder),
  archived = ref(false),
  target = ref('');
const label = ref(''),
  tone = ref(0),
  error = ref(''),
  busy = ref(false);
const rows = ref<LibraryNode[]>([]);
const orderFolders = computed(() => panel.value === 'folders');
const list = computed(() =>
  orderFolders.value ? props.folders.filter((f) => f.name) : archived.value ? props.archived : props.books,
);
const dragging = ref(-1),
  over = ref(-1);
const menus = [
  ['edit', Palette, '修改封面与名称', 'Edit cover and name'],
  ['books', ListOrdered, '调整书架顺序', 'Reorder books'],
  ['export', FileText, '导出错题', 'Export notes'],
  ['archive', Archive, '归档书本', 'Archive'],
  ['remove', Trash2, '删除书本', 'Delete book'],
] as const;
watch(
  [list, panel],
  () => {
    rows.value = list.value.slice();
  },
  { immediate: true },
);
watch(panel, () => {
  target.value = '';
  error.value = '';
});
function chooseFolder(f?: Folder) {
  folder.value = f;
  panel.value = 'folder';
  label.value = f?.name || '';
  tone.value =
    f?.tone ??
    (f
      ? Math.max(
          0,
          props.folders.findIndex((a) => a.id === f.id),
        ) % 10
      : (props.folders.length - 1) % 10);
}
if (props.mode === 'folder') chooseFolder(props.folder);
const title = computed(() => {
  const name = book.value?.name || '';
  const labels: Record<Panel, string[]> = {
    books: ['管理书架', 'Manage shelf'],
    menu: [name + '错题本', name],
    folders: ['管理分类', 'Manage folders'],
    folder: folder.value ? ['编辑分类', 'Edit folder'] : ['新建分类', 'New folder'],
    archive: ['归档' + name + '错题本', 'Archive ' + name],
    remove: ['删除' + name + '错题本', 'Delete ' + name],
    merge: ['合并分类', 'Merge folders'],
    delete: ['删除分类', 'Delete folder'],
  };
  return labels[panel.value][zh.value ? 0 : 1];
});
const choices = computed(() =>
  panel.value === 'merge'
    ? props.folders.filter((f) => f.name && f.id !== folder.value?.id)
    : props.books.filter((b) => b.id !== book.value?.id),
);
async function perform(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await fn();
  } catch (e) {
    error.value = failure(e);
  } finally {
    busy.value = false;
  }
}
function menu(key: (typeof menus)[number][0]) {
  const b = book.value!;
  if (key === 'edit') emit('design', b);
  else if (key === 'export')
    perform(async () => {
      await exportBook(b.name);
      emit('close');
    });
  else panel.value = key;
}
function shift(from: number, to: number) {
  if (archived.value || from < 0 || to === from || to < 0 || to >= rows.value.length) return;
  dragging.value = over.value = -1;
  perform(async () => {
    const prev = rows.value.slice();
    await reorder(prev, from, to);
    rows.value = reorderArray(prev, from, to);
    emit('reload');
  });
}
function restore(n: LibraryNode) {
  perform(async () => {
    await updateNode(n, 'restore');
    emit('saved', { focus: n.name });
    notify(zh.value ? '书本已恢复' : 'Book restored');
  });
}
function save() {
  perform(async () => {
    const f = folder.value,
      b = book.value;
    if (panel.value === 'folder') {
      const name = label.value.trim();
      if (!name || name === '未分类') {
        error.value = zh.value ? '请换一个分类名称。' : 'Choose another name.';
        return;
      }
      if (f) await updateNode(f, 'update', { name, tone: tone.value });
      else
        await api('/notes/sections', 'POST', {
          name,
          subject: props.subject,
          tone: tone.value,
        });
      emit('saved', { folder: f ? name : undefined, previous: f?.name });
      notify(zh.value ? (f ? '分类已更新' : '已创建「' + name + '」，可拖入题目') : 'Folder saved');
    } else if (panel.value === 'merge' || panel.value === 'delete') {
      const dest = props.folders.find((item) =>
        panel.value === 'merge' ? item.id === target.value : !item.name,
      );
      if (!dest || !f) throw Error('invalid');
      await updateNode(f, 'remove', { target: dest.id });
      emit('saved', { folder: dest.name, previous: f.name });
      notify(zh.value ? '已转到「' + (dest.name || t.value.unfiled) + '」' : 'Folder updated');
    } else if (b) {
      await updateNode(b, panel.value, { target: target.value });
      emit('saved', {
        subject: props.subject === b.name ? '' : undefined,
        focus: props.books.find((n) => n.id !== b.id)?.name,
      });
      notify(
        zh.value ? (panel.value === 'archive' ? '书本已归档' : '书本已删除，错题已保留') : 'Shelf updated',
      );
    }
  });
}
</script>
<template>
  <Modal class="studio-manager" :title="title" :busy="busy" :error="error" @close="emit('close')">
    <div v-if="panel === 'books' || panel === 'folders'">
      <div v-if="!orderFolders" class="studio-switch">
        <button :aria-pressed="!archived" @click="archived = false">
          {{ zh ? '书架' : 'Shelf' }} · {{ books.length }}
        </button>
        <button :aria-pressed="archived" @click="archived = true">
          {{ zh ? '已归档' : 'Archived' }} · {{ props.archived.length }}
        </button>
      </div>
      <div v-if="!rows.length" class="empty">
        {{ archived ? (zh ? '暂无归档的书本' : 'No archived books') : zh ? '暂无分类' : 'No folders' }}
      </div>
      <TransitionGroup name="studio-order" tag="div">
        <div
          v-for="(n, i) in rows"
          :key="n.id || n.name"
          class="studio-line"
          :class="{ over: over === i }"
          :draggable="!archived && !busy"
          @dragstart="
            dragging = i;
            $event.dataTransfer?.setData('text/plain', n.name);
          "
          @dragover.prevent="over = i"
          @dragleave="over = -1"
          @drop.prevent="shift(dragging, i)"
          @dragend="dragging = over = -1"
        >
          <GripVertical v-if="!archived" class="studio-grip" />
          <FolderIcon v-if="orderFolders" :fill="swatches[n.tone ?? i % 10][0]" stroke-width="1" />
          <img v-else :src="jacket(n as SubjectBook, i).image" alt="" draggable="false" />
          <b>{{ n.name }}</b><small>{{ n.count }} {{ t.problemCount }}</small>
          <button v-if="archived" class="link" @click="restore(n)">
            {{ zh ? '恢复' : 'Restore' }}
          </button>
          <div v-else class="row">
            <button
              class="iconbtn"
              :aria-label="zh ? '上移' : 'Up'"
              :disabled="i === 0 || busy"
              @click="shift(i, i - 1)"
            >
              <ArrowUp />
            </button>
            <button
              class="iconbtn"
              :aria-label="zh ? '下移' : 'Down'"
              :disabled="i === rows.length - 1 || busy"
              @click="shift(i, i + 1)"
            >
              <ArrowDown />
            </button>
            <button
              v-if="orderFolders"
              class="iconbtn"
              :aria-label="(zh ? '编辑' : 'Edit ') + n.name"
              @click="chooseFolder(n)"
            >
              <Pencil />
            </button>
            <button
              v-else
              class="iconbtn"
              :aria-label="(zh ? '管理' : 'Manage ') + n.name"
              @click="
                book = n as SubjectBook;
                panel = 'menu';
              "
            >
              <Ellipsis />
            </button>
          </div></div
      ></TransitionGroup>
    </div>
    <div v-else-if="panel === 'menu'" class="studio-menu">
      <button
        v-for="[key, ic, cn, en] in menus"
        :key="key"
        :class="{ danger: key === 'remove' }"
        :disabled="busy || ((key === 'archive' || key === 'remove') && books.length === 1)"
        @click="menu(key)"
      >
        <component :is="ic" />{{ zh ? cn : en }}
      </button>
      <small v-if="books.length === 1">{{
        zh ? '归档或删除前，请先新增或恢复另一本书。' : 'Add or restore another book first.'
      }}</small>
    </div>
    <template v-else-if="panel === 'folder'">
      <form id="studio-folder" @submit.prevent="save" class="stack">
        <label class="field"
          >{{ zh ? '分类名称' : 'Folder name'
          }}<input
            v-model="label"
            required
            autofocus
            maxlength="40"
            :placeholder="zh ? '例如，概率与统计' : 'Probability'"
        /></label>
        <div class="studio-tones">
          <button
            type="button"
            v-for="([hex, cn, en], i) in swatches"
            :key="hex"
            :style="{ background: hex }"
            :aria-label="zh ? cn : en"
            :aria-pressed="tone === i"
            @click="tone = i"
          >
            <Check v-if="tone === i" />
          </button>
        </div>
      </form>
      <div v-if="folder" class="row wrap">
        <button v-if="props.folders.length > 2" class="link" @click="panel = 'merge'">
          <Combine />{{ zh ? '合并分类' : 'Merge' }}
        </button>
        <button class="link danger" @click="panel = 'delete'">
          <Trash2 />{{ zh ? '删除分类' : 'Delete' }}
        </button>
      </div>
    </template>
    <template v-else>
      <p v-if="panel === 'archive'">
        {{
          zh
            ? '书本从书架收起，题目仍在全部错题中。可在管理书架中恢复。'
            : 'Notes remain in All notes. Restore this book in Manage shelf.'
        }}
      </p>
      <p v-else-if="panel === 'delete'">
        {{
          zh
            ? '删除「' + folder?.name + '」后，' + folder?.count + ' 道题将转到未分类，保留知识点标签。'
            : 'Move notes to Unfiled and keep all tags.'
        }}
      </p>
      <p v-else-if="panel === 'remove'">
        {{
          zh
            ? '将删除这本书和分类。已有的 ' + book?.count + ' 道题会转入接收书本的未分类。'
            : 'This removes the book and folders. Notes transfer to Unfiled in the chosen book.'
        }}
      </p>
      <label v-if="panel === 'merge' || (panel === 'remove' && book?.count)" class="field">
        {{ zh ? (panel === 'merge' ? '将「' + folder?.name + '」合并到' : '将错题转移到') : 'Move to' }}
        <select v-model="target" required>
          <option value="">{{ t.choose }}</option>
          <option v-for="n in choices" :key="n.id" :value="n.id">
            {{ n.name }}
          </option>
        </select>
      </label>
    </template>
    <template #foot>
      <template v-if="panel === 'books' || panel === 'folders'">
        <button v-if="panel === 'folders'" class="link" @click="chooseFolder()">
          <Plus />{{ zh ? '新建分类' : 'New folder' }}
        </button>
        <small v-else>{{ archived ? '' : zh ? '拖动行可调整顺序' : 'Drag to reorder' }}</small>
        <button class="primary" :disabled="busy" @click="emit('close')">
          {{ zh ? '完成' : 'Done' }}
        </button>
      </template>
      <template v-else-if="panel !== 'menu'">
        <button class="secondary" :disabled="busy" @click="emit('close')">
          {{ t.cancel }}
        </button>
        <button
          v-if="panel === 'folder'"
          class="primary"
          form="studio-folder"
          :disabled="busy || !label.trim()"
        >
          {{ zh ? (folder ? '保存修改' : '创建分类') : 'Save' }}
        </button>
        <button
          v-else
          class="primary"
          @click="save"
          :disabled="busy || (!target && (panel === 'merge' || (panel === 'remove' && !!book?.count)))"
        >
          {{
            zh
              ? {
                  merge: '确认合并',
                  archive: '确认归档',
                  remove: book?.count ? '转移并删除' : '确认删除',
                  delete: '确认删除',
                }[panel]
              : 'Confirm'
          }}
        </button>
      </template>
    </template>
  </Modal>
</template>
