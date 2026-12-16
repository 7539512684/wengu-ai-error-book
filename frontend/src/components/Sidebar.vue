<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { CalendarDays, BookOpen, ChartNoAxesCombined, PanelLeft, Settings2 } from 'lucide-vue-next';
import { t, lang, subjectName } from '../state';
import { subjectColor } from '../model';
import { useLayoutStore } from '../stores/layout';
import AppBrand from './AppBrand.vue';
import CreateMenu from './CreateMenu.vue';
import SignOutButton from './SignOutButton.vue';

const route = useRoute(),
  layout = useLayoutStore();
const props = defineProps<{ mini: boolean; autoMini: boolean }>();
const emit = defineEmits<{ toggle: [] }>();
const all = computed(() => layout.overview);
const section = computed(() => {
  if (route.name === 'detail') return 'book';
  if (route.name === 'practice') return route.query.from === '/' ? 'home' : 'stats';
  if (route.name === 'book') return String((!props.mini && route.query.subject) || 'book');
  return route.name;
});
const links = computed(() => [
  { id: 'home', text: t.value.today, icon: CalendarDays, to: '/' },
  { id: 'book', text: t.value.book, icon: BookOpen, to: '/notebooks', count: all.value?.total },
  { id: 'stats', text: t.value.stats, icon: ChartNoAxesCombined, to: '/stats' },
]);
</script>
<template>
  <aside id="navigation-panel" class="rail" :class="{ mini: props.mini }">
    <div class="rail-head line">
      <RouterLink to="/" :aria-label="t.brand" :class="{ 'auto-icon': autoMini }" class="rail-brand"
        ><AppBrand
      /></RouterLink>
      <button
        v-if="!autoMini"
        class="iconbtn fold"
        :aria-expanded="!mini"
        aria-controls="navigation-panel"
        :title="mini ? t.expand : t.collapse"
        :aria-label="mini ? t.expand : t.collapse"
        @click="emit('toggle')"
      >
        <PanelLeft />
      </button>
    </div>
    <CreateMenu rail />
    <nav :aria-label="t.navigation" class="rail-body">
      <RouterLink v-for="link in links" :key="link.id" custom :to="link.to" v-slot="{ href, navigate }">
        <a
          :href="href"
          @click="navigate"
          class="rail-link"
          :title="link.text"
          :aria-label="link.text"
          :aria-current="section === link.id ? 'page' : undefined"
        >
          <component :is="link.icon" aria-hidden="true" /><span>{{ link.text }}</span
          ><small v-if="link.count != null">{{ link.count }}</small>
        </a>
      </RouterLink>
      <div class="subject-nav">
        <h3>{{ lang === 'zh' ? '我的学科' : t.shell.subjects }}</h3>
        <RouterLink
          v-for="s in all?.subjects"
          :key="s.name"
          custom
          :to="{ name: 'book', query: { subject: s.name } }"
          v-slot="{ href, navigate }"
        >
          <a
            :href="href"
            @click="navigate"
            class="rail-link"
            :aria-label="subjectName(s.name)"
            :title="subjectName(s.name)"
            :aria-current="section === s.name ? 'page' : undefined"
            ><i :style="{ background: subjectColor(s.name) }" /><span>{{ subjectName(s.name) }}</span
            ><small>{{ s.count }}</small></a
          >
        </RouterLink>
        <p v-if="all && !all.total" class="muted">{{ t.shell.noSubjects }}</p>
      </div>
    </nav>
    <div class="rail-footer line">
      <RouterLink
        to="/profile"
        class="profile"
        :aria-label="lang === 'zh' ? '个人管理' : t.shell.account"
        :title="t.shell.account"
      >
        <Settings2 aria-hidden="true" /><span class="profile-copy">{{
          lang === 'zh' ? '个人管理' : t.shell.account
        }}</span>
      </RouterLink>
      <SignOutButton class="iconbtn" />
    </div>
  </aside>
</template>
