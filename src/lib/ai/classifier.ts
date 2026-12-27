import { z } from "zod";

import {
  AiProviderError,
  requestChatJson,
  type ChatMessage,
} from "@/lib/ai/client";
import { isAiConfigured } from "@/lib/ai/config";
import { classifyWithRules } from "@/lib/ai/rules";
import type {
  ClassificationInput,
  ClassificationOutcome,
  ClassificationResult,
  ClassifiedItem,
} from "@/lib/ai/types";
import { FOOD_CATEGORY_NAME } from "@/lib/categories/constants";

const responseSchema = z.object({
  category: z.string().nullish(),
  confidence: z.coerce.number().min(0).max(1).nullish(),
  reason: z.string().max(500).nullish(),
  items: z
    .array(
      z.object({
        index: z.coerce.number().int().min(0),
        foodGroup: z.string().nullish(),
      }),
    )
    .nullish(),
});

export class ClassificationParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClassificationParseError";
  }
}

function normalizeName(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLocaleLowerCase("ru-RU");
}

function findByName<T extends { name: string }>(list: T[], name: string): T | null {
  const target = normalizeName(name);
  return list.find((entry) => normalizeName(entry.name) === target) ?? null;
}

function formatRubles(kopecks: number, currency: string): string {
  return `${(kopecks / 100).toFixed(2)} ${currency}`;
}

function buildMessages(input: ClassificationInput): ChatMessage[] {
  const categoryNames = input.categories.map((category) => category.name);
  const groupNames = input.foodGroups.map((group) => group.name);
  const categoryInstruction = input.mayChangeCategory
    ? `Выбери ровно одну общую категорию из списка. Если ни одна не подходит, выбери "${categoryNames.includes("Разное") ? "Разное" : categoryNames[0]}".`
    : `Пользователь уже выбрал категорию "${input.currentCategoryName ?? "без категории"}". Не меняй её: верни это же значение в поле category.`;

  const system = [
    "Ты — точный классификатор личных расходов. Отвечай только JSON без пояснений и markdown.",
    "Схема ответа:",
    '{"category":"<название общей категории>","confidence":0.0,"reason":"<кратко почему>","items":[{"index":0,"foodGroup":"<название раздела еды>"}]}',
    "",
    `Общие категории (выбери ровно одну): ${categoryNames.join(", ")}.`,
    `Разделы внутри «${FOOD_CATEGORY_NAME}»: ${groupNames.join(", ")}.`,
    "",
    categoryInstruction,
    `Если расход относится к «${FOOD_CATEGORY_NAME}» и в нём есть позиции, для каждой позиции укажи раздел еды из списка.${
      groupNames.includes("Не еда") ? ' Для непищевых позиций используй "Не еда".' : ""
    }`,
    "Если расход не продуктовый, верни пустой массив items.",
    "Не выдумывай названия: используй только значения из списков выше.",
    "confidence — число от 0 до 1, насколько ты уверен в категории.",
  ].join("\n");

  const itemLines = input.items.map(
    (item) => `${item.index}. ${item.name} — ${formatRubles(item.total, input.currency)}`,
  );

  const user = [
    "Классифицируй расход:",
    `Место: ${input.merchant}`,
    `Комментарий: ${input.note?.trim() || "нет"}`,
    `Сумма: ${formatRubles(input.amount, input.currency)}`,
    `Дата: ${input.spentAt.toISOString().slice(0, 10)}`,
    `Текущая категория: ${input.currentCategoryName ?? "не указана"}`,
    "",
    itemLines.length > 0 ? "Позиции чека:" : "Позиций чека нет.",
    ...itemLines,
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new ClassificationParseError("В ответе модели нет JSON-объекта");
  }
  try {
    return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
  } catch {
    throw new ClassificationParseError("Не удалось разобрать JSON из ответа модели");
  }
}

export function parseClassificationResponse(
  raw: string,
  input: ClassificationInput,
): {
  category: ClassificationInput["categories"][number] | null;
  confidence: number | null;
  reason: string;
  items: ClassifiedItem[];
} {
  const payload = responseSchema.parse(extractJsonObject(raw));

  const suggestedCategory = payload.category
    ? findByName(input.categories, payload.category)
    : null;
  const category = input.mayChangeCategory ? suggestedCategory : null;

  const items: ClassifiedItem[] = [];
  const seen = new Set<number>();
  for (const item of payload.items ?? []) {
    if (seen.has(item.index)) continue;
    if (!item.foodGroup) continue;
    const group = findByName(input.foodGroups, item.foodGroup);
    if (!group) continue;
    seen.add(item.index);
    items.push({
      index: item.index,
      foodGroupId: group.id,
      foodGroupName: group.name,
    });
  }

  if (!suggestedCategory && items.length === 0 && input.mayChangeCategory) {
    throw new ClassificationParseError("Модель не вернула ни категорию, ни разделы еды");
  }

  return {
    category,
    confidence:
      typeof payload.confidence === "number"
        ? Math.min(1, Math.max(0, payload.confidence))
        : null,
    reason: payload.reason?.trim() || "Категория определена моделью",
    items,
  };
}

async function classifyWithAi(input: ClassificationInput): Promise<ClassificationResult> {
  const response = await requestChatJson(buildMessages(input));
  const parsed = parseClassificationResponse(response.content, input);

  // If the model only classified line items and skipped the category, keep a
  // rule-based category instead of leaving the expense without a suggestion.
  const fallback = classifyWithRules(input);

  return {
    categoryId: parsed.category?.id ?? fallback.categoryId,
    categoryName: parsed.category?.name ?? fallback.categoryName,
    confidence: parsed.confidence,
    reason: parsed.reason,
    items: parsed.items,
    source: "ai",
    model: response.model,
    costRub: response.costRub,
  };
}

/// Tries Polza.ai first and falls back to deterministic keyword rules. The
/// returned `aiError` tells the worker whether a retry is still worthwhile.
export async function classifyExpense(
  input: ClassificationInput,
): Promise<ClassificationOutcome> {
  const rules = classifyWithRules(input);

  // Budget rule: deterministic keyword rules win whenever they confidently
  // identify a category. The model is only asked about genuinely ambiguous
  // operations.
  if (rules.categoryId && (rules.confidence ?? 0) >= 0.55) {
    return { result: rules, aiError: null, aiErrorRetryable: false };
  }

  if (!isAiConfigured()) {
    return { result: rules, aiError: null, aiErrorRetryable: false };
  }

  try {
    const result = await classifyWithAi(input);
    return { result, aiError: null, aiErrorRetryable: false };
  } catch (error) {
    const retryable =
      error instanceof AiProviderError ? error.retryable : true;
    return {
      result: rules,
      aiError: (error as Error)?.message ?? "Не удалось получить ответ от ИИ",
      aiErrorRetryable: retryable,
    };
  }
}
