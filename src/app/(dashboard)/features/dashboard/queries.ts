import { db } from "@/lib/db";
import { startOfDay, endOfDay } from "date-fns";
import { AppointmentStatus, type UserRole } from "@prisma/client";
import { normalizeDashboardRole } from "@/lib/rbac/permissions";
import { billedInvoiceWhere, reportRangeBounds, roundMoney } from "@/lib/reports/revenue";
import { computeChairUtilization } from "@/lib/scheduling/chair-utilization";
import { getChairStatus } from "@/lib/chair-setup/helpers";
import type { ChairDisplayStatus } from "@/lib/chair-setup/types";
import { isLowStock, reorderAt } from "@/lib/inventory/inventory-list-filters";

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

export type NurseMedicalAlertRow = {
  patientId: string;
  patientName: string;
  appointmentTime: Date;
  status: string;
  allergies: string[];
};

export type NurseChairStatusRow = {
  chairId: string;
  chairName: string;
  status: ChairDisplayStatus;
  /**
   * Chair-ready redesign (2026-12-13) — whether today's chair-prep checklist
   * (ChairPrepDay, item #46) has been ticked for this chair, separate from
   * `status`. A chair's ChairDaySetup already flips to ACTIVE the moment the
   * setup wizard finishes (before the nurse has physically checked the tray),
   * so `status === "READY"` on its own doesn't mean the tray was confirmed —
   * this flag is what actually changes once the nurse finishes the
   * checklist, without altering getChairStatus()'s shared state machine
   * (also used by the Chair Setup page) or its ChairDisplayStatus values.
   */
  trayConfirmed: boolean;
};

export type NurseDashboardTasks = {
  sessionOpen: boolean;
  chairs: NurseChairStatusRow[];
  notSetupCount: number;
  readyCount: number;
  inUseCount: number;
  sterilization: {
    pendingCount: number;
    failedCount: number;
    passedTodayCount: number;
  };
  lowStock: {
    count: number;
    topItems: Array<{ id: string; name: string; quantity: number; reorderAt: number }>;
  };
  medicalAlerts: NurseMedicalAlertRow[];
};

/**
 * Item: nurse-dashboard redesign (2026-12-13), Priority 1 scope — turns the
 * nurse dashboard from three passive stat cards into task cards backed by
 * data that already exists (chair prep from item #46, sterilization from
 * item #63, inventory reorder levels, Patient.allergies). Reuses
 * getChairStatus() from chair-setup/helpers.ts — the exact same state
 * machine the Chair Setup page itself uses — rather than inventing a second
 * one, so "Ready"/"In use"/"Not set up" mean the same thing in both places.
 */
async function getNurseDashboardTasks(
  tenantId: string,
  todayStart: Date,
  todayEnd: Date,
): Promise<NurseDashboardTasks> {
  const todayIso = todayStart.toISOString().split("T")[0];

  const [session, chairs, todayChairAppointments, sterilizationPassed, sterilizationFailed, pendingSterilizationLines, lowStockItems, lowStockCount, todayPreppedChairs] =
    await Promise.all([
      db.daySession.findFirst({
        where: { tenantId, sessionDate: todayIso, branchId: null },
        include: { chairSetups: true },
      }),
      db.chair.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, name: true, status: true },
        orderBy: { number: "asc" },
      }),
      db.appointment.findMany({
        where: {
          tenantId,
          deletedAt: null,
          isBlock: false,
          chairId: { not: null },
          startTime: { gte: todayStart, lte: todayEnd },
        },
        select: { chairId: true, status: true },
      }),
      db.sterilizationLog.count({
        where: { tenantId, passed: true, loggedAt: { gte: todayStart, lte: todayEnd } },
      }),
      db.sterilizationLog.count({
        where: { tenantId, passed: false, loggedAt: { gte: todayStart, lte: todayEnd } },
      }),
      db.encounterProcedureLine.count({
        where: {
          tenantId,
          status: { in: ["planned", "in_progress"] },
          encounter: { startedAt: { gte: todayStart, lte: todayEnd } },
          sterilizationLogs: { none: {} },
        },
      }),
      db.inventoryItem.findMany({
        where: { tenantId, deletedAt: null },
        select: {
          id: true,
          name: true,
          sku: true,
          quantity: true,
          reorderLevel: true,
          minStockAlert: true,
        },
      }),
      db.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count
        FROM "InventoryItem"
        WHERE "tenantId" = ${tenantId}
          AND "deletedAt" IS NULL
          AND quantity <= COALESCE("minStockAlert", "reorderLevel")
      `,
      db.chairPrepDay.findMany({
        where: { tenantId, prepDate: todayIso, preparedAt: { not: null } },
        select: { chairId: true },
      }),
    ]);

  const trayConfirmedChairIds = new Set(todayPreppedChairs.map((p) => p.chairId));

  const inChairByChair = new Map<string, boolean>();
  for (const appt of todayChairAppointments) {
    if (!appt.chairId) continue;
    if (appt.status === AppointmentStatus.IN_CHAIR) inChairByChair.set(appt.chairId, true);
  }

  const setupByChair = new Map<string, { status: string }>(
    (session?.chairSetups ?? []).map((s) => [s.chairId, { status: s.status }]),
  );

  let notSetupCount = 0;
  let readyCount = 0;
  let inUseCount = 0;
  const chairRows: NurseChairStatusRow[] = chairs.map((chair) => {
    const setup = setupByChair.get(chair.id) ?? null;
    const status = getChairStatus({
      chairStatus: chair.status,
      sessionStatus: session?.status ?? null,
      setup: setup ? { status: setup.status } : null,
      hasActivePatient: inChairByChair.get(chair.id) ?? false,
    });
    if (status === "NOT_SETUP" || status === "SETTING_UP") notSetupCount += 1;
    else if (status === "READY") readyCount += 1;
    else if (status === "IN_USE") inUseCount += 1;
    return {
      chairId: chair.id,
      chairName: chair.name,
      status,
      trayConfirmed: trayConfirmedChairIds.has(chair.id),
    };
  });

  // Reuses the same isLowStock()/reorderAt() the Inventory list itself uses
  // (inventory-list-filters.ts), so "low stock" means the exact same thing on
  // this dashboard card as it does on the Inventory page — not a second,
  // independently-maintained threshold. The $queryRaw count above applies the
  // identical COALESCE(minStockAlert, reorderLevel) rule in SQL.
  const lowStockTop = lowStockItems
    .filter((i) => isLowStock({ ...i, category: null }))
    // Most-critical first (furthest below its reorder point).
    .sort((a, b) => a.quantity - reorderAt(a) - (b.quantity - reorderAt(b)))
    .slice(0, 5)
    .map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      reorderAt: reorderAt(i),
    }));

  return {
    sessionOpen: session?.status === "OPEN",
    chairs: chairRows,
    notSetupCount,
    readyCount,
    inUseCount,
    sterilization: {
      pendingCount: pendingSterilizationLines,
      failedCount: sterilizationFailed,
      passedTodayCount: sterilizationPassed,
    },
    lowStock: {
      count: lowStockCount[0]?.count ?? 0,
      topItems: lowStockTop,
    },
    medicalAlerts: [],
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

  const [todayList, waitingCount, pendingPlans, storeStats, nurseTasks] = await Promise.all([
    db.appointment.findMany({
      where: todayWhere,
      include: {
        patient: {
          select: { id: true, firstName: true, lastName: true, allergies: true },
        },
      },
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
    dashboardRole === "NURSE"
      ? getNurseDashboardTasks(tenantId, todayStart, todayEnd).catch(() => null)
      : Promise.resolve(null),
  ]);

  const medicalAlerts: NurseMedicalAlertRow[] = nurseTasks
    ? todayList
        .filter(
          (a) =>
            a.patient &&
            a.patient.allergies.length > 0 &&
            !["COMPLETED", "CANCELED", "NO_SHOW"].includes(a.status),
        )
        .map((a) => ({
          patientId: a.patient!.id,
          patientName: `${a.patient!.firstName} ${a.patient!.lastName}`,
          appointmentTime: a.startTime,
          status: a.status,
          allergies: a.patient!.allergies,
        }))
    : [];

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
    nurseTasks: nurseTasks ? { ...nurseTasks, medicalAlerts } : null,
  };
}
