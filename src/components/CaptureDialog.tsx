import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { thumbUrl } from '../api/pokeapi';
import type { PokemonSummary } from '../domain/types';
import { ACHIEVEMENTS, isUnlocked, type Achievement, type AchievementContext, type Unlocks } from '../lib/achievements';
import { viewCaught, type CaughtPokemon, type DexSort } from '../lib/captures';
import { pad } from './Pokemon';
import { ThemeGrid } from './Settings';
import {
  BALLS,
  currentBall,
  currentTitle,
  isRewardUnlocked,
  markRewardsSeen,
  nextRank,
  REWARDS,
  requirementText,
  TITLES,
  type Reward,
} from '../lib/rewards';
import { updateSettings, useSettings } from '../lib/settings';

export type DexTab = 'dex' | 'achievements' | 'rewards';

const formatDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : undefined);

export interface DialogProps {
  tab: DexTab;
  onTab: (t: DexTab) => void;
  onClose: () => void;
  all: CaughtPokemon[];
  total: number;
  encounters: number;
  speciesTotal: number;
  byId: Map<number, PokemonSummary>;
  context?: AchievementContext;
  unlocks: Unlocks;
  /** succès débloqués (identifiants), d'où se déduisent les récompenses */
  unlockedIds: Set<string>;
  /** récompenses débloquées pas encore vues */
  unseen: Reward[];
}

export default function CaptureDialog({ tab, onTab, onClose, all, total, encounters, speciesTotal, byId, context, unlocks, unlockedIds, unseen }: DialogProps) {
  const unlockedCount = ACHIEVEMENTS.filter((a) => unlocks[a.id]).length;
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  const known = all.filter((c) => byId.size === 0 || byId.has(c.id)).length;

  return (
    <dialog ref={ref} className="modal caught-dex" aria-labelledby="caught-dex-title" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="caught-dex-body">
        <header className="caught-dex-head">
          <div>
            <h2 id="caught-dex-title">Pokédex des captures</h2>
            <p className="muted small">
              {known} espèce{known === 1 ? '' : 's'} sur {speciesTotal} · {total} capture{total === 1 ? '' : 's'} · {encounters} rencontre{encounters === 1 ? '' : 's'}
            </p>
          </div>
          <button type="button" className="btn" aria-label="Fermer le Pokédex des captures" onClick={() => ref.current?.close()}>
            ✕
          </button>
        </header>
        <div className="dex-tabs" role="tablist" aria-label="Sections">
          <button type="button" role="tab" aria-selected={tab === 'dex'} onClick={() => onTab('dex')}>
            Captures
          </button>
          <button type="button" role="tab" aria-selected={tab === 'achievements'} onClick={() => onTab('achievements')}>
            Succès {unlockedCount}/{ACHIEVEMENTS.length}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'rewards'} onClick={() => onTab('rewards')}>
            Récompenses
            {unseen.length > 0 && <span className="reward-dot tab-dot" aria-label={`${unseen.length} nouvelle${unseen.length > 1 ? 's' : ''}`} />}
          </button>
        </div>
        {tab === 'dex' ? (
          <CaughtList all={all} byId={byId} onNavigate={() => ref.current?.close()} />
        ) : tab === 'achievements' ? (
          <AchievementList context={context} unlocks={unlocks} />
        ) : (
          <RewardsPanel unlocked={unlockedIds} unseen={unseen} />
        )}
      </div>
    </dialog>
  );
}

function CaughtList({ all, byId, onNavigate }: { all: DialogProps['all']; byId: DialogProps['byId']; onNavigate: () => void }) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<DexSort>('date');
  const [shinyOnly, setShinyOnly] = useState(false);
  const caught = useMemo(() => viewCaught(all, sort, shinyOnly), [all, sort, shinyOnly]);
  return (
    <>
      <div className="caught-dex-filters">
        <label className="field">
          <span>Trier par</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as DexSort)}>
            <option value="date">Date de capture (récentes d’abord)</option>
            <option value="number">Numéro de Pokédex</option>
            <option value="count">Nombre d’exemplaires</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={shinyOnly} onChange={(e) => setShinyOnly(e.target.checked)} /> ✨ Shinies uniquement
        </label>
      </div>
      {caught.length ? (
        <ul className="caught-dex-list">
          {caught.map((entry) => {
            const p = byId.get(entry.id);
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className="caught-entry"
                  onClick={() => {
                    onNavigate();
                    navigate(`/?p=${entry.id}`);
                  }}
                >
                  <img src={p?.imageUrl ?? thumbUrl(entry.id)} alt="" width={72} height={72} loading="lazy" />
                  <span className="caught-entry-text">
                    <strong>{p?.nameFr ?? p?.nameEn ?? `Pokémon ${pad(entry.id)}`}</strong>
                    <span className="muted small">
                      {pad(entry.id)} · ×{entry.count}
                    </span>
                    {entry.shinyCount > 0 && (
                      <span className="caught-shiny">
                        ✨ {entry.shinyCount} shiny{entry.shinyCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted caught-dex-empty">
          {all.length ? 'Aucun shiny capturé pour l’instant.' : 'Aucun Pokémon capturé pour l’instant. Gardez l’œil ouvert pendant votre visite !'}
        </p>
      )}
    </>
  );
}

function AchievementList({ context, unlocks }: { context?: AchievementContext; unlocks: Unlocks }) {
  if (!context) return <p className="muted caught-dex-empty">Chargement du Pokédex…</p>;
  const groups = [...new Set(ACHIEVEMENTS.map((a) => a.group))];
  return (
    <div className="achievements">
      {groups.map((g) => (
        <section key={g}>
          <h3>{g}</h3>
          <ul>
            {ACHIEVEMENTS.filter((a) => a.group === g).map((a) => (
              <AchievementCard key={a.id} a={a} context={context} unlock={unlocks[a.id]} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function AchievementCard({ a, context, unlock }: { a: Achievement; context: AchievementContext; unlock?: Unlocks[string] }) {
  const done = Boolean(unlock) || isUnlocked(a, context);
  const [value, goal] = a.progress(context);
  const shown = Math.min(value, goal);
  const date = formatDate(unlock?.at);
  return (
    <li className={`achievement${done ? ' done' : ''}`}>
      <span className="achievement-icon" aria-hidden="true">
        {a.icon}
      </span>
      <span className="achievement-text">
        <strong>{a.title}</strong>
        <span className="small muted">{a.description}</span>
        {done ? (
          <span className="small achievement-date">
            {date ? `Débloqué le ${date}` : 'Débloqué'}
            {unlock?.retro ? ' · rétroactif' : ''}
          </span>
        ) : (
          goal > 1 && (
            <span className="achievement-progress">
              <progress max={goal} value={shown} aria-label={`${shown} sur ${goal}`} />
              <span className="small muted">
                {shown}/{goal}
              </span>
            </span>
          )
        )}
      </span>
    </li>
  );
}

/** Onglet Récompenses : titre de dresseur, Pokéball de l'en-tête et thèmes, débloqués par les succès. */
function RewardsPanel({ unlocked, unseen }: { unlocked: Set<string>; unseen: Reward[] }) {
  const settings = useSettings();
  // Les nouveautés gardent leur badge « Nouveau » le temps de la visite, mais ne sont plus signalées ensuite.
  const [fresh] = useState(() => new Set(unseen.map((r) => r.id)));
  useEffect(() => markRewardsSeen(unlocked), [unlocked]);

  const title = currentTitle(settings.title, unlocked);
  const ball = currentBall(settings.ball, unlocked);
  const next = nextRank(unlocked);
  const won = REWARDS.filter((r) => isRewardUnlocked(r, unlocked)).length;

  return (
    <div className="rewards">
      <div className="rewards-summary">
        <span className="ball ball-preview rewards-ball" data-tier={ball.value} aria-hidden="true" />
        <div>
          <strong className="rewards-title">{title.label}</strong>
          <p className="small muted">
            {unlocked.size} succès · {won}/{REWARDS.length} récompenses
            {next && ` · prochain rang : ${next.label} (${requirementText(next, unlocked)})`}
          </p>
        </div>
      </div>

      <RewardSection
        title="Titre de dresseur"
        hint="Affiché dans l'en-tête, à côté du compteur. En automatique : le plus haut rang atteint."
        list={TITLES}
        choice={settings.title}
        current={title.value}
        unlocked={unlocked}
        fresh={fresh}
        onChoose={(value) => updateSettings({ title: value })}
      />
      <RewardSection
        title="Pokéball"
        hint="Celle du logo et du compteur. En automatique : la meilleure débloquée."
        list={BALLS}
        choice={settings.ball}
        current={ball.value}
        unlocked={unlocked}
        fresh={fresh}
        onChoose={(value) => updateSettings({ ball: value })}
        preview={(r) => <span className="ball ball-preview" data-tier={r.value} aria-hidden="true" />}
      />
      <section className="rewards-section">
        <h3>Thèmes</h3>
        <p className="small muted">Aussi dans les paramètres ⚙️.</p>
        <ThemeGrid />
      </section>
    </div>
  );
}

function RewardSection({
  title,
  hint,
  list,
  choice,
  current,
  unlocked,
  fresh,
  onChoose,
  preview,
}: {
  title: string;
  hint: string;
  list: Reward[];
  choice: string;
  /** récompense en place (le choix, ou celle retenue en automatique) */
  current: string;
  unlocked: Set<string>;
  fresh: Set<string>;
  onChoose: (value: string) => void;
  preview?: (r: Reward) => React.ReactNode;
}) {
  return (
    <section className="rewards-section">
      <div className="rewards-section-head">
        <h3>{title}</h3>
        <button type="button" className="btn small-btn" aria-pressed={choice === 'auto'} onClick={() => onChoose('auto')}>
          {choice === 'auto' ? '✓ Automatique' : 'Automatique'}
        </button>
      </div>
      <p className="small muted">{hint}</p>
      <ul className="reward-list">
        {list.map((r) => {
          const open = isRewardUnlocked(r, unlocked);
          const chosen = current === r.value;
          return (
            <li key={r.id}>
              <button type="button" className={`reward${open ? ' open' : ''}`} aria-pressed={chosen} disabled={!open} onClick={() => onChoose(r.value)}>
                <span className="reward-icon" aria-hidden="true">
                  {preview ? preview(r) : r.icon}
                </span>
                <span className="reward-text">
                  <strong>
                    {r.label}
                    {open && fresh.has(r.id) && <span className="reward-new">Nouveau</span>}
                  </strong>
                  <span className="small muted">
                    {open ? (chosen ? (choice === 'auto' ? 'Équipé (automatique)' : 'Équipé') : 'Débloqué · cliquer pour équiper') : <>🔒 {requirementText(r, unlocked)}</>}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
