import { describe, expect, it } from "vitest";
import { computeAnalyticsAnomalyFlags } from "@/lib/ai/analytics-anomaly-flags";

describe("computeAnalyticsAnomalyFlags", () => {
  it("flags nonzero chair utilization reported alongside zero appointments", () => {
    const flags = computeAnalyticsAnomalyFlags({
      todayAppointments: 0,
      chairUtilization: 100,
    });
    expect(flags).toHaveLength(1);
    expect(flags[0]).toContain("Chair utilization is reported as 100%");
    expect(flags[0]).toContain("zero appointments");
  });

  it("flags a null chair utilization (no chairs configured)", () => {
    const flags = computeAnalyticsAnomalyFlags({
      todayAppointments: 3,
      chairUtilization: null,
    });
    expect(flags).toHaveLength(1);
    expect(flags[0]).toContain("No active chairs are configured");
  });

  it("returns no flags for a normal, consistent day", () => {
    const flags = computeAnalyticsAnomalyFlags({
      todayAppointments: 5,
      chairUtilization: 42,
    });
    expect(flags).toHaveLength(0);
  });

  it("returns no flags when both appointments and utilization are legitimately zero", () => {
    const flags = computeAnalyticsAnomalyFlags({
      todayAppointments: 0,
      chairUtilization: 0,
    });
    expect(flags).toHaveLength(0);
  });
});
