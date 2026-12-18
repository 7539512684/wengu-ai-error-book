import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { user } from '../state';

export const swatches = [
  ['#ffca98', '杏橙', 'Apricot', '#d77939'],
  ['#f5d5ff', '淡紫', 'Lilac', '#ae70bc'],
  ['#bbeef0', '浅青', 'Aqua', '#289898'],
  ['#bcf887', '嫩绿', 'Lime', '#6d9d3b'],
  ['#f9f284', '柠黄', 'Lemon', '#b89820'],
  ['#cbd8ff', '雾蓝', 'Mist blue', '#637fc8'],
  ['#efc5b1', '陶土', 'Clay', '#a56241'],
  ['#bcebd4', '薄荷', 'Mint', '#369165'],
  ['#ffbfcf', '桃粉', 'Rose', '#c15a77'],
  ['#b6dfff', '天蓝', 'Sky', '#3a85bc'],
  ['#dcdad4', '暖灰', 'Stone', '#807c71'],
] as const;
const defaults: Record<string, number> = {
  数学: 0,
  英语: 1,
  物理: 2,
  化学: 3,
  语文: 4,
  地理: 5,
  历史: 6,
  生物: 7,
  政治: 8,
  科学: 9,
  其他: 10,
};

export const useCovers = defineStore('covers', () => {
  const choices = ref<Record<string, number>>({});
  const key = () => 'wengu-covers:' + user.value?.id;
  watch(
    () => user.value?.id,
    (id) => {
      choices.value = {};
      if (!id) return;
      try {
        const stored = JSON.parse(localStorage.getItem(key()) || '{}');
        for (const subject of Object.keys(stored || {})) {
          const index = stored?.[subject];
          if (Number.isInteger(index) && swatches[index]) choices.value[subject] = index;
        }
      } catch {
        /* Ignore unreadable display preferences. */
      }
    },
    { immediate: true },
  );

  const swatch = (subject: string, fallback = 10) =>
    swatches[choices.value[subject] ?? defaults[subject]] ?? swatches[fallback];
  const tone = (subject: string, fallback = 10) => swatch(subject, fallback)[0];
  // Small markers need more contrast against paper than a full-size cover.
  const accent = (subject: string) => swatch(subject)[3];
  function setTone(subject: string, index: number) {
    choices.value[subject] = index;
    try {
      localStorage.setItem(key(), JSON.stringify(choices.value));
    } catch {
      /* Keep the in-memory choice when storage is disabled. */
    }
  }
  return { tone, accent, setTone };
});
