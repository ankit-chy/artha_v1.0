import { useState, type FormEvent } from "react";
import { api } from "../services/api";
import { categories, category2Values, paymentMethods, type Category, type Transaction, type TransactionType } from "../types";
import { getLocalDatePart } from "../utils";
import AccountSelect from "./AccountSelect";

function TransactionForm({ onCreated }: { onCreated: (transaction: Transaction) => void }) {
  const [type, setType] = useState<TransactionType>("expense");
  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState<Category>("Other");
  const [date, setDate] = useState(() => getLocalDatePart(10));
  const [account, setAccount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Unassigned");
  const [category2, setCategory2] = useState("Other");
  const [comments, setComments] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!amount || !merchant.trim() || !date) return;
    setSubmitting(true);
    setError("");

    try {
      const transaction = await api.transactions.create({
        type,
        merchant: merchant.trim(),
        amount: Number(amount),
        category,
        date,
        account: account.trim() || "Unassigned",
        payment_method: paymentMethod,
        category2,
        comments: comments.trim(),
      });
      onCreated(transaction);
      setAmount("");
      setMerchant("");
      setComments("");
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
        <label>Type<select value={type} onChange={(event) => setType(event.target.value as TransactionType)}>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select></label>
        <label>Merchant<input placeholder="Merchant / Source" value={merchant} onChange={(event) => setMerchant(event.target.value)} required /></label>
        <label>Amount<input type="number" min="0.01" step="0.01" placeholder="Amount" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
        <label>Account<AccountSelect value={account} onChange={setAccount} ariaLabel="Account" /></label>
        <label>Payment Method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
          {paymentMethods.map((option) => <option key={option} value={option}>{option}</option>)}
        </select></label>
        <label>Category 1<select value={category} onChange={(event) => setCategory(event.target.value as Category)}>
          {categories.map((option) => <option key={option} value={option}>{option}</option>)}
        </select></label>
        <label>Category 2<select value={category2} onChange={(event) => setCategory2(event.target.value)}>
          {category2Values.map((option) => <option key={option} value={option}>{option}</option>)}
        </select></label>
        <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
        <label className="transaction-comments-field">Notes / Comments<textarea rows={2} maxLength={2000} placeholder="Optional note" value={comments} onChange={(event) => setComments(event.target.value)} /></label>
        <button type="submit" disabled={submitting}>{submitting ? "Adding..." : "Add"}</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default TransactionForm;
