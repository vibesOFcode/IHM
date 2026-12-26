import { describe, expect, it } from "vitest";
import {
  isAcceptanceDateRangeInvalid,
  updateAcceptanceFilterFromEvent,
} from "../src/components/admin/AdminAcceptanceView";

describe("A04 acceptance filter change handling", () => {
  it.each([
    ["agent", "agent-42"],
    ["dossier type", "reclamation"],
    ["start date", "2026-12-01"],
    ["end date", "2026-12-25"],
  ])("captures the %s value before a deferred state update", (_filter, value) => {
    const event = { currentTarget: { value } };
    let applyUpdate = (previous: string) => previous;

    updateAcceptanceFilterFromEvent(event, (capturedValue) => {
      applyUpdate = (previous) => `${previous}|${capturedValue}`;
    });

    Object.defineProperty(event, "currentTarget", { value: null });
    expect(applyUpdate("unchanged")).toBe(`unchanged|${value}`);
  });
});

describe("A04 acceptance date range validation", () => {
  it("rejects a start date after the exclusive end date", () => {
    expect(isAcceptanceDateRangeInvalid("2026-12-27", "2026-12-26")).toBe(true);
  });

  it("rejects an empty interval and permits an open boundary", () => {
    expect(isAcceptanceDateRangeInvalid("2026-12-26", "2026-12-26")).toBe(true);
    expect(isAcceptanceDateRangeInvalid("2026-12-26", "")).toBe(false);
    expect(isAcceptanceDateRangeInvalid("", "2026-12-26")).toBe(false);
  });
});
