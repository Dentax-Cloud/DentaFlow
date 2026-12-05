"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CampaignChannel, CampaignStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { createAction } from "@/lib/actions/safe-action";
import { assertPlanFeature } from "@/lib/features/gate";
import { requirePermission } from "@/lib/rbac/guard";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { tenantWhere } from "@/lib/tenant/scoped";
import { requireTenantContext } from "@/lib/tenant/context";
import { sendMail } from "@/lib/mail";
import { overdueRecallWhere } from "@/lib/recall/queue";
import type { CampaignAudience } from "./crm-types";

async function requireCrmPlan(ctx: Awaited<ReturnType<typeof import("@/lib/tenant/context").requireTenantContext>>) {
  await requirePermission(PERMISSIONS.crm.write);
  assertPlanFeature(ctx, "crm");
}

/**
 * Consent/opt-out filtering (F-12): the original audit's finding assumed
 * this should join against `ConsentRecord`, but that model is encounter-
 * scoped clinical/procedure consent (`encounterId`, `procedureLineId`) with
 * no `patientId` FK at all — it has no concept of a patient-level marketing
 * preference and isn't the right source for this. There is currently no
 * field anywhere on `Patient` for a marketing opt-out either (confirmed via
 * schema search), so there is nothing real to filter on yet. Filtering
 * `getTargetPatients` against a field that doesn't exist would either fail
 * or silently no-op, which is worse than being explicit about the gap: this
 * needs a small additive schema decision (e.g. `Patient.marketingOptOut
 * Boolean @default(false)`) before real filtering can be implemented, and
 * that's a migration — flagging for a go-ahead rather than guessing at the
 * field name/semantics and applying it unreviewed.
 */
export async function getTargetPatients(
  audience: CampaignAudience | string | null | undefined,
) {
  const ctx = await requireTenantContext();
  const tenantId = ctx.tenantId;
  const base = { tenantId, deletedAt: null, email: { not: null } };
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  switch (audience) {
    case "ACTIVE_PATIENTS":
      return db.patient.findMany({
        where: {
          ...base,
          lastVisitAt: { gte: sixMonthsAgo },
        },
      });
    case "OVERDUE_RECALL": {
      const recalls = await db.recall.findMany({
        where: overdueRecallWhere(tenantId),
        include: { patient: true },
      });
      const seen = new Set<string>();
      return recalls
        .map((r) => r.patient)
        .filter((p) => p.email && !p.deletedAt && !seen.has(p.id) && seen.add(p.id));
    }
    case "INACTIVE":
      return db.patient.findMany({
        where: {
          ...base,
          OR: [{ lastVisitAt: null }, { lastVisitAt: { lt: sixMonthsAgo } }],
        },
      });
    case "ALL_PATIENTS":
    default:
      return db.patient.findMany({ where: base });
  }
}

export async function countCampaignAudience(audience: CampaignAudience) {
  const patients = await getTargetPatients(audience);
  return patients.length;
}

const createCampaignSchema = z.object({
  name: z.string().min(1),
  channel: z.nativeEnum(CampaignChannel),
  targetAudience: z.string(),
  subject: z.string().optional(),
  body: z.string().min(1),
  scheduledAt: z.string().optional(),
});

export const createCampaign = createAction({
  schema: createCampaignSchema,
  permission: (ctx) => requireCrmPlan(ctx),
  handler: async (input, ctx) => {
    const campaign = await db.campaign.create({
      data: {
        tenantId: ctx.tenant.id,
        name: input.name,
        channel: input.channel,
        targetAudience: input.targetAudience,
        subject: input.subject,
        body: input.body,
        status: input.scheduledAt ? CampaignStatus.SCHEDULED : CampaignStatus.DRAFT,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : undefined,
      },
    });
    revalidatePath("/crm");
    return campaign;
  },
});

export const sendCampaign = createAction({
  schema: z.object({ campaignId: z.string() }),
  permission: (ctx) => requireCrmPlan(ctx),
  handler: async (input, ctx) => {
    const campaign = await db.campaign.findFirst({
      where: tenantWhere(ctx.tenant.id, { id: input.campaignId }),
    });
    if (!campaign) throw new Error("Campaign not found");

    const patients = await getTargetPatients(campaign.targetAudience);
    let sent = 0;
    const failures: Array<{ patientId: string; email: string | null; error: string }> = [];

    // Each recipient is isolated in its own try/catch: previously one bad
    // address or a transient mail-provider error partway through the list
    // threw out of the loop entirely, silently abandoning every remaining
    // recipient with no record of what was or wasn't sent. Now a failure is
    // tracked (both in the return value and as a "failed" CommunicationLog
    // row visible on the patient's own timeline) and the send continues.
    for (const patient of patients) {
      if (!patient.email) continue;
      try {
        if (campaign.channel === CampaignChannel.EMAIL) {
          await sendMail({
            to: patient.email,
            subject: campaign.subject ?? campaign.name,
            text: campaign.body,
          });
        }
        await db.communicationLog.create({
          data: {
            tenantId: ctx.tenant.id,
            patientId: patient.id,
            channel: campaign.channel,
            subject: campaign.name,
            body: campaign.body,
            status: "sent",
            campaignId: campaign.id,
          },
        });
        sent++;
      } catch (error) {
        failures.push({
          patientId: patient.id,
          email: patient.email,
          error: error instanceof Error ? error.message : "Unknown error",
        });
        await db.communicationLog
          .create({
            data: {
              tenantId: ctx.tenant.id,
              patientId: patient.id,
              channel: campaign.channel,
              subject: campaign.name,
              body: campaign.body,
              status: "failed",
              campaignId: campaign.id,
            },
          })
          .catch(() => null);
      }
    }

    await db.campaign.update({
      where: { id: campaign.id },
      data: {
        status: CampaignStatus.COMPLETED,
        sentAt: new Date(),
        sentCount: sent,
        recipientCount: patients.length,
      },
    });

    revalidatePath("/crm");
    return { sent, failed: failures.length, failures, total: patients.length };
  },
});

const recallActionSchema = z.object({ recallId: z.string() });

export const markRecallComplete = createAction({
  schema: recallActionSchema,
  permission: (ctx) => requireCrmPlan(ctx),
  handler: async (input, ctx) => {
    const recall = await db.recall.update({
      where: { id: input.recallId, tenantId: ctx.tenant.id },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    revalidatePath("/crm");
    revalidatePath("/crm/recalls");
    return recall;
  },
});

export const sendRecallReminder = createAction({
  schema: recallActionSchema,
  permission: (ctx) => requireCrmPlan(ctx),
  handler: async (input, ctx) => {
    const recall = await db.recall.findFirst({
      where: tenantWhere(ctx.tenant.id, { id: input.recallId }),
      include: { patient: true, tenant: true },
    });
    if (!recall?.patient.email) throw new Error("Patient has no email");

    await sendMail({
      to: recall.patient.email,
      subject: "Time for your dental checkup",
      text: `Dear ${recall.patient.firstName}, it's time for your routine dental checkup at ${recall.tenant.name}. Please call us to schedule your appointment.`,
    });

    const updated = await db.recall.update({
      where: { id: recall.id },
      data: { reminderSentAt: new Date() },
    });
    revalidatePath("/crm/recalls");
    return updated;
  },
});
