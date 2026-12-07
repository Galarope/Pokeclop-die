import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { thumbUrl } from '../api/pokeapi';
import type { PokemonSummary } from '../domain/types';
import { ACHIEVEMENTS, isUnlocked, type Achievement, type AchievementContext, type Unlocks } from '../lib/achievements';
import { viewCaught, type CaughtPokemon, type DexSort } from '../lib/captures';
import { pad } from './Pokemon';

const formatDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : undefined);

export interface DialogProps {
  tab: 'dex' | 'achievements';
  onTab: (t: 'dex' | 'achievements') => void;
  onClose: () => void;
  all: CaughtPokemon[];
  total: number;
  encounters: number;
  speciesTotal: number;
  byId: Map<number, PokemonSummary>;
  context?: AchievementContext;
  unlocks: Unlocks;
}

export default function CaptureDialog({ tab, onTab, onClose, all, total, encounters, speciesTotal, byId, context, unlocks }: DialogProps) {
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
        </div>
        {tab === 'dex' ? (
          <CaughtList all={all} byId={byId} onNavigate={() => ref.current?.close()} />
        ) : (
          <AchievementList context={context} unlocks={unlocks} />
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
