<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import { Plus, SquarePen, ChevronRight } from 'lucide-vue-next';
import { t, open } from '../state';
import { entries } from './entryTypes';
const props = defineProps<{ rail?: boolean }>();
const route = useRoute();
const menu = ref<HTMLDialogElement>(),
  trigger = ref<HTMLButtonElement>(),
  menuOpen = ref(false);
function align() {
  const rect = trigger.value?.getBoundingClientRect();
  if (!rect || !menu.value) return;
  if (props.rail) {
    menu.value.style.top = Math.min(rect.bottom + 8, Math.max(12, window.innerHeight - 298)) + 'px';
    menu.value.style.left = rect.left + 'px';
  } else menu.value.style.setProperty('--anchor', Math.max(12, window.innerWidth - rect.right) + 'px');
}
async function create() {
  if (menu.value?.open) return;
  menuOpen.value = true;
  await nextTick();
  align();
  menu.value?.showModal();
}
function choose(kind: 'photo' | 'text' | 'edit') {
  menu.value?.close();
  const subject = String(route.query.subject || '');
  const folder = route.query.unfiled === '1' ? '' : String(route.query.folder || '') || null;
  open(kind, subject ? { subject, folder } : {});
}

watch(
  () => route.fullPath,
  () => menu.value?.close(),
);
onMounted(() => window.addEventListener('resize', align));
onBeforeUnmount(() => {
  window.removeEventListener('resize', align);
  menu.value?.close();
});
</script>
<template>
  <button
    class="new-trigger"
    :class="rail ? 'rail-add' : 'iconbtn'"
    ref="trigger"
    aria-haspopup="dialog"
    :aria-expanded="menuOpen"
    :title="rail ? t.add : t.shell.create"
    :aria-label="t.shell.create"
    @click="create"
  >
    <template v-if="rail"
      ><Plus /><span>{{ t.add }}</span></template
    ><SquarePen v-else />
  </button>
  <dialog
    class="create-menu"
    :class="{ 'rail-menu': rail }"
    ref="menu"
    :aria-label="t.shell.create"
    @close="menuOpen = false"
    @click.self="menu?.close()"
  >
    <div v-if="menuOpen">
      <h2>{{ t.shell.create }}</h2>
      <button
        v-for="[title, caption, kind, icon] in entries"
        :key="kind"
        :aria-label="t[title]"
        @click="choose(kind)"
      >
        <component :is="icon" /><span
          ><b>{{ t[title] }}</b
          ><small>{{ t[caption] }}</small></span
        ><ChevronRight />
      </button>
    </div>
  </dialog>
</template>
