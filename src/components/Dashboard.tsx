import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import BudgetSection from "./BudgetSection";
import SavingsGoals from "./SavingsGoals";
import RecurringTransactions from "./RecurringTransactions";
import { api } from "../services/api";
import type { Analytics } from "../types";
import { formatCurrency, getLocalDatePart } from "../utils";

const categoryColors = [
  "var(--chart-category-1)", "var(--chart-category-2)", "var(--chart-category-3)",
  "var(--chart-category-4)", "var(--chart-category-5)",
];
const paymentColors = [
  "var(--chart-payment-1)", "var(--chart-payment-2)", "var(--chart-payment-3)",
  "var(--chart-payment-4)", "var(--chart-payment-5)",
];
const purposeColors: Record<string, string> = {
  Need: "var(--chart-need)",
  Want: "var(--chart-want)",
  Saving: "var(--chart-saving)",
  Investment: "var(--chart-investment)",
  "Loan Repayment": "var(--chart-loan)",
  Transfer: "var(--chart-transfer)",
  Other: "var(--chart-other)",
  Unassigned: "var(--chart-other)",
};

type BreakdownItem = { label: string; amount: number; color: string };

function BreakdownTable({ items, labelHeading }: { items: BreakdownItem[]; labelHeading: string }) {
  const total = items.reduce((sum, item) => sum + item.amount, 0);

  return (
    <div className="analytics-breakdown">
      <div className="breakdown-header"><span>{labelHeading}</span><span>Amount</span><span>Share</span></div>
      {items.map((item) => (
        <div className="breakdown-row" key={item.label}>
          <span className="breakdown-label"><i style={{ background: item.color }} />{item.label}</span>
          <strong>{formatCurrency(item.amount)}</strong>
          <span>{total > 0 ? `${((item.amount / total) * 100).toFixed(1)}%` : "0%"}</span>
        </div>
      ))}
    </div>
  );
}

type DashboardProps = {
  refreshToken: number;
  view: "overview" | "planning";
};

function Dashboard({ refreshToken, view }: DashboardProps) {
  const [month, setMonth] = useState(() => getLocalDatePart(7));
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [budgetRefreshToken, setBudgetRefreshToken] = useState(0);
  const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${month}-01T00:00:00Z`));

  useEffect(() => {
    const controller = new AbortController();

    const loadAnalytics = async () => {
      setLoading(true);
      setError("");

      try {
        setAnalytics(await api.analytics.get(month, controller.signal));
      } catch (requestError) {
        if (requestError instanceof Error && requestError.name !== "AbortError") {
          setError(requestError.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadAnalytics();
    return () => controller.abort();
  }, [month, refreshToken, budgetRefreshToken]);

  return (
    <section id="dashboard" className="dashboard-section">
      <div className="section-heading">
        <div>
          <h2>{view === "overview" ? "Overview" : "Planning"}</h2>
          <p>{view === "overview" ? "Monthly overview of your persisted transactions." : "Budgets, recurring activity, and savings goals."}</p>
        </div>
        <label className="month-selector">
          Month
          <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
      </div>

      {loading ? (
        <p>Loading dashboard...</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : analytics ? (
        <>
          {view === "overview" && <><div className="summary-grid">
            <article className="summary-card income-card">
              <span>Total Income</span>
              <strong>{formatCurrency(analytics.totalIncome)}</strong>
            </article>
            <article className="summary-card expense-card">
              <span>Total Expenses</span>
              <strong>{formatCurrency(analytics.totalExpenses)}</strong>
            </article>
            <article className="summary-card">
              <span>Net Balance</span>
              <strong>{formatCurrency(analytics.netBalance)}</strong>
            </article>
            <article className="summary-card">
              <span>Transactions</span>
              <strong>{analytics.transactionCount}</strong>
            </article>
          </div>

          </>}

          {view === "planning" && <BudgetSection
            month={month}
            budgets={analytics.budgetProgress}
            onChanged={() => setBudgetRefreshToken((current) => current + 1)}
          />}
          {view === "overview" && <><div className="dashboard-analytics-stack">
            {(() => {
              const items = analytics.spendingByCategory.map((entry, index) => ({
                label: entry.category,
                amount: entry.amount,
                color: categoryColors[index % categoryColors.length],
              }));
              return <article className="analytics-card category-analytics-card">
                <h3>Spending by Category</h3><p className="analytics-subtitle">Category 1 · {monthLabel}</p>
                {items.length === 0 ? <p className="analytics-empty">No expense data for this month</p> : <div className="chart-breakdown-layout">
                  <div className="chart-container"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={items} dataKey="amount" nameKey="label" innerRadius={55} outerRadius={88} paddingAngle={2}>{items.map((item) => <Cell key={item.label} fill={item.color} />)}</Pie><Tooltip formatter={(value) => formatCurrency(Number(value))} /></PieChart></ResponsiveContainer></div>
                  <BreakdownTable items={items} labelHeading="Category" />
                </div>}
              </article>;
            })()}

            {(() => {
              const items = analytics.expensesByCategory2.map((entry) => ({ label: entry.category2, amount: entry.amount, color: purposeColors[entry.category2] ?? purposeColors.Other }));
              return <article className="analytics-card purpose-analytics-card">
                <h3>Need, Want & Financial Purpose</h3><p className="analytics-subtitle">Category 2 · {monthLabel}</p>
                {items.length === 0 ? <p className="analytics-empty">No expense data for this month</p> : <div className="chart-breakdown-layout">
                  <div className="breakdown-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={items} layout="vertical" margin={{ left: 14, right: 20 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" tick={{ fontSize: 12 }} /><YAxis type="category" dataKey="label" width={105} tick={{ fontSize: 12 }} /><Tooltip formatter={(value) => formatCurrency(Number(value))} /><Bar dataKey="amount" name="Expenses" radius={[0, 4, 4, 0]}>{items.map((item) => <Cell key={item.label} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer></div>
                  <BreakdownTable items={items} labelHeading="Purpose" />
                </div>}
              </article>;
            })()}

            {(() => {
              const items = analytics.expensesByPaymentMethod.map((entry, index) => ({ label: entry.paymentMethod, amount: entry.amount, color: paymentColors[index % paymentColors.length] }));
              return <article className="analytics-card payment-method-card">
                <h3>Expenses by Payment Method</h3><p className="analytics-subtitle">{monthLabel}</p>
                {items.length === 0 ? <p className="analytics-empty">No expense data for this month</p> : <div className="chart-breakdown-layout">
                  <div className="breakdown-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={items} layout="vertical" margin={{ left: 18, right: 24 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" tick={{ fontSize: 12 }} /><YAxis type="category" dataKey="label" width={125} tick={{ fontSize: 12 }} /><Tooltip formatter={(value) => formatCurrency(Number(value))} /><Bar dataKey="amount" name="Expenses" radius={[0, 4, 4, 0]}>{items.map((item) => <Cell key={item.label} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer></div>
                  <BreakdownTable items={items} labelHeading="Payment Method" />
                </div>}
              </article>;
            })()}
          </div>

          <div className="analytics-grid">
            <article className="analytics-card">
              <h3>Top 5 Expense Categories</h3>
              {analytics.topExpenseCategories.length === 0 ? (
                <p>No expense categories for this month.</p>
              ) : (
                <ol className="category-ranking">
                  {analytics.topExpenseCategories.map((item) => (
                    <li key={item.category}>
                      <span>{item.category}</span>
                      <strong>{formatCurrency(item.amount)}</strong>
                    </li>
                  ))}
                </ol>
              )}
            </article>

            <article className="analytics-card">
              <h3>Recent 5 Transactions</h3>
              {analytics.recentTransactions.length === 0 ? (
                <p>No transactions for this month.</p>
              ) : (
                <ul className="recent-transactions">
                  {analytics.recentTransactions.map((transaction) => (
                    <li key={transaction.id}>
                      <span>
                        <strong>{transaction.merchant}</strong>
                        <small>{transaction.date} · {transaction.account} · {transaction.category}</small>
                      </span>
                      <strong className={`amount ${transaction.type}`}>
                        {transaction.type === "income" ? "+" : "-"}{formatCurrency(transaction.amount)}
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </div></>}
        </>
      ) : null}
      {view === "planning" && <RecurringTransactions refreshToken={refreshToken} />}
      {view === "planning" && <SavingsGoals refreshToken={refreshToken} />}
    </section>
  );
}

export default Dashboard;
