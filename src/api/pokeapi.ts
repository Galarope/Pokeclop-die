import { cached, TTL } from '../lib/cache';
import { fetchJson, fetchText } from '../lib/http';
import type {
  EvolutionNode,
  PokemonAbility,
  PokemonDetail,
  PokemonForm,
  PokemonSummary,
  PokemonType,
  StatKey,
} from '../domain/types';
import { STAT_KEYS } from '../domain/types';

const REST = 'https://pokeapi.co/api/v2';
const CSV = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv';
const FR = 5;
const EN = 9;
const LIST_FILES = [
  'pokemon_species.csv',
  'pokemon_species_names.csv',
  'pokemon.csv',
  'pokemon_types.csv',
  'pokemon_stats.csv',
  'types.csv',
  'type_names.csv',
  'stats.csv',
] as const;

export const artworkUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

type CsvRow = Record<string, string>;

const COMMA = 44;
const NEWLINE = 10;
const QUOTE = 34;

/**
 * Analyse par tranches (indexOf/slice) plutôt que caractère par caractère : ~600 Ko de CSV au premier chargement,
 * environ 3 à 4 fois plus rapide. Un champ entre guillemets peut contenir virgules, retours à la ligne et "" (guillemet).
 */
export function parseCsv(input: string): CsvRow[] {
  const rows: string[][] = [];
  let row: string[] = [];
  const n = input.length;
  let i = 0;

  while (i < n) {
    let field: string;
    if (input.charCodeAt(i) === QUOTE) {
      field = '';
      let j = i + 1;
      for (;;) {
        const q = input.indexOf('"', j);
        if (q === -1) {
          field += input.slice(j);
          i = n;
          break;
        }
        field += input.slice(j, q);
        if (input.charCodeAt(q + 1) === QUOTE) {
          field += '"';
          j = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
    } else {
      field = '';
    }
    // Champ non entre guillemets, ou reste après le guillemet fermant : jusqu'au prochain séparateur.
    let k = i;
    while (k < n) {
      const c = input.charCodeAt(k);
      if (c === COMMA || c === NEWLINE) break;
      k++;
    }
    field += input.slice(i, k);
    i = k;

    if (i < n && input.charCodeAt(i) === COMMA) {
      row.push(field);
      i++;
      if (i === n) {
        row.push('');
        rows.push(row);
      }
    } else {
      row.push(field.endsWith('\r') ? field.slice(0, -1) : field);
      rows.push(row);
      row = [];
      i++;
    }
  }

  const [headers, ...records] = rows;
  if (!headers) throw new Error('Fichier CSV PokéAPI vide');
  return records.map((values) => {
    const out: CsvRow = {};
    for (let h = 0; h < headers.length; h++) out[headers[h]] = values[h] ?? '';
    return out;
  });
}

function toStats(rows: { base_stat: number; stat: string }[]): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  for (const r of rows) {
    const k = r.stat as StatKey;
    if ((STAT_KEYS as readonly string[]).includes(k)) out[k] = r.base_stat;
  }
  return out;
}

/** Liste complète reconstruite depuis les CSV de PokéAPI (≈ 210 Ko gzip, 8 requêtes) : sert au script de génération et de secours. */
export async function loadPokemonListFromCsv(): Promise<PokemonSummary[]> {
  const files = await Promise.all(LIST_FILES.map(async (file) => parseCsv(await fetchText(`${CSV}/${file}`))));
  const [species, names, pokemon, pokemonTypes, pokemonStats, types, typeNames, stats] = files;

  const namesBySpecies = new Map<number, Map<number, string>>();
  for (const row of names) {
    const speciesId = Number(row.pokemon_species_id);
    const languageId = Number(row.local_language_id);
    if (languageId !== FR && languageId !== EN) continue;
    let localizedNames = namesBySpecies.get(speciesId);
    if (!localizedNames) namesBySpecies.set(speciesId, (localizedNames = new Map()));
    localizedNames.set(languageId, row.name);
  }

  const defaultPokemon = new Map<number, CsvRow>();
  for (const row of pokemon) {
    if (row.is_default === '1') defaultPokemon.set(Number(row.species_id), row);
  }

  const typeNamesFr = new Map<number, string>();
  for (const row of typeNames) {
    if (Number(row.local_language_id) === FR) typeNamesFr.set(Number(row.type_id), row.name);
  }
  const typesById = new Map(types.map((row) => [Number(row.id), row.identifier]));
  const typeRowsByPokemon = new Map<number, { slot: number; typeId: number }[]>();
  for (const row of pokemonTypes) {
    const pokemonId = Number(row.pokemon_id);
    let entries = typeRowsByPokemon.get(pokemonId);
    if (!entries) typeRowsByPokemon.set(pokemonId, (entries = []));
    entries.push({ slot: Number(row.slot), typeId: Number(row.type_id) });
  }

  const statNames = new Map(stats.map((row) => [Number(row.id), row.identifier]));
  const statRowsByPokemon = new Map<number, { base_stat: number; stat: string }[]>();
  for (const row of pokemonStats) {
    const stat = statNames.get(Number(row.stat_id));
    if (!stat) continue;
    const pokemonId = Number(row.pokemon_id);
    let entries = statRowsByPokemon.get(pokemonId);
    if (!entries) statRowsByPokemon.set(pokemonId, (entries = []));
    entries.push({ base_stat: Number(row.base_stat), stat });
  }

  return species.map((row): PokemonSummary => {
    const id = Number(row.id);
    const p = defaultPokemon.get(id);
    const localizedNames = namesBySpecies.get(id);
    const pokemonId = Number(p?.id);
    return {
      id,
      slug: row.identifier,
      nameFr: localizedNames?.get(FR),
      nameEn: localizedNames?.get(EN),
      generation: Number(row.generation_id),
      evolvesFromId: row.evolves_from_species_id ? Number(row.evolves_from_species_id) : undefined,
      isLegendary: row.is_legendary === '1',
      isMythical: row.is_mythical === '1',
      types: (typeRowsByPokemon.get(pokemonId) ?? [])
        .sort((a, b) => a.slot - b.slot)
        .flatMap(({ typeId }) => {
          const slug = typesById.get(typeId);
          return slug ? [{ slug, labelFr: typeNamesFr.get(typeId) }] : [];
        }),
      height: p ? Number(p.height) : undefined,
      weight: p ? Number(p.weight) : undefined,
      stats: toStats(statRowsByPokemon.get(pokemonId) ?? []),
      imageUrl: artworkUrl(id),
    };
  });
}

// ---------- Liste précalculée (public/data/pokemon.json, générée par `npm run data`) ----------

/** Servie par le site lui-même et préchargée dans index.html : une requête de ~25 Ko gzip au lieu de 8 CSV et de leur analyse. */
export const POKEMON_LIST_URL = '/data/pokemon.json';

/** [id, slug, nom FR, nom EN, génération, évolue de (0 = aucun), drapeaux (1 légendaire, 2 fabuleux), indices de types, taille, poids, stats] */
type PackedPokemon = [
  number,
  string,
  string | null,
  string | null,
  number,
  number,
  number,
  number[],
  number | null,
  number | null,
  (number | null)[],
];

export interface PackedPokemonList {
  v: 1;
  /** [slug, libellé français] */
  types: [string, string | null][];
  rows: PackedPokemon[];
}

export function packPokemonList(list: PokemonSummary[]): PackedPokemonList {
  const types: PackedPokemonList['types'] = [];
  const typeIndex = new Map<string, number>();
  const indexOf = (t: PokemonType) => {
    let i = typeIndex.get(t.slug);
    if (i === undefined) {
      typeIndex.set(t.slug, (i = types.length));
      types.push([t.slug, t.labelFr ?? null]);
    }
    return i;
  };
  return {
    v: 1,
    types,
    rows: list.map((p) => [
      p.id,
      p.slug,
      p.nameFr ?? null,
      p.nameEn ?? null,
      p.generation,
      p.evolvesFromId ?? 0,
      (p.isLegendary ? 1 : 0) | (p.isMythical ? 2 : 0),
      p.types.map(indexOf),
      p.height ?? null,
      p.weight ?? null,
      STAT_KEYS.map((k) => p.stats[k] ?? null),
    ]),
  };
}

export function unpackPokemonList(packed: PackedPokemonList): PokemonSummary[] {
  if (packed?.v !== 1 || !Array.isArray(packed.rows)) throw new Error('Liste Pokémon précalculée illisible');
  const types = packed.types.map(([slug, labelFr]): PokemonType => ({ slug, labelFr: labelFr ?? undefined }));
  return packed.rows.map(([id, slug, nameFr, nameEn, generation, evolvesFrom, flags, typeIdx, height, weight, stats]) => {
    const s: Partial<Record<StatKey, number>> = {};
    STAT_KEYS.forEach((k, i) => {
      if (stats[i] != null) s[k] = stats[i]!;
    });
    return {
      id,
      slug,
      nameFr: nameFr ?? undefined,
      nameEn: nameEn ?? undefined,
      generation,
      evolvesFromId: evolvesFrom || undefined,
      isLegendary: (flags & 1) === 1,
      isMythical: (flags & 2) === 2,
      types: typeIdx.map((i) => types[i]),
      height: height ?? undefined,
      weight: weight ?? undefined,
      stats: s,
      imageUrl: thumbUrl(id),
    };
  });
}

/** Miniature WebP auto-hébergée (240 px, ~11 Ko) : tuiles, mascottes, icônes. L'illustration complète reste réservée à la fiche. */
export const thumbUrl = (id: number) => `/img/pokemon/${id}.webp`;

export function getPokemonList(): Promise<PokemonSummary[]> {
  return cached(
    'pokeapi:list:static',
    async () => {
      try {
        return unpackPokemonList(await fetchJson<PackedPokemonList>(POKEMON_LIST_URL, { retries: 1 }));
      } catch {
        // Fichier absent ou illisible : on reconstruit la liste depuis PokéAPI (miniatures remplacées par les illustrations).
        return cached('pokeapi:list:v4', loadPokemonListFromCsv, { ttl: TTL.week });
      }
    },
    // Le fichier est déjà dans le cache HTTP : inutile de le dupliquer (≈ 300 Ko) dans localStorage.
    { ttl: TTL.week, persistent: false },
  );
}

// ---------- Détail (REST) ----------

interface RestSpecies {
  genera: { genus: string; language: { name: string } }[];
  flavor_text_entries: { flavor_text: string; language: { name: string } }[];
  varieties: { is_default: boolean; pokemon: { name: string } }[];
  evolution_chain: { url: string } | null;
}

interface RestPokemon {
  name: string;
  forms?: { url: string }[];
  height: number;
  weight: number;
  types: { slot: number; type: { name: string } }[];
  stats: { base_stat: number; stat: { name: string } }[];
  abilities?: { ability: { name: string; url: string }; is_hidden: boolean; slot: number }[];
  sprites: { other?: { 'official-artwork'?: { front_default: string | null; front_shiny?: string | null } } };
}

interface RestChainLink {
  species: { name: string; url: string };
  evolution_details: {
    min_level: number | null;
    item: { name: string } | null;
    trigger: { name: string } | null;
    min_happiness: number | null;
    known_move: { name: string } | null;
    location: { name: string } | null;
    time_of_day: string;
  }[];
  evolves_to: RestChainLink[];
}

interface LocalizedName {
  name: string;
  language: { name: string };
}

const clean = (t?: string) => t?.replace(/[\n\f\r]+/g, ' ').trim() || undefined;
const speciesIdFromUrl = (url: string) => Number(url.split('/').filter(Boolean).pop());

export function describeEvolution(d: RestChainLink['evolution_details'][number]): string {
  const parts: string[] = [];
  if (d.min_level) parts.push(`Niveau ${d.min_level}`);
  if (d.item) parts.push(`Objet : ${d.item.name}`);
  if (d.min_happiness) parts.push(`Bonheur ≥ ${d.min_happiness}`);
  if (d.known_move) parts.push(`Connaît ${d.known_move.name}`);
  if (d.location) parts.push(`Lieu : ${d.location.name}`);
  if (d.time_of_day) parts.push(d.time_of_day === 'day' ? 'De jour' : 'De nuit');
  if (!parts.length && d.trigger && d.trigger.name !== 'level-up') parts.push(d.trigger.name);
  return parts.join(', ');
}

export function toEvolutionTree(link: RestChainLink): EvolutionNode {
  return {
    speciesId: speciesIdFromUrl(link.species.url),
    slug: link.species.name,
    conditions: link.evolution_details.map(describeEvolution).filter(Boolean),
    children: link.evolves_to.map(toEvolutionTree),
  };
}

const toTypes = (t: RestPokemon['types'], labels: Map<string, string | undefined>): PokemonType[] =>
  [...t].sort((a, b) => a.slot - b.slot).map((x) => ({ slug: x.type.name, labelFr: labels.get(x.type.name) }));

export async function getPokemonDetail(summary: PokemonSummary, allTypes: PokemonSummary[]): Promise<PokemonDetail> {
  return cached(
    `pokeapi:detail:v4:${summary.id}`,
    async () => {
      const labels = new Map<string, string | undefined>();
      allTypes.forEach((p) => p.types.forEach((t) => labels.set(t.slug, t.labelFr)));

      // La forme par défaut porte (en pratique) le même n° que l'espèce : on la demande en même temps que l'espèce
      // au lieu d'attendre la liste des variétés. Elle n'est réutilisée que si son nom correspond bien.
      const defaultPokemon = fetchJson<RestPokemon>(`${REST}/pokemon/${summary.id}`).catch(() => null);
      const species = await fetchJson<RestSpecies>(`${REST}/pokemon-species/${summary.id}`);
      const fetchPokemon = async (v: RestSpecies['varieties'][number]) => {
        const prefetched = v.is_default ? await defaultPokemon : null;
        return prefetched?.name === v.pokemon.name ? prefetched : fetchJson<RestPokemon>(`${REST}/pokemon/${v.pokemon.name}`);
      };
      const [forms, chain] = await Promise.all([
        Promise.all(
          species.varieties.map(async (v): Promise<PokemonForm> => {
            const p = await fetchPokemon(v);
            // Talents et noms de la forme sont indépendants : chargés en parallèle.
            const [abilities, formNames] = await Promise.all([
              Promise.all(
                [...(p.abilities ?? [])]
                  .sort((a, b) => a.slot - b.slot)
                  .map(async (a): Promise<PokemonAbility> => {
                    const nameFr = await cached(
                      `pokeapi:ability:v1:${a.ability.name}`,
                      async () => {
                        const r = await fetchJson<{ names: LocalizedName[] }>(a.ability.url);
                        return r.names.find((n) => n.language.name === 'fr')?.name ?? null;
                      },
                      { ttl: TTL.week },
                    ).catch(() => null);
                    return { slug: a.ability.name, nameFr: nameFr ?? undefined, hidden: a.is_hidden };
                  }),
              ),
              // Les noms localisés d'une forme sont sur /pokemon-form ; la forme par défaut n'en a pas (on reprend le nom de l'espèce).
              p.forms?.[0]
                ? fetchJson<{ names: LocalizedName[] }>(p.forms[0].url)
                    .then((f) => f.names)
                    .catch((): LocalizedName[] => [])
                : Promise.resolve<LocalizedName[]>([]),
            ]);
            const formName = (l: string) => formNames.find((n) => n.language.name === l)?.name || undefined;
            return {
              slug: p.name,
              nameFr: formName('fr') ?? (v.is_default ? summary.nameFr : undefined),
              nameEn: formName('en') ?? (v.is_default ? summary.nameEn : undefined),
              isDefault: v.is_default,
              types: toTypes(p.types, labels),
              abilities,
              height: p.height,
              weight: p.weight,
              stats: toStats(p.stats.map((s) => ({ base_stat: s.base_stat, stat: s.stat.name }))),
              imageUrl: p.sprites.other?.['official-artwork']?.front_default ?? undefined,
                            shinyImageUrl: p.sprites.other?.['official-artwork']?.front_shiny ?? undefined,
                          };
          }),
        ),
        species.evolution_chain
          ? fetchJson<{ chain: RestChainLink }>(species.evolution_chain.url).then((c) => toEvolutionTree(c.chain))
          : Promise.resolve(undefined),
      ]);

      const genus = (l: string) => clean(species.genera.find((g) => g.language.name === l)?.genus);
      // PokéAPI liste plusieurs jeux ; on prend la dernière entrée de la langue.
      const flavor = (l: string) => clean([...species.flavor_text_entries].reverse().find((f) => f.language.name === l)?.flavor_text);

      return {
        ...summary,
        genusFr: genus('fr'),
        genusEn: genus('en'),
        flavorFr: flavor('fr'),
        flavorEn: flavor('en'),
        forms,
        evolution: chain,
      };
    },
    { ttl: TTL.week },
  );
}
