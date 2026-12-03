export type CategoryDTO = {
  id: string;
  name: string;
  color: string;
  icon: string;
};

export type ExpenseDTO = {
  id: string;
  amount: number;
  currency: string;
  merchant: string;
  note: string | null;
  spentAt: string;
  categoryId: string;
  category: CategoryDTO;
  createdAt: string;
  updatedAt: string;
};

export type SummaryCategoryDTO = {
  category: CategoryDTO;
  total: number;
  count: number;
  share: number;
};

export type PeriodView = {
  from: string | null;
  to: string | null;
  allTime: boolean;
  preset: "current-month" | "previous-month" | "custom" | "all";
  label: string;
};

export type SummaryDTO = {
  total: number;
  expenseCount: number;
  currency: string;
  byCategory: SummaryCategoryDTO[];
  period: PeriodView;
};

export type ApiErrorPayload = {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string[]>;
  };
};
