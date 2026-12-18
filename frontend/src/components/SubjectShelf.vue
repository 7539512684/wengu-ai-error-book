<script setup lang="ts">
import { Check, PaintRoller, Plus, X, Folders, Ellipsis } from 'lucide-vue-next';
import { ref, computed, nextTick, watch } from 'vue';
import { swatches, useCovers } from '../stores/covers';
import { subjectName, open, t, lang } from '../state';
import { updateNode } from './library';
import { failure, notify } from '../state';
import { subjectColor, type Overview, type Folder } from '../model';

const props = defineProps<{
  info: Overview;
  selected: string;
  small: boolean;
  folder?: string;
  folders?: Folder[];
  changes?: Map<string, number>;
}>();
const emit = defineEmits<{
  select: [subject: string];
  classify: [name?: string];
  create: [];
  manage: [folder?: Folder];
  reload: [];
  reorder: [from: number, to: number];
  drop: [folder: Folder];
}>();
const source = ref(-1),
  target = ref(-1);
function clear() {
  source.value = target.value = -1;
}
function hover(e: DragEvent, i: number) {
  if (source.value !== -1 && !groups.value[i].name) return;
  if (source.value < 0 && !e.dataTransfer?.types.includes('application/x-wengu-note')) return;
  e.preventDefault();
  target.value = i;
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
}
function dropped(e: DragEvent, i: number) {
  if (target.value === i) {
    if (source.value >= 0) emit('reorder', source.value, i);
    else if (e.dataTransfer?.types.includes('application/x-wengu-note')) emit('drop', groups.value[i]);
  }
  clear();
}
function shade(book: Folder & { key: string; defaultTone: number }) {
  return book.tone != null ? swatches[book.tone][0] : covers.tone(book.key, book.defaultTone);
}
async function paint(book: Folder & { key: string }, i: number) {
  dismiss();
  if (!book.id) {
    covers.setTone(book.key, i);
    return;
  }
  try {
    await updateNode(book, 'update', { tone: i });
    emit('reload');
  } catch (e) {
    notify(failure(e));
  }
}
const groups = computed(() => {
  const folders = [...(props.folders ?? [])];
  for (const [name, count] of props.changes ?? []) {
    if (count > 0 && !folders.some((f) => f.name === name))
      folders.splice(
        Math.max(
          0,
          folders.findIndex((f) => !f.name),
        ),
        0,
        { name, count: 0, mastered: 0 },
      );
  }
  return folders.map((f, i) => ({
    ...f,
    delta: props.changes?.get(f.name) ?? 0,
    proposed: !!props.changes && !f.id,
    key: JSON.stringify([props.selected, f.name]),
    label: f.name || t.value.unfiled,
    defaultTone: f.name ? i % 10 : 10,
  }));
});

const covers = useCovers();
const editing = ref('');
let trigger: HTMLButtonElement | undefined;
function leaveBook(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) editing.value = '';
}
function dismiss() {
  editing.value = '';
  trigger?.focus({ preventScroll: true });
}
function escapePalette(event: KeyboardEvent) {
  if (!editing.value) return;
  event.stopPropagation();
  dismiss();
}
async function edit(event: MouseEvent, subject: string) {
  trigger = event.currentTarget as HTMLButtonElement;
  editing.value = editing.value === subject ? '' : subject;
  await nextTick();
  trigger.parentElement
    ?.querySelector<HTMLButtonElement>('.cover-picker [aria-pressed=true]')
    ?.focus({ preventScroll: true });
}
watch(
  () => [props.selected, props.small, props.info],
  () => {
    editing.value = '';
  },
);
</script>
<template>
  <section class="shelf-section" :class="{ 'suggestion-shelf': !!changes }" aria-labelledby="shelf-heading">
    <div class="line shelf-heading">
      <div v-if="!small" class="wb-heading">
        <h2 id="shelf-heading">{{ t.folders }}</h2>
        <small
          >{{ groups.filter((f) => f.name && !f.proposed).length }}
          {{ lang === 'zh' ? '个知识点' : 'topics' }}</small
        >
        <small v-if="groups.some((f) => f.proposed)" class="topic-new">
          {{
            lang === 'zh'
              ? '建议新建 ' + groups.filter((f) => f.proposed).length + ' 个'
              : groups.filter((f) => f.proposed).length + ' suggested'
          }}
        </small>
        <button v-if="!changes" class="wb-create" @click="$emit('create')">
          <Plus />{{ lang === 'zh' ? '新建分类' : 'New folder' }}
        </button>
        <button v-if="!changes" class="wb-create" @click="emit('manage')">
          <Folders />{{ lang === 'zh' ? '管理分类' : 'Manage folders' }}
        </button>
      </div>
      <button
        v-if="!small && !changes && folder !== undefined"
        class="link all-subjects"
        @click="$emit('classify')"
      >
        <X />{{ lang === 'zh' ? '全部分类' : 'All topics' }}
      </button>
      <div v-if="small" class="row wrap">
        <h2 id="shelf-heading">{{ t.bookshelf }}</h2>
        <small v-if="info.subjects.length"
          >{{ info.subjects.length }}
          {{ lang === 'en' && info.subjects.length === 1 ? 'subject' : t.shelfCount }}</small
        >
        <button v-if="selected" class="link all-subjects" @click="$emit('select', '')">
          <X />{{ t.listAll }}
        </button>
      </div>
      <Teleport to="#page-actions" v-if="small"
        ><button class="primary" @click="open('edit', { subject: selected })">
          <Plus />{{ t.add }}
        </button></Teleport
      >
    </div>
    <div v-if="!small" class="shelf volumes">
      <div
        v-for="(book, index) in groups"
        :key="book.key"
        class="volume"
        :data-topic="book.name"
        :class="{
          'studio-receive': target === index && source === -1,
          'studio-over': target === index && source !== -1,
        }"
        @dragover="hover($event, index)"
        @dragleave="
          !($event.currentTarget as HTMLElement).contains($event.relatedTarget as Node | null) &&
          (target = -1)
        "
        @drop.prevent="dropped($event, index)"
        :style="{
          '--cover': shade(book),
          '--delay': Math.min(index, 6) * 25 + 'ms',
        }"
        @focusout="leaveBook"
        @keydown.esc="escapePalette"
      >
        <button
          type="button"
          :draggable="!changes && !!book.name"
          :aria-disabled="!!changes"
          @dragstart="
            source = index;
            $event.dataTransfer?.setData('text/plain', book.label);
          "
          @dragend="clear"
          class="shelf-book"
          :aria-label="book.label"
          :title="book.label"
          :aria-pressed="!changes && folder === book.name"
          @click="!changes && $emit('classify', folder === book.name ? undefined : book.name)"
        >
          <span class="volume-cover" aria-hidden="true">
            <span class="leaf rear"></span><span class="leaf inner"></span>
            <svg class="jacket" viewBox="0 0 114 160">
              <path
                fill="var(--cover)"
                stroke="#0000000a"
                stroke-width="1.3"
                d="M12 0H102Q114 0 114 12V57C114 66 104 65 104 75V108C104 117 114 117 114 126V148Q114 160 102 160H12Q0 160 0 148V12Q0 0 12 0Z"
              />
              <path
                transform="translate(11 12)"
                fill="none"
                stroke="#332d27"
                opacity=".72"
                stroke-linejoin="round"
                d="M1 2Q5 .7 10 3Q15 .7 19 2V16Q15 14.8 10 17Q5 14.8 1 16ZM10 3V17M3.6 5.8L7.5 6.4M3.6 8.8L6.6 9.3M12.6 6.4L16.5 5.8M12.7 9.4L16.2 8.8M12.6 12.3L15 11.8"
              />
            </svg>
            <span class="cover-tick"><Check /></span>
          </span>
          <strong>{{ book.label }}</strong>
          <small>
            <template v-if="book.proposed">{{ lang === 'zh' ? '新建' : 'New' }}</template>
            <template v-else
              >{{ book.count }} {{ lang === 'en' && book.count === 1 ? 'note' : t.problemCount }}</template
            >
            <b v-if="book.delta" class="topic-delta">{{ book.delta > 0 ? '+' : '' }}{{ book.delta }}</b>
          </small>
        </button>
        <button
          v-if="!changes"
          class="paint-cover"
          type="button"
          :aria-expanded="editing === book.key"
          :aria-label="
            lang === 'zh' ? '调整' + book.label + '文件夹颜色' : 'Change ' + book.label + ' folder color'
          "
          @click="edit($event, book.key)"
        >
          <PaintRoller />
        </button>
        <button
          v-if="!changes && book.name"
          class="studio-folder-edit"
          :aria-label="(lang === 'zh' ? '管理' : 'Manage ') + book.label"
          @click="emit('manage', book)"
        >
          <Ellipsis />
        </button>
        <div
          v-if="!changes && editing === book.key"
          class="cover-picker"
          role="group"
          :aria-label="lang === 'zh' ? '封面颜色' : 'Cover color'"
        >
          <div class="line">
            <b>{{ book.label }}</b>
            <button type="button" :aria-label="t.close" @click="dismiss">
              <X />
            </button>
          </div>
          <div class="line">
            <button
              v-for="([color, zh, en], i) in swatches"
              :key="color"
              type="button"
              :style="{ background: color }"
              :aria-label="lang === 'zh' ? zh : en"
              :aria-pressed="shade(book) === color"
              @click="paint(book, i)"
            >
              <Check v-if="shade(book) === color" />
            </button>
          </div>
        </div>
      </div>
    </div>
    <div v-else-if="info.subjects.length" class="shelf">
      <button
        v-for="book in [{ name: '', count: info.total }, ...info.subjects]"
        :key="book.name"
        type="button"
        :class="['shelf-book', { 'all-book': !book.name }]"
        :aria-pressed="selected === book.name"
        :aria-label="book.name ? subjectName(book.name) : t.listAll"
        :style="{ '--subject': subjectColor(book.name) }"
        @click="$emit('select', selected === book.name ? '' : book.name)"
      >
        <strong>{{ book.name ? subjectName(book.name) : t.allLabel }}</strong>
        <span>{{ book.count }} {{ lang === 'en' && book.count === 1 ? 'note' : t.problemCount }}</span>
      </button>
    </div>
    <div v-else class="panel empty shelf-empty">{{ t.noBooks }}</div>
  </section>
</template>
