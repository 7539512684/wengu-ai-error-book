import { ask } from './confirm';
import { onBeforeUnmount, watch } from 'vue';
import { useRouter } from 'vue-router';
import { t, user } from './state';

// A dialog may be mounted outside RouterView, so guard both hash navigation and tab reload.
export function useUnsaved(dirty: () => boolean, busy: () => boolean, message = () => t.value.leave) {
  const router = useRouter();
  async function allowClose() {
    return !busy() && (!dirty() || (await ask(message(), t.value.shell.leave, true)));
  }
  const unregister = router.beforeEach(() => !user.value || allowClose());
  function warn(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = true;
  }
  watch(
    () => dirty() || busy(),
    (needed, _prev, cleanup) => {
      if (!needed) return;
      window.addEventListener('beforeunload', warn);
      cleanup(() => window.removeEventListener('beforeunload', warn));
    },
    { immediate: true },
  );
  onBeforeUnmount(unregister);
  return allowClose;
}
