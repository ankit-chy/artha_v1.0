import type {
  Analytics,
  BackupFile,
  BackupPreview,
  Budget,
  Goal,
  GoalInput,
  ImportPreview,
  ImportPreviewRow,
  ImportSummary,
  RecurringPattern,
  ReceiptPreview,
  RestoreSummary,
  Transaction,
  TransactionInput,
} from "../types";

const API_BASE = "/api";

type ErrorResponse = { error?: string };

async function requestJson<T>(path: string, options?: RequestInit, fallback = "Request failed."): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, options);
  const result = (await response.json()) as T & ErrorResponse;
  if (!response.ok) throw new Error(result.error || fallback);
  return result;
}

async function requestEmpty(path: string, options: RequestInit, fallback: string) {
  const response = await fetch(`${API_BASE}${path}`, options);
  if (!response.ok) throw new Error(fallback);
}

async function requestDownload(path: string, fallback: string) {
  const response = await fetch(`${API_BASE}${path}`);
  if (!response.ok) {
    const result = (await response.json()) as ErrorResponse;
    throw new Error(result.error || fallback);
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = disposition.match(/filename="([^"]+)"/)?.[1] ?? "artha-download";
  return { blob: await response.blob(), filename };
}

const jsonOptions = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  transactions: {
    list: (signal?: AbortSignal) =>
      requestJson<Transaction[]>("/transactions", { signal }, "Could not load transactions."),
    create: (transaction: TransactionInput) =>
      requestJson<Transaction>("/transactions", jsonOptions("POST", transaction), "Could not add transaction."),
    update: (id: number, transaction: TransactionInput) =>
      requestJson<Transaction>(`/transactions/${id}`, jsonOptions("PUT", transaction), "Could not update transaction."),
    remove: (id: number) =>
      requestEmpty(`/transactions/${id}`, { method: "DELETE" }, "Could not delete transaction."),
    removeBulk: (ids: number[]) =>
      requestJson<{ deleted: number }>("/transactions/bulk", jsonOptions("DELETE", { ids }), "Could not delete selected transactions."),
  },
  import: {
    preview: async (file: File, account: string) =>
      requestJson<ImportPreview>(
        "/import/preview",
        {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream", "X-File-Name": file.name, "X-Account": account },
          body: await file.arrayBuffer(),
        },
        "Could not parse the statement.",
      ),
    confirm: (rows: ImportPreviewRow[]) =>
      requestJson<{ summary: ImportSummary; transactions: Transaction[] }>(
        "/import/confirm",
        jsonOptions("POST", { rows }),
        "Could not import the selected transactions.",
      ),
  },
  analytics: {
    get: (month: string, signal?: AbortSignal) =>
      requestJson<Analytics>(`/analytics?month=${encodeURIComponent(month)}`, { signal }, "Could not load analytics."),
  },
  budgets: {
    list: (month: string) => requestJson<Budget[]>(`/budgets?month=${encodeURIComponent(month)}`),
    save: (category: string, monthlyLimit: number, month: string) =>
      requestJson<Budget>("/budgets", jsonOptions("PUT", { category, monthly_limit: monthlyLimit, month }), "Could not save budget."),
    update: (id: number, category: string, monthlyLimit: number) =>
      requestJson<Budget>(`/budgets/${id}`, jsonOptions("PUT", { category, monthly_limit: monthlyLimit }), "Could not update budget."),
    remove: (id: number) => requestEmpty(`/budgets/${id}`, { method: "DELETE" }, "Could not delete budget."),
  },
  goals: {
    list: (signal?: AbortSignal) => requestJson<Goal[]>("/goals", { signal }, "Could not load savings goals."),
    create: (goal: GoalInput) => requestJson<Goal>("/goals", jsonOptions("POST", goal), "Could not create goal."),
    update: (id: number, goal: Partial<GoalInput>) =>
      requestJson<Goal>(`/goals/${id}`, jsonOptions("PUT", goal), "Could not update goal."),
    remove: (id: number) => requestEmpty(`/goals/${id}`, { method: "DELETE" }, "Could not delete goal."),
  },
  recurring: {
    list: (signal?: AbortSignal) =>
      requestJson<RecurringPattern[]>("/recurring", { signal }, "Could not analyze recurring transactions."),
  },
  receipts: {
    preview: async (file: File) =>
      requestJson<ReceiptPreview>(
        "/receipts/preview",
        {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": file.name },
          body: await file.arrayBuffer(),
        },
        "Receipt OCR failed. Try a clearer image.",
      ),
    findDuplicate: (transaction: TransactionInput) =>
      requestJson<{ matchedTransaction: Transaction | null }>(
        "/receipts/duplicate",
        jsonOptions("POST", transaction),
        "Could not check for duplicate transactions.",
      ),
  },
  backup: {
    download: () => requestDownload("/backup", "Could not create backup."),
    preview: (backup: unknown) =>
      requestJson<BackupPreview>("/backup/preview", jsonOptions("POST", backup), "Could not validate backup."),
    restore: (backup: BackupFile, mode: "merge" | "replace") =>
      requestJson<{ mode: "merge" | "replace"; summary: RestoreSummary }>(
        "/backup/restore",
        jsonOptions("POST", { backup, mode, confirmed: true }),
        "Could not restore backup.",
      ),
  },
  export: {
    transactions: (filters?: {
      month?: string;
      type?: "income" | "expense";
      category?: string;
      category2?: string;
      search?: string;
      account?: string;
      paymentMethod?: string;
    }) => {
      const query = new URLSearchParams();
      if (filters?.month) query.set("month", filters.month);
      if (filters?.type) query.set("type", filters.type);
      if (filters?.category) query.set("category", filters.category);
      if (filters?.search) query.set("search", filters.search);
      if (filters?.account) query.set("account", filters.account);
      if (filters?.paymentMethod) query.set("payment_method", filters.paymentMethod);
      if (filters?.category2) query.set("category2", filters.category2);
      const suffix = query.size > 0 ? `?${query.toString()}` : "";
      return requestDownload(`/export/transactions.csv${suffix}`, "Could not export transactions.");
    },
  },
};
