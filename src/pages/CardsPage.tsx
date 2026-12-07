import { useEffect, useMemo, useState } from 'react';
import { CardModal, CardTile } from '../components/Cards';
import { SelectField, TextField } from '../components/Fields';
import { FilterSection, RangeField } from '../components/FilterFields';
import { Empty, ErrorBox, Loading } from '../components/Status';
import type { CardBrief } from '../domain/types';
import { useAsync } from '../hooks/useAsync';
import { usePokemonList } from '../hooks/usePokemonList';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { useUrlState } from '../hooks/useUrlState';
import { NO_MATCH, parseTypeList, releaseYear, resolveSetFilter, serieLabel, serieYears, setIdsReleasedBetween } from '../lib/cardFilters';
import { MAX_DEX_NUMBER, tcgdex } from '../sources/tcgdex';
import { RARITY_LEVELS, raritiesStrictlyBetween } from '../sources/tcgdexRarities';
import { LANGUAGE_LABELS } from '../sources/types';
import { cardSources } from '../sources';
import { sortCards } from '../lib/cardSort';
import { mapLimit, normalize } from '../lib/utils';

const languageOptions = () =>
  [...new Set(cardSources.flatMap((s) => [...s.languages]))].map((l) => ({ value: l, label: LANGUAGE_LABELS[l] ?? l }));

/**
 * Bornes de rareté strictes : « supérieure à Rare » exclut Rare. Rien n'est supérieur au dernier niveau ni inférieur
 * au premier, d'où les options retirées.
 */
const rarityAboveOptions = RARITY_LEVELS.slice(0, -1).map((label, i) => ({ value: String(i + 1), label }));
const rarityBelowOptions = RARITY_LEVELS.slice(1).map((label, i) => ({ value: String(i + 2), label }));
const CURRENT_YEAR = new Date().getFullYear();
/** Premières cartes affichées, puis par tranches à l'approche du bas de la liste. */
const FIRST_CARDS = 48;

const KEYS = [
  'lang', 'dex', 'dexMin', 'dexMax', 'serie', 'set', 'from', 'to', 'rarity', 'rarityGt', 'rarityLt', 'rarityMin', 'rarityMax', 'type', 'notType', 'stage', 'hpMin', 'hpMax', 'illustrator', 'sort',
] as const;

function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

const toNumber = (s: string) => (s !== '' && Number.isFinite(Number(s)) ? Number(s) : undefined);

export function CardsPage() {
  const { values, set } = useUrlState(KEYS);
  const lang = values.lang || 'fr';
  const { data: pokemon } = usePokemonList();
  const [selected, setSelected] = useState<CardBrief | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const dexPokemon = pokemon?.find((p) => String(p.id) === values.dex);
  const [pokemonText, setPokemonText] = useState('');
  useEffect(() => {
    if (dexPokemon) setPokemonText(dexPokemon.nameFr ?? dexPokemon.nameEn ?? '');
    else if (!values.dex) setPokemonText('');
  }, [dexPokemon, values.dex]);

  const onPokemonText = (text: string) => {
    setPokemonText(text);
    const t = normalize(text);
    const n = /^#?0*(d{1,4})$/.exec(t)?.[1];
    const match = t && pokemon?.find((p) => (n ? String(p.id) === n : normalize(p.nameFr ?? '') === t || normalize(p.nameEn ?? '') === t));
    if (match) set({ dex: match.id });
    else if (!text) set({ dex: '' });
  };

  const sets = useAsync(() => tcgdex.listSets(lang), [lang]);
  const rarities = useAsync(() => tcgdex.listRarities(lang), [lang]);
  const types = useAsync(() => tcgdex.listTypes(lang), [lang]);
  const stages = useAsync(() => (tcgdex.listStages ? tcgdex.listStages(lang) : Promise.resolve([])), [lang]);
  const series = useAsync(() => (tcgdex.listSeries ? tcgdex.listSeries(lang) : Promise.resolve([])), [lang]);
  const serieSets = useAsync(
    () => (values.serie && tcgdex.getSerieSetIds ? tcgdex.getSerieSetIds(lang, values.serie) : Promise.resolve(undefined)),
    [lang, values.serie],
  );
  const serieLoading = !!values.serie && serieSets.data === undefined && !serieSets.error;
  const releases = useAsync(() => (tcgdex.listSetReleases ? tcgdex.listSetReleases(lang) : Promise.resolve([])), [lang]);
  const illustrators = useAsync(() => (tcgdex.listIllustrators ? tcgdex.listIllustrators(lang) : Promise.resolve([])), [lang]);
  const releaseDates = useMemo(() => new Map((releases.data ?? []).map((r) => [r.id, r.releaseDate])), [releases.data]);
  // Types : `type` liste les types inclus (l'un ou l'autre), `notType` les types exclus ; un ancien lien n'a qu'un type inclus.
  const includedTypes = parseTypeList(values.type);
  const excludedTypes = parseTypeList(values.notType).filter((t) => !includedTypes.includes(t));

  // Les champs texte/numériques sont retardés pour ne pas lancer une requête à chaque frappe.
  const illustrator = useDebounced(values.illustrator.trim());
  const hpMin = useDebounced(values.hpMin);
  const hpMax = useDebounced(values.hpMax);
  const dexMin = useDebounced(values.dexMin);
  const dexMax = useDebounced(values.dexMax);
  // Les anciennes URL contiennent une date ISO complète : conserver leur année.
  const fromInput = values.from.includes('-') ? values.from.slice(0, 4) : values.from;
  const toInput = values.to.includes('-') ? values.to.slice(0, 4) : values.to;
  const from = useDebounced(fromInput);
  const to = useDebounced(toInput);
  const invalidYear = [fromInput, toInput].some((year) => year !== '' && !/^\d{4}$/.test(year));
  const rarityGt = rarityAboveOptions.some((o) => o.value === values.rarityGt) ? Number(values.rarityGt) : 0;
  const rarityLt = rarityBelowOptions.some((o) => o.value === values.rarityLt) ? Number(values.rarityLt) : 0;
  // Anciens liens : « X ou plus » (rarityMin) devient « supérieure au niveau d'en dessous », et inversement.
  useEffect(() => {
    if (!values.rarityMin && !values.rarityMax) return;
    const min = Number(values.rarityMin) || 0;
    const max = Number(values.rarityMax) || 0;
    set({
      rarityMin: '',
      rarityMax: '',
      ...(min > 1 ? { rarityGt: String(min - 1) } : {}),
      ...(max && max < RARITY_LEVELS.length ? { rarityLt: String(max + 1) } : {}),
    });
  }, [values.rarityMin, values.rarityMax, set]);
  const hasDexRange = !values.dex && !!(dexMin || dexMax);
  // Exclure des types ne suffit pas à lui seul : cela chargerait presque toutes les cartes de la langue.
  const hasFilter = !!(
    values.dex || hasDexRange || values.serie || values.set || fromInput || toInput || values.rarity || rarityGt || rarityLt || values.type || values.stage || illustrator || hpMin || hpMax
  );
  // Sans ces listes, les filtres par année ou niveau de rareté seraient ignorés en silence.
  // `loading` compte aussi : au changement de langue, `data` garde un temps la liste de l'autre langue.
  const neededLists = [...(fromInput || toInput ? [releases] : []), ...(rarityGt || rarityLt ? [rarities] : [])];
  const listError = neededLists.find((l) => l.error);
  const waiting = serieLoading || from !== fromInput || to !== toInput || neededLists.some((l) => l.loading || !l.data);
  // Mémoïsés : ce sont des dépendances de la recherche, qui ne doit pas repartir quand une liste inutilisée arrive.
  const setsInYears = useMemo(() => ((from || to) && releases.data ? setIdsReleasedBetween(from, to, releases.data) : undefined), [from, to, releases.data]);
  const rangeRarities = useMemo(() => ((rarityGt || rarityLt) && rarities.data ? raritiesStrictlyBetween(rarityGt, rarityLt, rarities.data) : undefined), [rarityGt, rarityLt, rarities.data]);
  const result = useAsync(
    (signal) => {
      if (!hasFilter || waiting || invalidYear) return Promise.resolve(undefined);
      return tcgdex.searchCards({
        lang,
        dexId: values.dex ? Number(values.dex) : undefined,
        dexMin: hasDexRange ? toNumber(dexMin) : undefined,
        dexMax: hasDexRange ? toNumber(dexMax) : undefined,
        ...resolveSetFilter(values.set, values.serie ? (serieSets.data ?? []) : undefined, setsInYears),
        rarity: values.rarity || undefined,
        rarities: rangeRarities && (rangeRarities.length ? rangeRarities : [NO_MATCH]),
        types: includedTypes.length ? includedTypes : undefined,
        excludeTypes: excludedTypes,
        stage: values.stage || undefined,
        hpMin: toNumber(hpMin),
        hpMax: toNumber(hpMax),
        illustrator: illustrator || undefined,
        sort: values.sort === 'illustrator' ? 'illustrator' : undefined,
      }, signal);
    },
    [
      lang, hasFilter, waiting, invalidYear, serieSets.data, setsInYears, rangeRarities, hasDexRange, dexMin, dexMax, values.dex, values.serie, values.set,
      values.rarity, values.type, values.notType, values.stage, hpMin, hpMax, illustrator, values.sort,
    ],
  );

  const setsInInputYears = !invalidYear && (fromInput || toInput) && releases.data ? setIdsReleasedBetween(fromInput, toInput, releases.data) : undefined;
  const onYearChange = (key: 'from' | 'to', v: string) => {
    const newFrom = key === 'from' ? v : fromInput;
    const newTo = key === 'to' ? v : toInput;
    const valid = [newFrom, newTo].every((year) => year === '' || /^\d{4}$/.test(year));
    const keepSet = !values.set || !valid || !releases.data || setIdsReleasedBetween(newFrom, newTo, releases.data).includes(values.set);
    set(keepSet ? { [key]: v } : { [key]: v, set: '' });
  };
  /** Un clic fait passer un type de neutre à inclus, puis exclu, puis neutre. */
  const cycleType = (t: string) => {
    const inc = includedTypes.filter((x) => x !== t);
    const exc = excludedTypes.filter((x) => x !== t);
    if (includedTypes.includes(t)) exc.push(t);
    else if (!excludedTypes.includes(t)) inc.push(t);
    set({ type: inc.join(','), notType: exc.join(',') });
  };
  const toggleExcludedType = (t: string) => set({ notType: excludedTypes.filter((x) => x !== t).join(',') });

  const rawItems = result.data?.items;
  const rarityDetails = useAsync(async (signal) => {
    if (values.sort !== 'rarity' || !rawItems) return undefined;
    const results = await mapLimit(rawItems, 6, async (card) => {
      if (signal.aborted) throw new DOMException('Tri abandonné', 'AbortError');
      return tcgdex.getCard(card.lang, card.id);
    });
    const details = results.map((entry) => {
      if (entry.status === 'rejected') throw entry.reason;
      return entry.value;
    });
    return { cards: rawItems, details: new Map(details.map((detail) => [detail.uid, detail])) };
  }, [values.sort, rawItems]);
  const sortWaiting = values.sort === 'rarity' && !!rawItems && (rarityDetails.loading || rarityDetails.data?.cards !== rawItems);
  const yearWaiting = values.sort === 'year' && (releases.loading || !releases.data);
  const items = useMemo(() => {
    if (!rawItems) return [];
    if (values.sort === 'year' || values.sort === 'number' || values.sort === 'rarity') {
      return sortCards(rawItems, values.sort, releaseDates, rarityDetails.data?.details);
    }
    return rawItems;
  }, [rawItems, values.sort, releaseDates, rarityDetails.data]);

  const chips: { key: typeof KEYS[number]; label: string; value: string }[] = [
    { key: 'lang', label: 'Langue', value: values.lang ? (LANGUAGE_LABELS[lang] ?? lang) : '' },
    { key: 'dex', label: 'Pokémon', value: dexPokemon?.nameFr ?? dexPokemon?.nameEn ?? values.dex },
    { key: 'dexMin', label: 'N° min.', value: values.dexMin }, { key: 'dexMax', label: 'N° max.', value: values.dexMax },
    { key: 'serie', label: 'Bloc', value: series.data?.find((s) => s.id === values.serie)?.name ?? values.serie },
    { key: 'set', label: 'Extension', value: sets.data?.find((s) => s.id === values.set)?.name ?? values.set },
    { key: 'from', label: 'Année min.', value: fromInput }, { key: 'to', label: 'Année max.', value: toInput },
    { key: 'rarity', label: 'Rareté', value: values.rarity },
    { key: 'rarityGt', label: 'Rareté supérieure à', value: rarityGt ? RARITY_LEVELS[rarityGt - 1] : '' },
    { key: 'rarityLt', label: 'Rareté inférieure à', value: rarityLt ? RARITY_LEVELS[rarityLt - 1] : '' },
    { key: 'type', label: includedTypes.length > 1 ? 'Types' : 'Type', value: includedTypes.join(' ou ') },
    { key: 'stage', label: 'Stade', value: values.stage },
    { key: 'hpMin', label: 'PV min.', value: values.hpMin }, { key: 'hpMax', label: 'PV max.', value: values.hpMax },
    { key: 'illustrator', label: 'Illustrateur', value: values.illustrator },
  ];

  const activeKeys = new Set(chips.filter((c) => c.value && c.key !== 'lang').map((c) => c.key));
  const activeCount = activeKeys.size + (excludedTypes.length ? 1 : 0);
  const sectionCount = (keys: (typeof KEYS)[number][]) => keys.filter((k) => activeKeys.has(k)).length;
  const resetFilters = () =>
    set({
      dex: '', dexMin: '', dexMax: '', serie: '', set: '', from: '', to: '', rarity: '', rarityGt: '', rarityLt: '', type: '', notType: '', stage: '', hpMin: '', hpMax: '',
      illustrator: '', sort: '',
    });
  const { visible, sentinel, more } = useProgressiveList(items, JSON.stringify([lang, values]), FIRST_CARDS);

  return (
    <>
      <header className="page-hero">
        <p className="eyebrow">Jeu de cartes à collectionner</p>
        <h1>Cartes du JCC</h1>
      </header>
      <button type="button" className="btn filters-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
        {filtersOpen ? 'Masquer les filtres' : `Filtres${activeCount ? ` (${activeCount})` : ''}`}
      </button>
      <div className="cards-layout">
      <form className={`filters filters-side${filtersOpen ? ' open' : ''}`} onSubmit={(e) => e.preventDefault()} aria-label="Filtres des cartes">
        <FilterSection title="Pokémon" active={sectionCount(['dex', 'dexMin', 'dexMax'])} defaultOpen>
          <TextField label="Nom (FR ou EN) ou n°" value={pokemonText} onChange={onPokemonText} list="pokemon-names" placeholder="Pikachu, évoli, 25…">
            <datalist id="pokemon-names">
              {pokemon?.map((p) => (
                <option key={p.id} value={p.nameFr ?? p.nameEn ?? p.slug} label={p.nameEn} />
              ))}
            </datalist>
            {pokemonText.trim() && !dexPokemon && pokemon && <small className="field-hint warn">Aucun Pokémon ne correspond.</small>}
            {dexPokemon && <small className="field-hint">✓ {dexPokemon.nameFr ?? dexPokemon.nameEn} · #{String(dexPokemon.id).padStart(4, '0')}</small>}
          </TextField>
          <RangeField
            legend="N° de Pokédex"
            min={values.dexMin}
            max={values.dexMax}
            onMin={(v) => set({ dexMin: v })}
            onMax={(v) => set({ dexMax: v })}
            bounds={{ min: 1, max: MAX_DEX_NUMBER }}
            disabled={!!values.dex}
            hint={values.dex ? 'Ignoré tant qu’un Pokémon est choisi.' : 'Une large plage peut prendre quelques secondes.'}
          />
        </FilterSection>

        <FilterSection title="Caractéristiques" active={sectionCount(['type', 'stage', 'hpMin', 'hpMax']) + (excludedTypes.length ? 1 : 0)}>
          <fieldset className="field-range type-grid" disabled={!types.data}>
            <legend>Types (JCC)</legend>
            {(types.data ?? []).map((t) => {
              const state = includedTypes.includes(t) ? 'in' : excludedTypes.includes(t) ? 'out' : 'off';
              const label = { in: 'inclus', out: 'exclu', off: 'neutre' }[state];
              const next = { in: 'l’exclure', out: 'le retirer du filtre', off: 'l’inclure' }[state];
              return (
                <button key={t} type="button" className={`type-toggle is-${state}`} aria-label={`${t} : ${label}. Cliquer pour ${next}.`} title={`Cliquer pour ${next}`} onClick={() => cycleType(t)}>
                  {state === 'in' && <span aria-hidden="true">✓ </span>}
                  {state === 'out' && <span aria-hidden="true">✕ </span>}
                  {t}
                </button>
              );
            })}
            <small className="muted">
              1<sup>er</sup> clic : inclure (plusieurs types = l’un ou l’autre) · 2<sup>e</sup> : exclure · 3<sup>e</sup> : neutre. Les cartes sans type, comme les Dresseurs, sont alors retirées ; une exclusion seule ne lance pas de recherche.
            </small>
          </fieldset>
          <SelectField
            label="Stade"
            value={values.stage}
            onChange={(v) => set({ stage: v })}
            options={(stages.data ?? []).map((r) => ({ value: r, label: r }))}
            disabled={!stages.data?.length}
          />
          <RangeField
            legend="Points de vie (PV)"
            min={values.hpMin}
            max={values.hpMax}
            onMin={(v) => set({ hpMin: v })}
            onMax={(v) => set({ hpMax: v })}
            bounds={{ min: 10, max: 400, step: 10 }}
            placeholders={['60', '120']}
          />
        </FilterSection>

        <FilterSection title="Rareté" active={sectionCount(['rarity', 'rarityGt', 'rarityLt'])}>
          <SelectField
            label="Rareté exacte"
            value={values.rarity}
            onChange={(v) => set({ rarity: v })}
            options={(rarities.data ?? []).map((r) => ({ value: r, label: r }))}
            disabled={!rarities.data}
          />
          <SelectField
            label="Rareté supérieure à"
            value={values.rarityGt}
            onChange={(v) => set({ rarityGt: v })}
            options={rarityAboveOptions}
            placeholder="Pas de minimum"
            disabled={!rarities.data}
          />
          <SelectField
            label="Rareté inférieure à"
            value={values.rarityLt}
            onChange={(v) => set({ rarityLt: v })}
            options={rarityBelowOptions}
            placeholder="Pas de maximum"
            disabled={!rarities.data}
          />
          {rarityGt > 0 && rarityLt > 0 && rarityLt - rarityGt < 2 && (
            <small className="field-hint warn">Aucune rareté n’est à la fois supérieure à « {RARITY_LEVELS[rarityGt - 1]} » et inférieure à « {RARITY_LEVELS[rarityLt - 1]} ».</small>
          )}
        </FilterSection>

        <FilterSection title="Extension et date" active={sectionCount(['serie', 'set', 'from', 'to'])} defaultOpen>
          <SelectField
            label="Bloc d'extensions"
            value={values.serie}
            onChange={(v) => set({ serie: v, set: '' })}
            options={(series.data ?? []).map((s) => ({ value: s.id, label: serieLabel(s.name, releases.data && serieYears(s.id, releases.data)) }))}
            disabled={!series.data?.length}
          />
          <SelectField
            label="Extension"
            value={values.set}
            onChange={(v) => set({ set: v })}
            options={(sets.data ?? [])
              .filter((s) => !values.serie || !serieSets.data || serieSets.data.includes(s.id))
              .filter((s) => !setsInInputYears || setsInInputYears.includes(s.id))
              .map((s) => {
                const year = releaseYear(releaseDates.get(s.id));
                return { value: s.id, label: year ? `${s.name} (${year})` : s.name };
              })}
            disabled={!sets.data}
          />
          <RangeField
            legend="Année de sortie"
            min={fromInput}
            max={toInput}
            onMin={(v) => onYearChange('from', v)}
            onMax={(v) => onYearChange('to', v)}
            bounds={{ min: 1996, max: CURRENT_YEAR + 1 }}
            placeholders={['1999', String(CURRENT_YEAR)]}
            hint="Année de sortie de l’extension, bornes incluses."
          />
        </FilterSection>

        <FilterSection title="Illustrateur" active={sectionCount(['illustrator'])}>
          <TextField label="Nom de l’illustrateur" value={values.illustrator} onChange={(v) => set({ illustrator: v })} list="illustrator-names" placeholder="Mitsuhiro Arita">
            <datalist id="illustrator-names">
              {illustrators.data?.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </TextField>
        </FilterSection>

        <SelectField
          label="Tri"
          value={values.sort}
          onChange={(v) => set({ sort: v })}
          options={[
            { value: 'illustrator', label: 'Illustrateur (A→Z)' },
            { value: 'year', label: 'Année (croissante)' },
            { value: 'rarity', label: 'Rareté (croissante)' },
            { value: 'number', label: 'Numéro (croissant)' },
          ]}
          placeholder="Par défaut"
        />

        <SelectField
          label="Langue"
          value={lang}
          onChange={(v) => set({ lang: v, serie: '', set: '', rarity: '', type: '', notType: '', stage: '' })}
          options={languageOptions()}
          placeholder="Français (défaut)"
        />
        <div className="filters-footer">
          <button type="button" className="btn" disabled={!activeCount && !values.sort} onClick={resetFilters}>
            Réinitialiser{activeCount ? ` (${activeCount})` : ''}
          </button>
        </div>
      </form>
      <div className="cards-results">
      <p className="muted small">
        Choisissez au moins un filtre : charger toutes les cartes d'une langue en une fois serait trop lourd. Les résultats s'affichent au fil du défilement.
      </p>
      {(chips.some((chip) => chip.value) || excludedTypes.length > 0) && (
        <ul className="chips" aria-label="Filtres actifs">
          {chips.filter((chip) => chip.value).map((chip) => (
            <li key={chip.key}>{chip.label} : {chip.value}{' '}
              <button type="button" className="chip-x" aria-label={`Retirer le filtre ${chip.label}`} onClick={() => set({ [chip.key]: '', ...(chip.key === 'serie' ? { set: '' } : {}), ...(chip.key === 'lang' ? { serie: '', set: '', rarity: '', type: '', notType: '', stage: '' } : {}) })}>✕</button>
            </li>
          ))}
          {excludedTypes.map((type) => <li key={type}>Sans {type}{' '}
            <button type="button" className="chip-x" aria-label={`Ne plus exclure ${type}`} onClick={() => toggleExcludedType(type)}>✕</button>
          </li>)}
        </ul>
      )}
      {!hasFilter && <Empty>Sélectionnez un filtre (Pokémon, extension, date, rareté, type, stade, PV ou illustrateur) pour afficher des cartes.</Empty>}
      {invalidYear && <p className="status error" role="alert">Saisissez une année sur quatre chiffres.</p>}
      {hasFilter && !invalidYear && (result.loading || (waiting && !listError)) && <Loading label="Recherche des cartes…" />}
      {listError?.error && <ErrorBox error={listError.error} onRetry={listError.reload} />}
      {!listError && releases.error && <ErrorBox error={releases.error} onRetry={releases.reload} />}
      {result.error && <ErrorBox error={result.error} onRetry={result.reload} />}
      {rarityDetails.error && values.sort === 'rarity' && <ErrorBox error={rarityDetails.error} onRetry={rarityDetails.reload} />}
      {hasFilter && !invalidYear && !waiting && ((sortWaiting && !rarityDetails.error) || (yearWaiting && !releases.error)) && <Loading label="Tri des cartes…" />}
      {hasFilter && !invalidYear && !waiting && result.data && !result.loading && !items.length && <Empty>Aucune carte pour ces filtres.</Empty>}
      {hasFilter && !invalidYear && !waiting && !sortWaiting && !yearWaiting && items.length > 0 && (
        <>
          <p className="result-count" role="status">
            <strong>{items.length}</strong> carte{items.length > 1 ? 's' : ''}
          </p>
          <ul className="grid cards-grid" aria-busy={result.loading}>
            {visible.map((c) => (
              <CardTile key={c.uid} card={c} onOpen={setSelected} year={releaseYear(releaseDates.get(c.setId))} />
            ))}
          </ul>
          {more && <div ref={sentinel} className="grid-sentinel" aria-hidden="true" />}
        </>
      )}
      </div>
      </div>
      {selected && <CardModal card={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
