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

type AppSection = "overview" | "transactions" | "planning" | "data";
type Theme = "light" | "dark";

const getInitialTheme = (): Theme => {
  const stored = localStorage.getItem("artha.theme");
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

function App() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [transactionRefreshToken, setTransactionRefreshToken] = useState(0);
  const [activeSection, setActiveSection] = useState<AppSection>("overview");
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("artha.theme", theme);
  }, [theme]);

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
    <div className={`app-shell ${activeSection}-page`}>
      <header className="app-header">
        <div className="brand">
          <h1>Artha</h1>
          <p>Personal Finance Manager</p>
        </div>
        <button
          className="theme-toggle"
          type="button"
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
        >
          <span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span>
        </button>
      </header>

      <nav className="section-tabs" aria-label="Primary navigation">
        {([
          ["overview", "Overview"],
          ["transactions", "Transactions"],
          ["planning", "Planning"],
          ["data", "Import / Data"],
        ] as const).map(([section, label]) => (
          <button key={section} type="button" className={activeSection === section ? "active" : ""} aria-current={activeSection === section ? "page" : undefined} onClick={() => setActiveSection(section)}>{label}</button>
        ))}
      </nav>

      <main>
        {activeSection === "overview" && <Dashboard view="overview" refreshToken={transactionRefreshToken} />}
        {activeSection === "planning" && <Dashboard view="planning" refreshToken={transactionRefreshToken} />}
        {activeSection === "transactions" && <div className="transaction-workspace">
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
          }} onUpdated={(updated) => {
            setTransactions((current) => current.map((transaction) => transaction.id === updated.id ? updated : transaction));
            markTransactionsChanged();
          }} />
        </div>}

        {activeSection === "data" && <div className="data-workspace">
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
        </div>}
      </main>
    </div>
  );
}

export default App;
