import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CardBrief, CardDetail, PokemonSummary } from './domain/types';
import { mergeCatches, parseBackup, exportBackup, importBackup } from './lib/backup';
import { sortCards } from './lib/cardSort';
import { defenseMultiplier, defenseProfile, recommendTeam, weaknesses } from './lib/teamAnalysis';
import { formatMultiplier } from './data/abilities';
import { formGeneration } from './lib/forms';
import { currentBall, currentTitle, isRewardUnlocked, takeUnannounced, themeReward } from './lib/rewards';
import { sanitizeSettings } from './lib/settings';
import { isCustomCursor, parsePokemonCursor, pokemonCursorId } from './lib/cursor';
import { searchIndex, searchPokemon } from './lib/search';
import { parseCaughtDex, rollRarity, totalCaught } from './lib/captures';
import { ACHIEVEMENTS, mergeUnlocks, parseUnlocks, syncAchievements, type AchievementContext } from './lib/achievements';
import { parseTeamMembers, parseTeamName, parseTeamParam, teamSearch } from './lib/teamLink';

const pokemon = (id: number, ...types: string[]): PokemonSummary => ({
  id, slug: `pokemon-${id}`, generation: 1, stats: {}, imageUrl: '', types: types.map((slug) => ({ slug })),
});

describe('comparaison et recommandations', () => {
  it('calcule les faiblesses des deux types, immunités comprises', () => {
    const weak = weaknesses(pokemon(1, 'water', 'ground'));
    expect(weak).toContain('grass');
    expect(weak).not.toContain('electric');
    expect(weak).not.toContain('water');
  });

  it('suggère les espèces qui couvrent des lacunes ou résistent aux faiblesses, sans les membres existants', () => {
    const fire = pokemon(1, 'fire');
    const water = pokemon(2, 'water');
    const grass = pokemon(3, 'grass');
    const result = recommendTeam([fire], [fire, water, grass]);
    expect(result.uncovered).toContain('fire');
    expect(result.vulnerable).toContain('water');
    expect(result.suggestions.find((s) => s.pokemon.id === 3)?.resistance).toContain('water');
    expect(result.suggestions.some((s) => s.pokemon.id === 1)).toBe(false);
  });
});

const withAbilities = (p: PokemonSummary, ...slugs: string[]): PokemonSummary => ({
  ...p,
  abilities: slugs.map((slug, i) => ({ slug, hidden: i === 2 })),
});

describe('talents défensifs', () => {
  it('Lévitation annule le Sol (Motisma Chaleur n’est plus faible au Sol)', () => {
    const rotomHeat = withAbilities(pokemon(10008, 'electric', 'fire'), 'levitate');
    expect(weaknesses(rotomHeat)).not.toContain('ground');
    expect(defenseProfile(rotomHeat).immune).toContain('ground');
    expect(weaknesses(pokemon(10008, 'electric', 'fire'))).toContain('ground');
  });

  it('applique le talent choisi, le premier par défaut', () => {
    const gastrodon = withAbilities(pokemon(423, 'water', 'ground'), 'sticky-hold', 'storm-drain', 'sand-force');
    expect(defenseMultiplier('water', gastrodon)).toBe(1);
    expect(defenseMultiplier('water', gastrodon, 1)).toBe(0);
    expect(defenseMultiplier('water', gastrodon, 9)).toBe(1);
  });

  it('gère Garde Mystik, Filtre, Peau Sèche et Isograisse', () => {
    const shedinja = withAbilities(pokemon(292, 'bug', 'ghost'), 'wonder-guard');
    expect(defenseProfile(shedinja).weak.map((w) => w.type).sort()).toEqual(['dark', 'fire', 'flying', 'ghost', 'rock']);
    expect(defenseProfile(shedinja).resist).toEqual([]);
    expect(defenseMultiplier('ground', withAbilities(pokemon(1, 'fire', 'rock'), 'solid-rock'))).toBe(3);
    expect(defenseMultiplier('fire', withAbilities(pokemon(1, 'water', 'poison'), 'dry-skin'))).toBe(0.625);
    expect(defenseMultiplier('ice', withAbilities(pokemon(1, 'water', 'ground'), 'thick-fat'))).toBe(0.5);
  });

  it('Ignifugé divise les dégâts Feu, Ignifu-Voile (immunité à la brûlure seulement) ne change rien', () => {
    expect(defenseMultiplier('fire', withAbilities(pokemon(437, 'steel', 'psychic'), 'heatproof'))).toBe(1);
    expect(defenseMultiplier('fire', withAbilities(pokemon(320, 'water'), 'water-veil'))).toBe(0.5);
    expect(defenseMultiplier('fire', withAbilities(pokemon(1, 'grass'), 'water-veil'))).toBe(2);
  });

  it('compte l’immunité de talent dans les faiblesses collectives', () => {
    const rotomWash = withAbilities(pokemon(10009, 'electric', 'water'), 'levitate');
    const magnezone = pokemon(462, 'electric', 'steel');
    expect(recommendTeam([pokemon(10009, 'electric', 'water'), magnezone], []).vulnerable).toContain('ground');
    expect(recommendTeam([rotomWash, magnezone], []).vulnerable).not.toContain('ground');
    const bronzong = withAbilities(pokemon(437, 'steel', 'psychic'), 'levitate', 'heatproof');
    expect(recommendTeam([magnezone, bronzong], [], [0, 1]).vulnerable).toContain('ground');
    expect(recommendTeam([magnezone, bronzong], [], [0, 0]).vulnerable).not.toContain('ground');
  });

  it('compte une forme régionale dans la génération de sa région', () => {
    expect(formGeneration('moltres-galar', 1)).toBe(8);
    expect(formGeneration('raichu-alola', 1)).toBe(7);
    expect(formGeneration('typhlosion-hisui', 2)).toBe(8);
    expect(formGeneration('tauros-paldea-aqua-breed', 1)).toBe(9);
    expect(formGeneration('darmanitan-galar-zen', 5)).toBe(8);
    expect(formGeneration('charizard-mega-x', 1)).toBe(1);
  });

  it('affiche les multiplicateurs lisiblement', () => {
    expect(formatMultiplier(4)).toBe('×4');
    expect(formatMultiplier(0.25)).toBe('×¼');
    expect(formatMultiplier(1.25)).toBe('×1,25');
  });
});

const card = (id: string, setId: string, localId: string): CardBrief => ({
  uid: id, id, setId, localId, source: 'tcgdex', lang: 'fr', name: id,
});

describe('tri des cartes', () => {
  const cards = [card('a', 's1', '10'), card('b', 's2', '2'), card('c', 's3', 'A1')];
  it('trie les numéros naturellement et les dates manquantes en dernier', () => {
    expect(sortCards(cards, 'number', new Map()).map((c) => c.uid)).toEqual(['b', 'a', 'c']);
    expect(sortCards(cards, 'year', new Map([['s1', '2020-12-01'], ['s2', '2019-01-01']])).map((c) => c.uid)).toEqual(['b', 'a', 'c']);
  });
  it('trie les raretés classées et laisse les inconnues en dernier', () => {
    const details = new Map<string, CardDetail>([
      ['a', { ...cards[0], rarity: 'Rare' }],
      ['b', { ...cards[1], rarity: 'Commune' }],
      ['c', { ...cards[2], rarity: 'Promo' }],
    ]);
    expect(sortCards(cards, 'rarity', new Map(), details).map((c) => c.uid)).toEqual(['b', 'a', 'c']);
  });
});

describe('sauvegarde fusionnée', () => {
  afterEach(() => vi.unstubAllGlobals());
  const caught = (id: number, count: number, shinyCount: number) => ({
    id, count, shinyCount, firstCaughtAt: '2020-01-01T00:00:00.000Z', lastCaughtAt: '2021-01-01T00:00:00.000Z',
  });
  it('fusionne les captures de manière idempotente et conserve les compteurs maximaux', () => {
    const merged = mergeCatches([caught(1, 5, 1)], [caught(1, 3, 2), caught(2, 1, 0)]);
    expect(merged).toEqual([caught(1, 5, 2), caught(2, 1, 0)]);
    expect(mergeCatches(merged, [caught(1, 3, 2), caught(2, 1, 0)])).toEqual(merged);
  });
  it('refuse les sauvegardes mal formées et les doublons', () => {
    expect(() => parseBackup('{}')).toThrow();
    expect(() => parseBackup(JSON.stringify({ format: 'pokeclopedie-backup', version: 1, teams: [], catches: [caught(1, 1, 0), caught(1, 2, 0)], caught: 3, encounters: 3 }))).toThrow();
  });
  it('exporte et fusionne les équipes et captures sans doubler une réimportation', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    const teams = [{ id: 'a', name: 'Équipe', createdAt: '2020-01-01T00:00:00.000Z', members: [1] }];
    store.set('pokeclopedie:v2:caught-dex', JSON.stringify([caught(1, 2, 1)]));
    store.set('pokeclopedie:v2:caught', '2');
    store.set('pokeclopedie:v2:encounters', '3');
    const backup = parseBackup(exportBackup(teams));
    store.clear();
    expect(importBackup(backup, []).teams).toBe(1);
    expect(store.get('pokeclopedie:v2:caught')).toBe('2');
    expect(store.get('pokeclopedie:v2:encounters')).toBe('3');
    expect(importBackup(backup, teams).teams).toBe(0);
    expect(store.get('pokeclopedie:v2:caught')).toBe('2');
  });
  it('conserve les formes et talents choisis des équipes, et refuse une liste de talents désalignée', () => {
    const team = { id: 'b', name: 'Motisma', createdAt: '2020-01-01T00:00:00.000Z', members: [10008, 437] };
    const file = (t: object) => JSON.stringify({ format: 'pokeclopedie-backup', version: 1, teams: [t], catches: [], caught: 0, encounters: 0 });
    expect(parseBackup(file({ ...team, abilities: [0, 1] })).teams[0]).toEqual({ ...team, abilities: [0, 1] });
    expect(parseBackup(file({ ...team, abilities: [0, 0] })).teams[0]).toEqual(team);
    expect(() => parseBackup(file({ ...team, abilities: [1] }))).toThrow();
  });

  it('préserve le total et annule les écritures si le stockage échoue', () => {
    const store = new Map<string, string>([
      ['pokeclopedie:teams', '[]'],
      ['pokeclopedie:v2:caught-dex', JSON.stringify([caught(1, 1, 0)])],
      ['pokeclopedie:v2:caught', '5'],
      ['pokeclopedie:v2:encounters', '6'],
    ]);
    let fail = true;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key === 'pokeclopedie:v2:caught' && fail) {
          fail = false;
          throw new Error('quota');
        }
        store.set(key, value);
      },
      removeItem: (key: string) => store.delete(key),
    });
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    const backup = parseBackup(exportBackup([]));
    const before = [...store.entries()];
    expect(() => importBackup(backup, [])).toThrow('quota');
    expect([...store.entries()]).toEqual(before);
    importBackup(backup, []);
    expect(store.get('pokeclopedie:v2:caught')).toBe('5');
  });
});

describe('curseur Pokémon', () => {
  const named = (id: number, nameFr: string, nameEn: string): PokemonSummary => ({ ...pokemon(id), nameFr, nameEn });
  const index = searchIndex([named(25, 'Pikachu', 'Pikachu'), named(26, 'Raichu', 'Raichu'), named(133, 'Évoli', 'Eevee'), named(172, 'Pichu', 'Pichu')]);

  it('cherche par nom FR/EN sans accents, préfixes en premier', () => {
    expect(searchPokemon(index, 'evoli', 10).map((p) => p.id)).toEqual([133]);
    expect(searchPokemon(index, 'eev', 10).map((p) => p.id)).toEqual([133]);
    expect(searchPokemon(index, 'chu', 10).map((p) => p.id)).toEqual([25, 26, 172]);
    expect(searchPokemon(index, 'pi', 10).map((p) => p.id)).toEqual([25, 172]);
  });

  it('cherche par numéro, limite les résultats et ignore une saisie vide', () => {
    expect(searchPokemon(index, '#2', 10).map((p) => p.id)).toEqual([25, 26]);
    expect(searchPokemon(index, 'chu', 2)).toHaveLength(2);
    expect(searchPokemon(index, '  ', 10)).toEqual([]);
  });

  it('lit les identifiants stockés', () => {
    expect(parsePokemonCursor(pokemonCursorId(25))).toBe(25);
    expect(parsePokemonCursor('pikachu')).toBeUndefined();
    expect(isCustomCursor('axoloto')).toBe(true);
  });
});

describe('captures : données', () => {
  it('fusionne les doublons d\'une même espèce dans le Pokédex des captures', () => {
    const dex = parseCaughtDex(JSON.stringify([
      { id: 25, count: 2, shinyCount: 1, firstCaughtAt: '2026-02-01T00:00:00.000Z', lastCaughtAt: '2026-02-03T00:00:00.000Z' },
      { id: 25, count: 1, shinyCount: 0, firstCaughtAt: '2026-01-01T00:00:00.000Z', lastCaughtAt: '2026-01-05T00:00:00.000Z' },
    ]));
    expect(dex).toEqual([{ id: 25, count: 3, shinyCount: 1, firstCaughtAt: '2026-01-01T00:00:00.000Z', lastCaughtAt: '2026-02-03T00:00:00.000Z' }]);
    expect(totalCaught(dex)).toBe(3);
  });

  it('rend chaque espèce épique plus rare qu\'une espèce rare (12 épiques contre 210 rares)', () => {
    const share = (from: number, to: number, species: number) => (to - from) / species;
    const rare = share(0.85, 0.985, 210);
    const epic = share(0.985, 0.99, 12);
    const legendary = share(0.99, 0.999, 71);
    expect(rollRarity(0.9849)).toBe('rare');
    expect(rollRarity(0.989)).toBe('épique');
    expect(epic).toBeLessThan(rare);
    expect(legendary).toBeLessThan(epic);
  });
});

describe('succès', () => {
  const at = (day: number) => `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`;
  const species = (id: number, extra: Partial<PokemonSummary> = {}): PokemonSummary => ({ ...pokemon(id, 'water'), ...extra });
  const list = [
    species(1),
    species(2, { evolvesFromId: 1 }),
    species(3, { evolvesFromId: 2, types: [{ slug: 'fire' }] }),
    species(150, { isLegendary: true }),
    species(418),
  ];
  const context = (dex: { id: number; count?: number; shiny?: number; first: string }[], extra: Partial<AchievementContext> = {}): AchievementContext => ({
    dex: dex.map((d) => ({ id: d.id, count: d.count ?? 1, shinyCount: d.shiny ?? 0, firstCaughtAt: d.first, lastCaughtAt: d.first })),
    list,
    byId: new Map(list.map((p) => [p.id, p])),
    encounters: 0,
    savedTeams: 0,
    admitted: false,
    ...extra,
  });

  it('débloque rétroactivement au premier passage, avec la date retrouvée dans l\'historique', () => {
    const c = context([{ id: 1, first: at(3) }, { id: 2, first: at(5) }, { id: 3, first: at(9) }, { id: 418, first: at(2) }]);
    const first = syncAchievements(c, null, at(20));
    expect(first.fresh).toEqual([]);
    expect(first.unlocks['total-1']).toEqual({ at: at(2), retro: true });
    expect(first.unlocks['family']).toEqual({ at: at(9), retro: true });
    expect(first.unlocks['mustebouee']).toEqual({ at: at(2), retro: true });
    expect(first.unlocks['rarity-legendary']).toBeUndefined();
    expect(first.retro).toBe(Object.keys(first.unlocks).length);
  });

  it('annonce ensuite les nouveaux succès et ne retire jamais un succès acquis', () => {
    const before = syncAchievements(context([{ id: 1, first: at(1) }]), null, at(2)).unlocks;
    const next = syncAchievements(context([{ id: 1, first: at(1) }, { id: 150, first: at(4) }]), before, at(4));
    expect(next.fresh.map((a) => a.id)).toContain('rarity-legendary');
    expect(next.unlocks['rarity-legendary']).toEqual({ at: at(4) });
    const empty = syncAchievements(context([]), next.unlocks, at(5));
    expect(empty.unlocks['rarity-legendary']).toBeDefined();
    expect(empty.changed).toBe(false);
  });

  it('suit la progression des objectifs chiffrés', () => {
    const c = context([{ id: 1, count: 7, shiny: 1, first: at(1) }]);
    expect(ACHIEVEMENTS.find((a) => a.id === 'total-10')!.progress(c)).toEqual([7, 10]);
    expect(ACHIEVEMENTS.find((a) => a.id === 'shiny-1')!.progress(c)).toEqual([1, 1]);
    expect(ACHIEVEMENTS.find((a) => a.id === 'species-all')!.progress(c)).toEqual([1, list.length]);
  });
});

describe('lien de partage d\'équipe', () => {
  it('encode les membres et le nom', () => {
    expect(teamSearch([25, 6, 9], 'Mon équipe')).toBe('?t=25-6-9&n=Mon+%C3%A9quipe');
    expect(teamSearch([1, 2, 3, 4, 5, 6, 7])).toBe('?t=1-2-3-4-5-6');
  });

  it('encode et relit les formes alternatives et le talent choisi', () => {
    expect(teamSearch([479, 10008, 437], undefined, [0, 0, 1])).toBe('?t=479-10008-437_1');
    const known = (id: number) => id <= 1025 || (id >= 10001 && id <= 10400);
    expect(parseTeamMembers('479-10008-437_1-6_x', known)).toEqual([{ id: 479 }, { id: 10008 }, { id: 437, ability: 1 }]);
    expect(parseTeamParam('437_2-6', known)).toEqual([437, 6]);
  });

  it('ignore les n° inconnus ou invalides et limite à 6 membres', () => {
    const known = (id: number) => id <= 1025;
    expect(parseTeamParam('25-6-abc-99999-0-9', known)).toEqual([25, 6, 9]);
    expect(parseTeamParam('1-2-3-4-5-6-7-8', known)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parseTeamParam(null, known)).toEqual([]);
    expect(parseTeamName('  ')).toBeUndefined();
  });
});

describe('recherche', () => {
  it('accepte les n° avec zéros devant', () => {
    const index = searchIndex([pokemon(25), pokemon(250), pokemon(2)]);
    expect(searchPokemon(index, '#0025', 5).map((p) => p.id)).toEqual([25, 250]);
  });
});

describe('sauvegarde : succès et curseur', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stubStore = (entries: [string, string][]) => {
    const store = new Map(entries);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    return store;
  };

  it('fusionne les succès en gardant la date la plus ancienne et ignore les identifiants inconnus', () => {
    const a = { 'total-1': { at: '2026-03-01T00:00:00.000Z' }, 'shiny-1': { retro: true as const } };
    const b = parseUnlocks({ 'total-1': { at: '2026-01-01T00:00:00.000Z' }, 'shiny-1': { at: '2026-02-01T00:00:00.000Z' }, inconnu: { at: '2026-01-01T00:00:00.000Z' } });
    expect(b).not.toHaveProperty('inconnu');
    expect(mergeUnlocks(a, b)).toEqual({ 'total-1': { at: '2026-01-01T00:00:00.000Z' }, 'shiny-1': { at: '2026-02-01T00:00:00.000Z' } });
  });

  it('exporte puis réimporte succès et curseur, sans écraser le curseur déjà choisi', () => {
    const store = stubStore([
      ['pokeclopedie:achievements', JSON.stringify({ 'species-10': { at: '2026-01-02T00:00:00.000Z' } })],
      ['pokeclopedie:cursor', 'p:25'],
      ['pokeclopedie:cursor-size', '56'],
    ]);
    const backup = parseBackup(exportBackup([]));
    expect(backup.achievements).toEqual({ 'species-10': { at: '2026-01-02T00:00:00.000Z' } });
    expect(backup.cursor).toEqual({ id: 'p:25', size: 56 });

    store.clear();
    importBackup(backup, []);
    expect(JSON.parse(store.get('pokeclopedie:achievements')!)).toEqual({ 'species-10': { at: '2026-01-02T00:00:00.000Z' } });
    expect(store.get('pokeclopedie:cursor')).toBe('p:25');
    expect(store.get('pokeclopedie:cursor-size')).toBe('56');

    store.set('pokeclopedie:cursor', 'axoloto');
    importBackup(backup, []);
    expect(store.get('pokeclopedie:cursor')).toBe('axoloto');
  });

  it('accepte les anciennes sauvegardes sans succès ni curseur et ignore un curseur invalide', () => {
    const old = { format: 'pokeclopedie-backup', version: 1, teams: [], catches: [], caught: 0, encounters: 0 };
    expect(parseBackup(JSON.stringify(old))).not.toHaveProperty('achievements');
    expect(parseBackup(JSON.stringify({ ...old, cursor: { id: '<script>' } }))).not.toHaveProperty('cursor');
  });
});

describe('récompenses des succès', () => {
  const ids = (n: number, ...extra: string[]) => new Set([...Array.from({ length: n }, (_, i) => `a${i}`), ...extra]);

  it('débloque titres et Pokéballs selon le nombre de succès, thèmes selon un succès précis', () => {
    expect(currentBall('auto', ids(0)).value).toBe('poke');
    expect(currentBall('auto', ids(5)).value).toBe('great');
    expect(currentBall('auto', ids(25)).value).toBe('master');
    expect(currentTitle('auto', ids(8)).label).toBe('Ranger');
    expect(isRewardUnlocked(themeReward('shiny')!, ids(30))).toBe(false);
    expect(isRewardUnlocked(themeReward('shiny')!, ids(0, 'shiny-1'))).toBe(true);
  });

  it('garde le choix seulement s’il est débloqué, et ne choisit jamais seul un titre spécial', () => {
    expect(currentBall('master', ids(5)).value).toBe('great');
    expect(currentBall('poke', ids(25)).value).toBe('poke');
    expect(currentTitle('auto', ids(3, 'truth')).value).toBe('dresseur');
    expect(currentTitle('fidele', ids(3, 'truth')).value).toBe('fidele');
  });

  it('annonce chaque récompense une seule fois, sans les récompenses de départ', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    expect(takeUnannounced(ids(0))).toEqual([]);
    expect(takeUnannounced(ids(5)).map((r) => r.id).sort()).toEqual(['ball:great', 'title:dresseur']);
    expect(takeUnannounced(ids(5))).toEqual([]);
    expect(takeUnannounced(ids(5, 'shiny-1')).map((r) => r.id)).toEqual(['theme:shiny']);
  });

  it('ignore les préférences inconnues (titre, Pokéball, thème) d’une sauvegarde', () => {
    const s = sanitizeSettings({ theme: 'retro', title: 'pirate', ball: 'great', toasts: 'oui' });
    expect(s).toMatchObject({ theme: 'retro', title: 'auto', ball: 'great', toasts: true });
  });
});
