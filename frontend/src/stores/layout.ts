import { defineStore } from 'pinia';
import { computed, onScopeDispose, ref, watch, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, localDate, current, failure, notify, profile, t, user } from '../state';
import type { Student, Overview, Summary, ReviewPreview } from '../model';

export const useLayoutStore = defineStore('layout', () => {
  const route = useRoute();
  const router = useRouter();
  const collapsed = ref(localStorage.getItem('wengu-sidebar') === 'compact');
  watch(collapsed, (value) => localStorage.setItem('wengu-sidebar', value ? 'compact' : 'full'));

  const today = ref(localDate());
  const overview = ref<Overview>();
  const summaryDay = ref('');
  const reviewPreview = ref<ReviewPreview>();
  // Paging the hero changes Today's shortcut, never the unfinished review round.
  const featured = ref<Pick<ReviewPreview, 'noteId' | 'subject' | 'knowledgePoints'>>();
  const paused = ref(localStorage.getItem('wengu-pause-book') === 'yes');
  watch(paused, (value) => localStorage.setItem('wengu-pause-book', value ? 'yes' : 'no'));
  function publishSummary(result: Summary) {
    overview.value = result.overview;
    summaryDay.value = result.today;
    reviewPreview.value = result.reviewPreview;
  }
  const revision = ref(0);
  watch(
    () => user.value?.id,
    () => {
      overview.value = undefined;
      summaryDay.value = '';
      reviewPreview.value = undefined;
      featured.value = undefined;
    },
  );
  const pageTitle = computed(() => {
    const name = route.name;
    if (name === 'practice') return t.value.practice.title;
    if (name === 'detail') {
      const note = current.value;
      if (note && !note.draft) return t.value.detail;
      return t.value.resultTitle;
    }
    if (name === 'home') return t.value.today;
    if (name === 'book') return t.value.book;
    if (name === 'me') return t.value.shell.account;
    if (name === 'stats') return t.value.stats;
    return '';
  });

  // Keep the signed-out appearance independent of the student's profile.
  const guest = localStorage.getItem('wengu-guest-theme');
  const guestTheme = ref<Student['theme']>(guest === 'dark' || guest === 'light' ? guest : 'system');
  const system = matchMedia('(prefers-color-scheme: dark)');
  const systemDark = ref(system.matches);
  const onSystemChange = (e: MediaQueryListEvent) => (systemDark.value = e.matches);
  system.addEventListener('change', onSystemChange);
  onScopeDispose(() => system.removeEventListener('change', onSystemChange));
  const theme = computed(() => (!route.meta.guest && user.value ? user.value.theme : guestTheme.value));
  const isDark = computed(() => theme.value === 'dark' || (theme.value === 'system' && systemDark.value));
  watchEffect(() => document.documentElement.classList.toggle('dark', isDark.value));

  const savingTheme = ref(false);
  const signingOut = ref(false);
  async function toggleTheme() {
    if (savingTheme.value || signingOut.value) return;
    const next = isDark.value ? 'light' : 'dark';
    if (route.meta.guest || !user.value) {
      guestTheme.value = next;
      localStorage.setItem('wengu-guest-theme', next);
      return;
    }
    savingTheme.value = true;
    try {
      await profile({ theme: next });
    } catch (e) {
      notify(failure(e));
    } finally {
      savingTheme.value = false;
    }
  }

  async function signOut() {
    if (signingOut.value) return;
    signingOut.value = true;
    try {
      await api('/auth/logout', 'POST');
      user.value = null;
      await router.replace('/login');
    } catch (e) {
      notify(failure(e));
    } finally {
      signingOut.value = false;
    }
  }

  return {
    collapsed,
    today,
    overview,
    summaryDay,
    reviewPreview,
    featured,
    paused,
    publishSummary,
    revision,
    pageTitle,
    isDark,
    savingTheme,
    toggleTheme,
    signingOut,
    signOut,
  };
});
