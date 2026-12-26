<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  CalendarDays,
  BookOpen,
  ChartNoAxesCombined,
  ChevronRight,
  PanelLeft,
  Plus,
  ScanLine,
  SquarePen,
} from 'lucide-vue-next';
import { t, lang, subjectName, open, user } from '../state';
import { xiaowenAssets } from '../assets/xiaowen';
import { useCovers } from '../stores/covers';
import { useLayoutStore } from '../stores/layout';
import SignOutButton from './SignOutButton.vue';
import RailShortcuts from './RailShortcuts.vue';
import { useRailHover } from './useRailHover';

const route = useRoute(),
  layout = useLayoutStore();
const covers = useCovers();
const props = defineProps<{ mini: boolean; autoMini: boolean }>();
const emit = defineEmits<{ toggle: [] }>();
const {
  group,
  flyout,
  active,
  highlight,
  inkRow,
  pinned,
  top,
  close,
  enter,
  move,
  leave,
  stay,
  expand,
  back,
} = useRailHover(() => props.mini);
const all = computed(() => layout.overview);
const section = computed(() => {
  if (route.name === 'detail') return 'book';
  if (route.name === 'practice') {
    const from = String(route.query.from || '');
    if (from.startsWith('/notebooks')) return 'book';
    return from === '/' ? 'home' : 'stats';
  }
  if (route.name === 'book') return String((!props.mini && route.query.subject) || 'book');
  return route.name;
});
const links = computed(
  () =>
    [
      { id: 'home', text: t.value.today, icon: CalendarDays, to: '/' },
      { id: 'book', text: t.value.book, icon: BookOpen, to: '/notebooks', count: all.value?.total },
      { id: 'stats', text: t.value.stats, icon: ChartNoAxesCombined, to: '/stats' },
    ] as const,
);

// 添加错题：一个入口展开「智能解析 / 直接录入」，两者仍走原有上传与空白表单逻辑。
const menuOpen = ref(false);
const addWrap = ref<HTMLElement>();
let lastPointerType = '';
function create(kind: 'photo' | 'edit') {
  const subject = String(route.query.subject || '');
  const folder = route.query.unfiled === '1' ? '' : String(route.query.folder || '') || null;
  open(kind, subject ? { subject, folder } : {});
}
function pick(kind: 'photo' | 'edit') {
  menuOpen.value = false;
  create(kind);
}
function canHover() {
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}
function pointerEnterAdd(e: PointerEvent) {
  lastPointerType = e.pointerType;
  if (e.pointerType === 'mouse' || e.pointerType === 'pen') menuOpen.value = true;
}
function pointerLeaveAdd(e: PointerEvent) {
  lastPointerType = e.pointerType;
  if (e.pointerType === 'mouse' || e.pointerType === 'pen') menuOpen.value = false;
}
function toggleAdd(e: MouseEvent) {
  if (e.detail === 0 || !canHover() || lastPointerType === 'touch') {
    menuOpen.value = !menuOpen.value;
    return;
  }
  // 鼠标悬停即展开；点击不再收起已展开的菜单，菜单关闭后点击仅用于重新展开。
  if (!menuOpen.value) menuOpen.value = true;
}
function focusLeaveAdd(e: FocusEvent) {
  if (menuOpen.value && e.relatedTarget instanceof Node && !addWrap.value?.contains(e.relatedTarget)) {
    menuOpen.value = false;
  }
}
function outsideAdd(e: Event) {
  if (menuOpen.value && e.target instanceof Node && !addWrap.value?.contains(e.target)) menuOpen.value = false;
}
function escapeAdd(e: KeyboardEvent) {
  if (e.key === 'Escape' && menuOpen.value) {
    e.preventDefault();
    menuOpen.value = false;
  }
}
watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false;
  },
);
onMounted(() => {
  document.addEventListener('pointerdown', outsideAdd, true);
  document.addEventListener('keydown', escapeAdd);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outsideAdd, true);
  document.removeEventListener('keydown', escapeAdd);
});
</script>
<template>
  <aside id="navigation-panel" class="rail" :class="{ mini: props.mini, 'rail-quiet': layout.paused }">
    <div class="rail-head line">
      <RouterLink to="/" :aria-label="t.brand" :class="{ 'auto-icon': autoMini }" class="rail-brand">
        <img
          class="rail-logo"
          :src="xiaowenAssets.logo"
          width="1087"
          height="787"
          alt=""
          aria-hidden="true"
          draggable="false"
        />
        <span class="brand-name">{{ t.shell.wordmark }}</span>
      </RouterLink>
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
    <div
      ref="addWrap"
      class="rail-add-wrap"
      @pointerenter="pointerEnterAdd"
      @pointerleave="pointerLeaveAdd"
      @focusout="focusLeaveAdd"
    >
      <button
        class="rail-add"
        type="button"
        aria-haspopup="menu"
        :aria-expanded="menuOpen"
        :aria-label="t.addQuestion"
        :title="t.addQuestion"
        @click="toggleAdd"
      >
        <Plus aria-hidden="true" /><span>{{ t.addQuestion }}</span>
      </button>
      <Transition name="add-pop">
        <div v-if="menuOpen" class="add-menu" role="menu" :aria-label="t.addQuestion">
          <button class="add-menu-item" type="button" role="menuitem" @click="pick('photo')">
            <span class="add-menu-icon" aria-hidden="true"><ScanLine /></span>
            <span class="add-menu-copy">
              <b>{{ t.smartParse }}</b>
            </span>
          </button>
          <button class="add-menu-item" type="button" role="menuitem" @click="pick('edit')">
            <span class="add-menu-icon direct" aria-hidden="true"><SquarePen /></span>
            <span class="add-menu-copy">
              <b>{{ t.directEntry }}</b>
            </span>
          </button>
        </div>
      </Transition>
    </div>
    <nav :aria-label="t.navigation" class="rail-body" @scroll="close">
      <div
        ref="group"
        class="rail-primary"
        :class="{ previewing: highlight >= 0 }"
        @pointermove="move"
        @pointerleave="leave"
        @keydown.left.stop.prevent="back"
        @keydown.right.stop
      >
        <div class="rail-ink" aria-hidden="true" :style="{ '--row': inkRow }"></div>
        <div
          v-for="(link, i) in links"
          :key="link.id"
          class="rail-row"
          :class="{
            target: highlight === i,
            current: section === link.id || (route.name === 'book' && link.id === 'book'),
          }"
          @pointerenter="enter(i, $event)"
          @keydown.right.stop.prevent="expand(i, true)"
        >
          <RouterLink custom :to="link.to" v-slot="{ href, navigate }">
            <a
              :href="href"
              @click="
                close();
                navigate($event);
              "
              class="rail-link"
              :aria-label="link.text"
              :aria-current="section === link.id ? 'page' : undefined"
              :aria-expanded="mini ? active === i : undefined"
              :aria-controls="mini && active === i ? 'rail-shortcuts' : undefined"
              aria-keyshortcuts="ArrowRight"
            >
              <component :is="link.icon" aria-hidden="true" /><span>{{ link.text }}</span>
              <small v-if="link.id === 'book' && link.count != null">{{ link.count }}</small>
            </a>
          </RouterLink>
          <button
            v-if="!mini"
            type="button"
            class="rail-more"
            :aria-label="link.text + ' · ' + t.shell.shortcuts"
            :aria-expanded="active === i"
            :aria-controls="active === i ? 'rail-shortcuts' : undefined"
            :class="{ pinned: pinned && active === i }"
            @click="expand(i, $event.detail === 0)"
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <Transition name="rail-pop">
          <div
            v-if="active >= 0"
            ref="flyout"
            id="rail-shortcuts"
            class="rail-flyout"
            :class="'fly-' + links[active].id"
            :style="{ top: top + 'px' }"
            role="region"
            :aria-label="links[active].text + ' · ' + t.shell.shortcuts"
            @pointerenter="stay"
            @pointermove="stay"
          >
            <div class="fly-surface">
              <Transition name="fly-color">
                <div
                  :key="active"
                  class="fly-color"
                  :class="'tone-' + links[active].id"
                  aria-hidden="true"
                ></div>
              </Transition>
              <Transition name="fly-swap">
                <RailShortcuts
                  :key="active"
                  :section="links[active].id"
                  :title="links[active].text"
                  @dismiss="close"
                />
              </Transition>
            </div>
          </div>
        </Transition>
      </div>
      <div class="subject-nav">
        <h3>{{ t.shell.subjects }}</h3>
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
            :class="{ zero: !s.count }"
            :aria-label="subjectName(s.name)"
            :title="subjectName(s.name)"
            :aria-current="section === s.name ? 'page' : undefined"
            ><i :style="{ background: covers.tone(s.name) }" /><span>{{ subjectName(s.name) }}</span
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
        <span class="profile-avatar" aria-hidden="true">
          <img v-if="user?.avatar" :src="user.avatar" alt="" />
          <template v-else>{{ Array.from(user?.name || user?.email || '')[0]?.toUpperCase() }}</template>
        </span>
        <span class="profile-copy">{{ lang === 'zh' ? '个人管理' : t.shell.account }}</span>
      </RouterLink>
      <SignOutButton class="iconbtn" />
    </div>
  </aside>
</template>
