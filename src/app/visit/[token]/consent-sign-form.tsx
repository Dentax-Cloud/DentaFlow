"use client";

import { useState } from "react";
import { signVisitConsent } from "@/app/visit/[token]/consent-sign-actions";

export function ConsentSignForm({
  token,
  documentVersion,
  documentText,
}: {
  token: string;
  documentVersion: number;
  documentText: string;
}) {
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signed, setSigned] = useState<{ attestedName: string } | null>(null);

  if (signed) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center">
        <p className="font-semibold text-emerald-900">Thank you, {signed.attestedName}.</p>
        <p className="mt-1 text-sm text-emerald-800">
          Your consent has been recorded. You may hand this device back to the front desk.
        </p>
      </div>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setError(null);
        try {
          const result = await signVisitConsent(token, name);
          if (result.ok) {
            setSigned({ attestedName: result.attestedName });
          } else {
            setError(result.error);
          }
        } catch {
          setError("Something went wrong. Please try again or ask the front desk for help.");
        } finally {
          setSubmitting(false);
        }
      }}
    >
      <p className="text-sm leading-relaxed">{documentText}</p>
      <p className="text-xs text-muted-foreground">Document version {documentVersion}</p>
      <div>
        <label htmlFor="visit-consent-name" className="block text-sm font-medium">
          Type your full name to sign
        </label>
        <input
          id="visit-consent-name"
          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-3 text-base"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Full name"
          disabled={submitting}
          autoComplete="name"
        />
      </div>
      {error && <p className="text-sm text-rose-700">{error}</p>}
      <button
        type="submit"
        className="w-full rounded-md bg-primary px-4 py-3 text-base font-medium text-primary-foreground disabled:opacity-50"
        disabled={submitting || !name.trim()}
      >
        {submitting ? "Signing…" : "I agree and sign"}
      </button>
    </form>
  );
}
