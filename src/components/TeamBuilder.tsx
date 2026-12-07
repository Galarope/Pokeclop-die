import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { PokemonSummary } from '../domain/types';
import { searchIndex, searchPokemon } from '../lib/search';
import { TypeBadge, pad, typeVars } from './Pokemon';
import { ShareTeamButton, TeamImageButton, TeamWeaknesses } from './TeamParts';
import { TeamRecommendations } from './TeamRecommendations';

const MAX_MEMBERS = 6;
const MAX_RESULTS = 18;

export interface TeamDraft {
  /** équipe sauvegardée en cours de modification (absent : nouvelle équipe) */
  id?: string;
  name: string;
  members: number[];
}

interface Props {
  pokemon: PokemonSummary[];
  initial?: TeamDraft;
  onSave: (draft: TeamDraft) => void;
  onClose: () => void;
}

/** Éditeur d'équipe : recherche, 6 emplacements réordonnables, analyse en direct, sauvegarde, lien et image. */
export function TeamBuilderDialog({ pokemon, initial, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null);
  const byId = useMemo(() => new Map(pokemon.map((p) => [p.id, p])), [pokemon]);
  const [members, setMembers] = useState<number[]>(() => (initial?.members ?? []).filter((id) => byId.has(id)).slice(0, MAX_MEMBERS));
  const [name, setName] = useState(initial?.name ?? '');
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const index = useMemo(() => searchIndex(pokemon), [pokemon]);
  const results = useMemo(() => searchPokemon(index, deferred, MAX_RESULTS), [index, deferred]);
  const team = members.map((id) => byId.get(id)!);
  const full = members.length >= MAX_MEMBERS;
  const editing = Boolean(initial?.id);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => void setTimeout(() => opener.current?.focus?.(), 0);
  }, []);

  const add = (p: PokemonSummary) => setMembers((l) => (l.length >= MAX_MEMBERS || l.includes(p.id) ? l : [...l, p.id]));
  const remove = (i: number) => setMembers((l) => l.filter((_, j) => j !== i));
  const move = (i: number, step: -1 | 1) =>
    setMembers((l) => {
      const j = i + step;
      if (j < 0 || j >= l.length) return l;
      const next = [...l];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  return (
    <dialog ref={ref} className="modal region-modal" aria-labelledby="builder-title" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="region-body" style={{ ['--region' as string]: 'var(--accent)' }}>
        <header className="region-head">
          <h2 id="builder-title">{editing ? `Modifier « ${initial?.name} »` : 'Créer une équipe'}</h2>
          <button type="button" className="btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </header>

        <ol className="builder-slots" aria-label={`Équipe (${members.length} sur ${MAX_MEMBERS})`}>
          {Array.from({ length: MAX_MEMBERS }, (_, i) => {
            const p = team[i];
            if (!p) {
              return (
                <li key={`empty-${i}`} className="builder-slot empty">
                  <button type="button" className="builder-empty" onClick={() => searchRef.current?.focus()} aria-label="Ajouter un Pokémon">
                    +
                  </button>
                </li>
              );
            }
            const label = p.nameFr ?? p.nameEn ?? p.slug;
            return (
              <li key={p.id} className="builder-slot tile typed" style={typeVars(p.types)}>
                <span className="muted num">{pad(p.id)}</span>
                <img src={p.imageUrl} alt="" width={80} height={80} />
                <strong>{label}</strong>
                <span className="badges">
                  {p.types.map((t) => (
                    <TypeBadge key={t.slug} type={t} />
                  ))}
                </span>
                <span className="builder-slot-actions">
                  <button type="button" className="btn small-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Avancer ${label}`}>
                    ←
                  </button>
                  <button type="button" className="btn small-btn btn-danger" onClick={() => remove(i)} aria-label={`Retirer ${label}`}>
                    ✕
                  </button>
                  <button type="button" className="btn small-btn" disabled={i === members.length - 1} onClick={() => move(i, 1)} aria-label={`Reculer ${label}`}>
                    →
                  </button>
                </span>
              </li>
            );
          })}
        </ol>

        <div className="builder-search">
          <input
            ref={searchRef}
            type="search"
            autoFocus
            value={query}
            disabled={full}
            placeholder={full ? 'Équipe complète (6 Pokémon)' : 'Ajouter un Pokémon : nom ou n°'}
            aria-label="Rechercher un Pokémon à ajouter"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const first = results.find((p) => !members.includes(p.id));
              if (first) {
                add(first);
                setQuery('');
              }
            }}
          />
          {deferred.trim() && !full && (
            <ul className="builder-results">
              {results.map((p) => {
                const inTeam = members.includes(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={inTeam}
                      title={inTeam ? 'Déjà dans l’équipe' : undefined}
                      onClick={() => {
                        add(p);
                        setQuery('');
                        searchRef.current?.focus();
                      }}
                    >
                      <img src={p.imageUrl} alt="" width={48} height={48} loading="lazy" decoding="async" />
                      <span>{p.nameFr ?? p.nameEn ?? p.slug}</span>
                      <span className="muted small">{pad(p.id)}</span>
                    </button>
                  </li>
                );
              })}
              {!results.length && <li className="muted small">Aucun Pokémon trouvé.</li>}
            </ul>
          )}
        </div>

        {team.length > 0 && <TeamWeaknesses team={team} />}
        {team.length > 0 && <TeamRecommendations team={team} pokemon={pokemon} onPick={add} />}

        <form
          className="team-actions builder-save"
          onSubmit={(e) => {
            e.preventDefault();
            if (!members.length) return;
            onSave({ id: initial?.id, name, members });
            ref.current?.close();
          }}
        >
          <input type="text" aria-label="Nom de l’équipe" placeholder="Nom de l’équipe (facultatif)" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn primary" disabled={!members.length}>
            💾 {editing ? 'Enregistrer les modifications' : 'Sauvegarder l’équipe'}
          </button>
          <ShareTeamButton ids={members} name={name} />
          <TeamImageButton team={team} name={name} />
        </form>
      </div>
    </dialog>
  );
}
