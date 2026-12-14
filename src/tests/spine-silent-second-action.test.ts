import { createElement, useState, useTransition, type ReactElement } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useSpineMutation } from "@/app/(dashboard)/clinical/encounter/[appointmentId]/spine/use-spine-mutation";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const workspace = { encounter: { id: "enc-1" }, gates: {} };

/** `router.refresh()` hang stand-in. Must not be awaited; flush so vitest can exit. */
function hangingRefresh() {
  const releases: Array<() => void> = [];
  const refreshRouter = vi.fn((): void => {
    return new Promise<void>((resolve) => {
      releases.push(resolve);
    }) as unknown as void;
  });
  return {
    refreshRouter,
    flush() {
      for (const release of releases) release();
      releases.length = 0;
    },
  };
}

const clientSource = readFileSync(
  path.resolve(
    process.cwd(),
    "src/app/(dashboard)/clinical/encounter/[appointmentId]/spine/spine-workspace-client.tsx",
  ),
  "utf8",
);
const transitionsSource = readFileSync(
  path.resolve(
    process.cwd(),
    "src/app/(dashboard)/clinical/encounter/[appointmentId]/spine/spine-status-transitions.tsx",
  ),
  "utf8",
);

/**
 * Finds the `>` (or the `>` of a self-closing `/>`) that actually closes the
 * JSX opening tag starting at `tagStart`, by scanning forward while tracking
 * brace depth and string literals. A naive "first `>` after the tag name"
 * breaks on any attribute whose expression contains a bare `>`, which JSX
 * attribute callbacks do routinely — e.g. `onConfirm={(email, password) =>
 * ...}` has a `>` from the arrow operator well before the tag's real close.
 * Tracking `{`/`}` depth (ignoring characters inside string/template
 * literals) skips over those and finds the one `>` that is outside any
 * attribute expression.
 */
function findTagOpenEnd(source: string, tagStart: number): number {
  let i = tagStart;
  let braceDepth = 0;
  let inString: string | null = null;
  while (i < source.length) {
    const ch = source[i];
    if (inString) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === inString) inString = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inString = ch;
      i++;
      continue;
    }
    if (ch === "{") {
      braceDepth++;
      i++;
      continue;
    }
    if (ch === "}") {
      braceDepth--;
      i++;
      continue;
    }
    if (braceDepth === 0 && ch === ">") {
      return i;
    }
    i++;
  }
  return -1;
}

/**
 * Returns the source text of the JSX element (opening tag through its
 * matching closing tag, or the whole tag if self-closing) that contains
 * `index`, by searching backward from `index` for the nearest `<tagName`.
 *
 * This scopes an assertion to "is X inside THIS specific button/component",
 * rather than "is X within N characters of this position". A fixed-width
 * text window can be fooled by, or can miss, an attribute that actually
 * belongs to a neighboring element — see the regression tests below.
 */
function enclosingJsxElement(
  source: string,
  tagName: string,
  index: number,
): string | null {
  const tagStart = source.lastIndexOf(`<${tagName}`, index);
  if (tagStart === -1) return null;
  const tagOpenEnd = findTagOpenEnd(source, tagStart);
  if (tagOpenEnd === -1) return null;
  const isSelfClosing = source[tagOpenEnd - 1] === "/";
  let end: number;
  if (isSelfClosing) {
    end = tagOpenEnd + 1;
  } else {
    const closeTag = `</${tagName}>`;
    const closeIdx = source.indexOf(closeTag, tagOpenEnd);
    if (closeIdx === -1) return null;
    end = closeIdx + closeTag.length;
  }
  if (end <= index) return null; // index wasn't actually inside this element
  return source.slice(tagStart, end);
}

describe("spine silent second-action (shared run helper)", () => {
  it("routes the four live-failing buttons through one write flag and one run() helper", () => {
    expect(clientSource).toContain("const write = canWrite && !closed && !pending");
    expect(clientSource).toMatch(/useSpineMutation\(/);
    expect(clientSource).not.toMatch(/\buseTransition\b/);
    expect(clientSource).toContain("Record consent");
    expect(clientSource).toContain("Add line");
    expect(clientSource).toContain("<SpineStatusTransitions");
    expect(transitionsSource).toContain("→ {statusLabel(to)}");
    expect(transitionsSource).toContain("disabled={!write || Boolean(blocker)}");

    const around = (needle: string) => {
      const at = clientSource.lastIndexOf(needle);
      expect(at).toBeGreaterThan(-1);
      return clientSource.slice(Math.max(0, at - 400), at + 80);
    };

    // Module 6 Gate #2 rebuild (2026-12-14) added a required attestedName
    // capture - the button is now disabled on !write OR an empty name,
    // same "don't silently no-op, don't silently clear-on-empty" shape as
    // the Risk gate's isValidAsaClass(draft.asaClass) guard.
    //
    // Scoped via enclosingJsxElement rather than around()'s fixed-width
    // window: the button also carries a `title` tooltip attribute, which
    // pushed the distance between `disabled=` and `grantSpineConsent({`
    // past around()'s 400-char lookback and silently dropped the start of
    // the disabled-attribute text from the captured window - exactly the
    // failure mode enclosingJsxElement exists to avoid (see its doc-comment
    // above).
    const consentButtonIndex = clientSource.lastIndexOf("grantSpineConsent({");
    expect(consentButtonIndex).toBeGreaterThan(-1);
    const consentButton = enclosingJsxElement(clientSource, "button", consentButtonIndex);
    expect(consentButton).toContain(
      "disabled={!write || !draft.consentAttestedName.trim()}",
    );
    expect(clientSource).toMatch(
      /disabled=\{\s*!write \|\|[\s\S]{0,400}addLineCooldownCatalogId[\s\S]{0,400}addSpineProcedureLine\(/,
    );
    // Module 6 Phase 3b added a second, legitimate "completed" transition: the
    // anaesthesia/sedation co-sign path (AnaesthesiaCosignDialog's onConfirm). Both
    // occurrences are checked explicitly rather than relying on the last/only match.
    const completedIndices: number[] = [];
    for (
      let at = clientSource.indexOf('toStatus: "completed"');
      at !== -1;
      at = clientSource.indexOf('toStatus: "completed"', at + 1)
    ) {
      completedIndices.push(at);
    }
    expect(completedIndices).toHaveLength(2);

    // Rather than a fixed-character "nearby text" window (which was too
    // narrow here even at the merge base — the direct-completion button's
    // onClick checks isAnaesthesiaOrSedationCategory, with an early return
    // into the co-sign dialog, before reaching transitionSpineProcedureLine
    // — and which can equally be fooled by, or miss, an unrelated
    // neighboring element's attributes), scope each assertion to the actual
    // enclosing JSX element that contains the call. See enclosingJsxElement
    // above and the regression tests below.

    // Direct (non-anaesthesia) completion lives inside a <button>; its own
    // disabled={!write} guard must be on THAT button, not merely nearby text.
    const directCompleteButton = enclosingJsxElement(clientSource, "button", completedIndices[0]);
    expect(directCompleteButton).not.toBeNull();
    expect(directCompleteButton).toContain("disabled={!write}");
    expect(directCompleteButton).toContain("transitionSpineProcedureLine");

    // Anaesthesia/sedation completion: the Complete button (same disabled={!write}
    // gate, confirmed above) routes to the co-sign dialog instead of calling
    // transitionSpineProcedureLine directly; only confirming the dialog (with
    // cosign credentials) fires it. AnaesthesiaCosignDialog is self-closing.
    expect(clientSource).toContain("isAnaesthesiaOrSedationCategory");
    expect(clientSource).toContain("setCosignLine({ id: line.id, label });");
    const cosignDialog = enclosingJsxElement(clientSource, "AnaesthesiaCosignDialog", completedIndices[1]);
    expect(cosignDialog).not.toBeNull();
    expect(cosignDialog).toContain("transitionSpineProcedureLine");
    expect(cosignDialog).toContain("cosignEmail");
    expect(around("advanceSpinePastGates(")).toContain("write={write}");
    expect(around("advanceSpinePastGates(")).toContain("run(async () =>");
  });

  it("keeps Add line disabled for the same catalog while a matching planned line exists", () => {
    expect(clientSource).toContain("addLineCooldownCatalogId");
    expect(clientSource).toContain("addLineBlockedAsDuplicate");
    expect(clientSource).toContain("findActiveDuplicateAddLine");
    expect(clientSource).toContain("draft.catalogId === addLineCooldownCatalogId");
  });
});

describe("enclosingJsxElement — same-element scoping (regression)", () => {
  it("does not credit the target button with a guard that actually belongs to a neighboring button", () => {
    // Synthetic/fabricated markup, not the real file: the "Complete" button
    // below has LOST its disabled={!write} guard, but a neighboring
    // "Decline" button nearby in the raw text still has one. The old
    // fixed-character "nearby text" window could find `disabled={!write}`
    // within N chars of the Complete button's own code and wrongly pass;
    // the element-scoped helper must not be fooled by this.
    const snippet = `
      <button type="button" onClick={() => run(() => transitionSpineProcedureLine({ lineId: line.id, toStatus: "completed" }))}>
        Complete
      </button>
      <button type="button" disabled={!write} onClick={() => run(() => declineLine(line.id))}>
        Decline
      </button>
    `;

    // Sanity check: the raw string DOES contain the guard somewhere — this
    // is exactly what could fool a fixed-width proximity check.
    expect(snippet).toContain("disabled={!write}");

    const completeAt = snippet.indexOf('toStatus: "completed"');
    expect(completeAt).toBeGreaterThan(-1);

    const completeButton = enclosingJsxElement(snippet, "button", completeAt);
    expect(completeButton).not.toBeNull();
    // Correctly reports the guard as MISSING from this specific button, even
    // though "disabled={!write}" exists elsewhere in the snippet.
    expect(completeButton).not.toContain("disabled={!write}");
    expect(completeButton).toContain("transitionSpineProcedureLine");
  });

  it("still finds the guard when it genuinely belongs to the target button", () => {
    const snippet = `
      <button type="button" disabled={!write} onClick={() => run(() => transitionSpineProcedureLine({ lineId: line.id, toStatus: "completed" }))}>
        Complete
      </button>
      <button type="button" onClick={() => run(() => declineLine(line.id))}>
        Decline
      </button>
    `;
    const completeAt = snippet.indexOf('toStatus: "completed"');
    const completeButton = enclosingJsxElement(snippet, "button", completeAt);
    expect(completeButton).toContain("disabled={!write}");
  });

  it("scopes to a self-closing component tag, not just <button>", () => {
    const snippet = `
      <button type="button" onClick={() => setCosignLine({ id: line.id, label })}>
        Complete
      </button>
      <AnaesthesiaCosignDialog
        open={Boolean(cosignLine)}
        onConfirm={(email, password) =>
          run(() =>
            transitionSpineProcedureLine({ lineId: cosignLine.id, toStatus: "completed", cosignEmail: email, cosignPassword: password }),
          )
        }
      />
    `;
    const at = snippet.indexOf('toStatus: "completed"');
    const dialog = enclosingJsxElement(snippet, "AnaesthesiaCosignDialog", at);
    expect(dialog).not.toBeNull();
    expect(dialog).toContain("cosignEmail");
    // Must not spill into the preceding, unrelated <button>.
    expect(dialog).not.toContain("setCosignLine");
  });
});

function HungTransitionButtons({
  action,
  refresh,
}: {
  action: () => Promise<unknown>;
  refresh: () => Promise<void>;
}): ReactElement {
  const [pending, startTransition] = useTransition();
  const write = !pending;

  function run(next: () => Promise<unknown>) {
    startTransition(async () => {
      await next();
      await refresh();
    });
  }

  return createElement(
    "div",
    null,
    createElement("span", { "data-testid": "pending" }, String(pending)),
    createElement(
      "button",
      {
        type: "button",
        disabled: !write,
        onClick: () => run(action),
      },
      "Grant clinical consent",
    ),
    createElement(
      "button",
      {
        type: "button",
        disabled: !write,
        onClick: () => run(action),
      },
      "Complete",
    ),
  );
}

function SpineMutationButtons({
  action,
  loadWorkspace,
  refreshRouter,
}: {
  action: () => Promise<unknown>;
  loadWorkspace: (appointmentId: string) => Promise<typeof workspace>;
  refreshRouter: () => void;
}): ReactElement {
  const [applied, setApplied] = useState(0);
  const { pending, run } = useSpineMutation({
    appointmentId: "appt-1",
    loadWorkspace,
    applyWorkspace: () => setApplied((n) => n + 1),
    refreshRouter,
  });
  const write = !pending;

  const button = (name: string, successMsg?: string) =>
    createElement(
      "button",
      {
        type: "button",
        disabled: !write,
        onClick: () => run(action, successMsg),
      },
      name,
    );

  return createElement(
    "div",
    null,
    createElement("span", { "data-testid": "pending" }, String(pending)),
    createElement("span", { "data-testid": "applied" }, String(applied)),
    button("Grant clinical consent", "Consent granted"),
    button("Complete"),
    button("Add line", "Procedure line added"),
    button("GATES → PROCEDURE EXECUTION", "Moved to procedure execution"),
  );
}

describe("pre-fix useTransition disable chain", () => {
  it("leaves both buttons disabled after a successful action whose refresh never settles", async () => {
    const action = vi.fn(async () => ({ ok: true }));
    let releaseRefresh: (() => void) | undefined;
    const refresh = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          releaseRefresh = resolve;
        }),
    );

    render(createElement(HungTransitionButtons, { action, refresh }));
    fireEvent.click(screen.getByRole("button", { name: "Grant clinical consent" }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("true"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Complete" }));
    expect(action).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByRole("button", { name: "Complete" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: "Grant clinical consent",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    releaseRefresh?.();
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
  });
});

describe("useSpineMutation sequential actions", () => {
  it("clears pending after the first success even if router.refresh never settles, so the next button can run", async () => {
    const action = vi.fn(async () => ({ ok: true }));
    const loadWorkspace = vi.fn(async () => workspace);
    const { refreshRouter, flush } = hangingRefresh();

    render(
      createElement(SpineMutationButtons, {
        action,
        loadWorkspace,
        refreshRouter,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Grant clinical consent" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
    expect(screen.getByTestId("applied").textContent).toBe("1");
    expect(refreshRouter).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Complete" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
    expect(screen.getByTestId("applied").textContent).toBe("2");
    flush();
  });

  it("clears pending after Add line so GATES → PROCEDURE EXECUTION can run without a reload", async () => {
    const action = vi.fn(async () => ({ ok: true }));
    const loadWorkspace = vi.fn(async () => workspace);
    const { refreshRouter, flush } = hangingRefresh();

    render(
      createElement(SpineMutationButtons, {
        action,
        loadWorkspace,
        refreshRouter,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
    expect(screen.getByTestId("applied").textContent).toBe("1");

    fireEvent.click(
      screen.getByRole("button", { name: "GATES → PROCEDURE EXECUTION" }),
    );
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
    expect(screen.getByTestId("applied").textContent).toBe("2");
    flush();
  });

  it("still clears pending when the server returns { ok: false }, so a retry is possible", async () => {
    const action = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: "Risk must be clear." })
      .mockResolvedValueOnce({ ok: true });
    const loadWorkspace = vi.fn(async () => workspace);

    render(
      createElement(SpineMutationButtons, {
        action,
        loadWorkspace,
        refreshRouter: () => undefined,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Grant clinical consent" }));
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
    expect(loadWorkspace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Grant clinical consent" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(loadWorkspace).toHaveBeenCalledTimes(1));
  });
});

describe("add-line same-catalog active duplicate", () => {
  it("treats a second identical planned catalog add as the same intent even after the cooldown window", async () => {
    const { findActiveDuplicateAddLine, ADD_LINE_DEDUP_WINDOW_MS } = await import(
      "@/lib/encounter/add-line-dedup"
    );
    const existing = {
      id: "line-1",
      procedureCatalogId: "cat-gpmr-p002",
      toothNumbers: [] as string[],
      surfaces: [] as string[],
      status: "planned",
      createdAt: new Date("2026-08-29T11:00:00.000Z"),
    };
    expect(
      findActiveDuplicateAddLine(
        [existing],
        { procedureCatalogId: "cat-gpmr-p002", toothNumbers: [], surfaces: [] },
      )?.id,
    ).toBe("line-1");
    expect(
      findActiveDuplicateAddLine(
        [
          {
            ...existing,
            createdAt: new Date(existing.createdAt.getTime() - ADD_LINE_DEDUP_WINDOW_MS * 6),
          },
        ],
        { procedureCatalogId: "cat-gpmr-p002" },
      )?.id,
    ).toBe("line-1");
    expect(
      findActiveDuplicateAddLine(
        [{ ...existing, toothNumbers: ["16"] }],
        { procedureCatalogId: "cat-gpmr-p002", toothNumbers: [] },
      ),
    ).toBeUndefined();
    expect(
      findActiveDuplicateAddLine(
        [{ ...existing, status: "completed" }],
        { procedureCatalogId: "cat-gpmr-p002" },
      ),
    ).toBeUndefined();
    expect(
      findActiveDuplicateAddLine(
        [{ ...existing, status: "declined" }],
        { procedureCatalogId: "cat-gpmr-p002" },
      ),
    ).toBeUndefined();
  });
});
