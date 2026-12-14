"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FileSignature } from "lucide-react";
import { startFrontOfficeConsentSigning } from "@/app/(dashboard)/features/reception/consent-actions";
import { Button } from "@/components/ui/button";

export type ConsentSigningPanelProps = {
  appointmentId: string;
  patientName: string;
  onComplete?: () => void;
};

export function ConsentSigningPanel({
  appointmentId,
  patientName,
  onComplete,
}: ConsentSigningPanelProps) {
  const [isPending, startTransition] = useTransition();
  const [link, setLink] = useState<{ shareUrl: string; expiresAt: string } | null>(null);
  const [signedBy, setSignedBy] = useState<string | null>(null);

  function handleStart() {
    startTransition(async () => {
      try {
        const result = await startFrontOfficeConsentSigning(appointmentId);
        if (result.status === "already_signed") {
          setSignedBy(result.attestedName ?? "the patient");
          toast.success(`Consent already on file for ${patientName}`);
          onComplete?.();
          return;
        }
        setLink({ shareUrl: result.shareUrl, expiresAt: result.expiresAt });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not start consent signing";
        toast.error(message);
      }
    });
  }

  if (signedBy) {
    return (
      <p className="text-sm text-emerald-800">
        Already signed by {signedBy}.
      </p>
    );
  }

  if (link) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          Hand this device to {patientName} to read and sign.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => {
              window.location.href = link.shareUrl;
            }}
          >
            Open on this device
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link.shareUrl);
                toast.success("Link copied");
              } catch {
                toast.error("Could not copy link");
              }
            }}
          >
            Copy link
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Button size="sm" variant="secondary" disabled={isPending} onClick={handleStart}>
      <FileSignature className="mr-1 h-4 w-4" />
      {isPending ? "Starting…" : "Start consent on this device"}
    </Button>
  );
}
