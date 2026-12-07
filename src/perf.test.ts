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

  it('garde les talents (caché compris) et les formes alternatives', () => {
    const rotom: PokemonSummary = {
      ...sample[1],
      id: 479,
      slug: 'rotom',
      types: [{ slug: 'electric', labelFr: 'Électrik' }, { slug: 'ghost', labelFr: 'Spectre' }],
      imageUrl: thumbUrl(479),
      abilities: [{ slug: 'levitate', nameFr: 'Lévitation', hidden: false }],
    };
    const heat: PokemonSummary = {
      ...rotom,
      id: 10008,
      slug: 'rotom-heat',
      nameFr: 'Motisma Chaleur',
      evolvesFromId: undefined,
      types: [{ slug: 'electric', labelFr: 'Électrik' }, { slug: 'fire', labelFr: 'Feu' }],
      imageUrl: thumbUrl(10008),
      speciesId: 479,
    };
    const pikachu: PokemonSummary = {
      ...sample[0],
      abilities: [
        { slug: 'static', nameFr: 'Statik', hidden: false },
        { slug: 'lightning-rod', nameFr: 'Paratonnerre', hidden: true },
      ],
    };
    const list = [pikachu, { ...rotom, varieties: [heat] }];
    const packed = packPokemonList(list);
    expect(packed.abilities).toHaveLength(3);
    expect(unpackPokemonList(JSON.parse(JSON.stringify(packed)))).toEqual(list);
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
      expect(p.abilities?.length).toBeGreaterThan(0);
      for (const f of p.varieties ?? []) {
        expect(f.speciesId).toBe(p.id);
        expect(f.id).toBeGreaterThan(10000);
        expect(f.nameFr).toBeTruthy();
        expect(thumbnails.has(f.imageUrl)).toBe(true);
      }
    }
    const rotom = list.find((p) => p.id === 479)!;
    expect(rotom.varieties?.map((f) => f.nameFr)).toContain('Motisma Chaleur');
    expect(rotom.varieties?.every((f) => f.abilities?.[0]?.slug === 'levitate')).toBe(true);
  });
});
