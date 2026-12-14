import assert from "node:assert/strict";
import test from "node:test";

import {
  ClassificationParseError,
  parseClassificationResponse,
} from "../src/lib/ai/classifier";
import { classifyWithRules } from "../src/lib/ai/rules";
import type { ClassificationInput } from "../src/lib/ai/types";

const categories = [
  { id: "food", name: "Еда" },
  { id: "cafe", name: "Кафе и рестораны" },
  { id: "transport", name: "Транспорт" },
  { id: "home", name: "Дом и быт" },
  { id: "subs", name: "Подписки" },
  { id: "services", name: "Сервисы" },
  { id: "other", name: "Разное" },
];

const foodGroups = [
  { id: "meat", name: "Мясо и рыба" },
  { id: "milk", name: "Молочные продукты" },
  { id: "bread", name: "Хлеб и выпечка" },
  { id: "veg", name: "Овощи и фрукты" },
  { id: "grocery", name: "Бакалея" },
  { id: "drinks", name: "Напитки" },
  { id: "sweets", name: "Сладости" },
  { id: "ready", name: "Готовая еда" },
  { id: "frozen", name: "Заморозка" },
  { id: "nonfood", name: "Не еда" },
];

function makeInput(
  overrides: Partial<ClassificationInput> = {},
): ClassificationInput {
  return {
    merchant: "Пятёрочка",
    note: null,
    amount: 22848,
    currency: "RUB",
    spentAt: new Date("2026-12-03T15:06:00.000Z"),
    categories,
    foodGroups,
    items: [
      { index: 0, name: "[М+] СТ.МОЛ.Молоко паст.3,2% 1,3л", total: 12339 },
      { index: 1, name: "Хлеб Бородинский", total: 5999 },
      { index: 2, name: "Куриное филе", total: 3999 },
      { index: 3, name: "ПЯТЕРОЧКА Зажигалка РА-03/FX-58", total: 5999 },
    ],
    mayChangeCategory: true,
    currentCategoryName: "Разное",
    ...overrides,
  };
}

test("rules classify a grocery receipt and its product groups", () => {
  const result = classifyWithRules(makeInput());

  assert.equal(result.categoryName, "Еда");
  assert.equal(result.source, "rules");
  assert.deepEqual(
    result.items.map((item) => [item.index, item.foodGroupName]),
    [
      [0, "Молочные продукты"],
      [1, "Хлеб и выпечка"],
      [2, "Мясо и рыба"],
      [3, "Не еда"],
    ],
  );
});

test("rules recognize transport from merchant text", () => {
  const result = classifyWithRules(
    makeInput({ merchant: "купил метро", items: [] }),
  );
  assert.equal(result.categoryName, "Транспорт");
  assert.deepEqual(result.items, []);
});

test("rules infer food from an unknown merchant when the basket is obvious", () => {
  const result = classifyWithRules(
    makeInput({
      merchant: "Неизвестный магазин",
      items: [
        { index: 0, name: "Молоко 3,2%", total: 9999 },
        { index: 1, name: "Хлеб Бородинский", total: 5999 },
      ],
    }),
  );

  assert.equal(result.categoryName, "Еда");
  assert.deepEqual(
    result.items.map((item) => item.foodGroupName),
    ["Молочные продукты", "Хлеб и выпечка"],
  );
});

test("rules never change a category chosen by the user", () => {
  const result = classifyWithRules(
    makeInput({
      merchant: "Пятёрочка",
      mayChangeCategory: false,
      currentCategoryName: "Еда",
    }),
  );

  assert.equal(result.categoryId, null);
  assert.equal(result.categoryName, null);
  assert.ok(result.items.length >= 3);
});

test("parser accepts JSON with code fences and filters unknown groups", () => {
  const input = makeInput();
  const parsed = parseClassificationResponse(
    '```json\n{"category":"Еда","confidence":0.92,"reason":"продукты","items":[{"index":0,"foodGroup":"Молочные продукты"},{"index":1,"foodGroup":"Космос"}]}\n```',
    input,
  );

  assert.equal(parsed.category?.id, "food");
  assert.equal(parsed.confidence, 0.92);
  assert.deepEqual(parsed.items, [
    { index: 0, foodGroupId: "milk", foodGroupName: "Молочные продукты" },
  ]);
});

test("parser ignores a category change when the user pinned one", () => {
  const parsed = parseClassificationResponse(
    '{"category":"Еда","confidence":0.9,"reason":"продукты","items":[{"index":0,"foodGroup":"Молочные продукты"}]}',
    makeInput({ mayChangeCategory: false }),
  );

  assert.equal(parsed.category, null);
  assert.equal(parsed.items.length, 1);
});

test("parser accepts a pinned expense even when the model returns no items", () => {
  const parsed = parseClassificationResponse(
    '{"category":"Транспорт","confidence":0.8,"reason":"поездка","items":[]}',
    makeInput({ mayChangeCategory: false, currentCategoryName: "Транспорт", items: [] }),
  );

  assert.equal(parsed.category, null);
  assert.deepEqual(parsed.items, []);
});

test("parser rejects an answer without category and groups", () => {
  assert.throws(
    () =>
      parseClassificationResponse(
        '{"category":"Неизвестно","items":[]}',
        makeInput(),
      ),
    ClassificationParseError,
  );
});
