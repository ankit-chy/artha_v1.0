import { useEffect, useState } from "react";
import { api } from "../services/api";
import type { RecurringPattern } from "../types";
import { formatCurrency } from "../utils";

function RecurringTransactions({ refreshToken }: { refreshToken: number }) {
  const [patterns, setPatterns] = useState<RecurringPattern[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const loadPatterns = async () => {
      setLoading(true);
      setError("");

      try {
        setPatterns(await api.recurring.list(controller.signal));
      } catch (requestError) {
        if (requestError instanceof Error && requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadPatterns();
    return () => controller.abort();
  }, [refreshToken]);

  return (
    <section className="recurring-section">
      <div>
        <h3>Recurring Transactions</h3>
        <p>Detected estimates based on transaction history. No future transactions are created.</p>
      </div>

      {loading ? (
        <p>Analyzing recurring transactions...</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : patterns.length === 0 ? (
        <p>No likely recurring patterns detected yet.</p>
      ) : (
        <div className="transaction-table-wrapper">
          <table className="transaction-table recurring-table">
            <thead>
              <tr>
                <th>Detected Merchant</th>
                <th>Account</th>
                <th>Type</th>
                <th>Typical Amount</th>
                <th>Frequency</th>
                <th>Last Payment</th>
                <th>Expected Next</th>
                <th>Confidence</th>
                <th>Occurrences</th>
              </tr>
            </thead>
            <tbody>
              {patterns.map((pattern) => (
                <tr key={`${pattern.account}-${pattern.type}-${pattern.merchant}`}>
                  <td>{pattern.merchant}</td>
                  <td>{pattern.account}</td>
                  <td>{pattern.type === "income" ? "Income" : "Expense"}</td>
                  <td className={`amount ${pattern.type}`}>{formatCurrency(pattern.typicalAmount)}</td>
                  <td className="frequency-label">{pattern.frequency}</td>
                  <td>{pattern.lastTransactionDate}</td>
                  <td>{pattern.estimatedNextDate} <small>(estimated)</small></td>
                  <td>{pattern.confidence}%</td>
                  <td>{pattern.occurrences}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default RecurringTransactions;
