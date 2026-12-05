/**
 * Pure, dependency-free data-quality checks for dashboard/report KPIs before
 * they reach the AI insight generator. Kept separate from the API route so
 * these specific checks are independently unit-testable.
 *
 * This exists because of a confirmed product-audit finding: a dashboard with
 * zero recorded appointments but a nonzero (or undefined) chair-utilization
 * figure was previously summarized by the AI as "chairs being optimally
 * used" — i.e. an anomalous/inconsistent metric was read back as confident
 * operational praise. These flags are surfaced to the model explicitly so it
 * is told to call out the inconsistency instead of interpreting it.
 */
export function computeAnalyticsAnomalyFlags(input: {
  todayAppointments: number;
  chairUtilization: number | null;
}): string[] {
  const flags: string[] = [];

  if (
    input.todayAppointments === 0 &&
    input.chairUtilization !== null &&
    input.chairUtilization > 0
  ) {
    flags.push(
      `Chair utilization is reported as ${input.chairUtilization}% even though zero appointments were recorded for this period — this is very likely stale or inconsistent data, not real activity.`,
    );
  }

  if (input.chairUtilization === null) {
    flags.push(
      "No active chairs are configured for this clinic, so chair utilization is not applicable.",
    );
  }

  return flags;
}
