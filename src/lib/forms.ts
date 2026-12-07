import type { PokemonAbility, PokemonSummary } from '../domain/types';

/** N° national de l'espèce (celui d'une forme alternative est celui de son espèce). */
export const speciesIdOf = (p: PokemonSummary) => p.speciesId ?? p.id;

/** Génération de la région qui a introduit chaque forme régionale (Hisui : Légendes Pokémon Arceus, 8e génération). */
const REGIONAL_FORMS: Record<string, number> = { alola: 7, galar: 8, hisui: 8, paldea: 9 };

/**
 * Génération d'une forme : celle de sa région pour une forme régionale (Sulfura de Galar compte en 8e génération,
 * pas en 1re malgré son n° 146), sinon celle de l'espèce.
 */
export function formGeneration(slug: string, speciesGeneration: number): number {
  for (const part of slug.split('-')) if (part in REGIONAL_FORMS) return REGIONAL_FORMS[part];
  return speciesGeneration;
}

export const isRegionalForm = (p: PokemonSummary) => p.speciesId !== undefined && p.slug.split('-').some((part) => part in REGIONAL_FORMS);

/** Espèces et formes alternatives, indexées par leur n° (les formes ont un n° PokéAPI ≥ 10001). */
export function indexWithForms(list: PokemonSummary[]): Map<number, PokemonSummary> {
  const byId = new Map<number, PokemonSummary>();
  for (const p of list) {
    byId.set(p.id, p);
    for (const f of p.varieties ?? []) byId.set(f.id, f);
  }
  return byId;
}

/** Forme par défaut suivie des formes alternatives de l'espèce de `p`. */
export function formsOf(p: PokemonSummary, byId: Map<number, PokemonSummary>): PokemonSummary[] {
  const species = byId.get(speciesIdOf(p)) ?? p;
  return [species, ...(species.varieties ?? [])];
}

/** Talent retenu : celui de l'indice demandé, à défaut le premier (talent habituel de l'espèce). */
export const abilityAt = (p: PokemonSummary, index?: number): PokemonAbility | undefined => p.abilities?.[index ?? 0] ?? p.abilities?.[0];

/** Indice d'un talent valable pour `p` ; 0 (le premier) sinon. */
export const clampAbility = (p: PokemonSummary, index: number | undefined) => (index && index > 0 && index < (p.abilities?.length ?? 0) ? index : 0);

export const abilityLabel = (a: PokemonAbility) => `${a.nameFr ?? a.slug}${a.hidden ? ' (caché)' : ''}`;
