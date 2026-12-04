export type ClinicType = "solo" | "practice" | "group";

export function normalizeClinicType(value: string | null | undefined): ClinicType {
  if (value === "solo" || value === "practice" || value === "group") return value;
  return "practice";
}

export function isSoloClinic(clinicType: string | null | undefined): boolean {
  return normalizeClinicType(clinicType) === "solo";
}

/** Display label matching the in-app Solo/Enterprise mode wording (see clinic-type-toggle.tsx). */
export function getClinicTypeLabel(value: string | null | undefined): "Solo" | "Enterprise" {
  return isSoloClinic(value) ? "Solo" : "Enterprise";
}
