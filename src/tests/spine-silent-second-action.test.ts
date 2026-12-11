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

describe("spine silent second-action (shared run helper)", () => {
  it("routes the four live-failing buttons through one write flag and one run() helper", () => {
    expect(clientSource).toContain("const write = canWrite && !closed && !pending");
    expect(clientSource).toMatch(/useSpineMutation\(/);
    expect(clientSource).not.toMatch(/\buseTransition\b/);
    expect(clientSource).toContain("Grant clinical consent");
    expect(clientSource).toContain("Add line");
    expect(clientSource).toContain("<SpineStatusTransitions");
    expect(transitionsSource).toContain("→ {statusLabel(to)}");
    expect(transitionsSource).toContain("disabled={!write || Boolean(blocker)}");

    const around = (needle: string) => {
      const at = clientSource.lastIndexOf(needle);
      expect(at).toBeGreaterThan(-1);
      return clientSource.slice(Math.max(0, at - 400), at + 80);
    };

    expect(around("grantSpineConsent({")).toContain("disabled={!write}");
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
    // 400 chars is too narrow here: the direct-completion button's onClick first
    // checks isAnaesthesiaOrSedationCategory (with an early return into the
    // co-sign dialog) before reaching transitionSpineProcedureLine, which puts
    // the real distance from this button's own `disabled={!write}` to its
    // `toStatus: "completed"` call at ~710 chars (verified against the current
    // source). Widened with headroom for minor future reformatting rather than
    // narrowed — this still fails if the gate is ever actually removed.
    const aroundIndex = (at: number) => clientSource.slice(Math.max(0, at - 800), at + 80);

    // Direct (non-anaesthesia) completion: same disabled={!write}-gated Complete button.
    expect(aroundIndex(completedIndices[0])).toContain("disabled={!write}");
    expect(aroundIndex(completedIndices[0])).toContain("transitionSpineProcedureLine");

    // Anaesthesia/sedation completion: the Complete button (same disabled={!write} gate,
    // see above) routes to the co-sign dialog instead of calling transitionSpineProcedureLine
    // directly; only confirming the dialog (with cosign credentials) fires it.
    expect(clientSource).toContain("isAnaesthesiaOrSedationCategory");
    expect(clientSource).toContain("setCosignLine({ id: line.id, label });");
    expect(aroundIndex(completedIndices[1])).toContain("transitionSpineProcedureLine");
    expect(aroundIndex(completedIndices[1])).toContain("cosignEmail");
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
