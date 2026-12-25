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
  Settings2,
  SquarePen,
} from 'lucide-vue-next';
import { t, lang, subjectName, open } from '../state';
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

// 添加错题：悬浮展开右侧胶囊，点击按钮固定菜单；两项仍走原有上传与空白表单逻辑。
const menuOpen = ref(false);
const menuPinned = ref(false);
const addWrap = ref<HTMLElement>();
const addEnterDelay = 130,
  addLeaveDelay = 160;
let addJob: number | undefined;
function create(kind: 'photo' | 'edit') {
  const subject = String(route.query.subject || '');
  const folder = route.query.unfiled === '1' ? '' : String(route.query.folder || '') || null;
  open(kind, subject ? { subject, folder } : {});
}
function cancelAdd() {
  window.clearTimeout(addJob);
}
function closeAdd() {
  cancelAdd();
  menuOpen.value = false;
  menuPinned.value = false;
}
function showAdd() {
  cancelAdd();
  if (!addWrap.value || document.querySelector('dialog[open]')) return;
  menuOpen.value = true;
}
function enterAdd(e: PointerEvent) {
  if (e.pointerType === 'touch' || menuPinned.value) return;
  cancelAdd();
  if (!menuOpen.value) addJob = window.setTimeout(showAdd, addEnterDelay);
}
function stayAdd() {
  if (!menuOpen.value) return;
  cancelAdd();
}
function leaveAdd() {
  if (menuPinned.value || addWrap.value?.contains(document.activeElement)) return;
  cancelAdd();
  addJob = window.setTimeout(closeAdd, addLeaveDelay);
}
function toggleAdd() {
  if (!menuOpen.value) {
    showAdd();
    if (menuOpen.value) menuPinned.value = true;
    return;
  }
  if (menuPinned.value) {
    closeAdd();
    return;
  }
  cancelAdd();
  menuPinned.value = true;
}
function pick(kind: 'photo' | 'edit') {
  closeAdd();
  create(kind);
}
function outsideAdd(e: Event) {
  if (menuOpen.value && e.target instanceof Node && !addWrap.value?.contains(e.target)) closeAdd();
}
function escapeAdd(e: KeyboardEvent) {
  if (e.key === 'Escape' && menuOpen.value) {
    e.preventDefault();
    const inside = addWrap.value?.contains(document.activeElement);
    closeAdd();
    if (inside) addWrap.value?.querySelector<HTMLElement>('.rail-add')?.focus({ preventScroll: true });
  }
}
watch(
  () => route.fullPath,
  () => {
    closeAdd();
  },
);
onMounted(() => {
  document.addEventListener('pointerdown', outsideAdd, true);
  document.addEventListener('focusin', outsideAdd);
  document.addEventListener('keydown', escapeAdd);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outsideAdd, true);
  document.removeEventListener('focusin', outsideAdd);
  document.removeEventListener('keydown', escapeAdd);
  cancelAdd();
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
      @pointerenter="enterAdd"
      @pointerleave="leaveAdd"
      @pointermove="stayAdd"
    >
      <button
        class="rail-add"
        type="button"
        aria-haspopup="menu"
        :aria-expanded="menuOpen"
        :aria-controls="menuOpen ? 'add-menu' : undefined"
        :aria-label="t.addQuestion"
        :title="t.addQuestion"
        @click="toggleAdd"
      >
        <Plus aria-hidden="true" /><span>{{ t.addQuestion }}</span>
      </button>
      <Transition name="rail-pop">
        <div v-if="menuOpen" class="add-flyout" @pointerenter="stayAdd" @pointermove="stayAdd">
          <div class="fly-surface add-surface">
            <div id="add-menu" class="add-menu fly-links" role="menu" :aria-label="t.addQuestion">
              <button class="add-menu-item" type="button" role="menuitem" @click="pick('photo')">
                <span>{{ t.smartParse }}</span>
                <ScanLine aria-hidden="true" />
              </button>
              <button class="add-menu-item" type="button" role="menuitem" @click="pick('edit')">
                <span>{{ t.directEntry }}</span>
                <SquarePen aria-hidden="true" />
              </button>
            </div>
          </div>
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
        <Settings2 aria-hidden="true" /><span class="profile-copy">{{
          lang === 'zh' ? '个人管理' : t.shell.account
        }}</span>
      </RouterLink>
      <SignOutButton class="iconbtn" />
    </div>
  </aside>
</template>
