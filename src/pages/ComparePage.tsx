import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TypeBadge } from '../components/Pokemon';
import { StatRadar } from '../components/StatRadar';
import { ErrorBox, Loading } from '../components/Status';
import { formatMultiplier } from '../data/abilities';
import { TYPE_FR, type TypeSlug } from '../data/typeChart';
import { STAT_KEYS, type PokemonSummary, type StatKey } from '../domain/types';
import { usePokemonList } from '../hooks/usePokemonList';
import { abilityLabel, indexWithForms, speciesIdOf } from '../lib/forms';
import { defenseProfile } from '../lib/teamAnalysis';

const LABELS: Record<StatKey, string> = {
  hp: 'PV', attack: 'Attaque', defense: 'Défense', 'special-attack': 'Attaque spéciale',
  'special-defense': 'Défense spéciale', speed: 'Vitesse',
};

const listTypes = (entries: { type: TypeSlug; m: number }[], empty: string) =>
  entries.map(({ type, m }) => `${TYPE_FR[type]} ${formatMultiplier(m)}`).join(', ') || empty;

function Selector({ label, all, value, onChange }: { label: string; all: PokemonSummary[]; value: string; onChange: (v: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choisir un Pokémon</option>
        {all.flatMap((p) => [p, ...(p.varieties ?? [])]).map((p) => (
          <option key={p.id} value={p.id}>#{speciesIdOf(p)} · {p.nameFr ?? p.nameEn ?? p.slug}</option>
        ))}
      </select>
    </label>
  );
}

interface Side {
  id: string;
  /** indice du talent choisi */
  ability: number;
}

export function ComparePage() {
  const { data, error, loading, reload } = usePokemonList();
  const [sides, setSides] = useState<Side[]>([{ id: '', ability: 0 }, { id: '', ability: 0 }]);
  const byId = useMemo(() => indexWithForms(data ?? []), [data]);
  const selected = sides.map((s) => byId.get(Number(s.id)));
  const profiles = selected.map((p, i) => (p ? defenseProfile(p, sides[i].ability) : undefined));
  const update = (i: number, next: Partial<Side>) => setSides((l) => l.map((s, j) => (j === i ? { ...s, ...next } : s)));
  return (
    <>
      <header className="page-hero"><p className="eyebrow">Pokédex</p><h1>Comparer des Pokémon</h1></header>
      {loading && <Loading label="Chargement des Pokémon…" />}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && (
        <>
          <div className="compare-selectors">
            <Selector label="Premier Pokémon" all={data} value={sides[0].id} onChange={(id) => update(0, { id, ability: 0 })} />
            <Selector label="Second Pokémon" all={data} value={sides[1].id} onChange={(id) => update(1, { id, ability: 0 })} />
          </div>
          <p className="muted small">Statistiques de base, types et talent choisi (formes alternatives comprises) ; les attaques ne sont pas prises en compte.</p>
          <StatRadar pokemon={selected} />
          <div className="chart-scroll">
            <table className="compare-table">
              <caption className="sr-only">Comparaison des Pokémon</caption>
              <thead><tr><th scope="col">Caractéristique</th>{selected.map((p, i) => <th scope="col" key={i}>{p ? <Link to={`/?p=${speciesIdOf(p)}`}>{p.nameFr ?? p.nameEn ?? p.slug}</Link> : '—'}</th>)}</tr></thead>
              <tbody>
                <tr><th scope="row">Types</th>{selected.map((p, i) => <td key={i}>{p ? p.types.map((t) => <TypeBadge key={t.slug} type={t} />) : '—'}</td>)}</tr>
                <tr>
                  <th scope="row">Talent</th>
                  {selected.map((p, i) => {
                    const choices = p?.abilities ?? [];
                    return (
                      <td key={i}>
                        {choices.length > 1 ? (
                          <select className="builder-select" value={sides[i].ability} aria-label={`Talent de ${p?.nameFr ?? p?.nameEn ?? p?.slug}`} onChange={(e) => update(i, { ability: Number(e.target.value) })}>
                            {choices.map((a, k) => <option key={a.slug} value={k}>{abilityLabel(a)}</option>)}
                          </select>
                        ) : choices[0] ? abilityLabel(choices[0]) : '—'}
                      </td>
                    );
                  })}
                </tr>
                <tr><th scope="row">Faiblesses</th>{profiles.map((d, i) => <td key={i}>{d ? listTypes(d.weak, 'Aucune') : '—'}</td>)}</tr>
                <tr><th scope="row">Résistances</th>{profiles.map((d, i) => <td key={i}>{d ? listTypes(d.resist, 'Aucune') : '—'}</td>)}</tr>
                <tr><th scope="row">Immunités</th>{profiles.map((d, i) => <td key={i}>{d ? d.immune.map((t) => TYPE_FR[t]).join(', ') || 'Aucune' : '—'}</td>)}</tr>
                {STAT_KEYS.map((key) => <tr key={key}><th scope="row">{LABELS[key]}</th>{selected.map((p, i) => <td key={i}>{p?.stats[key] ?? '—'}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
