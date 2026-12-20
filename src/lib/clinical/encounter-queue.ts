import { db } from "@/lib/db";
import {
  clinicDateString,
  getClinicDayBounds,
  resolveClinicTimezone,
} from "@/lib/datetime/clinic-timezone";
import {
  isValidReadinessStage,
  type PatientReadinessStage,
} from "@/lib/appointments/readiness";

export type EncounterQueueRow = {
  id: string;
  patientId: string;
  patientName: string;
  status: string;
  startTime: string;
  chairName: string | null;
  doctorName: string | null;
  readinessStage: PatientReadinessStage | null;
};

export async function getEncounterQueueAppointments(
  tenantId: string,
  timezone?: string | null,
): Promise<EncounterQueueRow[]> {
  const tz = resolveClinicTimezone(timezone);
  const todayStr = clinicDateString(new Date(), tz);
  const { start, end } = getClinicDayBounds(todayStr, tz);

  const appointments = await db.appointment.findMany({
    where: {
      tenantId,
      deletedAt: null,
      isBlock: false,
      status: { in: ["ARRIVED", "IN_CHAIR"] },
      startTime: { gte: start, lte: end },
      patientId: { not: null },
    },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true } },
      chair: { select: { name: true } },
      doctor: {
        include: {
          user: { select: { firstName: true, lastName: true } },
        },
      },
    },
    orderBy: { startTime: "asc" },
  });

  type QueueAppointment = (typeof appointments)[number];

  const rows: EncounterQueueRow[] = appointments
    .filter((appt: QueueAppointment) => appt.patient)
    .map((appt: QueueAppointment) => {
      const patient = appt.patient!;
      const doctorName = appt.doctor?.user
        ? `Dr. ${appt.doctor.user.firstName ?? ""} ${appt.doctor.user.lastName ?? ""}`.trim()
        : null;
      return {
        id: appt.id,
        patientId: patient.id,
        patientName: `${patient.firstName} ${patient.lastName}`.trim(),
        status: appt.status,
        startTime: appt.startTime.toISOString(),
        chairName: appt.chair?.name ?? null,
        doctorName,
        readinessStage: isValidReadinessStage(appt.readinessStage)
          ? appt.readinessStage
          : null,
      };
    });

  // Ready-for-doctor patients surface first so a doctor glancing at this
  // panel sees who's actually waiting on them, not just who arrived first —
  // readinessStage was previously tracked end-to-end but never read here.
  return rows.sort((a, b) => {
    const aReady = a.readinessStage === "READY_FOR_DOCTOR" ? 0 : 1;
    const bReady = b.readinessStage === "READY_FOR_DOCTOR" ? 0 : 1;
    if (aReady !== bReady) return aReady - bReady;
    return a.startTime.localeCompare(b.startTime);
  });
}
