import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { api } from "../services/api";
import type { Transaction } from "../types";
import { transactionDraftToInput, type TransactionDraft } from "../transactionDraft";
import TransactionFields from "./TransactionFields";

function toDraft(transaction: Transaction): TransactionDraft {
  return {
    type: transaction.type,
    merchant: transaction.merchant,
    amount: String(transaction.amount),
    category: transaction.category,
    date: transaction.date,
    account: transaction.account,
    payment_method: transaction.payment_method,
    category2: transaction.category2,
    comments: transaction.comments,
  };
}

function EditTransactionDialog({ transaction, onCancel, onUpdated }: {
  transaction: Transaction;
  onCancel: () => void;
  onUpdated: (transaction: Transaction) => void;
}) {
  const [draft, setDraft] = useState(() => toDraft(transaction));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onCancel();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onCancel, saving]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      onUpdated(await api.transactions.update(transaction.id, transactionDraftToInput(draft)));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update transaction.");
    } finally {
      setSaving(false);
    }
  };

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && !saving) onCancel();
  };

  return (
    <div className="modal-backdrop" onMouseDown={closeFromBackdrop}>
      <section className="edit-transaction-dialog" role="dialog" aria-modal="true" aria-labelledby="edit-transaction-title">
        <div className="modal-heading">
          <div><h2 id="edit-transaction-title">Edit Transaction</h2><p>Update transaction #{transaction.id}</p></div>
          <button type="button" aria-label="Close edit transaction" onClick={onCancel} disabled={saving}>×</button>
        </div>
        <form className="transaction-form edit-transaction-form" onSubmit={submit}>
          <TransactionFields value={draft} onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} />
          <div className="modal-actions">
            <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
            <button type="submit" disabled={saving}>{saving ? "Saving..." : "Save Changes"}</button>
          </div>
        </form>
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  );
}

export default EditTransactionDialog;
