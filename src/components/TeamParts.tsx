import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TYPES, TYPE_FR } from '../data/typeChart';
import type { PokemonSummary } from '../domain/types';
import { abilityAt, speciesIdOf } from '../lib/forms';
import { defenseMultiplier } from '../lib/teamAnalysis';
import { shareTeamLink, teamShareUrl } from '../lib/teamLink';
import { TypeBadge, pad, typeVars } from './Pokemon';

/** Cartes des membres d'une équipe ; le verrou n'est proposé que dans le générateur. */
export function TeamCards({
  team,
  abilities = [],
  label,
  locked,
  onToggleLock,
}: {
  team: PokemonSummary[];
  /** talent choisi pour chaque membre (indice ; le premier si absent) */
  abilities?: (number | undefined)[];
  label: string;
  locked?: number[];
  onToggleLock?: (id: number) => void;
}) {
  return (
    <ul className="grid team-grid" aria-label={label}>
      {team.map((p, i) => {
        const ability = abilityAt(p, abilities[i]);
        return (
        <li key={`${p.id}-${i}`} className="tile team-card typed" style={typeVars(p.types)}>
          <span className="muted num">{pad(speciesIdOf(p))}</span>
          <img src={p.imageUrl} alt="" width={120} height={120} />
          <strong>
            <Link to={`/?p=${speciesIdOf(p)}`}>{p.nameFr ?? p.nameEn ?? p.slug}</Link>
          </strong>
          <span className="badges">
            {p.types.map((t) => (
              <TypeBadge key={t.slug} type={t} />
            ))}
          </span>
          {ability && <span className="small">Talent : {ability.nameFr ?? ability.slug}</span>}
          <span className="muted small">Génération {p.generation}</span>
          {onToggleLock && (
            <button type="button" className="btn small-btn" aria-pressed={locked?.includes(p.id)} onClick={() => onToggleLock(p.id)}>
              {locked?.includes(p.id) ? '🔒 Verrouillé' : '🔓 Verrouiller'}
            </button>
          )}
        </li>
        );
      })}
    </ul>
  );
}

/** Copie le lien de l'équipe (ou ouvre le partage du système) ; en dernier recours, affiche le lien à copier à la main. */
export function ShareTeamButton({ ids, abilities, name, className = 'btn' }: { ids: number[]; abilities?: (number | undefined)[]; name?: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const url = teamShareUrl(ids, name, abilities);
  useEffect(() => {
    if (state !== 'copied') return;
    const t = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!ids.length}
        title="Copier un lien vers cette équipe"
        onClick={async () => setState((await shareTeamLink(url, name || 'Équipe Pokéclopédie')) ? 'copied' : 'manual')}
      >
        {state === 'copied' ? '✔ Lien copié' : '🔗 Partager'}
      </button>
      {state === 'manual' && (
        <input className="share-url" readOnly value={url} aria-label="Lien de l’équipe à copier" onFocus={(e) => e.currentTarget.select()} autoFocus />
      )}
    </>
  );
}

const loadTeamImage = () => import('../lib/teamImage');

/** Copie d'images dans le presse-papiers (Chrome, Edge, Safari, Firefox récents). */
const canCopyImage = () => typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.write);

type ImageState = 'idle' | 'busy' | 'copied' | 'downloaded' | 'copy-failed' | 'error';

const IMAGE_LABELS: Record<ImageState, string> = {
  idle: '🖼 Image',
  busy: '⏳ Image…',
  copied: '✔ Image copiée',
  downloaded: '✔ Téléchargée',
  'copy-failed': '⚠ Copie refusée',
  error: '⚠ Réessayer',
};

/** Équipe en image PNG : menu « Copier » / « Télécharger » (module de dessin chargé au premier usage). */
export function TeamImageButton({ team, name, className = 'btn' }: { team: PokemonSummary[]; name?: string; className?: string }) {
  const [state, setState] = useState<ImageState>('idle');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const copyable = canCopyImage();

  useEffect(() => {
    if (state === 'idle' || state === 'busy') return;
    const t = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(t);
  }, [state]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const download = async () => {
    setOpen(false);
    setState('busy');
    try {
      const { downloadTeamImage } = await loadTeamImage();
      await downloadTeamImage(team, name);
      setState('downloaded');
    } catch {
      setState('error');
    }
  };

  const copy = async () => {
    setOpen(false);
    setState('busy');
    try {
      // Safari exige que l'écriture démarre pendant le clic : on lui passe donc la promesse de l'image, pas l'image.
      const png = loadTeamImage().then(({ renderTeamImage }) => renderTeamImage(team, name));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      setState('copied');
    } catch {
      setState('copy-failed');
    }
  };

  return (
    <span className="image-menu" ref={rootRef} onKeyDown={(e) => e.key === 'Escape' && open && (setOpen(false), triggerRef.current?.focus())}>
      <button
        ref={triggerRef}
        type="button"
        className={className}
        disabled={!team.length || state === 'busy'}
        aria-haspopup="menu"
        aria-expanded={open}
        title={state === 'copy-failed' ? 'Le navigateur a refusé la copie : utilisez « Télécharger ».' : 'Copier ou télécharger l’équipe en image'}
        onPointerEnter={() => void loadTeamImage()}
        onClick={() => (copyable ? setOpen((o) => !o) : download())}
      >
        {IMAGE_LABELS[state]}
        {copyable && state === 'idle' && <span aria-hidden="true"> ▾</span>}
      </button>
      {open && (
        <span className="image-menu-list" role="menu">
          <button type="button" role="menuitem" autoFocus onClick={copy}>
            📋 Copier l’image
          </button>
          <button type="button" role="menuitem" onClick={download}>
            ⬇ Télécharger
          </button>
        </span>
      )}
    </span>
  );
}

/**
 * Pour chaque type d'attaque : combien de membres le craignent (plus de ×1) et combien y résistent (moins de ×1, immunités comprises),
 * talents défensifs compris (Lévitation, Absorb Eau…).
 */
export function TeamWeaknesses({ team, abilities = [] }: { team: PokemonSummary[]; abilities?: (number | undefined)[] }) {
  const rows = TYPES.map((atk) => {
    let weak = 0;
    let resist = 0;
    let immune = 0;
    team.forEach((p, i) => {
      const m = defenseMultiplier(atk, p, abilities[i]);
      if (m > 1) weak++;
      else if (m < 1) resist++;
      if (m === 0) immune++;
    });
    return { atk, weak, resist, immune };
  });
  return (
    <div className="team-weak">
      <h3>Faiblesses de l’équipe</h3>
      <p className="muted small">Types et talents des membres (ex. Lévitation : immunité au Sol).</p>
      <ul className="chips">
        {rows.map((r) => (
          <li
            key={r.atk}
            className={r.weak > r.resist ? 'danger' : undefined}
            title={`${r.weak} faible(s), ${r.resist} résistant(s)${r.immune ? ` dont ${r.immune} immunisé(s)` : ''}`}
          >
            <span className={`type type-${r.atk}`}>{TYPE_FR[r.atk]}</span> ⚠ {r.weak} · 🛡 {r.resist}
          </li>
        ))}
      </ul>
    </div>
  );
}
