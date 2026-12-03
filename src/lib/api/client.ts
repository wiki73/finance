import type { ApiErrorPayload } from "@/types";

export type ClientError = {
  message: string;
  fields: Record<string, string[]>;
};

export async function parseApiError(response: Response): Promise<ClientError> {
  try {
    const payload = (await response.json()) as Partial<ApiErrorPayload>;
    const error = payload.error;
    return {
      message: error?.message || "Не удалось выполнить запрос",
      fields: error?.fields ?? {},
    };
  } catch {
    return {
      message: "Сервер вернул некорректный ответ. Попробуйте ещё раз",
      fields: {},
    };
  }
}

export function firstFieldError(
  fields: Record<string, string[]>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    if (fields[key]?.length) return fields[key][0];
  }
  return undefined;
}
