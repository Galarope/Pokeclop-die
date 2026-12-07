import { effectiveness, type TypeSlug } from './typeChart';

type DefenseEffect = (attacker: TypeSlug, multiplier: number, defenders: string[]) => number;

const immuneTo = (type: TypeSlug): DefenseEffect => (a, m) => (a === type ? 0 : m);
const scale = (types: TypeSlug[], factor: number): DefenseEffect => (a, m) => (types.includes(a) ? m * factor : m);
const superEffectiveOnly: DefenseEffect = (_, m) => (m > 1 ? m : 0);
const softenSuperEffective: DefenseEffect = (_, m) => (m > 1 ? m * 0.75 : m);

/**
 * Talents qui changent ce qu'un Pokémon subit selon le type de l'attaque (règles de la 9e génération).
 * Seuls les effets permanents sont retenus : rien qui dépende des PV, du contact, de la météo choisie ou d'une capacité précise.
 */
const DEFENSE: Record<string, DefenseEffect> = {
  levitate: immuneTo('ground'),
  'earth-eater': immuneTo('ground'),
  'flash-fire': immuneTo('fire'),
  'well-baked-body': immuneTo('fire'),
  'water-absorb': immuneTo('water'),
  'storm-drain': immuneTo('water'),
  'dry-skin': (a, m) => (a === 'water' ? 0 : a === 'fire' ? m * 1.25 : m),
  'volt-absorb': immuneTo('electric'),
  'lightning-rod': immuneTo('electric'),
  'motor-drive': immuneTo('electric'),
  'sap-sipper': immuneTo('grass'),
  // Climats créés par le talent lui-même : les attaques du type opposé échouent.
  'desolate-land': immuneTo('water'),
  'primordial-sea': immuneTo('fire'),
  'delta-stream': (a, m, defenders) => (defenders.includes('flying') && effectiveness(a, 'flying') === 2 ? m / 2 : m),
  'thick-fat': scale(['fire', 'ice'], 0.5),
  heatproof: scale(['fire'], 0.5),
  'water-bubble': scale(['fire'], 0.5),
  'purifying-salt': scale(['ghost'], 0.5),
  fluffy: scale(['fire'], 2),
  'wonder-guard': superEffectiveOnly,
  filter: softenSuperEffective,
  'solid-rock': softenSuperEffective,
  'prism-armor': softenSuperEffective,
};

/** Le talent modifie-t-il les dégâts reçus selon le type ? (utile pour le signaler à l'écran) */
export const affectsDefense = (ability: string | undefined) => Boolean(ability && ability in DEFENSE);

/** Applique le talent du défenseur au multiplicateur de types. */
export function applyDefenseAbility(ability: string | undefined, attacker: TypeSlug, multiplier: number, defenders: string[]): number {
  const effect = ability ? DEFENSE[ability] : undefined;
  return effect ? effect(attacker, multiplier, defenders) : multiplier;
}

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾', '0.375': '⅜', '0.125': '⅛' };

/** « ×4 », « ×½ », « ×1,25 »… */
export const formatMultiplier = (m: number) => `×${FRACTIONS[String(m)] ?? String(m).replace('.', ',')}`;
