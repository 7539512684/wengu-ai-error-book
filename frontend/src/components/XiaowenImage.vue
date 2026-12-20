<script setup lang="ts">
import { computed } from 'vue';
import { xiaowenAssets, xiaowenSizes, type XiaowenName } from '../assets/xiaowen';

const props = withDefaults(
  defineProps<{
    /** 语义化素材名，例如 assistantAvatar / welcome / celebrate */
    name: XiaowenName;
    /** 只给 size 时按等比高度渲染（宽度自动），也可用 width / height 精确控制 */
    size?: number | string;
    width?: number | string;
    height?: number | string;
    /** 非装饰性图片必填，用于读屏描述 */
    alt?: string;
    /** 纯装饰图片默认隐藏于读屏与无障碍树 */
    decorative?: boolean;
  }>(),
  { decorative: true },
);

const cssSize = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);
const size = computed(() => xiaowenSizes[props.name]);
const style = computed(() => {
  const result: Record<string, string> = {};
  if (props.width !== undefined && props.height !== undefined) {
    result.width = cssSize(props.width);
    result.height = cssSize(props.height);
  } else if (props.width !== undefined) {
    result.width = cssSize(props.width);
    result.height = 'auto';
  } else {
    result.height = cssSize(props.height ?? props.size ?? '1em');
    result.width = 'auto';
  }
  return result;
});
</script>
<template>
  <img
    class="xiaowen-image"
    :src="xiaowenAssets[name]"
    :width="size[0]"
    :height="size[1]"
    :alt="decorative ? '' : alt"
    :aria-hidden="decorative ? 'true' : undefined"
    draggable="false"
    :style="style"
  />
</template>
<style scoped>
.xiaowen-image {
  display: inline-block;
  flex: none;
  object-fit: contain;
  object-position: center;
  vertical-align: middle;
  user-select: none;
}
</style>
