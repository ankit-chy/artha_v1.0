import { category2Values, paymentMethods, type TransactionType } from "../types";
import type { TransactionDraft } from "../transactionDraft";
import AccountSelect from "./AccountSelect";
import CategorySelect from "./CategorySelect";

type TransactionFieldsProps = {
  value: TransactionDraft;
  onChange: <Key extends keyof TransactionDraft>(key: Key, value: TransactionDraft[Key]) => void;
};

function TransactionFields({ value, onChange }: TransactionFieldsProps) {
  return (
    <>
      <label>Type<select value={value.type} onChange={(event) => onChange("type", event.target.value as TransactionType)}>
        <option value="expense">Expense</option>
        <option value="income">Income</option>
      </select></label>
      <label>Merchant<input placeholder="Merchant / Source" value={value.merchant} onChange={(event) => onChange("merchant", event.target.value)} required autoFocus /></label>
      <label>Amount<input type="number" min="0.01" step="0.01" placeholder="Amount" value={value.amount} onChange={(event) => onChange("amount", event.target.value)} required /></label>
      <label>Account<AccountSelect value={value.account} onChange={(account) => onChange("account", account)} ariaLabel="Account" /></label>
      <label>Payment Method<select value={value.payment_method} onChange={(event) => onChange("payment_method", event.target.value)}>
        {paymentMethods.map((option) => <option key={option} value={option}>{option}</option>)}
      </select></label>
      <label>Category 1<CategorySelect value={value.category} onChange={(category) => onChange("category", category)} ariaLabel="Category 1" /></label>
      <label>Category 2<select value={value.category2} onChange={(event) => onChange("category2", event.target.value)}>
        {category2Values.map((option) => <option key={option} value={option}>{option}</option>)}
      </select></label>
      <label>Date<input type="date" value={value.date} onChange={(event) => onChange("date", event.target.value)} required /></label>
      <label className="transaction-comments-field">Notes / Comments<textarea rows={2} maxLength={2000} placeholder="Add a note" value={value.comments} onChange={(event) => onChange("comments", event.target.value)} /></label>
    </>
  );
}

export default TransactionFields;
