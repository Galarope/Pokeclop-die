import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePokemonList } from '../hooks/usePokemonList';
import { searchIndex, searchPokemon } from '../lib/search';
import { normalize } from '../lib/utils';
import { pad } from './Pokemon';

const MAX_POKEMON = 8;

const PAGES = [
  { label: 'Pokédex', path: '/', keywords: 'pokedex accueil liste' },
  { label: 'Cartes', path: '/cards', keywords: 'cartes jcc tcg extensions' },
  { label: 'Régions', path: '/regions', keywords: 'regions generations kanto johto hoenn sinnoh unys kalos alola galar paldea' },
  { label: 'Équipe & types', path: '/equipe', keywords: 'equipe team types tableau faiblesses generateur' },
  { label: 'Comparer', path: '/comparer', keywords: 'comparer comparaison stats' },
];

interface Item {
  key: string;
  label: string;
  sub: string;
  img?: string;
  path: string;
}

export default function QuickSearchDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const { data } = usePokemonList();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const index = useMemo(() => searchIndex(data ?? []), [data]);

  const items = useMemo<Item[]>(() => {
    const q = normalize(query);
    const pages = PAGES.filter((p) => !q || normalize(`${p.label} ${p.keywords}`).includes(q)).map((p) => ({
      key: `page-${p.path}`,
      label: p.label,
      sub: 'Page',
      path: p.path,
    }));
    const pokemon = searchPokemon(index, query, MAX_POKEMON).map((p) => ({
      key: `p-${p.id}`,
      label: p.nameFr ?? p.nameEn ?? p.slug,
      sub: `${pad(p.id)}${p.nameEn && p.nameEn !== p.nameFr ? ` · ${p.nameEn}` : ''}`,
      img: p.imageUrl,
      path: `/?p=${p.id}`,
    }));
    return [...pokemon, ...pages];
  }, [index, query]);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    document.getElementById(`qs-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (item?: Item) => {
    if (!item) return;
    ref.current?.close();
    navigate(item.path);
  };

  return (
    <dialog ref={ref} className="modal quick-search" aria-label="Recherche rapide" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="quick-search-body">
        <input
          type="search"
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="qs-list"
          aria-activedescendant={items.length ? `qs-${active}` : undefined}
          aria-autocomplete="list"
          placeholder="Pokémon (nom ou n°) ou page…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setActive((a) => (items.length ? (a + step + items.length) % items.length : 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              choose(items[active]);
            }
          }}
        />
        <ul id="qs-list" role="listbox" className="quick-search-list" aria-label="Résultats">
          {items.map((item, i) => (
            <li
              key={item.key}
              id={`qs-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : undefined}
              onMouseMove={() => i !== active && setActive(i)}
              onClick={() => choose(item)}
            >
              {item.img ? <img src={item.img} alt="" width={40} height={40} loading="lazy" decoding="async" /> : <span className="qs-page-icon" aria-hidden="true">↪</span>}
              <span>
                <strong>{item.label}</strong>
                <span className="small muted">{item.sub}</span>
              </span>
            </li>
          ))}
        </ul>
        {query.trim() && !items.length && <p className="muted small">Aucun résultat.</p>}
        <p className="muted small quick-search-hint">
          <kbd>↑</kbd> <kbd>↓</kbd> pour naviguer · <kbd>Entrée</kbd> pour ouvrir · <kbd>Échap</kbd> pour fermer
        </p>
      </div>
    </dialog>
  );
}
