import { generateText } from "ai";
import { resolveOpenAIModel, SYSTEM_SAFETY } from "./client";

/**
 * Nurse-dashboard redesign (2026-12-13), Priority 3 — the "AI next action"
 * widget from the original proposal. Deliberately scoped to *operational
 * triage*, never clinical judgment: the caller passes aggregated counts only
 * (chairs pending setup, sterilization failures, low-stock items, a bare
 * count of patients with a flagged allergy) — no patient names, no allergy
 * text, no clinical notes. This keeps two things true at once:
 *   1. Nothing that could read as AI-generated clinical content reaches a
 *      patient record (it never becomes a signed record at all — it's a
 *      read-only dashboard summary, same as the existing admin "AI Insights"
 *      card).
 *   2. No PHI is sent to the third-party model beyond what's unavoidable
 *      (there isn't any here — these are clinic-operations counts).
 */
export type NursePrioritySignals = {
  sessionOpen: boolean;
  chairs: { notSetupCount: number; readyCount: number; inUseCount: number; totalCount: number };
  sterilization: { pendingCount: number; failedCount: number; passedTodayCount: number };
  lowStock: { count: number; topItemNames: string[] };
  medicalAlertsCount: number;
};

export async function generateNursePrioritySummary(
  signals: NursePrioritySignals,
): Promise<string> {
  const model = await resolveOpenAIModel();
  if (!model) return "AI not configured — enable OpenAI in Platform Settings.";

  const { text } = await generateText({
    model,
    system: `${SYSTEM_SAFETY} You help a dental nurse/assistant triage their own operational to-do list for the day — chair setup, sterilization, inventory, and a count of patients with a flagged allergy on today's schedule.

This is operational prioritization, not clinical guidance: never suggest a clinical action, never interpret what an allergy means medically, and never invent detail beyond the counts you're given. If every signal is clear (no pending setup, no sterilization issues, no low stock, no medical alerts), say so plainly and briefly rather than manufacturing a concern. If sterilization has failures, always name that first — it's a patient-safety-adjacent process gap, not just a chore.`,
    prompt: `Here is today's operational snapshot for the nurse/assistant dashboard. In 2-4 short bullet points, tell them what to look at first and why, in plain operational terms (never clinical advice):\n${JSON.stringify(signals, null, 2)}`,
    maxTokens: 300,
  });
  return text;
}
