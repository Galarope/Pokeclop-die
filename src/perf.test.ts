import { describe, expect, it } from 'vitest';
import { packPokemonList, thumbUrl, unpackPokemonList, type PackedPokemonList } from './api/pokeapi';
import type { PokemonSummary } from './domain/types';
import listJson from '../public/data/pokemon.json?raw';

const thumbnails = new Set(Object.keys(import.meta.glob('../public/img/pokemon/*.webp')).map((k) => k.replace('../public', '')));

const sample: PokemonSummary[] = [
  {
    id: 25,
    slug: 'pikachu',
    nameFr: 'Pikachu',
    nameEn: 'Pikachu',
    generation: 1,
    evolvesFromId: 172,
    types: [{ slug: 'electric', labelFr: 'Électrik' }],
    height: 4,
    weight: 60,
    stats: { hp: 35, attack: 55, defense: 40, 'special-attack': 50, 'special-defense': 50, speed: 90 },
    imageUrl: thumbUrl(25),
    isLegendary: false,
    isMythical: false,
  },
  {
    id: 151,
    slug: 'mew',
    nameFr: 'Mew',
    nameEn: undefined,
    generation: 1,
    evolvesFromId: undefined,
    types: [{ slug: 'psychic', labelFr: 'Psy' }],
    height: undefined,
    weight: 40,
    stats: { hp: 100 },
    imageUrl: thumbUrl(151),
    isLegendary: false,
    isMythical: true,
  },
];

describe('liste Pokémon précalculée', () => {
  it('se compresse et se relit sans perte', () => {
    expect(unpackPokemonList(JSON.parse(JSON.stringify(packPokemonList(sample))))).toEqual(sample);
  });

  it('partage les types entre espèces', () => {
    const packed = packPokemonList([...sample, { ...sample[0], id: 26, slug: 'raichu' }]);
    expect(packed.types).toEqual([
      ['electric', 'Électrik'],
      ['psychic', 'Psy'],
    ]);
  });

  it('refuse un fichier d’un autre format (repli sur les CSV)', () => {
    expect(() => unpackPokemonList({ v: 2 } as unknown as PackedPokemonList)).toThrow();
  });

  it('public/data/pokemon.json est complet et chaque espèce a sa miniature', () => {
    const list = unpackPokemonList(JSON.parse(listJson));
    expect(list.length).toBeGreaterThanOrEqual(1025);
    expect(list.find((p) => p.id === 418)?.nameFr).toBe('Mustébouée');
    for (const p of list) {
      expect(p.types.length).toBeGreaterThan(0);
      expect(thumbnails.has(p.imageUrl)).toBe(true);
    }
  });
});
