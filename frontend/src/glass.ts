/* Specular light that eases toward a fine pointer across glass panes. The
   registered --glass-x/--glass-y properties do not inherit, so each frame only
   recalculates the hovered pane; the loop stops as soon as the light settles. */
const lit = '.panel:not(.home-panel):not(.metric), .today-summary a, .metric-grid';

export function installGlassLight() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let active: HTMLElement | null = null;
  let frame = 0;
  let last = 0;
  const target = { x: 0, y: 0 };
  const current = { x: 0, y: 0 };

  function write() {
    if (!active) return;
    const box = active.getBoundingClientRect();
    active.style.setProperty('--glass-x', (current.x - box.left).toFixed(1) + 'px');
    active.style.setProperty('--glass-y', (current.y - box.top).toFixed(1) + 'px');
  }

  function step(now: number) {
    frame = 0;
    if (!active) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    const k = 1 - Math.exp(-dt * 16);
    current.x += (target.x - current.x) * k;
    current.y += (target.y - current.y) * k;
    write();
    if (Math.abs(target.x - current.x) > 0.4 || Math.abs(target.y - current.y) > 0.4) {
      frame = requestAnimationFrame(step);
    } else {
      current.x = target.x;
      current.y = target.y;
      write();
    }
  }

  function release() {
    active?.style.removeProperty('--glass-x');
    active?.style.removeProperty('--glass-y');
    active = null;
    last = 0;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  window.addEventListener(
    'pointermove',
    (event) => {
      const next = event.target instanceof Element ? event.target.closest<HTMLElement>(lit) : null;
      if (next !== active) {
        release();
        active = next;
        if (!active) return;
        current.x = target.x = event.clientX;
        current.y = target.y = event.clientY;
        write();
      }
      target.x = event.clientX;
      target.y = event.clientY;
      if (!frame) {
        last = 0;
        frame = requestAnimationFrame(step);
      }
    },
    { passive: true },
  );
  document.documentElement.addEventListener('pointerleave', release, { passive: true });
  window.addEventListener('blur', release);
}
