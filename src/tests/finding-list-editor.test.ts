import { createElement, useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  FindingListEditor,
  type FindingSuggestion,
} from "@/components/clinical/finding-list-editor";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function ControlledEditor({
  initial = [],
  suggestions,
  onQueryChange,
  disabled,
}: {
  initial?: string[];
  suggestions?: FindingSuggestion[];
  onQueryChange?: (query: string) => void;
  disabled?: boolean;
}): ReactElement {
  const [items, setItems] = useState<string[]>(initial);
  return createElement(FindingListEditor, {
    label: "Intraoral examination",
    items,
    onChange: setItems,
    suggestions,
    onQueryChange,
    disabled,
  });
}

describe("FindingListEditor", () => {
  it("adds a trimmed entry via the Add button and clears the input", () => {
    render(createElement(ControlledEditor));
    const input = screen.getByPlaceholderText("Add a intraoral examination entry");
    fireEvent.change(input, { target: { value: "  No facial swelling  " } });
    fireEvent.click(screen.getByText("Add"));
    expect(screen.getByText("No facial swelling")).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe("");
  });

  it("adds an entry on Enter and ignores whitespace-only input", () => {
    render(createElement(ControlledEditor));
    const input = screen.getByPlaceholderText("Add a intraoral examination entry");
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByRole("listitem")).toBeNull();

    fireEvent.change(input, { target: { value: "Mild tenderness on percussion" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("Mild tenderness on percussion")).toBeTruthy();
  });

  it("removes an entry when its remove button is clicked", () => {
    render(createElement(ControlledEditor, { initial: ["No mobility detected"] }));
    expect(screen.getByText("No mobility detected")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Remove No mobility detected"));
    expect(screen.queryByText("No mobility detected")).toBeNull();
  });

  it("does not render an input or remove controls when disabled", () => {
    render(
      createElement(ControlledEditor, {
        initial: ["Deep carious lesion on tooth #46"],
        disabled: true,
      }),
    );
    expect(screen.getByText("Deep carious lesion on tooth #46")).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Add a/)).toBeNull();
    expect(screen.queryByLabelText(/Remove /)).toBeNull();
  });

  it("shows suggestions only once the user has typed, calls onQueryChange, and adds on click", () => {
    const onQueryChange = vi.fn();
    const suggestions: FindingSuggestion[] = [
      { label: "Symptomatic Irreversible Pulpitis", usageCount: 4 },
    ];
    render(createElement(ControlledEditor, { suggestions, onQueryChange }));
    const input = screen.getByPlaceholderText("Add a intraoral examination entry");

    expect(screen.queryByText("Symptomatic Irreversible Pulpitis")).toBeNull();

    fireEvent.change(input, { target: { value: "Pulp" } });
    expect(onQueryChange).toHaveBeenCalledWith("Pulp");
    expect(screen.getByText("Symptomatic Irreversible Pulpitis")).toBeTruthy();

    fireEvent.click(screen.getByText("Symptomatic Irreversible Pulpitis"));
    expect(screen.getByText("Symptomatic Irreversible Pulpitis")).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe("");
  });
});
