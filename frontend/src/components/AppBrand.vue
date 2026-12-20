<script setup lang="ts">
import { t } from '../state';
import { xiaowenAssets } from '../assets/xiaowen';
</script>

<template>
  <span class="brand">
    <img
      class="mark"
      :src="xiaowenAssets.logo"
      width="1087"
      height="787"
      alt=""
      aria-hidden="true"
      draggable="false"
    />
    <span class="brand-name">{{ t.shell.wordmark }}</span>
  </span>
</template>
