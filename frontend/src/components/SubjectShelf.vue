<script setup lang="ts">
import { Plus } from 'lucide-vue-next';
import { subjectName, open, t, lang } from '../state';
import { subjectColor, type Overview } from '../model';

defineProps<{ info: Overview; selected: string; small: boolean }>();
defineEmits<{ select: [subject: string] }>();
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
    <div v-if="info.subjects.length" class="shelf">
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
