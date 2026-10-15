import { describe, expect, it } from "vitest";
import detail from "./fixtures/incident-detail.json";
import events from "./fixtures/incident-events.json";
import incidents from "./fixtures/incidents.json";
import status from "./fixtures/status.json";
import {
  incidentDetailSchema,
  incidentEventListSchema,
  incidentListSchema,
  serviceStatusSchema,
} from "./schemas";

// The fixtures are real responses recorded from the IncidentGPT backend. If the
// backend's contract (docs/api/openapi.json in the backend repo) changes and the
// schemas here do not follow, these fail -- which is the point.
describe("the response schemas accept what the real backend returns", () => {
  it("parses the incident list", () => {
    const parsed = incidentListSchema.parse(incidents);
    expect(parsed.items.length).toBeGreaterThan(0);
    expect(parsed.counts.active + parsed.counts.past).toBeGreaterThan(0);
    expect(parsed.items.every((i) => ["active", "past"].includes(i.state))).toBe(true);
  });

  it("parses one incident in full", () => {
    const parsed = incidentDetailSchema.parse(detail);
    expect(parsed.summary.workload).toBe("payment");
    expect(parsed.correlation?.hypotheses.length).toBeGreaterThan(1);
    expect(parsed.evidence.length).toBeGreaterThan(5);
    expect(parsed.snapshot?.snapshot_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.diagnosis).toBeNull();
  });

  it("parses the event timeline", () => {
    const parsed = incidentEventListSchema.parse(events);
    expect(parsed.items.at(0)?.event_type).toBe("detected");
    expect(parsed.next_after).toBe(parsed.items.at(-1)?.event_id);
  });

  it("parses the service status", () => {
    expect(serviceStatusSchema.parse(status).api_version).toBe("v1");
  });
});

describe("the schemas refuse a response that is not the contract", () => {
  it("rejects a summary missing a required field", () => {
    const broken = structuredClone(incidents) as { items: Record<string, unknown>[] };
    delete broken.items[0]!.state;
    expect(incidentListSchema.safeParse(broken).success).toBe(false);
  });

  it("rejects a state the contract does not define, such as 'resolved'", () => {
    const broken = structuredClone(incidents) as { items: Record<string, unknown>[] };
    broken.items[0]!.state = "resolved";
    expect(incidentListSchema.safeParse(broken).success).toBe(false);
  });

  it("rejects a score that is not a number", () => {
    const broken = structuredClone(detail) as {
      correlation: { hypotheses: Record<string, unknown>[] };
    };
    broken.correlation.hypotheses[0]!.hypothesis_score = "high";
    expect(incidentDetailSchema.safeParse(broken).success).toBe(false);
  });

  it("tolerates a field the backend adds later", () => {
    const grown = structuredClone(incidents) as { items: Record<string, unknown>[] };
    grown.items[0]!.some_new_field = "added in a later backend version";
    expect(incidentListSchema.safeParse(grown).success).toBe(true);
  });

  it("accepts an incident with nothing built yet", () => {
    const bare = {
      ...structuredClone(detail),
      scope: null,
      correlation: null,
      evidence: [],
      evidence_pointers: null,
      snapshot: null,
    };
    expect(incidentDetailSchema.safeParse(bare).success).toBe(true);
  });
});
