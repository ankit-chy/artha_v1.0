import { useMemo, useState } from "react";
import { api } from "../services/api";
import { categories, category2Values, paymentMethods, type Transaction } from "../types";
import { downloadFile, filterTransactions } from "../utils";

type TypeFilter = "all" | "income" | "expense";

function TransactionList({ transactions, loading, onDeleted, onBulkDeleted }: {
  transactions: Transaction[];
  loading: boolean;
  onDeleted: (id: number) => void;
  onBulkDeleted: (ids: number[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("");
  const [category2Filter, setCategory2Filter] = useState("");
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [deletingSelected, setDeletingSelected] = useState(false);

  const accounts = useMemo(() => [...new Set(transactions.map((transaction) => transaction.account))].sort(), [transactions]);
  const availableCategories = useMemo(() => [...new Set([...categories, ...transactions.map((transaction) => transaction.category)])].sort(), [transactions]);
  const availablePaymentMethods = useMemo(() => [...new Set([...paymentMethods, ...transactions.map((transaction) => transaction.payment_method)])].sort(), [transactions]);
  const availableCategory2 = useMemo(() => [...new Set([...category2Values, ...transactions.map((transaction) => transaction.category2)])].sort(), [transactions]);

  const filteredTransactions = useMemo(() => {
    return filterTransactions(transactions, {
      search,
      type: typeFilter,
      category: categoryFilter,
      month: monthFilter,
      account: accountFilter,
      paymentMethod: paymentMethodFilter,
      category2: category2Filter,
    });
  }, [transactions, search, typeFilter, categoryFilter, monthFilter, accountFilter, paymentMethodFilter, category2Filter]);

  const remove = async (id: number) => {
    setError("");
    try {
      await api.transactions.remove(id);
      setSelectedIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      onDeleted(id);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not delete transaction. Please try again.");
    }
  };

  const removeSelected = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0 || !window.confirm(`Delete ${ids.length} selected transactions?`)) return;
    setDeletingSelected(true);
    setError("");
    try {
      await api.transactions.removeBulk(ids);
      setSelectedIds(new Set());
      onBulkDeleted(ids);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not delete selected transactions.");
    } finally {
      setDeletingSelected(false);
    }
  };

  const clearFilters = () => {
    setSearch("");
    setTypeFilter("all");
    setCategoryFilter("");
    setMonthFilter("");
    setAccountFilter("");
    setPaymentMethodFilter("");
    setCategory2Filter("");
  };

  const exportCsv = async (filtered: boolean) => {
    setExporting(true);
    setError("");
    try {
      const filters = filtered ? {
        month: monthFilter || undefined,
        type: typeFilter === "all" ? undefined : typeFilter,
        category: categoryFilter || undefined,
        search: search.trim() || undefined,
        account: accountFilter || undefined,
        paymentMethod: paymentMethodFilter || undefined,
        category2: category2Filter || undefined,
      } : undefined;
      const { blob, filename } = await api.export.transactions(filters);
      downloadFile(blob, filename);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not export transactions.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section id="transactions" className="app-section">
      <h2>Transactions</h2>
      <div className="export-actions">
        <button type="button" disabled={exporting} onClick={() => void exportCsv(true)}>{exporting ? "Exporting..." : "Export CSV"}</button>
        <button type="button" disabled={exporting} onClick={() => void exportCsv(false)}>Export All</button>
      </div>
      <div className="filters" aria-label="Transaction filters">
        <input type="search" placeholder="Search merchant or comments" aria-label="Search merchant or comments" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select aria-label="Filter by transaction type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}>
          <option value="all">All types</option><option value="income">Income</option><option value="expense">Expense</option>
        </select>
        <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
          <option value="">All categories</option>
          {availableCategories.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <input type="month" aria-label="Filter by month" value={monthFilter} onChange={(event) => setMonthFilter(event.target.value)} />
        <select aria-label="Filter by account" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)}>
          <option value="">All accounts</option>
          {accounts.map((account) => <option key={account} value={account}>{account}</option>)}
        </select>
        <select aria-label="Filter by payment method" value={paymentMethodFilter} onChange={(event) => setPaymentMethodFilter(event.target.value)}>
          <option value="">All payment methods</option>
          {availablePaymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}
        </select>
        <select aria-label="Filter by Category 2" value={category2Filter} onChange={(event) => setCategory2Filter(event.target.value)}>
          <option value="">All Category 2</option>
          {availableCategory2.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
        <button type="button" onClick={clearFilters}>Clear Filters</button>
      </div>
      <div className="bulk-actions">
        <button type="button" onClick={() => setSelectedIds(new Set(filteredTransactions.map((transaction) => transaction.id)))} disabled={filteredTransactions.length === 0}>Select All Visible</button>
        <button type="button" onClick={() => setSelectedIds(new Set())} disabled={selectedIds.size === 0}>Clear Selection</button>
        <span>{selectedIds.size} selected</span>
        <button type="button" onClick={() => void removeSelected()} disabled={selectedIds.size === 0 || deletingSelected}>{deletingSelected ? "Deleting..." : "Delete Selected"}</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading ? <p>Loading transactions...</p> : transactions.length === 0 ? <p>No transactions yet.</p> : filteredTransactions.length === 0 ? <p>No transactions match these filters.</p> : (
        <div className="transaction-table-wrapper">
          <table className="transaction-table">
            <thead><tr><th><span className="visually-hidden">Select</span></th><th>Date</th><th>Transaction</th><th>Categories</th><th>Type</th><th>Amount</th><th>Action</th></tr></thead>
            <tbody>{filteredTransactions.map((transaction) => (
              <tr key={transaction.id}>
                <td><input type="checkbox" aria-label={`Select ${transaction.merchant} on ${transaction.date}`} checked={selectedIds.has(transaction.id)} onChange={(event) => setSelectedIds((current) => {
                  const next = new Set(current);
                  if (event.target.checked) next.add(transaction.id); else next.delete(transaction.id);
                  return next;
                })} /></td>
                <td>{transaction.date}</td>
                <td><strong>{transaction.merchant}</strong><small className="transaction-meta">{transaction.account} · {transaction.payment_method}</small>{transaction.comments && <small className="transaction-comment">{transaction.comments}</small>}</td>
                <td>{transaction.category}<small className="transaction-meta">{transaction.category2}</small></td><td>{transaction.type === "income" ? "Income" : "Expense"}</td>
                <td className={`amount ${transaction.type}`}>{transaction.type === "income" ? "+" : "-"}₹{transaction.amount}</td>
                <td><button type="button" onClick={() => void remove(transaction.id)}>Delete</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default TransactionList;
