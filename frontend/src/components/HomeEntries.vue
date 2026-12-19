<script setup lang="ts">
import { ChevronRight, SquarePen, Upload } from 'lucide-vue-next';
import { open, t } from '../state';
</script>
<template>
  <div class="quick-entries">
    <button type="button" class="quick-card primary" @click="open('photo')">
      <span class="quick-icon"><Upload aria-hidden="true" /></span>
      <span class="quick-text"
        ><b>{{ t.uploadEntry }}</b
        ><small>{{ t.uploadHint }}</small></span
      >
      <ChevronRight class="quick-go" aria-hidden="true" />
    </button>
    <button type="button" class="quick-card" @click="open('edit')">
      <span class="quick-icon"><SquarePen aria-hidden="true" /></span>
      <span class="quick-text"
        ><b>{{ t.add }}</b
        ><small>{{ t.entryHint }}</small></span
      >
      <ChevronRight class="quick-go" aria-hidden="true" />
    </button>
  </div>
</template>
