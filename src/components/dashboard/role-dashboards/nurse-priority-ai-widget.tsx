"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Sparkles } from "lucide-react";
import type { SubscriptionPlan } from "@/lib/subscription/plan-types";
import type { NurseDashboardTasks as NurseTasks } from "@/app/(dashboard)/features/dashboard/queries";

/**
 * Nurse-dashboard redesign (2026-12-13), Priority 3 — "AI next action" from
 * the original proposal. Mirrors the admin dashboard's existing "AI
 * Insights" card (same gating, same loading/empty states) but synthesizes
 * the nurse's own task signals instead of business KPIs. Only aggregated
 * counts are sent to the API route — no patient names or allergy text, see
 * the route's own comment for why.
 */
export function NursePriorityAIWidget({
  tasks,
  plan,
}: {
  tasks: NurseTasks;
  plan: SubscriptionPlan;
}) {
  const signals = {
    sessionOpen: tasks.sessionOpen,
    chairs: {
      notSetupCount: tasks.notSetupCount,
      readyCount: tasks.readyCount,
      inUseCount: tasks.inUseCount,
      totalCount: tasks.chairs.length,
    },
    sterilization: tasks.sterilization,
    lowStock: {
      count: tasks.lowStock.count,
      topItemNames: tasks.lowStock.topItems.map((i) => i.name),
    },
    medicalAlertsCount: tasks.medicalAlerts.length,
  };

  const { data: insight, isLoading } = useQuery({
    queryKey: ["nurse-priority-summary", signals],
    queryFn: async () => {
      const res = await fetch("/api/ai/nurse-priority-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signals }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.summary as string;
    },
    enabled: plan !== "STARTER",
    staleTime: 5 * 60 * 1000,
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-dental" />
          <CardTitle className="text-base">What needs attention</CardTitle>
          {plan === "STARTER" && <Badge variant="secondary">Upgrade for AI</Badge>}
        </div>
        <CardDescription>A quick read on today&apos;s task signals</CardDescription>
      </CardHeader>
      <CardContent>
        {plan === "STARTER" ? (
          <p className="text-sm text-muted-foreground">
            Upgrade to Professional or Enterprise to unlock AI-powered prioritization.
          </p>
        ) : isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ) : insight ? (
          <div className="prose prose-sm dark:prose-invert whitespace-pre-wrap">{insight}</div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Insights unavailable. Check OpenAI configuration.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
