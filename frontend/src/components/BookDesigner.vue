<script setup lang="ts">
import { computed, ref, shallowRef, onMounted, watch } from 'vue';
import { Check, Aperture, Layers, Orbit } from 'lucide-vue-next';
import { lang, t, api, failure } from '../state';
import Modal from '../Modal.vue';
import { jacket, inks, clamp, recommendedTone, loadPhoto, type Book } from './bookArt';
import { updateNode } from './library';

const props = defineProps<{ book?: Book; index: number; after?: string }>();
const emit = defineEmits<{ close: []; saved: [name: string, from: DOMRect] }>();
const zh = computed(() => lang.value === 'zh');
const labels = ['靛青', '麦黄', '松绿', '藤紫', '朱砂', '海蓝', '苔绿', '栗棕', '梅红', '炭黑'];
const modes = ['auto', 'geo', 'photo'] as const;
const name = ref(props.book?.name || ''),
  tone = ref(props.book?.tone ?? (props.book ? recommendedTone(props.book.name) : 6));
const mode = ref(props.book?.design || 'auto'),
  pattern = ref(props.book?.pattern || 0);
const error = ref(''),
  busy = ref(false),
  chosen = ref(!!props.book),
  sample = ref<HTMLElement>();
const image = shallowRef<HTMLImageElement>(),
  zoom = ref(1),
  x = ref(0.5),
  y = ref(0.5),
  angle = ref(19);
const crop = computed(() => {
  const img = image.value;
  if (!img || mode.value !== 'photo') return;
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 900;
  const scale = Math.max(600 / img.width, 900 / img.height) * zoom.value;
  const w = img.width * scale,
    h = img.height * scale;
  canvas.getContext('2d')!.drawImage(img, (600 - w) * x.value, (900 - h) * y.value, w, h);
  return canvas;
});
const art = computed(() =>
  jacket(
    {
      name: name.value.trim() || (zh.value ? '新学科' : 'Subject'),
      tone: tone.value,
      design: mode.value,
      pattern: pattern.value,
      count: 0,
      mastered: 0,
      addedToday: 0,
    },
    props.index,
    crop.value,
  ),
);
onMounted(async () => {
  if (props.book?.design === 'photo') {
    try {
      const img = await loadPhoto(props.book);
      if (!image.value) image.value = img;
    } catch (e) {
      error.value = failure(e);
    }
  }
});
watch(name, (v) => {
  if (!chosen.value) tone.value = v.trim() ? recommendedTone(v.trim()) : 6;
});
let drag: { x: number; y: number; u: number; v: number } | undefined;
function down(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0) return;
  sample.value!.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, u: x.value, v: y.value };
}
function move(e: PointerEvent) {
  if (!drag) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y,
    img = image.value;
  if (mode.value === 'photo' && img) {
    const scale = Math.max(600 / img.width, 900 / img.height) * zoom.value;
    x.value = clamp(drag.u - (dx * 600) / sample.value!.offsetWidth / Math.max(1, img.width * scale - 600));
    y.value = clamp(drag.v - (dy * 900) / sample.value!.offsetHeight / Math.max(1, img.height * scale - 900));
  } else angle.value = Math.min(76, Math.max(-18, 19 + dx * 0.62));
}
async function pick(e: Event) {
  const target = e.target as HTMLInputElement,
    file = target.files?.[0];
  target.value = '';
  if (!file) return;
  const url = URL.createObjectURL(file);
  busy.value = true;
  error.value = '';
  try {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12000000) throw Error();
    const img = new Image();
    img.src = url;
    await img.decode();
    image.value = img;
    zoom.value = 1;
    x.value = y.value = 0.5;
  } catch {
    error.value = zh.value
      ? '请选择 12 MB 以内的 JPG、PNG 或 WebP 图片。'
      : 'Choose a JPG, PNG or WebP up to 12 MB.';
  } finally {
    busy.value = false;
    URL.revokeObjectURL(url);
  }
}
async function save() {
  if (busy.value) return;
  const n = name.value.trim();
  if (!/^[\p{L}\p{N} ·-]{1,12}$/u.test(n) || !/[\p{L}\p{N}]/u.test(n)) {
    error.value = zh.value
      ? '请使用文字、数字、空格、短横线或间隔号。'
      : 'Use letters, numbers, spaces, dots or hyphens.';
    return;
  }
  if (mode.value === 'photo' && !crop.value) {
    error.value = zh.value ? '请先选择图片。' : 'Choose an image first.';
    return;
  }
  const body = {
    tone: tone.value,
    design: mode.value,
    pattern: pattern.value,
    photo: crop.value?.toDataURL('image/jpeg', 0.91),
  };
  busy.value = true;
  error.value = '';
  try {
    if (props.book) await updateNode(props.book, 'update', { ...body, name: n });
    else
      await api('/notes/sections', 'POST', {
        ...body,
        subject: n,
        after: props.after,
      });
    emit('saved', n, sample.value!.getBoundingClientRect());
  } catch (e) {
    error.value = failure(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    class="studio-designer"
    :title="book ? (zh ? '编辑书本' : 'Edit book') : zh ? '新建错题本' : 'New notebook'"
    :error="error"
    :busy="busy"
    @close="emit('close')"
  >
    <form id="studio-cover" @submit.prevent="save">
      <div class="studio-proof">
        <div
          class="studio-sample"
          ref="sample"
          :style="{
            '--cloth': art.base,
            '--dye': art.ivory,
            transform: 'rotateY(' + angle + 'deg) rotateZ(-3deg)',
          }"
          @pointerdown.prevent="down"
          @pointermove="move"
          @lostpointercapture="
            drag = undefined;
            angle = 19;
          "
        >
          <span>{{ name || (zh ? '新学科' : 'Subject') }}{{ t.book }}</span
          ><img draggable="false" :src="art.image" alt="" />
        </div>
        <small>{{
          mode === 'photo' && image
            ? zh
              ? '拖动图片调整裁剪范围'
              : 'Drag to crop'
            : zh
              ? '左右拖动查看书脊'
              : 'Drag to rotate'
        }}</small>
      </div>
      <fieldset class="studio-tools" :disabled="busy">
        <label class="field"
          >{{ zh ? '学科名称' : 'Subject'
          }}<input
            autofocus
            required
            v-model="name"
            maxlength="12"
            :placeholder="zh ? '例如，生物' : 'Biology'"
        /></label>
        <div class="field">
          {{ zh ? '书皮颜色' : 'Cover colour' }}
          <div class="studio-tones">
            <button
              type="button"
              v-for="(hex, i) in inks"
              :key="hex"
              :style="{ background: hex, color: i === 1 ? '#222' : '#fff' }"
              :aria-label="zh ? labels[i] : hex"
              :title="zh ? labels[i] : hex"
              :aria-pressed="tone === i"
              @click="
                chosen = true;
                tone = i;
              "
            >
              <Check v-if="tone === i" />
            </button>
          </div>
        </div>
        <div class="field">
          {{ zh ? '封面图案' : 'Artwork' }}
          <div class="studio-switch">
            <button
              v-for="(key, i) in modes"
              type="button"
              :key="key"
              :aria-pressed="mode === key"
              @click="
                mode = key;
                error = '';
              "
            >
              {{ zh ? ['学科插画', '几何艺术', '本地图片'][i] : ['Subject', 'Geometry', 'Photo'][i] }}
            </button>
          </div>
        </div>
        <div v-if="mode === 'photo'" class="field">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            :aria-label="zh ? '选择本地图片' : 'Choose photo'"
            @change="pick"
          />
          <label v-if="image" class="row"
            >{{ zh ? '缩放' : 'Zoom' }}<input v-model.number="zoom" type="range" min="1" max="3" step=".01"
          /></label>
          <small>{{ zh ? '保存时仅上传裁剪后的封面。' : 'Only the cropped photo is saved.' }}</small>
        </div>
        <div v-else-if="mode === 'geo'" class="studio-switch">
          <button
            type="button"
            v-for="(ic, i) in [Aperture, Layers, Orbit]"
            :key="i"
            :aria-pressed="pattern === i"
            @click="pattern = i"
          >
            <component :is="ic" />{{ zh ? ['花环', '方阵', '经纬'][i] : ['Floral', 'Square', 'Orbit'][i] }}
          </button>
        </div>
        <small v-else>{{ zh ? '根据学科名称自动匹配封面' : 'Matched to the subject name' }}</small>
      </fieldset>
    </form>
    <template #foot
      ><button class="secondary" :disabled="busy" @click="emit('close')">
        {{ t.cancel }}</button
      ><button form="studio-cover" class="primary" :disabled="busy || !name.trim()">
        {{ book ? (zh ? '保存修改' : 'Save') : zh ? '添加到书架' : 'Add to shelf' }}
      </button></template
    >
  </Modal>
</template>
