<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { BookOpen, CalendarDays, ChartNoAxesCombined, Settings } from 'lucide-vue-next';
import { t } from '../state';
import TutorLauncher from './TutorLauncher.vue';
const route = useRoute();
const nav = computed(
  () =>
    [
      ['home', t.value.today, CalendarDays],
      ['book', t.value.book, BookOpen],
      ['stats', t.value.shell.phoneStats, ChartNoAxesCombined],
      ['me', t.value.shell.phoneMe, Settings],
    ] as const,
);
const current = computed(() =>
  route.name === 'detail'
    ? 'book'
    : route.name === 'practice'
      ? route.query.from === '/'
        ? 'home'
        : 'stats'
      : route.name,
);
</script>
<template>
  <nav class="mobile-nav" :aria-label="t.navigation">
    <RouterLink
      v-for="[name, label, icon] in nav"
      :key="name"
      :to="{ name }"
      custom
      v-slot="{ href, navigate }"
      ><a :href="href" @click="navigate" :aria-current="current === name ? 'page' : undefined"
        ><component :is="icon" aria-hidden="true" />{{ label }}</a
      ></RouterLink
    >
    <TutorLauncher />
  </nav>
</template>
