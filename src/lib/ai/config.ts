const DEFAULT_BASE_URL = "https://polza.ai/api/v1";
/// Cheap Russian-friendly default; override with POLZA_AI_MODEL. Model ids at
/// Polza always use the `provider/model` form.
const DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash";

function readInt(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

export type AiConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  maxAttempts: number;
  workerEnabled: boolean;
  workerIntervalMs: number;
  workerBatchSize: number;
};

/// Read lazily so tests and long-running processes can pick up env changes.
export function getAiConfig(): AiConfig {
  return {
    apiKey: (process.env.POLZA_AI_API_KEY ?? "").trim(),
    baseUrl: (process.env.POLZA_AI_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, ""),
    model: (process.env.POLZA_AI_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL,
    timeoutMs: readInt(process.env.POLZA_AI_TIMEOUT_MS, 30_000, 5_000, 120_000),
    maxAttempts: readInt(process.env.AI_MAX_ATTEMPTS, 5, 1, 20),
    workerEnabled: process.env.AI_WORKER_ENABLED !== "false",
    workerIntervalMs: readInt(process.env.AI_WORKER_INTERVAL_MS, 15_000, 2_000, 600_000),
    workerBatchSize: readInt(process.env.AI_WORKER_BATCH_SIZE, 5, 1, 20),
  };
}

export function isAiConfigured(): boolean {
  return getAiConfig().apiKey.length > 0;
}

export function aiModelLabel(): string {
  return getAiConfig().model;
}
