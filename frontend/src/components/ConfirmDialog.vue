<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { confirmation, answer } from '../confirm';
import { t } from '../state';
const popup = ref<HTMLDialogElement>();
onMounted(() => popup.value?.showModal());
onBeforeUnmount(() => {
  popup.value?.close();
  answer();
});
</script>
<template>
  <dialog
    class="confirm-dialog"
    ref="popup"
    role="alertdialog"
    aria-labelledby="confirm-message"
    @cancel.prevent="answer()"
    @click.self="answer()"
  >
    <h2 id="confirm-message">{{ confirmation?.message }}</h2>
    <div class="row confirm-actions">
      <button autofocus class="secondary" @click="answer()">{{ t.cancel }}</button>
      <button
        class="primary confirm-accept"
        :class="{ destructive: confirmation?.destructive }"
        @click="answer(true)"
      >
        {{ confirmation?.label }}
      </button>
    </div>
  </dialog>
</template>
