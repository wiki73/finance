export type CategoryDTO = {
  id: string;
  name: string;
  color: string;
  icon: string;
  parentId?: string | null;
  kind?: "expense" | "food";
  usageCount?: number;
  isSystem?: boolean;
};

export type TransactionType = "EXPENSE" | "INCOME";

export type ExpenseOrigin = "MANUAL" | "RECEIPT_IMPORTED";

export type ReceiptStatus = "PENDING" | "PARSED" | "FAILED";

export type CategorySource = "USER" | "AI" | "RECEIPT" | "PENDING" | "FALLBACK";

export type AiStatus = "PENDING" | "PROCESSING" | "DONE" | "FAILED";

export type ItemCategorySource = "NONE" | "RULES" | "AI" | "USER";

export type ReceiptItemDTO = {
  id: string;
  name: string;
  quantity: string;
  price: number;
  total: number;
  foodGroup: CategoryDTO | null;
  foodGroupSource: ItemCategorySource;
};

export type ReceiptSummaryDTO = {
  id: string;
  status: ReceiptStatus;
  merchant: string | null;
  total: number | null;
  currency: string;
  spentAt: string | null;
  subject: string | null;
  senderEmail: string | null;
  receivedAt: string | null;
  parsedAt: string | null;
  itemCount: number;
};

export type ReceiptDetailDTO = ReceiptSummaryDTO & {
  expenseId: string | null;
  transferredToFinance: boolean;
  rawText: string | null;
  imageUrl: string | null;
  parseError: string | null;
  fn: string | null;
  fd: string | null;
  fpd: string | null;
  createdAt: string;
  items: ReceiptItemDTO[];
};

export type ExpenseDTO = {
  id: string;
  amount: number;
  currency: string;
  merchant: string | null;
  note: string | null;
  spentAt: string;
  type: TransactionType;
  origin: ExpenseOrigin;
  categoryId: string;
  category: CategoryDTO;
  categorySource: CategorySource;
  aiStatus: AiStatus;
  aiConfidence: number | null;
  aiReason: string | null;
  receipt: ReceiptSummaryDTO | null;
  createdAt: string;
  updatedAt: string;
};

export type ExpenseDetailDTO = Omit<ExpenseDTO, "receipt"> & {
  receipt: ReceiptDetailDTO | null;
};

export type ProblemReceiptDTO = ReceiptSummaryDTO & {
  fn: string | null;
  fd: string | null;
  fpd: string | null;
  parseError: string | null;
  createdAt: string;
};

export type AttachableExpenseDTO = {
  id: string;
  merchant: string | null;
  amount: number;
  currency: string;
  spentAt: string;
  type: TransactionType;
};

export type ReceiptSyncStats = {
  imported: number;
  skipped: number;
  failed: number;
  pending: number;
  found: number;
  durationMs: number;
};

export type ReceiptOverview = {
  counts: Record<ReceiptStatus, number>;
  latestImportAt: string | null;
};

export type ReceiptSyncResult =
  | { ok: true; stats: ReceiptSyncStats }
  | { ok: false; message: string };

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
  preset: "today" | "week" | "current-month" | "previous-month" | "custom" | "all";
  label: string;
};

export type SummaryDTO = {
  /// Finance expenses only. Receipts are intentionally excluded.
  total: number;
  income: number;
  balance: number;
  expenseCount: number;
  incomeCount: number;
  currency: string;
  byCategory: SummaryCategoryDTO[];
  period: PeriodView;
};

export type FinancePeriodTotalsDTO = {
  expense: number;
  income: number;
  balance: number;
  expenseCount: number;
  incomeCount: number;
};

export type FinanceChartPointDTO = {
  key: string;
  label: string;
  expense: number;
  income: number;
};

export type TopExpenseDTO = {
  id: string;
  amount: number;
  merchant: string | null;
  note: string | null;
  spentAt: string;
  category: CategoryDTO;
};

export type MonthComparisonDTO = {
  currentExpense: number;
  previousExpense: number;
  currentIncome: number;
  previousIncome: number;
  deltaExpense: number;
  deltaExpensePercent: number | null;
};

export type FinanceAnalyticsDTO = {
  period: PeriodView;
  todayExpense: number;
  weekExpense: number;
  monthExpense: number;
  monthIncome: number;
  monthBalance: number;
  selected: FinancePeriodTotalsDTO;
  comparison: MonthComparisonDTO;
  byCategory: SummaryCategoryDTO[];
  daily: FinanceChartPointDTO[];
  monthly: FinanceChartPointDTO[];
  topExpenses: TopExpenseDTO[];
  averageDailyExpense: number;
  averageDailyIncome: number;
  activeDays: number;
};

export type ReceiptCategoryAnalyticsDTO = {
  category: CategoryDTO | null;
  total: number;
  itemCount: number;
  share: number;
};

export type ReceiptTrendPointDTO = {
  key: string;
  label: string;
  total: number;
  receiptCount: number;
};

export type TopProductDTO = {
  name: string;
  occurrences: number;
  total: number;
  latestPrice: number;
  previousPrice: number | null;
  priceChangePercent: number | null;
  lastPurchasedAt: string | null;
};

export type ReceiptAnalyticsDTO = {
  period: PeriodView;
  totalSpend: number;
  receiptCount: number;
  itemCount: number;
  averageReceipt: number;
  categorizedItemCount: number;
  uncategorizedItemCount: number;
  byCategory: ReceiptCategoryAnalyticsDTO[];
  daily: ReceiptTrendPointDTO[];
  monthly: ReceiptTrendPointDTO[];
  topProducts: TopProductDTO[];
};

export type SavingsAccountDTO = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  annualRateBps: number | null;
  estimatedMonthlyIncome: number;
  estimatedAnnualIncome: number;
  previousAmount: number | null;
  changeAmount: number | null;
  createdAt: string;
  updatedAt: string;
};

export type SavingsHistoryPointDTO = {
  recordedAt: string;
  total: number;
};

export type SavingsSummaryDTO = {
  total: number;
  estimatedMonthlyIncome: number;
  estimatedAnnualIncome: number;
  accountCount: number;
  previousTotal: number | null;
  changeAmount: number | null;
  history: SavingsHistoryPointDTO[];
};

export type AiOverviewDTO = {
  configured: boolean;
  model: string;
  counts: Record<AiStatus, number>;
  classifiedByAi: number;
  foodGroupCount: number;
  pendingFoodItems: number;
  lastError: string | null;
};

export type ApiErrorPayload = {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string[]>;
  };
};
