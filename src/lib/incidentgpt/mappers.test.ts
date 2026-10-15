import { describe, expect, it } from "vitest";
import detailJson from "./fixtures/incident-detail.json";
import eventsJson from "./fixtures/incident-events.json";
import listJson from "./fixtures/incidents.json";
import statusJson from "./fixtures/status.json";
import {
  humanize,
  toIncidentDetail,
  toIncidentSummaries,
  toIncidentSummary,
  toActivity,
  toDashboard,
  toPipeline,
  toTimeline,
} from "./mappers";
import {
  incidentDetailSchema,
  incidentEventListSchema,
  incidentListSchema,
  serviceStatusSchema,
} from "./schemas";

// The recorded fixtures are REAL backend responses, parsed through the authoritative
// schemas first: these tests check what the UI makes of what the backend really says.
const list = incidentListSchema.parse(listJson);
const detail = incidentDetailSchema.parse(detailJson);
const events = incidentEventListSchema.parse(eventsJson);
const status = serviceStatusSchema.parse(statusJson);

const activeItem = list.items.find((item) => item.state === "active")!;
const pastItem = list.items.find((item) => item.state === "past")!;

describe("an incident summary", () => {
  it("carries the backend's fields through under their own meaning", () => {
    const summary = toIncidentSummary(activeItem);
    expect(summary).toMatchObject({
      id: activeItem.incident_id,
      state: "active",
      agedOut: false,
      service: activeItem.workload,
      startedAt: activeItem.first_seen,
      failureFamily: activeItem.failure_family,
      stage: activeItem.pipeline_stage,
      abstained: activeItem.abstained,
      topScore: activeItem.top_score,
      signalCount: activeItem.signal_count,
    });
  });

  it("builds its title only from real fields of the record", () => {
    expect(toIncidentSummary(activeItem).title).toBe("Latency degradation — checkout");
    expect(toIncidentSummary({ ...activeItem, workload: null }).title).toBe("Latency degradation");
    expect(toIncidentSummary({ ...activeItem, failure_family: null, workload: null }).title).toBe(
      "Unclassified incident",
    );
  });

  it("takes the namespace from the fingerprint the backend documents, and nothing from nowhere", () => {
    expect(toIncidentSummary(activeItem).namespace).toBe("demo");
    expect(
      toIncidentSummary({ ...activeItem, fingerprint: "not-a-fingerprint" }).namespace,
    ).toBeNull();
  });

  it("does not invent a severity or a cluster, which the backend does not provide", () => {
    for (const item of list.items) {
      const summary = toIncidentSummary(item);
      expect(summary.severity).toBeNull();
      expect(summary.cluster).toBeNull();
    }
  });

  it("names a root cause only when the backend did, and says so when it abstained", () => {
    const abstained = list.items.find((item) => item.abstained)!;
    expect(toIncidentSummary(abstained).rootCauseSummary).toBeNull();
    expect(toIncidentSummary(abstained).abstained).toBe(true);
    const named = list.items.find((item) => item.top_category)!;
    expect(toIncidentSummary(named).rootCauseSummary).toBe(humanize(named.top_category!));
  });

  it("keeps active and past apart and never calls anything resolved", () => {
    const past = toIncidentSummary(pastItem);
    expect(past.state).toBe("past");
    expect(past.agedOut).toBe(pastItem.aged_out);
    // The whole mapped list, serialised: no resolved/fixed/mitigated claim anywhere.
    expect(JSON.stringify(toIncidentSummaries(list))).not.toMatch(
      /resolved|fixed|mitigated|recovered/i,
    );
  });
});

describe("the pipeline stepper", () => {
  const ids = (stages: ReturnType<typeof toPipeline>) => stages.map((s) => `${s.id}:${s.status}`);

  it("shows the backend's own stages, in the order it reaches them", () => {
    expect(toPipeline("DETECTED", "active").map((s) => s.label)).toEqual([
      "Detected",
      "Context building",
      "Correlating",
      "Diagnosing",
      "Awaiting approval",
      "Remediating",
      "Verifying",
    ]);
  });

  it("marks the stage an ACTIVE incident is at as running, earlier ones done, later ones pending", () => {
    expect(ids(toPipeline("DIAGNOSING", "active"))).toEqual([
      "detected:done",
      "context-building:done",
      "correlating:done",
      "diagnosing:running",
      "awaiting-approval:pending",
      "remediating:pending",
      "verifying:pending",
    ]);
  });

  it("does not claim a PAST incident is still in progress: its last stage is where it got to", () => {
    const stages = toPipeline("AWAITING APPROVAL", "past");
    expect(stages.some((s) => s.status === "running")).toBe(false);
    expect(stages[4]?.status).toBe("done");
    expect(stages[5]?.status).toBe("pending");
  });

  it("marks the failing stage for a terminal failure, and everything done for a verified fix", () => {
    expect(toPipeline("REMEDIATION FAILED", "past")[5]?.status).toBe("failed");
    expect(toPipeline("VERIFICATION FAILED", "past")[6]?.status).toBe("failed");
    expect(toPipeline("REMEDIATION REJECTED", "past")[4]?.status).toBe("failed");
    expect(toPipeline("VERIFIED", "past").every((s) => s.status === "done")).toBe(true);
  });

  it("claims nothing for a stage it does not know", () => {
    expect(toPipeline("SOMETHING NEW", "active").every((s) => s.status === "pending")).toBe(true);
  });
});

describe("an incident in full", () => {
  const view = toIncidentDetail(detail, events);

  it("keeps the incident's own state and the aged-out flag", () => {
    expect(view.state).toBe("past");
    expect(view.agedOut).toBe(true);
    expect(view.fingerprint).toBe(detail.summary.fingerprint);
  });

  it("maps the scope the backend resolved", () => {
    expect(view.scope).toEqual({
      pod: detail.scope!.pod,
      node: detail.scope!.node,
      namespace: "demo",
      deployment: "payment",
      upstreamServices: ["checkout"],
      downstreamServices: [],
    });
    expect(view.namespace).toBe("demo");
  });

  it("maps hypotheses as rules-based scores, not probabilities, in the backend's terms", () => {
    const top = view.hypotheses[0]!;
    expect(top).toMatchObject({
      id: "memory_exhaustion",
      title: "Memory exhaustion",
      score: detail.correlation!.hypotheses[0]!.hypothesis_score,
      origin: "rules",
    });
    expect(top.explanation).toMatch(/^Signals: /);
    expect(view.abstainThreshold).toBe(detail.correlation!.abstain_threshold);
    // A category with no signals says so rather than implying evidence.
    const silent = view.hypotheses.find((h) => h.id === "network_latency")!;
    expect(silent.explanation).toBe("No signals fired for this category.");
  });

  it("links a hypothesis to the evidence features that cite the same sources", () => {
    const top = view.hypotheses[0]!;
    const cited = new Set(detail.correlation!.hypotheses[0]!.supporting_evidence_refs);
    const expected = detail.evidence
      .filter((f) => f.evidence_refs.some((ref) => cited.has(ref)))
      .map((f) => f.feature);
    expect(top.evidenceIds).toEqual(expected);
    expect(expected.length).toBeGreaterThan(0);
  });

  it("presents computed features as derived evidence with no invented timestamp", () => {
    expect(view.evidence).toHaveLength(detail.evidence.length);
    for (const item of view.evidence) {
      expect(item.source).toBe("derived");
      expect(item.at).toBeNull();
    }
    // Features that cite sources come first.
    expect(view.evidence[0]!.resource).not.toBeNull();
  });

  it("carries the backend's own narrative and snapshot", () => {
    expect(view.narrative).toEqual({
      headline: detail.narrative.headline,
      findings: detail.narrative.findings,
      verdictSummary: detail.narrative.verdict.summary,
      nextStep: detail.narrative.verdict.next_step,
      contradictions: detail.narrative.contradictions,
    });
    expect(view.snapshot).toEqual({
      id: detail.snapshot!.evidence_snapshot_id,
      hash: detail.snapshot!.snapshot_hash,
    });
  });

  it("leaves everything the backend does not provide as null, never as a made-up value", () => {
    expect(view.severity).toBeNull();
    expect(view.cluster).toBeNull();
    expect(view.metrics).toBeNull();
    expect(view.topology).toBeNull();
    expect(view.remediations).toBeNull();
    // The live pipeline runs no LLM, so there is no AI explanation to show.
    expect(detail.diagnosis).toBeNull();
    expect(view.aiExplanation).toBeNull();
  });

  it("says so, rather than staying silent, if an AI diagnosis arrives that it cannot display", () => {
    const withDiagnosis = incidentDetailSchema.parse({ ...detailJson, diagnosis: { model: "x" } });
    expect(toIncidentDetail(withDiagnosis, events).aiExplanation).toMatch(/cannot display/);
    const withText = incidentDetailSchema.parse({
      ...detailJson,
      diagnosis: { explanation: "OOM." },
    });
    expect(toIncidentDetail(withText, events).aiExplanation).toBe("OOM.");
  });

  it("shows the incident without a timeline when the events could not be loaded", () => {
    const noTimeline = toIncidentDetail(detail, null);
    expect(noTimeline.timeline).toBeNull();
    expect(noTimeline.hypotheses.length).toBeGreaterThan(0);
  });
});

describe("the timeline", () => {
  const timeline = toTimeline(events);

  it("has one entry per recorded event, in order, with the event's own time", () => {
    expect(timeline).toHaveLength(events.items.length);
    expect(timeline.map((e) => e.id)).toEqual(events.items.map((e) => String(e.event_id)));
    expect(timeline[0]!.at).toBe(events.items[0]!.occurred_at);
  });

  it("reads the real payloads, not guesses", () => {
    expect(timeline[0]).toMatchObject({ kind: "detection", title: "Incident detected" });
    expect(timeline[0]!.detail).toBe("OOMKilled · namespace demo");
    const correlated = timeline.find((e) => e.title.startsWith("Correlated"))!;
    expect(correlated.detail).toMatch(/candidate · Memory exhaustion · score 0\.\d\d/);
    expect(timeline.find((e) => e.title === "Evidence snapshot frozen")!.detail).toMatch(
      /^sha256 [0-9a-f]{12}…$/,
    );
  });

  it("falls back to the event's own name for a type it does not know", () => {
    const unknown = incidentEventListSchema.parse({
      incident_id: events.incident_id,
      next_after: 1,
      items: [
        {
          event_id: 1,
          event_type: "something_new_happened",
          occurred_at: "2026-10-15T00:00:00Z",
          actor_type: "system",
          actor_id: null,
          payload: { whatever: true },
        },
      ],
    });
    expect(toTimeline(unknown)[0]).toMatchObject({ title: "Something new happened", kind: "note" });
  });
});

describe("the activity feed", () => {
  const feed = toActivity(detail.summary.incident_id, events);

  it("is the incident's own recorded events, in the order recorded, tied to that incident", () => {
    expect(feed).toHaveLength(events.items.length);
    expect(feed.every((e) => e.incidentId === detail.summary.incident_id)).toBe(true);
    expect(feed.map((e) => e.type)).toEqual(events.items.map((e) => e.event_type));
    expect(feed.map((e) => e.at)).toEqual(events.items.map((e) => e.occurred_at));
  });

  it("labels each event from its real payload, the same way the investigation timeline does", () => {
    expect(feed[0]).toMatchObject({
      label: "Incident detected",
      detail: "OOMKilled · namespace demo",
    });
    expect(feed.find((e) => e.type === "correlated")!.detail).toMatch(
      /candidate · Memory exhaustion · score 0\.\d\d/,
    );
    // ids are unique even across incidents, so two incidents' feeds can never collide
    expect(new Set(feed.map((e) => e.id)).size).toBe(feed.length);
    expect(feed[0]!.id.startsWith(detail.summary.incident_id)).toBe(true);
  });
});

describe("the dashboard", () => {
  const dashboard = toDashboard(list, status, null);

  it("reports the backend's own counts, window and database state", () => {
    expect(dashboard.activeIncidents).toBe(list.counts.active);
    expect(dashboard.pastIncidents).toBe(list.counts.past);
    expect(dashboard.activeWindowMinutes).toBe(list.active_window_minutes);
    expect(dashboard.database).toBe("ok");
    expect(dashboard.recentIncidents.length).toBeLessThanOrEqual(5);
  });

  it("does not make up telemetry: there is no cluster, node, service, resource or topology data", () => {
    expect(dashboard.telemetry).toBeNull();
  });

  it("carries the activity it is given, and none when there is none", () => {
    expect(dashboard.activity).toBeNull();
    const feed = toActivity(detail.summary.incident_id, events);
    expect(toDashboard(list, status, feed).activity).toBe(feed);
  });

  it("does not claim a database state it was not told", () => {
    expect(toDashboard(list, null, null).database).toBeNull();
  });
});
