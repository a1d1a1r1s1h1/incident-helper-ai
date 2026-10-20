import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without rendering or running loaders, as app-routing.test.tsx does.
const ID = "f40186c7-b18a-44cc-a23d-e1df155be8a3";
const router = () => createRouter({ routeTree, context: { queryClient: new QueryClient() } });
const matchOf = (path: string) => router().matchRoutes(path).at(-1);

describe("the operations routes (Lovable's pages, wired to the backend)", () => {
  it("serves the overview, incident list and infrastructure pages", () => {
    expect(matchOf("/dashboard")?.routeId).toBe("/_authenticated/dashboard");
    expect(matchOf("/incidents")?.routeId).toBe("/_authenticated/incidents/");
    expect(matchOf("/infrastructure")?.routeId).toBe("/_authenticated/infrastructure");
  });

  it("serves one incident at /incidents/$id, with the id as a param", () => {
    const match = matchOf(`/incidents/${ID}`);
    expect(match?.routeId).toBe("/_authenticated/incidents/$id");
    expect(match?.params).toEqual({ id: ID });
  });

  it("has exactly one incident-detail route (no duplicate page for the same job)", () => {
    const ids = Object.keys(router().routesById).filter((id) => id.includes("/incidents/"));
    expect(ids.sort()).toEqual(["/_authenticated/incidents/", "/_authenticated/incidents/$id"]);
  });

  it("keeps the existing routes where they were", () => {
    for (const [path, id] of [
      ["/", "/"],
      ["/auth", "/auth"],
      ["/clusters", "/_authenticated/clusters"],
      ["/chat", "/_authenticated/chat/"],
    ] as const) {
      expect(matchOf(path)?.routeId).toBe(id);
    }
  });

  it("puts every operations page behind the signed-in layout", () => {
    for (const path of ["/dashboard", "/incidents", `/incidents/${ID}`, "/infrastructure"]) {
      const ids = router()
        .matchRoutes(path)
        .map((m) => m.routeId);
      expect(ids, path).toContain("/_authenticated");
    }
  });
});
