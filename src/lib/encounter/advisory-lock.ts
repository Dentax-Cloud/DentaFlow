/**
 * Builds the key used for the Postgres transaction-scoped advisory lock that
 * serializes concurrent encounter-creation attempts for the same
 * appointment (see createEncounterFromAppointment in lifecycle.ts). Kept as
 * a small pure function so the key format is independently unit-testable
 * without a database connection.
 */
export function encounterCreationLockKey(
  tenantId: string,
  appointmentId: string,
): string {
  return `encounter:${tenantId}:${appointmentId}`;
}
