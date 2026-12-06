"use client";

/**
 * Solo-mode "Today" command center — replaces the static empty-schedule
 * placeholder on /solo with real, tenant-scoped data: today's appointment
 * queue (with no-show risk inline) and a "needs attention" digest (overdue
 * recall, unaccepted treatment plans, high churn risk, low stock, chair
 * prep). Data comes from src/app/(dashboard)/features/dashboard/solo-queries.ts.
 *
 * See claude/solo-clinic-futuristic-ai-redesign-proposal.md (project docs)
 * for the rationale.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileWarning,
  HeartPulse,
  Loader2,
  PackageX,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { updateAppointmentStatus } from "@/app/(dashboard)/features/appointments/actions";
import { explainAppointmentNoShowRisk } from "@/app/(dashboard)/features/dashboard/risk-explain-actions";
import type { NoShowPrediction } from "@/lib/ai";
import type {
  SoloAppointmentRow,
  SoloAttentionDigest,
} from "@/app/(dashboard)/features/dashboard/solo-queries";

function riskBadgeVariant(level: "LOW" | "MEDIUM" | "HIGH") {
  if (level === "HIGH") return "destructive" as const;
  if (level === "MEDIUM") return "warning" as const;
  return "success" as const;
}

const STATUS_LABEL: Record<string, string> = {
  SCHEDULED: "Scheduled",
  CONFIRMED: "Confirmed",
  ARRIVED: "Arrived",
  IN_CHAIR: "In chair",
  COMPLETED: "Completed",
  INVOICED: "Invoiced",
  CANCELED: "Canceled",
  NO_SHOW: "No-show",
};

type AttentionItem = { key: string; href: string; icon: LucideIcon; label: string };

export function SoloTodayBoard({
  appointments,
  digest,
}: {
  appointments: SoloAppointmentRow[];
  digest: SoloAttentionDigest;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Question 5: the LLM-based predictor stays on-demand, never called on
  // page load -- this only fires when the clinician clicks "Why?" on a
  // specific appointment's rule-based no-show badge.
  const [explainingId, setExplainingId] = useState<string | null>(null);
  const [explanations, setExplanations] = useState<Record<string, NoShowPrediction>>({});

  async function explainNoShow(appointmentId: string) {
    setExplainingId(appointmentId);
    const result = await explainAppointmentNoShowRisk({ appointmentId });
    setExplainingId(null);
    if (result.success) {
      setExplanations((prev) => ({ ...prev, [appointmentId]: result.data }));
    } else {
      toast.error(result.error);
    }
  }

  async function confirm(id: string) {
    setPendingId(id);
    const result = await updateAppointmentStatus({ id, status: "CONFIRMED" });
    setPendingId(null);
    if (result.success) {
      toast.success("Appointment confirmed");
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  const attentionItems: AttentionItem[] = [
    digest.overdueRecallCount > 0 && {
      key: "recall",
      href: "/patients",
      icon: CalendarClock,
      label: `${digest.overdueRecallCount} patient${digest.overdueRecallCount === 1 ? "" : "s"} overdue for recall`,
    },
    digest.unacceptedPlanCount > 0 && {
      key: "plans",
      href: "/clinical/treatment-plans",
      icon: FileWarning,
      label: `${digest.unacceptedPlanCount} treatment plan${digest.unacceptedPlanCount === 1 ? "" : "s"} awaiting a decision`,
    },
    digest.highChurnRiskCount > 0 && {
      key: "churn",
      href: "/patients",
      icon: HeartPulse,
      label: `${digest.highChurnRiskCount} patient${digest.highChurnRiskCount === 1 ? "" : "s"} at high risk of lapsing`,
    },
    digest.lowStockCount > 0 && {
      key: "stock",
      href: "/inventory",
      icon: PackageX,
      label: `${digest.lowStockCount} item${digest.lowStockCount === 1 ? "" : "s"} low on stock`,
    },
  ].filter((item): item is AttentionItem => Boolean(item));

  const chairLabel =
    digest.chairStatus === "ready"
      ? "Chair ready"
      : digest.chairStatus === "in_progress"
        ? "Chair prep in progress"
        : "Chair not prepped yet";
  const chairClass =
    digest.chairStatus === "ready"
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : digest.chairStatus === "in_progress"
        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "bg-muted text-muted-foreground";

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${chairClass}`}>
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {chairLabel}
          </span>
          {attentionItems.length === 0 && (
            <span className="text-sm text-muted-foreground">Nothing else needs attention right now.</span>
          )}
          {attentionItems.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-400"
            >
              <item.icon className="h-3.5 w-3.5" aria-hidden="true" />
              {item.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground">Today&apos;s schedule</h3>
          <Link href="/appointments" className="text-sm font-medium text-primary hover:underline">
            View calendar
          </Link>
        </div>

        {appointments.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed bg-muted/50 p-6 text-center">
            <p className="text-sm text-muted-foreground">No appointments yet today.</p>
            <Link
              href="/appointments/book"
              className="mt-3 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Book the first patient
            </Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y">
            {appointments.map((apt) => (
              <li key={apt.id} className="flex flex-col gap-1 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="w-16 text-sm font-medium text-muted-foreground">
                      {apt.startTime.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    </span>
                    <div>
                      <Link href={`/patients/${apt.patientId}`} className="font-medium text-foreground hover:text-primary">
                        {apt.patientName}
                      </Link>
                      <p className="text-xs text-muted-foreground">{apt.title}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {apt.noShowRisk && apt.noShowRisk !== "LOW" && (
                      <>
                        <Badge variant={riskBadgeVariant(apt.noShowRisk)} className="gap-1">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          No-show {apt.noShowRisk.toLowerCase()}
                        </Badge>
                        <button
                          type="button"
                          onClick={() => void explainNoShow(apt.id)}
                          disabled={explainingId === apt.id}
                          className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                        >
                          {explainingId === apt.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            "Why?"
                          )}
                        </button>
                      </>
                    )}
                    <Badge variant="outline">{STATUS_LABEL[apt.status] ?? apt.status}</Badge>
                    {apt.status === "SCHEDULED" && (
                      <button
                        type="button"
                        onClick={() => confirm(apt.id)}
                        disabled={pendingId === apt.id}
                        className="rounded-md border px-2.5 py-1 text-xs font-medium text-foreground transition hover:bg-accent disabled:opacity-50"
                      >
                        {pendingId === apt.id ? "Confirming…" : "Confirm"}
                      </button>
                    )}
                  </div>
                </div>
                {explanations[apt.id] && (
                  <div className="ml-[76px] rounded-lg bg-muted/40 p-2 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">
                      {explanations[apt.id].riskLevel} risk ({Math.round(explanations[apt.id].confidence * 100)}% confidence)
                    </p>
                    <ul className="mt-1 list-disc pl-4">
                      {explanations[apt.id].factors.map((factor, i) => (
                        <li key={i}>{factor}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
