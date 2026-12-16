<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { lang, t, localDate, api, user, current } from '../state';
import { useLayoutStore } from '../stores/layout';
import type { Summary } from '../model';
import Sidebar from './Sidebar.vue';
import MobileNav from './MobileNav.vue';
import Toolbar from './Toolbar.vue';
import TutorLauncher from './TutorLauncher.vue';
const layout = useLayoutStore(),
  route = useRoute(),
  main = ref<HTMLElement>();
const media = matchMedia('(max-width:1060px)'),
  mobile = matchMedia('(max-width:760px)');
const mini = ref(media.matches),
  small = ref(mobile.matches),
  day = computed(() => layout.today);
const dayLabel = computed(() =>
  new Intl.DateTimeFormat(lang.value === 'zh' ? 'zh-CN' : 'en-US', {
    weekday: small.value && lang.value === 'en' ? undefined : 'long',
    month: small.value && lang.value === 'en' ? 'short' : 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
    .format(new Date(day.value))
    .replace('星期', '\u2002星期'),
);
function resize() {
  mini.value = media.matches;
  small.value = mobile.matches;
}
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
      const path = small.value ? '/notes?limit=1' : '/notes?limit=1&preview=review';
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
  media.addEventListener('change', resize);
  mobile.addEventListener('change', resize);
});
onBeforeUnmount(() => {
  window.clearInterval(clock);
  document.removeEventListener('visibilitychange', refreshDay);
  media.removeEventListener('change', resize);
  mobile.removeEventListener('change', resize);
});
</script>
<template>
  <div
    class="workspace"
    :class="{ 'is-collapsed': layout.collapsed, 'home-workspace': route.name === 'home' }"
  >
    <a href="#main-content" class="skip-link" @click.prevent="main?.focus()">{{ t.skipToContent }}</a>
    <Sidebar v-if="!small" :mini="mini || layout.collapsed" :auto-mini="mini" @toggle="toggle" />
    <div class="workspace-body">
      <Toolbar :small="small">
        <div class="page-heading" v-if="route.name === 'home' && !small">
          <h1>{{ layout.pageTitle }}</h1>
          <time :datetime="day">{{ dayLabel }}</time>
        </div>
      </Toolbar>
      <main id="main-content" ref="main" tabindex="-1">
        <div v-if="route.name !== 'home' || small" class="page-heading">
          <h1>{{ layout.pageTitle }}</h1>
          <time v-if="route.name === 'home'" :datetime="day">{{ dayLabel }}</time>
          <div id="page-actions"></div>
        </div>
        <slot />
      </main>
    </div>
    <MobileNav v-if="small" />
    <TutorLauncher v-else />
  </div>
</template>
