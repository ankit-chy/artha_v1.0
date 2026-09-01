import { useState, type FormEvent } from "react";
import { api } from "../services/api";
import type { Transaction } from "../types";
import { getLocalDatePart } from "../utils";
import { transactionDraftToInput, type TransactionDraft } from "../transactionDraft";
import TransactionFields from "./TransactionFields";

const createInitialDraft = (): TransactionDraft => ({
  type: "expense",
  amount: "",
  merchant: "",
  category: "",
  date: getLocalDatePart(10),
  account: "",
  payment_method: "Unassigned",
  category2: "Other",
  comments: "",
});

function TransactionForm({ onCreated }: { onCreated: (transaction: Transaction) => void }) {
  const [draft, setDraft] = useState(createInitialDraft);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.amount || !draft.merchant.trim() || !draft.date) return;
    setSubmitting(true);
    setError("");

    try {
      const transaction = await api.transactions.create(transactionDraftToInput(draft));
      onCreated(transaction);
      setDraft((current) => ({ ...current, amount: "", merchant: "", comments: "" }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not add transaction. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="app-section">
      <h2>Add Transaction</h2>
      <form className="transaction-form" onSubmit={submit}>
        <TransactionFields value={draft} onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} />
        <button type="submit" disabled={submitting}>{submitting ? "Adding..." : "Add"}</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default TransactionForm;
