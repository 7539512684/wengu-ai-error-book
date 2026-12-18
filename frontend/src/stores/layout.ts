import { defineStore } from 'pinia';
import { computed, nextTick, onScopeDispose, ref, watch, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, localDate, current, failure, notify, profile, t, user } from '../state';
import type { Student, Overview, Summary, ReviewPreview } from '../model';

type RevealDocument = Document & {
  startViewTransition?: (update: () => void | Promise<void>) => { finished: Promise<void> };
};

/* Apply the palette change inside a view transition so the new theme opens
   from the switch as a circle of light. Browsers without the API simply switch. */
function revealTheme(update: () => void | Promise<void>, event?: MouseEvent) {
  const doc = document as RevealDocument;
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches)
    return Promise.resolve(update());
  const root = document.documentElement;
  let x = event?.clientX ?? window.innerWidth - 56;
  let y = event?.clientY ?? 44;
  if (event && event.detail === 0) {
    const box = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect();
    if (box) {
      x = box.left + box.width / 2;
      y = box.top + box.height / 2;
    }
  }
  root.style.setProperty('--theme-x', x + 'px');
  root.style.setProperty('--theme-y', y + 'px');
  root.style.setProperty(
    '--theme-r',
    Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 'px',
  );
  try {
    return doc
      .startViewTransition(async () => {
        await update();
        await nextTick();
      })
      .finished.catch(() => {
        /* A skipped transition must never block the theme change. */
      });
  } catch {
    return Promise.resolve(update());
  }
}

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
      return note?.draft ? (note.local ? t.value.local : t.value.ai) : t.value.detail;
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
  async function toggleTheme(event?: MouseEvent) {
    if (savingTheme.value || signingOut.value) return;
    const next = isDark.value ? 'light' : 'dark';
    if (route.meta.guest || !user.value) {
      // Persist before the transition starts so a quick reload never loses the choice.
      localStorage.setItem('wengu-guest-theme', next);
      await revealTheme(() => {
        guestTheme.value = next;
      }, event);
      return;
    }
    // Start the request on the press, but commit the DOM change inside the transition
    // callback so the old frame is captured with the previous palette.
    savingTheme.value = true;
    const request = profile({ theme: next }, false);
    request.catch(() => {});
    const apply = async () => {
      try {
        const saved = await request;
        if (user.value?.id === saved.id) user.value = saved;
      } catch (e) {
        notify(failure(e));
      } finally {
        savingTheme.value = false;
      }
    };
    await revealTheme(apply, event);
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
