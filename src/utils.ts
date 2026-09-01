export const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);

export const getLocalDatePart = (length: 7 | 10) => {
  const today = new Date();
  const offset = today.getTimezoneOffset() * 60_000;
  return new Date(today.getTime() - offset).toISOString().slice(0, length);
};

export type TransactionFilters = {
  search: string;
  type: "all" | TransactionType;
  category: string;
  month: string;
  account: string;
  paymentMethod: string;
  category2: string;
};

export const filterTransactions = (transactions: Transaction[], filters: TransactionFilters) => {
  const search = filters.search.trim().toLowerCase();
  return transactions
    .filter((transaction) =>
      (transaction.merchant.toLowerCase().includes(search) || transaction.comments.toLowerCase().includes(search)) &&
      (filters.type === "all" || transaction.type === filters.type) &&
      (!filters.category || transaction.category === filters.category) &&
      (!filters.account || transaction.account === filters.account) &&
      (!filters.paymentMethod || transaction.payment_method === filters.paymentMethod) &&
      (!filters.category2 || transaction.category2 === filters.category2) &&
      (!filters.month || transaction.date.startsWith(`${filters.month}-`)),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
};

export const downloadFile = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};
import type { Transaction, TransactionType } from "./types";
