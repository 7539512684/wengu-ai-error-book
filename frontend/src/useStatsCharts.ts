import { computed, type Ref } from 'vue';
import { useLayoutStore } from './stores/layout';
import { causeName, subjectName, t } from './state';
import { subjectColor, type Stats } from './model';

export function useStatsCharts(data: Ref<Stats | undefined>) {
  const layout = useLayoutStore();
  const colors = computed(() =>
    layout.isDark
      ? { label: '#b5b5bb', ink: '#f4f4ff', line: '#5aafff', bg: '#343436', paper: '#222225' }
      : { label: '#68686d', ink: '#222225', line: '#0777dc', bg: '#eef0f7', paper: '#fff' },
  );
  const axis = computed(() => ({
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: colors.value.label, margin: 12, fontSize: 13 },
  }));
  const trend = computed(() => {
    const c = colors.value,
      days = data.value?.days || [];
    const compact = days.length > 12;
    return {
      grid: { left: 31, top: 32, bottom: 33, right: 24 },
      xAxis: {
        ...axis.value,
        type: 'category',
        boundaryGap: days.length === 1,
        data: days.map((d) => d.name.slice(5).replace('-', '/')),
        axisLabel: { ...axis.value.axisLabel, hideOverlap: true },
      },
      yAxis: {
        ...axis.value,
        type: 'value',
        minInterval: 1,
        splitNumber: 4,
        splitLine: { lineStyle: { color: c.bg, type: 'dashed' } },
      },
      series: [
        {
          type: 'line',
          name: t.value.trend,
          data: days.map((d) => d.count),
          symbol: 'circle',
          symbolSize: compact ? 7 : 11,
          showAllSymbol: days.length <= 35,
          lineStyle: { width: 3, color: c.line },
          itemStyle: { color: c.paper, borderWidth: 3, borderColor: c.line },
          label: { show: !compact, fontSize: 13, color: c.line, distance: 7, fontWeight: 600 },
          labelLayout: { hideOverlap: true },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: c.line + '46' },
                { offset: 1, color: c.line + '04' },
              ],
            },
          },
          emphasis: { scale: 1.4 },
          color: c.line,
        },
      ],
    };
  });
  const ring = computed(() => ({
    series: [
      {
        type: 'pie',
        radius: ['67%', '92%'],
        label: { show: false },
        padAngle: 1.8,
        data: data.value?.subjects.map((s) => ({
          name: subjectName(s.name),
          value: s.count,
          itemStyle: { color: subjectColor(s.name) },
        })),
      },
    ],
  }));
  const bars = computed(() => {
    const c = colors.value;
    return {
      grid: { left: 2, right: 33, top: 2, bottom: 2, containLabel: true },
      xAxis: { type: 'value', show: false },
      yAxis: {
        ...axis.value,
        type: 'category',
        inverse: true,
        data: data.value?.causes.map((r) => causeName(r.name)),
        axisLabel: { ...axis.value.axisLabel, color: c.ink, fontSize: 13, margin: 10 },
      },
      series: [
        {
          type: 'bar',
          name: t.value.category,
          data: data.value?.causes.map((r) => r.count),
          barMaxWidth: 14,
          showBackground: true,
          backgroundStyle: { color: c.bg, borderRadius: 7 },
          itemStyle: {
            borderRadius: 7,
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 1,
              y2: 0,
              colorStops: [
                { offset: 0, color: c.line },
                { offset: 1, color: layout.isDark ? '#428ee7' : '#559deb' },
              ],
            },
          },
          label: { show: true, position: 'right', distance: 10, color: c.ink, fontWeight: 600 },
        },
      ],
    };
  });
  return { trend, ring, bars };
}
