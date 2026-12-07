/**
 * Lien de partage d'une équipe : /equipe?t=25-10008_1-9&n=Mon%20équipe
 * n° séparés par des tirets (forme alternative : son n° PokéAPI ≥ 10001), suivis de « _i » si le talent choisi n'est pas le premier ; nom facultatif.
 */
export const TEAM_PARAM = 't';
export const NAME_PARAM = 'n';
const MAX_MEMBERS = 6;
const MAX_NAME = 80;

export interface LinkMember {
  id: number;
  /** indice du talent choisi (absent ou 0 : le premier) */
  ability?: number;
}

export function teamSearch(ids: number[], name?: string, abilities: (number | undefined)[] = []): string {
  const params = new URLSearchParams();
  params.set(
    TEAM_PARAM,
    ids
      .slice(0, MAX_MEMBERS)
      .map((id, i) => (abilities[i] ? `${id}_${abilities[i]}` : String(id)))
      .join('-'),
  );
  const n = name?.trim().slice(0, MAX_NAME);
  if (n) params.set(NAME_PARAM, n);
  return `?${params.toString()}`;
}

export const teamShareUrl = (ids: number[], name?: string, abilities?: (number | undefined)[], origin = window.location.origin) =>
  `${origin}/equipe${teamSearch(ids, name, abilities)}`;

/** Lit les membres d'un lien (jamais fiable) : n° entiers connus et talent éventuel, 6 au maximum, dans l'ordre. */
export function parseTeamMembers(raw: string | null, isKnown: (id: number) => boolean): LinkMember[] {
  if (!raw) return [];
  return raw
    .split(/[-.,\s]+/)
    .flatMap((s): LinkMember[] => {
      const m = /^(\d{1,5})(?:_(\d))?$/.exec(s);
      if (!m) return [];
      const id = Number(m[1]);
      const ability = Number(m[2] ?? 0);
      return id > 0 && isKnown(id) ? [ability ? { id, ability } : { id }] : [];
    })
    .slice(0, MAX_MEMBERS);
}

export const parseTeamParam = (raw: string | null, isKnown: (id: number) => boolean): number[] => parseTeamMembers(raw, isKnown).map((m) => m.id);

export const parseTeamName = (raw: string | null) => raw?.trim().slice(0, MAX_NAME) || undefined;

/** Copie le lien ; à défaut, ouvre la feuille de partage du système. Renvoie false si rien n'a fonctionné. */
export async function shareTeamLink(url: string, title: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return true;
      }
    } catch {
      /* partage annulé */
    }
    return false;
  }
}
