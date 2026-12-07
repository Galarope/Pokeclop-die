import type { PokemonSummary } from '../domain/types';
import { normalize } from './utils';

/** Index de recherche (noms sans accents), à calculer une fois par liste. */
export interface SearchEntry {
  p: PokemonSummary;
  fr: string;
  en: string;
}

export const searchIndex = (list: PokemonSummary[]): SearchEntry[] =>
  list.map((p) => ({ p, fr: normalize(p.nameFr ?? ''), en: normalize(p.nameEn ?? '') }));

/** Recherche par nom FR/EN ou numéro : les noms qui commencent par la saisie passent devant, résultats limités. */
export function searchPokemon(index: SearchEntry[], query: string, limit: number): PokemonSummary[] {
  const q = normalize(query);
  if (!q) return [];
  if (/^#?\d+$/.test(q)) {
    const n = q.replace('#', '').replace(/^0+(?=\d)/, '');
    return index.filter((e) => String(e.p.id).startsWith(n)).slice(0, limit).map((e) => e.p);
  }
  const starts: PokemonSummary[] = [];
  const contains: PokemonSummary[] = [];
  for (const e of index) {
    if (e.fr.startsWith(q) || e.en.startsWith(q)) {
      starts.push(e.p);
      if (starts.length >= limit) break;
    } else if (contains.length < limit && (e.fr.includes(q) || e.en.includes(q))) contains.push(e.p);
  }
  return [...starts, ...contains].slice(0, limit);
}
