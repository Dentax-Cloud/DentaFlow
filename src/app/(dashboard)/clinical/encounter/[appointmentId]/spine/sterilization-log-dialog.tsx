"use client";

import { useState } from "react";
import type {
  SterilizationIndicatorResult,
  ChemicalIndicatorResult,
  BiologicalIndicatorResult,
} from "@/lib/encounter/sterilization-outcome";

export type SterilizationLogFormValues = {
  sterilizerId: string;
  cycleNumber: string;
  instrumentSetDescription: string;
  mechanicalResult: SterilizationIndicatorResult;
  chemicalIndicatorResult: ChemicalIndicatorResult;
  biologicalIndicatorResult: BiologicalIndicatorResult;
  implantInvolved: boolean;
  correctiveAction: string;
};

const selectCls =
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600";
const labelCls = "block text-xs font-medium uppercase tracking-wide text-slate-500";

/**
 * Item #63 rebuild — replaces the old one-click "Sterilize" button with a
 * real cycle log: sterilizer/cycle/instrument-set identifiers plus
 * mechanical/chemical/biological indicator results, matching the fields CDC's
 * sterilization-monitoring guidance implies (mechanical every load, chemical
 * indicator in every package, biological/spore test at least weekly and for
 * every load containing an implantable device). A failing result is not
 * blocked from being submitted — the point is to record what actually
 * happened, including failures, so the gate can genuinely distinguish "not
 * logged yet" from "logged and failed inspection."
 */
export function SterilizationLogDialog({
  open,
  procedureLabel,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  procedureLabel: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (values: SterilizationLogFormValues) => void;
}) {
  const [sterilizerId, setSterilizerId] = useState("");
  const [cycleNumber, setCycleNumber] = useState("");
  const [instrumentSetDescription, setInstrumentSetDescription] = useState("");
  const [mechanicalResult, setMechanicalResult] =
    useState<SterilizationIndicatorResult>("pass");
  const [chemicalIndicatorResult, setChemicalIndicatorResult] =
    useState<ChemicalIndicatorResult>("pass");
  const [biologicalIndicatorResult, setBiologicalIndicatorResult] =
    useState<BiologicalIndicatorResult>("not_run");
  const [implantInvolved, setImplantInvolved] = useState(false);
  const [correctiveAction, setCorrectiveAction] = useState("");

  if (!open) return null;

  const willFail =
    mechanicalResult === "fail" ||
    chemicalIndicatorResult === "fail" ||
    biologicalIndicatorResult === "fail" ||
    (implantInvolved && biologicalIndicatorResult !== "pass");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-labelledby="sterilization-log-title"
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-lg"
      >
        <h2 id="sterilization-log-title" className="text-lg font-semibold text-slate-900">
          Log sterilization cycle
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          For {procedureLabel}. Record the cycle that sterilized the instruments
          for this procedure, including indicator results — not just that it ran.
        </p>
        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm({
              sterilizerId,
              cycleNumber,
              instrumentSetDescription,
              mechanicalResult,
              chemicalIndicatorResult,
              biologicalIndicatorResult,
              implantInvolved,
              correctiveAction,
            });
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className={labelCls}>
              Sterilizer / autoclave ID
              <input
                type="text"
                value={sterilizerId}
                onChange={(event) => setSterilizerId(event.target.value)}
                className={selectCls}
                placeholder="e.g. Autoclave 2"
              />
            </label>
            <label className={labelCls}>
              Cycle / load number
              <input
                type="text"
                value={cycleNumber}
                onChange={(event) => setCycleNumber(event.target.value)}
                className={selectCls}
                placeholder="e.g. 2026-12-12-04"
              />
            </label>
          </div>
          <label className={labelCls}>
            Instrument set
            <input
              type="text"
              value={instrumentSetDescription}
              onChange={(event) => setInstrumentSetDescription(event.target.value)}
              className={selectCls}
              placeholder="e.g. Extraction set A"
            />
          </label>
          <div className="grid grid-cols-3 gap-3">
            <label className={labelCls}>
              Mechanical
              <select
                value={mechanicalResult}
                onChange={(event) =>
                  setMechanicalResult(event.target.value as SterilizationIndicatorResult)
                }
                className={selectCls}
              >
                <option value="pass">Pass</option>
                <option value="fail">Fail</option>
                <option value="not_recorded">Not recorded</option>
              </select>
            </label>
            <label className={labelCls}>
              Chemical indicator
              <select
                value={chemicalIndicatorResult}
                onChange={(event) =>
                  setChemicalIndicatorResult(event.target.value as ChemicalIndicatorResult)
                }
                className={selectCls}
              >
                <option value="pass">Pass</option>
                <option value="fail">Fail</option>
                <option value="not_used">Not used</option>
              </select>
            </label>
            <label className={labelCls}>
              Biological (spore)
              <select
                value={biologicalIndicatorResult}
                onChange={(event) =>
                  setBiologicalIndicatorResult(
                    event.target.value as BiologicalIndicatorResult,
                  )
                }
                className={selectCls}
              >
                <option value="pass">Pass</option>
                <option value="fail">Fail</option>
                <option value="pending">Pending (incubating)</option>
                <option value="not_run">Not run</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={implantInvolved}
              onChange={(event) => setImplantInvolved(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            This load includes an implantable device (requires a passing
            biological indicator per CDC guidance)
          </label>
          {willFail ? (
            <>
              <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                This will record a <strong>failed</strong> cycle. The procedure
                line will be blocked — not pending — until a passing cycle is
                logged. Remove instruments from service if applicable.
              </p>
              <label className={labelCls}>
                Corrective action taken
                <textarea
                  value={correctiveAction}
                  onChange={(event) => setCorrectiveAction(event.target.value)}
                  className={`${selectCls} min-h-16`}
                  placeholder="e.g. Sterilizer pulled from service, repeat cycle scheduled"
                />
              </label>
            </>
          ) : null}
          {error ? (
            <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-900 ring-1 ring-rose-200">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="inline-flex items-center justify-center rounded-md bg-white px-3 py-1.5 text-sm font-medium text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
              disabled={pending}
              onClick={onCancel}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`inline-flex items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 ${
                willFail ? "bg-rose-700 hover:bg-rose-800" : "bg-teal-800 hover:bg-teal-900"
              }`}
              disabled={pending}
            >
              {pending ? "Logging…" : willFail ? "Log failed cycle" : "Log cycle"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
