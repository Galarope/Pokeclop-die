import { useState } from 'react';
import { STAT_KEYS, type PokemonSummary, type StatKey } from '../domain/types';

/** Libellés courts autour du radar (les libellés complets sont dans le tableau et l'infobulle). */
const AXIS_LABELS: Record<StatKey, string> = {
  hp: 'PV',
  attack: 'Attaque',
  defense: 'Défense',
  'special-attack': 'Att. spé.',
  'special-defense': 'Déf. spé.',
  speed: 'Vitesse',
};
const FULL_LABELS: Record<StatKey, string> = {
  hp: 'PV',
  attack: 'Attaque',
  defense: 'Défense',
  'special-attack': 'Attaque spéciale',
  'special-defense': 'Défense spéciale',
  speed: 'Vitesse',
};

const W = 400;
const H = 350;
const CX = W / 2;
const CY = H / 2 + 4;
const R = 125;
const STEP = 50;

/** Angle de l'axe i : PV en haut, puis sens horaire. */
const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / STAT_KEYS.length;
const point = (i: number, r: number): [number, number] => [CX + r * Math.cos(angle(i)), CY + r * Math.sin(angle(i))];
const total = (p: PokemonSummary) => STAT_KEYS.reduce((s, k) => s + (p.stats[k] ?? 0), 0);
const nameOf = (p: PokemonSummary) => p.nameFr ?? p.nameEn ?? p.slug;

/**
 * Radar des 6 stats de base, une échelle commune (graduée tous les 50) pour les deux Pokémon.
 * Identité jamais portée par la couleur seule : légende, contour pointillé pour le second, infobulle nommée et tableau.
 */
export function StatRadar({ pokemon }: { pokemon: (PokemonSummary | undefined)[] }) {
  const [active, setActive] = useState<number>();
  const series = pokemon.flatMap((p, slot) => (p ? [{ p, slot }] : []));
  if (!series.length) return null;

  const highest = Math.max(...series.flatMap(({ p }) => STAT_KEYS.map((k) => p.stats[k] ?? 0)));
  const max = Math.max(150, Math.ceil(highest / STEP) * STEP);
  const rings = Array.from({ length: max / STEP }, (_, i) => (i + 1) * STEP);
  const scale = (v: number) => (v / max) * R;

  const summary = series.map(({ p }) => `${nameOf(p)} : ${STAT_KEYS.map((k) => `${FULL_LABELS[k]} ${p.stats[k] ?? '—'}`).join(', ')}`).join(' ; ');
  const tipAt = active === undefined ? undefined : point(active, R + 10);

  return (
    <figure className="stat-radar">
      <figcaption>
        <ul className="radar-legend">
          {series.map(({ p, slot }) => (
            <li key={slot}>
              <svg width="28" height="10" aria-hidden="true">
                <line x1="1" y1="5" x2="27" y2="5" className={`radar-line s${slot + 1}`} />
              </svg>
              <strong>{nameOf(p)}</strong>
              <span className="muted small">total {total(p)}</span>
            </li>
          ))}
        </ul>
      </figcaption>
      <div className="radar-plot" onMouseLeave={() => setActive(undefined)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Radar des statistiques de base. ${summary}`}>
          {/* Grille récessive : anneaux hexagonaux tous les 50 points et axes. */}
          {rings.map((v) => (
            <polygon key={v} className="radar-ring" points={STAT_KEYS.map((_, i) => point(i, scale(v)).join(',')).join(' ')} />
          ))}
          {STAT_KEYS.map((k, i) => {
            const [x, y] = point(i, R);
            return <line key={k} className={`radar-axis${active === i ? ' active' : ''}`} x1={CX} y1={CY} x2={x} y2={y} />;
          })}
          {rings.map((v) => (
            <text key={v} className="radar-tick" x={CX + 6} y={CY - scale(v) + 3}>
              {v}
            </text>
          ))}
          {STAT_KEYS.map((k, i) => {
            const [x, y] = point(i, R + 22);
            const anchor = Math.abs(x - CX) < 1 ? 'middle' : x > CX ? 'start' : 'end';
            return (
              <text key={k} className={`radar-label${active === i ? ' active' : ''}`} x={x} y={y + 4} textAnchor={anchor}>
                {AXIS_LABELS[k]}
              </text>
            );
          })}

          {series.map(({ p, slot }) => (
            <polygon
              key={slot}
              className={`radar-area s${slot + 1}`}
              points={STAT_KEYS.map((k, i) => point(i, scale(p.stats[k] ?? 0)).join(',')).join(' ')}
            />
          ))}
          {series.map(({ p, slot }) =>
            STAT_KEYS.map((k, i) => {
              const [x, y] = point(i, scale(p.stats[k] ?? 0));
              return <circle key={`${slot}-${k}`} className={`radar-dot s${slot + 1}${active === i ? ' active' : ''}`} cx={x} cy={y} r={active === i ? 5 : 4} />;
            }),
          )}

          {/* Zones de survol : un secteur par stat, bien plus grand que les points. */}
          {STAT_KEYS.map((k, i) => {
            const a = point(i - 0.5, R + 40);
            const b = point(i + 0.5, R + 40);
            const values = series.map(({ p }) => `${nameOf(p)} ${p.stats[k] ?? '—'}`).join(', ');
            return (
              <polygon
                key={k}
                className="radar-hit"
                points={`${CX},${CY} ${a.join(',')} ${b.join(',')}`}
                tabIndex={0}
                aria-label={`${FULL_LABELS[k]} : ${values}`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(undefined)}
              />
            );
          })}
        </svg>
        {active !== undefined && tipAt && (
          <div
            className="radar-tip"
            role="presentation"
            style={{ left: `${(tipAt[0] / W) * 100}%`, top: `${(tipAt[1] / H) * 100}%`, translate: `${tipAt[0] > CX + 1 ? '8px' : tipAt[0] < CX - 1 ? 'calc(-100% - 8px)' : '-50%'} ${tipAt[1] < CY ? 'calc(-100% - 6px)' : '6px'}` }}
          >
            <strong>{FULL_LABELS[STAT_KEYS[active]]}</strong>
            {series.map(({ p, slot }) => (
              <span key={slot}>
                <svg width="16" height="8" aria-hidden="true">
                  <line x1="1" y1="4" x2="15" y2="4" className={`radar-line s${slot + 1}`} />
                </svg>
                {nameOf(p)} <b>{p.stats[STAT_KEYS[active]] ?? '—'}</b>
              </span>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
