export const runtime = "nodejs";

import { getServerAuthSession } from "@/lib/auth";
import { requireTenantContext } from "@/lib/tenant/context";
import { generateAnalyticsSummary } from "@/lib/ai";
import { computeAnalyticsAnomalyFlags } from "@/lib/ai/analytics-anomaly-flags";
import { canUseFeature } from "@/lib/features/plans";
import type { SubscriptionPlan } from "@/lib/subscription/plan-types";

export async function POST(req: Request) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let ctx;
  try {
    ctx = await requireTenantContext();
  } catch (err) {
    console.error("[analytics-summary] tenant context error:", err);
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  console.log("[analytics-summary] tenant plan:", ctx.tenant.subscriptionPlan, ctx.tenant);

  const plan =
    (ctx.tenant.subscriptionPlan as SubscriptionPlan | undefined) ?? "STARTER";

  if (!canUseFeature(plan, "aiEnabled")) {
    return Response.json({ error: "Upgrade required" }, { status: 403 });
  }

  let metrics: Record<string, number | string | null>;
  try {
    const body = await req.json();
    metrics = body.metrics ?? {};
  } catch (err) {
    console.error("[analytics-summary] invalid request body:", err);
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const resolvedAppointments = Number(metrics.todayAppointments ?? metrics.appointments ?? 0);
  const resolvedChairUtilization =
    metrics.chairUtilization === null || metrics.chairUtilization === undefined
      ? null
      : Number(metrics.chairUtilization);

  const dataQualityFlags = computeAnalyticsAnomalyFlags({
    todayAppointments: resolvedAppointments,
    chairUtilization: resolvedChairUtilization,
  });

  try {
    const summary = await generateAnalyticsSummary(
      {
        appointments: resolvedAppointments,
        revenue: metrics.revenueThisMonth ?? metrics.revenue ?? 0,
        patients: metrics.patientCount ?? metrics.patients ?? 0,
        pendingInvoices: metrics.pendingInvoices ?? 0,
        completedToday: metrics.completedToday ?? 0,
        chairUtilization: resolvedChairUtilization,
      },
      dataQualityFlags,
    );
    return Response.json({ summary });
  } catch (err) {
    console.error("[analytics-summary] OpenAI error:", err);
    return Response.json({ error: "AI service unavailable" }, { status: 500 });
  }
}
