<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import * as echarts from 'echarts/core';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { SVGRenderer } from 'echarts/renderers';
echarts.use([GridComponent, TooltipComponent, BarChart, LineChart, PieChart, SVGRenderer]);
const props = defineProps<{ options: Record<string, unknown>; label: string; activeIndex?: number | null }>();
const emit = defineEmits<{ pick: [index: number]; hover: [index: number | null] }>();
const root = ref<HTMLElement>();
let chart: echarts.ECharts | undefined;
let firstRender = true;
const resize = new ResizeObserver(() => chart?.resize());
function syncHighlight() {
  if (!chart) return;
  chart.dispatchAction({ type: 'downplay', seriesIndex: 0 });
  if (typeof props.activeIndex === 'number')
    chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: props.activeIndex });
}
function render() {
  chart?.setOption(
    {
      animation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      animationDuration: 550,
      animationDurationUpdate: 350,
      animationEasing: 'cubicOut',
      animationEasingUpdate: 'cubicOut',
      tooltip: { trigger: 'item', renderMode: 'richText' },
      ...props.options,
    },
    { notMerge: firstRender },
  );
  firstRender = false;
  syncHighlight();
}
onMounted(() => {
  chart = echarts.init(root.value!, undefined, { renderer: 'svg' });
  chart.on('click', (s) => {
    if (s.componentType === 'series' && typeof s.dataIndex === 'number') emit('pick', s.dataIndex);
  });
  chart.on('mouseover', (s) => {
    if (s.componentType === 'series' && typeof s.dataIndex === 'number') emit('hover', s.dataIndex);
  });
  chart.on('globalout', () => emit('hover', null));
  resize.observe(root.value!);
  render();
});
watch(() => props.options, render);
watch(() => props.activeIndex, syncHighlight);
onBeforeUnmount(() => {
  resize.disconnect();
  chart?.dispose();
});
</script>
<template><div class="graph" role="group" :aria-label="label" ref="root" /></template>
