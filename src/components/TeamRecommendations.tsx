import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { TYPE_FR } from '../data/typeChart';
import type { PokemonSummary } from '../domain/types';
import { recommendTeam } from '../lib/teamAnalysis';

/** `onPick` (éditeur d'équipe) : chaque suggestion reçoit un bouton pour l'ajouter directement. */
export function TeamRecommendations({
  team,
  abilities = [],
  pokemon,
  onPick,
}: {
  team: PokemonSummary[];
  /** talent choisi pour chaque membre (indice ; le premier si absent) */
  abilities?: (number | undefined)[];
  pokemon: PokemonSummary[];
  onPick?: (p: PokemonSummary) => void;
}) {
  // L'analyse parcourt les 1025 espèces : recalculée seulement quand la composition change (les tableaux sont souvent recréés).
  const teamKey = team.map((p, i) => `${p.id}_${abilities[i] ?? 0}`).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const analysis = useMemo(() => (team.length ? recommendTeam(team, pokemon, abilities) : undefined), [teamKey, pokemon]);
  if (!analysis) return null;
  const { uncovered, vulnerable, suggestions } = analysis;
  return (
    <section className="team-weak">
      <h3>Couverture et suggestions</h3>
      <p className="muted small">Estimation basée sur les types et les talents défensifs des membres, sans leurs attaques.</p>
      <p>Types sans attaque super efficace : {uncovered.length ? uncovered.map((t) => TYPE_FR[t]).join(', ') : 'aucun'}.</p>
      <p>Faiblesses collectives : {vulnerable.length ? vulnerable.map((t) => TYPE_FR[t]).join(', ') : 'aucune'}.</p>
      {suggestions.length ? (
        <ul>
          {suggestions.map(({ pokemon: p, coverage, resistance }) => (
            <li key={p.id}>
              <Link to={`/?p=${p.id}`}>{p.nameFr ?? p.nameEn ?? p.slug}</Link>
              {' — '}{coverage.length ? `couvre ${coverage.map((t) => TYPE_FR[t]).join(', ')}` : ''}
              {coverage.length && resistance.length ? ' ; ' : ''}
              {resistance.length ? `résiste à ${resistance.map((t) => TYPE_FR[t]).join(', ')}` : ''}
              {onPick && team.length < 6 && (
                <>
                  {' '}
                  <button type="button" className="btn small-btn" onClick={() => onPick(p)} aria-label={`Ajouter ${p.nameFr ?? p.nameEn ?? p.slug} à l’équipe`}>
                    + Ajouter
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : <p>Aucune suggestion améliorant ces critères.</p>}
    </section>
  );
}
