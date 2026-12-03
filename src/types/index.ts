export type CategoryDTO = {
  id: string;
  name: string;
  color: string;
  icon: string;
};

export type ReceiptStatus = "PENDING" | "PARSED" | "FAILED";

export type ReceiptItemDTO = {
  id: string;
  name: string;
  quantity: string;
  price: number;
  total: number;
};

export type ReceiptSummaryDTO = {
  id: string;
  status: ReceiptStatus;
  subject: string | null;
  senderEmail: string | null;
  receivedAt: string | null;
  parsedAt: string | null;
  itemCount: number;
};

export type ReceiptDetailDTO = ReceiptSummaryDTO & {
  expenseId: string | null;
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
  merchant: string;
  note: string | null;
  spentAt: string;
  categoryId: string;
  category: CategoryDTO;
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
  merchant: string;
  amount: number;
  currency: string;
  spentAt: string;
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
