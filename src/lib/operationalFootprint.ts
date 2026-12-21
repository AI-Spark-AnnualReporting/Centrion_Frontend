// Small pure helpers for the company's operational footprint (where it operates
// today). Each returns a NEW list so React sees the change. The limits match the
// backend check (Centriton/operational_footprint.py), so the form can't build a
// footprint the server would refuse.
import type { FootprintCountry } from '@/types/company';

export const MAX_CITIES_PER_COUNTRY = 50;
export const MAX_CITY_LENGTH = 100;

/** Add a country with no cities. Returns the list unchanged if it is already there. */
export function addCountry(footprint: FootprintCountry[], code: string): FootprintCountry[] {
  const exists = footprint.some((row) => row.country_code === code);
  if (exists) return footprint;
  return [...footprint, { country_code: code, cities: [] }];
}

/** Remove a country and its cities. */
export function removeCountry(footprint: FootprintCountry[], code: string): FootprintCountry[] {
  return footprint.filter((row) => row.country_code !== code);
}

/**
 * Add a city to one country. The name is trimmed; a blank name, a name already
 * there (any letter case), a name over MAX_CITY_LENGTH or a full country is ignored.
 */
export function addCity(footprint: FootprintCountry[], code: string, city: string): FootprintCountry[] {
  const name = city.trim();
  if (!name || name.length > MAX_CITY_LENGTH) return footprint;
  return footprint.map((row) => {
    if (row.country_code !== code) return row;
    const alreadyThere = row.cities.some((existing) => existing.toLowerCase() === name.toLowerCase());
    if (alreadyThere || row.cities.length >= MAX_CITIES_PER_COUNTRY) return row;
    return { ...row, cities: [...row.cities, name] };
  });
}

/** Remove one city from one country. */
export function removeCity(footprint: FootprintCountry[], code: string, city: string): FootprintCountry[] {
  return footprint.map((row) => {
    if (row.country_code !== code) return row;
    return { ...row, cities: row.cities.filter((existing) => existing !== city) };
  });
}

/** "3 countries · 4 cities" — the summary pill text. */
export function footprintSummary(footprint: FootprintCountry[]): string {
  let cityCount = 0;
  for (const row of footprint) cityCount += row.cities.length;
  const countryWord = footprint.length === 1 ? 'country' : 'countries';
  const cityWord = cityCount === 1 ? 'city' : 'cities';
  return `${footprint.length} ${countryWord} · ${cityCount} ${cityWord}`;
}
