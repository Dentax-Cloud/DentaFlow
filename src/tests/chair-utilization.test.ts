import { describe, expect, it } from "vitest";
import { computeChairUtilization } from "@/lib/scheduling/chair-utilization";

describe("computeChairUtilization", () => {
  it("returns null when no chairs are configured, never 0%", () => {
    const result = computeChairUtilization({
      totalChairs: 0,
      hoursPerDay: 10,
      bookedMinutes: 0,
    });
    expect(result).toBeNull();
  });

  it("returns 0% when chairs exist but nothing is booked", () => {
    const result = computeChairUtilization({
      totalChairs: 3,
      hoursPerDay: 10,
      bookedMinutes: 0,
    });
    expect(result).toBe(0);
  });

  it("computes a proportional percentage for a partially booked day", () => {
    // 1 chair * 10h * 60 = 600 available minutes; 300 booked = 50%
    const result = computeChairUtilization({
      totalChairs: 1,
      hoursPerDay: 10,
      bookedMinutes: 300,
    });
    expect(result).toBe(50);
  });

  it("clamps at 100% even when bookings exceed nominal capacity (overlaps/overtime)", () => {
    const result = computeChairUtilization({
      totalChairs: 1,
      hoursPerDay: 10,
      bookedMinutes: 10_000,
    });
    expect(result).toBe(100);
  });

  it("scales available capacity with the number of chairs", () => {
    // 2 chairs * 10h * 60 = 1200 available minutes; 600 booked = 50%
    const result = computeChairUtilization({
      totalChairs: 2,
      hoursPerDay: 10,
      bookedMinutes: 600,
    });
    expect(result).toBe(50);
  });
});
