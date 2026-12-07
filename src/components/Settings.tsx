import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { isRewardUnlocked, requirementText, themeReward, useUnlockedIds } from '../lib/rewards';
import { DEFAULT_SETTINGS, THEMES, updateSettings, updateSettingsSmoothly, useSettings, type Settings as Prefs } from '../lib/settings';

/** Bouton ⚙️ de l'en-tête et fenêtre des paramètres. */
export function SettingsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="settings-btn" aria-haspopup="dialog" aria-label="Paramètres" title="Paramètres" onClick={() => setOpen(true)}>
        <span aria-hidden="true">⚙️</span>
      </button>
      {open && <SettingsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

const withTransition = updateSettingsSmoothly;

/** Choix du thème : les thèmes à débloquer restent visibles, avec leur condition. Aussi utilisé dans l'onglet Récompenses. */
export function ThemeGrid() {
  const { theme } = useSettings();
  const unlocked = useUnlockedIds();
  return (
    <ul className="theme-grid" aria-label="Thèmes">
      {THEMES.map((t) => {
        const reward = themeReward(t.id);
        const open = !reward || isRewardUnlocked(reward, unlocked);
        return (
          <li key={t.id}>
            <button
              type="button"
              aria-pressed={theme === t.id}
              disabled={!open}
              title={open ? `Thème ${t.label}` : `À débloquer : ${reward ? requirementText(reward, unlocked) : ''}`}
              onClick={() => theme !== t.id && withTransition({ theme: t.id })}
            >
              <span className={`theme-swatch theme-swatch-${t.id}`} aria-hidden="true" />
              <span className="theme-name">{t.label}</span>
              {!open && reward && (
                <span className="theme-lock small">
                  <span aria-hidden="true">🔒 </span>
                  {requirementText(reward, unlocked)}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

interface Option<T> {
  value: T;
  label: ReactNode;
}

function Segmented<T extends string>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: Option<T>[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="setting">
      <div className="setting-text">
        <span id={id} className="setting-label">{label}</span>
        {hint && <span className="small muted">{hint}</span>}
      </div>
      <div className="segmented" role="radiogroup" aria-labelledby={id}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => value !== o.value && onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="setting">
      <span className="setting-text">
        <span className="setting-label">{label}</span>
        {hint && <span className="small muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const s = useSettings();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  const isDefault = (Object.keys(DEFAULT_SETTINGS) as (keyof Prefs)[]).every((k) => s[k] === DEFAULT_SETTINGS[k]);

  return (
    <dialog ref={ref} className="modal settings" aria-labelledby="settings-title" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="settings-body">
        <header className="caught-dex-head">
          <h2 id="settings-title">Paramètres</h2>
          <button type="button" className="btn modal-close" aria-label="Fermer les paramètres" onClick={() => ref.current?.close()}>
            ✕
          </button>
        </header>

        <section aria-labelledby="settings-look">
          <h3 id="settings-look">Apparence</h3>
          <div className="setting setting-block">
            <div className="setting-text">
              <span className="setting-label">Thème</span>
              <span className="small muted">D'autres thèmes se débloquent avec les succès (onglet Récompenses du compteur de captures).</span>
            </div>
            <ThemeGrid />
          </div>
          <Segmented
            label="Mode"
            hint="« Auto » suit le réglage de l'appareil."
            value={s.scheme}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'light', label: '☀️ Clair' },
              { value: 'dark', label: '🌙 Sombre' },
            ]}
            onChange={(scheme) => withTransition({ scheme })}
          />
          <Segmented
            label="Taille du texte"
            value={s.textSize}
            options={[
              { value: 'normal', label: 'Normale' },
              { value: 'large', label: 'Grande' },
            ]}
            onChange={(textSize) => updateSettings({ textSize })}
          />
        </section>

        <section aria-labelledby="settings-comfort">
          <h3 id="settings-comfort">Confort</h3>
          <Toggle
            label="Réduire les animations"
            hint="Coupe les mouvements, l'inclinaison des cartes et le fond animé. Toujours actif si l'appareil le demande."
            checked={s.motion === 'reduce'}
            onChange={(on) => updateSettings({ motion: on ? 'reduce' : 'auto' })}
          />
          <Toggle
            label="Pokémon sauvages"
            hint="Des Pokémon apparaissent sur les pages et peuvent être capturés."
            checked={s.wild}
            onChange={(wild) => updateSettings({ wild })}
          />
          <Toggle label="Notifications" hint="Petit message en bas de l'écran quand un succès ou une récompense est débloqué." checked={s.toasts} onChange={(toasts) => updateSettings({ toasts })} />
        </section>

        <footer className="settings-foot">
          <p className="small muted">Le curseur se choisit depuis son bouton, dans l'en-tête. Ces réglages sont propres à cet appareil.</p>
          <button type="button" className="btn" disabled={isDefault} onClick={() => withTransition(DEFAULT_SETTINGS)}>
            Réinitialiser
          </button>
        </footer>
      </div>
    </dialog>
  );
}
