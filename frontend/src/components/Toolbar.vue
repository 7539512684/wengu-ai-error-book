<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRoute } from 'vue-router';
import { Search } from 'lucide-vue-next';
import { t, dialog, chatOpen } from '../state';
import AppBrand from './AppBrand.vue';
import GlobalSearch from './GlobalSearch.vue';
// The bar keeps the page heading and search. Theme lives in Profile and the account entry
// stays in the sidebar, so nothing else belongs here.
defineProps<{ small: boolean }>();
const route = useRoute();
const searching = ref(false);
const trigger = ref<HTMLButtonElement>();
const ios = /Mac|iPhone|iPad/.test(navigator.platform);
let returnTo: HTMLElement | null = null;
function openSearch() {
  if (route.name === 'stats') return;
  const active = document.activeElement;
  returnTo =
    active instanceof HTMLElement && active !== document.body ? active : (trigger.value ?? null);
  searching.value = true;
}
function closeSearch(restoreFocus = true) {
  searching.value = false;
  if (!restoreFocus) return;
  const target = returnTo?.isConnected ? returnTo : trigger.value;
  nextTick(() => target?.focus());
}
function keys(e: KeyboardEvent) {
  if (
    route.name === 'stats' ||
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
    openSearch();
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
        v-if="route.name !== 'stats'"
        ref="trigger"
        class="search-trigger"
        :title="t.shell.search"
        :aria-label="t.shell.search"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k /"
        @click="openSearch"
      >
        <Search /><span>{{ t.shell.search }}</span
        ><kbd>{{ ios ? '⌘ K' : 'Ctrl K' }}</kbd>
      </button>
    </div>
    <GlobalSearch v-if="searching" @close="closeSearch" />
  </header>
</template>
