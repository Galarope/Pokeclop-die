import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveTeamName, useSavedTeams } from '../lib/savedTeams';
import { Link, useSearchParams } from 'react-router-dom';
import { TYPES, TYPE_FR, effectiveness } from '../data/typeChart';
import type { PokemonSummary } from '../domain/types';
import { usePokemonList } from '../hooks/usePokemonList';
import { Loading, ErrorBox } from '../components/Status';
import { TeamRecommendations } from '../components/TeamRecommendations';
import { exportBackup, importBackup, parseBackup } from '../lib/backup';
import { NAME_PARAM, parseTeamMembers, parseTeamName, TEAM_PARAM } from '../lib/teamLink';
import { indexWithForms, isRegionalForm, speciesIdOf } from '../lib/forms';
import { ShareTeamButton, TeamCards, TeamImageButton, TeamWeaknesses } from '../components/TeamParts';
import { TeamBuilderDialog, type TeamDraft } from '../components/TeamBuilder';

const GENERATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const shuffle = <T,>(a: T[]): T[] => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

interface Options {
  gens: number[];
  size: number;
  requiredTypes: string[];
  distinctTypes: boolean;
}

const typesOf = (p: PokemonSummary) => p.types.map((t) => t.slug);

/** Formes finales (aucune espèce n'évolue à partir d'elles) et accès aux évolutions directes. */
function evolutionIndex(all: PokemonSummary[]) {
  const children = new Map<number, PokemonSummary[]>();
  for (const p of all) {
    if (p.evolvesFromId) children.set(p.evolvesFromId, [...(children.get(p.evolvesFromId) ?? []), p]);
  }
  const finals = (p: PokemonSummary): PokemonSummary[] => {
    const next = children.get(p.id);
    return next?.length ? next.flatMap(finals) : [p];
  };
  return { isFinal: (p: PokemonSummary) => !children.has(p.id), finals };
}

/** Complète `fixed` (Pokémon verrouillés / obligatoires) avec des Pokémon du pool ; renvoie une erreur lisible si impossible. */
function generate(all: PokemonSummary[], o: Options, fixedIn: PokemonSummary[]): { team?: PokemonSummary[]; error?: string } {
  const evo = evolutionIndex(all);
  const fixed = fixedIn.map((p) => {
    const options = evo.finals(p);
    return options[Math.floor(Math.random() * options.length)];
  });
  // Formes régionales comprises, chacune dans la génération de sa région (Sulfura de Galar : 8e). Une forme n'est
  // retenue que si son espèce est un stade final : Miaouss de Galar évolue en Berserkatt, il n'est donc pas final.
  const regional = all.flatMap((p) => (evo.isFinal(p) ? (p.varieties ?? []).filter(isRegionalForm) : []));
  const pool = [...all.filter(evo.isFinal), ...regional].filter((p) => o.gens.includes(p.generation) && !fixed.some((f) => speciesIdOf(f) === speciesIdOf(p)));
  if (fixed.length > o.size) return { error: `Trop de Pokémon obligatoires/verrouillés pour une équipe de ${o.size}.` };
  if (o.distinctTypes && fixed.some((p, i) => typesOf(p).some((t) => fixed.slice(0, i).some((q) => typesOf(q).includes(t))))) {
    return { error: 'Les Pokémon obligatoires partagent déjà un type : décochez « types tous différents ».' };
  }

  for (let attempt = 0; attempt < 50; attempt++) {
    const team = [...fixed];
    const used = new Set(team.flatMap(typesOf));
    const candidates = shuffle(pool);
    // Une seule fois chaque espèce : pas de Sulfura et de Sulfura de Galar dans la même équipe.
    const isNew = (p: PokemonSummary) => !team.some((q) => speciesIdOf(q) === speciesIdOf(p));
    const fits = (p: PokemonSummary) => !o.distinctTypes || typesOf(p).every((t) => !used.has(t));
    const add = (p: PokemonSummary) => {
      team.push(p);
      typesOf(p).forEach((t) => used.add(t));
    };

    // Chaque type exigé doit être couvert par au moins un membre.
    for (const t of shuffle(o.requiredTypes)) {
      if (team.some((p) => typesOf(p).includes(t)) || team.length >= o.size) continue;
      const pick = candidates.find((p) => isNew(p) && typesOf(p).includes(t) && fits(p));
      if (pick) add(pick);
    }
    for (const p of candidates) {
      if (team.length >= o.size) break;
      if (isNew(p) && fits(p)) add(p);
    }
    const okTypes = o.requiredTypes.every((t) => team.some((p) => typesOf(p).includes(t)));
    if (team.length === o.size && okTypes) return { team: shuffle(team) };
  }
  return { error: 'Impossible de générer une équipe avec ces conditions. Élargissez les générations ou retirez une contrainte.' };
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function TeamGenerator({ pokemon, onSave }: { pokemon: PokemonSummary[]; onSave: (name: string, ids: number[], abilities?: number[]) => void }) {
  const [saveName, setSaveName] = useState('');
  const [saved, setSaved] = useState(false);
  const [gens, setGens] = useState<number[]>(GENERATIONS);
  const [size, setSize] = useState(6);
  const [requiredTypes, setRequiredTypes] = useState<string[]>([]);
  const [distinctTypes, setDistinctTypes] = useState(false);
  const [requiredText, setRequiredText] = useState('');
  const [requiredPokemon, setRequiredPokemon] = useState<PokemonSummary[]>([]);
  const [team, setTeam] = useState<PokemonSummary[]>([]);
  const [locked, setLocked] = useState<number[]>([]);
  const [error, setError] = useState<string>();
  // Espèces et formes régionales (Sulfura de Galar, Feunard d'Alola…) : toutes peuvent être exigées.
  const choices = useMemo(() => [...pokemon, ...pokemon.flatMap((p) => (p.varieties ?? []).filter(isRegionalForm))], [pokemon]);

  const addRequired = (text: string) => {
    setRequiredText(text);
    // Apostrophe droite ou typographique (« Raichu d'Alola » comme « Raichu d’Alola »).
    const key = (v?: string) => v?.trim().toLowerCase().replace(/’/g, "'");
    const t = key(text);
    const match = t ? choices.find((p) => key(p.nameFr) === t || key(p.nameEn) === t) : undefined;
    if (match) {
      setRequiredPokemon((l) => (l.some((p) => p.id === match.id) ? l : [...l, match]));
      setRequiredText('');
    }
  };

  const run = (keepLocked: boolean) => {
    if (!gens.length) return setError('Choisissez au moins une génération.');
    const keep = keepLocked ? team.filter((p) => locked.includes(p.id)) : [];
    const fixed = [...keep, ...requiredPokemon.filter((r) => !keep.some((k) => k.id === r.id))];
    const res = generate(pokemon, { gens, size, requiredTypes, distinctTypes }, fixed);
    setError(res.error);
    if (res.team) {
      setSaved(false);
      setTeam(res.team);
      if (!keepLocked) setLocked([]);
    }
  };

  return (
    <div>
      <form className="team-form" onSubmit={(e) => e.preventDefault()}>
        <fieldset>
          <legend>Générations</legend>
          <div className="check-row">
            {GENERATIONS.map((g) => (
              <label key={g} className="check">
                <input type="checkbox" checked={gens.includes(g)} onChange={() => setGens((l) => toggle(l, g))} /> {g}
              </label>
            ))}
            <button type="button" className="btn small-btn" onClick={() => setGens(gens.length === GENERATIONS.length ? [] : GENERATIONS)}>
              {gens.length === GENERATIONS.length ? 'Aucune' : 'Toutes'}
            </button>
          </div>
        </fieldset>

        <fieldset>
          <legend>Types obligatoires dans l’équipe</legend>
          <div className="check-row">
            {TYPES.map((t) => (
              <label key={t} className={`type type-${t} type-check${requiredTypes.includes(t) ? ' on' : ''}`}>
                <input type="checkbox" checked={requiredTypes.includes(t)} onChange={() => setRequiredTypes((l) => toggle(l, t))} />
                {TYPE_FR[t]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="team-form-row">
          <label className="field">
            <span>Taille de l’équipe</span>
            <input type="number" min={1} max={6} value={size} onChange={(e) => setSize(Math.min(6, Math.max(1, Number(e.target.value) || 1)))} />
          </label>
          <label className="field">
            <span>Pokémon obligatoire (nom FR ou EN)</span>
            <input type="search" list="req-names" value={requiredText} placeholder="Pikachu" onChange={(e) => addRequired(e.target.value)} />
            <datalist id="req-names">
              {choices.map((p) => (
                <option key={p.id} value={p.nameFr ?? p.nameEn ?? p.slug} label={p.nameEn} />
              ))}
            </datalist>
          </label>
          <label className="check">
            <input type="checkbox" checked={distinctTypes} onChange={(e) => setDistinctTypes(e.target.checked)} /> Types tous différents
          </label>
        </div>

        {requiredPokemon.length > 0 && (
          <ul className="chips">
            {requiredPokemon.map((p) => (
              <li key={p.id}>
                {p.nameFr ?? p.nameEn}{' '}
                <button type="button" className="chip-x" aria-label={`Retirer ${p.nameFr ?? p.nameEn}`} onClick={() => setRequiredPokemon((l) => l.filter((x) => x.id !== p.id))}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="team-actions">
          <button type="button" className="btn primary" onClick={() => run(false)}>
            🎲 Générer
          </button>
          {team.length > 0 && locked.length > 0 && (
            <button type="button" className="btn" onClick={() => run(true)}>
              Relancer (garder les 🔒)
            </button>
          )}
        </div>
      </form>

      {error && (
        <p className="status" role="alert">
          {error}
        </p>
      )}

      {team.length > 0 && <TeamCards team={team} label="Équipe générée" locked={locked} onToggleLock={(id) => setLocked((l) => toggle(l, id))} />}
      {team.length > 0 && <TeamWeaknesses team={team} />}
      {team.length > 0 && <TeamRecommendations team={team} pokemon={pokemon} />}
      {team.length > 0 && (
        <form
          className="team-actions"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(saveName, team.map((p) => p.id));
            setSaveName('');
            setSaved(true);
          }}
        >
          <input
            type="text"
            aria-label="Nom de l’équipe"
            placeholder="Nom de l’équipe (facultatif)"
            maxLength={80}
            value={saveName}
            onChange={(e) => {
              setSaveName(e.target.value);
              setSaved(false);
            }}
          />
          <button type="submit" className="btn">
            💾 Sauvegarder l’équipe
          </button>
          <ShareTeamButton ids={team.map((p) => p.id)} name={saveName} />
          <TeamImageButton team={team} name={saveName} />
          {saved && <span role="status">Équipe sauvegardée ✔</span>}
        </form>
      )}
    </div>
  );
}

function GeneratorDialog({ pokemon, onSave, onClose }: { pokemon: PokemonSummary[]; onSave: (name: string, ids: number[], abilities?: number[]) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => void setTimeout(() => opener.current?.focus?.(), 0);
  }, []);
  return (
    <dialog ref={ref} className="modal region-modal" aria-label="Générer une équipe" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="region-body" style={{ ['--region' as string]: 'var(--accent)' }}>
        <header className="region-head">
          <h2>Générer une équipe</h2>
          <button type="button" className="btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </header>
        <TeamGenerator pokemon={pokemon} onSave={onSave} />
      </div>
    </dialog>
  );
}

function SavedTeams({ pokemon, api, onEdit }: { pokemon: PokemonSummary[]; api: ReturnType<typeof useSavedTeams>; onEdit: (draft: TeamDraft) => void }) {
  const byId = useMemo(() => indexWithForms(pokemon), [pokemon]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  const doExport = () => {
    try {
      const url = URL.createObjectURL(new Blob([exportBackup(api.teams)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `pokeclopedie-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Export impossible.' });
    }
  };

  const doImport = async (file: File) => {
    try {
      const text = await file.text();
      const raw: unknown = JSON.parse(text);
      if (raw && typeof raw === 'object' && 'format' in raw && raw.format === 'pokeclopedie-teams') {
        const n = api.importJson(text);
        setMessage({ ok: true, text: `${n} équipe(s) importée(s).` });
      } else {
        const backup = parseBackup(text);
        const merged = importBackup(backup, api.teams);
        api.reload();
        setMessage({ ok: true, text: `Sauvegarde fusionnée : ${merged.teams} nouvelle(s) équipe(s), captures et succès mis à jour.` });
      }
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Fichier illisible.' });
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <section aria-labelledby="saved-title">
      <div className="saved-head">
        <h2 id="saved-title">Mes équipes ({api.teams.length})</h2>
        <div className="team-actions">
          <button type="button" className="btn" onClick={doExport}>
            ⬇ Exporter les données
          </button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            ⬆ Importer les données
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
        </div>
        <p className="muted small">Sauvegarde des équipes, captures, succès et curseur. L’import fusionne les équipes par identifiant, conserve le plus grand nombre de captures par espèce et la date la plus ancienne de chaque succès ; le curseur n’est repris que si aucun n’est choisi ici.</p>
      </div>
      {message && (
        <p className="status" role={message.ok ? 'status' : 'alert'}>
          {message.text}
        </p>
      )}
      {!api.teams.length && <p className="muted">Aucune équipe sauvegardée pour l’instant.</p>}
      <ul className="saved-list">
        {api.teams.map((t) => (
          <li key={t.id} className="trainer">
            <div className="saved-row">
              <input
                key={t.name}
                type="text"
                className="saved-name"
                aria-label="Nom de l’équipe"
                maxLength={80}
                defaultValue={t.name}
                onBlur={(e) => {
                  // Le champ n'est pas contrôlé : un nom vide est refusé par `rename`, donc on restaure l'affichage nous-mêmes.
                  const name = resolveTeamName(e.target.value, t.name);
                  e.target.value = name;
                  if (name !== t.name) api.rename(t.id, name);
                }}
              />
              <span className="muted small">{new Date(t.createdAt).toLocaleDateString('fr-FR')}</span>
              <button type="button" className="btn small-btn" onClick={() => onEdit({ id: t.id, name: t.name, members: t.members, abilities: t.abilities })}>
                ✏️ Modifier
              </button>
              <ShareTeamButton ids={t.members} abilities={t.abilities} name={t.name} className="btn small-btn" />
              <TeamImageButton team={t.members.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))} name={t.name} className="btn small-btn" />
              <button type="button" className="btn small-btn btn-danger" aria-label={`Supprimer « ${t.name} »`} onClick={() => window.confirm(`Supprimer « ${t.name} » ?`) && api.remove(t.id)}>
                🗑
              </button>
            </div>
            <ul className="team">
              {t.members.map((id, i) => {
                const p = byId.get(id);
                return (
                  <li key={`${id}-${i}`}>
                    <Link to={`/?p=${p ? speciesIdOf(p) : id}`} title={p?.nameFr ?? `n° ${id}`}>
                      {p ? <img src={p.imageUrl} alt="" loading="lazy" width={56} height={56} /> : <span className="team-ph" />}
                      <span className="small">{p?.nameFr ?? p?.nameEn ?? `#${id}`}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <TeamRecommendations
              team={t.members.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))}
              abilities={t.members.flatMap((id, i) => (byId.has(id) ? [t.abilities?.[i]] : []))}
              pokemon={pokemon}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Équipe reçue par lien (/equipe?t=…) : aperçu, analyse et ajout à « Mes équipes ». */
function SharedTeam({ pokemon, onSave, onEdit }: { pokemon: PokemonSummary[]; onSave: (name: string, ids: number[], abilities?: number[]) => void; onEdit: (draft: TeamDraft) => void }) {
  const [params, setParams] = useSearchParams();
  const [added, setAdded] = useState<string>();
  const byId = useMemo(() => indexWithForms(pokemon), [pokemon]);
  const raw = params.get(TEAM_PARAM);
  if (raw === null || !pokemon.length) return null;
  const members = parseTeamMembers(raw, (id) => byId.has(id));
  const ids = members.map((m) => m.id);
  const team = ids.map((id) => byId.get(id)!);
  const abilities = members.map((m, i) => (m.ability && m.ability < (team[i].abilities?.length ?? 0) ? m.ability : 0));
  const name = parseTeamName(params.get(NAME_PARAM));
  const close = () =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(TEAM_PARAM);
        next.delete(NAME_PARAM);
        return next;
      },
      { replace: true },
    );

  return (
    <section className="shared-team" aria-labelledby="shared-title">
      <div className="saved-head">
        <h2 id="shared-title">Équipe partagée{name ? ` : « ${name} »` : ''}</h2>
        <div className="team-actions">
          {team.length > 0 && (
            <button
              type="button"
              className="btn primary"
              disabled={added === raw}
              onClick={() => {
                onSave(name ?? '', ids, abilities);
                setAdded(raw);
              }}
            >
              {added === raw ? '✔ Ajoutée à mes équipes' : '💾 Ajouter à mes équipes'}
            </button>
          )}
          {team.length > 0 && (
            <button type="button" className="btn" onClick={() => onEdit({ name: name ?? '', members: ids, abilities })}>
              ✏️ Modifier une copie
            </button>
          )}
          {team.length > 0 && <TeamImageButton team={team} name={name} />}
          <button type="button" className="btn" onClick={close}>
            ✕ Fermer
          </button>
        </div>
      </div>
      {team.length ? (
        <>
          <TeamCards team={team} abilities={abilities} label={name ? `Équipe partagée « ${name} »` : 'Équipe partagée'} />
          <TeamWeaknesses team={team} abilities={abilities} />
          <TeamRecommendations team={team} abilities={abilities} pokemon={pokemon} />
        </>
      ) : (
        <p className="status" role="alert">
          Ce lien ne contient aucun Pokémon reconnu.
        </p>
      )}
    </section>
  );
}

function TeamsSection({ pokemon }: { pokemon: PokemonSummary[] }) {
  const api = useSavedTeams();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<TeamDraft>();
  return (
    <>
      <SharedTeam pokemon={pokemon} onSave={api.save} onEdit={setDraft} />
      <p className="team-actions">
        <button type="button" className="btn primary" disabled={!pokemon.length} onClick={() => setDraft({ name: '', members: [] })}>
          ✏️ Créer une équipe
        </button>
        <button type="button" className="btn" disabled={!pokemon.length} onClick={() => setOpen(true)}>
          🎲 Générer une équipe aléatoire
        </button>
      </p>
      <SavedTeams pokemon={pokemon} api={api} onEdit={setDraft} />
      {open && <GeneratorDialog pokemon={pokemon} onSave={api.save} onClose={() => setOpen(false)} />}
      {draft && (
        <TeamBuilderDialog
          pokemon={pokemon}
          initial={draft}
          onSave={(d) => (d.id ? api.update(d.id, d.name, d.members, d.abilities) : api.save(d.name, d.members, d.abilities))}
          onClose={() => setDraft(undefined)}
        />
      )}
    </>
  );
}

function Cell({ v }: { v: 0 | 0.5 | 1 | 2 }) {
  if (v === 0) return <td className="eff eff-0" title="N’affecte pas">✕<span className="sr-only"> aucun effet</span></td>;
  if (v === 0.5) return <td className="eff eff-half" title="Peu efficace">½<span className="sr-only"> peu efficace</span></td>;
  if (v === 2) return <td className="eff eff-2" title="Super efficace">2<span className="sr-only"> super efficace</span></td>;
  return <td className="eff eff-1" title="Efficacité normale">1</td>;
}

function TypeChart() {
  return (
    <section aria-labelledby="chart-title">
      <h2 id="chart-title">Tableau des types</h2>
      <ul className="legend">
        <li>
          <span className="eff eff-0">✕</span> Aucun effet
        </li>
        <li>
          <span className="eff eff-half">½</span> Peu efficace
        </li>
        <li>
          <span className="eff eff-1">1</span> Efficacité normale
        </li>
        <li>
          <span className="eff eff-2">2</span> Super efficace
        </li>
      </ul>
      <p className="muted small">Lignes : type de l’attaque. Colonnes : type du défenseur.</p>
      <div className="chart-scroll">
        <table className="type-chart">
          <caption className="sr-only">Efficacité de chaque type d’attaque contre chaque type de défenseur</caption>
          <thead>
            <tr>
              <th className="corner" scope="col">
                Att. ↓ / Déf. →
              </th>
              {TYPES.map((d) => (
                <th key={d} scope="col" className="col-head">
                  <span className={`type type-${d}`}>{TYPE_FR[d]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TYPES.map((a) => (
              <tr key={a}>
                <th scope="row" className="row-head">
                  <span className={`type type-${a}`}>{TYPE_FR[a]}</span>
                </th>
                {TYPES.map((d) => (
                  <Cell key={d} v={effectiveness(a, d)} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function TeamPage() {
  const { data, error, loading, reload } = usePokemonList();
  return (
    <>
      <header className="page-hero">
        <p className="eyebrow">Stratégie</p>
        <h1>Équipe et types</h1>
        <p className="lede">Composez votre équipe ou générez-la selon vos règles, vérifiez ses faiblesses, puis partagez-la par lien ou en image.</p>
      </header>
      {loading && <Loading label="Chargement du Pokédex…" />}
      {error && <ErrorBox error={error} onRetry={reload} />}
      <TeamsSection pokemon={data ?? []} />
      <TypeChart />
    </>
  );
}
