import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHashHistory } from 'vue-router';
import App from './App.vue';
import Account from './Account.vue';
import Home from './Home.vue';
import Notebook from './Notebook.vue';
import type { Student } from './model';
import { api, user, current, chatOpen, dialog } from './state';
import 'tdesign-vue-next/es/style/index.css';
import './styles/fonts.css';
import './styles/theme.css';
import './app.css';
import './styles/shell.css';
import './styles/menus.css';
import './styles/entries.css';
import './learn.css';
import './styles/account.css';
import './styles/notebook.css';
import './styles/home.css';
import './styles/study.css';
import './styles/chat.css';
import './styles/stats.css';
import './styles/review.css';
import './styles/controls.css';
import './styles/motion.css';
import './styles/glass.css';
import './styles/tdesign.css';
import { installGlassLight } from './glass';

const router = createRouter({
  history: createWebHashHistory(),
  scrollBehavior: (to, from, saved) =>
    saved || (to.name === 'book' && from.name === 'book' ? false : { top: 0 }),
  routes: [
    ...['login', 'register', 'recover', 'reset'].map((name) => ({
      path: '/' + name,
      name,
      component: Account,
      meta: { guest: true },
    })),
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
  if (user.value && to.meta.guest && to.name !== 'reset') return '/';
});
router.afterEach((_to, _from, failure) => {
  if (failure) return;
  current.value = null;
  chatOpen.value = false;
  dialog.value = null;
});
createApp(App).use(createPinia()).use(router).mount('#app');
installGlassLight();
