<script setup lang="ts">
import { ChevronRight, NotebookPen, Upload } from 'lucide-vue-next';
import { open, t } from '../state';
</script>
<template>
  <div class="choices">
    <button type="button" class="choice choice-upload" @click="open('photo')">
      <span class="entry-icon"><Upload aria-hidden="true" /></span>
      <span class="choice-copy">
        <strong>{{ t.uploadEntry }}</strong>
        <small class="choice-caption">{{ t.uploadEntryText }}</small>
      </span>
      <ChevronRight class="choice-arrow" aria-hidden="true" />
    </button>
    <button type="button" class="choice choice-write" @click="open('edit')">
      <span class="entry-icon"><NotebookPen aria-hidden="true" /></span>
      <span class="choice-copy">
        <strong>{{ t.writeEntry }}</strong>
        <small class="choice-caption">{{ t.writeEntryText }}</small>
      </span>
      <ChevronRight class="choice-arrow" aria-hidden="true" />
    </button>
  </div>
</template>
