<script setup lang="ts">
import { defineAsyncComponent, watchEffect } from 'vue';
import { useRoute } from 'vue-router';
import { chatOpen, current, dialog, notice, t, tutorId, user } from './state';
import { useLayoutStore } from './stores/layout';
import ConfirmDialog from './components/ConfirmDialog.vue';
import { confirmation } from './confirm';
import AppShell from './components/AppShell.vue';
import ThemeSwitch from './components/ThemeSwitch.vue';

const Chat = defineAsyncComponent(() => import('./Chat.vue'));
const Editor = defineAsyncComponent(() => import('./Editor.vue'));
const Question = defineAsyncComponent(() => import('./Question.vue'));
const route = useRoute();
const layout = useLayoutStore();

watchEffect(() => {
  document.title = layout.pageTitle ? layout.pageTitle + ' · ' + t.value.brand : t.value.brand;
});
</script>

<template>
  <div class="wg" :class="{ 'account-bg': route.meta.guest, 'with-tutor': chatOpen && !dialog }">
    <template v-if="route.meta.guest">
      <ThemeSwitch compact class="guest-theme" />
      <main><RouterView :key="route.fullPath" /></main>
    </template>
    <template v-else-if="user">
      <AppShell><RouterView :key="route.name === 'book' ? 'book' : route.fullPath.split('#')[0]" /></AppShell>
      <Editor v-if="dialog?.type === 'edit'" :initial="dialog.initial" />
      <Question v-else-if="dialog" :input="dialog" />
      <Chat v-else-if="chatOpen" :key="current?.id || tutorId" />
    </template>
    <ConfirmDialog v-if="confirmation" />
    <div v-if="notice" class="toast" role="status">{{ notice }}</div>
  </div>
</template>
