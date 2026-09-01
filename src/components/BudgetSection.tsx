import { useState, type FormEvent } from "react";
import { api } from "../services/api";
import type { BudgetProgress } from "../types";
import { formatCurrency } from "../utils";

type BudgetSectionProps = {
  month: string;
  budgets: BudgetProgress[];
  onChanged: () => void;
};

function BudgetRow({ month, budget, onChanged }: { month: string; budget: BudgetProgress; onChanged: () => void }) {
  const [monthlyLimit, setMonthlyLimit] = useState(budget.budget > 0 ? String(budget.budget) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const saveBudget = async (event: FormEvent<HTMLFormElement>) => {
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

  const removeBudget = async () => {
    if (budget.budgetId === null) return;
    setSaving(true);
    setError("");

    try {
      await api.budgets.remove(budget.budgetId);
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
        {budget.budgetId !== null && <span className={`budget-status ${budget.status}`}>{budget.status}</span>}
      </div>

      <p>
        Spent {formatCurrency(budget.spent)} of {budget.budget > 0 ? formatCurrency(budget.budget) : "no budget"}
      </p>

      <div className="budget-progress" aria-label={`${budget.category} budget ${budget.percentageUsed.toFixed(0)}% used`}>
        <span style={{ width: `${Math.min(budget.percentageUsed, 100)}%` }} />
      </div>

      {budget.budget > 0 && (
        <small>
          {budget.remaining >= 0
            ? `${formatCurrency(budget.remaining)} remaining · ${budget.percentageUsed.toFixed(0)}% used`
            : `${formatCurrency(Math.abs(budget.remaining))} over budget · ${budget.percentageUsed.toFixed(0)}% used`}
        </small>
      )}

      <form className="budget-form" onSubmit={saveBudget}>
        <input
          type="number"
          min="0.01"
          step="0.01"
          placeholder="Monthly limit"
          aria-label={`${budget.category} monthly budget`}
          value={monthlyLimit}
          onChange={(event) => setMonthlyLimit(event.target.value)}
          required
        />
        <button type="submit" disabled={saving}>{saving ? "Saving..." : budget.budgetId ? "Update" : "Set Budget"}</button>
        {budget.budgetId !== null && (
          <button type="button" disabled={saving} onClick={() => void removeBudget()}>Delete</button>
        )}
      </form>

      {error && <small role="alert">{error}</small>}
    </article>
  );
}

function BudgetSection({ month, budgets, onChanged }: BudgetSectionProps) {
  return (
    <section id="budgets" className="budget-section">
      <div>
        <h3>Category Budgets</h3>
        <p>Monthly limits for {month}.</p>
      </div>
      <div className="budget-grid">
        {budgets.map((budget) => (
          <BudgetRow
            key={`${month}-${budget.category}-${budget.budgetId}-${budget.budget}`}
            month={month}
            budget={budget}
            onChanged={onChanged}
          />
        ))}
      </div>
    </section>
  );
}

export default BudgetSection;
