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
import {
  executeCampaignSend,
  getTargetPatientsForTenant,
} from "@/lib/crm/campaign-dispatch";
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
 * preference and isn't the right source for this. Real filtering runs
 * against `Patient.marketingOptOut` (default false). The actual filtering
 * logic lives in `@/lib/crm/campaign-dispatch` (a plain lib module, not a
 * server action) so the background worker can call it too, for the
 * scheduled-dispatch job (F-12) — see that file for why.
 */
export async function getTargetPatients(
  audience: CampaignAudience | string | null | undefined,
) {
  const ctx = await requireTenantContext();
  return getTargetPatientsForTenant(ctx.tenantId, audience);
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
    // Shared with the worker's scheduled-dispatch job (F-12) — see
    // @/lib/crm/campaign-dispatch for the claim semantics that keep a
    // manual click here and a worker-triggered scheduled send from ever
    // double-sending the same campaign.
    const result = await executeCampaignSend(ctx.tenant.id, input.campaignId);
    revalidatePath("/crm");
    return result;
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
