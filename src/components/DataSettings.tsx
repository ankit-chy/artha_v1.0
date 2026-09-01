import { useState, type FormEvent } from "react";
import { api } from "../services/api";
import type { BackupFile, BackupPreview, RestoreSummary } from "../types";
import { downloadFile } from "../utils";

function DataSettings({ onRestored }: { onRestored: () => Promise<void> }) {
  const [backup, setBackup] = useState<BackupFile | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RestoreSummary | null>(null);

  const download = async () => {
    setBusy(true);
    setError("");
    try {
      const { blob, filename } = await api.backup.download();
      downloadFile(blob, filename);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create backup.");
    } finally {
      setBusy(false);
    }
  };

  const upload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("backup");
    if (!(file instanceof File) || file.size === 0) return;
    setBusy(true);
    setError("");
    setPreview(null);
    setBackup(null);
    setResult(null);
    setConfirmed(false);

    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        throw new Error("The selected file is not valid JSON.");
      }
      const validated = await api.backup.preview(parsed);
      setBackup(parsed as BackupFile);
      setPreview(validated);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not validate backup.");
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!backup || !confirmed) return;
    setBusy(true);
    setError("");

    try {
      const response = await api.backup.restore(backup, mode);
      setResult(response.summary);
      setPreview(null);
      setBackup(null);
      setConfirmed(false);
      await onRestored();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not restore backup.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="settings" className="data-settings app-section">
      <h2>Settings / Data</h2>
      <p>Download all transactions, budgets, and savings goals, or restore a versioned Artha backup.</p>
      <button type="button" disabled={busy} onClick={() => void download()}>Download Backup</button>

      <form className="backup-upload" onSubmit={upload}>
        <input type="file" name="backup" accept=".json,application/json" aria-label="Artha backup file" required />
        <button type="submit" disabled={busy}>{busy ? "Checking..." : "Preview Backup"}</button>
      </form>

      {error && <p role="alert">{error}</p>}
      {preview && (
        <div className="restore-preview">
          <h3>Restore Preview</h3>
          <p>Backup version {preview.version}, created {new Date(preview.createdAt).toLocaleString()}.</p>
          <ul>
            <li>{preview.counts.transactions} transactions</li>
            <li>{preview.counts.budgets} budgets</li>
            <li>{preview.counts.goals} savings goals</li>
          </ul>
          <label><input type="radio" name="restore-mode" checked={mode === "merge"} onChange={() => { setMode("merge"); setConfirmed(false); }} /> Merge with existing data</label>
          <label><input type="radio" name="restore-mode" checked={mode === "replace"} onChange={() => { setMode("replace"); setConfirmed(false); }} /> Replace All</label>

          {mode === "merge" ? (
            <p>
              Merge will add {preview.merge.transactionsToAdd} transactions, {preview.merge.budgetsToAdd} budgets,
              and {preview.merge.goalsToAdd} goals. It will skip {preview.merge.transactionsSkipped + preview.merge.budgetsSkipped + preview.merge.goalsSkipped} duplicates.
            </p>
          ) : (
            <p className="destructive-warning">Warning: Replace All will permanently delete current transactions, budgets, and goals before restoring this backup.</p>
          )}

          <label className="restore-confirmation">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            I understand and explicitly confirm this {mode === "replace" ? "replacement" : "merge"} restore.
          </label>
          <button type="button" disabled={!confirmed || busy} onClick={() => void restore()}>{busy ? "Restoring..." : mode === "replace" ? "Confirm Replace All" : "Confirm Merge"}</button>
        </div>
      )}

      {result && (
        <p role="status">
          Restore complete: {result.transactionsAdded} transactions, {result.budgetsAdded} budgets, and {result.goalsAdded} goals added;
          {" "}{result.transactionsSkipped + result.budgetsSkipped + result.goalsSkipped} duplicates skipped.
        </p>
      )}
    </section>
  );
}

export default DataSettings;
