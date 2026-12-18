// Feed every distinct phase, including phases in which this player cannot act.
export function createTurnHaptics() {
  let previous: string | undefined;
  return {
    update(phase: string, canAct: boolean) {
      // The first snapshot (including after a reconnect) only establishes a baseline.
      const changed = previous !== undefined && phase !== previous;
      previous = phase;
      if (!changed || !canAct || document.visibilityState !== 'visible'
        || navigator.userActivation?.hasBeenActive === false) return;
      navigator.vibrate?.(80);
    },
    reset() { previous = undefined; },
  };
}
