import type { TransactionInput } from "./types";

export type TransactionDraft = Omit<TransactionInput, "amount"> & { amount: string };

export const transactionDraftToInput = (draft: TransactionDraft): TransactionInput => ({
  ...draft,
  merchant: draft.merchant.trim(),
  amount: Number(draft.amount),
  account: draft.account.trim() || "Unassigned",
  category: draft.category.trim() || "Unassigned",
  comments: draft.comments.trim(),
});
