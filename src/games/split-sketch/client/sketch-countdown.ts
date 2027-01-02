export function mountSketchCountdown(element: HTMLElement, expired?: () => void) {
  let due = 0;
  let timer: number | undefined;
  let label = '';

  function tick() {
    const ms = due - performance.now();
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    element.textContent = `${label ? `${label}: ` : ''}${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    if (seconds) {
      timer = window.setTimeout(tick, Math.max(1, Math.ceil(ms - (seconds - 1) * 1000)));
    } else {
      expired?.();
    }
  }

  return {
    set(nextLabel: string, remainingMs?: number, paused = false) {
      window.clearTimeout(timer);
      element.hidden = remainingMs === undefined;
      if (remainingMs === undefined) {
        due = 0;
        element.textContent = '';
        return;
      }
      if (paused) {
        due = 0; const sec = Math.ceil(remainingMs / 1000);
        element.textContent = `⏸ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        return;
      }
      label = nextLabel;
      due = performance.now() + remainingMs;
      tick();
    },
    active: () => performance.now() < due,
  };
}
