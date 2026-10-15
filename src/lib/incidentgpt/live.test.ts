import { describe, expect, it } from "vitest";
import { createIncidentGptClient, IncidentGptError } from "./client.server";

// An end-to-end smoke test of this app's server-side client against the REAL
// IncidentGPT backend. It is skipped unless you ask for it, because it needs the
// backend running and the server env set:
//
//   INCIDENTGPT_LIVE_TEST=1 INCIDENTGPT_API_URL=http://localhost:8000 \
//   INCIDENTGPT_API_TOKEN=... bun run test src/lib/incidentgpt/live.test.ts
//
// It is read-only. It does not test the sign-in or operator gate (those need a
// Supabase session); it proves the part after them: that what the backend really
// returns is what the schemas and the views expect.
const enabled = process.env.INCIDENTGPT_LIVE_TEST === "1";

describe.skipIf(!enabled)("the client against the real backend", () => {
  const client = createIncidentGptClient();

  it("reaches the backend and its database", async () => {
    const status = await client.getStatus();
    expect(status.service).toBe("incidentgpt-core");
    expect(status.database).toBe("ok");
  });

  it("lists real incidents", async () => {
    const list = await client.listIncidents({ limit: 10 });
    expect(list.items.length).toBeGreaterThan(0);
    for (const item of list.items) {
      expect(["active", "past"]).toContain(item.state);
    }
  });

  it("opens a real incident and its timeline", async () => {
    const list = await client.listIncidents({ limit: 10, dedupe: false });
    const withEvidence = list.items.find((item) => item.top_category) ?? list.items[0]!;
    const detail = await client.getIncident(withEvidence.incident_id);
    expect(detail.summary.incident_id).toBe(withEvidence.incident_id);
    expect(detail.narrative.headline.length).toBeGreaterThan(0);
    expect(detail.diagnosis).toBeNull(); // the live pipeline runs no LLM

    const events = await client.listIncidentEvents(withEvidence.incident_id);
    expect(events.items.at(0)?.event_type).toBe("detected");
  });

  it("is refused with a wrong token, and says so (no sample data)", async () => {
    const wrong = createIncidentGptClient({
      env: { ...process.env, INCIDENTGPT_API_TOKEN: "x".repeat(48) },
    });
    await expect(wrong.listIncidents()).rejects.toMatchObject({ kind: "unauthorized" });
    await expect(wrong.listIncidents()).rejects.toBeInstanceOf(IncidentGptError);
  });

  it("reports a missing incident as not found", async () => {
    await expect(client.getIncident("00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({
      kind: "not_found",
    });
  });
});
