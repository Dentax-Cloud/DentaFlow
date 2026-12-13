"use server";

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { startOfDay, endOfDay } from "date-fns";
import { requireTenantContext } from "@/lib/tenant/context";
import { requirePermission } from "@/lib/rbac/guard";
import { PERMISSIONS } from "@/lib/rbac/permissions";

/**
 * Nurse-dashboard redesign, Priority 2 — free-text staff-to-staff handover
 * notes ("Dr Ahmed: patient anxious, administer topical first"). Gated on
 * clinical_assist.write (ADMIN/DOCTOR/NURSE per the permission matrix — the
 * exact roles that actually hand patients off to one another during a day;
 * RECEPTIONIST/FINANCE/STORE have no reason to see or write these).
 *
 * Deliberately not scoped to the encounter-spine feature flag the way the
 * clinical-chart actions are: this is a general dashboard communication
 * feature, not specific to the spine workspace, so a tenant without that
 * flag enabled should still get it.
 */

export type HandoverNoteRow = {
  id: string;
  body: string;
  createdAt: string;
  authorName: string | null;
  patientName: string | null;
  acknowledgedAt: string | null;
};

const MAX_NOTE_LENGTH = 1000;

export async function getTodayHandoverNotes(): Promise<HandoverNoteRow[]> {
  const ctx = await requireTenantContext();
  await requirePermission(PERMISSIONS.clinical_assist.write);

  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());

  const notes = await db.handoverNote.findMany({
    where: { tenantId: ctx.tenantId, createdAt: { gte: todayStart, lte: todayEnd } },
    include: {
      author: { select: { firstName: true, lastName: true } },
      patient: { select: { firstName: true, lastName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  return notes.map((n) => ({
    id: n.id,
    body: n.body,
    createdAt: n.createdAt.toISOString(),
    authorName: n.author
      ? [n.author.firstName, n.author.lastName].filter(Boolean).join(" ") || null
      : null,
    patientName: n.patient
      ? [n.patient.firstName, n.patient.lastName].filter(Boolean).join(" ")
      : null,
    acknowledgedAt: n.acknowledgedAt ? n.acknowledgedAt.toISOString() : null,
  }));
}

export async function createHandoverNote(input: {
  body: string;
  patientId?: string;
  appointmentId?: string;
}) {
  const ctx = await requireTenantContext();
  await requirePermission(PERMISSIONS.clinical_assist.write);

  const body = input.body.trim();
  if (!body) {
    return { success: false as const, error: "Note can't be empty." };
  }
  if (body.length > MAX_NOTE_LENGTH) {
    return {
      success: false as const,
      error: `Note is too long (max ${MAX_NOTE_LENGTH} characters).`,
    };
  }

  await db.handoverNote.create({
    data: {
      tenantId: ctx.tenantId,
      authorStaffId: ctx.staffMember?.id ?? null,
      body,
      patientId: input.patientId ?? null,
      appointmentId: input.appointmentId ?? null,
    },
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/doctor");
  return { success: true as const };
}

export async function acknowledgeHandoverNote(noteId: string) {
  const ctx = await requireTenantContext();
  await requirePermission(PERMISSIONS.clinical_assist.write);

  const note = await db.handoverNote.findFirst({
    where: { id: noteId, tenantId: ctx.tenantId },
    select: { id: true },
  });
  if (!note) {
    return { success: false as const, error: "Note not found." };
  }

  await db.handoverNote.update({
    where: { id: noteId },
    data: { acknowledgedAt: new Date(), acknowledgedByStaffId: ctx.staffMember?.id ?? null },
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/doctor");
  return { success: true as const };
}
