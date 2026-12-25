import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { dialog } from '../state';
import { confirmation } from '../confirm';

// Highlight immediately, but only open a panel after the pointer settles.
const enterDelay = 130,
  switchDelay = 24,
  leaveDelay = 160;

export function useRailHover(mini: () => boolean) {
  const route = useRoute();
  const group = ref<HTMLElement>(),
    flyout = ref<HTMLElement>();
  const active = ref(-1),
    highlight = ref(-1),
    pinned = ref(false),
    top = ref(0);
  const inkRow = computed<number>((last) => (highlight.value < 0 ? (last ?? 0) : highlight.value));
  const blocked = computed(() => !!dialog.value || !!confirmation.value);
  let job: number | undefined;
  let lastX = 0;

  function cancel() {
    window.clearTimeout(job);
  }
  function close() {
    cancel();
    active.value = highlight.value = -1;
    pinned.value = false;
  }
  function show(index: number) {
    cancel();
    if (!group.value || blocked.value || document.querySelector('dialog[open]')) return;
    // Reserve the tallest menu so that the top edge never moves between rows.
    if (active.value < 0) {
      const anchor = group.value.getBoundingClientRect().top;
      const actions = route.name === 'home' && document.querySelector('.today-review .review-actions');
      const edge = actions && window.scrollY < 24 ? actions.getBoundingClientRect().top : window.innerHeight;
      top.value = Math.max(12, Math.min(anchor, Math.min(edge, window.innerHeight) - 270));
    }
    active.value = highlight.value = index;
  }
  function enter(index: number, e: PointerEvent) {
    if (e.pointerType === 'touch' || pinned.value || blocked.value || route.name === 'practice') return;
    cancel();
    // A diagonal path to a lower shortcut can briefly cross the next rail row.
    const headingRight =
      active.value >= 0 &&
      active.value !== index &&
      lastX > 0 &&
      e.clientX > lastX &&
      e.clientX > group.value!.getBoundingClientRect().right - 88;
    if (headingRight) {
      job = window.setTimeout(() => show(index), 250);
      return;
    }
    highlight.value = index;
    if (index !== active.value)
      job = window.setTimeout(() => show(index), active.value < 0 ? enterDelay : switchDelay);
  }
  function move(e: PointerEvent) {
    lastX = e.clientX;
  }
  function stay() {
    if (active.value < 0) return;
    cancel();
    highlight.value = active.value;
  }
  function leave() {
    lastX = 0;
    if (pinned.value || flyout.value?.contains(document.activeElement)) return;
    cancel();
    job = window.setTimeout(close, leaveDelay);
  }
  async function expand(index: number, keyboard: boolean) {
    if (!keyboard && pinned.value && index === active.value) {
      close();
      return;
    }
    show(index);
    if (active.value !== index) return;
    pinned.value = true;
    if (keyboard) {
      await nextTick();
      flyout.value
        ?.querySelector<HTMLElement>('.fly-layout:not(.fly-swap-leave-active) :is(a,button:enabled)')
        ?.focus({ preventScroll: true });
    }
  }
  function back() {
    const row = group.value?.querySelectorAll('.rail-row')[active.value];
    const returnFocus = group.value?.contains(document.activeElement);
    close();
    if (returnFocus)
      row?.querySelector<HTMLElement>(mini() ? '.rail-link' : '.rail-more')?.focus({ preventScroll: true });
  }
  function escape(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented && highlight.value >= 0) {
      e.preventDefault();
      back();
    }
  }
  function outside(e: Event) {
    if (e.target instanceof Node && !group.value?.contains(e.target)) close();
  }
  // The panel belongs to the group in the DOM, including its transparent
  // bridge. It is fixed so that the scrollable subject list cannot clip it.
  watch([() => route.fullPath, mini, blocked], close);
  const listeners = new AbortController();
  onMounted(() => {
    const { signal } = listeners;
    document.addEventListener('pointerdown', outside, { capture: true, signal });
    document.addEventListener('focusin', outside, { signal });
    document.addEventListener('keydown', escape, { signal });
    window.addEventListener('resize', close, { signal });
    window.addEventListener('blur', close, { signal });
  });
  onBeforeUnmount(() => {
    listeners.abort();
    cancel();
  });
  return {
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
  };
}
