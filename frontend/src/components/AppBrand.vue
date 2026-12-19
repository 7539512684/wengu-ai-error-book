<script setup lang="ts">
import { t } from '../state';
</script>

<template>
  <span class="brand">
    <img class="mark mark-light" src="/icons/wengu/emblem-light.png?v=1" width="40" height="40" alt="" />
    <img class="mark mark-dark" src="/icons/wengu/emblem-dark.png?v=2" width="40" height="40" alt="" />
    <span class="brand-name">{{ t.shell.wordmark }}</span>
  </span>
</template>
