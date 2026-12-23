<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { chatOpen, lang, t, localDate, api, user, current } from '../state';
import { useMaxWidth } from '../useNotes';
import { useLayoutStore } from '../stores/layout';
import type { Summary } from '../model';
import Sidebar from './Sidebar.vue';
import Toolbar from './Toolbar.vue';
import TaskQueue from './TaskQueue.vue';
import TutorLauncher from './TutorLauncher.vue';
const layout = useLayoutStore(),
  route = useRoute(),
  main = ref<HTMLElement>();
const narrow = useMaxWidth(1060),
  tight = useMaxWidth(1190),
  mini = computed(() => narrow.value || (chatOpen.value && tight.value)),
  day = computed(() => layout.today);
const titleInBar = computed(() => ['home', 'book', 'detail', 'stats'].includes(String(route.name)));
const dayLabel = computed(() =>
  new Intl.DateTimeFormat(lang.value === 'zh' ? 'zh-CN' : 'en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
    .format(new Date(day.value))
    .replace('星期', '\u2002星期'),
);
function toggle() {
  layout.collapsed = !layout.collapsed;
}
// The notebook and Today publish their fresh overview. Other routes may be opened directly.
watch(
  [() => route.fullPath, () => current.value?.version, () => layout.revision, day],
  async (_path, _old, clean) => {
    if (route.name === 'book' || route.name === 'home' || (route.name === 'detail' && !current.value)) return;
    const ctrl = new AbortController(),
      uid = user.value?.id;
    clean(() => ctrl.abort());
    try {
      const path = '/notes?limit=1&preview=review';
      const data = await api<Summary>(path, 'GET', undefined, ctrl.signal);
      if (!ctrl.signal.aborted && user.value?.id === uid) layout.publishSummary(data);
    } catch {
      /* A failed count request must not block the active page. */
    }
  },
  { immediate: true },
);
function refreshDay() {
  layout.today = localDate();
}
const clock = window.setInterval(refreshDay, 60000);
onMounted(() => {
  refreshDay();
  document.addEventListener('visibilitychange', refreshDay);
});
onBeforeUnmount(() => {
  window.clearInterval(clock);
  document.removeEventListener('visibilitychange', refreshDay);
});
</script>
<template>
  <div
    class="workspace"
    :class="{
      'is-collapsed': layout.collapsed || (mini && chatOpen),
      'home-workspace': route.name === 'home',
    }"
  >
    <a href="#main-content" class="skip-link" @click.prevent="main?.focus()">{{ t.skipToContent }}</a>
    <Sidebar :mini="mini || layout.collapsed" :auto-mini="mini" @toggle="toggle" />
    <div class="workspace-body">
      <Toolbar>
        <div class="page-heading" v-if="titleInBar">
          <h1>{{ layout.pageTitle }}</h1>
          <time v-if="route.name === 'home'" :datetime="day">{{ dayLabel }}</time>
          <TaskQueue />
        </div>
      </Toolbar>
      <main id="main-content" ref="main" tabindex="-1">
        <div v-if="!titleInBar" class="page-heading">
          <h1 v-if="!titleInBar">{{ layout.pageTitle }}</h1>
          <TaskQueue v-if="!titleInBar" />
        </div>
        <slot />
      </main>
    </div>
    <TutorLauncher v-if="!chatOpen && route.name != null" />
  </div>
</template>
