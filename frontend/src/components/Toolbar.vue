<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import { Search } from 'lucide-vue-next';
import { t, dialog, chatOpen, user } from '../state';
import CreateMenu from './CreateMenu.vue';
import ThemeSwitch from './ThemeSwitch.vue';
import AppBrand from './AppBrand.vue';
import GlobalSearch from './GlobalSearch.vue';
defineProps<{ small: boolean }>();
const route = useRoute();
const searching = ref(false);
const initial = computed(() => Array.from(user.value?.name || user.value?.email || '')[0]?.toUpperCase());
const ios = /Mac|iPhone|iPad/.test(navigator.platform);
function keys(e: KeyboardEvent) {
  if (
    e.isComposing ||
    e.defaultPrevented ||
    dialog.value ||
    chatOpen.value ||
    document.querySelector('dialog[open]')
  )
    return;
  const isText =
    e.target instanceof HTMLElement &&
    (e.target.matches('textarea,input,select') || e.target.isContentEditable);
  if (
    ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') ||
    (!isText && e.key === '/' && !e.altKey && !e.ctrlKey && !e.metaKey)
  ) {
    e.preventDefault();
    searching.value = true;
  }
}
watch(
  () => route.fullPath,
  () => {
    searching.value = false;
  },
);
onMounted(() => {
  window.addEventListener('keydown', keys);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', keys);
});
</script>
<template>
  <header class="shell-header">
    <slot />
    <RouterLink class="mobile-brand" to="/" :aria-label="t.brand"><AppBrand /></RouterLink>
    <div class="tool-actions row">
      <button
        class="search-trigger"
        :title="t.shell.search"
        :aria-label="t.shell.search"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k /"
        @click="searching = true"
      >
        <Search /><span>{{ t.shell.search }}</span
        ><kbd>{{ ios ? '⌘ K' : 'Ctrl K' }}</kbd>
      </button>
      <i></i>
      <ThemeSwitch compact />

      <CreateMenu v-if="small" />
      <RouterLink
        v-else
        class="avatar tool-account"
        :to="{ name: 'me' }"
        :aria-label="user?.name || t.me"
        :title="user?.name"
        >{{ initial }}</RouterLink
      >
    </div>
    <GlobalSearch v-if="searching" @close="searching = false" />
  </header>
</template>
