import "server-only";

import OpenAI from "openai";
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";

export const DEFAULT_AI_MODEL = "deepseek/deepseek-v4.1-flash";

export function getOcrModel(): string {
  return process.env.AI_OCR_MODEL?.trim() || DEFAULT_AI_MODEL;
}

export function getRoastModel(): string {
  return process.env.AI_ROAST_MODEL?.trim() || DEFAULT_AI_MODEL;
}

const OPENROUTER_ENFORCED_OPTIONS = {
  reasoning: { enabled: false },
  provider: {
    only: ["DeepInfra", "Together", "Baseten"],
    data_collection: "deny",
    zdr: true,
    allow_fallbacks: false,
  },
} as const;

type OpenRouterChatParams = ChatCompletionCreateParamsNonStreaming & {
  reasoning?: { enabled: boolean };
  provider?: {
    only: readonly string[];
    data_collection: "deny" | "allow";
    zdr: boolean;
    allow_fallbacks: boolean;
  };
};

let cachedClient: OpenAI | undefined;

export function getOpenRouterClient(): OpenAI {
  if (cachedClient) {
    return cachedClient;
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY environment variable is not set");
  }

  cachedClient = new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey,
    defaultHeaders: {
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:2000",
      "X-Title": "TabSmack",
    },
  });

  return cachedClient;
}

/**
 * Executes a non-streaming OpenRouter chat completion with non-reasoning mode
 * and US-hosted Zero Data Retention (ZDR) provider routing enforced on every call.
 */
export async function callOpenRouter(
  params: Omit<ChatCompletionCreateParamsNonStreaming, "stream">
) {
  const client = getOpenRouterClient();

  const body: OpenRouterChatParams = {
    ...params,
    stream: false,
    ...OPENROUTER_ENFORCED_OPTIONS,
  };

  return client.chat.completions.create(body);
}
