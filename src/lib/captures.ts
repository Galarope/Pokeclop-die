import type { PokemonSummary } from '../domain/types';
import { artworkUrl } from '../api/pokeapi';
import { notifyProgress } from './progress';

export const MIN_DELAY_MS = 3 * 60 * 1000;
export const MAX_DELAY_MS = 9 * 60 * 1000;
// Clés v2 : la fonctionnalité est repartie de zéro pour tout le monde lors du passage à tous les Pokémon.
export const DEX_KEY = 'pokeclopedie:v2:caught-dex';
/** Total historique, conservé pour les sauvegardes ; l'affichage se base sur la somme du Pokédex des captures. */
export const CAUGHT_KEY = 'pokeclopedie:v2:caught';
export const ENCOUNTERS_KEY = 'pokeclopedie:v2:encounters';
export const SPAWNS_KEY = 'pokeclopedie:v2:spawns';
const LEGACY_KEYS = ['pokeclopedie:caught', 'pokeclopedie:caught-dex', 'pokeclopedie:spawns'];

try {
  LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
} catch {
  /* stockage indisponible */
}

export const SHINY_ODDS = 1 / 128;
export const nextSpawnDelay = (random = Math.random()) => MIN_DELAY_MS + random * (MAX_DELAY_MS - MIN_DELAY_MS);
export const randomLeft = (random = Math.random()) => random * 100;

/** Garde le Pokémon dans la page : les positions stockées viennent peut-être d'une page plus longue. */
export function clampTop(top: number, size: number, pageHeight: number): number {
  return Math.max(0, Math.min(top, pageHeight - size));
}

export type CatchRarity = 'commun' | 'peu-commun' | 'rare' | 'épique' | 'légendaire' | 'fabuleux';

export const RARITIES: { id: CatchRarity; label: string }[] = [
  { id: 'commun', label: 'Commun' },
  { id: 'peu-commun', label: 'Peu commun' },
  { id: 'rare', label: 'Rare' },
  { id: 'épique', label: 'Épique' },
  { id: 'légendaire', label: 'Légendaire' },
  { id: 'fabuleux', label: 'Fabuleux' },
];

export const rarityLabel = (rarity: CatchRarity) => RARITIES.find((r) => r.id === rarity)?.label ?? RARITIES[0].label;

export function isCaught(shiny: boolean, rarity: CatchRarity, random = Math.random()): boolean {
  return shiny || rarity === 'légendaire' || rarity === 'fabuleux' || random < 0.8;
}

/**
 * Tirage de la rareté. Les seuils tiennent compte du nombre d'espèces par rareté (≈ 383 communs, 326 peu communs,
 * 210 rares, 12 épiques, 71 légendaires, 23 fabuleux) pour que chaque espèce épique reste plus rare qu'une espèce rare :
 * avec l'ancien seuil de 4 %, Dracolosse ou Carchacrok apparaissaient chacun deux fois plus souvent qu'un Pokémon commun.
 */
export function rollRarity(random = Math.random()): CatchRarity {
  if (random < 0.6) return 'commun';
  if (random < 0.85) return 'peu-commun';
  if (random < 0.985) return 'rare';
  if (random < 0.99) return 'épique';
  if (random < 0.999) return 'légendaire';
  return 'fabuleux';
}

/** Rareté d'une espèce : fabuleux = Pokémon fabuleux, légendaire = Pokémon légendaire, sinon selon le total de stats de base. */
export function speciesRarity(p: Pick<PokemonSummary, 'isLegendary' | 'isMythical' | 'stats'>): CatchRarity {
  if (p.isMythical) return 'fabuleux';
  if (p.isLegendary) return 'légendaire';
  const total = Object.values(p.stats).reduce((sum, v) => sum + (v ?? 0), 0);
  if (total >= 600) return 'épique';
  if (total >= 500) return 'rare';
  if (total >= 400) return 'peu-commun';
  return 'commun';
}

/** Tire une rareté puis une espèce de cette rareté ; la rareté d'une apparition découle donc toujours de l'espèce. */
export function pickSpecies(all: PokemonSummary[], randomRarity = Math.random(), randomIndex = Math.random()): PokemonSummary {
  const wanted = rollRarity(randomRarity);
  const tier = all.filter((p) => speciesRarity(p) === wanted);
  const pool = tier.length ? tier : all;
  return pool[Math.floor(randomIndex * pool.length)];
}

/** Les miniatures n'existent qu'en version normale : la version chromatique vient toujours de l'illustration officielle. */
export const shinyArtwork = (id: number) => artworkUrl(id).replace(/\/(\d+)\.png$/, `/shiny/${id}.png`);

export interface CaughtPokemon {
  id: number;
  count: number;
  shinyCount: number;
  firstCaughtAt: string;
  lastCaughtAt: string;
}

/** Lit le Pokédex des captures : entrées invalides écartées, doublons d'un même n° fusionnés. */
export function parseCaughtDex(raw: string | null): CaughtPokemon[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(parsed)) return [];
    const byId = new Map<number, CaughtPokemon>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const caught = item as Partial<CaughtPokemon>;
      const id = caught.id ?? 0;
      const count = caught.count ?? 0;
      if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(count) || count <= 0) continue;
      const shinyCount = Number.isInteger(caught.shinyCount) && (caught.shinyCount ?? 0) >= 0 ? caught.shinyCount ?? 0 : 0;
      const firstCaughtAt = typeof caught.firstCaughtAt === 'string' ? caught.firstCaughtAt : new Date(0).toISOString();
      const lastCaughtAt = typeof caught.lastCaughtAt === 'string' ? caught.lastCaughtAt : firstCaughtAt;
      const entry = { id, count, shinyCount: Math.min(shinyCount, count), firstCaughtAt, lastCaughtAt };
      const old = byId.get(id);
      byId.set(
        id,
        old
          ? {
              id,
              count: old.count + entry.count,
              shinyCount: old.shinyCount + entry.shinyCount,
              firstCaughtAt: old.firstCaughtAt < entry.firstCaughtAt ? old.firstCaughtAt : entry.firstCaughtAt,
              lastCaughtAt: old.lastCaughtAt > entry.lastCaughtAt ? old.lastCaughtAt : entry.lastCaughtAt,
            }
          : entry,
      );
    }
    return [...byId.values()];
  } catch {
    return [];
  }
}

export const totalCaught = (dex: CaughtPokemon[]) => dex.reduce((sum, c) => sum + c.count, 0);

export type DexSort = 'date' | 'number' | 'count';

/** Filtre (shinies seulement) puis tri : date de dernière capture (récent d'abord), n° de Pokédex ou nombre d'exemplaires (plus nombreux d'abord). */
export function viewCaught(list: CaughtPokemon[], sort: DexSort, shinyOnly: boolean): CaughtPokemon[] {
  const out = shinyOnly ? list.filter((c) => c.shinyCount > 0) : [...list];
  const by = {
    date: (a: CaughtPokemon, b: CaughtPokemon) => b.lastCaughtAt.localeCompare(a.lastCaughtAt) || a.id - b.id,
    number: (a: CaughtPokemon, b: CaughtPokemon) => a.id - b.id,
    count: (a: CaughtPokemon, b: CaughtPokemon) => b.count - a.count || a.id - b.id,
  }[sort];
  return out.sort(by);
}

export function readDexSnapshot(): string {
  try {
    return localStorage.getItem(DEX_KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

export function readEncounters(): number {
  try {
    const n = Number(localStorage.getItem(ENCOUNTERS_KEY));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function recordEncounter() {
  try {
    localStorage.setItem(ENCOUNTERS_KEY, String(readEncounters() + 1));
  } catch {
    /* stockage indisponible */
  }
  notifyProgress();
}

export function recordCatch(pokemonId: number, shiny: boolean) {
  const caught = parseCaughtDex(readDexSnapshot());
  const now = new Date().toISOString();
  const existing = caught.find((item) => item.id === pokemonId);
  const updated = existing
    ? caught.map((item) =>
        item.id === pokemonId ? { ...item, count: item.count + 1, shinyCount: item.shinyCount + Number(shiny), lastCaughtAt: now } : item,
      )
    : [...caught, { id: pokemonId, count: 1, shinyCount: Number(shiny), firstCaughtAt: now, lastCaughtAt: now }];
  try {
    localStorage.setItem(DEX_KEY, JSON.stringify(updated));
    // Total recalculé depuis le Pokédex (et non incrémenté à part) : les deux ne peuvent plus diverger.
    const stored = Number(localStorage.getItem(CAUGHT_KEY)) || 0;
    localStorage.setItem(CAUGHT_KEY, String(Math.max(stored + 1, totalCaught(updated))));
  } catch {
    /* Les captures restent jouables si le stockage est indisponible. */
  }
  notifyProgress();
}
