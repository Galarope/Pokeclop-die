import { applyDefenseAbility } from '../data/abilities';
import { TYPES, effectiveness, multiplier, type TypeSlug } from '../data/typeChart';
import type { PokemonSummary } from '../domain/types';
import { abilityAt } from './forms';

const typesOf = (p: PokemonSummary) => p.types.map((t) => t.slug);

/** Multiplicateur subi par `p` face à une attaque : ses types, puis son talent (le n° `abilityIndex`, le premier par défaut). */
export function defenseMultiplier(attacker: TypeSlug, p: PokemonSummary, abilityIndex?: number): number {
  const types = typesOf(p);
  return applyDefenseAbility(abilityAt(p, abilityIndex)?.slug, attacker, multiplier(attacker, types), types);
}

export interface DefenseProfile {
  /** subis à plus de ×1, du plus fort au plus faible */
  weak: { type: TypeSlug; m: number }[];
  /** subis à moins de ×1 sans être annulés, du plus faible au plus fort */
  resist: { type: TypeSlug; m: number }[];
  immune: TypeSlug[];
}

export function defenseProfile(p: PokemonSummary, abilityIndex?: number): DefenseProfile {
  const all = TYPES.map((type) => ({ type, m: defenseMultiplier(type, p, abilityIndex) }));
  return {
    weak: all.filter((x) => x.m > 1).sort((a, b) => b.m - a.m),
    resist: all.filter((x) => x.m > 0 && x.m < 1).sort((a, b) => a.m - b.m),
    immune: all.filter((x) => x.m === 0).map((x) => x.type),
  };
}

export function weaknesses(p: PokemonSummary, abilityIndex?: number): TypeSlug[] {
  return TYPES.filter((type) => defenseMultiplier(type, p, abilityIndex) > 1);
}

/** `abilities` : talent choisi pour chaque membre (indice, le premier si absent). Les suggestions sont jugées sur leur premier talent. */
export function recommendTeam(team: PokemonSummary[], all: PokemonSummary[], abilities: (number | undefined)[] = []) {
  const attackTypes = team.flatMap(typesOf).filter((t): t is TypeSlug => TYPES.some((type) => type === t));
  const uncovered = TYPES.filter((defender) => !attackTypes.some((attacker) => effectiveness(attacker, defender) > 1));
  const vulnerable = TYPES.filter((attacker) => {
    const factors = team.map((p, i) => defenseMultiplier(attacker, p, abilities[i]));
    return factors.filter((m) => m > 1).length > factors.filter((m) => m < 1).length;
  });
  const suggestions = all.filter((p) => !team.some((member) => (member.speciesId ?? member.id) === p.id)).map((pokemon) => {
    const types = typesOf(pokemon).filter((t): t is TypeSlug => TYPES.some((type) => type === t));
    const coverage = uncovered.filter((d) => types.some((a) => effectiveness(a, d) > 1));
    const resistance = vulnerable.filter((a) => defenseMultiplier(a, pokemon) < 1);
    return { pokemon, coverage, resistance, score: coverage.length + resistance.length };
  }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.pokemon.id - b.pokemon.id).slice(0, 5);
  return { uncovered, vulnerable, suggestions };
}
