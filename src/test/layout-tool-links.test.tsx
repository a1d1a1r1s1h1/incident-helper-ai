import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The signed-in layout's header, rendered for real with its dependencies replaced (no Supabase session, no
// router, no backend). It proves the tool links are wired in, in both data modes, beside the backend status.

const state = vi.hoisted(() => ({ mode: "live" as "live" | "fixtures" }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({
    children,
    to,
    className,
    onClick,
  }: {
    children?: React.ReactNode;
    to: string;
    className?: string;
    onClick?: () => void;
  }) => (
    <a href={to} className={className} onClick={onClick}>
      {children}
    </a>
  ),
  Outlet: () => <main />,
  useLocation: ({ select }: { select: (l: { pathname: string }) => unknown }) =>
    select({ pathname: "/dashboard" }),
  useNavigate: () => () => {},
  useParams: () => ({}),
}));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: { id: "u1", email: "ops@example.com" }, loading: false }),
}));
vi.mock("@/integrations/supabase/client", () => {
  // Any chain of query-builder calls resolves to an empty result.
  const chain = (): unknown =>
    new Proxy(() => {}, {
      get: (_t, prop) =>
        prop === "then" ? (done: (r: unknown) => void) => done({ data: [], error: null }) : chain,
      apply: () => chain(),
    });
  return { supabase: { from: chain, auth: { getUser: chain, signOut: chain } } };
});
vi.mock("@/lib/incidentgpt/data-mode", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/incidentgpt/data-mode")>()),
  useDataMode: () => state.mode,
  setFixtureMode: () => {},
}));
vi.mock("@/lib/incidentgpt/source", () => ({ useBackendStatus: () => ({ status: "live" }) }));

import { Route } from "@/routes/_authenticated";

const Layout = (Route as unknown as { options: { component: ComponentType } }).options.component;

function show(mode: "live" | "fixtures") {
  state.mode = mode;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Layout />
    </QueryClientProvider>,
  );
}

afterEach(() => cleanup());

describe("the header of the signed-in layout", () => {
  it.each(["live", "fixtures"] as const)(
    "carries the Grafana, Prometheus and Chaos Mesh links in %s mode",
    (mode) => {
      show(mode);
      const header = document.querySelector("header")!;
      const tools = within(header).getByRole("navigation", { name: "Tools" });
      expect(
        within(tools)
          .getAllByRole("link")
          .map((a) => a.textContent),
      ).toEqual(["Grafana", "Prometheus", "Chaos Mesh"]);
    },
  );

  it("keeps them beside the backend status, which they do not replace", () => {
    show("live");
    const header = document.querySelector("header")!;
    expect(within(header).getByText("Backend: connected")).toBeTruthy();
    expect(screen.getAllByRole("navigation", { name: "Tools" })).toHaveLength(1);
  });

  it("leaves the main navigation as it was", () => {
    show("live");
    const main = screen.getByRole("navigation", { name: "Main" });
    expect(
      within(main)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["Overview", "Incidents", "Infrastructure", "Clusters"]);
  });
});
