<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { xiaowenAssets } from '../assets/xiaowen';
import { chatOpen, t } from '../state';
import XiaowenImage from './XiaowenImage.vue';

// 与 assistant-avatar-wave.webp 的 12 帧 × 75ms 对齐；像手动一下，身体和页面保持静止。
const WAVE_MS = 920;
const waving = ref(false);
let timer: number | undefined;

function startWave() {
  if (waving.value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  waving.value = true;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    waving.value = false;
  }, WAVE_MS);
}
function stopWave() {
  window.clearTimeout(timer);
  waving.value = false;
}
onMounted(() => {
  // 预加载挥手帧，避免第一次悬停时卡顿。
  const preload = new Image();
  preload.src = xiaowenAssets.assistantAvatarWave;
});
onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <button
    class="tutor-button"
    type="button"
    :aria-label="t.tutor"
    :aria-controls="chatOpen ? 'chat' : undefined"
    :aria-expanded="chatOpen"
    @mouseenter="startWave"
    @mouseleave="stopWave"
    @focus="startWave"
    @blur="stopWave"
    @click="chatOpen = true"
  >
    <XiaowenImage
      class="tutorface"
      :name="waving ? 'assistantAvatarWave' : 'assistantAvatar'"
      :height="60"
      decorative
    />
    <span class="tutor-tip" aria-hidden="true">{{ t.tutor }}</span>
  </button>
</template>
