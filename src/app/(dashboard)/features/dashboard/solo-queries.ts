"use server";

/**
 * Solo-mode "Today" command center data.
 *
 * Built for the Solo-clinic redesign (see
 * claude/solo-clinic-futuristic-ai-redesign-proposal.md in the project docs).
 * Reuses the existing rule-based risk fields already maintained by
 * refreshPatientRiskScores (src/lib/recall/helpers.ts) rather than calling
 * the LLM-based predictNoShowRisk/predictChurnRisk synchronously on every
 * page load — those stay available as an on-demand "why flagged" follow-up,
 * not a page-load dependency, to keep this screen fast and cheap to render.
 *
 * Intentionally does not add any new Prisma model or migration: the
 * "needs attention" digest is computed from existing tables on each request.
 * For a one-doctor clinic this is a handful of indexed, tenant-scoped counts
 * — not worth caching yet. If/when this is extended to the "practice" tier
 * with higher appointment volume, revisit with a cached daily job (see the
 * proposal's §5.1/§6 note on reusing the worker pattern from F-12).
 */

import { startOfDay, endOfDay } from "date-fns";
import { db } from "@/lib/db";
import { requireTenantContext } from "@/lib/tenant/context";
import { getStoreDashboardStats } from "@/app/(dashboard)/features/dashboard/queries";
import { getTodaySession } from "@/app/(dashboard)/features/clinical/chair-setup-actions";

export type SoloAppointmentRow = {
  id: string;
  title: string;
  status: string;
  startTime: Date;
  patientId: string;
  patientName: string;
  noShowRisk: "LOW" | "MEDIUM" | "HIGH" | null;
};

export async function getSoloTodayAppointments(): Promise<SoloAppointmentRow[]> {
  const ctx = await requireTenantContext();
  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());

  const appointments = await db.appointment.findMany({
    where: {
      tenantId: ctx.tenantId,
      deletedAt: null,
      isBlock: false,
      startTime: { gte: todayStart, lte: todayEnd },
    },
    include: {
      patient: {
        select: { id: true, firstName: true, lastName: true, noShowRisk: true },
      },
    },
    orderBy: { startTime: "asc" },
  });

  return appointments
    .filter((a) => a.patient != null)
    .map((a) => ({
      id: a.id,
      title: a.title,
      status: a.status,
      startTime: a.startTime,
      patientId: a.patient!.id,
      patientName: `${a.patient!.firstName} ${a.patient!.lastName}`,
      noShowRisk: a.patient!.noShowRisk,
    }));
}

export type SoloChairStatus = "ready" | "in_progress" | "not_started";

export type SoloAttentionDigest = {
  overdueRecallCount: number;
  unacceptedPlanCount: number;
  highChurnRiskCount: number;
  lowStockCount: number;
  chairStatus: SoloChairStatus;
};

export async function getSoloAttentionDigest(): Promise<SoloAttentionDigest> {
  const ctx = await requireTenantContext();
  const now = new Date();

  const [overdueRecallCount, unacceptedPlanCount, highChurnRiskCount, storeStats, session] =
    await Promise.all([
      db.recall.count({
        where: {
          tenantId: ctx.tenantId,
          status: "PENDING",
          completedAt: null,
          dueDate: { lt: now },
        },
      }),
      db.treatmentPlan.count({
        where: { tenantId: ctx.tenantId, deletedAt: null, status: "PROPOSED" },
      }),
      db.patient.count({
        where: { tenantId: ctx.tenantId, deletedAt: null, churnRisk: "HIGH" },
      }),
      getStoreDashboardStats(ctx.tenantId),
      getTodaySession(),
    ]);

  let chairStatus: SoloChairStatus = "not_started";
  if (session) {
    const setups = session.chairSetups ?? [];
    if (setups.length > 0 && setups.every((s) => s.readyAt != null)) {
      chairStatus = "ready";
    } else if (setups.length > 0) {
      chairStatus = "in_progress";
    }
  }

  return {
    overdueRecallCount,
    unacceptedPlanCount,
    highChurnRiskCount,
    lowStockCount: storeStats.lowStockCount,
    chairStatus,
  };
}
