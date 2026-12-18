<script setup lang="ts">
import { chatOpen, t } from '../state';
import TutorAvatar from './TutorAvatar.vue';
</script>

<template>
  <button
    class="tutor-button"
    type="button"
    :title="t.tutor"
    :aria-label="t.tutor + ' · ' + t.tutorLabel"
    :aria-controls="chatOpen ? 'chat' : undefined"
    :aria-expanded="chatOpen"
    @click="chatOpen = true"
  >
    <TutorAvatar />
    <span>{{ t.tutorLabel }}</span>
  </button>
</template>
