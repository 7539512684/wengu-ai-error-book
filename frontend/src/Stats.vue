<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  BarChart3,
  BookMarked,
  CalendarPlus,
  CalendarDays,
  CheckCheck,
  Clock3,
  Target,
  ChevronRight,
  PlayCircle,
  RefreshCw,
} from 'lucide-vue-next';
import { t, api, failure, localDate, subjectName, lang, open } from './state';
import type { Stats } from './model';
import { useCovers } from './stores/covers';
import { useLayoutStore } from './stores/layout';
import { useStatsCharts } from './useStatsCharts';
import Chart from './Chart.vue';
import ReviewAdvice from './components/ReviewAdvice.vue';
const covers = useCovers();
const layout = useLayoutStore();
const route = useRoute(),
  router = useRouter();
const today = localDate(),
  since = (n: number) => localDate(Date.now() - (n - 1) * 86400000);
const from = String(route.query.from || since(7)),
  to = String(route.query.to || today);
const custom = ref(to !== today || ![since(7), since(30)].includes(from));
const start = ref(from),
  end = ref(to),
  error = ref(''),
  validation = ref(''),
  data = ref<Stats>();
const controller = new AbortController();
const addedDay = computed(() => layout.summaryDay || layout.today);
const { trend, ring, bars } = useStatsCharts(data);
const rangeLabel = computed(() => {
  const format = (d: string) =>
    new Date(d).toLocaleDateString(lang.value === 'zh' ? 'zh-CN' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: d.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
      timeZone: 'UTC',
    });
  return from === to ? format(to) : format(from) + ' — ' + format(to);
});
function change(a: string, b: string, exact = false) {
  if (!a || !b || a > b || Date.parse(b) - Date.parse(a) > 365 * 86400000) {
    validation.value = t.value.rangeError;
    return;
  }
  validation.value = '';
  custom.value = exact;
  start.value = a;
  end.value = b;
  if (from !== a || to !== b) router.replace({ path: '/stats', query: { from: a, to: b } });
}
async function load() {
  error.value = '';
  try {
    data.value = await api<Stats>(
      '/stats?' + new URLSearchParams({ from, to }),
      'GET',
      undefined,
      controller.signal,
    );
  } catch (e) {
    if (!controller.signal.aborted) error.value = failure(e);
  }
}
onMounted(load);
onBeforeUnmount(() => controller.abort());
const link = (key = '', value = '') => ({
  path: '/notebooks',
  query: key === 'day' ? { from: value, to: value } : { from, to, ...(key ? { [key]: value } : {}) },
});
function visit(key: string, value?: string) {
  if (value) router.push(link(key, value));
}
const ratio = (count: number, total: number) => (total ? Math.round((100 * count) / total) : 0);
const cards = computed(() => {
  const { total, mastered } = data.value || { total: 0, mastered: 0 };
  return [
    {
      label: t.value.shell.addedToday,
      value: layout.overview?.addedToday ?? 0,
      icon: CalendarPlus,
      theme: 'today',
      to: { path: '/notebooks', query: { from: addedDay.value, to: addedDay.value } },
    },
    { label: t.value.recorded, value: total, icon: BookMarked, theme: 'saved', to: link() },
    {
      label: t.value.mastered,
      value: mastered,
      icon: CheckCheck,
      theme: 'learned',
      to: link('status', 'mastered'),
    },
    {
      label: t.value.review,
      value: total - mastered,
      icon: Clock3,
      theme: 'pending',
      to: link('status', 'review'),
    },
    { label: t.value.rate, value: ratio(mastered, total), icon: Target, theme: 'rate', to: null },
  ];
});
</script>
<template>
  <div class="stats-page">
    <div class="line wrap stats-heading">
      <div class="row wrap">
        <h2>{{ t.overview }}</h2>
        <small>{{ rangeLabel }}</small>
      </div>
      <div class="tabs period-tabs">
        <button
          v-for="n in [7, 30]"
          :key="n"
          type="button"
          class="tab"
          :aria-pressed="!custom && from === since(n) && to === today"
          :class="{ on: !custom && from === since(n) && to === today }"
          @click="change(since(n), today)"
        >
          {{ n === 7 ? t.last7 : t.last30 }}
        </button>
        <button
          class="tab"
          :aria-pressed="custom"
          :class="{ on: custom }"
          @click="
            custom = !custom;
            validation = '';
          "
        >
          <CalendarDays />{{ t.custom }}
        </button>
      </div>
    </div>
    <form v-if="custom" class="period-form row wrap" @submit.prevent="change(start, end, true)">
      <label class="field">{{ t.start }}<input type="date" required v-model="start" /></label>
      <label class="field">{{ t.end }}<input type="date" required v-model="end" /></label>
      <button class="primary">{{ t.apply }}</button><small v-if="validation" class="danger" role="alert">{{
        validation
      }}</small>
    </form>
    <div v-if="error" class="panel stack empty">
      <span role="alert">{{ error }}</span><button class="link" @click="load"><RefreshCw />{{ t.retry }}</button>
    </div>
    <div class="stats-loading" v-else-if="!data" role="status" :aria-label="t.loading">
      <div v-for="i in 7" :key="i" class="panel"></div>
    </div>
    <template v-else>
      <RouterLink
        class="resume-review line"
        v-if="data.resume?.id"
        :to="{ name: 'practice', params: { round: data.resume.id }, query: { from: route.fullPath } }"
      >
        <span class="row"><PlayCircle />{{ t.practice.resume }}</span>
        <span class="row">{{ data.resume.finished }} / {{ data.resume.total }} <ChevronRight /></span>
      </RouterLink>
      <section v-if="!data.total" class="panel empty stack empty-stats">
        <span class="metric-icon"><BarChart3 /></span>
        <h2>{{ t.noStats }}</h2>
        <div class="row wrap">
          <button v-if="from !== since(30) || to !== today" class="secondary" @click="change(since(30), today)">
            {{ t.last30 }}
          </button>
          <button class="primary" @click="open('edit')">{{ t.add }}<ChevronRight /></button>
        </div>
      </section>
      <div v-else class="stats">
        <div class="metric-grid wide" :aria-label="t.practice.measure">
          <component
            v-for="card in cards"
            :is="card.to ? 'RouterLink' : 'div'"
            :key="card.theme"
            :to="card.to || undefined"
            class="panel metric"
            :class="'metric-' + card.theme"
          >
            <span class="metric-icon"><component :is="card.icon" /></span>
            <div>
              <small>{{ card.label }}</small><strong>{{ card.value }}<span v-if="!card.to">%</span></strong>
            </div>
          </component>
        </div>
        <section class="panel stat-block wide">
          <div class="line wrap">
            <h2>{{ t.practice.day }} <small v-if="lang === 'zh'">（道）</small></h2>
            <small>{{ t.drill }}</small>
          </div>
          <Chart :options="trend" :label="t.trend" @pick="(i) => visit('day', data?.days[i]?.name)" />
        </section>
        <section id="subjects" v-section class="panel stat-block">
          <h2>{{ t.distribution }}</h2>
          <div class="dist">
            <div class="ring">
              <Chart
                :options="ring"
                :label="t.distribution"
                @pick="(i) => visit('subject', data?.subjects[i]?.name)"
              />
              <div class="ring-label">
                <strong>{{ data.total }}</strong><small>{{ t.recorded }}</small>
              </div>
            </div>
            <div class="legend">
              <RouterLink v-for="s in data.subjects" :key="s.name" :to="link('subject', s.name)">
                <i :style="{ background: covers.accent(s.name) }"></i><span>{{ subjectName(s.name) }}</span
                ><b>{{ s.count }}</b
                ><small>{{ ((100 * s.count) / data.total).toFixed(1) }}%</small>
              </RouterLink>
            </div>
          </div>
        </section>
        <section class="panel stat-block">
          <h2>{{ t.category }}</h2>
          <Chart
            class="cause-chart"
            :options="bars"
            :label="t.category"
            :style="{ height: Math.max(165, 37 * data.causes.length) + 'px' }"
            @pick="(i) => visit('cause', data?.causes[i]?.name)"
          />
        </section>
        <ReviewAdvice :data="data" :from="from" :to="to" />
        <section class="panel stat-block">
          <h2>{{ t.status }}</h2>
          <div class="metric-list">
            <RouterLink v-for="s in data.subjects" :key="s.name" class="mastery-row" :to="link('subject', s.name)">
              <span>{{ subjectName(s.name) }}</span>
              <span class="mastery-track"
                ><span
                  :style="{ width: ratio(s.mastered, s.count) + '%', background: covers.accent(s.name) }"
                ></span
              ></span>
              <small>{{ s.mastered }} / {{ s.count }}</small
              ><b>{{ ratio(s.mastered, s.count) }}%</b>
            </RouterLink>
          </div>
        </section>
        <section class="panel stat-block">
          <h2>{{ t.rank }}</h2>
          <div class="metric-list" v-if="data.tags.length">
            <RouterLink
              v-for="(tag, i) in data.tags"
              :key="tag.name"
              class="topic-row"
              :to="link('tag', tag.name)"
            >
              <b>{{ i + 1 }}</b><span>{{ tag.name }}</span
              ><small>{{ tag.count }} {{ t.unit }}</small
              ><ChevronRight />
            </RouterLink>
          </div>
          <p v-else class="empty">{{ t.missing }}</p>
        </section>
      </div>
    </template>
  </div>
</template>
