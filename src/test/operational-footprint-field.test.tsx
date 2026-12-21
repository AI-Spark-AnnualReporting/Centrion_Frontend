// The "Where you operate" box (operational footprint) and its pure helpers.
// Plan: Centrion_Frontend/.claude/plans/operational-footprint.md

import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { act, render, screen, fireEvent, within } from "@testing-library/react";
import type { FootprintCountry } from "@/types/company";
import {
  MAX_CITIES_PER_COUNTRY,
  addCity,
  addCountry,
  footprintSummary,
  removeCity,
  removeCountry,
} from "@/lib/operationalFootprint";

const operatingCountries = vi.fn();

vi.mock("@/lib/api", () => ({
  lookups: { operatingCountries: () => operatingCountries() },
}));

const { OperationalFootprintField } = await import("@/components/profile/OperationalFootprintField");

const COUNTRIES = [
  { code: "EGY", name: "Egypt" },
  { code: "SAU", name: "Saudi Arabia" },
  { code: "ARE", name: "United Arab Emirates" },
];

beforeEach(() => {
  operatingCountries.mockReset().mockResolvedValue({ countries: COUNTRIES, total: COUNTRIES.length });
});

/** Render the box with real state, so edits show up like they do on the page. */
function renderBox(start: FootprintCountry[], opts: { readOnly?: boolean; hqCity?: string } = {}) {
  const changes: FootprintCountry[][] = [];
  function Harness() {
    const [value, setValue] = useState(start);
    return (
      <OperationalFootprintField
        value={value}
        onChange={(next) => {
          changes.push(next);
          setValue(next);
        }}
        hqCity={opts.hqCity}
        readOnly={opts.readOnly}
      />
    );
  }
  render(<Harness />);
  return changes;
}

const last = <T,>(list: T[]): T => list[list.length - 1];

describe("footprint helpers", () => {
  const start: FootprintCountry[] = [{ country_code: "SAU", cities: ["Riyadh"] }];

  it("adds a country once", () => {
    expect(addCountry(start, "EGY")).toEqual([...start, { country_code: "EGY", cities: [] }]);
    expect(addCountry(start, "SAU")).toBe(start);
  });

  it("removes a country", () => {
    expect(removeCountry(start, "SAU")).toEqual([]);
  });

  it("adds a trimmed city and ignores blanks and repeats in any case", () => {
    expect(addCity(start, "SAU", "  Jubail ")[0].cities).toEqual(["Riyadh", "Jubail"]);
    expect(addCity(start, "SAU", "riyadh")).toEqual(start);
    expect(addCity(start, "SAU", "   ")).toEqual(start);
  });

  it("stops at the per-country city limit", () => {
    const cities = Array.from({ length: MAX_CITIES_PER_COUNTRY }, (_, n) => `City ${n}`);
    const full = [{ country_code: "SAU", cities }];
    expect(addCity(full, "SAU", "One more")).toEqual(full);
  });

  it("removes one city", () => {
    expect(removeCity(start, "SAU", "Riyadh")[0].cities).toEqual([]);
  });

  it("summarises countries and cities", () => {
    expect(footprintSummary([])).toBe("0 countries · 0 cities");
    expect(footprintSummary(start)).toBe("1 country · 1 city");
    expect(footprintSummary([...start, { country_code: "EGY", cities: ["Cairo", "Giza"] }])).toBe(
      "2 countries · 3 cities",
    );
  });
});

describe("Where you operate box", () => {
  it("shows country names, cities, the summary and the HQ mark", async () => {
    renderBox([{ country_code: "SAU", cities: ["Riyadh", "Jubail"] }], { hqCity: "riyadh" });
    expect(await screen.findByText("Saudi Arabia")).toBeInTheDocument();
    expect(screen.getByText("1 country · 2 cities")).toBeInTheDocument();
    const riyadh = screen.getByText("Riyadh").closest(".fp-chip") as HTMLElement;
    expect(within(riyadh).getByText("HQ")).toBeInTheDocument();
    const jubail = screen.getByText("Jubail").closest(".fp-chip") as HTMLElement;
    expect(within(jubail).queryByText("HQ")).toBeNull();
  });

  it("adds a city on Enter and ignores a repeat", async () => {
    const changes = renderBox([{ country_code: "SAU", cities: ["Riyadh"] }]);
    const input = await screen.findByLabelText("Add a city in Saudi Arabia");
    fireEvent.change(input, { target: { value: "Yanbu" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(last(changes)).toEqual([{ country_code: "SAU", cities: ["Riyadh", "Yanbu"] }]);
    expect(input).toHaveValue("");

    fireEvent.change(input, { target: { value: "RIYADH" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(last(changes)).toEqual([{ country_code: "SAU", cities: ["Riyadh", "Yanbu"] }]);
  });

  it("removes a city and a country", async () => {
    const changes = renderBox([{ country_code: "SAU", cities: ["Riyadh"] }]);
    fireEvent.click(await screen.findByRole("button", { name: "Remove Riyadh" }));
    expect(last(changes)).toEqual([{ country_code: "SAU", cities: [] }]);
    fireEvent.click(screen.getByRole("button", { name: "Remove Saudi Arabia" }));
    expect(last(changes)).toEqual([]);
    expect(screen.getByText(/No countries yet/)).toBeInTheDocument();
  });

  it("adds a country from the search list; ones already added are disabled", async () => {
    const changes = renderBox([{ country_code: "SAU", cities: [] }]);
    await screen.findByText("Saudi Arabia");
    fireEvent.click(screen.getByRole("button", { name: /Add country/ }));
    fireEvent.change(await screen.findByLabelText("Search countries"), { target: { value: "a" } });
    expect(screen.getByRole("option", { name: /Saudi Arabia/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Search countries"), { target: { value: "egy" } });
    expect(screen.queryByRole("option", { name: /Saudi Arabia/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: /Egypt/ }));
    expect(last(changes)).toEqual([
      { country_code: "SAU", cities: [] },
      { country_code: "EGY", cities: [] },
    ]);
  });

  it("shows a read-only list with no edit controls", async () => {
    renderBox(
      [
        { country_code: "SAU", cities: ["Riyadh", "Jubail"] },
        { country_code: "EGY", cities: [] },
      ],
      { readOnly: true },
    );
    expect(await screen.findByText("Riyadh, Jubail")).toBeInTheDocument();
    expect(screen.getByText("No cities listed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add country/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("read-only with nothing saved says so", async () => {
    renderBox([], { readOnly: true });
    await act(async () => {}); // let the country list finish loading
    expect(screen.getByText("No locations added yet.")).toBeInTheDocument();
  });

  it("keeps working when the country list fails to load", async () => {
    operatingCountries.mockRejectedValue(new Error("404"));
    renderBox([{ country_code: "SAU", cities: ["Riyadh"] }]);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn't load the country list/);
    // The code stands in for the name; cities can still be edited.
    expect(screen.getByText("Riyadh")).toBeInTheDocument();
    expect(screen.getByLabelText("Add a city in SAU")).toBeEnabled();
  });
});
