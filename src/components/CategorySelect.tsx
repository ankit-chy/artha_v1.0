import { categories } from "../types";

type CategorySelectProps = {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
};

function CategorySelect({ value, onChange, ariaLabel, className }: CategorySelectProps) {
  const legacyValue = value && !categories.includes(value as (typeof categories)[number]) ? value : "";

  return (
    <select className={className} aria-label={ariaLabel} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Select category</option>
      {legacyValue && <option value={legacyValue}>{legacyValue}</option>}
      {categories.map((category) => <option key={category} value={category}>{category}</option>)}
    </select>
  );
}

export default CategorySelect;
