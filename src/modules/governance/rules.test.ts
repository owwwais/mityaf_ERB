import { describe, expect, it } from "vitest";
import { canDecide, expenseFingerprint, expenseNeedsApproval, gatePasses, gateState, quoteApprovalReasons, quoteFingerprint } from "./rules";

describe("quoteApprovalReasons", () => {
  it("flags a margin under the minimum", () => {
    expect(quoteApprovalReasons({ price: 8000, marginPct: 18 }, 30, "normal")).toEqual(["low_margin"]);
  });
  it("tolerates rounding right at the minimum", () => {
    expect(quoteApprovalReasons({ price: 8000, marginPct: 29.96 }, 30, "free")).toEqual([]);
    expect(quoteApprovalReasons({ price: 8000, marginPct: 30 }, 30, "free")).toEqual([]);
  });
  it("flags a full schedule, alone or with low margin", () => {
    expect(quoteApprovalReasons({ price: 8000, marginPct: 40 }, 30, "full")).toEqual(["over_capacity"]);
    expect(quoteApprovalReasons({ price: 8000, marginPct: 10 }, 30, "full")).toEqual(["low_margin", "over_capacity"]);
  });
  it("ignores an empty quote", () => {
    expect(quoteApprovalReasons({ price: 0, marginPct: 0 }, 30, "free")).toEqual([]);
  });
});

describe("expenseNeedsApproval", () => {
  it("uses the threshold inclusively and treats 0 as off", () => {
    expect(expenseNeedsApproval(500, 500)).toBe(true);
    expect(expenseNeedsApproval(499.99, 500)).toBe(false);
    expect(expenseNeedsApproval(99_999, 0)).toBe(false);
  });
});

describe("gateState", () => {
  const fp = quoteFingerprint({ price: 8000, marginPct: 18 });
  it("is clear when nothing is required", () => {
    expect(gateState([], null, fp)).toBe("clear");
    expect(gatePasses("clear")).toBe(true);
  });
  it("requires a request when none exists", () => {
    expect(gateState(["low_margin"], null, fp)).toBe("required");
  });
  it("follows the latest decision for the same fingerprint", () => {
    expect(gateState(["low_margin"], { status: "pending", fingerprint: fp }, fp)).toBe("pending");
    expect(gateState(["low_margin"], { status: "approved", fingerprint: fp }, fp)).toBe("approved");
    expect(gatePasses("approved")).toBe(true);
    expect(gatePasses("pending")).toBe(false);
  });
  it("drops an approval once the price changes", () => {
    const old = quoteFingerprint({ price: 7500, marginPct: 14 });
    expect(gateState(["low_margin"], { status: "approved", fingerprint: old }, fp)).toBe("required");
  });
  it("fingerprints round away float noise", () => {
    expect(quoteFingerprint({ price: 8000.004, marginPct: 18.04 })).toBe(quoteFingerprint({ price: 8000, marginPct: 18 }));
    expect(expenseFingerprint(1200.001)).toBe("1200");
  });
});

describe("canDecide", () => {
  const pending = { status: "pending" as const, requestedBy: "u1" };
  it("lets the other partner decide", () => {
    expect(canDecide(pending, "u2", 1)).toEqual({ ok: true, self: false });
  });
  it("stops the requester from approving their own request", () => {
    expect(canDecide(pending, "u1", 1).ok).toBe(false);
  });
  it("allows self-approval only when no other account exists", () => {
    expect(canDecide(pending, "u1", 0)).toEqual({ ok: true, self: true });
  });
  it("refuses a request that was already decided", () => {
    expect(canDecide({ status: "approved", requestedBy: "u1" }, "u2", 1).ok).toBe(false);
  });
});
