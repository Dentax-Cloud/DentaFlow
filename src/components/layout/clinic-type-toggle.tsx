"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setClinicType } from "@/app/(dashboard)/features/tenant/clinic-type-actions";
import type { ClinicType } from "@/lib/clinic-type";

type Props = {
  current: ClinicType;
};

export function ClinicTypeToggle({ current }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function switchTo(next: ClinicType) {
    if (next === current || pending) return;
    startTransition(async () => {
      const result = await setClinicType(next);
      if (result.success) {
        router.push(next === "solo" ? "/solo" : "/dashboard");
        router.refresh();
      }
    });
  }

  return (
    <div className="inline-flex rounded-lg border bg-card p-1 text-sm">
      <button
        type="button"
        disabled={pending}
        onClick={() => switchTo("solo")}
        className={`rounded-md px-3 py-1.5 ${
          current === "solo" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
        }`}
      >
        Solo
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => switchTo("practice")}
        className={`rounded-md px-3 py-1.5 ${
          current === "practice" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
        }`}
      >
        Enterprise
      </button>
    </div>
  );
}
