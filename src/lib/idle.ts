/** Exécute `fn` quand le navigateur est inactif (après le premier rendu), avec repli sur un délai si l'API manque (Safari). */
export function whenIdle(fn: () => void, timeout = 3000): void {
  if (typeof window === 'undefined') return;
  const start = () => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout });
    else setTimeout(fn, 1500);
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}
