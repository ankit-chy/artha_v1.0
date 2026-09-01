import { useEffect, useState, type FormEvent } from "react";
import { api } from "../services/api";
import type { Goal, GoalInput } from "../types";
import { formatCurrency } from "../utils";

function GoalCard({ goal, onUpdated, onDeleted }: { goal: Goal; onUpdated: (goal: Goal) => void; onDeleted: (id: number) => void }) {
  const [currentAmount, setCurrentAmount] = useState(String(goal.current_amount));
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(goal.name);
  const [targetAmount, setTargetAmount] = useState(String(goal.target_amount));
  const [targetDate, setTargetDate] = useState(goal.target_date ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const percentage = (goal.current_amount / goal.target_amount) * 100;
  const remaining = Math.max(goal.target_amount - goal.current_amount, 0);
  const overTarget = Math.max(goal.current_amount - goal.target_amount, 0);

  const updateGoal = async (values: Partial<GoalInput>) => {
    setBusy(true);
    setError("");

    try {
      const result = await api.goals.update(goal.id, values);
      onUpdated(result);
      setEditing(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update goal.");
    } finally {
      setBusy(false);
    }
  };

  const saveProgress = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void updateGoal({ current_amount: Number(currentAmount) });
  };

  const saveDetails = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void updateGoal({
      name: name.trim(),
      target_amount: Number(targetAmount),
      current_amount: Number(currentAmount),
      target_date: targetDate || null,
    });
  };

  const deleteGoal = async () => {
    setBusy(true);
    setError("");

    try {
      await api.goals.remove(goal.id);
      onDeleted(goal.id);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not delete goal.");
      setBusy(false);
    }
  };

  return (
    <article className="goal-card">
      <div className="goal-heading">
        <div>
          <h4>{goal.name}</h4>
          {goal.target_date && <small>Target date: {goal.target_date}</small>}
        </div>
        <div>
          <button type="button" disabled={busy} onClick={() => setEditing((current) => !current)}>Edit</button>
          <button type="button" disabled={busy} onClick={() => void deleteGoal()}>Delete</button>
        </div>
      </div>

      <div className="goal-amounts">
        <span>Target <strong>{formatCurrency(goal.target_amount)}</strong></span>
        <span>Saved <strong>{formatCurrency(goal.current_amount)}</strong></span>
        <span>
          {overTarget > 0 ? "Over target" : "Remaining"}
          <strong>{formatCurrency(overTarget > 0 ? overTarget : remaining)}</strong>
        </span>
        <span>Complete <strong>{percentage.toFixed(0)}%</strong></span>
      </div>

      <div className="goal-progress" aria-label={`${goal.name} ${percentage.toFixed(0)}% complete`}>
        <span style={{ width: `${Math.min(percentage, 100)}%` }} />
      </div>

      {editing ? (
        <form className="goal-edit-form" onSubmit={saveDetails}>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Goal name" required />
          <input type="number" min="0.01" step="0.01" value={targetAmount} onChange={(event) => setTargetAmount(event.target.value)} placeholder="Target amount" required />
          <input type="number" min="0" step="0.01" value={currentAmount} onChange={(event) => setCurrentAmount(event.target.value)} placeholder="Current saved" required />
          <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} aria-label="Target date" />
          <button type="submit" disabled={busy}>{busy ? "Saving..." : "Save Changes"}</button>
          <button type="button" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : (
        <form className="goal-progress-form" onSubmit={saveProgress}>
          <input type="number" min="0" step="0.01" value={currentAmount} onChange={(event) => setCurrentAmount(event.target.value)} aria-label={`Current savings for ${goal.name}`} required />
          <button type="submit" disabled={busy}>{busy ? "Saving..." : "Update Saved Amount"}</button>
        </form>
      )}

      {error && <small role="alert">{error}</small>}
    </article>
  );
}

function SavingsGoals({ refreshToken }: { refreshToken: number }) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const loadGoals = async () => {
      try {
        setGoals(await api.goals.list(controller.signal));
      } catch (requestError) {
        if (requestError instanceof Error && requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadGoals();
    return () => controller.abort();
  }, [refreshToken]);

  const createGoal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      const result = await api.goals.create({
        name: name.trim(),
        target_amount: Number(targetAmount),
        current_amount: 0,
        target_date: targetDate || null,
      });
      setGoals((current) => [result, ...current]);
      setName("");
      setTargetAmount("");
      setTargetDate("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create goal.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="goals" className="savings-goals-section">
      <div>
        <h3>Savings Goals</h3>
        <p>Track savings manually, independently from your transaction balance.</p>
      </div>

      <form className="goal-create-form" onSubmit={createGoal}>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Goal name" required />
        <input type="number" min="0.01" step="0.01" value={targetAmount} onChange={(event) => setTargetAmount(event.target.value)} placeholder="Target amount" required />
        <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} aria-label="Optional target date" />
        <button type="submit" disabled={saving}>{saving ? "Creating..." : "Create Goal"}</button>
      </form>

      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p>Loading savings goals...</p>
      ) : goals.length === 0 ? (
        <p>No savings goals yet.</p>
      ) : (
        <div className="goals-grid">
          {goals.map((goal) => (
            <GoalCard
              key={`${goal.id}-${goal.name}-${goal.target_amount}-${goal.current_amount}-${goal.target_date}`}
              goal={goal}
              onUpdated={(updated) => setGoals((current) => current.map((item) => item.id === updated.id ? updated : item))}
              onDeleted={(id) => setGoals((current) => current.filter((item) => item.id !== id))}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default SavingsGoals;
