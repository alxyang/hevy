/**
 * Keeps the installed app up to date. A home-screen app is usually resumed
 * rather than reloaded, so it checks for a new version each time it comes back
 * to the foreground, then switches to it the next time that's safe: when the
 * app is out of sight or just reopened, never during a rest (reloading would
 * stop the lock-screen alarm) or while "Rest's up" is showing.
 */
import { ringStore } from './engine';
import { appStore } from './store';

export function keepUpToDate(): void {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let controlled = sw.controller !== null;
  let updateReady = false;

  const safe = () => !appStore.get().active?.timer && !ringStore.get();
  const applyIfSafe = () => {
    if (updateReady && safe()) location.reload();
  };

  sw.addEventListener('controllerchange', () => {
    // The very first install takes control without anything to update.
    if (!controlled) {
      controlled = true;
      return;
    }
    updateReady = true;
    if (document.visibilityState === 'hidden') applyIfSafe();
  });

  window.addEventListener('load', () => {
    sw.register('./sw.js')
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          applyIfSafe();
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  });
}
