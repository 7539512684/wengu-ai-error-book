import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHashHistory } from 'vue-router';
import App from './App.vue';
import Account from './Account.vue';
import Home from './Home.vue';
import Notebook from './Notebook.vue';
import type { Student } from './model';
import { api, user, current, chatOpen, dialog, tutorId } from './state';
import './styles/theme.css';
import './app.css';
import './styles/shell.css';
import './styles/rail.css';
import './styles/menus.css';
import './learn.css';
import './styles/account.css';
import './styles/legal.css';
import './styles/notebook.css';
import './styles/library.css';
import './styles/home.css';
import './styles/study.css';
import './styles/stats.css';
import './styles/review.css';
import './styles/controls.css';
import './styles/paper.css';
import './styles/motion.css';
import './styles/studio.css';
import './styles/organize.css';
import './styles/capture.css';
import './styles/result.css';
import './styles/editor.css';
import './styles/chat.css';
import './styles/search.css';
import './styles/tasks.css';
import './styles/export.css';

const router = createRouter({
  history: createWebHashHistory(),
  scrollBehavior(to, from, saved) {
    if (saved) return saved;
    if (to.hash === '#recent' || to.hash === '#subjects') {
      // Only the two sidebar destinations can be targeted. On a cold load
      // the section mounts after its data arrives (see v-section below).
      const section = document.getElementById(to.hash.slice(1));
      if (section) return { el: section, top: 96 };
    }
    return to.name === 'book' && from.name === 'book' ? false : { top: 0 };
  },
  routes: [
    ...['login', 'register', 'recover', 'reset'].map((name) => ({
      path: '/' + name,
      name,
      component: Account,
      meta: { guest: true },
    })),
    {
      path: '/terms',
      name: 'terms',
      component: () => import('./Legal.vue'),
      meta: { guest: true },
    },
    {
      path: '/privacy',
      name: 'privacy',
      component: () => import('./Legal.vue'),
      meta: { guest: true },
    },
    { path: '/', name: 'home', component: Home },
    { path: '/notebooks', name: 'book', component: Notebook },
    { path: '/notes/:id', name: 'detail', component: () => import('./Detail.vue') },
    { path: '/review/:round', name: 'practice', component: () => import('./Review.vue') },
    { path: '/stats', name: 'stats', component: () => import('./Stats.vue') },
    { path: '/profile', name: 'me', component: () => import('./Profile.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
let checked = false;
router.beforeEach(async (to) => {
  if (!checked) {
    try {
      user.value = await api<Student>('/me');
    } catch {
      user.value = null;
    }
    checked = true;
  }
  if (!user.value && !to.meta.guest)
    return { name: 'login', query: to.path === '/' ? {} : { next: to.fullPath } };
  if (user.value && to.meta.guest && !['reset', 'terms', 'privacy'].includes(String(to.name))) return '/';
});
router.afterEach((to, from, failure) => {
  if (failure) return;
  current.value = null;
  const reading = (name: typeof to.name) => name === 'home' || name === 'book' || name === 'detail';
  if (to.name === 'detail') tutorId.value = String(to.params.id);
  else if (reading(to.name) && to.name !== from.name) tutorId.value = '';
  if (!reading(to.name) || !reading(from.name) || !matchMedia('(min-width:961px)').matches)
    chatOpen.value = false;
  dialog.value = null;
});
createApp(App)
  .directive('section', {
    mounted(el: HTMLElement) {
      if (router.currentRoute.value.hash === '#' + el.id) el.scrollIntoView({ block: 'start' });
    },
  })
  .use(createPinia())
  .use(router)
  .mount('#app');
