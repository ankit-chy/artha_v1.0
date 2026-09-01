import { ACCOUNT_OPTIONS } from "../types";

type AccountSelectProps = {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
};

function AccountSelect({ value, onChange, ariaLabel, className }: AccountSelectProps) {
  const legacyValue = value && !ACCOUNT_OPTIONS.includes(value as (typeof ACCOUNT_OPTIONS)[number]) ? value : "";

  return (
    <select
      className={className}
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Select account (optional)</option>
      {legacyValue && <option value={legacyValue} disabled>{legacyValue}</option>}
      {ACCOUNT_OPTIONS.map((account) => <option key={account} value={account}>{account}</option>)}
    </select>
  );
}

export default AccountSelect;
