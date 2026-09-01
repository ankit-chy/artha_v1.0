import { useState, type FormEvent } from "react";
import { api } from "../services/api";
import { categories, category2Values, paymentMethods, type ImportAction, type ImportPreviewRow, type Transaction } from "../types";
import AccountSelect from "./AccountSelect";

function StatementImport({ onConfirmed }: { onConfirmed: (transactions: Transaction[]) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [account, setAccount] = useState("");
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const preview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) return;
    setUploading(true);
    setError("");
    setMessage("");
    setPreviewRows([]);

    try {
      const result = await api.import.preview(file, account.trim());
      setPreviewRows(result.rows);
      const skipped = result.skippedRows > 0 ? ` ${result.skippedRows} invalid rows were skipped.` : "";
      setMessage(`Previewing ${result.rows.length} rows from ${result.sheetName}.${skipped}`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not parse the statement.");
    } finally {
      setUploading(false);
    }
  };

  const setRowAction = (rowNumber: number, action: ImportAction) => {
    setPreviewRows((current) => current.map((row) => row.rowNumber === rowNumber ? { ...row, action } : row));
  };

  const updateRow = <Key extends keyof ImportPreviewRow>(rowNumber: number, key: Key, value: ImportPreviewRow[Key]) => {
    setPreviewRows((current) => current.map((row) => {
      if (row.rowNumber !== rowNumber) return row;
      const updated = { ...row, [key]: value };
      return key === "account" && value !== row.account
        ? { ...updated, duplicate: false, matchedTransaction: null, action: "import" as const }
        : updated;
    }));
  };

  const setAllDuplicateActions = (action: Exclude<ImportAction, "import">) => {
    setPreviewRows((current) => current.map((row) => row.duplicate ? { ...row, action } : row));
  };

  const confirm = async () => {
    if (previewRows.length === 0) return;
    setImporting(true);
    setError("");

    try {
      const result = await api.import.confirm(previewRows);
      onConfirmed(result.transactions);
      setPreviewRows([]);
      setFile(null);
      setMessage(
        `Import complete: ${result.summary.imported} imported, ${result.summary.replaced} replaced, ` +
        `${result.summary.skipped} skipped, ${result.summary.failed} failed.`,
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not import the selected transactions.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <section id="import" className="import-section app-section">
      <h2>Import Statement</h2>
      <p>Selecting HDFC, KOTAK, or PNB is encouraged, but Account is optional.</p>
      <form onSubmit={preview}>
        <AccountSelect value={account} ariaLabel="Statement source account" onChange={(value) => {
          setAccount(value);
          setPreviewRows([]);
          setMessage("");
        }} />
        <input type="file" accept=".xls,.xlsx" aria-label="Bank statement file" onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          setPreviewRows([]);
          setError("");
          setMessage("");
        }} required />
        <button type="submit" disabled={!file || uploading}>{uploading ? "Parsing..." : "Preview Statement"}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {message && <p>{message}</p>}
      {previewRows.length > 0 && (
        <>
          {previewRows.some((row) => row.duplicate) && (
            <div className="duplicate-actions">
              <button type="button" onClick={() => setAllDuplicateActions("skip")}>Skip All Duplicates</button>
              <button type="button" onClick={() => setAllDuplicateActions("import_anyway")}>Import All Duplicates Anyway</button>
              <button type="button" onClick={() => setAllDuplicateActions("replace")}>Replace All Duplicates</button>
            </div>
          )}
          <div className="transaction-table-wrapper">
            <table className="transaction-table import-preview-table">
              <thead><tr><th>Date</th><th>Description / Merchant</th><th>Account</th><th>Payment Method</th><th>Debit</th><th>Credit</th><th>Type</th><th>Amount</th><th>Category 1</th><th>Category 2</th><th>Comments</th><th>Status</th><th>Matched Existing Transaction</th><th>Action</th></tr></thead>
              <tbody>{previewRows.map((row) => (
                <tr key={row.rowNumber} className={row.duplicate ? "duplicate-row" : undefined}>
                  <td>{row.date}</td><td>{row.description}</td>
                  <td><AccountSelect className="preview-field" value={row.account} ariaLabel={`Account for statement row ${row.rowNumber}`} onChange={(value) => updateRow(row.rowNumber, "account", value)} /></td>
                  <td><select aria-label={`Payment method for statement row ${row.rowNumber}`} value={row.payment_method} onChange={(event) => updateRow(row.rowNumber, "payment_method", event.target.value)}>{paymentMethods.map((option) => <option key={option} value={option}>{option}</option>)}</select></td>
                  <td>{row.debit === null ? "—" : `₹${row.debit}`}</td><td>{row.credit === null ? "—" : `₹${row.credit}`}</td>
                  <td>{row.type === "income" ? "Income" : "Expense"}</td><td className={`amount ${row.type}`}>{row.type === "income" ? "+" : "-"}₹{row.amount}</td>
                  <td><select aria-label={`Category 1 for statement row ${row.rowNumber}`} value={row.category} onChange={(event) => updateRow(row.rowNumber, "category", event.target.value)}>{categories.map((option) => <option key={option} value={option}>{option}</option>)}</select></td>
                  <td><select aria-label={`Category 2 for statement row ${row.rowNumber}`} value={row.category2} onChange={(event) => updateRow(row.rowNumber, "category2", event.target.value)}>{category2Values.map((option) => <option key={option} value={option}>{option}</option>)}</select></td>
                  <td><textarea className="preview-comments" rows={2} maxLength={2000} aria-label={`Comments for statement row ${row.rowNumber}`} value={row.comments} onChange={(event) => updateRow(row.rowNumber, "comments", event.target.value)} /></td>
                  <td>{row.duplicate ? "Likely duplicate" : "Ready"}</td>
                  <td>{row.matchedTransaction ? <span>#{row.matchedTransaction.id} — {row.matchedTransaction.account} — {row.matchedTransaction.date} — {row.matchedTransaction.merchant} — ₹{row.matchedTransaction.amount} — {row.matchedTransaction.category}</span> : "—"}</td>
                  <td><select aria-label={`Action for statement row ${row.rowNumber}`} value={row.action} onChange={(event) => setRowAction(row.rowNumber, event.target.value as ImportAction)}>
                    {row.duplicate ? <><option value="skip">Skip</option><option value="import_anyway">Import Anyway</option><option value="replace">Replace Existing</option></> : <><option value="import">Import</option><option value="skip">Skip</option></>}
                  </select></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <button type="button" disabled={importing} onClick={() => void confirm()}>{importing ? "Importing..." : "Confirm Import"}</button>
        </>
      )}
    </section>
  );
}

export default StatementImport;
