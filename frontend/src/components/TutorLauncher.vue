<script setup lang="ts">
import { chatOpen, t } from '../state';
import XiaowenImage from './XiaowenImage.vue';
</script>

<template>
  <button
    class="tutor-button"
    type="button"
    :title="t.tutor"
    :aria-label="t.tutor"
    :aria-controls="chatOpen ? 'chat' : undefined"
    :aria-expanded="chatOpen"
    @click="chatOpen = true"
  >
    <XiaowenImage class="tutorface" name="assistantAvatar" :height="46" decorative />
    <span class="tutor-tip" aria-hidden="true">{{ t.tutor }}</span>
  </button>
</template>
