export const categories = [
  "Groceries",
  "Food & Dining",
  "Eating Out",
  "Transport",
  "Fuel",
  "Bike Care",
  "Shopping",
  "Personal Care",
  "Health",
  "Medical",
  "Bills & Utilities",
  "Rent",
  "Entertainment",
  "Travel",
  "Education",
  "Subscriptions",
  "Gifts",
  "Family",
  "Home",
  "Electronics",
  "Insurance",
  "Investment",
  "Loan/EMI",
  "Cash Withdrawal",
  "Transfer",
  "Salary",
  "Other",
  // Legacy values remain selectable for existing data and budgets.
  "Food",
  "Bills",
] as const;

export type Category = (typeof categories)[number];
export type TransactionType = "income" | "expense";

export type Transaction = {
  id: number;
  type: TransactionType;
  amount: number;
  merchant: string;
  category: string;
  account: string;
  payment_method: string;
  category2: string;
  comments: string;
  date: string;
  created_at: string;
};

export const ACCOUNT_OPTIONS = [
  "HDFC",
  "KOTAK",
  "PNB",
] as const;

export const paymentMethods = [
  "Unassigned",
  "UPI",
  "UPI - Credit Card",
  "Cash",
  "Debit Card",
  "Credit Card",
  "Net Banking",
  "Auto Debit",
  "Bank Transfer",
  "Other",
] as const;

export const category2Values = [
  "Unassigned",
  "Need",
  "Want",
  "Saving",
  "Investment",
  "Loan Repayment",
  "Transfer",
  "Other",
] as const;

export type TransactionInput = Omit<Transaction, "id" | "created_at">;

export type ImportAction = "import" | "skip" | "import_anyway" | "replace";

export type ImportPreviewRow = {
  rowNumber: number;
  date: string;
  description: string;
  debit: number | null;
  credit: number | null;
  type: TransactionType;
  amount: number;
  category: string;
  account: string;
  payment_method: string;
  category2: string;
  comments: string;
  duplicate: boolean;
  matchedTransaction: Transaction | null;
  action: ImportAction;
};

export type ImportPreview = {
  rows: ImportPreviewRow[];
  skippedRows: number;
  sheetName: string;
};

export type ImportSummary = {
  imported: number;
  replaced: number;
  skipped: number;
  failed: number;
};

export type CategoryTotal = { category: string; amount: number };

export type BudgetProgress = {
  budgetId: number | null;
  category: string;
  spent: number;
  budget: number;
  remaining: number;
  percentageUsed: number;
  status: "within" | "near" | "over";
};

export type Budget = {
  id: number;
  category: string;
  monthly_limit: number;
  month: string;
  created_at: string;
};

export type Analytics = {
  month: string;
  totalIncome: number;
  totalExpenses: number;
  netBalance: number;
  transactionCount: number;
  spendingByCategory: CategoryTotal[];
  topExpenseCategories: CategoryTotal[];
  recentTransactions: Transaction[];
  budgetProgress: BudgetProgress[];
};

export type Goal = {
  id: number;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  created_at: string;
};

export type GoalInput = Omit<Goal, "id" | "created_at">;

export type RecurringPattern = {
  merchant: string;
  account: string;
  type: TransactionType;
  typicalAmount: number;
  frequency: "weekly" | "monthly" | "yearly";
  confidence: number;
  lastTransactionDate: string;
  estimatedNextDate: string;
  occurrences: number;
};

export type ReceiptPreview = {
  merchant: string;
  amount: number;
  date: string;
  category: string;
  category2: string;
  payment_method: string;
  comments: string;
  type: TransactionType;
  confidence: number;
  rawText: string;
  warnings: string[];
  matchedTransaction: Transaction | null;
};

export type BackupFile = {
  version: number;
  createdAt: string;
  data: {
    transactions: Transaction[];
    budgets: Budget[];
    goals: Goal[];
  };
};

export type BackupPreview = {
  version: number;
  createdAt: string;
  counts: { transactions: number; budgets: number; goals: number };
  merge: {
    transactionsToAdd: number;
    transactionsSkipped: number;
    budgetsToAdd: number;
    budgetsSkipped: number;
    goalsToAdd: number;
    goalsSkipped: number;
  };
};

export type RestoreSummary = {
  transactionsAdded: number;
  transactionsSkipped: number;
  budgetsAdded: number;
  budgetsSkipped: number;
  goalsAdded: number;
  goalsSkipped: number;
};
