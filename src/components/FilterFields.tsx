import { useState, type ReactNode } from 'react';

/**
 * Groupe de filtres repliable. Ouvert au départ s'il contient un filtre actif (lien partagé, retour arrière) ou si
 * `defaultOpen` ; la pastille indique combien de filtres y sont actifs, même replié.
 */
export function FilterSection({ title, active, defaultOpen = false, children }: { title: string; active: number; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen || active > 0);
  return (
    <details className="filter-section" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>{title}</span>
        {active > 0 && (
          <span className="filter-count" aria-label={`${active} filtre${active > 1 ? 's' : ''} actif${active > 1 ? 's' : ''}`}>
            {active}
          </span>
        )}
      </summary>
      <div className="filter-section-body">{children}</div>
    </details>
  );
}

/** Deux bornes « de … à … » sur une ligne, en champs numériques (clavier numérique sur mobile). */
export function RangeField({
  legend,
  min,
  max,
  onMin,
  onMax,
  bounds,
  placeholders = ['min', 'max'],
  hint,
  disabled,
}: {
  legend: string;
  min: string;
  max: string;
  onMin: (v: string) => void;
  onMax: (v: string) => void;
  bounds?: { min?: number; max?: number; step?: number };
  placeholders?: [string, string];
  hint?: string;
  disabled?: boolean;
}) {
  const common = { type: 'number', inputMode: 'numeric' as const, min: bounds?.min, max: bounds?.max, step: bounds?.step };
  return (
    <fieldset className="field-range" disabled={disabled}>
      <legend>{legend}</legend>
      <span className="range-label">de</span>
      <input {...common} aria-label={`${legend} : minimum`} value={min} placeholder={placeholders[0]} onChange={(e) => onMin(e.target.value)} />
      <span className="range-label">à</span>
      <input {...common} aria-label={`${legend} : maximum`} value={max} placeholder={placeholders[1]} onChange={(e) => onMax(e.target.value)} />
      {hint && <small className="muted">{hint}</small>}
    </fieldset>
  );
}
