<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowRight, LoaderCircle } from 'lucide-vue-next';
import { Button as TButton } from 'tdesign-vue-next/es/button';
import { api, failure, notify, t } from '../state';

const props = defineProps<{
  filters: Record<string, string>;
  returnTo?: string;
  today?: boolean;
  first?: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{ empty: []; busy: [state: boolean] }>();
const route = useRoute(),
  router = useRouter();
const busy = ref(false);
async function start() {
  if (busy.value || props.disabled) return;
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(props.filters))
    if (val && !['status', 'order'].includes(key)) params.set(key, val);
  const origin = route.fullPath;
  busy.value = true;
  emit('busy', true);
  try {
    const todayPath = '/reviews/today' + (props.first ? '?first=' + encodeURIComponent(props.first) : '');
    const result = await api<{ id?: string }>(props.today ? todayPath : '/reviews?' + params, 'POST');
    if (route.fullPath !== origin) return;
    if (!result.id) {
      notify(t.value.practice.empty);
      emit('empty');
      return;
    }
    await router.push({
      name: 'practice',
      params: { round: result.id },
      query: { from: props.returnTo || origin },
    });
  } catch (e) {
    notify(failure(e));
    if (props.today && e instanceof Error && e.message === 'stale') emit('empty');
  } finally {
    busy.value = false;
    emit('busy', false);
  }
}
</script>
<template>
  <t-button
    type="button"
    class="review-start"
    variant="text"
    theme="default"
    :disabled="busy || props.disabled"
    @click="start"
  >
    <slot>{{ t.practice.start }}</slot><LoaderCircle v-if="busy" class="spinning" /><ArrowRight v-else />
  </t-button>
</template>
