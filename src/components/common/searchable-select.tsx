"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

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
 * Accessible listbox-style dropdown. The search field lives inside the open
 * panel, directly above the option list, so long lists stay usable without a
 * separate input floating above a native select.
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
  const labelId = `${selectId}-label`;
  const valueId = `${selectId}-value`;
  const listboxId = `${selectId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const searchable = options.length > searchThreshold;
  const selectedOption = options.find((option) => option.value === value);

  const filteredOptions = useMemo(() => {
    const text = query.trim().toLocaleLowerCase();
    if (!text) return options;
    return options.filter((option) =>
      option.label.toLocaleLowerCase().includes(text)
    );
  }, [options, query]);

  // Keep the current selection visible even when the typed query filters it out.
  const visibleOptions = useMemo(() => {
    if (
      selectedOption &&
      !filteredOptions.some((option) => option.value === selectedOption.value)
    ) {
      return [selectedOption, ...filteredOptions];
    }
    return filteredOptions;
  }, [filteredOptions, selectedOption]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setQuery("");
        setActiveIndex(-1);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (open && searchable) {
      searchRef.current?.focus();
    }
  }, [open, searchable]);

  function openPanel() {
    if (disabled) return;
    setQuery("");
    setOpen(true);
    const selectedIndex = visibleOptions.findIndex(
      (option) => option.value === value
    );
    setActiveIndex(
      selectedIndex >= 0 ? selectedIndex : visibleOptions.length > 0 ? 0 : -1
    );
  }

  function closePanel() {
    setOpen(false);
    setQuery("");
    setActiveIndex(-1);
    triggerRef.current?.focus();
  }

  function selectOption(option: SearchableOption) {
    onChange(option.value);
    setOpen(false);
    setQuery("");
    setActiveIndex(-1);
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (disabled) return;

    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        openPanel();
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((current) =>
          visibleOptions.length === 0
            ? -1
            : (current + 1) % visibleOptions.length
        );
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((current) =>
          visibleOptions.length === 0
            ? -1
            : (current - 1 + visibleOptions.length) % visibleOptions.length
        );
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(visibleOptions.length > 0 ? 0 : -1);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(visibleOptions.length - 1);
        break;
      case "Enter":
        if (activeIndex >= 0 && activeIndex < visibleOptions.length) {
          event.preventDefault();
          selectOption(visibleOptions[activeIndex]);
        }
        break;
      case "Escape":
        event.preventDefault();
        closePanel();
        break;
      case "Tab":
        setOpen(false);
        setQuery("");
        setActiveIndex(-1);
        break;
      default:
        break;
    }
  }

  const activeOptionId =
    activeIndex >= 0 ? `${selectId}-option-${activeIndex}` : undefined;

  return (
    <div
      className={`searchable-select${className ? ` ${className}` : ""}`}
      ref={containerRef}
    >
      {label && (
        <span className="searchable-select__label" id={labelId}>
          {label}
        </span>
      )}
      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        role="combobox"
        className="field searchable-select__control"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-labelledby={label ? `${labelId} ${valueId}` : undefined}
        aria-activedescendant={open ? activeOptionId : undefined}
        aria-label={label ? undefined : placeholder ?? "Select an option"}
        disabled={disabled}
        onClick={() => (open ? closePanel() : openPanel())}
        onKeyDown={handleKeyDown}
      >
        <span
          id={valueId}
          className={`searchable-select__value${
            selectedOption ? "" : " is-placeholder"
          }`}
        >
          {selectedOption?.label ?? placeholder ?? "Select an option"}
        </span>
        <span className="searchable-select__chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div className="searchable-select__panel">
          {searchable && (
            <input
              ref={searchRef}
              id={`${selectId}-search`}
              className="field searchable-select__search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={
                searchPlaceholder ??
                `Search ${label ? label.toLocaleLowerCase() : "options"}…`
              }
              autoComplete="off"
              aria-label={searchPlaceholder ?? "Search options"}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
            />
          )}
          <ul
            className="searchable-select__list"
            id={listboxId}
            role="listbox"
            aria-labelledby={label ? labelId : undefined}
          >
            {visibleOptions.length === 0 ? (
              <li className="searchable-select__empty" role="presentation">
                No matching options
              </li>
            ) : (
              visibleOptions.map((option, index) => (
                <li
                  key={option.value}
                  role="option"
                  aria-selected={option.value === value}
                >
                  <button
                    id={`${selectId}-option-${index}`}
                    type="button"
                    className={`searchable-select__option${
                      option.value === value ? " is-selected" : ""
                    }${index === activeIndex ? " is-active" : ""}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectOption(option)}
                    tabIndex={-1}
                  >
                    {option.label}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
