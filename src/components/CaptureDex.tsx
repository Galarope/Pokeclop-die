import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { usePokemonList } from '../hooks/usePokemonList';
import type { AchievementContext, Unlocks } from '../lib/achievements';
import { parseCaughtDex, readDexSnapshot, readEncounters, totalCaught } from '../lib/captures';
import { subscribeProgress } from '../lib/progress';
import { currentTitle, KIND_LABELS, nextRank, takeUnannounced, useUnlockedIds, useUnseenRewards } from '../lib/rewards';
import { getSettings, useSettings } from '../lib/settings';
import type { DexTab } from './CaptureDialog';

// Fenêtre et succès chargés à la demande : rien de tout cela n'alourdit le premier chargement.
const CaptureDialog = lazy(() => import('./CaptureDialog'));
const loadAchievements = () => import('../lib/achievements');

const TEAMS_KEY = 'pokeclopedie:teams';
const ADMIT_KEY = 'pokeclopedie:mustebouee';
const TOAST_MS = 5000;
/** Une récompense reste affichée plus longtemps : c'est elle qu'il ne faut pas manquer. */
const REWARD_TOAST_MS = 9000;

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
  /** notification de récompense (mise en valeur, ouvre l'onglet Récompenses) */
  reward?: boolean;
}

/** Compteur de captures (en-tête), Pokédex des captures, succès et leurs notifications. */
export const CaptureCounter = memo(function CaptureCounter() {
  const snapshot = useSyncExternalStore(subscribeProgress, readProgressSnapshot, () => EMPTY_SNAPSHOT);
  const { data: pokemon } = usePokemonList();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<DexTab>('dex');
  const [unlocks, setUnlocks] = useState<Unlocks>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastKey = useRef(0);

  const [dexRaw, encounters, savedTeams, admitted] = JSON.parse(snapshot) as [string, number, number, boolean];
  const all = useMemo(() => parseCaughtDex(dexRaw), [dexRaw]);
  const total = totalCaught(all);
  const byId = useMemo(() => new Map((pokemon ?? []).map((p) => [p.id, p])), [pokemon]);
  const unlockedIds = useUnlockedIds();
  const unseen = useUnseenRewards(unlockedIds);
  const settings = useSettings();
  const title = currentTitle(settings.title, unlockedIds);
  const next = nextRank(unlockedIds);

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
        if (!getSettings().toasts) return;
        const key = ++toastKey.current;
        setToasts((l) => [...l.slice(-2), { ...t, key }]);
        setTimeout(() => setToasts((l) => l.filter((x) => x.key !== key)), t.reward ? REWARD_TOAST_MS : TOAST_MS);
      };
      if (result.retro > 0) {
        push({ icon: '🏆', title: `${result.retro} succès débloqué${result.retro > 1 ? 's' : ''}`, text: 'Grâce à vos captures passées.' });
      }
      if (result.fresh.length > 2) {
        push({ icon: '🏆', title: `${result.fresh.length} succès débloqués`, text: result.fresh.map((a) => a.title).join(', ') });
      } else {
        result.fresh.forEach((a) => push({ icon: a.icon, title: 'Succès débloqué', text: a.title }));
      }
      // Récompenses gagnées grâce à ces succès (ou jamais annoncées : première visite depuis leur ajout).
      const rewards = takeUnannounced(new Set(Object.keys(result.unlocks)));
      if (rewards.length === 1) {
        const [r] = rewards;
        push({ icon: r.icon, title: 'Nouvelle récompense !', text: `${KIND_LABELS[r.kind]} « ${r.label} » débloqué${r.kind === 'ball' ? 'e' : ''}. Cliquez pour l'équiper.`, reward: true });
      } else if (rewards.length > 1) {
        push({ icon: '🎁', title: `${rewards.length} nouvelles récompenses !`, text: rewards.map((r) => r.label).join(', '), reward: true });
      }
    });
    return () => {
      alive = false;
    };
  }, [context]);

  const openAt = (t: DexTab) => {
    setTab(t);
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        className="caught-counter"
        title={`${title.label} · ${total} Pokémon attrapé${total > 1 ? 's' : ''}${next ? ` · prochain rang : ${next.label}` : ''}. Ouvrir le Pokédex des captures, les succès et les récompenses`}
        onClick={() => openAt(unseen.length ? 'rewards' : 'dex')}
      >
        <span className="ball counter-ball" aria-hidden="true" />
        <span className="trainer-title">{title.label}</span>
        <span className="caught-label">Pokémon attrapés : </span>
        <strong key={total}>{total}</strong>
        {unseen.length > 0 && (
          <span className="reward-dot" title="Nouvelle récompense">
            <span className="sr-only">, {unseen.length} nouvelle{unseen.length > 1 ? 's' : ''} récompense{unseen.length > 1 ? 's' : ''}</span>
          </span>
        )}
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
            unlockedIds={unlockedIds}
            unseen={unseen}
          />
        </Suspense>
      )}
      {/* Hors de l'en-tête : son backdrop-filter ferait de lui le repère du position: fixed, et la notification sortirait par le haut. */}
      {toasts.length > 0 &&
        createPortal(
          <div className="toasts" role="status" aria-live="polite">
            {toasts.map((t) => (
              <button key={t.key} type="button" className={t.reward ? 'toast toast-reward' : 'toast'} onClick={() => openAt(t.reward ? 'rewards' : 'achievements')}>
                <span className="toast-icon" aria-hidden="true">
                  {t.icon}
                </span>
                <span>
                  <strong>{t.title}</strong>
                  <span className="small">{t.text}</span>
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
});
