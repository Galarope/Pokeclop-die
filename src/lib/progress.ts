/**
 * Signal « la progression du joueur a changé » (capture, rencontre, équipe sauvegardée, import…).
 * Le compteur de captures et les succès s'y abonnent ; l'événement `storage` couvre les autres onglets.
 */
const EVENT = 'pokeclopedie:progress';

export function notifyProgress() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

export function subscribeProgress(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}
