<script setup lang="ts">
import { Check } from 'lucide-vue-next';
import { ref } from 'vue';
import Modal from '../Modal.vue';
import { api, lang, t, failure } from '../state';
import { cloths } from './bookArt';
const props = defineProps<{ subject: string }>();
const emit = defineEmits<{ close: []; saved: [name: string] }>();
const name = ref(''),
  color = ref(2),
  error = ref(''),
  saving = ref(false);
const colors = ['松绿', '藏蓝', '梅紫', '陶红', '海蓝', '苔绿'];
async function save() {
  const value = name.value.trim();
  if (!value || saving.value) return;
  if (
    props.subject ? value === '未分类' : !(/^[\p{L}\p{N} ·-]+$/u.test(value) && /[\p{L}\p{N}]/u.test(value))
  ) {
    error.value =
      lang.value === 'zh'
        ? '请换一个名称，可使用文字和数字。'
        : 'Choose another name using letters and numbers.';
    return;
  }
  saving.value = true;
  try {
    await api(
      '/notes/sections',
      'POST',
      props.subject ? { subject: props.subject, name: value } : { subject: value, cloth: color.value },
    );
    emit('saved', value);
  } catch (e) {
    error.value = failure(e);
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Modal
    class="wb-maker"
    :title="
      subject ? (lang === 'zh' ? '新建分类' : 'New folder') : lang === 'zh' ? '新增学科' : 'Add subject'
    "
    :busy="saving"
    :error="error"
    @close="emit('close')"
  >
    <form id="section-form" class="stack" @submit.prevent="save">
      <label class="field"
        >{{ subject ? t.folders : t.subject
        }}<input
          required
          v-model="name"
          autofocus
          :maxlength="subject ? 40 : 12"
          :disabled="saving"
          @input="error = ''"
          :placeholder="
            subject
              ? lang === 'zh'
                ? '例如，集合与逻辑'
                : 'Geometry'
              : lang === 'zh'
                ? '例如，生物'
                : 'Biology'
          "
      /></label>
      <div
        v-if="!subject"
        class="wb-kind"
        role="group"
        :aria-label="lang === 'zh' ? '书皮颜色' : 'Cover color'"
      >
        <button
          type="button"
          v-for="(tone, i) in cloths"
          :key="tone"
          :style="{ '--tone': tone }"
          :disabled="saving"
          :aria-pressed="color === i"
          :aria-label="lang === 'zh' ? colors[i] : ['Pine', 'Navy', 'Plum', 'Clay', 'Ocean', 'Moss'][i]"
          @click="color = i"
        >
          <Check v-if="color === i" />
        </button>
      </div>
    </form>
    <template #foot>
      <button class="secondary" :disabled="saving" @click="emit('close')">{{ t.cancel }}</button>
      <button class="primary" form="section-form" :disabled="saving || !name.trim()">
        {{
          subject ? (lang === 'zh' ? '创建分类' : 'Create folder') : lang === 'zh' ? '添加到书架' : 'Add book'
        }}
      </button>
    </template>
  </Modal>
</template>
