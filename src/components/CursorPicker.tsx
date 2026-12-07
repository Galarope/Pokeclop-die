import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { thumbUrl } from '../api/pokeapi';
import { usePokemonList } from '../hooks/usePokemonList';
import {
  CURSOR_KEY,
  CURSOR_SIZE_KEY,
  CURSOR_SIZES,
  CUSTOM_CURSORS,
  DEFAULT_CURSOR_SIZE,
  isCursorSize,
  isCustomCursor,
  makeCursor,
  parsePokemonCursor,
  pokemonCursorId,
} from '../lib/cursor';
import { subscribeProgress } from '../lib/progress';
import { searchIndex, searchPokemon } from '../lib/search';

/** Curseur déjà généré (valeur CSS) et pour quel choix/taille : réappliqué tel quel au chargement, sans image ni canvas. */
const CSS_KEY = 'pokeclopedie:cursor-css';
const CSS_FOR_KEY = 'pokeclopedie:cursor-css-for';
const LEGACY_IMG_KEY = 'pokeclopedie:cursor-img';
const MAX_RESULTS = 36;

interface Choice {
  id: string;
  /** valeur CSS générée pour la taille courante (absente tant qu'elle n'est pas prête) */
  css?: string;
}

const cacheTag = (id: string, size: number) => `${id}@${size}`;

function readStored(): { choice: Choice | null; size: number } {
  try {
    const storedSize = Number(localStorage.getItem(CURSOR_SIZE_KEY));
    const size = isCursorSize(storedSize) ? storedSize : DEFAULT_CURSOR_SIZE;
    const id = localStorage.getItem(CURSOR_KEY);
    if (!id || (!isCustomCursor(id) && !parsePokemonCursor(id))) return { choice: null, size };
    const css = localStorage.getItem(CSS_KEY) ?? undefined;
    const valid = css?.startsWith('url("data:image/png') && localStorage.getItem(CSS_FOR_KEY) === cacheTag(id, size);
    return { choice: { id, css: valid ? css : undefined }, size };
  } catch {
    return { choice: null, size: DEFAULT_CURSOR_SIZE };
  }
}

const customSrc = (id: string) => `/cursors/${id}.png`;
const sourceOf = (id: string) => (isCustomCursor(id) ? customSrc(id) : thumbUrl(parsePokemonCursor(id) ?? 0));

export function CursorPicker() {
  const [initial] = useState(readStored);
  const [choice, setChoice] = useState<Choice | null>(initial.choice);
  const [size, setSize] = useState(initial.size);
  const [open, setOpen] = useState(false);
  /** Compteur d'invocations : chaque nouveau choix relance l'animation (pas au chargement de la page). */
  const [summon, setSummon] = useState(0);
  /** Pokémon en cours d'invocation au centre de l'écran (retiré à la fin de l'animation). */
  const [staged, setStaged] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const latest = useRef({ id: choice?.id, size });
  latest.current = { id: choice?.id, size };

  // Le curseur peut changer ailleurs (sauvegarde importée, autre onglet) : on relit alors le stockage.
  useEffect(
    () =>
      subscribeProgress(() => {
        const stored = readStored();
        if (stored.choice?.id === latest.current.id && stored.size === latest.current.size) return;
        setSize(stored.size);
        setChoice(stored.choice);
      }),
    [],
  );

  // Génère le curseur à la taille choisie (une fois par choix et par taille : ensuite il vient du stockage local).
  useEffect(() => {
    if (!choice || choice.css) return;
    let alive = true;
    makeCursor(sourceOf(choice.id), size, { pixelArt: isCustomCursor(choice.id) })
      .then((css) => alive && setChoice((c) => (c?.id === choice.id ? { ...c, css } : c)))
      .catch(() => alive && setChoice((c) => (c?.id === choice.id && !isCustomCursor(c.id) ? null : c)));
    return () => {
      alive = false;
    };
  }, [choice, size]);

  useEffect(() => {
    const root = document.documentElement;
    if (choice) {
      // En cours de génération : image d'origine pour un curseur dessiné, sinon on garde le précédent quelques millisecondes.
      const css = choice.css ?? (isCustomCursor(choice.id) ? `url(${customSrc(choice.id)}) 20 15` : undefined);
      if (css) {
        root.style.setProperty('--cursor', css);
        root.dataset.cursor = choice.id;
      }
    } else {
      root.style.removeProperty('--cursor');
      delete root.dataset.cursor;
    }
    // Le choix est enregistré tout de suite (même avant que l'image soit prête) pour que le stockage reflète toujours l'état.
    try {
      localStorage.removeItem(LEGACY_IMG_KEY);
      localStorage.setItem(CURSOR_SIZE_KEY, String(size));
      if (choice) localStorage.setItem(CURSOR_KEY, choice.id);
      else localStorage.removeItem(CURSOR_KEY);
      if (choice?.css) {
        localStorage.setItem(CSS_KEY, choice.css);
        localStorage.setItem(CSS_FOR_KEY, cacheTag(choice.id, size));
      }
    } catch {
      /* stockage indisponible */
    }
  }, [choice, size]);

  // Fermeture au clic extérieur.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const pick = (id: string | null) => {
    setChoice(id ? { id } : null);
    if (id) {
      setSummon((n) => n + 1);
      setStaged(id);
    }
    close();
  };

  const resize = (n: number) => {
    setSize(n);
    setChoice((c) => (c ? { id: c.id } : c));
  };

  return (
    <div className="cursor-picker" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={choice ? 'active' : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Choisir le curseur"
        title="Choisir le curseur"
        onClick={() => setOpen((o) => !o)}
      >
        {choice ? (
          <img key={summon} className={summon ? 'summon' : undefined} src={sourceOf(choice.id)} alt="" width={40} height={30} />
        ) : (
          <span className="cursor-none" aria-hidden="true">🖱️</span>
        )}
        <span className="cursor-caret" aria-hidden="true">▾</span>
      </button>
      {staged &&
        createPortal(
          <div key={summon} className="summon-stage" aria-hidden="true" onAnimationEnd={(e) => e.target === e.currentTarget && setStaged(null)}>
            <span className="summon-ball" />
            <span className="summon-flash" />
            <span className="summon-ring" />
            <img className={isCustomCursor(staged) ? 'pixel' : undefined} src={sourceOf(staged)} alt="" />
          </div>,
          document.body,
        )}
      {open && <CursorPanel current={choice?.id ?? null} size={size} onResize={resize} onPick={pick} onClose={close} />}
    </div>
  );
}

interface PanelProps {
  current: string | null;
  size: number;
  onResize: (size: number) => void;
  onPick: (id: string | null) => void;
  onClose: () => void;
}

/** Monté seulement à l'ouverture : l'index de recherche et les vignettes ne coûtent rien tant que le panneau est fermé. */
function CursorPanel({ current, size, onResize, onPick, onClose }: PanelProps) {
  const { data } = usePokemonList();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const index = useMemo(() => searchIndex(data ?? []), [data]);
  const results = useMemo(() => searchPokemon(index, deferred, MAX_RESULTS), [index, deferred]);
  const searching = deferred.trim().length > 0;

  const random = () => {
    if (data?.length) onPick(pokemonCursorId(data[Math.floor(Math.random() * data.length)].id));
  };

  return (
    <div className="cursor-panel" role="dialog" aria-label="Choix du curseur" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <input
        type="search"
        autoFocus
        value={query}
        placeholder="Rechercher un Pokémon (nom ou n°)"
        aria-label="Rechercher un Pokémon"
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="cursor-sizes" role="group" aria-label="Taille du curseur">
        <span className="small muted">Taille</span>
        {CURSOR_SIZES.map((s) => (
          <button key={s.size} type="button" className={size === s.size ? 'active' : undefined} aria-pressed={size === s.size} onClick={() => onResize(s.size)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="cursor-panel-actions">
        <button type="button" className="btn small-btn" aria-pressed={current === null} onClick={() => onPick(null)}>
          Curseur normal
        </button>
        <button type="button" className="btn small-btn" disabled={!data?.length} onClick={random}>
          🎲 Au hasard
        </button>
      </div>
      <ul className="cursor-grid">
        {searching
          ? results.map((p) => {
              const id = pokemonCursorId(p.id);
              const name = p.nameFr ?? p.nameEn ?? p.slug;
              return (
                <li key={id}>
                  <button type="button" className={current === id ? 'active' : undefined} aria-pressed={current === id} title={name} onClick={() => onPick(id)}>
                    <img src={p.imageUrl} alt="" width={40} height={40} loading="lazy" decoding="async" />
                    <span>{name}</span>
                  </button>
                </li>
              );
            })
          : CUSTOM_CURSORS.map((c) => (
              <li key={c.id}>
                <button type="button" className={current === c.id ? 'active' : undefined} aria-pressed={current === c.id} title={c.label} onClick={() => onPick(c.id)}>
                  <img src={customSrc(c.id)} alt="" width={40} height={30} className="pixel" />
                  <span>{c.label}</span>
                </button>
              </li>
            ))}
      </ul>
      <p className="muted small" role="status">
        {searching
          ? results.length
            ? results.length === MAX_RESULTS && `${MAX_RESULTS} premiers résultats : affinez la recherche.`
            : 'Aucun Pokémon trouvé.'
          : `Tapez un nom pour choisir parmi les ${data?.length ?? 0} Pokémon.`}
      </p>
    </div>
  );
}
