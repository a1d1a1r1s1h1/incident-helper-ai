import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ApiFailureKind, ApiResult } from "./schemas";

/**
 * THE fixture-mode policy, in one place. (AGENTS.md repeats it for people.)
 *
 * - "live" (default): data comes from the IncidentGPT backend, through this app's
 *   authenticated server functions (operator allowlist enforced server-side).
 * - "fixtures": opt-in demo data for UI development and the hosted preview. It
 *   renders `fixtures.ts`, makes NO backend request at all, and is labelled
 *   "Demo data" everywhere. Turn it on with VITE_INCIDENTGPT_FIXTURES=true (a
 *   non-secret build-time flag) or ?fixtures=1 (kept for the browser session;
 *   ?fixtures=0 clears it).
 * - A live request that fails is a failure state (disconnected / error /
 *   forbidden). It is NEVER answered with fixtures. There is no server-side
 *   fixture switch.
 *
 * Nothing sensitive is read here: the backend URL, token and operator allowlist
 * are server-only and must never get a VITE_ prefix (guard.test.ts enforces it).
 */
export type DataMode = "live" | "fixtures";
const KEY = "incidentgpt:fixtures";
const POLL_MS = 10_000;

export function readMode(): DataMode {
  if (typeof window === "undefined") return "live";
  if (import.meta.env.VITE_INCIDENTGPT_FIXTURES === "true") return "fixtures";
  try {
    const q = new URLSearchParams(window.location.search).get("fixtures");
    if (q === "1") sessionStorage.setItem(KEY, "1");
    if (q === "0") sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY) === "1" ? "fixtures" : "live";
  } catch {
    return "live"; // storage blocked: stay on the safe side
  }
}

export function useDataMode() {
  // Read synchronously, so a fixture-mode page never starts a live request first.
  const [mode, setMode] = useState<DataMode>(readMode);
  useEffect(() => {
    const h = () => setMode(readMode());
    window.addEventListener("incidentgpt:mode", h);
    return () => window.removeEventListener("incidentgpt:mode", h);
  }, []);
  return mode;
}

export function setFixtureMode(on: boolean) {
  try {
    if (on) sessionStorage.setItem(KEY, "1");
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the toggle simply does nothing */
  }
  window.dispatchEvent(new Event("incidentgpt:mode"));
}

/** Every state a view can be in. Only "live" and "fixture" carry data; the rest say why there is none. */
export type ViewState<T> =
  | { status: "loading" }
  | { status: "live"; data: T; fetchedAt: string }
  | { status: "fixture"; data: T }
  /** The backend is not configured or cannot be reached. */
  | { status: "disconnected"; kind: ApiFailureKind; message: string }
  /** The backend (or this app's server) answered with an error. */
  | { status: "error"; kind: ApiFailureKind | "request_failed"; message: string }
  /** Signed in, but not an allowlisted operator. */
  | { status: "forbidden"; message: string }
  | { status: "not_found" }
  /** The backend has no endpoint for this view yet (not an error). */
  | { status: "unavailable"; what: string };

/** Kept for the components that name it. */
export type ViewData<T> = ViewState<T>;

export interface ViewSpec<T> {
  /** Distinguishes this view's cache entry. */
  key: readonly unknown[];
  /**
   * Fetches live data through the authenticated server functions and maps it to
   * the view model. `null` means the backend has no source for this view.
   */
  live: (() => Promise<ApiResult<T>>) | null;
  /** Demo data, used only in explicit fixture mode. `undefined` is "not found". */
  fixture: () => T | undefined;
  /** Name of the thing the backend cannot provide, for the "unavailable" state. */
  what?: string;
}

/** A thrown error (as opposed to a returned failure) came from the transport or the operator gate. */
function classifyThrown(error: unknown): ViewState<never> {
  const message = error instanceof Error ? error.message : "The request failed";
  if (/^Forbidden/i.test(message)) return { status: "forbidden", message };
  if (/^Unauthorized/i.test(message)) {
    return {
      status: "error",
      kind: "request_failed",
      message: "Your session has expired. Sign in again.",
    };
  }
  return { status: "error", kind: "request_failed", message };
}

function classifyFailure(error: { kind: ApiFailureKind; message: string }): ViewState<never> {
  if (error.kind === "not_configured" || error.kind === "unreachable") {
    return { status: "disconnected", kind: error.kind, message: error.message };
  }
  if (error.kind === "not_found") return { status: "not_found" };
  return { status: "error", kind: error.kind, message: error.message };
}

/**
 * THE integration point between the views and the data. Every view asks this for its
 * data and gets back exactly one honest state. In fixture mode it never touches the
 * network; in live mode it never returns fixtures.
 */
export function useViewData<T>(spec: ViewSpec<T>): ViewState<T> {
  const mode = useDataMode();
  const fixturesOn = mode === "fixtures";
  const fetchLive = spec.live;
  const query = useQuery({
    queryKey: ["incidentgpt", "view", ...spec.key],
    queryFn: () => (fetchLive ? fetchLive() : Promise.reject(new Error("no live source"))),
    enabled: !fixturesOn && fetchLive !== null,
    refetchInterval: POLL_MS,
    retry: false,
  });

  if (fixturesOn) {
    const data = spec.fixture();
    return data === undefined ? { status: "not_found" } : { status: "fixture", data };
  }
  if (fetchLive === null) return { status: "unavailable", what: spec.what ?? "This view" };
  if (query.isError) return classifyThrown(query.error);
  if (query.isPending || !query.data) return { status: "loading" };
  const result = query.data;
  return result.ok
    ? { status: "live", data: result.data, fetchedAt: result.fetchedAt }
    : classifyFailure(result.error);
}
