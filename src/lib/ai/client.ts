import { createOpenAI } from "@ai-sdk/openai";
import OpenAI from "openai";
import { getSetting } from "@/lib/settings/platform-settings";

export const SYSTEM_SAFETY =
  "You are a dental practice assistant. Never provide medical diagnoses or treatment advice to patients. " +
  "For clinical tasks, structure information only — licensed dentists make all decisions. " +
  "If asked for medical advice, decline politely and suggest consulting their dentist.";

export const DEFAULT_MODEL = "gpt-4o-mini";

export async function getAIClient() {
  const [apiKey, model, enabled] = await Promise.all([
    getSetting("OPENAI_API_KEY"),
    getSetting("OPENAI_MODEL"),
    getSetting("AI_ENABLED"),
  ]);

  if (!apiKey || enabled === "false") return null;

  return {
    apiKey,
    model: model ?? DEFAULT_MODEL,
  };
}

/** Resolve an @ai-sdk/openai model for generateText / generateObject. */
export async function resolveOpenAIModel(preferred?: string) {
  const ai = await getAIClient();
  if (!ai) return null;
  const provider = createOpenAI({ apiKey: ai.apiKey });
  return provider(preferred ?? ai.model);
}

export async function isAIConfigured(): Promise<boolean> {
  return (await getAIClient()) !== null;
}

/**
 * Raw OpenAI SDK client, for calls the Vercel `ai`/`@ai-sdk/openai` wrapper
 * doesn't cover (e.g. `audio.transcriptions` for voice-to-SOAP capture,
 * §5.4). Reuses the same configured API key as resolveOpenAIModel/chat --
 * same AI_ENABLED/OPENAI_API_KEY platform settings gate, just a different
 * SDK surface.
 */
export async function resolveRawOpenAIClient(): Promise<OpenAI | null> {
  const ai = await getAIClient();
  if (!ai) return null;
  return new OpenAI({ apiKey: ai.apiKey });
}
