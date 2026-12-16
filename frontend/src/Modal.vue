<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { X } from 'lucide-vue-next';
import { t } from './state';
defineProps<{ title: string; busy?: boolean; error?: string }>();
defineEmits<{ close: [] }>();
const el = ref<HTMLDialogElement>();
onMounted(() => el.value?.showModal());
onBeforeUnmount(() => el.value?.close());
</script>
<template>
  <dialog ref="el" :aria-label="title" @cancel.prevent="!busy && $emit('close')">
    <div class="line dialoghdr">
      <div class="row modal-title">
        <slot name="icon" />
        <h2>{{ title }}</h2>
      </div>
      <button type="button" class="iconbtn" :aria-label="t.close" :disabled="busy" @click="$emit('close')">
        <X />
      </button>
    </div>
    <div class="stack padded modal-body"><slot /></div>
    <div class="dialogfoot stack">
      <div v-if="error" role="alert" class="mini-hint danger">{{ error }}</div>
      <div class="line wrap"><slot name="foot" /></div>
    </div>
  </dialog>
</template>
