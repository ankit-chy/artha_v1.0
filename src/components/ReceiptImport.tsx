import { useState, type FormEvent } from "react";
import { api } from "../services/api";
import { categories, category2Values, paymentMethods, type Category, type ReceiptPreview, type Transaction, type TransactionInput, type TransactionType } from "../types";
import AccountSelect from "./AccountSelect";

function ReceiptImport({ onCreated }: { onCreated: (transaction: Transaction) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ReceiptPreview | null>(null);
  const [transaction, setTransaction] = useState<TransactionInput | null>(null);
  const [duplicate, setDuplicate] = useState<Transaction | null>(null);
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const processReceipt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) return;
    setProcessing(true);
    setError("");
    setMessage("");
    setPreview(null);
    setTransaction(null);
    setDuplicate(null);
    setDuplicateAcknowledged(false);

    try {
      const result = await api.receipts.preview(file);
      setPreview(result);
      setTransaction({
        merchant: result.merchant,
        amount: result.amount,
        date: result.date,
        category: result.category,
        type: result.type,
        account: "",
        payment_method: result.payment_method,
        category2: result.category2,
        comments: result.comments,
      });
      setDuplicate(result.matchedTransaction);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Receipt OCR failed. Try a clearer image.");
    } finally {
      setProcessing(false);
    }
  };

  const updateField = <Key extends keyof TransactionInput>(key: Key, value: TransactionInput[Key]) => {
    setTransaction((current) => current ? { ...current, [key]: value } : current);
    setDuplicate(null);
    setDuplicateAcknowledged(false);
  };

  const confirm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!transaction) return;
    setSaving(true);
    setError("");

    try {
      const duplicateResult = await api.receipts.findDuplicate(transaction);
      if (duplicateResult.matchedTransaction && !duplicateAcknowledged) {
        setDuplicate(duplicateResult.matchedTransaction);
        setDuplicateAcknowledged(true);
        setSaving(false);
        return;
      }

      const created = await api.transactions.create(transaction);
      onCreated(created);
      setPreview(null);
      setTransaction(null);
      setFile(null);
      setDuplicate(null);
      setDuplicateAcknowledged(false);
      setMessage("Receipt transaction added successfully.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save the receipt transaction.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="receipts" className="receipt-section app-section">
      <h2>Receipt Import</h2>
      <p>OCR provides an editable estimate. Nothing is saved until you confirm.</p>
      <form onSubmit={processReceipt}>
        <input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" aria-label="Receipt image" onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          setPreview(null);
          setTransaction(null);
          setDuplicate(null);
          setError("");
          setMessage("");
        }} required />
        <button type="submit" disabled={!file || processing}>{processing ? "Reading Receipt..." : "Preview Receipt"}</button>
      </form>

      {error && <p role="alert">{error}</p>}
      {message && <p>{message}</p>}
      {preview && transaction && (
        <div className="receipt-preview">
          <p>OCR confidence: {preview.confidence}%</p>
          {preview.warnings.length > 0 && <ul>{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
          {duplicate && (
            <p className="duplicate-warning" role="status">
              Likely duplicate of #{duplicate.id}: {duplicate.date} — {duplicate.merchant} — ₹{duplicate.amount}.
              {duplicateAcknowledged ? " Confirm again to import anyway." : ""}
            </p>
          )}

          <form className="receipt-edit-form" onSubmit={confirm}>
            <label>Merchant<input value={transaction.merchant} onChange={(event) => updateField("merchant", event.target.value)} required /></label>
            <label>Amount<input type="number" min="0.01" step="0.01" value={transaction.amount || ""} onChange={(event) => updateField("amount", Number(event.target.value))} required /></label>
            <label>Date<input type="date" value={transaction.date} onChange={(event) => updateField("date", event.target.value)} required /></label>
            <label>Category<select value={transaction.category} onChange={(event) => updateField("category", event.target.value as Category)}>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
            <label>Category 2<select value={transaction.category2} onChange={(event) => updateField("category2", event.target.value)}>{category2Values.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
            <label>Type<select value={transaction.type} onChange={(event) => updateField("type", event.target.value as TransactionType)}><option value="expense">Expense</option><option value="income">Income</option></select></label>
            <label>Account<AccountSelect value={transaction.account} onChange={(value) => updateField("account", value)} ariaLabel="Receipt account" /></label>
            <label>Payment Method<select value={transaction.payment_method} onChange={(event) => updateField("payment_method", event.target.value)}>{paymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}</select></label>
            <label className="transaction-comments-field">Notes / Comments<textarea rows={2} maxLength={2000} value={transaction.comments} onChange={(event) => updateField("comments", event.target.value)} /></label>
            <button type="submit" disabled={saving}>{saving ? "Saving..." : duplicateAcknowledged ? "Import Anyway" : "Confirm Transaction"}</button>
          </form>

          <details>
            <summary>Raw OCR text</summary>
            <pre>{preview.rawText}</pre>
          </details>
        </div>
      )}
    </section>
  );
}

export default ReceiptImport;
