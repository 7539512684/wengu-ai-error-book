<script setup lang="ts">
import { t } from '../state';
import LoginIllustration from './LoginIllustration.vue';
</script>

<template>
  <div class="login-showcase">
    <p class="showcase-slogan">{{ t.loginSloganLead }}<span class="showcase-mark"
      ><svg class="showcase-marker" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true" focusable="false"
        ><path
          d="M5 16C31 10 56 12 83 8c29-4 60 1 87-3 11-1 20 1 26-1l-2 9c-20 3-42 1-66 5-29 4-56 1-82 4-16 2-31-1-43 0Z"
          fill="#BCE6E1"
        /></svg
      ><span class="showcase-mark-text">{{ t.loginSloganMark }}</span></span
    >{{ t.loginSloganTail }}</p>
    <LoginIllustration />
    <p class="showcase-caption">{{ t.loginCaption }}</p>
  </div>
</template>
