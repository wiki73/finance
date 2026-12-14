import { getAiConfig } from "@/lib/ai/config";

export type ChatMessage = {
  role: "system" | "user";
  content: string;
};

export type ChatJsonResult = {
  content: string;
  model: string;
  costRub: number | null;
  provider: string | null;
};

export class AiProviderError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(message: string, status = 0, retryable = true) {
    super(message);
    this.name = "AiProviderError";
    this.status = status;
    this.retryable = retryable;
  }
}

type CompletionResponse = {
  model?: string;
  provider?: string;
  choices?: Array<{
    message?: { content?: string | Array<{ type?: string; text?: string }> | null };
  }>;
  usage?: { cost_rub?: number | string; cost?: number | string };
};

function extractText(payload: CompletionResponse): string {
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("")
      .trim();
  }
  return "";
}

function readCost(payload: CompletionResponse): number | null {
  const raw = payload.usage?.cost_rub ?? payload.usage?.cost;
  const value = typeof raw === "string" ? Number(raw) : raw;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function postCompletion(
  messages: ChatMessage[],
  options: { withResponseFormat: boolean },
): Promise<ChatJsonResult> {
  const config = getAiConfig();
  if (!config.apiKey) {
    throw new AiProviderError("POLZA_AI_API_KEY не задан", 0, false);
  }

  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    temperature: 0.1,
    max_tokens: 900,
  };
  if (options.withResponseFormat) {
    body.response_format = { type: "json_object" };
  }

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (error) {
    const name = (error as Error)?.name;
    const message =
      name === "TimeoutError" || name === "AbortError"
        ? `Polza.ai не ответил за ${Math.round(config.timeoutMs / 1000)} с`
        : `Не удалось связаться с Polza.ai: ${(error as Error)?.message ?? "сетевая ошибка"}`;
    throw new AiProviderError(message, 0, true);
  }

  if (!response.ok) {
    const rawBody = (await response.text().catch(() => "")).slice(0, 600);
    const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
    throw new AiProviderError(
      `Polza.ai вернул ${response.status}: ${rawBody || response.statusText}`,
      response.status,
      retryable,
    );
  }

  let payload: CompletionResponse;
  try {
    payload = (await response.json()) as CompletionResponse;
  } catch {
    throw new AiProviderError("Polza.ai вернул некорректный JSON", response.status, true);
  }

  const content = extractText(payload);
  if (!content) {
    throw new AiProviderError("Polza.ai вернул пустой ответ", response.status, true);
  }

  return {
    content,
    model: payload.model ?? config.model,
    costRub: readCost(payload),
    provider: payload.provider ?? null,
  };
}

/// Sends a chat request and returns the raw JSON string produced by the model.
/// Falls back to a request without `response_format` for providers that reject
/// the structured-output flag.
export async function requestChatJson(messages: ChatMessage[]): Promise<ChatJsonResult> {
  try {
    return await postCompletion(messages, { withResponseFormat: true });
  } catch (error) {
    if (
      error instanceof AiProviderError &&
      error.status === 400 &&
      /response[_\s-]?format|json[_\s-]?object|structured/i.test(error.message)
    ) {
      return postCompletion(messages, { withResponseFormat: false });
    }
    throw error;
  }
}
