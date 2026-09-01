import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";
import { api } from "../services/api";
import { categories, category2Values, paymentMethods, type Transaction } from "../types";
import { downloadFile, filterTransactions, getLocalDatePart } from "../utils";
import EditTransactionDialog from "./EditTransactionDialog";

type TypeFilter = "all" | "income" | "expense";
type ColumnKey = "select" | "serial" | "date" | "merchant" | "categories" | "type" | "amount" | "action";

const PAGE_SIZE = 10;
const COLUMN_WIDTHS_KEY = "artha.transactionColumnWidths";
const defaultColumnWidths: Record<ColumnKey, number> = {
  select: 48,
  serial: 66,
  date: 120,
  merchant: 320,
  categories: 190,
  type: 100,
  amount: 130,
  action: 150,
};
const minimumColumnWidths: Record<ColumnKey, number> = {
  select: 44,
  serial: 56,
  date: 100,
  merchant: 180,
  categories: 140,
  type: 80,
  amount: 105,
  action: 130,
};

const getInitialColumnWidths = (): Record<ColumnKey, number> => {
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMN_WIDTHS_KEY) ?? "{}") as Partial<Record<ColumnKey, unknown>>;
    return Object.fromEntries(Object.entries(defaultColumnWidths).map(([key, fallback]) => {
      const savedWidth = saved[key as ColumnKey];
      return [key, typeof savedWidth === "number" && Number.isFinite(savedWidth)
        ? Math.max(savedWidth, minimumColumnWidths[key as ColumnKey])
        : fallback];
    })) as Record<ColumnKey, number>;
  } catch {
    return defaultColumnWidths;
  }
};

function TransactionList({ transactions, loading, onDeleted, onBulkDeleted, onUpdated }: {
  transactions: Transaction[];
  loading: boolean;
  onDeleted: (id: number) => void;
  onBulkDeleted: (ids: number[]) => void;
  onUpdated: (transaction: Transaction) => void;
}) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState(() => getLocalDatePart(7));
  const [accountFilter, setAccountFilter] = useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("");
  const [category2Filter, setCategory2Filter] = useState("");
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [columnWidths, setColumnWidths] = useState(getInitialColumnWidths);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [message, setMessage] = useState("");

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
  const visibleTransactions = filteredTransactions.slice(0, visibleCount);

  useEffect(() => {
    localStorage.setItem(COLUMN_WIDTHS_KEY, JSON.stringify(columnWidths));
  }, [columnWidths]);

  const startResize = (event: ReactMouseEvent, column: ColumnKey) => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = columnWidths[column];

    const resize = (moveEvent: MouseEvent) => {
      setColumnWidths((current) => ({
        ...current,
        [column]: Math.max(minimumColumnWidths[column], startWidth + moveEvent.clientX - startX),
      }));
    };
    const stop = () => {
      document.removeEventListener("mousemove", resize);
      document.removeEventListener("mouseup", stop);
    };
    document.addEventListener("mousemove", resize);
    document.addEventListener("mouseup", stop);
  };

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
    setMonthFilter(getLocalDatePart(7));
    setAccountFilter("");
    setPaymentMethodFilter("");
    setCategory2Filter("");
    setVisibleCount(PAGE_SIZE);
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
      <div className="transactions-heading-row">
        <h2>Transactions</h2>
        <div className="export-actions">
          <button type="button" disabled={exporting} onClick={() => void exportCsv(true)}>{exporting ? "Exporting..." : "Export CSV"}</button>
          <button type="button" disabled={exporting} onClick={() => void exportCsv(false)}>Export All</button>
        </div>
      </div>
      <div className="filters" aria-label="Transaction filters">
        <input className="filter-search" type="search" placeholder="Search merchant or comments" aria-label="Search merchant or comments" value={search} onChange={(event) => { setSearch(event.target.value); setVisibleCount(PAGE_SIZE); }} />
        <select aria-label="Filter by transaction type" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value as TypeFilter); setVisibleCount(PAGE_SIZE); }}>
          <option value="all">All types</option><option value="income">Income</option><option value="expense">Expense</option>
        </select>
        <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setVisibleCount(PAGE_SIZE); }}>
          <option value="">All categories</option>
          {availableCategories.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <input className="filter-month" type="month" aria-label="Filter by month" value={monthFilter} onChange={(event) => { setMonthFilter(event.target.value); setVisibleCount(PAGE_SIZE); }} />
        <select aria-label="Filter by account" value={accountFilter} onChange={(event) => { setAccountFilter(event.target.value); setVisibleCount(PAGE_SIZE); }}>
          <option value="">All accounts</option>
          {accounts.map((account) => <option key={account} value={account}>{account}</option>)}
        </select>
        <select className="filter-payment-method" aria-label="Filter by payment method" value={paymentMethodFilter} onChange={(event) => { setPaymentMethodFilter(event.target.value); setVisibleCount(PAGE_SIZE); }}>
          <option value="">All payment methods</option>
          {availablePaymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}
        </select>
        <select aria-label="Filter by Category 2" value={category2Filter} onChange={(event) => { setCategory2Filter(event.target.value); setVisibleCount(PAGE_SIZE); }}>
          <option value="">All Category 2</option>
          {availableCategory2.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
        <button className="clear-filters" type="button" onClick={clearFilters}>Clear Filters</button>
      </div>
      <div className="bulk-actions">
        <div className="bulk-actions-primary">
          <button type="button" onClick={() => setSelectedIds(new Set(visibleTransactions.map((transaction) => transaction.id)))} disabled={visibleTransactions.length === 0}>Select All Visible</button>
          <button type="button" onClick={() => setSelectedIds(new Set())} disabled={selectedIds.size === 0}>Clear Selection</button>
          <span>{selectedIds.size} selected</span>
          <button type="button" onClick={() => void removeSelected()} disabled={selectedIds.size === 0 || deletingSelected}>{deletingSelected ? "Deleting..." : "Delete Selected"}</button>
        </div>
        <button type="button" className="reset-columns" onClick={() => setColumnWidths({ ...defaultColumnWidths })}>Reset columns</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p className="success-message" role="status">{message}</p>}
      {loading ? <p>Loading transactions...</p> : transactions.length === 0 ? <p>No transactions yet.</p> : filteredTransactions.length === 0 ? <p>No transactions match these filters.</p> : (
        <div className="transaction-table-wrapper">
          <table className="transaction-table resizable-table" style={{ width: Math.max(Object.values(columnWidths).reduce((sum, width) => sum + width, 0), 900) }}>
            <colgroup>{(Object.keys(defaultColumnWidths) as ColumnKey[]).map((column) => <col key={column} style={{ width: columnWidths[column] }} />)}</colgroup>
            <thead><tr>{([
              ["select", <span className="visually-hidden">Select</span>],
              ["serial", "S.No."],
              ["date", "Date"],
              ["merchant", "Transaction"],
              ["categories", "Categories"],
              ["type", "Type"],
              ["amount", "Amount"],
              ["action", "Action"],
            ] as const).map(([column, label]) => <th key={column}>{label}<span className="column-resize-handle" aria-hidden="true" onMouseDown={(event) => startResize(event, column)} /></th>)}</tr></thead>
            <tbody>{visibleTransactions.map((transaction, index) => (
              <tr key={transaction.id}>
                <td><input type="checkbox" aria-label={`Select ${transaction.merchant} on ${transaction.date}`} checked={selectedIds.has(transaction.id)} onChange={(event) => setSelectedIds((current) => {
                  const next = new Set(current);
                  if (event.target.checked) next.add(transaction.id); else next.delete(transaction.id);
                  return next;
                })} /></td>
                <td>{index + 1}</td>
                <td>{transaction.date}</td>
                <td className="merchant-cell" title={transaction.merchant}><strong className="merchant-name">{transaction.merchant}</strong><small className="transaction-meta">{transaction.account} · {transaction.payment_method}</small>{transaction.comments && <small className="transaction-comment">{transaction.comments}</small>}</td>
                <td>{transaction.category}<small className="transaction-meta">{transaction.category2}</small></td><td>{transaction.type === "income" ? "Income" : "Expense"}</td>
                <td className={`amount ${transaction.type}`}>{transaction.type === "income" ? "+" : "-"}₹{transaction.amount}</td>
                <td><div className="row-actions"><button type="button" onClick={() => { setMessage(""); setEditingTransaction(transaction); }}>Edit</button><button type="button" onClick={() => void remove(transaction.id)}>Delete</button></div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!loading && filteredTransactions.length > 0 && (
        <div className="transaction-list-footer">
          <span>Showing {Math.min(visibleCount, filteredTransactions.length)} of {filteredTransactions.length} transactions</span>
          <div>
            {visibleCount < filteredTransactions.length && (
              <button type="button" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, filteredTransactions.length - visibleCount)} more
              </button>
            )}
            {visibleCount > PAGE_SIZE && <button type="button" onClick={() => setVisibleCount(PAGE_SIZE)}>Show less</button>}
          </div>
        </div>
      )}
      {editingTransaction && <EditTransactionDialog
        transaction={editingTransaction}
        onCancel={() => setEditingTransaction(null)}
        onUpdated={(updated) => {
          onUpdated(updated);
          setEditingTransaction(null);
          setMessage("Transaction updated");
        }}
      />}
    </section>
  );
}

export default TransactionList;
