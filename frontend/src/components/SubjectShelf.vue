<script setup lang="ts">
import { Check, PaintRoller, Plus, X } from 'lucide-vue-next';
import { ref, nextTick, watch } from 'vue';
import { swatches, useCovers } from '../stores/covers';
import { subjectName, open, t, lang } from '../state';
import { subjectColor, type Overview } from '../model';

const props = defineProps<{ info: Overview; selected: string; small: boolean }>();
defineEmits<{ select: [subject: string] }>();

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
  <section class="shelf-section" aria-labelledby="shelf-heading">
    <div class="line shelf-heading">
      <div class="row wrap">
        <h2 id="shelf-heading">{{ t.bookshelf }}</h2>
        <small v-if="info.subjects.length"
          >{{ info.subjects.length }}
          {{ lang === 'en' && info.subjects.length === 1 ? 'subject' : t.shelfCount }}</small
        >
        <button v-if="selected" class="link all-subjects" @click="$emit('select', '')">
          {{ t.listAll }}
        </button>
      </div>
      <Teleport to="#page-actions" :disabled="!small"
        ><button class="primary" @click="open('edit', { subject: selected })">
          <Plus />{{ t.add }}
        </button></Teleport
      >
    </div>
    <div v-if="info.subjects.length && !small" class="shelf volumes">
      <div
        v-for="book in info.subjects"
        :key="book.name"
        class="volume"
        :style="{ '--cover': covers.tone(book.name) }"
        @focusout="leaveBook"
        @keydown.esc="escapePalette"
      >
        <button
          type="button"
          class="shelf-book"
          :aria-label="subjectName(book.name)"
          :aria-pressed="selected === book.name"
          @click="$emit('select', selected === book.name ? '' : book.name)"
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
          </span>
          <strong
            ><Check v-if="selected === book.name" aria-hidden="true" />{{ subjectName(book.name) }}</strong
          >
          <small>{{ book.count }} {{ lang === 'en' && book.count === 1 ? 'note' : t.problemCount }}</small>
        </button>
        <button
          class="paint-cover"
          type="button"
          :aria-expanded="editing === book.name"
          :aria-label="
            lang === 'zh' ? '调整' + book.name + '封面颜色' : 'Change ' + subjectName(book.name) + ' cover'
          "
          @click="edit($event, book.name)"
        >
          <PaintRoller />
        </button>
        <div
          v-if="editing === book.name"
          class="cover-picker"
          role="group"
          :aria-label="lang === 'zh' ? '封面颜色' : 'Cover color'"
        >
          <div class="line">
            <b>{{ subjectName(book.name) }}</b>
            <button type="button" :aria-label="t.close" @click="dismiss"><X /></button>
          </div>
          <div class="line">
            <button
              v-for="([color, zh, en], i) in swatches"
              :key="color"
              type="button"
              :style="{ background: color }"
              :aria-label="lang === 'zh' ? zh : en"
              :aria-pressed="covers.tone(book.name) === color"
              @click="
                covers.setTone(book.name, i);
                dismiss();
              "
            >
              <Check v-if="covers.tone(book.name) === color" />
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
