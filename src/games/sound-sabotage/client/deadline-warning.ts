// The same warning is available to every unfinished contributor; role is irrelevant.
function vibrate() {
  if (document.visibilityState !== 'visible' || navigator.userActivation?.hasBeenActive === false || !navigator.vibrate) return false;
  return navigator.vibrate(200);
}
export function createDeadlineWarning(notify = vibrate) {
  let warnedKey: number | undefined;
  return {
    update(key: number | undefined, seconds: number, unfinished: boolean) {
      if (key === undefined || warnedKey === key || !unfinished || seconds > 5 || seconds <= 0) return;
      if (notify()) warnedKey = key;
    },
  };
}
