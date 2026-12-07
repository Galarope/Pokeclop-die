import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { BALL_IDS, TITLE_IDS } from './rewards';

/**
 * Préférences d'affichage, stockées ensemble sous une seule clé. Le script en ligne d'index.html lit la même clé pour
 * appliquer thème, mode, animations et taille du texte avant le premier rendu (garder les deux en accord).
 */
export const SETTINGS_KEY = 'pokeclopedie:settings';

/** Thèmes. `meta` : couleur de la barre du navigateur (clair, sombre), reprise dans index.html. Les derniers se débloquent (rewards.ts). */
export const THEMES = [
  { id: 'classic', label: 'Classique', meta: ['#6a46ff', '#060914'] },
  { id: 'pokedex', label: 'Pokédex', meta: ['#c0392b', '#0f1220'] },
  { id: 'shiny', label: 'Chromatique', meta: ['#946c00', '#0e0d0a'] },
  { id: 'legend', label: 'Légende', meta: ['#3d3fa8', '#070818'] },
  { id: 'mustebouee', label: 'Mustébouée', meta: ['#b85a0c', '#120d08'] },
  { id: 'retro', label: 'Rétro', meta: ['#306230', '#0f1a0f'] },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];
export type Scheme = 'auto' | 'light' | 'dark';
export type Motion = 'auto' | 'reduce';
export type TextSize = 'normal' | 'large';

export interface Settings {
  theme: ThemeId;
  /** clair, sombre ou selon le système */
  scheme: Scheme;
  /** « auto » suit le réglage du système ; « reduce » coupe les animations même si le système ne le demande pas */
  motion: Motion;
  textSize: TextSize;
  /** apparition de Pokémon sauvages sur les pages */
  wild: boolean;
  /** notifications à l'obtention d'un succès ou d'une récompense */
  toasts: boolean;
  /** titre de dresseur affiché (« auto » : le plus haut rang atteint) */
  title: string;
  /** Pokéball de l'en-tête (« auto » : la meilleure débloquée) */
  ball: string;
}

export const DEFAULT_SETTINGS: Settings = { theme: 'classic', scheme: 'auto', motion: 'auto', textSize: 'normal', wild: true, toasts: true, title: 'auto', ball: 'auto' };

const pick = <T>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

/** Valide des préférences venues du stockage ou d'une sauvegarde : chaque valeur inconnue reprend sa valeur par défaut. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_SETTINGS;
  return {
    theme: pick(r.theme, THEMES.map((t) => t.id), d.theme),
    scheme: pick(r.scheme, ['auto', 'light', 'dark'] as const, d.scheme),
    motion: pick(r.motion, ['auto', 'reduce'] as const, d.motion),
    textSize: pick(r.textSize, ['normal', 'large'] as const, d.textSize),
    wild: typeof r.wild === 'boolean' ? r.wild : d.wild,
    toasts: typeof r.toasts === 'boolean' ? r.toasts : d.toasts,
    title: pick(r.title, ['auto', ...TITLE_IDS], d.title),
    ball: pick(r.ball, ['auto', ...BALL_IDS], d.ball),
  };
}

function load(): Settings {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current: Settings | undefined;
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  return (current ??= typeof window === 'undefined' ? DEFAULT_SETTINGS : load());
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...getSettings(), ...patch };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(current));
  } catch {
    /* stockage indisponible : la préférence vaut pour la session */
  }
  applySettings(current);
  listeners.forEach((l) => l());
}

/** Changement d'apparence en fondu enchaîné, là où le navigateur le permet (et sans si les animations sont réduites). */
export function updateSettingsSmoothly(patch: Partial<Settings>) {
  const run = () => flushSync(() => updateSettings(patch));
  if (document.startViewTransition && !reducedMotion()) document.startViewTransition(run);
  else run();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, () => DEFAULT_SETTINGS);
}

const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
const systemReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Animations à éviter : choix de l'utilisateur ici, ou réglage du système. */
export const reducedMotion = () => getSettings().motion === 'reduce' || systemReducedMotion();

/** Reporte les préférences sur <html> (attributs data-*) et sur la couleur de la barre du navigateur. */
export function applySettings(s: Settings = getSettings()) {
  const root = document.documentElement;
  const dark = s.scheme === 'dark' || (s.scheme === 'auto' && systemDark());
  root.dataset.scheme = dark ? 'dark' : 'light';
  const set = (key: string, on: boolean, value: string) => {
    if (on) root.dataset[key] = value;
    else delete root.dataset[key];
  };
  set('theme', s.theme !== 'classic', s.theme);
  set('motion', s.motion === 'reduce', 'reduce');
  set('text', s.textSize === 'large', 'large');
  const theme = THEMES.find((t) => t.id === s.theme) ?? THEMES[0];
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.content = theme.meta[dark ? 1 : 0];
  });
}

/** À appeler une fois au démarrage : suit le mode du système et les changements faits dans un autre onglet. */
export function initSettings() {
  applySettings();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => applySettings());
  window.addEventListener('storage', (e) => {
    // Sans clé : stockage vidé, ou import de sauvegarde (simple Event('storage'), voir backup.ts).
    if (e.key && e.key !== SETTINGS_KEY) return;
    current = load();
    applySettings(current);
    listeners.forEach((l) => l());
  });
}
