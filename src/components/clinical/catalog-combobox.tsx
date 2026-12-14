"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type CatalogComboboxOption = {
  id: string;
  code?: string | null;
  name: string;
  /** Used to group options under a heading. Options with no category are
   * grouped under "Other" — unless every option in the list lacks one, in
   * which case the list renders flat with no group headings at all. */
  category?: string | null;
  /** Rendered as a small trailing note, e.g. "· ad-hoc" or "· billable". */
  hint?: string | null;
};

function matchesQuery(option: CatalogComboboxOption, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = `${option.code ?? ""} ${option.name} ${option.category ?? ""}`.toLowerCase();
  return haystack.includes(q);
}

function optionLabel(option: CatalogComboboxOption): string {
  return option.code ? `${option.code} — ${option.name}` : option.name;
}

/**
 * A searchable, typeahead picker for procedure/material catalogs — replaces
 * a flat alphabetical <select> with search-by-code-or-name and optional
 * category grouping (see encounter-spine-architectural-review-2026-12-14.md
 * gap #4). No new dependency: built on plain state + a positioned list,
 * matching this codebase's existing field styling.
 */
export function CatalogCombobox({
  id,
  options,
  value,
  onChange,
  placeholder = "Search…",
  disabled,
  emptyLabel = "No matches",
  className,
}: {
  id?: string;
  options: CatalogComboboxOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  disabled?: boolean;
  emptyLabel?: string;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => options.find((o) => o.id === value) ?? null, [options, value]);

  const hasAnyCategory = useMemo(
    () => options.some((o) => o.category && o.category.trim() !== ""),
    [options],
  );

  const filtered = useMemo(
    () => options.filter((o) => matchesQuery(o, query)),
    [options, query],
  );

  const groups = useMemo(() => {
    if (!hasAnyCategory) return [{ category: null as string | null, items: filtered }];
    const byCategory = new Map<string, CatalogComboboxOption[]>();
    for (const o of filtered) {
      const key = o.category && o.category.trim() !== "" ? o.category : "Other";
      if (!byCategory.has(key)) byCategory.set(key, []);
      byCategory.get(key)!.push(o);
    }
    return Array.from(byCategory.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([category, items]) => ({ category, items }));
  }, [filtered, hasAnyCategory]);

  useEffect(() => {
    setHighlighted(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  function selectOption(option: CatalogComboboxOption) {
    onChange(option.id);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
      inputRef.current?.blur();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlighted((i) => {
        const max = filtered.length - 1;
        if (max < 0) return 0;
        const next = e.key === "ArrowDown" ? i + 1 : i - 1;
        return Math.max(0, Math.min(max, next));
      });
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const opt = filtered[highlighted];
      if (opt) selectOption(opt);
      return;
    }
  }

  const displayValue = open ? query : selected ? optionLabel(selected) : "";

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          className={cn(
            "mt-1 w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600",
            className,
          )}
          placeholder={placeholder}
          value={displayValue}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        {!open && selected ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Clear selection"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            onMouseDown={(e) => {
              e.preventDefault();
              onChange("");
              setQuery("");
            }}
            disabled={disabled}
          >
            ×
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-border bg-card py-1 shadow-md">
          {filtered.length === 0 ? (
            <p className="px-2.5 py-1.5 text-sm text-muted-foreground">{emptyLabel}</p>
          ) : (
            groups.map((group, gi) => {
              let runningIndex = 0;
              for (let i = 0; i < gi; i++) runningIndex += groups[i]!.items.length;
              return (
                <div key={group.category ?? `flat-${gi}`}>
                  {group.category ? (
                    <p className="px-2.5 pb-0.5 pt-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      {group.category}
                    </p>
                  ) : null}
                  {group.items.map((option, idx) => {
                    const flatIndex = runningIndex + idx;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={cn(
                          "flex w-full min-h-9 items-center justify-between gap-2 px-2.5 py-1.5 text-left text-sm",
                          flatIndex === highlighted
                            ? "bg-teal-50 text-teal-900"
                            : "text-foreground hover:bg-muted",
                        )}
                        onMouseEnter={() => setHighlighted(flatIndex)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectOption(option);
                        }}
                      >
                        <span className="min-w-0 truncate">
                          {option.code ? (
                            <span className="font-mono text-xs text-muted-foreground">
                              {option.code}
                            </span>
                          ) : null}
                          {option.code ? " — " : ""}
                          {option.name}
                        </span>
                        {option.hint ? (
                          <span className="shrink-0 text-xs text-muted-foreground">{option.hint}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}
