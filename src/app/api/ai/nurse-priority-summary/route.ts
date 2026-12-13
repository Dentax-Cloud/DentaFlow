export const runtime = "nodejs";

import { getServerAuthSession } from "@/lib/auth";
import { requireTenantContext } from "@/lib/tenant/context";
import { requirePermission } from "@/lib/rbac/guard";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { generateNursePrioritySummary, type NursePrioritySignals } from "@/lib/ai";
import { canUseFeature } from "@/lib/features/plans";
import type { SubscriptionPlan } from "@/lib/subscription/plan-types";

/**
 * Nurse-dashboard redesign (2026-12-13), Priority 3 — "what needs attention"
 * widget. Same two-gate shape as /api/ai/analytics-summary (tenant auth +
 * plan feature flag), plus a role check analytics-summary doesn't need:
 * this route is reached from the Nurse dashboard, but least-privilege is
 * enforced here server-side too, not just by which page renders the button —
 * a request with no clinical_assist.write permission is rejected regardless
 * of what the client sent.
 *
 * The request body is aggregated counts only (see NursePrioritySignals) —
 * never patient names or allergy text — so nothing PHI-bearing reaches the
 * AI provider. The response is read-only dashboard text; it is never written
 * back to any patient record.
 */
export async function POST(req: Request) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let ctx;
  try {
    ctx = await requireTenantContext();
    await requirePermission(PERMISSIONS.clinical_assist.write);
  } catch (err) {
    console.error("[nurse-priority-summary] auth error:", err);
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const plan = (ctx.tenant.subscriptionPlan as SubscriptionPlan | undefined) ?? "STARTER";
  if (!canUseFeature(plan, "aiEnabled")) {
    return Response.json({ error: "Upgrade required" }, { status: 403 });
  }

  let signals: NursePrioritySignals;
  try {
    const body = await req.json();
    const s = body.signals ?? {};
    // Rebuild from primitives rather than trusting the posted shape — only
    // counts and item names cross this boundary, nothing else is read.
    signals = {
      sessionOpen: Boolean(s.sessionOpen),
      chairs: {
        notSetupCount: Number(s.chairs?.notSetupCount ?? 0),
        readyCount: Number(s.chairs?.readyCount ?? 0),
        inUseCount: Number(s.chairs?.inUseCount ?? 0),
        totalCount: Number(s.chairs?.totalCount ?? 0),
      },
      sterilization: {
        pendingCount: Number(s.sterilization?.pendingCount ?? 0),
        failedCount: Number(s.sterilization?.failedCount ?? 0),
        passedTodayCount: Number(s.sterilization?.passedTodayCount ?? 0),
      },
      lowStock: {
        count: Number(s.lowStock?.count ?? 0),
        topItemNames: Array.isArray(s.lowStock?.topItemNames)
          ? s.lowStock.topItemNames.slice(0, 5).map((n: unknown) => String(n).slice(0, 80))
          : [],
      },
      medicalAlertsCount: Number(s.medicalAlertsCount ?? 0),
    };
  } catch (err) {
    console.error("[nurse-priority-summary] invalid request body:", err);
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  try {
    const summary = await generateNursePrioritySummary(signals);
    return Response.json({ summary });
  } catch (err) {
    console.error("[nurse-priority-summary] OpenAI error:", err);
    return Response.json({ error: "AI service unavailable" }, { status: 500 });
  }
}
