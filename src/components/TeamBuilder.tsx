import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { PokemonSummary } from '../domain/types';
import { abilityLabel, clampAbility, formsOf, indexWithForms, speciesIdOf } from '../lib/forms';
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
  /** n° des membres (forme alternative : son n° PokéAPI ≥ 10001) */
  members: number[];
  /** talent choisi pour chaque membre (indice ; 0 ou absent : le premier) */
  abilities?: number[];
}

interface Slot {
  id: number;
  ability: number;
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
  const byId = useMemo(() => indexWithForms(pokemon), [pokemon]);
  const [slots, setSlots] = useState<Slot[]>(() =>
    (initial?.members ?? [])
      .flatMap((id, i) => {
        const p = byId.get(id);
        return p ? [{ id, ability: clampAbility(p, initial?.abilities?.[i]) }] : [];
      })
      .slice(0, MAX_MEMBERS),
  );
  const [name, setName] = useState(initial?.name ?? '');
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const index = useMemo(() => searchIndex(pokemon), [pokemon]);
  const results = useMemo(() => searchPokemon(index, deferred, MAX_RESULTS), [index, deferred]);
  const members = slots.map((s) => s.id);
  const abilities = slots.map((s) => s.ability);
  const team = members.map((id) => byId.get(id)!);
  const speciesInTeam = new Set(team.map(speciesIdOf));
  const full = members.length >= MAX_MEMBERS;
  const editing = Boolean(initial?.id);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => void setTimeout(() => opener.current?.focus?.(), 0);
  }, []);

  // Une espèce au plus par équipe, quelle que soit sa forme.
  const add = (p: PokemonSummary) =>
    setSlots((l) => (l.length >= MAX_MEMBERS || l.some((s) => speciesIdOf(byId.get(s.id)!) === speciesIdOf(p)) ? l : [...l, { id: p.id, ability: 0 }]));
  const remove = (i: number) => setSlots((l) => l.filter((_, j) => j !== i));
  /** Change de forme en gardant le même talent s'il existe encore (ex. Lévitation pour toutes les formes de Motisma). */
  const setForm = (i: number, formId: number) =>
    setSlots((l) =>
      l.map((s, j) => {
        if (j !== i) return s;
        const slug = byId.get(s.id)?.abilities?.[s.ability]?.slug;
        const next = byId.get(formId);
        const kept = next?.abilities?.findIndex((a) => a.slug === slug) ?? -1;
        return { id: formId, ability: kept > 0 ? kept : 0 };
      }),
    );
  const setAbility = (i: number, ability: number) => setSlots((l) => l.map((s, j) => (j === i ? { ...s, ability } : s)));
  const move = (i: number, step: -1 | 1) =>
    setSlots((l) => {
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
            const forms = formsOf(p, byId);
            const choices = p.abilities ?? [];
            return (
              <li key={p.id} className="builder-slot tile typed" style={typeVars(p.types)}>
                <span className="muted num">{pad(speciesIdOf(p))}</span>
                <img src={p.imageUrl} alt="" width={80} height={80} />
                <strong title={label}>{label}</strong>
                <span className="badges">
                  {p.types.map((t) => (
                    <TypeBadge key={t.slug} type={t} />
                  ))}
                </span>
                {forms.length > 1 && (
                  <select className="builder-select" value={p.id} aria-label={`Forme de ${label}`} title="Forme" onChange={(e) => setForm(i, Number(e.target.value))}>
                    {forms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.speciesId ? (f.nameFr ?? f.nameEn ?? f.slug) : 'Forme de base'}
                      </option>
                    ))}
                  </select>
                )}
                {choices.length > 1 ? (
                  <select className="builder-select" value={abilities[i]} aria-label={`Talent de ${label}`} title="Talent" onChange={(e) => setAbility(i, Number(e.target.value))}>
                    {choices.map((a, k) => (
                      <option key={a.slug} value={k}>
                        {abilityLabel(a)}
                      </option>
                    ))}
                  </select>
                ) : (
                  choices[0] && <span className="small muted" title="Talent">{choices[0].nameFr ?? choices[0].slug}</span>
                )}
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
              const first = results.find((p) => !speciesInTeam.has(p.id));
              if (first) {
                add(first);
                setQuery('');
              }
            }}
          />
          {deferred.trim() && !full && (
            <ul className="builder-results">
              {results.map((p) => {
                const inTeam = speciesInTeam.has(p.id);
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

        {team.length > 0 && <TeamWeaknesses team={team} abilities={abilities} />}
        {team.length > 0 && <TeamRecommendations team={team} abilities={abilities} pokemon={pokemon} onPick={add} />}

        <form
          className="team-actions builder-save"
          onSubmit={(e) => {
            e.preventDefault();
            if (!members.length) return;
            onSave({ id: initial?.id, name, members, abilities });
            ref.current?.close();
          }}
        >
          <input type="text" aria-label="Nom de l’équipe" placeholder="Nom de l’équipe (facultatif)" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn primary" disabled={!members.length}>
            💾 {editing ? 'Enregistrer les modifications' : 'Sauvegarder l’équipe'}
          </button>
          <ShareTeamButton ids={members} abilities={abilities} name={name} />
          <TeamImageButton team={team} name={name} />
        </form>
      </div>
    </dialog>
  );
}
