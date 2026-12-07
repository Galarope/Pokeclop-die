/** Lien de partage d'une équipe : /equipe?t=25-6-9&n=Mon%20équipe (n° nationaux séparés par des tirets, nom facultatif). */
export const TEAM_PARAM = 't';
export const NAME_PARAM = 'n';
const MAX_MEMBERS = 6;
const MAX_NAME = 80;

export function teamSearch(ids: number[], name?: string): string {
  const params = new URLSearchParams();
  params.set(TEAM_PARAM, ids.slice(0, MAX_MEMBERS).join('-'));
  const n = name?.trim().slice(0, MAX_NAME);
  if (n) params.set(NAME_PARAM, n);
  return `?${params.toString()}`;
}

export const teamShareUrl = (ids: number[], name?: string, origin = window.location.origin) => `${origin}/equipe${teamSearch(ids, name)}`;

/** Lit les membres d'un lien (jamais fiable) : n° entiers connus, 6 au maximum, dans l'ordre. */
export function parseTeamParam(raw: string | null, isKnown: (id: number) => boolean): number[] {
  if (!raw) return [];
  return raw
    .split(/[-.,\s]+/)
    .filter((s) => /^\d{1,5}$/.test(s))
    .map(Number)
    .filter((id) => id > 0 && isKnown(id))
    .slice(0, MAX_MEMBERS);
}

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
