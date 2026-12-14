"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OdontogramInlineEditor } from "@/components/clinical/odontogram-inline-editor";
import { PerioPageClient } from "@/app/(dashboard)/clinical/perio/perio-client";
import type { PerioChartRecord } from "@/components/clinical/perio-chart-history";
import { ImageGallery, type ImageRecord } from "@/components/clinical/image-gallery";
import { ImageUploadForm } from "@/components/clinical/image-upload-form";
import { Button } from "@/components/ui/button";
import type { ToothChartData } from "@/lib/clinical/chart-types";
import type { SpineToolId } from "./spine-stage-nav";

type MediaItem = {
  id: string;
  url: string;
  fileName: string | null;
  takenAt: string | null;
  type?: string;
  patientShareable?: boolean;
};

function toImageRecords(
  items: MediaItem[],
  fallbackType: "OPG" | "PHOTO",
): ImageRecord[] {
  return items.map((item) => ({
    id: item.id,
    url: item.url,
    type: item.type ?? fallbackType,
    fileName: item.fileName,
    toothNumbers: null,
    quadrant: null,
    notes: null,
    takenAt: item.takenAt,
    annotations: [],
  }));
}

function spineReturnQuery(patientId: string, appointmentId?: string) {
  const params = new URLSearchParams({
    patientId,
    fromSpine: "1",
  });
  if (appointmentId) params.set("returnAppointmentId", appointmentId);
  return params.toString();
}

const TOOL_TITLES: Record<SpineToolId, string> = {
  odontogram: "Odontogram",
  perio: "Periodontal chart",
  radiographs: "Radiographs",
  photos: "Clinical photos",
  treatment_plan: "Treatment plan",
};

export function SpineToolOverlay({
  open,
  onOpenChange,
  tool,
  chartData,
  focusTooth,
  radiographs,
  photos,
  patientName,
  patientId,
  appointmentId,
  treatmentPlan,
  canEditChart = false,
  providerName,
  perioChartHistory = [],
  currentStaffId,
  currentStaffName,
  canMarkPatientShareable = false,
  onTogglePatientShareable,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tool: SpineToolId | null;
  chartData: ToothChartData;
  focusTooth?: string;
  radiographs: MediaItem[];
  photos: MediaItem[];
  patientName: string;
  patientId?: string;
  appointmentId?: string;
  treatmentPlan?: { id: string; title: string } | null;
  /** Gates real inline editing (odontogram conditions, a new perio chart) -
   * same clinical_chart.write permission the rest of the spine's `write`
   * flag already uses. Read access (viewing) never depends on this. */
  canEditChart?: boolean;
  providerName?: string | null;
  perioChartHistory?: PerioChartRecord[];
  currentStaffId?: string | null;
  currentStaffName?: string;
  canMarkPatientShareable?: boolean;
  onTogglePatientShareable?: (imageId: string, patientShareable: boolean) => void;
}) {
  const router = useRouter();
  const activeTool = tool ?? "odontogram";
  const [showUpload, setShowUpload] = useState(false);
  const returnQs =
    patientId != null ? spineReturnQuery(patientId, appointmentId) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setShowUpload(false);
        onOpenChange(next);
      }}
    >
      <DialogContent
        className={
          activeTool === "odontogram"
            ? "max-h-[90vh] max-w-6xl overflow-y-auto"
            : activeTool === "perio"
              ? "max-h-[90vh] max-w-5xl overflow-y-auto"
              : "max-h-[90vh] max-w-3xl overflow-y-auto"
        }
      >
        <DialogHeader>
          <DialogTitle>{TOOL_TITLES[activeTool]}</DialogTitle>
          <DialogDescription>
            {patientName}
            {focusTooth && activeTool === "odontogram"
              ? ` · Tooth ${focusTooth}`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {activeTool === "odontogram" && patientId && (
          <div className="space-y-3">
            <OdontogramInlineEditor
              patientId={patientId}
              appointmentId={appointmentId}
              initialChartData={chartData}
              readOnly={!canEditChart}
              providerName={providerName}
              focusTooth={focusTooth}
              onChanged={() => router.refresh()}
            />
            {returnQs ? (
              <Link
                href={`/clinical?${returnQs}`}
                className="inline-flex min-h-10 items-center text-sm font-medium text-teal-800 hover:underline"
              >
                Open full chart view
              </Link>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Findings recorded here are saved immediately to the patient&apos;s
              chart. Open the full chart view for AI treatment suggestions,
              SOAP notes, or chart history.
            </p>
          </div>
        )}

        {activeTool === "perio" && patientId && (
          <div className="space-y-3">
            <PerioPageClient
              embedded
              canWriteClinical={canEditChart}
              patients={[]}
              selectedPatientId={patientId}
              chartHistory={perioChartHistory}
              currentStaffId={currentStaffId ?? null}
              currentStaffName={currentStaffName ?? "Provider"}
            />
            {returnQs ? (
              <Link
                href={`/clinical/perio?${returnQs}`}
                className="inline-flex min-h-10 items-center text-sm font-medium text-teal-800 hover:underline"
              >
                Open full perio view
              </Link>
            ) : null}
          </div>
        )}

        {activeTool === "radiographs" && (
          <div className="space-y-3">
            {patientId ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowUpload((v) => !v)}
                >
                  {showUpload ? "Hide upload" : "Capture / upload radiograph"}
                </Button>
              </div>
            ) : null}
            {showUpload && patientId ? (
              <ImageUploadForm
                patientId={patientId}
                appointmentId={appointmentId}
                defaultType="OPG"
                onUploaded={() => {
                  setShowUpload(false);
                  router.refresh();
                }}
                onCancel={() => setShowUpload(false)}
              />
            ) : null}
            <ImageGallery
              images={toImageRecords(radiographs, "OPG")}
              canDelete={false}
            />
          </div>
        )}

        {activeTool === "photos" && (
          <div className="space-y-3">
            {patientId ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowUpload((v) => !v)}
                >
                  {showUpload ? "Hide upload" : "Capture / upload photo"}
                </Button>
              </div>
            ) : null}
            {showUpload && patientId ? (
              <ImageUploadForm
                patientId={patientId}
                appointmentId={appointmentId}
                defaultType="PHOTO"
                onUploaded={() => {
                  setShowUpload(false);
                  router.refresh();
                }}
                onCancel={() => setShowUpload(false)}
              />
            ) : null}
            <ImageGallery images={toImageRecords(photos, "PHOTO")} canDelete={false} />
            {canMarkPatientShareable && photos.length > 0 ? (
              <ul className="space-y-2 rounded-md border border-slate-200 p-3">
                <li className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Patient visit view
                </li>
                {photos.map((photo) => (
                  <li key={photo.id} className="flex items-center gap-2 text-sm">
                    <input
                      id={`shareable-${photo.id}`}
                      type="checkbox"
                      checked={photo.patientShareable === true}
                      onChange={(event) =>
                        onTogglePatientShareable?.(photo.id, event.target.checked)
                      }
                    />
                    <label htmlFor={`shareable-${photo.id}`} className="text-slate-700">
                      Show {photo.fileName ?? "photo"} on the patient visit link
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}

        {activeTool === "treatment_plan" && (
          <div className="space-y-2 text-sm text-foreground">
            {treatmentPlan ? (
              <>
                <p className="font-medium text-foreground">{treatmentPlan.title}</p>
                <p className="text-xs text-muted-foreground">
                  Plan details open in a new tab. Prefer Close & invoice on this
                  encounter for visit billing.
                </p>
                <Link
                  href={`/clinical/treatment-plans/${treatmentPlan.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center font-medium text-teal-800 hover:underline"
                >
                  Open treatment plan (new tab)
                </Link>
              </>
            ) : (
              <p>No active plan</p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
