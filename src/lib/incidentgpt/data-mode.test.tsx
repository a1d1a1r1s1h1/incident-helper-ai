import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readMode, setFixtureMode, useViewData, type ViewSpec } from "./data-mode";
import type { ApiFailureKind, ApiResult } from "./schemas";

// The one place that decides live vs demo data. What must hold: demo data appears
// only when explicitly switched on (and then no request is made); a failed live
// request is a failure state and NEVER turns into demo data.
// One client and one query key per mounted hook: a new one on every render would restart the query forever.
function providerFor(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const ok = <T,>(data: T): ApiResult<T> => ({
  ok: true,
  fetchedAt: "2026-10-15T12:00:00.000Z",
  data,
});
const fail = (kind: ApiFailureKind, message = "the message"): ApiResult<never> => ({
  ok: false,
  error: { kind, message },
});

let keyCounter = 0;
function mount<T>(spec: Partial<ViewSpec<T>> & { fixture: ViewSpec<T>["fixture"] }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const key = ["test", ++keyCounter];
  return renderHook(() => useViewData<T>({ key, live: null, ...spec }), {
    wrapper: providerFor(client),
  });
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("live mode (the default)", () => {
  it("starts loading, then returns the live data and never touches the fixture", async () => {
    const live = vi.fn(async () => ok(5));
    const fixture = vi.fn(() => 999);
    const { result } = mount({ live, fixture });
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("live"));
    expect(result.current).toMatchObject({
      status: "live",
      data: 5,
      fetchedAt: "2026-10-15T12:00:00.000Z",
    });
    expect(fixture).not.toHaveBeenCalled();
  });

  it.each([
    ["not_configured", "disconnected"],
    ["unreachable", "disconnected"],
    ["unauthorized", "error"],
    ["forbidden", "error"],
    ["bad_request", "error"],
    ["bad_response", "error"],
    ["upstream", "error"],
    ["not_found", "not_found"],
  ] as const)("turns a %s failure into a %s state, never into fixtures", async (kind, expected) => {
    const live = vi.fn(async () => fail(kind));
    const fixture = vi.fn(() => 999);
    const { result } = mount({ live, fixture });
    await waitFor(() => expect(result.current.status).toBe(expected));
    expect("data" in result.current).toBe(false);
    expect(fixture).not.toHaveBeenCalled();
  });

  it("carries the failure's kind and message so the page can say what is wrong", async () => {
    const { result } = mount({
      live: async () => fail("unreachable", "Could not reach the IncidentGPT backend"),
      fixture: () => 1,
    });
    await waitFor(() => expect(result.current.status).toBe("disconnected"));
    expect(result.current).toMatchObject({
      kind: "unreachable",
      message: "Could not reach the IncidentGPT backend",
    });
  });

  it("reports a non-operator (the server function throws Forbidden) as forbidden, not as an empty page", async () => {
    const live = vi.fn(async () => {
      throw new Error("Forbidden: this account is not an authorized IncidentGPT operator");
    });
    const fixture = vi.fn(() => 1);
    const { result } = mount({ live, fixture });
    await waitFor(() => expect(result.current.status).toBe("forbidden"));
    expect(fixture).not.toHaveBeenCalled();
  });

  it("reports an expired session, and any other thrown failure, as an error", async () => {
    const expired = mount({
      live: async () => {
        throw new Error("Unauthorized: no session");
      },
      fixture: () => 1,
    });
    await waitFor(() => expect(expired.result.current.status).toBe("error"));
    expect(expired.result.current).toMatchObject({
      message: expect.stringMatching(/session has expired/i),
    });

    const broken = mount({
      live: async () => {
        throw new Error("boom");
      },
      fixture: () => 1,
    });
    await waitFor(() => expect(broken.result.current.status).toBe("error"));
    expect(broken.result.current).toMatchObject({ kind: "request_failed", message: "boom" });
  });

  it("says a view is unavailable when the backend has no source for it, and asks for nothing", async () => {
    const fixture = vi.fn(() => 1);
    const { result } = mount({ live: null, what: "Cluster health", fixture });
    expect(result.current).toEqual({ status: "unavailable", what: "Cluster health" });
    expect(fixture).not.toHaveBeenCalled();
  });
});

describe("fixture mode is explicit, and makes no request", () => {
  it("is off by default", () => {
    expect(readMode()).toBe("live");
  });

  it("turns on with ?fixtures=1 and then serves the fixture without calling live", async () => {
    window.history.replaceState({}, "", "/incidents?fixtures=1");
    const live = vi.fn(async () => ok(5));
    const { result } = mount({ live, fixture: () => 42 });
    expect(result.current).toEqual({ status: "fixture", data: 42 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(live).not.toHaveBeenCalled();
  });

  it("is kept for the browser session, and ?fixtures=0 clears it", () => {
    window.history.replaceState({}, "", "/?fixtures=1");
    expect(readMode()).toBe("fixtures");
    window.history.replaceState({}, "", "/incidents");
    expect(readMode()).toBe("fixtures");
    window.history.replaceState({}, "", "/incidents?fixtures=0");
    expect(readMode()).toBe("live");
    window.history.replaceState({}, "", "/incidents");
    expect(readMode()).toBe("live");
  });

  it("turns on with the non-secret VITE_INCIDENTGPT_FIXTURES build flag", async () => {
    vi.stubEnv("VITE_INCIDENTGPT_FIXTURES", "true");
    const live = vi.fn(async () => ok(5));
    const { result } = mount({ live, fixture: () => 7 });
    expect(result.current).toEqual({ status: "fixture", data: 7 });
    expect(live).not.toHaveBeenCalled();
  });

  it("is not turned on by anything but the exact value 'true'", () => {
    for (const value of ["1", "yes", "TRUE", "false", ""]) {
      vi.stubEnv("VITE_INCIDENTGPT_FIXTURES", value);
      expect(readMode(), value).toBe("live");
    }
  });

  it("says not found, rather than inventing a record, when the fixture has none", () => {
    window.history.replaceState({}, "", "/?fixtures=1");
    const { result } = mount({ live: async () => ok(1), fixture: () => undefined });
    expect(result.current).toEqual({ status: "not_found" });
  });

  it("can be switched on and off from the page, without a reload", async () => {
    const live = vi.fn(async () => ok(5));
    const { result } = mount({ live, fixture: () => 42 });
    await waitFor(() => expect(result.current.status).toBe("live"));
    act(() => setFixtureMode(true));
    await waitFor(() => expect(result.current).toEqual({ status: "fixture", data: 42 }));
    act(() => setFixtureMode(false));
    await waitFor(() => expect(result.current.status).toBe("live"));
  });

  it("stays on the safe side (live) if browser storage is blocked", () => {
    window.history.replaceState({}, "", "/?fixtures=1");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readMode()).toBe("live");
  });
});
