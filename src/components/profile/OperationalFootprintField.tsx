// "Where you operate": the countries a company operates in today, each with its
// cities. Used on the onboarding Review step and the Company Details card.
// Admins edit it (rows of city tags + a searchable "Add country" list); readOnly
// shows a plain list. The country names come from GET /lookups/operating-countries;
// only the ISO codes are saved. Plan: .claude/plans/operational-footprint.md
import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { MapPin, Plus, Search, Trash2, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { lookups } from '@/lib/api';
import {
  MAX_CITIES_PER_COUNTRY,
  MAX_CITY_LENGTH,
  addCity,
  addCountry,
  footprintSummary,
  removeCity,
  removeCountry,
} from '@/lib/operationalFootprint';
import type { FootprintCountry } from '@/types/company';
import type { OperatingCountry } from '@/types/lookups';

interface Props {
  value: FootprintCountry[];
  onChange: (next: FootprintCountry[]) => void;
  /** The HQ city, so its tag can carry a small "HQ" mark. */
  hqCity?: string | null;
  readOnly?: boolean;
  /** Shown after the title, e.g. the onboarding AI chip and "i" button. */
  titleExtras?: ReactNode;
}

/** Load the country list once. Fails soft: the error is shown, the form still works. */
function useOperatingCountries(): { countries: OperatingCountry[]; failed: boolean } {
  const [countries, setCountries] = useState<OperatingCountry[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Wrapped in a promise so a missing API function (old test mocks) is caught too.
    Promise.resolve()
      .then(() => lookups.operatingCountries())
      .then((data) => {
        if (!cancelled) setCountries(data.countries);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { countries, failed };
}

/** Show a city name exactly as stored; true when it is the HQ city (any case). */
function isHqCity(city: string, hqCity?: string | null): boolean {
  if (!hqCity) return false;
  return city.trim().toLowerCase() === hqCity.trim().toLowerCase();
}

/** The searchable "Add country" button and list. Already-added countries are disabled. */
function AddCountryPicker({
  countries,
  addedCodes,
  onPick,
}: {
  countries: OperatingCountry[];
  addedCodes: Set<string>;
  onPick: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
    );
  }, [countries, query]);

  const pick = (code: string) => {
    onPick(code);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setQuery(''); }}>
      <PopoverTrigger asChild>
        <button type="button" className="fp-add">
          <Plus size={14} aria-hidden="true" />
          Add country
        </button>
      </PopoverTrigger>
      {/* z-[10002]: onboarding is a fixed full-screen layer (z-index 100) and the
          popover renders at the end of <body>; same value the other popovers use. */}
      <PopoverContent align="start" sideOffset={6} className="fp-pop z-[10002]">
        <div className="fp-search">
          <Search size={14} aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search countries"
            aria-label="Search countries"
          />
        </div>
        <div className="fp-opts" role="listbox" aria-label="Countries">
          {matches.length === 0 && <div className="fp-none">No country matches “{query}”.</div>}
          {matches.map((c) => {
            const added = addedCodes.has(c.code);
            return (
              <button
                key={c.code}
                type="button"
                role="option"
                aria-selected={added}
                className="fp-opt"
                disabled={added}
                onClick={() => pick(c.code)}
              >
                <span><span className="fp-opt-code">{c.code}</span>{c.name}</span>
                {added && <span className="fp-opt-added">Added</span>}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** One editable country row: name, city tags, an "add a city" box and a remove button. */
function CountryRow({
  row,
  name,
  hqCity,
  onChange,
  onRemove,
}: {
  row: FootprintCountry;
  name: string;
  hqCity?: string | null;
  onChange: (update: (rows: FootprintCountry[]) => FootprintCountry[]) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState('');
  const full = row.cities.length >= MAX_CITIES_PER_COUNTRY;

  // Enter (or a comma) turns the typed text into a tag.
  const handleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' && e.key !== ',') return;
    e.preventDefault();
    const typed = draft;
    onChange((rows) => addCity(rows, row.country_code, typed));
    setDraft('');
  };

  let placeholder = 'Type a city and press Enter (optional)';
  if (row.cities.length > 0) placeholder = 'Add another city…';
  if (full) placeholder = `${MAX_CITIES_PER_COUNTRY} cities max`;

  return (
    <div className="fp-row">
      <div className="fp-country">
        <span className="fp-code">{row.country_code}</span>
        <span className="fp-name">{name}</span>
      </div>
      <div className="fp-cities">
        {row.cities.map((city) => (
          <span key={city} className="fp-chip">
            {city}
            {isHqCity(city, hqCity) && <span className="fp-hq">HQ</span>}
            <button
              type="button"
              className="fp-chip-x"
              aria-label={`Remove ${city}`}
              onClick={() => onChange((rows) => removeCity(rows, row.country_code, city))}
            >
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          className="fp-city-inp"
          value={draft}
          maxLength={MAX_CITY_LENGTH}
          disabled={full}
          placeholder={placeholder}
          aria-label={`Add a city in ${name}`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKey}
        />
      </div>
      <button type="button" className="fp-del" aria-label={`Remove ${name}`} onClick={onRemove}>
        <Trash2 size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

/** The read-only list for users who can't edit the profile. */
function ReadOnlyList({ value, nameFor }: { value: FootprintCountry[]; nameFor: (code: string) => string }) {
  if (value.length === 0) return <div className="fp-empty">No locations added yet.</div>;
  return (
    <ul className="fp-ro">
      {value.map((row) => (
        <li key={row.country_code}>
          <span className="fp-ro-name">{nameFor(row.country_code)}</span>
          <span className="fp-ro-cities">
            {row.cities.length > 0 ? row.cities.join(', ') : 'No cities listed'}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function OperationalFootprintField({ value, onChange, hqCity, readOnly = false, titleExtras }: Props) {
  const { countries, failed } = useOperatingCountries();

  const nameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of countries) map.set(c.code, c.name);
    return map;
  }, [countries]);
  // Before the list loads (or if it fails) the code is the best name we have.
  const nameFor = (code: string) => nameByCode.get(code) ?? code;
  const addedCodes = new Set(value.map((row) => row.country_code));

  // A row hands back a change (e.g. "add Jubail to SAU"); apply it to the current list.
  const update = (change: (rows: FootprintCountry[]) => FootprintCountry[]) => onChange(change(value));

  return (
    <section className="fp-box" aria-label="Where you operate">
      <div className="fp-head">
        <MapPin size={16} className="fp-pin" aria-hidden="true" />
        <h3 className="fp-title">Where you operate</h3>
        {titleExtras}
        {value.length > 0 && <span className="fp-sum">{footprintSummary(value)}</span>}
      </div>

      {readOnly ? (
        <ReadOnlyList value={value} nameFor={nameFor} />
      ) : (
        <>
          <p className="fp-hint">
            The countries and cities where the company runs operations today: offices, plants,
            branches or sites. Add each country, then type its cities and press Enter.
          </p>
          <div className="fp-rows">
            {value.map((row) => (
              <CountryRow
                key={row.country_code}
                row={row}
                name={nameFor(row.country_code)}
                hqCity={hqCity}
                onChange={update}
                onRemove={() => onChange(removeCountry(value, row.country_code))}
              />
            ))}
          </div>
          {value.length === 0 && (
            <div className="fp-empty">No countries yet. Add the first country where the company operates.</div>
          )}
          {failed ? (
            <div className="fp-err" role="alert">
              Couldn&apos;t load the country list. Refresh the page to try again.
            </div>
          ) : (
            <AddCountryPicker
              countries={countries}
              addedCodes={addedCodes}
              onPick={(code) => onChange(addCountry(value, code))}
            />
          )}
        </>
      )}
    </section>
  );
}
