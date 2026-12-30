// Screen Wake Lock is feature-detected: plain LAN HTTP and some TV browsers do not support it.
export function createDisplayWakeLock() {
  let wanted = false;
  let requesting = false;
  let lock: WakeLockSentinel | undefined;
  async function sync() {
    if (!wanted || document.hidden) { if (lock) { const old = lock; lock = undefined; await old.release().catch(() => {}); } return; }
    if (!navigator.wakeLock || lock || requesting) return;
    requesting = true;
    try {
      const acquired = await navigator.wakeLock.request('screen');
      if (!wanted || document.hidden) { await acquired.release(); return; }
      lock = acquired;
      acquired.addEventListener('release', () => { if (lock === acquired) lock = undefined; }, { once: true });
    } catch { /* Insecure origin, battery restrictions or unsupported device. */ }
    finally { requesting = false; }
  }
  const visible = () => { void sync(); };
  document.addEventListener('visibilitychange', visible);
  function setActive(active: boolean) { if (active !== wanted) { wanted = active; void sync(); } }
  function dispose() { wanted = false; document.removeEventListener('visibilitychange', visible); void sync(); }
  return { setActive, dispose };
}
