import { createHash } from "node:crypto";

import { z } from "zod";

import { requestChatJson } from "@/lib/ai/client";
import { getAiConfig, isAiConfigured } from "@/lib/ai/config";
import { matchFoodGroupByName, matchFoodGroupNameForItem } from "@/lib/ai/rules";
import { prisma } from "@/lib/prisma";
import { listFoodGroups } from "@/lib/services/categories";

const responseSchema = z.object({
  items: z
    .array(
      z.object({
        index: z.coerce.number().int().min(0),
        foodGroup: z.string().nullish(),
      }),
    )
    .nullish(),
});

const globalForReceiptAi = globalThis as unknown as {
  receiptAiInFlight?: Set<string>;
};

function getInFlightSet(): Set<string> {
  if (!globalForReceiptAi.receiptAiInFlight) {
    globalForReceiptAi.receiptAiInFlight = new Set();
  }
  return globalForReceiptAi.receiptAiInFlight;
}

function normalizeItemName(value: string): string {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("ru-RU");
}

function buildCacheKey(
  itemName: string,
  foodGroups: Array<{ id: string; name: string }>,
): string {
  const fingerprint = foodGroups
    .map((group) => `${group.id}:${group.name}`)
    .sort()
    .join("|");
  return createHash("sha256")
    .update(`receipt_item|${getAiConfig().model}|${fingerprint}|${normalizeItemName(itemName)}`)
    .digest("hex");
}

async function classifyWithAi(
  names: Array<{ index: number; name: string }>,
  foodGroups: Array<{ id: string; name: string }>,
): Promise<Map<number, string>> {
  const system = [
    "Ты классифицируешь товары из чеков российского супермаркета.",
    "Отвечай только JSON без markdown.",
    'Схема: {"items":[{"index":0,"foodGroup":"<название раздела>"}]}',
    `Доступные разделы: ${foodGroups.map((group) => group.name).join(", ")}.`,
    "Не выдумывай названия — используй только значения из списка.",
    "Если товар не относится ни к одному разделу, не включай его в ответ.",
  ].join("\n");

  const user = names
    .map((item, position) => `${item.index}. ${item.name} (позиция ${position})`)
    .join("\n");

  const response = await requestChatJson([
    { role: "system", content: system },
    { role: "user", content: `Классифицируй товары:\n${user}` },
  ]);

  const raw = response.content
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return new Map();

  const parsed = responseSchema.parse(JSON.parse(raw.slice(start, end + 1)));
  const result = new Map<number, string>();

  for (const item of parsed.items ?? []) {
    if (!item.foodGroup) continue;
    const group = matchFoodGroupByName(item.foodGroup, foodGroups);
    if (!group) continue;
    result.set(item.index, group.id);
  }

  return result;
}

/// Classifies uncategorized receipt items. Rules are always tried first, then
/// repeated item names are served from a durable cache, and only the remaining
/// names are sent to the model in one small batch.
export async function classifyReceiptItemsWithAi(
  ownerId: string,
  receiptId: string,
): Promise<number> {
  const pendingItems = await prisma.receiptItem.findMany({
    where: {
      receiptId,
      receipt: { ownerId },
      foodGroupId: null,
      foodGroupSource: { not: "USER" },
    },
    orderBy: { position: "asc" },
    select: { id: true, name: true },
  });
  if (pendingItems.length === 0) return 0;

  const foodGroups = await listFoodGroups(ownerId);
  if (foodGroups.length === 0) return 0;

  let updated = 0;
  const remaining: typeof pendingItems = [];

  // 1. Local keyword rules — zero cost.
  for (const item of pendingItems) {
    const groupName = matchFoodGroupNameForItem(item.name);
    if (!groupName) {
      remaining.push(item);
      continue;
    }
    const group = matchFoodGroupByName(groupName, foodGroups);
    if (!group) {
      remaining.push(item);
      continue;
    }
    await prisma.receiptItem.updateMany({
      where: {
        id: item.id,
        receipt: { ownerId },
        foodGroupId: null,
        foodGroupSource: { not: "USER" },
      },
      data: { foodGroupId: group.id, foodGroupSource: "RULES" },
    });
    updated += 1;
  }

  if (remaining.length === 0 || !isAiConfigured() || !getAiConfig().workerEnabled) {
    return updated;
  }

  // 2. Look up already classified identical product names.
  const keys = remaining.map((item) => buildCacheKey(item.name, foodGroups));
  const cached = await prisma.aiClassificationCache.findMany({
    where: { ownerId, cacheKey: { in: keys } },
    select: { cacheKey: true, foodGroupId: true },
  });
  const cacheMap = new Map(
    cached
      .filter((entry) => entry.foodGroupId)
      .map((entry) => [entry.cacheKey, entry.foodGroupId as string]),
  );
  const groupIds = new Set(foodGroups.map((group) => group.id));

  const toModel: typeof remaining = [];
  for (let index = 0; index < remaining.length; index += 1) {
    const item = remaining[index];
    const cachedGroupId = cacheMap.get(keys[index]);
    if (cachedGroupId && groupIds.has(cachedGroupId)) {
      await prisma.receiptItem.updateMany({
        where: {
          id: item.id,
          receipt: { ownerId },
          foodGroupId: null,
          foodGroupSource: { not: "USER" },
        },
        data: { foodGroupId: cachedGroupId, foodGroupSource: "AI" },
      });
      updated += 1;
    } else {
      toModel.push(item);
    }
  }

  if (toModel.length === 0) return updated;

  // 3. One small model request for the genuinely ambiguous names.
  const input = toModel.slice(0, 60).map((item, index) => ({
    index,
    name: item.name,
  }));

  try {
    const classified = await classifyWithAi(input, foodGroups);
    for (const [index, groupId] of classified.entries()) {
      const item = toModel[index];
      if (!item) continue;
      await prisma.receiptItem.updateMany({
        where: {
          id: item.id,
          receipt: { ownerId },
          foodGroupId: null,
          foodGroupSource: { not: "USER" },
        },
        data: { foodGroupId: groupId, foodGroupSource: "AI" },
      });
      await prisma.aiClassificationCache.upsert({
        where: {
          ownerId_cacheKey: {
            ownerId,
            cacheKey: keys[remaining.indexOf(item)],
          },
        },
        update: { foodGroupId: groupId },
        create: {
          ownerId,
          kind: "receipt_item",
          cacheKey: keys[remaining.indexOf(item)],
          foodGroupId: groupId,
        },
      });
      updated += 1;
    }
  } catch (error) {
    // Classification failure must never break receipt import.
    console.error("[receipt-ai] item classification failed", {
      receiptId,
      error: (error as Error)?.message,
    });
  }

  return updated;
}

export function kickReceiptItemClassification(
  ownerId: string,
  receiptId: string,
): void {
  if (!isAiConfigured() || !getAiConfig().workerEnabled) return;
  const inFlight = getInFlightSet();
  const key = `${ownerId}:${receiptId}`;
  if (inFlight.has(key)) return;
  inFlight.add(key);

  setTimeout(() => {
    void classifyReceiptItemsWithAi(ownerId, receiptId)
      .catch((error) => {
        console.error("[receipt-ai] background classification failed", error);
      })
      .finally(() => {
        inFlight.delete(key);
      });
  }, 0);
}
