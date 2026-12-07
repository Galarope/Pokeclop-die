import type { PokemonSummary } from '../domain/types';
import { TYPES, type TypeSlug } from '../data/typeChart';
import { speciesRarity, totalCaught, type CatchRarity, type CaughtPokemon } from './captures';
import { ACHIEVEMENTS_KEY, notifyRewards } from './rewards';
import { REGIONS } from './utils';

/**
 * Succès : tous se déduisent de l'état sauvegardé (Pokédex des captures, rencontres, équipes…), jamais d'un événement
 * ponctuel. Ils sont donc rétroactifs : un joueur qui avait déjà 50 espèces débloque « 50 espèces » à sa prochaine visite.
 * Quand l'historique le permet (date de première capture de chaque espèce), on retrouve même la date réelle du déblocage.
 */

export interface AchievementContext {
  /** captures d'espèces connues uniquement */
  dex: CaughtPokemon[];
  list: PokemonSummary[];
  byId: Map<number, PokemonSummary>;
  encounters: number;
  savedTeams: number;
  admitted: boolean;
}

export interface Achievement {
  id: string;
  group: string;
  icon: string;
  title: string;
  description: string;
  /** [valeur actuelle, objectif] : débloqué quand la valeur atteint l'objectif */
  progress: (c: AchievementContext) => [number, number];
  /** date réelle du déblocage, retrouvée dans l'historique (succès rétroactifs) */
  inferDate?: (c: AchievementContext) => string | undefined;
}

const EPOCH = new Date(0).toISOString();
/** Date connue (les entrées sans date ont été remplies avec l'époque Unix lors du nettoyage). */
const known = (iso?: string) => (iso && iso !== EPOCH ? iso : undefined);

const sortedFirstDates = (dex: CaughtPokemon[]) => dex.map((c) => c.firstCaughtAt).sort();
/** Date à laquelle la n-ième espèce distincte a été capturée. */
const nthSpeciesDate = (dex: CaughtPokemon[], n: number) => known(sortedFirstDates(dex)[n - 1]);
const earliest = (dex: CaughtPokemon[]) => known(sortedFirstDates(dex)[0]);
/** Date à laquelle tout un ensemble d'espèces a été complété (la plus tardive des premières captures). */
const completedAt = (entries: CaughtPokemon[]) => {
  const dates = sortedFirstDates(entries);
  return dates.some((d) => !known(d)) ? undefined : dates[dates.length - 1];
};

const ofRarity = (c: AchievementContext, rarity: CatchRarity) => c.list.filter((p) => speciesRarity(p) === rarity);
const caughtOf = (c: AchievementContext, species: PokemonSummary[]) => {
  const ids = new Set(species.map((p) => p.id));
  return c.dex.filter((e) => ids.has(e.id));
};

/** Lignées à trois stades dont les trois espèces ont été capturées. */
function completeFamilies(c: AchievementContext): CaughtPokemon[][] {
  const caught = new Map(c.dex.map((e) => [e.id, e]));
  const out: CaughtPokemon[][] = [];
  for (const e of c.dex) {
    const p = c.byId.get(e.id);
    const mid = p?.evolvesFromId ? c.byId.get(p.evolvesFromId) : undefined;
    const base = mid?.evolvesFromId;
    if (mid && base && caught.has(mid.id) && caught.has(base)) out.push([caught.get(base)!, caught.get(mid.id)!, e]);
  }
  return out;
}

function typeFirstDates(c: AchievementContext): Map<string, string> {
  const firsts = new Map<string, string>();
  for (const e of c.dex) {
    for (const t of c.byId.get(e.id)?.types ?? []) {
      const prev = firsts.get(t.slug);
      if (!prev || e.firstCaughtAt < prev) firsts.set(t.slug, e.firstCaughtAt);
    }
  }
  return firsts;
}

const TOTAL_STEPS: [number, string, string][] = [
  [1, '🎯', 'Premier lancer'],
  [10, '🎒', 'Apprenti dresseur'],
  [50, '🧢', 'Dresseur confirmé'],
  [100, '💯', 'Centurion'],
  [250, '🏅', 'Chasseur aguerri'],
  [500, '🥇', 'Maître chasseur'],
  [1000, '👑', 'Légende vivante'],
];

const SPECIES_STEPS: [number, string, string][] = [
  [10, '📘', 'Premières pages'],
  [50, '📗', 'Collectionneur'],
  [151, '📙', 'Cent cinquante et un'],
  [300, '📕', 'Encyclopédiste'],
  [500, '📚', 'Bibliothèque vivante'],
];

export const ACHIEVEMENTS: Achievement[] = [
  ...TOTAL_STEPS.map(([n, icon, title]): Achievement => ({
    id: `total-${n}`,
    group: 'Captures',
    icon,
    title,
    description: n === 1 ? 'Capturer un premier Pokémon.' : `Capturer ${n} Pokémon au total.`,
    progress: (c) => [totalCaught(c.dex), n],
    // La date d'une n-ième capture n'est pas enregistrée, sauf pour la toute première.
    inferDate: n === 1 ? (c) => earliest(c.dex) : undefined,
  })),

  ...SPECIES_STEPS.map(([n, icon, title]): Achievement => ({
    id: `species-${n}`,
    group: 'Pokédex',
    icon,
    title,
    description: `Capturer ${n} espèces différentes.`,
    progress: (c) => [c.dex.length, n],
    inferDate: (c) => nthSpeciesDate(c.dex, n),
  })),
  {
    id: 'species-all',
    group: 'Pokédex',
    icon: '🏆',
    title: 'Maître du Pokédex',
    description: 'Capturer toutes les espèces.',
    progress: (c) => [c.dex.length, c.list.length],
    inferDate: (c) => completedAt(c.dex),
  },
  {
    id: 'all-types',
    group: 'Pokédex',
    icon: '🌈',
    title: 'Tour des types',
    description: `Capturer au moins un Pokémon de chacun des ${TYPES.length} types.`,
    progress: (c) => [TYPES.filter((t) => typeFirstDates(c).has(t)).length, TYPES.length],
    inferDate: (c) => {
      const dates = TYPES.map((t: TypeSlug) => typeFirstDates(c).get(t)).sort();
      return dates.every(known) ? dates[dates.length - 1] : undefined;
    },
  },
  {
    id: 'family',
    group: 'Pokédex',
    icon: '🧬',
    title: 'Famille au complet',
    description: 'Capturer les trois stades d’une même lignée d’évolution.',
    progress: (c) => [Math.min(1, completeFamilies(c).length), 1],
    inferDate: (c) => completeFamilies(c).map(completedAt).filter(known).sort()[0],
  },

  ...Array.from({ length: 9 }, (_, i): Achievement => {
    const g = i + 1;
    const species = (c: AchievementContext) => c.list.filter((p) => p.generation === g);
    return {
      id: `gen-${g}`,
      group: 'Régions',
      icon: '🗺️',
      title: `${REGIONS[g]} au complet`,
      description: `Capturer les espèces de la génération ${g} (${REGIONS[g]}).`,
      progress: (c) => [caughtOf(c, species(c)).length, species(c).length],
      inferDate: (c) => completedAt(caughtOf(c, species(c))),
    };
  }),

  {
    id: 'rarity-epic',
    group: 'Raretés',
    icon: '💜',
    title: 'Rencontre épique',
    description: 'Capturer un Pokémon épique (Dracolosse, Carchacrok…).',
    progress: (c) => [Math.min(1, caughtOf(c, ofRarity(c, 'épique')).length), 1],
    inferDate: (c) => earliest(caughtOf(c, ofRarity(c, 'épique'))),
  },
  {
    id: 'rarity-legendary',
    group: 'Raretés',
    icon: '⭐',
    title: 'Légende',
    description: 'Capturer un Pokémon légendaire.',
    progress: (c) => [Math.min(1, caughtOf(c, ofRarity(c, 'légendaire')).length), 1],
    inferDate: (c) => earliest(caughtOf(c, ofRarity(c, 'légendaire'))),
  },
  {
    id: 'rarity-mythical',
    group: 'Raretés',
    icon: '🌟',
    title: 'Mythe vivant',
    description: 'Capturer un Pokémon fabuleux.',
    progress: (c) => [Math.min(1, caughtOf(c, ofRarity(c, 'fabuleux')).length), 1],
    inferDate: (c) => earliest(caughtOf(c, ofRarity(c, 'fabuleux'))),
  },
  {
    id: 'all-legendaries',
    group: 'Raretés',
    icon: '🏛️',
    title: 'Gardien des légendes',
    description: 'Capturer tous les Pokémon légendaires.',
    progress: (c) => [caughtOf(c, ofRarity(c, 'légendaire')).length, ofRarity(c, 'légendaire').length],
    inferDate: (c) => completedAt(caughtOf(c, ofRarity(c, 'légendaire'))),
  },
  {
    id: 'all-mythicals',
    group: 'Raretés',
    icon: '🔮',
    title: 'Tous les mythes',
    description: 'Capturer tous les Pokémon fabuleux.',
    progress: (c) => [caughtOf(c, ofRarity(c, 'fabuleux')).length, ofRarity(c, 'fabuleux').length],
    inferDate: (c) => completedAt(caughtOf(c, ofRarity(c, 'fabuleux'))),
  },

  // Le moment d'une capture chromatique n'est pas enregistré : pas de date rétroactive.
  { id: 'shiny-1', group: 'Shinies', icon: '✨', title: 'Ça brille !', description: 'Capturer un Pokémon shiny.', progress: (c) => [c.dex.reduce((s, e) => s + e.shinyCount, 0), 1] },
  { id: 'shiny-5', group: 'Shinies', icon: '💎', title: 'Chasseur de shinies', description: 'Capturer 5 Pokémon shiny.', progress: (c) => [c.dex.reduce((s, e) => s + e.shinyCount, 0), 5] },
  {
    id: 'shiny-species-3',
    group: 'Shinies',
    icon: '🌠',
    title: 'Collection scintillante',
    description: 'Capturer 3 espèces différentes en version shiny.',
    progress: (c) => [c.dex.filter((e) => e.shinyCount > 0).length, 3],
  },

  {
    id: 'mustebouee',
    group: 'Divers',
    icon: '🦦',
    title: 'Le meilleur Pokémon',
    description: 'Capturer Mustébouée.',
    progress: (c) => [Math.min(1, c.dex.filter((e) => e.id === 418).length), 1],
    inferDate: (c) => known(c.dex.find((e) => e.id === 418)?.firstCaughtAt),
  },
  {
    id: 'loyal',
    group: 'Divers',
    icon: '💞',
    title: 'Inséparables',
    description: 'Capturer 10 fois la même espèce.',
    progress: (c) => [c.dex.reduce((m, e) => Math.max(m, e.count), 0), 10],
  },
  { id: 'explorer', group: 'Divers', icon: '🧭', title: 'Explorateur', description: 'Croiser 100 Pokémon sauvages.', progress: (c) => [c.encounters, 100] },
  { id: 'strategist', group: 'Divers', icon: '♟️', title: 'Stratège', description: 'Sauvegarder une équipe.', progress: (c) => [Math.min(1, c.savedTeams), 1] },
  { id: 'truth', group: 'Divers', icon: '🙇', title: 'Vérité universelle', description: 'Admettre ce qui doit l’être.', progress: (c) => [Number(c.admitted), 1] },
];

export const isUnlocked = (a: Achievement, c: AchievementContext) => {
  const [value, goal] = a.progress(c);
  return goal > 0 && value >= goal;
};

export interface Unlock {
  /** date du déblocage (absente si l'historique ne permet pas de la retrouver) */
  at?: string;
  /** débloqué rétroactivement, à la mise en place des succès */
  retro?: boolean;
}
export type Unlocks = Record<string, Unlock>;

export { ACHIEVEMENTS_KEY };
const KEY = ACHIEVEMENTS_KEY;
const KNOWN_IDS = new Set(ACHIEVEMENTS.map((a) => a.id));

/** Nettoie des succès lus (stockage ou sauvegarde importée) : identifiants connus et dates valides seulement. */
export function parseUnlocks(parsed: unknown): Unlocks {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: Unlocks = {};
  for (const [id, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (!KNOWN_IDS.has(id) || !v || typeof v !== 'object') continue;
    const u = v as Unlock;
    const at = typeof u.at === 'string' && Number.isFinite(Date.parse(u.at)) ? u.at : undefined;
    out[id] = u.retro === true ? { at, retro: true } : { at };
  }
  return out;
}

/** Union de deux jeux de succès ; pour un même succès, la date connue la plus ancienne l'emporte. */
export function mergeUnlocks(a: Unlocks, b: Unlocks): Unlocks {
  const out: Unlocks = { ...a };
  for (const [id, u] of Object.entries(b)) {
    const old = out[id];
    if (!old) out[id] = u;
    else if (u.at && (!old.at || u.at < old.at)) out[id] = u;
  }
  return out;
}

export function readUnlocks(): Unlocks | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    return parseUnlocks(JSON.parse(raw));
  } catch {
    return {};
  }
}

/**
 * Compare l'état actuel aux succès déjà enregistrés. Au tout premier passage, tout ce qui est déjà mérité est marqué
 * rétroactif (avec sa date réelle si l'historique la donne) au lieu d'être annoncé comme nouveau.
 * Un succès débloqué le reste, même si une donnée disparaît ensuite.
 */
export function syncAchievements(c: AchievementContext, stored: Unlocks | null, now = new Date().toISOString()) {
  const first = stored === null;
  const unlocks: Unlocks = { ...(stored ?? {}) };
  const fresh: Achievement[] = [];
  let retro = 0;
  for (const a of ACHIEVEMENTS) {
    if (unlocks[a.id] || !isUnlocked(a, c)) continue;
    if (first) {
      unlocks[a.id] = { at: a.inferDate?.(c), retro: true };
      retro++;
    } else {
      unlocks[a.id] = { at: now };
      fresh.push(a);
    }
  }
  const changed = first || fresh.length > 0;
  return { unlocks, fresh, retro, changed };
}

export function writeUnlocks(unlocks: Unlocks) {
  try {
    localStorage.setItem(KEY, JSON.stringify(unlocks));
  } catch {
    /* stockage indisponible : les succès seront recalculés à la prochaine visite */
  }
  // Titre, Pokéball et thèmes débloqués en dépendent.
  notifyRewards();
}
