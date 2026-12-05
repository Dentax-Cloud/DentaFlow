/**
 * Pure, dependency-free chair-utilization formula shared by anything that needs
 * to turn "chairs configured" + "minutes booked today" into a utilization
 * percentage. Extracted out of the Dashboard KPI query so the zero-chairs and
 * zero-vs-nonzero-booking edge cases are independently unit-testable without a
 * database.
 *
 * Returns null (never 0% or 100%) when there is no scheduled capacity to
 * measure against — callers must render "N/A", not a misleading percentage.
 */
export function computeChairUtilization(input: {
  totalChairs: number;
  hoursPerDay: number;
  bookedMinutes: number;
}): number | null {
  const { totalChairs, hoursPerDay, bookedMinutes } = input;
  if (totalChairs <= 0) return null;

  const availableMinutes = totalChairs * hoursPerDay * 60;
  if (availableMinutes <= 0) return null;

  return Math.min(100, Math.round((bookedMinutes / availableMinutes) * 100));
}
