"use client";

import { useEffect, useMemo, useRef, useState } from "react";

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
  required?: boolean;
  disabled?: boolean;
  className?: string;
  emptyMessage?: string;
};

/**
 * A compact combobox for lists that are too long to browse in a native
 * <select> (for example 40+ doctors). It filters as you type and keeps the
 * selected value visible when closed.
 */
export default function SearchableSelect({
  id,
  label,
  value,
  options,
  onChange,
  placeholder = "Select an option",
  searchPlaceholder = "Search…",
  required = false,
  disabled = false,
  className = "",
  emptyMessage = "No matches found.",
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((option) => option.value === value) ?? null;

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return options;
    return options.filter((option) =>
      option.label.toLocaleLowerCase().includes(needle)
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  function choose(option: SearchableOption) {
    onChange(option.value);
    setOpen(false);
    setQuery("");
  }

  return (
    <div
      className={`searchable-select ${className}`.trim()}
      ref={containerRef}
    >
      {label && (
        <label className="searchable-select__label" htmlFor={id}>
          {label}
        </label>
      )}
      <input type="hidden" value={value} readOnly required={required} />
      <button
        id={id}
        type="button"
        className="searchable-select__control"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <span
          className={
            selected
              ? "searchable-select__value"
              : "searchable-select__value is-placeholder"
          }
        >
          {selected ? selected.label : placeholder}
        </span>
        <span aria-hidden="true" className="searchable-select__chevron">
          ▾
        </span>
      </button>

      {open && (
        <div className="searchable-select__panel">
          <input
            className="field searchable-select__search"
            type="search"
            autoFocus
            placeholder={searchPlaceholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <ul className="searchable-select__list" role="listbox">
            {filtered.length === 0 && (
              <li className="searchable-select__empty">{emptyMessage}</li>
            )}
            {filtered.map((option) => (
              <li key={option.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  className={`searchable-select__option${
                    option.value === value ? " is-selected" : ""
                  }`}
                  onClick={() => choose(option)}
                >
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
