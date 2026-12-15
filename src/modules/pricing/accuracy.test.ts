import { describe, expect, it } from "vitest";
import { ALL_SERVICES, estimationAccuracy, type AccuracyRow } from "./accuracy";

const row = (serviceId: string | null, estimatedHours: number, actualHours: number, extra: Partial<AccuracyRow> = {}): AccuracyRow => ({
  serviceId,
  status: "delivered",
  billing: "one_time",
  estimatedHours,
  actualHours,
  ...extra,
});

describe("estimationAccuracy", () => {
  it("averages overruns per service and suggests a rounded risk", () => {
    const acc = estimationAccuracy([row("app", 20, 26), row("app", 30, 39), row("site", 10, 9)]);
    const app = acc.get("app")!;
    expect(app.projects).toBe(2);
    expect(app.avgOverrunPct).toBe(30);
    expect(app.suggestedRiskPct).toBe(30);
    expect(app.reliable).toBe(true);
    const site = acc.get("site")!;
    expect(site.avgOverrunPct).toBe(-10);
    expect(site.suggestedRiskPct).toBe(0);
    expect(site.reliable).toBe(false);
  });

  it("pools every finished project under ALL_SERVICES, including those without a service", () => {
    const acc = estimationAccuracy([row("app", 10, 12), row(null, 10, 14)]);
    expect(acc.get(ALL_SERVICES)!.projects).toBe(2);
    expect(acc.get(ALL_SERVICES)!.avgOverrunPct).toBe(30);
    expect(acc.get(ALL_SERVICES)!.worstOverrunPct).toBe(40);
  });

  it("ignores running, cancelled, monthly and unestimated projects", () => {
    const acc = estimationAccuracy([
      row("app", 10, 30, { status: "active" }),
      row("app", 10, 30, { status: "cancelled" }),
      row("app", 10, 30, { billing: "monthly" }),
      row("app", 0, 30),
    ]);
    expect(acc.size).toBe(0);
  });

  it("caps the suggestion at 100%", () => {
    expect(estimationAccuracy([row("x", 10, 40), row("x", 10, 35)]).get("x")!.suggestedRiskPct).toBe(100);
  });
});
