import { useCallback, useEffect, useState } from 'react';
import { notifyProgress } from './progress';

export interface SavedTeam {
  id: string;
  name: string;
  createdAt: string;
  /** numéros nationaux du Pokédex (forme alternative : son n° PokéAPI ≥ 10001) */
  members: number[];
  /** talent choisi pour chaque membre (indice dans ses talents ; 0 ou absent : le premier) */
  abilities?: number[];
}

/** Indices de talents bien formés et alignés sur `length` membres ; absent s'ils sont tous par défaut. */
export function sanitizeAbilities(raw: unknown, length: number): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = Array.from({ length }, (_, i) => (Number.isInteger(raw[i]) && raw[i] >= 0 && raw[i] <= 9 ? (raw[i] as number) : 0));
  return out.some(Boolean) ? out : undefined;
}

const KEY = 'pokeclopedie:teams';
const FORMAT = 'pokeclopedie-teams';

/** Nom saisi nettoyé ; un nom vide garde l'ancien. */
export function resolveTeamName(input: string, current: string): string {
  return input.trim() || current;
}

function load(): SavedTeam[] {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
}

/** Ne garde que les équipes bien formées (le fichier importé n'est jamais fiable). */
function sanitize(raw: unknown): SavedTeam[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedTeam[] = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue;
    const { id, name, createdAt, members, abilities } = t as Record<string, unknown>;
    if (!Array.isArray(members)) continue;
    const kept = members.flatMap((m, i) => (Number.isInteger(m) && (m as number) > 0 && (m as number) < 100000 ? [i] : [])).slice(0, 6);
    const ids = kept.map((i) => members[i] as number);
    if (!ids.length) continue;
    const abilityList = sanitizeAbilities(Array.isArray(abilities) ? kept.map((i) => abilities[i]) : undefined, ids.length);
    out.push({
      id: typeof id === 'string' && id ? id : crypto.randomUUID(),
      name: (typeof name === 'string' && name.trim() ? name.trim() : 'Équipe importée').slice(0, 80),
      createdAt: typeof createdAt === 'string' ? createdAt : new Date().toISOString(),
      members: ids,
      ...(abilityList ? { abilities: abilityList } : {}),
    });
  }
  return out;
}

export function useSavedTeams() {
  const [teams, setTeams] = useState<SavedTeam[]>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(teams));
      notifyProgress();
    } catch {
      /* stockage plein ou indisponible : les équipes restent en mémoire pour la session */
    }
  }, [teams]);

  const save = useCallback((name: string, members: number[], abilities?: number[]) => {
    const abilityList = sanitizeAbilities(abilities, members.length);
    setTeams((l) => [
      ...l,
      { id: crypto.randomUUID(), name: name.trim() || `Équipe ${l.length + 1}`, createdAt: new Date().toISOString(), members, ...(abilityList ? { abilities: abilityList } : {}) },
    ]);
  }, []);
  const remove = useCallback((id: string) => setTeams((l) => l.filter((t) => t.id !== id)), []);
  /** Remplace les membres et leurs talents (et le nom, s'il n'est pas vide) d'une équipe existante. */
  const update = useCallback((id: string, name: string, members: number[], abilities?: number[]) => {
    const kept = members.slice(0, 6);
    const abilityList = sanitizeAbilities(abilities, kept.length);
    setTeams((l) =>
      l.map((t) => {
        if (t.id !== id) return t;
        const { abilities: _old, ...rest } = t;
        return { ...rest, name: resolveTeamName(name, t.name), members: kept, ...(abilityList ? { abilities: abilityList } : {}) };
      }),
    );
  }, []);
  const rename = useCallback((id: string, name: string) => setTeams((l) => l.map((t) => (t.id === id ? { ...t, name: resolveTeamName(name, t.name) } : t))), []);

  const exportJson = useCallback(() => JSON.stringify({ format: FORMAT, version: 1, teams }, null, 2), [teams]);

  /** Fusionne le fichier avec les équipes existantes ; renvoie le nombre d'équipes ajoutées. */
  const importJson = useCallback(
    (text: string): number => {
      const data = JSON.parse(text) as { format?: string; teams?: unknown };
      if (data?.format !== FORMAT) throw new Error('Ce fichier n’est pas un export de Pokéclopédie.');
      const incoming = sanitize(data.teams);
      const existing = new Set(teams.map((t) => t.id));
      const fresh = incoming.filter((t) => !existing.has(t.id));
      setTeams((l) => [...l, ...fresh.filter((t) => !l.some((x) => x.id === t.id))]);
      return fresh.length;
    },
    [teams],
  );

  const reload = useCallback(() => setTeams(load()), []);

  return { teams, save, update, remove, rename, exportJson, importJson, reload };
}
