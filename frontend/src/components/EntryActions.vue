<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next';
import { open, t } from '../state';
import { entries } from './entryTypes';
</script>
<template>
  <div class="choices">
    <button
      v-for="[label, hint, kind, icon] in entries"
      :key="kind"
      type="button"
      class="choice"
      :class="'choice-' + kind"
      :aria-label="t[label]"
      @click="open(kind)"
    >
      <span class="entry-icon"><component :is="icon" aria-hidden="true" /></span>
      <span
        ><strong>{{ t[label] }}</strong
        ><small class="choice-caption">{{ t[hint] }}</small></span
      >
      <ChevronRight class="choice-arrow" aria-hidden="true" />
    </button>
  </div>
</template>
