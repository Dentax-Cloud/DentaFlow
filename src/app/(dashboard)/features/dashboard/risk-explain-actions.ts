"use server";

/**
 * On-demand "why is this patient flagged" expansion (Solo proposal, question
 * 5). Wires the existing, previously-dormant LLM-based predictNoShowRisk/
 * predictChurnRisk (src/lib/ai/predict-no-show.ts, predict-churn.ts) in as a
 * per-click explanation on top of the rule-based badges already shown in the
 * UI (Patient.noShowRisk/churnRisk, populated by refreshPatientRiskScores) --
 * never on page load, so there is no synchronous LLM call in any page's
 * render path. A click here is a single LLM call; nothing here writes to the
 * Patient record or changes the rule-based badge itself.
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { createAction } from "@/lib/actions/safe-action";
import { requirePermission } from "@/lib/rbac/guard";
import { requireFeature } from "@/lib/features/gate";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { tenantWhere } from "@/lib/tenant/scoped";
import { predictNoShowRisk, predictChurnRisk } from "@/lib/ai";

const aiGate = async () => {
  await requireFeature("aiEnabled");
  return requirePermission(PERMISSIONS.ai.use);
};

export const explainAppointmentNoShowRisk = createAction({
  schema: z.object({ appointmentId: z.string().min(1) }),
  permission: aiGate,
  handler: async ({ appointmentId }, ctx) => {
    const appointment = await db.appointment.findFirst({
      where: tenantWhere(ctx.tenantId, { id: appointmentId }),
      select: { id: true, patientId: true, startTime: true },
    });
    if (!appointment) throw new Error("Appointment not found");
    if (!appointment.patientId) throw new Error("This appointment has no linked patient");

    const [totalAppointments, noShows, cancellations] = await Promise.all([
      db.appointment.count({
        where: tenantWhere(ctx.tenantId, { patientId: appointment.patientId }),
      }),
      db.appointment.count({
        where: tenantWhere(ctx.tenantId, {
          patientId: appointment.patientId,
          status: "NO_SHOW",
        }),
      }),
      db.appointment.count({
        where: tenantWhere(ctx.tenantId, {
          patientId: appointment.patientId,
          status: "CANCELED",
        }),
      }),
    ]);

    return predictNoShowRisk({
      totalAppointments,
      noShows,
      cancellations,
      dayOfWeek: appointment.startTime.toLocaleDateString("en-US", { weekday: "long" }),
      hour: appointment.startTime.getHours(),
      patientNoShowHistory: noShows,
    });
  },
});

export const explainPatientChurnRisk = createAction({
  schema: z.object({ patientId: z.string().min(1) }),
  permission: aiGate,
  handler: async ({ patientId }, ctx) => {
    const patient = await db.patient.findFirst({
      where: tenantWhere(ctx.tenantId, { id: patientId, deletedAt: null }),
      select: { id: true },
    });
    if (!patient) throw new Error("Patient not found");

    const [lastCompleted, visitsPastYear, unpaidTotal, missedRecalls] = await Promise.all([
      db.appointment.findFirst({
        where: tenantWhere(ctx.tenantId, { patientId, status: "COMPLETED" }),
        orderBy: { startTime: "desc" },
        select: { startTime: true },
      }),
      db.appointment.count({
        where: tenantWhere(ctx.tenantId, {
          patientId,
          status: "COMPLETED",
          startTime: { gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) },
        }),
      }),
      db.invoice.aggregate({
        where: tenantWhere(ctx.tenantId, {
          patientId,
          status: { in: ["SENT", "PARTIAL", "OVERDUE"] },
        }),
        _sum: { total: true },
      }),
      db.recall.count({
        where: tenantWhere(ctx.tenantId, {
          patientId,
          status: "PENDING",
          completedAt: null,
          dueDate: { lt: new Date() },
        }),
      }),
    ]);

    const lastVisitDaysAgo = lastCompleted
      ? Math.round((Date.now() - lastCompleted.startTime.getTime()) / (24 * 60 * 60 * 1000))
      : 9999;

    return predictChurnRisk({
      lastVisitDaysAgo,
      missedRecalls,
      outstandingBalance: Number(unpaidTotal._sum.total ?? 0),
      visitFrequencyPerYear: visitsPastYear,
    });
  },
});
