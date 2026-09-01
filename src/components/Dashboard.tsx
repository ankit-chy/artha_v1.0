import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import BudgetSection from "./BudgetSection";
import SavingsGoals from "./SavingsGoals";
import RecurringTransactions from "./RecurringTransactions";
import { api } from "../services/api";
import type { Analytics } from "../types";
import { formatCurrency, getLocalDatePart } from "../utils";

const chartColors = ["#7c3aed", "#2563eb", "#0891b2", "#16a34a", "#ca8a04", "#dc2626", "#db2777", "#64748b"];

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
          {view === "overview" && <><div className="analytics-grid">
            <article className="analytics-card">
              <h3>Expense Distribution</h3>
              {analytics.spendingByCategory.length === 0 ? (
                <p>No expenses for this month.</p>
              ) : (
                <div className="chart-container">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.spendingByCategory}
                        dataKey="amount"
                        nameKey="category"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={2}
                      >
                        {analytics.spendingByCategory.map((entry, index) => (
                          <Cell key={entry.category} fill={chartColors[index % chartColors.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </article>

            <article className="analytics-card">
              <h3>Spending by Category</h3>
              {analytics.spendingByCategory.length === 0 ? (
                <p>No expenses for this month.</p>
              ) : (
                <div className="chart-container">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.spendingByCategory} margin={{ left: 8, right: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                      <Bar dataKey="amount" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </article>
          </div>

          <article className="analytics-card payment-method-card">
            <h3>Expenses by Payment Method</h3>
            {analytics.expensesByPaymentMethod.length === 0 ? (
              <p>No expense data for this month</p>
            ) : (
              <div className="payment-method-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.expensesByPaymentMethod} layout="vertical" margin={{ left: 18, right: 28 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 12 }} />
                    <YAxis type="category" dataKey="paymentMethod" width={125} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                    <Bar dataKey="amount" name="Expenses" fill="#7c3aed" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </article>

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
