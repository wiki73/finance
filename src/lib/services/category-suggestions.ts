import { suggestCategoryByRules } from "@/lib/ai/rules";
import { listCategories } from "@/lib/services/categories";
import type { CategoryDTO } from "@/types";

export type CategorySuggestionDTO = {
  category: CategoryDTO;
  confidence: number;
  reason: string;
};

/// Deterministic suggestion endpoint: keyword rules only, no model calls.
export async function suggestCategoryForText(
  ownerId: string,
  merchant: string | null | undefined,
  note: string | null | undefined,
): Promise<CategorySuggestionDTO | null> {
  const trimmedMerchant = merchant?.trim() ?? "";
  const trimmedNote = note?.trim() ?? "";
  if (!trimmedMerchant && !trimmedNote) return null;

  const categories = await listCategories(ownerId);
  const match = suggestCategoryByRules(trimmedMerchant, trimmedNote, categories);
  if (!match) return null;

  const category = categories.find((item) => item.id === match.category.id);
  if (!category) return null;

  return {
    category,
    confidence: match.confidence,
    reason: match.reason,
  };
}
