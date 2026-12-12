"use client";

import { useId, useMemo, useState } from "react";

export type SearchableOption = {
  value: string;
  label: string;
};

type SearchableSelectProps = {
  id?: string;
  label?: string;
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
  /** Show the search field only when there are more options than this. */
  searchThreshold?: number;
};

/**
 * Native select with an optional text filter. The search field is added
 * automatically for long lists so every large dropdown stays usable.
 */
export default function SearchableSelect({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder,
  disabled,
  className,
  searchThreshold = 10,
}: SearchableSelectProps) {
  const generatedId = useId();
  const selectId = id ?? `searchable-${generatedId}`;
  const searchId = `${selectId}-search`;
  const [query, setQuery] = useState("");
  const searchable = options.length > searchThreshold;

  const filteredOptions = useMemo(() => {
    const text = query.trim().toLocaleLowerCase();
    if (!text) return options;
    return options.filter((option) =>
      option.label.toLocaleLowerCase().includes(text)
    );
  }, [options, query]);

  const selectedOption = options.find((option) => option.value === value);
  const visibleOptions =
    selectedOption &&
    !filteredOptions.some((option) => option.value === selectedOption.value)
      ? [selectedOption, ...filteredOptions]
      : filteredOptions;

  return (
    <div className={`searchable-select${className ? ` ${className}` : ""}`}>
      {label && (
        <label
          className="searchable-select__label"
          htmlFor={searchable ? searchId : selectId}
        >
          {label}
        </label>
      )}
      {searchable && (
        <input
          id={searchId}
          className="field searchable-select__search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={
            searchPlaceholder ??
            `Search ${label ? label.toLocaleLowerCase() : "options"}…`
          }
          autoComplete="off"
          aria-controls={selectId}
        />
      )}
      <select
        id={selectId}
        className="field searchable-select__control"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-label={label}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {visibleOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {searchable && (
        <p className="searchable-select__hint" aria-live="polite">
          {filteredOptions.length} of {options.length} options
        </p>
      )}
    </div>
  );
}
