/**
 * Shared CRM campaign dispatch logic (F-12). Deliberately kept as a plain
 * `@/lib` module with no "use server" directive so it can be imported both
 * from the request-scoped server action (`features/crm/actions.ts`, for the
 * manual "Send now" button) and from the background worker process
 * (`src/worker/worker.ts`, for scheduled dispatch) — the worker runs as a
 * standalone Node process outside the Next.js build pipeline and cannot
 * import "use server" action files (those rely on Next's server-action
 * compilation/manifest, which the worker process never goes through).
 *
 * `tenantId` is always passed explicitly rather than resolved via
 * `requireTenantContext()`, since the worker has no request/session context
 * to resolve it from.
 */
import { CampaignChannel, CampaignStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { assertPlanFeature } from "@/lib/features/gate";
import { tenantWhere } from "@/lib/tenant/scoped";
import { sendMail } from "@/lib/mail";
import { overdueRecallWhere } from "@/lib/recall/queue";
import type { CampaignAudience } from "@/app/(dashboard)/features/crm/crm-types";

/**
 * Consent/opt-out filtering (F-12): real filtering runs against
 * `Patient.marketingOptOut` (default false). A patient who has opted out is
 * excluded from every audience below, including OVERDUE_RECALL (which
 * doesn't go through `base` since it starts from `Recall` rows and includes
 * each patient directly).
 */
export async function getTargetPatientsForTenant(
  tenantId: string,
  audience: CampaignAudience | string | null | undefined,
) {
  const base = { tenantId, deletedAt: null, email: { not: null }, marketingOptOut: false };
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
        .filter(
          (p) =>
            p.email &&
            !p.deletedAt &&
            !p.marketingOptOut &&
            !seen.has(p.id) &&
            seen.add(p.id),
        );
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

export class CampaignDispatchSkippedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CampaignDispatchSkippedError";
  }
}

/**
 * Sends a campaign's outstanding recipients and finalizes its status.
 * Shared by the manual "Send now" action (campaigns in DRAFT or SCHEDULED)
 * and the worker's scheduled-dispatch job (campaigns in SCHEDULED whose
 * `scheduledAt` has passed) — see F-12.
 *
 * Atomically claims the campaign first (`status: DRAFT|SCHEDULED -> RUNNING`
 * via a conditional `updateMany`) so a manual click and the worker's poll
 * racing on the same campaign can never both send it twice. A campaign
 * that's already RUNNING or COMPLETED throws `CampaignDispatchSkippedError`
 * rather than silently no-oping, so callers can tell "already handled"
 * apart from a real failure.
 */
export async function executeCampaignSend(tenantId: string, campaignId: string) {
  const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error("Tenant not found");
  // Re-checked here (not just at the action-permission layer) because the
  // worker path never goes through `requireCrmPlan` — if a tenant's plan
  // lapsed between scheduling and dispatch, this stops the send rather than
  // bypassing the paywall. The campaign is left SCHEDULED (not claimed), so
  // it's retried on the next poll if the tenant re-subscribes.
  assertPlanFeature({ isSuperAdmin: false, tenant }, "crm");

  const claimed = await db.campaign.updateMany({
    where: {
      id: campaignId,
      tenantId,
      status: { in: [CampaignStatus.DRAFT, CampaignStatus.SCHEDULED] },
    },
    data: { status: CampaignStatus.RUNNING },
  });
  if (claimed.count === 0) {
    throw new CampaignDispatchSkippedError(
      "Campaign already sent or currently sending",
    );
  }

  const campaign = await db.campaign.findFirst({
    where: tenantWhere(tenantId, { id: campaignId }),
  });
  if (!campaign) throw new Error("Campaign not found");

  const patients = await getTargetPatientsForTenant(tenantId, campaign.targetAudience);
  let sent = 0;
  const failures: Array<{ patientId: string; email: string | null; error: string }> = [];

  // Each recipient is isolated in its own try/catch: one bad address or a
  // transient mail-provider error partway through the list must not abort
  // every remaining recipient silently.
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
          tenantId,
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
            tenantId,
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

  return { sent, failed: failures.length, failures, total: patients.length };
}
