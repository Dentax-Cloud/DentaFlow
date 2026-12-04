"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import { resetTenantOwnerPasswordAction } from "@/app/superadmin/tenants/actions";

type ResetResult = { email: string; password: string; emailSent: boolean };

/**
 * Superadmin action: generates a new temporary password for a tenant's
 * OWNER account, emails it to their registered address, and reveals it
 * once in a dialog (with a copy button) so the admin can also relay it
 * directly if needed. The plaintext password never leaves this dialog —
 * it isn't logged or stored anywhere but the hash in the database.
 */
export function ResetOwnerPasswordButton({
  tenantId,
  tenantName,
  variant = "outline",
  size = "default",
  label = "Reset password",
}: {
  tenantId: string;
  tenantName: string;
  variant?: "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "icon";
  label?: string;
}) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ResetResult | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleReset() {
    const confirmed = window.confirm(
      `Reset the admin password for ${tenantName}?\n\n` +
        `This immediately invalidates their current password. A new one will be generated ` +
        `and emailed to their registered address.`,
    );
    if (!confirmed) return;

    setPending(true);
    try {
      const res = await resetTenantOwnerPasswordAction(tenantId);
      setResult(res);
      setCopied(false);
      toast.success(
        res.emailSent
          ? `New password emailed to ${res.email}`
          : `Password reset — email could not be sent, copy it below`,
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      toast.error(
        code === "NO_OWNER_ACCOUNT"
          ? "This clinic has no owner account to reset."
          : "Failed to reset password.",
      );
    } finally {
      setPending(false);
    }
  }

  async function copyPassword() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.password);
      setCopied(true);
      toast.success("Password copied to clipboard");
    } catch {
      toast.error("Could not copy — select and copy manually.");
    }
  }

  function handleCloseClick() {
    if (
      !copied &&
      !window.confirm(
        "You haven't copied this password yet. Once you close this window, it won't be shown again " +
          "— the next reset will generate a different one. Close anyway?",
      )
    ) {
      return;
    }
    setResult(null);
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        onClick={handleReset}
        className={size === "icon" ? undefined : "gap-2"}
        title="Reset owner password"
        aria-label="Reset owner password"
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <KeyRound className="h-4 w-4" />
        )}
        {size !== "icon" && label}
      </Button>

      <Dialog open={!!result} onOpenChange={(open) => !open && handleCloseClick()}>
        <DialogContent
          className="border-white/10 bg-zinc-900 text-zinc-100"
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle className="text-zinc-100">Password reset</DialogTitle>
            <DialogDescription className="text-zinc-400">
              {result?.emailSent
                ? `A new temporary password was emailed to ${result.email}.`
                : `Could not send email — copy this password and share it with ${result?.email} directly.`}
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2">
            <code className="flex-1 select-all font-mono text-sm text-zinc-100">
              {result?.password}
            </code>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={copyPassword}
              className="hover:bg-white/10"
            >
              {copied ? (
                <Check className="h-4 w-4 text-green-400" />
              ) : (
                <Copy className="h-4 w-4 text-zinc-300" />
              )}
            </Button>
          </div>
          {copied ? (
            <p className="text-xs text-zinc-500">
              This password is shown once and is not stored anywhere in plaintext. The owner
              should change it after logging in.
            </p>
          ) : (
            <p className="text-xs font-medium text-amber-400">
              You haven&apos;t copied this password yet — closing this window won&apos;t show it
              again.
            </p>
          )}

          <DialogFooter>
            <Button type="button" onClick={handleCloseClick}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
