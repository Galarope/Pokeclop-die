import { useEffect, useRef, useState } from 'react';

/**
 * Affiche une longue liste par tranches : `first` éléments au départ, puis `step` de plus chaque fois que la sentinelle
 * (placée après la liste) approche de l'écran. Le DOM initial reste petit (premier affichage, observateurs, mise en page)
 * sans changer le rendu final. `resetKey` (les filtres) ramène à la première tranche.
 */
export function useProgressiveList<T>(items: T[], resetKey: string, first = 48, step = 96) {
  const [limit, setLimit] = useState({ key: resetKey, n: first });
  const n = limit.key === resetKey ? limit.n : first;
  const sentinel = useRef<HTMLDivElement>(null);
  const more = n < items.length;

  useEffect(() => {
    const el = sentinel.current;
    if (!more || !el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setLimit({ key: resetKey, n: n + step });
      },
      // Assez tôt pour ne jamais voir le bas de la liste, assez tard pour ne pas ajouter une tranche dès le chargement.
      { rootMargin: '1000px 0px' },
    );
    // Observé de nouveau après chaque tranche : si la sentinelle est toujours proche, la suivante s'ajoute aussitôt.
    io.observe(el);
    return () => io.disconnect();
  }, [more, n, step, resetKey]);

  return { visible: more ? items.slice(0, n) : items, sentinel, more };
}
