import { lazy, Suspense, useEffect, useState } from 'react';

// La fenêtre (et son index de recherche) n'est téléchargée qu'à la première ouverture, ou dès le survol du bouton.
const loadDialog = () => import('./QuickSearchDialog');
const QuickSearchDialog = lazy(loadDialog);

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** Bouton d'en-tête + raccourci Ctrl+K (⌘K sur Mac) : la fenêtre n'est montée qu'à l'ouverture. */
export function QuickSearch() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        className="quick-search-btn"
        aria-label="Recherche rapide"
        aria-keyshortcuts="Control+K Meta+K"
        title={`Recherche rapide (${isMac() ? '⌘' : 'Ctrl'}+K)`}
        onClick={() => setOpen(true)}
        onPointerEnter={() => void loadDialog()}
        onFocus={() => void loadDialog()}
      >
        <span aria-hidden="true">🔍</span>
        <kbd>{isMac() ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      {open && (
        <Suspense fallback={null}>
          <QuickSearchDialog onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
