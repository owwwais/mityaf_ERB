import { describe, expect, it } from "vitest";
import { currentPhase, goalProgress, PLAN_GOALS, type AutoMetric } from "./goals";

const metrics: Record<AutoMetric, number> = { revenue_30d: 3000, mrr: 0, cash: 12000, paying_clients: 2, delivered_projects: 1, active_subscriptions: 0 };

describe("goalProgress", () => {
  it("reads automatic metrics from the data", () => {
    const p = goalProgress({ phase: 1, metric: "revenue_30d", target: 5000, current: 0, done: false }, metrics);
    expect(p).toMatchObject({ value: 3000, target: 5000, ratio: 0.6, achieved: false, unit: "money", auto: true });
  });
  it("is achieved once the metric reaches the target", () => {
    expect(goalProgress({ phase: 1, metric: "paying_clients", target: 2, current: 0, done: false }, metrics).achieved).toBe(true);
  });
  it("uses the typed value for manual goals", () => {
    const p = goalProgress({ phase: 2, metric: "manual", target: 5, current: 2, done: false }, metrics);
    expect(p).toMatchObject({ value: 2, ratio: 0.4, achieved: false, auto: false });
  });
  it("treats milestones as done or not", () => {
    expect(goalProgress({ phase: 2, metric: "milestone", target: null, current: 0, done: true }, metrics)).toMatchObject({ ratio: 1, achieved: true });
    expect(goalProgress({ phase: 2, metric: "milestone", target: null, current: 0, done: false }, metrics).achieved).toBe(false);
  });
  it("never achieves a goal without a target, and caps the ratio", () => {
    expect(goalProgress({ phase: 1, metric: "cash", target: 0, current: 0, done: false }, metrics).achieved).toBe(false);
    expect(goalProgress({ phase: 1, metric: "cash", target: 1000, current: 0, done: false }, metrics).ratio).toBe(1);
  });
});

describe("currentPhase", () => {
  it("is the first phase with an open goal", () => {
    expect(currentPhase([{ phase: 1, achieved: true }, { phase: 2, achieved: false }, { phase: 3, achieved: false }])).toBe(2);
  });
  it("stays on the last phase when everything is done, and starts at 1 with no goals", () => {
    expect(currentPhase([{ phase: 1, achieved: true }, { phase: 2, achieved: true }])).toBe(2);
    expect(currentPhase([])).toBe(1);
  });
});

describe("PLAN_GOALS", () => {
  it("covers the three phases of the Notion plan", () => {
    expect(new Set(PLAN_GOALS.map((g) => g.phase))).toEqual(new Set([1, 2, 3]));
    expect(PLAN_GOALS.find((g) => g.metric === "revenue_30d")?.target).toBe(5000);
  });
});
