<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import * as echarts from 'echarts/core';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { SVGRenderer } from 'echarts/renderers';
echarts.use([GridComponent, TooltipComponent, BarChart, LineChart, PieChart, SVGRenderer]);
const props = defineProps<{ options: Record<string, unknown>; label: string }>();
const emit = defineEmits<{ pick: [index: number] }>();
const root = ref<HTMLElement>();
let chart: echarts.ECharts | undefined;
const font = getComputedStyle(document.body).fontFamily;
const resize = new ResizeObserver(() => chart?.resize());
function render() {
  chart?.setOption(
    {
      animation: false,
      textStyle: { fontFamily: font },
      tooltip: { trigger: 'item', renderMode: 'richText', textStyle: { fontFamily: font } },
      ...props.options,
    },
    true,
  );
}
onMounted(() => {
  chart = echarts.init(root.value!, undefined, { renderer: 'svg' });
  chart.on('click', (s) => {
    if (s.componentType === 'series') emit('pick', s.dataIndex);
  });
  resize.observe(root.value!);
  render();
});
watch(() => props.options, render);
onBeforeUnmount(() => {
  resize.disconnect();
  chart?.dispose();
});
</script>
<template><div class="graph" role="group" :aria-label="label" ref="root" /></template>
