export type ClassificationCategory = {
  id: string;
  name: string;
};

export type ClassificationFoodGroup = {
  id: string;
  name: string;
};

export type ClassificationItemInput = {
  index: number;
  name: string;
  total: number;
};

export type ClassificationInput = {
  merchant: string;
  note: string | null;
  amount: number;
  currency: string;
  spentAt: Date;
  categories: ClassificationCategory[];
  foodGroups: ClassificationFoodGroup[];
  items: ClassificationItemInput[];
  /// When true the worker may change the expense category. A user-selected
  /// category is never overwritten.
  mayChangeCategory: boolean;
  currentCategoryName: string | null;
};

export type ClassifiedItem = {
  index: number;
  foodGroupId: string;
  foodGroupName: string;
};

export type ClassificationResult = {
  categoryId: string | null;
  categoryName: string | null;
  confidence: number | null;
  reason: string;
  items: ClassifiedItem[];
  source: "ai" | "rules";
  model: string | null;
  costRub: number | null;
};

export type ClassificationOutcome = {
  result: ClassificationResult;
  aiError: string | null;
  aiErrorRetryable: boolean;
};
