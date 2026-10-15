import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without rendering or running loaders, as app-routing.test.tsx does.
const ID = "f40186c7-b18a-44cc-a23d-e1df155be8a3";
const router = () => createRouter({ routeTree, context: { queryClient: new QueryClient() } });

describe("the IncidentGPT routes", () => {
  it("serves the incident list at /incidents", () => {
    expect(router().matchRoutes("/incidents").at(-1)?.routeId).toBe("/_authenticated/incidents/");
  });

  it("serves one incident at /incidents/$incidentId, with the id as a param", () => {
    const match = router().matchRoutes(`/incidents/${ID}`).at(-1);
    expect(match?.routeId).toBe("/_authenticated/incidents/$incidentId");
    expect(match?.params).toEqual({ incidentId: ID });
  });

  it("keeps the existing routes where they were", () => {
    for (const [path, id] of [
      ["/", "/"],
      ["/auth", "/auth"],
      ["/clusters", "/_authenticated/clusters"],
      ["/chat", "/_authenticated/chat/"],
    ] as const) {
      expect(router().matchRoutes(path).at(-1)?.routeId).toBe(id);
    }
  });

  it("puts the incident views behind the signed-in layout", () => {
    const ids = router()
      .matchRoutes("/incidents")
      .map((m) => m.routeId);
    expect(ids).toContain("/_authenticated");
  });
});
