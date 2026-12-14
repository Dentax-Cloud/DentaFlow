"use server";

import { db } from "@/lib/db";
import { isEncounterSpineEnabled } from "@/lib/encounter/feature-flag";
import { createConsentRecordAudited } from "@/lib/encounter/repository";
import { CURRENT_CONSENT_DOCUMENT } from "@/lib/encounter/consent-document";

export type SignVisitConsentResult =
  | { ok: true; attestedName: string; grantedAt: string }
  | { ok: false; error: string };

/**
 * Public, unauthenticated patient-self-service consent signing for the
 * /visit/[token] page (Module 6 Gate #2, reception-initiated handoff -
 * see startFrontOfficeConsentSigning in
 * src/app/(dashboard)/features/reception/consent-actions.ts, which mints
 * the token this action is gated by).
 *
 * Security model mirrors loadVisitSharePayload in lib/encounter/visit-share.ts:
 * there is no staff session on the device that calls this - the token itself
 * IS the authorization, bound to exactly one tenant + encounter, and expires.
 * No PERMISSIONS/requireTenantContext check here on purpose; do not add one,
 * it would break the whole point of a patient-operated tablet handoff.
 */
export async function signVisitConsent(
  token: string,
  attestedName: string,
): Promise<SignVisitConsentResult> {
  if (!token || token.length < 16) {
    return { ok: false, error: "This link is no longer valid." };
  }
  const name = attestedName.trim();
  if (!name) {
    return { ok: false, error: "Please type your full name before signing." };
  }

  const share = await db.encounterVisitShare.findUnique({
    where: { token },
    select: {
      id: true,
      tenantId: true,
      encounterId: true,
      expiresAt: true,
      tenant: { select: { featureFlags: true } },
    },
  });
  if (!share) return { ok: false, error: "This link is no longer valid." };
  if (share.expiresAt < new Date()) {
    return { ok: false, error: "This link has expired. Ask the front desk for a new one." };
  }
  if (!isEncounterSpineEnabled(share.tenant)) {
    return { ok: false, error: "This link is no longer valid." };
  }

  const encounter = await db.encounter.findFirst({
    where: { id: share.encounterId, tenantId: share.tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!encounter) return { ok: false, error: "This link is no longer valid." };

  // Idempotent: a double-submit (slow network retry, patient hitting back
  // then forward) must not create two consent rows for the same encounter.
  const existing = await db.consentRecord.findFirst({
    where: {
      tenantId: share.tenantId,
      encounterId: encounter.id,
      purpose: "clinical",
      revokedAt: null,
    },
    orderBy: { grantedAt: "desc" },
  });
  if (existing) {
    return {
      ok: true,
      attestedName: existing.attestedName ?? name,
      grantedAt: existing.grantedAt.toISOString(),
    };
  }

  const record = await createConsentRecordAudited(
    {
      tenant: { connect: { id: share.tenantId } },
      encounter: { connect: { id: encounter.id } },
      purpose: "clinical",
      grantedAt: new Date(),
      documentVersion: CURRENT_CONSENT_DOCUMENT.version,
      documentText: CURRENT_CONSENT_DOCUMENT.text,
      attestedName: name,
    },
    // No staff actor - signed directly by the patient via the share token.
    { tenantId: share.tenantId, userId: undefined },
  );

  return { ok: true, attestedName: name, grantedAt: record.grantedAt.toISOString() };
}
