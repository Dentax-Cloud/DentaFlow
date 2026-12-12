"use client";

import { useState } from "react";

/**
 * Generic add/remove/edit list of short text findings — used for the
 * encounter-spine exam form's structured sections (Extraoral/Intraoral/
 * Radiographic Findings, Recommended Investigations) and, with
 * `suggestions`/`onQueryChange` supplied, as a free-type + pick-from-list
 * combobox for Differential Diagnosis (see
 * getDifferentialDiagnosisSuggestions in encounter-spine-actions.ts).
 *
 * Deliberately a plain controlled list of strings, not a form library field
 * array — this form already manages its own draft state by hand (see
 * spine-workspace-client.tsx's `draft`/`patchDraft`), so this component only
 * needs to read/write one `string[]` via props, matching that pattern.
 */
export type FindingSuggestion = { label: string; usageCount: number };

export type FindingListEditorProps = {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  suggestions?: FindingSuggestion[];
  onQueryChange?: (query: string) => void;
};

const fieldCls =
  "w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600";
const labelCls = "block text-xs font-medium uppercase tracking-wide text-muted-foreground";

export function FindingListEditor({
  label,
  items,
  onChange,
  placeholder,
  disabled,
  suggestions,
  onQueryChange,
}: FindingListEditorProps) {
  const [draft, setDraft] = useState("");

  function commitDraft(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    onChange([...items, trimmed]);
    setDraft("");
    onQueryChange?.("");
  }

  function removeAt(index: number) {
    onChange(items.filter((_, i) => i !== index));
  }

  const showSuggestions =
    !!suggestions && suggestions.length > 0 && draft.trim().length > 0;

  return (
    <div className="space-y-1.5">
      <label className={labelCls}>{label}</label>
      {items.length > 0 && (
        <ul className="space-y-1">
          {items.map((item, index) => (
            <li
              key={`${item}-${index}`}
              className="flex items-start justify-between gap-2 rounded-md bg-muted/60 px-2 py-1 text-sm text-foreground"
            >
              <span className="whitespace-pre-wrap">{item}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${item}`}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={() => removeAt(index)}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="relative">
          <div className="flex gap-2">
            <input
              type="text"
              className={fieldCls}
              placeholder={placeholder ?? `Add a ${label.toLowerCase()} entry`}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                onQueryChange?.(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitDraft(draft);
                }
              }}
              disabled={disabled}
            />
            <button
              type="button"
              className="shrink-0 rounded-md bg-card px-2.5 py-1.5 text-sm font-medium text-foreground ring-1 ring-inset ring-border hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => commitDraft(draft)}
              disabled={disabled || !draft.trim()}
            >
              Add
            </button>
          </div>
          {showSuggestions && (
            <ul className="absolute z-10 mt-1 w-full max-h-48 overflow-auto rounded-md border border-border bg-popover shadow-md">
              {suggestions!.map((s) => (
                <li key={s.label}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-sm text-popover-foreground hover:bg-muted"
                    onClick={() => commitDraft(s.label)}
                  >
                    <span>{s.label}</span>
                    <span className="text-xs text-muted-foreground">used {s.usageCount}×</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
