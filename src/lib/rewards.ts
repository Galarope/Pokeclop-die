import { useMemo, useSyncExternalStore } from 'react';

/**
 * Récompenses des succès : titres de dresseur, Pokéballs (celle de l'en-tête) et thèmes.
 * Elles se déduisent des succès débloqués (rien d'autre à sauvegarder), soit par leur nombre, soit par un succès précis.
 * Module léger, chargé dès le départ : il n'importe pas la liste des succès (chargée à la demande).
 */

/** Clé des succès débloqués (écrite par achievements.ts). Lue aussi par le script en ligne d'index.html. */
export const ACHIEVEMENTS_KEY = 'pokeclopedie:achievements';
/** Récompenses déjà annoncées (notification) et déjà vues (onglet Récompenses ouvert). */
export const REWARDS_KEY = 'pokeclopedie:rewards';

/** Par nombre de succès, ou par un succès précis (`how` : sa condition, pour l'afficher sans charger la liste des succès). */
export type Requirement = { count: number } | { achievement: string; how: string };
export type RewardKind = 'title' | 'ball' | 'theme';

export interface Reward {
  /** identifiant unique, « kind:value » */
  id: string;
  kind: RewardKind;
  /** titre, Pokéball ou thème concerné */
  value: string;
  label: string;
  icon: string;
  requirement: Requirement;
}

const reward = (kind: RewardKind, value: string, label: string, icon: string, requirement: Requirement): Reward => ({
  id: `${kind}:${value}`,
  kind,
  value,
  label,
  icon,
  requirement,
});

/** Rangs de dresseur, du plus bas au plus haut (le titre « automatique » est le plus haut atteint). */
const RANKS: Reward[] = [
  reward('title', 'debutant', 'Débutant', '🌱', { count: 0 }),
  reward('title', 'dresseur', 'Dresseur', '🎒', { count: 3 }),
  reward('title', 'ranger', 'Ranger', '🧭', { count: 8 }),
  reward('title', 'expert', 'Expert', '🎓', { count: 15 }),
  reward('title', 'champion', 'Champion', '🏆', { count: 22 }),
  reward('title', 'maitre', 'Maître Pokémon', '👑', { count: 30 }),
];
/** Titres spéciaux, liés à un succès : jamais choisis automatiquement. */
const SPECIAL_TITLES: Reward[] = [
  reward('title', 'chroma', 'Chasseur chromatique', '💎', { achievement: 'shiny-5', how: 'Capturer 5 Pokémon shiny' }),
  reward('title', 'gardien', 'Gardien des légendes', '🛡️', { achievement: 'all-legendaries', how: 'Capturer tous les Pokémon légendaires' }),
  reward('title', 'fidele', 'Fidèle de Mustébouée', '🦦', { achievement: 'truth', how: 'Admettre ce qui doit l’être' }),
];

export const BALLS: Reward[] = [
  reward('ball', 'poke', 'Poké Ball', '🔴', { count: 0 }),
  reward('ball', 'great', 'Super Ball', '🔵', { count: 5 }),
  reward('ball', 'ultra', 'Hyper Ball', '🟡', { count: 12 }),
  reward('ball', 'master', 'Master Ball', '🟣', { count: 25 }),
];

/** Thèmes à débloquer (Classique et Pokédex sont libres). Les identifiants sont ceux de THEMES (settings.ts). */
export const THEME_REWARDS: Reward[] = [
  reward('theme', 'shiny', 'Chromatique', '✨', { achievement: 'shiny-1', how: 'Capturer un Pokémon shiny' }),
  reward('theme', 'legend', 'Légende', '🌌', { achievement: 'rarity-legendary', how: 'Capturer un Pokémon légendaire' }),
  reward('theme', 'mustebouee', 'Mustébouée', '🦦', { achievement: 'mustebouee', how: 'Capturer Mustébouée' }),
  reward('theme', 'retro', 'Rétro', '🕹️', { achievement: 'species-151', how: 'Capturer 151 espèces différentes' }),
];

export const TITLES: Reward[] = [...RANKS, ...SPECIAL_TITLES];
export const REWARDS: Reward[] = [...TITLES, ...BALLS, ...THEME_REWARDS];

export const BALL_IDS = BALLS.map((b) => b.value);
export const TITLE_IDS = TITLES.map((t) => t.value);

/** Récompense de départ (aucun succès requis) : jamais annoncée. */
export const isFree = (r: Reward) => 'count' in r.requirement && r.requirement.count === 0;

export function isRewardUnlocked(r: Reward, unlocked: ReadonlySet<string>): boolean {
  return 'count' in r.requirement ? unlocked.size >= r.requirement.count : unlocked.has(r.requirement.achievement);
}

/** Condition de déblocage, lisible : « 5 succès (3/5) » ou « Capturer un Pokémon shiny ». */
export function requirementText(r: Reward, unlocked: ReadonlySet<string>): string {
  if (!('count' in r.requirement)) return r.requirement.how;
  const n = r.requirement.count;
  return n === 0 ? 'Dès le départ' : `${n} succès débloqués (${Math.min(unlocked.size, n)}/${n})`;
}

export const themeReward = (themeId: string) => THEME_REWARDS.find((r) => r.value === themeId);

export const unlockedRewards = (unlocked: ReadonlySet<string>) => REWARDS.filter((r) => isRewardUnlocked(r, unlocked));

/** Récompense choisie si elle est débloquée, sinon la meilleure de la liste (la dernière débloquée dans l'ordre). */
function resolve(list: Reward[], auto: Reward[], choice: string, unlocked: ReadonlySet<string>): Reward {
  const chosen = choice !== 'auto' ? list.find((r) => r.value === choice) : undefined;
  if (chosen && isRewardUnlocked(chosen, unlocked)) return chosen;
  const reached = auto.filter((r) => isRewardUnlocked(r, unlocked));
  return reached[reached.length - 1] ?? auto[0];
}
export const currentTitle = (choice: string, unlocked: ReadonlySet<string>) => resolve(TITLES, RANKS, choice, unlocked);
export const currentBall = (choice: string, unlocked: ReadonlySet<string>) => resolve(BALLS, BALLS, choice, unlocked);

/** Prochain rang ou Pokéball à atteindre (pour montrer la progression). */
export function nextByCount(list: Reward[], unlocked: ReadonlySet<string>): Reward | undefined {
  return list.find((r) => 'count' in r.requirement && !isRewardUnlocked(r, unlocked));
}
export const nextRank = (unlocked: ReadonlySet<string>) => nextByCount(RANKS, unlocked);

// ---------- État partagé : succès débloqués et récompenses vues ----------

const EVENT = 'pokeclopedie:rewards';
export const notifyRewards = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
};

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

const readRaw = (key: string) => {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
};

/** Identifiants des succès débloqués, d'après le stockage. */
export function parseUnlockedIds(raw: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(raw || '{}');
    return new Set(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.keys(parsed) : []);
  } catch {
    return new Set();
  }
}

export function useUnlockedIds(): Set<string> {
  const raw = useSyncExternalStore(subscribe, () => readRaw(ACHIEVEMENTS_KEY), () => '');
  return useMemo(() => parseUnlockedIds(raw), [raw]);
}

interface RewardState {
  notified: string[];
  seen: string[];
}

function parseState(raw: string): RewardState {
  try {
    const p = JSON.parse(raw || '{}') as Partial<RewardState>;
    const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    return { notified: ids(p.notified), seen: ids(p.seen) };
  } catch {
    return { notified: [], seen: [] };
  }
}

function writeState(state: RewardState) {
  try {
    localStorage.setItem(REWARDS_KEY, JSON.stringify(state));
  } catch {
    /* stockage indisponible */
  }
  notifyRewards();
}

/** Récompenses débloquées pas encore annoncées ; elles sont marquées annoncées dans la foulée. */
export function takeUnannounced(unlocked: ReadonlySet<string>): Reward[] {
  const state = parseState(readRaw(REWARDS_KEY));
  const fresh = unlockedRewards(unlocked).filter((r) => !isFree(r) && !state.notified.includes(r.id));
  if (fresh.length) writeState({ ...state, notified: [...state.notified, ...fresh.map((r) => r.id)] });
  return fresh;
}

/** Récompenses débloquées que l'utilisateur n'a pas encore vues dans l'onglet Récompenses. */
export function useUnseenRewards(unlocked: ReadonlySet<string>): Reward[] {
  const raw = useSyncExternalStore(subscribe, () => readRaw(REWARDS_KEY), () => '');
  return useMemo(() => {
    const { seen } = parseState(raw);
    return unlockedRewards(unlocked).filter((r) => !isFree(r) && !seen.includes(r.id));
  }, [raw, unlocked]);
}

export function markRewardsSeen(unlocked: ReadonlySet<string>) {
  const state = parseState(readRaw(REWARDS_KEY));
  const ids = unlockedRewards(unlocked).filter((r) => !isFree(r)).map((r) => r.id);
  if (ids.every((id) => state.seen.includes(id))) return;
  writeState({ ...state, seen: [...new Set([...state.seen, ...ids])] });
}

export const KIND_LABELS: Record<RewardKind, string> = { title: 'Titre', ball: 'Pokéball', theme: 'Thème' };
