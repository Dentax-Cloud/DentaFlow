/**
 * Generic placeholder clinical-consent document for the encounter-spine
 * Consent gate. This is deliberately NOT real legal/clinical consent
 * wording - whether written informed consent is required, and in what
 * form, is a jurisdiction- and clinic-specific legal question (consent
 * practices vary by country and by dental board/regulator) that this
 * codebase should not decide or assert on the clinic's behalf.
 *
 * Shipped 2026-12-14 as version 1 so the Consent gate captures a real
 * document reference + version + attestation instead of an undifferentiated
 * button (see kensington-pilot-snag-tracker.md item #48). Replace
 * CURRENT_CONSENT_DOCUMENT with the clinic's/tenant's actual wording before
 * relying on this for real legal consent - bump CURRENT_CONSENT_DOCUMENT.version
 * whenever the text changes; every granted ConsentRecord snapshots the exact
 * version + text shown at grant time, so changing this constant never
 * rewrites what an existing record actually attested to.
 */
export const CURRENT_CONSENT_DOCUMENT = {
  version: 1,
  text:
    "I confirm that the clinical treatment to be carried out during this visit, " +
    "including its material risks and alternatives, has been explained to me by " +
    "the treating clinician, and I agree to proceed.",
} as const;
