import { useMemo, useState, type FormEvent } from "react";
import { api } from "../services/api";
import { categories, type BudgetProgress } from "../types";
import { formatCurrency } from "../utils";

type BudgetSectionProps = { month: string; budgets: BudgetProgress[]; onMonthChange: (month: string) => void; onChanged: () => void };

const emptyProgress = (category: string): BudgetProgress => ({
  budgetId: null, category, spent: 0, budget: 0, remaining: 0, percentageUsed: 0, status: "within",
});

const statusLabels: Record<BudgetProgress["status"], string> = {
  within: "Within",
  near: "Near limit",
  over: "Over budget",
};

function BudgetCard({ month, budget, onChanged }: { month: string; budget: BudgetProgress; onChanged: () => void }) {
  const [monthlyLimit, setMonthlyLimit] = useState(budget.budget > 0 ? String(budget.budget) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.budgets.save(budget.category, Number(monthlyLimit), month);
      onChanged();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save budget.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (budget.budgetId === null) return;
    setSaving(true);
    setError("");
    try {
      await api.budgets.remove(budget.budgetId);
      setMonthlyLimit("");
      onChanged();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not delete budget.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className={`budget-card budget-${budget.status}`}>
      <div className="budget-card-heading">
        <strong>{budget.category}</strong>
        {budget.budgetId !== null && <span className={`budget-status ${budget.status}`}>{statusLabels[budget.status]}</span>}
      </div>
      <p>{budget.budgetId !== null ? <>Spent {formatCurrency(budget.spent)} of {formatCurrency(budget.budget)}</> : <>Spent {formatCurrency(budget.spent)}</>}</p>
      <div className="budget-progress" aria-label={`${budget.category} budget ${budget.percentageUsed.toFixed(0)}% used`}><span style={{ width: `${Math.min(budget.percentageUsed, 100)}%` }} /></div>
      {budget.budgetId !== null
        ? <small>{budget.remaining >= 0 ? `${formatCurrency(budget.remaining)} remaining · ${budget.percentageUsed.toFixed(0)}% used` : `${formatCurrency(Math.abs(budget.remaining))} over budget · ${budget.percentageUsed.toFixed(0)}% used`}</small>
        : <small>No budget set</small>}
      <form className="budget-form" onSubmit={save}>
        <label className="budget-form-label" htmlFor={`budget-${budget.category}`}>Monthly Budget</label>
        <div className="budget-controls">
          <input id={`budget-${budget.category}`} type="number" min="0.01" step="0.01" value={monthlyLimit} onChange={(event) => setMonthlyLimit(event.target.value)} required />
          <button type="submit" disabled={saving}>{saving ? "Saving..." : budget.budgetId !== null ? "Update" : "Set Budget"}</button>
          {budget.budgetId !== null && <button className="danger-button" type="button" disabled={saving} onClick={() => void remove()}>Delete</button>}
        </div>
      </form>
      {error && <small role="alert">{error}</small>}
    </article>
  );
}

function BudgetSection({ month, budgets, onMonthChange, onChanged }: BudgetSectionProps) {
  const currentCategoryBudgets = useMemo(() => {
    const byCategory = new Map(budgets.map((budget) => [budget.category, budget]));
    return categories.map((category) => byCategory.get(category) ?? emptyProgress(category));
  }, [budgets]);

  return (
    <section id="budgets" className="budget-section">
      <div className="budget-section-heading">
        <h3>Category Budgets</h3>
        <label className="month-selector">Month<input type="month" value={month} onChange={(event) => onMonthChange(event.target.value)} /></label>
      </div>
      <div className="budget-grid">
        {currentCategoryBudgets.map((budget) => <BudgetCard key={`${month}-${budget.category}-${budget.budgetId}-${budget.budget}`} month={month} budget={budget} onChanged={onChanged} />)}
      </div>
    </section>
  );
}

export default BudgetSection;
