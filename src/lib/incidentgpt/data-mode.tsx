import { useEffect, useState } from "react";

/**
 * Data mode for the presentation layer.
 * - "live" (default): data must come from the IncidentGPT backend. Until
 *   Claude Code wires the API client, live views render a "not connected" state.
 * - "fixtures": opt-in demo data for UI development, visibly labeled everywhere.
 *   Enable with VITE_INCIDENTGPT_FIXTURES=true or ?fixtures=1 (?fixtures=0 clears).
 * Never fall back from live to fixtures on error.
 */
export type DataMode = "live" | "fixtures";
const KEY = "incidentgpt:fixtures";

function readMode(): DataMode {
  if (import.meta.env.VITE_INCIDENTGPT_FIXTURES === "true") return "fixtures";
  const q = new URLSearchParams(window.location.search).get("fixtures");
  if (q === "1") sessionStorage.setItem(KEY, "1");
  if (q === "0") sessionStorage.removeItem(KEY);
  return sessionStorage.getItem(KEY) === "1" ? "fixtures" : "live";
}

export function useDataMode() {
  const [mode, setMode] = useState<DataMode>("live");
  useEffect(() => {
    setMode(readMode());
    const h = () => setMode(readMode());
    window.addEventListener("incidentgpt:mode", h);
    return () => window.removeEventListener("incidentgpt:mode", h);
  }, []);
  return mode;
}

export function setFixtureMode(on: boolean) {
  if (on) sessionStorage.setItem(KEY, "1");
  else sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event("incidentgpt:mode"));
}

export type ViewData<T> =
  | { status: "fixture"; data: T }
  | { status: "disconnected" };

/**
 * INTEGRATION POINT (Claude Code): replace the "disconnected" branch with the
 * real TanStack Query hook for this view. Keep the fixture branch opt-in only.
 */
export function useViewData<T>(fixture: () => T | undefined): ViewData<T> | { status: "not_found" } {
  const mode = useDataMode();
  if (mode !== "fixtures") return { status: "disconnected" };
  const d = fixture();
  return d === undefined ? { status: "not_found" } : { status: "fixture", data: d };
}
