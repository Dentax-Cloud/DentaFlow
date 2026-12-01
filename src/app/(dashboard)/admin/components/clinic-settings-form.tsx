"use client";

import { useState } from "react";
import Link from "next/link";
import type { Settings } from "@prisma/client";
import { toast } from "sonner";
import { Settings2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { updateClinicSettings } from "@/app/(dashboard)/features/admin/actions";

const CURRENCIES = ["USD", "EUR", "GBP", "INR", "AUD", "CAD"] as const;

export type TenantTaxDisplay = {
  taxName: string;
  taxRate: number;
  taxOnDental: boolean;
};

export function ClinicSettingsForm({
  settings,
  tenantTax,
  canEdit,
}: {
  settings: Settings | null;
  tenantTax: TenantTaxDisplay;
  canEdit: boolean;
}) {
  const [currency, setCurrency] = useState(settings?.currency ?? "USD");
  // NOTE: Settings.enablePatientPortal is not read anywhere else in the app — the real
  // on/off switch for the patient portal is Tenant.portalEnabled, set on the dedicated
  // Portal Settings page. We still pass the existing stored value straight through here
  // unchanged so saving this form never silently resets it, but there is no control for
  // it in this form anymore (see the note next to Patient portal below).
  const enablePatientPortal = settings?.enablePatientPortal ?? true;
  const [enableOnlinePayments, setEnableOnlinePayments] = useState(
    settings?.enableOnlinePayments ?? true,
  );
  const [loading, setLoading] = useState(false);

  const taxDisplay = tenantTax.taxOnDental
    ? `${tenantTax.taxName} ${tenantTax.taxRate}%`
    : `${tenantTax.taxName} ${tenantTax.taxRate}% (dental exempt)`;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;

    setLoading(true);
    const result = await updateClinicSettings({
      currency,
      enablePatientPortal,
      enableOnlinePayments,
    });
    setLoading(false);

    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Clinic settings saved");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Settings2 className="h-4 w-4" />
          Clinic settings
        </CardTitle>
        <CardDescription>Billing defaults and patient-facing features</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="currency">Currency</Label>
              <Input
                id="currency"
                list="currency-options"
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                maxLength={3}
                disabled={!canEdit}
                placeholder="USD"
              />
              <datalist id="currency-options">
                {CURRENCIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="taxRateDisplay">Tax rate</Label>
              <Input id="taxRateDisplay" value={taxDisplay} disabled readOnly />
              <p className="text-xs text-muted-foreground">
                Determined by your registered country profile. Contact support to update your
                country.
              </p>
            </div>
          </div>

          <div className="space-y-4 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label>Patient portal</Label>
                <p className="text-sm text-muted-foreground">
                  Turned on and configured from the dedicated Portal Settings page, not here.
                </p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/admin/portal-settings">Open Portal Settings</Link>
              </Button>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor="online-payments">Online payments</Label>
                <p className="text-sm text-muted-foreground">
                  Enable card payments for invoices and subscriptions
                </p>
              </div>
              <Switch
                id="online-payments"
                checked={enableOnlinePayments}
                onCheckedChange={setEnableOnlinePayments}
                disabled={!canEdit}
              />
            </div>
          </div>

          {canEdit && (
            <Button type="submit" disabled={loading}>
              {loading ? "Saving…" : "Save changes"}
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
