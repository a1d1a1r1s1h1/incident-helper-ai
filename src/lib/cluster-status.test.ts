import { describe, expect, it } from "vitest";
import { clusterStatus } from "./cluster-status";

const now = Date.parse("2026-11-12T22:00:00Z");
describe("clusterStatus", () => {
  it("is connected when the newest log is under 5 minutes old", () => {
    expect(clusterStatus(new Date(now - 40_000), now)).toEqual({ kind: "connected", label: "Connected · last log 40s ago" });
  });
  it("is waiting when the newest log is 5 minutes or older", () => {
    expect(clusterStatus(new Date(now - 5 * 60_000), now).kind).toBe("waiting");
    expect(clusterStatus(new Date(now - 2 * 3600_000), now).label).toBe("Waiting for logs · last log 2h ago");
  });
  it("is not connected without logs", () => {
    expect(clusterStatus(null, now)).toEqual({ kind: "none", label: "Not connected" });
  });
});
