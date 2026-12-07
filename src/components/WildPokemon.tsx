import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { PokemonSummary } from '../domain/types';
import { usePokemonList } from '../hooks/usePokemonList';
import {
  clampTop,
  isCaught,
  nextSpawnDelay,
  pickSpecies,
  randomLeft,
  rarityLabel,
  recordCatch,
  recordEncounter,
  shinyArtwork,
  SHINY_ODDS,
  SPAWNS_KEY,
  speciesRarity,
  type CatchRarity,
} from '../lib/captures';

const MAX = 50;
const POP_MS = 900;
const CAPTURE_MS = 3300;

interface Spawn {
  id: number;
  pokemonId: number;
  shiny: boolean;
  left: number;
  top: number;
  size: number;
}

interface CatchPop {
  id: number;
  x: number;
  y: number;
  text: string;
  shiny: boolean;
}

interface Capture {
  id: number;
  pokemon: PokemonSummary;
  rarity: CatchRarity;
  shiny: boolean;
  caught: boolean;
  phase: 'animation' | 'result';
}

function loadItems(): Spawn[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SPAWNS_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX).flatMap((item): Spawn[] => {
      if (!item || typeof item !== 'object') return [];
      const value = item as Partial<Spawn>;
      if (![value.id, value.left, value.top, value.size].every((n) => typeof n === 'number' && Number.isFinite(n))) return [];
      if (!Number.isInteger(value.pokemonId) || (value.pokemonId ?? 0) <= 0) return [];
      return [
        {
          id: value.id ?? 0,
          pokemonId: value.pokemonId ?? 0,
          shiny: value.shiny === true,
          left: Math.max(0, Math.min(100, value.left ?? 0)),
          top: Math.max(0, value.top ?? 0),
          size: Math.max(40, Math.min(120, value.size ?? 40)),
        },
      ];
    });
  } catch {
    return [];
  }
}

/** Hauteur du contenu de la page, hors Pokémon sauvages (absolus, donc sans effet sur la hauteur du body). */
function usePageHeight(): number {
  // Lire offsetHeight pendant le rendu forcerait une mise en page synchrone au démarrage : on part de la hauteur de la
  // fenêtre (absente au pré-rendu), et le ResizeObserver donne la vraie hauteur dès sa première notification, après la mise en page.
  const [height, setHeight] = useState(() => (typeof window === 'undefined' ? 0 : window.innerHeight));
  useEffect(() => {
    const measure = () => setHeight(Math.max(document.body.offsetHeight, window.innerHeight));
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return height;
}

/** Pokémon sauvages qui apparaissent sur la page (toutes les espèces, selon leur rareté) et leur capture. */
export const WildPokemon = memo(function WildPokemon() {
  const { data: pokemon } = usePokemonList();
  const byId = useMemo(() => new Map((pokemon ?? []).map((p) => [p.id, p])), [pokemon]);
  const [items, setItems] = useState<Spawn[]>(loadItems);
  const [pops, setPops] = useState<CatchPop[]>([]);
  const [capture, setCapture] = useState<Capture>();
  const pageHeight = usePageHeight();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nextId = useRef(items.reduce((max, item) => Math.max(max, item.id), 0));
  const count = useRef(items.length);
  count.current = items.length;

  useEffect(() => {
    try {
      localStorage.setItem(SPAWNS_KEY, JSON.stringify(items));
    } catch {
      /* Les apparitions restent jouables en mémoire. */
    }
  }, [items]);

  useEffect(() => {
    if (!pokemon?.length) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(spawnOne, nextSpawnDelay());
    };
    // Tirage avec remise : la même espèce peut apparaître (et être capturée) plusieurs fois.
    const spawnOne = () => {
      // Page pleine : pas d'apparition, donc pas de rencontre comptée (elles l'étaient avant sans rien afficher).
      if (count.current < MAX) {
        const species = pickSpecies(pokemon);
        const size = 40 + Math.round(Math.random() * 80);
        const spawn: Spawn = {
          id: ++nextId.current,
          pokemonId: species.id,
          shiny: Math.random() < SHINY_ODDS,
          left: randomLeft(),
          top: window.scrollY + Math.random() * Math.max(window.innerHeight - size, 0),
          size,
        };
        count.current++;
        setItems((current) => [...current, spawn]);
        recordEncounter();
      }
      schedule();
    };
    schedule();
    return () => clearTimeout(timer);
  }, [pokemon]);

  useEffect(() => {
    if (!capture) return;
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    if (capture.phase !== 'animation') return;
    const timer = setTimeout(() => {
      setCapture((current) => (current?.id === capture.id ? { ...capture, phase: 'result' } : current));
    }, CAPTURE_MS);
    return () => clearTimeout(timer);
  }, [capture]);

  const imageOf = (p: PokemonSummary, shiny: boolean) => (shiny ? shinyArtwork(p.id) : p.imageUrl);

  return (
    <>
      {items.map((item) => {
        const species = byId.get(item.pokemonId);
        if (!species) return null;
        const name = species.nameFr ?? species.nameEn ?? species.slug;
        const rarity = speciesRarity(species);
        return (
          <button
            key={item.id}
            type="button"
            className={`wild-spawn rarity-${rarity}${item.shiny ? ' is-shiny' : ''}`}
            aria-label={`Capturer ${name}, rareté ${rarityLabel(rarity)}${item.shiny ? ', shiny' : ''}`}
            disabled={Boolean(capture)}
            style={{ left: `calc(${item.left}% - ${(item.size * item.left) / 100}px)`, top: clampTop(item.top, item.size, pageHeight), width: item.size, height: item.size }}
            onClick={(event) => {
              setItems((current) => current.filter((entry) => entry.id !== item.id));
              const caught = isCaught(item.shiny, rarity);
              const rect = event.currentTarget.getBoundingClientRect();
              const pop: CatchPop = {
                id: item.id,
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
                text: caught ? (item.shiny ? '✨' : '+1') : '✕',
                shiny: item.shiny,
              };
              setPops((current) => [...current, pop]);
              setTimeout(() => setPops((current) => current.filter((entry) => entry.id !== pop.id)), POP_MS);
              setCapture({ id: item.id, pokemon: species, rarity, shiny: item.shiny, caught, phase: 'animation' });
              if (caught) recordCatch(species.id, item.shiny);
            }}
          >
            <img src={imageOf(species, item.shiny)} alt="" draggable={false} />
            {item.shiny && (
              <span className="spawn-shiny" aria-hidden="true">
                ✨
              </span>
            )}
          </button>
        );
      })}
      {pops.length > 0 && (
        <div className="catch-layer" aria-hidden="true">
          {pops.map((pop) => (
            <span key={pop.id} className={`catch-pop${pop.shiny ? ' catch-pop-shiny' : ''}`} style={{ left: pop.x, top: pop.y }}>
              {pop.text}
            </span>
          ))}
        </div>
      )}
      {capture && (
        <dialog
          ref={dialogRef}
          className={`modal capture-modal${capture.shiny ? ' is-shiny' : ''}`}
          aria-labelledby="capture-title"
          onClose={() => setCapture(undefined)}
          onClick={(event) => event.target === dialogRef.current && dialogRef.current?.close()}
        >
          <div className={`capture-body capture-${capture.phase}`}>
            <div className="capture-stage" aria-hidden="true">
              {capture.phase === 'animation' ? (
                <>
                  <img className="capture-pokemon" src={imageOf(capture.pokemon, capture.shiny)} alt="" />
                  <span className="capture-ball">
                    <span />
                  </span>
                  {capture.shiny && <span className="capture-stars">✦ ✧ ✦</span>}
                </>
              ) : (
                <img className="capture-result-image" src={imageOf(capture.pokemon, capture.shiny)} alt="" />
              )}
            </div>
            {capture.phase === 'animation' ? (
              <>
                <h2 id="capture-title">Capture en cours…</h2>
                <p className="muted">{capture.shiny ? '✨ Un Pokémon shiny ! ✨' : 'La Poké Ball s’agite…'}</p>
              </>
            ) : (
              <>
                <h2 id="capture-title">
                  {!capture.caught
                    ? 'Le Pokémon s’est échappé !'
                    : capture.shiny
                      ? '✨ Incroyable, un shiny ! ✨'
                      : `${capture.pokemon.nameFr ?? capture.pokemon.nameEn ?? capture.pokemon.slug} capturé !`}
                </h2>
                <p className="muted">
                  {capture.pokemon.nameFr ?? capture.pokemon.nameEn ?? capture.pokemon.slug} · #{String(capture.pokemon.id).padStart(4, '0')} · {rarityLabel(capture.rarity)}
                  {capture.shiny ? ' · Shiny' : ''}
                </p>
                <button type="button" className="btn primary" onClick={() => dialogRef.current?.close()}>
                  Continuer
                </button>
              </>
            )}
          </div>
        </dialog>
      )}
    </>
  );
});
