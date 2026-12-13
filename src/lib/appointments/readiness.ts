/**
 * Patient-readiness redesign (2026-12-13) — a nurse/front-desk-owned
 * sub-progression that lives entirely inside the existing ARRIVED
 * appointment status, rather than widening AppointmentStatus itself (see
 * the comment on Appointment.readinessStage in schema.prisma for why).
 *
 * "Checked in" is deliberately NOT one of these stages — the appointment's
 * own ARRIVED status already means exactly that, so adding a duplicate
 * CHECKED_IN sub-stage would just be two names for the same fact.
 */
export const READINESS_STAGES = [
  "CALLED_IN",
  "SEATED",
  "VITALS_TAKEN",
  "READY_FOR_DOCTOR",
] as const;

export type PatientReadinessStage = (typeof READINESS_STAGES)[number];

export const READINESS_STAGE_LABEL: Record<PatientReadinessStage, string> = {
  CALLED_IN: "Called in",
  SEATED: "Seated",
  VITALS_TAKEN: "Vitals taken",
  READY_FOR_DOCTOR: "Ready for doctor",
};

export function isValidReadinessStage(value: unknown): value is PatientReadinessStage {
  return (
    typeof value === "string" &&
    (READINESS_STAGES as readonly string[]).includes(value)
  );
}

/** The stage after `current` (or the first stage if none yet), capped at the last. */
export function nextReadinessStage(
  current: PatientReadinessStage | null | undefined,
): PatientReadinessStage {
  if (!current) return READINESS_STAGES[0];
  const idx = READINESS_STAGES.indexOf(current);
  if (idx < 0) return READINESS_STAGES[0];
  return READINESS_STAGES[Math.min(idx + 1, READINESS_STAGES.length - 1)];
}
