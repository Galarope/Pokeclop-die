import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePokemonList } from '../hooks/usePokemonList';
import type { AchievementContext, Unlocks } from '../lib/achievements';
import { parseCaughtDex, readDexSnapshot, readEncounters, totalCaught } from '../lib/captures';
import { subscribeProgress } from '../lib/progress';

// Fenêtre et succès chargés à la demande : rien de tout cela n'alourdit le premier chargement.
const CaptureDialog = lazy(() => import('./CaptureDialog'));
const loadAchievements = () => import('../lib/achievements');

const TEAMS_KEY = 'pokeclopedie:teams';
const ADMIT_KEY = 'pokeclopedie:mustebouee';
const TOAST_MS = 5000;

/** Tout ce dont dépendent le compteur et les succès, en une chaîne comparable (useSyncExternalStore compare par valeur). */
function readProgressSnapshot(): string {
  let teams = 0;
  let admitted = false;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(TEAMS_KEY) ?? '[]');
    teams = Array.isArray(parsed) ? parsed.length : 0;
    admitted = localStorage.getItem(ADMIT_KEY) === 'done';
  } catch {
    /* stockage indisponible */
  }
  return JSON.stringify([readDexSnapshot(), readEncounters(), teams, admitted]);
}
const EMPTY_SNAPSHOT = JSON.stringify(['[]', 0, 0, false]);

interface Toast {
  key: number;
  icon: string;
  title: string;
  text: string;
}

/** Compteur de captures (en-tête), Pokédex des captures, succès et leurs notifications. */
export const CaptureCounter = memo(function CaptureCounter() {
  const snapshot = useSyncExternalStore(subscribeProgress, readProgressSnapshot, () => EMPTY_SNAPSHOT);
  const { data: pokemon } = usePokemonList();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'dex' | 'achievements'>('dex');
  const [unlocks, setUnlocks] = useState<Unlocks>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastKey = useRef(0);

  const [dexRaw, encounters, savedTeams, admitted] = JSON.parse(snapshot) as [string, number, number, boolean];
  const all = useMemo(() => parseCaughtDex(dexRaw), [dexRaw]);
  const total = totalCaught(all);
  const byId = useMemo(() => new Map((pokemon ?? []).map((p) => [p.id, p])), [pokemon]);

  const context = useMemo<AchievementContext | undefined>(
    () =>
      pokemon?.length
        ? { dex: all.filter((c) => byId.has(c.id)), list: pokemon, byId, encounters, savedTeams, admitted }
        : undefined,
    [pokemon, byId, all, encounters, savedTeams, admitted],
  );

  // Évalue les succès quand la progression change. On attend la liste des Pokémon : sans elle, les succès
  // d'espèces seraient évalués à tort comme non mérités puis annoncés plus tard comme « nouveaux ».
  useEffect(() => {
    if (!context) return;
    let alive = true;
    loadAchievements().then(({ syncAchievements, readUnlocks, writeUnlocks }) => {
      if (!alive) return;
      const result = syncAchievements(context, readUnlocks());
      if (result.changed) writeUnlocks(result.unlocks);
      setUnlocks(result.unlocks);
      const push = (t: Omit<Toast, 'key'>) => {
        const key = ++toastKey.current;
        setToasts((l) => [...l.slice(-2), { ...t, key }]);
        setTimeout(() => setToasts((l) => l.filter((x) => x.key !== key)), TOAST_MS);
      };
      if (result.retro > 0) {
        push({ icon: '🏆', title: `${result.retro} succès débloqué${result.retro > 1 ? 's' : ''}`, text: 'Grâce à vos captures passées.' });
      }
      if (result.fresh.length > 2) {
        push({ icon: '🏆', title: `${result.fresh.length} succès débloqués`, text: result.fresh.map((a) => a.title).join(', ') });
      } else {
        result.fresh.forEach((a) => push({ icon: a.icon, title: 'Succès débloqué', text: a.title }));
      }
    });
    return () => {
      alive = false;
    };
  }, [context]);

  const openAt = (t: 'dex' | 'achievements') => {
    setTab(t);
    setOpen(true);
  };

  return (
    <>
      <button type="button" className="caught-counter" title="Ouvrir le Pokédex des captures et les succès" onClick={() => openAt('dex')}>
        <span className="ball counter-ball" aria-hidden="true" />
        <span className="caught-label">Pokémon attrapés : </span>
        <strong key={total}>{total}</strong>
      </button>
      {open && (
        <Suspense fallback={null}>
          <CaptureDialog
            tab={tab}
            onTab={setTab}
            onClose={() => setOpen(false)}
            all={all}
            total={total}
            encounters={encounters}
            speciesTotal={pokemon?.length ?? 1025}
            byId={byId}
            context={context}
            unlocks={unlocks}
          />
        </Suspense>
      )}
      {toasts.length > 0 && (
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <button key={t.key} type="button" className="toast" onClick={() => openAt('achievements')}>
              <span className="toast-icon" aria-hidden="true">
                {t.icon}
              </span>
              <span>
                <strong>{t.title}</strong>
                <span className="small">{t.text}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
});
