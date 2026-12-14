/// Root category that groups all food purchases. Its children are product
/// groups (meat, milk, bread, …) used for receipt item analytics.
export const FOOD_CATEGORY_NAME = "Еда";

/// Fallback category used when no category was supplied and neither AI nor the
/// keyword rules can make a confident choice.
export const DEFAULT_CATEGORY_NAME = "Разное";

export type FoodGroupDefinition = {
  name: string;
  color: string;
  icon: string;
};

/// Stable product groups inside «Еда». Names are used by the AI prompt, the
/// keyword rules and the analytics breakdown, so keep them short and distinct.
export const FOOD_GROUP_DEFINITIONS: FoodGroupDefinition[] = [
  { name: "Мясо и рыба", color: "#B0584B", icon: "🥩" },
  { name: "Молочные продукты", color: "#7C9AC0", icon: "🥛" },
  { name: "Хлеб и выпечка", color: "#C89A5B", icon: "🍞" },
  { name: "Овощи и фрукты", color: "#6E9B5A", icon: "🥕" },
  { name: "Бакалея", color: "#A88C5D", icon: "🌾" },
  { name: "Напитки", color: "#5E9B9B", icon: "🧃" },
  { name: "Сладости", color: "#A6647C", icon: "🍫" },
  { name: "Готовая еда", color: "#C47A4E", icon: "🍱" },
  { name: "Заморозка", color: "#6C8FA6", icon: "❄️" },
  { name: "Не еда", color: "#8A8F86", icon: "🧻" },
];

/// Icon/color used for the root «Еда» category.
export const FOOD_CATEGORY_APPEARANCE = { color: "#5B8C51", icon: "🛒" } as const;

/// Food groups are matched by normalized name so the AI can safely answer with
/// either an exact name or one that only differs in case/whitespace.
export function normalizeCategoryName(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLocaleLowerCase("ru-RU");
}

export function findFoodGroupDefinition(
  name: string | null | undefined,
): FoodGroupDefinition | null {
  if (!name) return null;
  const normalized = normalizeCategoryName(name);
  return (
    FOOD_GROUP_DEFINITIONS.find(
      (group) => normalizeCategoryName(group.name) === normalized,
    ) ?? null
  );
}
