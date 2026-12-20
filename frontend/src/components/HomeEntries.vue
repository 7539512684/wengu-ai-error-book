<script setup lang="ts">
import { ChevronRight, ScanLine, SquarePen } from 'lucide-vue-next';
import { open, t } from '../state';
</script>
<template>
  <div class="quick-entries">
    <button type="button" class="quick-card smart" @click="open('photo')">
      <span class="quick-icon smart"><ScanLine aria-hidden="true" /></span>
      <span class="quick-text"
        ><b>{{ t.smartParse }}</b
        ><small>{{ t.smartParseHint }}</small></span
      >
      <ChevronRight class="quick-go" aria-hidden="true" />
    </button>
    <button type="button" class="quick-card direct" @click="open('edit')">
      <span class="quick-icon direct"><SquarePen aria-hidden="true" /></span>
      <span class="quick-text"
        ><b>{{ t.directEntry }}</b
        ><small>{{ t.directEntryHint }}</small></span
      >
      <ChevronRight class="quick-go" aria-hidden="true" />
    </button>
  </div>
</template>
