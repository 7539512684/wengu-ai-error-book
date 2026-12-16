<script setup lang="ts">
import { Moon, Sun } from 'lucide-vue-next';
import { t } from '../state';
import { useLayoutStore } from '../stores/layout';

defineProps<{ compact?: boolean }>();
const layout = useLayoutStore();
</script>

<template>
  <button
    type="button"
    :class="compact ? 'iconbtn' : 'rail-link'"
    role="switch"
    :aria-checked="layout.isDark"
    :aria-label="t.darkMode"
    :title="layout.isDark ? t.switchLight : t.switchDark"
    :disabled="layout.savingTheme || layout.signingOut"
    @click="layout.toggleTheme"
  >
    <Sun v-if="compact && layout.isDark" aria-hidden="true" />
    <Moon v-else aria-hidden="true" />
    <template v-if="!compact">
      <span>{{ t.darkMode }}</span>
      <span class="switch-track" aria-hidden="true"></span>
    </template>
  </button>
</template>
