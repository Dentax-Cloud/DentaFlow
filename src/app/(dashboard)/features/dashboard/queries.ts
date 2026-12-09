import { db } from "@/lib/db";
import { startOfDay, endOfDay } from "date-fns";
import type { UserRole } from "@prisma/client";
import { normalizeDashboardRole } from "@/lib/rbac/permissions";
import { billedInvoiceWhere, reportRangeBounds, roundMoney } from "@/lib/reports/revenue";
import { computeChairUtilization } from "@/lib/scheduling/chair-utilization";

export async function getDashboardKPIs(tenantId: string) {
  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());
  const monthRange = reportRangeBounds("month");

  const [
    todayAppointments,
    completedToday,
    pendingInvoices,
    revenueThisMonth,
    totalChairs,
    inChairNow,
    patientCount,
    todaysChairAppointments,
    draftInvoiceStats,
  ] = await Promise.all([
    db.appointment.count({
      where: { tenantId, startTime: { gte: todayStart, lte: todayEnd }, deletedAt: null },
    }),
    db.appointment.count({
      where: {
        tenantId,
        startTime: { gte: todayStart, lte: todayEnd },
        status: "COMPLETED",
      },
    }),
    db.invoice.count({
      where: {
        tenantId,
        status: { in: ["SENT", "PARTIAL", "OVERDUE"] },
        deletedAt: null,
      },
    }),
    db.invoice.aggregate({
      where: billedInvoiceWhere(tenantId, monthRange.start, monthRange.end),
      _sum: { total: true },
    }),
    db.chair.count({ where: { tenantId, isActive: true } }),
    // "Occupied right now" is scoped to today's schedule — an appointment left in
    // IN_CHAIR from a past day (a stuck/abandoned visit) must not keep inflating
    // this count indefinitely.
    db.appointment.count({
      where: {
        tenantId,
        status: "IN_CHAIR",
        deletedAt: null,
        startTime: { gte: todayStart, lte: todayEnd },
      },
    }),
    db.patient.count({ where: { tenantId, deletedAt: null } }),
    // Booked-minutes for today's real, non-cancelled chair bookings — the same
    // definition Reports uses (bookedMinutes / availableMinutesPerChair), scoped
    // to "today" instead of a week/month, so Dashboard and Reports never disagree.
    db.appointment.findMany({
      where: {
        tenantId,
        deletedAt: null,
        isBlock: false,
        chairId: { not: null },
        startTime: { gte: todayStart, lte: todayEnd },
        status: { notIn: ["CANCELED", "NO_SHOW"] },
      },
      select: { startTime: true, endTime: true },
    }),
    // Drafts are deliberately excluded from "pending/outstanding" invoice
    // totals (a draft has no legal claim yet), but that exclusion must be
    // visible rather than silent — product audit finding: the headline number
    // looked like total unpaid revenue while quietly leaving out a growing
    // draft backlog.
    db.invoice.aggregate({
      where: { tenantId, status: "DRAFT", deletedAt: null },
      _count: true,
      _sum: { total: true },
    }),
  ]);

  // Time-windowed utilization (today), not an instantaneous occupancy snapshot.
  // null (not 0% or 100%) when there is no scheduled capacity to measure against —
  // the UI must render "N/A", never a misleading percentage. Formula lives in
  // computeChairUtilization so the zero-chairs/zero-booking edge cases are
  // independently unit-tested without a database.
  const bookedMinutesToday = todaysChairAppointments.reduce(
    (sum, a) => sum + (a.endTime.getTime() - a.startTime.getTime()) / (60 * 1000),
    0,
  );
  const chairUtilization = computeChairUtilization({
    totalChairs,
    hoursPerDay: 10,
    bookedMinutes: bookedMinutesToday,
  });

  const emergencyIntakes = await db.emergencyIntake.findMany({
    where: {
      tenantId,
      createdAt: { gte: todayStart, lte: todayEnd },
      status: { notIn: ["COMPLETED", "REFERRED"] },
    },
    select: { status: true, triageLevel: true },
  });

  return {
    todayAppointments,
    completedToday,
    pendingInvoices,
    draftInvoices: draftInvoiceStats._count,
    draftInvoicesTotal: roundMoney(Number(draftInvoiceStats._sum.total ?? 0)),
    revenueThisMonth: roundMoney(Number(revenueThisMonth._sum.total ?? 0)),
    chairUtilization,
    patientCount,
    inChairNow,
    totalChairs,
    emergencyWaiting: emergencyIntakes.filter((i) => i.status === "WAITING").length,
    emergencyImmediate: emergencyIntakes.filter((i) => i.triageLevel === "IMMEDIATE").length,
  };
}

export type TodayAppointmentRow = {
  id: string;
  title: string;
  status: string;
  startTime: Date;
  patientName: string;
  patientId: string;
};

export type StoreDashboardStats = {
  itemCount: number;
  lowStockCount: number;
  supplierCount: number;
  expiringBatchCount: number;
};

/** Inventory KPIs for the STORE dashboard (stock / reorder / suppliers / expiry). */
export async function getStoreDashboardStats(tenantId: string): Promise<StoreDashboardStats> {
  const expiryCutoff = new Date();
  expiryCutoff.setDate(expiryCutoff.getDate() + 30);

  const [itemCount, lowStockRows, supplierCount, expiringBatchCount] = await Promise.all([
    db.inventoryItem.count({ where: { tenantId, deletedAt: null } }),
    db.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count
      FROM "InventoryItem"
      WHERE "tenantId" = ${tenantId}
        AND "deletedAt" IS NULL
        AND quantity <= COALESCE("minStockAlert", "reorderLevel")
    `,
    db.supplier.count({ where: { tenantId } }),
    db.inventoryBatch.count({
      where: {
        tenantId,
        status: "ACTIVE",
        currentQty: { gt: 0 },
        expiryDate: { lte: expiryCutoff },
      },
    }),
  ]);

  return {
    itemCount,
    lowStockCount: lowStockRows[0]?.count ?? 0,
    supplierCount,
    expiringBatchCount,
  };
}

export async function getRoleDashboardExtras(
  tenantId: string,
  role: UserRole,
  staffMemberId: string | null,
) {
  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());
  const dashboardRole = normalizeDashboardRole(role);

  let doctorId: string | null = null;
  if (staffMemberId && dashboardRole === "DOCTOR") {
    const doctor = await db.doctor.findFirst({
      where: { tenantId, userId: staffMemberId },
      select: { id: true },
    });
    doctorId = doctor?.id ?? null;
  }

  const todayWhere = {
    tenantId,
    deletedAt: null,
    isBlock: false,
    startTime: { gte: todayStart, lte: todayEnd },
    ...(doctorId ? { doctorId } : {}),
  };

  const [todayList, waitingCount, pendingPlans, storeStats] = await Promise.all([
    db.appointment.findMany({
      where: todayWhere,
      include: { patient: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: { startTime: "asc" },
      take: 20,
    }),
    db.appointment.count({
      where: {
        tenantId,
        deletedAt: null,
        isBlock: false,
        startTime: { gte: todayStart, lte: todayEnd },
        status: { in: ["ARRIVED", "CONFIRMED"] },
      },
    }),
    db.treatmentPlan.count({
      where: {
        tenantId,
        deletedAt: null,
        status: { in: ["PROPOSED", "ACCEPTED", "IN_PROGRESS"] },
      },
    }),
    dashboardRole === "STORE"
      ? getStoreDashboardStats(tenantId)
      : Promise.resolve(null),
  ]);

  return {
    todayAppointments: todayList
      .filter((a) => a.patient != null)
      .map((a) => ({
      id: a.id,
      title: a.title,
      status: a.status,
      startTime: a.startTime,
      patientId: a.patient!.id,
      patientName: `${a.patient!.firstName} ${a.patient!.lastName}`,
    })),
    waitingCount,
    pendingTreatmentPlans: pendingPlans,
    storeStats,
  };
}
