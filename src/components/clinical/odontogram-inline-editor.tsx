"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Odontogram } from "@/components/clinical/dental-chart";
import { ToothDetailPanel, type AddConditionInput } from "@/components/clinical/tooth-detail-panel";
import {
  createToothCondition,
  deleteToothCondition,
  markToothMissing,
  restoreToothStatus,
} from "@/app/(dashboard)/features/clinical/actions";
import type { ToothChartData } from "@/lib/clinical/chart-types";
import type { ChartNotation } from "@/lib/clinical/odontogram-notation";
import type { ToothSurface } from "@/lib/clinical/types";
import { ToothConditionType } from "@prisma/client";

/**
 * Real inline chart editing for the Encounter Spine's tool overlay, in place
 * of the read-only snapshot + "Expand full view to a separate page" round
 * trip it used before (odontogram-perio-tool-overlay-ux-review-2026-12-14.md).
 * Reuses the same `Odontogram` + `ToothDetailPanel` pieces and the same
 * clinical-chart server actions the classic /clinical page uses - this is
 * the same editing surface, just mounted in the modal instead of a
 * separate route, with its own local state (mirrors clinical-client.tsx's
 * handleAddCondition/handleMarkMissing/handleRestoreTooth) since the overlay
 * doesn't share clinical-client.tsx's broader SOAP-note/AI-suggestion state.
 *
 * AI treatment suggestions and SOAP notes are deliberately NOT wired here -
 * "Expand full view" remains the path for those, keeping this component a
 * tightly scoped chart-editing surface rather than a second copy of the
 * whole classic clinical page.
 */
export function OdontogramInlineEditor({
  patientId,
  appointmentId,
  initialChartData,
  readOnly,
  providerName,
  focusTooth,
  onChanged,
}: {
  patientId: string;
  appointmentId?: string;
  initialChartData: ToothChartData;
  readOnly?: boolean;
  providerName?: string | null;
  focusTooth?: string;
  /** Called after any successful mutation, so the host page can reconcile
   * the rest of its data (e.g. router.refresh()) - this component's own
   * display already updates optimistically either way. */
  onChanged?: () => void;
}) {
  const [chartData, setChartData] = useState<ToothChartData>(initialChartData);
  const [notation, setNotation] = useState<ChartNotation>("FDI");
  const [selectedTooth, setSelectedTooth] = useState<string | undefined>(focusTooth);
  const [highlightSurfaces, setHighlightSurfaces] = useState<ToothSurface[]>([]);
  const [saving, setSaving] = useState(false);

  const selectedConditions = selectedTooth ? (chartData[selectedTooth]?.conditions ?? []) : [];

  function mergeCondition(
    toothNumber: string,
    entry: {
      id: string;
      type: ToothConditionType;
      surfaces: string[];
      severity?: number | null;
      notes?: string | null;
      recordedAt: string;
      recordedBy?: string | null;
      recordedByName?: string | null;
    },
  ) {
    setChartData((prev) => {
      const existing = prev[toothNumber]?.conditions ?? [];
      return {
        ...prev,
        [toothNumber]: {
          conditions: [entry, ...existing.filter((c) => c.id !== entry.id)],
        },
      };
    });
  }

  function removeConditionsMatching(
    toothNumber: string,
    predicate: (type: ToothConditionType) => boolean,
  ) {
    setChartData((prev) => {
      const tooth = prev[toothNumber];
      if (!tooth) return prev;
      const conditions = tooth.conditions.filter((c) => !predicate(c.type));
      const next = { ...prev };
      if (conditions.length === 0) {
        delete next[toothNumber];
      } else {
        next[toothNumber] = { conditions };
      }
      return next;
    });
  }

  async function handleAddCondition(toothNumber: string, input: AddConditionInput) {
    if (readOnly) return;
    setSaving(true);
    try {
      const result = await createToothCondition({
        patientId,
        toothNumber,
        type: input.type,
        surfaces: input.surfaces,
        notes: input.notes,
        recordedAt: input.recordedAt,
        appointmentId,
      });
      if (result.success) {
        mergeCondition(toothNumber, result.data);
        setHighlightSurfaces([]);
        toast.success(`${input.type.replace(/_/g, " ").toLowerCase()} added`);
        onChanged?.();
      } else {
        toast.error(result.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveCondition(conditionId: string) {
    if (readOnly || !selectedTooth) return;
    setSaving(true);
    try {
      const result = await deleteToothCondition({ patientId, conditionId });
      if (result.success) {
        setChartData((prev) => {
          const tooth = prev[selectedTooth];
          if (!tooth) return prev;
          const conditions = tooth.conditions.filter((c) => c.id !== conditionId);
          const next = { ...prev };
          if (conditions.length === 0) {
            delete next[selectedTooth];
          } else {
            next[selectedTooth] = { conditions };
          }
          return next;
        });
        toast.success("Finding removed");
        onChanged?.();
      } else {
        toast.error(result.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkMissing() {
    if (readOnly || !selectedTooth) return;
    setSaving(true);
    try {
      const result = await markToothMissing({ patientId, toothNumber: selectedTooth });
      if (result.success) {
        mergeCondition(selectedTooth, result.data);
        toast.success("Tooth marked missing");
        onChanged?.();
      } else {
        toast.error(result.error);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleRestoreTooth() {
    if (readOnly || !selectedTooth) return;
    setSaving(true);
    try {
      const result = await restoreToothStatus({ patientId, toothNumber: selectedTooth });
      if (result.success) {
        removeConditionsMatching(selectedTooth, (type) => type === "MISSING");
        toast.success("Tooth restored");
        onChanged?.();
      } else {
        toast.error(result.error);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className={saving ? "pointer-events-none opacity-60" : undefined}>
        <Odontogram
          data={chartData}
          notation={notation}
          selectedTooth={selectedTooth}
          highlightSurfaces={highlightSurfaces}
          onToothClick={(tooth) => {
            setSelectedTooth(tooth);
            setHighlightSurfaces([]);
          }}
          onNotationChange={setNotation}
          disabled={saving}
        />
      </div>
      {selectedTooth ? (
        <ToothDetailPanel
          fdiNumber={selectedTooth}
          notation={notation}
          conditions={selectedConditions}
          providerName={providerName ?? undefined}
          readOnly={readOnly}
          onClose={() => {
            setSelectedTooth(undefined);
            setHighlightSurfaces([]);
          }}
          onAddCondition={(input) => handleAddCondition(selectedTooth, input)}
          onRemoveCondition={handleRemoveCondition}
          onMarkMissing={handleMarkMissing}
          onRestoreTooth={handleRestoreTooth}
          onSuggestTreatment={() =>
            toast.info("Open the full clinical view for AI treatment suggestions.")
          }
          onSurfacesChange={setHighlightSurfaces}
          saving={saving}
        />
      ) : (
        <p className="text-sm text-muted-foreground lg:pt-2">
          Click a tooth to record a finding, mark it missing, or review history.
        </p>
      )}
    </div>
  );
}
