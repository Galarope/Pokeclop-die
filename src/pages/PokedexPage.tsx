import { lazy, Suspense, useDeferredValue, useEffect, useMemo } from 'react';
import { SelectField, TextField } from '../components/Fields';
import { PokemonTile } from '../components/Pokemon';
import { whenIdle } from '../lib/idle';
import { Empty, ErrorBox, Loading, SkeletonGrid } from '../components/Status';
import type { PokemonSummary } from '../domain/types';
import { generationLabel } from '../lib/utils';
import { usePokemonList } from '../hooks/usePokemonList';
import { useUrlState } from '../hooks/useUrlState';
import { normalize } from '../lib/utils';
import { Link } from 'react-router-dom';
import { thumbUrl } from '../api/pokeapi';
import { useProgressiveList } from '../hooks/useProgressiveList';

// La fiche (et toute la partie cartes TCGdex qu'elle embarque) est un chunk séparé, préchargé une fois la page affichée.
const loadPokemonModal = () => import('../components/PokemonModal');
const PokemonModal = lazy(() => loadPokemonModal().then((m) => ({ default: m.PokemonModal })));

/**
 * Les trois mascottes du site (celles des curseurs) : Axoloto, Mustébouée au centre, Pikachu.
 * Affichées sans attendre la liste (miniatures locales, Mustébouée préchargée dans index.html) : élément LCP sur ordinateur.
 */
const MASCOTS = [
  { id: 194, className: 'mascot mascot-left', size: 130 },
  { id: 418, className: 'mascot mascot-main', size: 210 },
  { id: 25, className: 'mascot mascot-right', size: 130 },
];

/** Première tranche de tuiles : environ deux écrans (≈ 24 sur un téléphone, 48 au plus sur ordinateur). */
const FIRST_TILES =
  typeof window === 'undefined' ? 48 : Math.min(48, Math.max(12, Math.ceil(window.innerWidth / 190) * Math.ceil(window.innerHeight / 260) * 2));

function Mascots() {
  return (
    <div className="mascots" aria-hidden="true">
      {MASCOTS.map((m) => (
        <img
          key={m.id}
          className={m.className}
          src={thumbUrl(m.id)}
          alt=""
          width={m.size}
          height={m.size}
          // Masquées sur mobile : les deux petites ne sont alors pas téléchargées (lazy), la principale est préchargée.
          fetchPriority={m.id === 418 ? 'high' : 'low'}
          loading={m.id === 418 ? undefined : 'lazy'}
        />
      ))}
    </div>
  );
}

export function PokedexPage() {
  const { data, error, loading, reload } = usePokemonList();
  const { values, set } = useUrlState(['q', 'gen', 'type', 'p'] as const);
  const openId = Number(values.p) || undefined;
  // La frappe reste fluide : le filtrage des 1025 tuiles est traité en priorité basse.
  const deferredQ = useDeferredValue(values.q);

  const types = useMemo(() => {
    const m = new Map<string, string>();
    data?.forEach((p) => p.types.forEach((t) => m.set(t.slug, t.labelFr ?? t.slug)));
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [data]);

  const gens = useMemo(
    () => [...new Set(data?.map((p) => p.generation))].sort((a, b) => a - b).map((g) => ({ value: String(g), label: generationLabel(g) })),
    [data],
  );

  useEffect(() => whenIdle(() => void loadPokemonModal().catch(() => undefined)), []);

  // Noms normalisés calculés une fois par liste, pas à chaque frappe pour les 1025 espèces.
  const searchable = useMemo(
    () => (data ?? []).map((p) => ({ p, fr: normalize(p.nameFr ?? ''), en: normalize(p.nameEn ?? ''), id: String(p.id) })),
    [data],
  );

  const filtered = useMemo(() => {
    const q = normalize(deferredQ);
    const gen = Number(values.gen);
    const out: PokemonSummary[] = [];
    for (const { p, fr, en, id } of searchable) {
      if (values.gen && p.generation !== gen) continue;
      if (values.type && !p.types.some((t) => t.slug === values.type)) continue;
      if (q && !fr.includes(q) && !en.includes(q) && id !== q) continue;
      out.push(p);
    }
    return out;
  }, [searchable, deferredQ, values.gen, values.type]);

  // Tuiles ajoutées par tranches au défilement : quelques dizaines au premier affichage au lieu de 1025.
  const { visible, sentinel, more } = useProgressiveList(filtered, `${deferredQ}|${values.gen}|${values.type}`, FIRST_TILES);

  const onGridClick = (e: React.MouseEvent<HTMLUListElement>) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('button[data-id]')?.dataset.id;
    if (id) set({ p: id }, false);
  };

  return (
    <>
      <header className="page-hero dex-hero">
        <div>
          <p className="eyebrow">Encyclopédie Pokémon & JCC</p>
          <h1>Pokédex</h1>
          <p className="lede">Chaque espèce, ses formes, ses évolutions et toutes ses cartes, en français et en anglais.</p>
        </div>
        <Mascots />
      </header>
      <div className="team-actions pokedex-actions">
        <Link className="btn" to="/comparer">Comparer des Pokémon</Link>
        <button type="button" className="btn" disabled={!filtered.length} onClick={() => set({ p: filtered[Math.floor(Math.random() * filtered.length)].id }, false)}>🎲 Pokémon surprise</button>
      </div>
      <form className="filters filters-bar" onSubmit={(e) => e.preventDefault()} aria-label="Filtres du Pokédex">
        <TextField label="Nom ou numéro" value={values.q} onChange={(v) => set({ q: v })} placeholder="Pikachu, 25…" />
        <SelectField label="Génération" value={values.gen} onChange={(v) => set({ gen: v })} options={gens} />
        <SelectField label="Type" value={values.type} onChange={(v) => set({ type: v })} options={types} />
      </form>
      {loading && !data && (
        <>
          <Loading label="Chargement des Pokémon…" />
          <SkeletonGrid />
        </>
      )}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && (
        <>
          <p className="result-count" role="status">
            <strong>{filtered.length}</strong> Pokémon
          </p>
          {filtered.length ? (
            <ul className="grid pokemon-grid" onClick={onGridClick}>
              {visible.map((p) => (
                <PokemonTile key={p.id} p={p} />
              ))}
            </ul>
          ) : (
            <Empty>Aucun Pokémon ne correspond à ces filtres.</Empty>
          )}
          {more && <div ref={sentinel} className="grid-sentinel" aria-hidden="true" />}
        </>
      )}
      {openId && (
        <Suspense fallback={null}>
          <PokemonModal id={openId} onClose={() => set({ p: '' }, false)} onSelect={(id) => set({ p: id }, false)} />
        </Suspense>
      )}
    </>
  );
}
