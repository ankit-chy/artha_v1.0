import { useEffect, useState } from "react";
import "./App.css";
import Dashboard from "./components/Dashboard";
import DataSettings from "./components/DataSettings";
import ReceiptImport from "./components/ReceiptImport";
import StatementImport from "./components/StatementImport";
import TransactionForm from "./components/TransactionForm";
import TransactionList from "./components/TransactionList";
import { api } from "./services/api";
import type { Transaction } from "./types";

function App() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [transactionRefreshToken, setTransactionRefreshToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    const loadTransactions = async () => {
      try {
        setTransactions(await api.transactions.list(controller.signal));
      } catch (requestError) {
        if (requestError instanceof Error && requestError.name !== "AbortError") {
          setLoadError("Could not load transactions. Please make sure the API is running.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadTransactions();
    return () => controller.abort();
  }, []);

  const markTransactionsChanged = () => setTransactionRefreshToken((current) => current + 1);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1>Artha</h1>
          <p>Personal Finance Manager</p>
        </div>
        <nav aria-label="Primary navigation">
          <a href="#dashboard">Dashboard</a>
          <a href="#transactions">Transactions</a>
          <a href="#import">Import</a>
          <a href="#receipts">Receipts</a>
          <a href="#budgets">Budgets</a>
          <a href="#goals">Goals</a>
          <a href="#settings">Settings</a>
        </nav>
      </header>

      <main>
        <Dashboard refreshToken={transactionRefreshToken} />
        <div className="transaction-workspace">
          <TransactionForm onCreated={(transaction) => {
            setTransactions((current) => [transaction, ...current]);
            markTransactionsChanged();
          }} />

          {loadError && <p role="alert">{loadError}</p>}

          <TransactionList transactions={transactions} loading={loading} onDeleted={(id) => {
            setTransactions((current) => current.filter((transaction) => transaction.id !== id));
            markTransactionsChanged();
          }} onBulkDeleted={(ids) => {
            const removed = new Set(ids);
            setTransactions((current) => current.filter((transaction) => !removed.has(transaction.id)));
            markTransactionsChanged();
          }} />

          <StatementImport onConfirmed={(updatedTransactions) => {
            setTransactions(updatedTransactions);
            markTransactionsChanged();
          }} />

          <ReceiptImport onCreated={(transaction) => {
            setTransactions((current) => [transaction, ...current]);
            markTransactionsChanged();
          }} />

          <DataSettings onRestored={async () => {
            setTransactions(await api.transactions.list());
            markTransactionsChanged();
          }} />
        </div>
      </main>
    </div>
  );
}

export default App;
