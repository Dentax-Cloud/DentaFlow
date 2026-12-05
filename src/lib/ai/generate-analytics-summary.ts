import { generateText } from "ai";
import { resolveOpenAIModel, SYSTEM_SAFETY } from "./client";

export async function generateAnalyticsSummary(
  metrics: Record<string, number | string | null>,
  dataQualityFlags: string[] = [],
): Promise<string> {
  const model = await resolveOpenAIModel();
  if (!model) return "AI not configured — enable OpenAI in Platform Settings.";

  const flagsBlock =
    dataQualityFlags.length > 0
      ? `\n\nData-quality flags for this period (treat these as more reliable than the raw numbers — call them out explicitly rather than ignoring them):\n${dataQualityFlags.map((f) => `- ${f}`).join("\n")}`
      : "";

  const { text } = await generateText({
    model,
    system: `${SYSTEM_SAFETY} Write concise business insights for a dental clinic manager.

Be conservative: state the time window the metrics cover. If a metric is zero, missing, or internally inconsistent with another metric in the same payload (for example, a nonzero chair-utilization or revenue figure alongside zero recorded appointments), do not characterize it as good or bad performance — say plainly that the data looks incomplete or inconsistent and that it should be verified rather than acted on. Never praise a utilization or activity figure that has no corroborating appointment/visit activity behind it. When genuinely uncertain, say so instead of guessing.`,
    prompt: `Summarize these KPIs in 3-5 bullet points with actionable insights:\n${JSON.stringify(metrics, null, 2)}${flagsBlock}`,
    maxTokens: 500,
  });
  return text;
}
