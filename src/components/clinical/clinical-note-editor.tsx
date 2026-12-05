"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RichTextEditor } from "./rich-text-editor";
import { Loader2, Mic, MicOff, Printer, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import {
  renderTemplate,
  createNoteFromTemplate,
} from "@/app/(dashboard)/features/clinical/template-actions";
import {
  saveClinicalNote,
  enhanceNoteText,
  getNoteAutoFillContext,
  getNoteSignContext,
  signClinicalNote,
} from "@/app/(dashboard)/features/clinical/note-actions";
import { plainTextToHtml } from "@/lib/clinical/render-template";

export type ClinicalTemplateOption = {
  id: string;
  name: string;
  type: string;
  isDefault: boolean;
};

type Soap = {
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
};

type Props = {
  patientId: string;
  appointmentId?: string;
  providerName?: string;
  templates: ClinicalTemplateOption[];
  chartSummary: string;
  toothNumbers: string[];
  rawNotes: string;
  onRawNotesChange: (value: string) => void;
  soap: Soap | null;
  onSoapChange: (soap: Soap | null) => void;
  onGenerate: (opts: { rawNotes?: string; chartSummary?: string }) => Promise<void>;
  generating: boolean;
  disabled?: boolean;
  autoFromChart: boolean;
  onAutoFromChartChange: (enabled: boolean) => void;
};

type SpeechRecognitionResultEvent = {
  resultIndex: number;
  results: SpeechRecognitionResultList;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;
type SpeechRecognitionInstance = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function ClinicalNoteEditor({
  patientId,
  appointmentId,
  providerName,
  templates,
  chartSummary,
  toothNumbers,
  rawNotes,
  onRawNotesChange,
  soap,
  onSoapChange,
  onGenerate,
  generating,
  disabled,
  autoFromChart,
  onAutoFromChartChange,
}: Props) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [listening, setListening] = useState(false);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [saving, setSaving] = useState(false);
  // F-07: tracks whether AI was genuinely used for the CURRENT draft, so the
  // saved note's aiGenerated/aiEnhanced flags are accurate rather than
  // hardcoded — a template-filled note is not AI-generated, and a stale
  // "enhancing" loading flag (already false again by save time) previously
  // meant aiEnhanced was recorded as false even when AI enhance had just run.
  const [aiTouched, setAiTouched] = useState(false);
  const [wasEnhanced, setWasEnhanced] = useState(false);
  // F-07: a note is now always created as a draft. This tracks the most
  // recently saved note so a "Review & sign" step can follow immediately.
  const [lastSavedNote, setLastSavedNote] = useState<{ id: string; title: string } | null>(null);
  const [signPanelOpen, setSignPanelOpen] = useState(false);
  const [signContext, setSignContext] = useState<{
    aiTouched: boolean;
    patientAllergies: string[];
  } | null>(null);
  const [signContextLoading, setSignContextLoading] = useState(false);
  const [allergyAcknowledged, setAllergyAcknowledged] = useState(false);
  const [aiReviewConfirmed, setAiReviewConfirmed] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signedConfirmation, setSignedConfirmation] = useState<{
    signedByName: string | null;
    signedAt: string | null;
  } | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const dictationBaseRef = useRef("");
  const autoGenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastChartSummaryRef = useRef(chartSummary);
  const printRef = useRef<HTMLDivElement>(null);

  const speechSupported = typeof window !== "undefined" && !!getSpeechRecognition();

  const defaultTemplate =
    templates.find((t) => t.isDefault && t.type === "SOAP") ?? templates[0];

  useEffect(() => {
    if (!selectedTemplateId && defaultTemplate) {
      setSelectedTemplateId(defaultTemplate.id);
    }
  }, [defaultTemplate, selectedTemplateId]);

  // Wraps the AI-generate call so every entry point (the button and the
  // auto-from-chart effect below) consistently marks the resulting draft as
  // AI-generated, instead of a hardcoded flag that didn't distinguish AI
  // output from a template fill.
  const triggerGenerate = useCallback(
    (opts: { rawNotes?: string; chartSummary?: string }) => {
      setAiTouched(true);
      return onGenerate(opts);
    },
    [onGenerate],
  );

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognition();
    if (!Ctor) {
      toast.error("Voice dictation is not supported in this browser");
      return;
    }
    dictationBaseRef.current = rawNotes.trim();
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onresult = (event) => {
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) finalText += event.results[i][0].transcript;
      }
      if (finalText.trim()) {
        const next = dictationBaseRef.current
          ? `${dictationBaseRef.current} ${finalText.trim()}`
          : finalText.trim();
        dictationBaseRef.current = next;
        onRawNotesChange(next);
      }
    };
    recognition.onerror = () => {
      toast.error("Voice recognition error");
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  }, [onRawNotesChange, rawNotes]);

  useEffect(() => {
    return () => {
      stopListening();
      if (autoGenTimeoutRef.current) clearTimeout(autoGenTimeoutRef.current);
    };
  }, [stopListening]);

  useEffect(() => {
    if (!autoFromChart || disabled || generating) return;
    if (chartSummary === lastChartSummaryRef.current) return;
    lastChartSummaryRef.current = chartSummary;
    if (!chartSummary.trim() || chartSummary === "No charted findings.") return;
    if (autoGenTimeoutRef.current) clearTimeout(autoGenTimeoutRef.current);
    autoGenTimeoutRef.current = setTimeout(() => {
      void triggerGenerate({ rawNotes, chartSummary });
    }, 2000);
    return () => {
      if (autoGenTimeoutRef.current) clearTimeout(autoGenTimeoutRef.current);
    };
  }, [autoFromChart, chartSummary, disabled, generating, rawNotes, triggerGenerate]);

  async function applyTemplate(templateId: string) {
    if (!patientId || !templateId) return;
    // Filling from a template is not AI involvement — reset any carried-over
    // flag from a previous AI-generated draft.
    setAiTouched(false);
    setWasEnhanced(false);
    setTemplateLoading(true);
    const ctxResult = await getNoteAutoFillContext({ patientId, appointmentId });
    if (!ctxResult.success) {
      setTemplateLoading(false);
      toast.error(ctxResult.error);
      return;
    }

    const renderResult = await renderTemplate({
      templateId,
      variables: ctxResult.data.variables as Record<string, string | number>,
    });
    setTemplateLoading(false);

    if (!renderResult.success) {
      toast.error(renderResult.error);
      return;
    }

    const { soap: parsed, html, rendered } = renderResult.data;
    onSoapChange(parsed);
    setBodyHtml(html);
    onRawNotesChange(rendered);
    toast.success("Template applied with chart & appointment data");
  }

  async function handleEnhance() {
    const text = [soap?.subjective, soap?.objective, soap?.assessment, soap?.plan, rawNotes]
      .filter(Boolean)
      .join("\n\n");
    if (text.length < 10) {
      toast.error("Add note content before enhancing");
      return;
    }
    setEnhancing(true);
    const result = await enhanceNoteText({ text });
    setEnhancing(false);
    if (result.success) {
      setBodyHtml(plainTextToHtml(result.data));
      onRawNotesChange(result.data);
      setWasEnhanced(true);
      setAiTouched(true);
      toast.success("Note enhanced with AI");
    } else {
      toast.error(result.error);
    }
  }

  async function handleSave() {
    if (!patientId || !soap) return;
    setSaving(true);
    const result = await saveClinicalNote({
      patientId,
      appointmentId,
      templateId: selectedTemplateId || undefined,
      noteType: "SOAP",
      rawNotes,
      subjective: soap.subjective,
      objective: soap.objective,
      assessment: soap.assessment,
      plan: soap.plan,
      bodyHtml: bodyHtml || plainTextToHtml(
        `S: ${soap.subjective}\n\nO: ${soap.objective}\n\nA: ${soap.assessment}\n\nP: ${soap.plan}`,
      ),
      toothNumbers,
      aiGenerated: aiTouched,
      aiEnhanced: wasEnhanced,
    });
    setSaving(false);
    if (result.success) {
      toast.success("Clinical note saved as a draft — review and sign to finalize it");
      onRawNotesChange("");
      onSoapChange(null);
      setBodyHtml("");
      setLastSavedNote({ id: result.data.id, title: result.data.title ?? "Clinical note" });
      setSignPanelOpen(false);
      setSignContext(null);
      setAllergyAcknowledged(false);
      setAiReviewConfirmed(false);
      setSignedConfirmation(null);
      setAiTouched(false);
      setWasEnhanced(false);
    } else {
      toast.error(result.error);
    }
  }

  async function handleSaveFromTemplateOnly() {
    if (!patientId || !selectedTemplateId) return;
    setSaving(true);
    const ctxResult = await getNoteAutoFillContext({ patientId, appointmentId });
    if (!ctxResult.success) {
      setSaving(false);
      toast.error(ctxResult.error);
      return;
    }
    const result = await createNoteFromTemplate({
      templateId: selectedTemplateId,
      patientId,
      appointmentId,
      variables: ctxResult.data.variables as Record<string, string | number>,
      toothNumbers,
    });
    setSaving(false);
    if (result.success) {
      toast.success("Draft note created from template — review and sign to finalize it");
      onSoapChange(null);
      onRawNotesChange("");
      setBodyHtml("");
      setLastSavedNote({ id: result.data.id, title: result.data.title ?? "Clinical note" });
      setSignPanelOpen(false);
      setSignContext(null);
      setAllergyAcknowledged(false);
      setAiReviewConfirmed(false);
      setSignedConfirmation(null);
      setAiTouched(false);
      setWasEnhanced(false);
    } else {
      toast.error(result.error);
    }
  }

  async function openSignPanel() {
    if (!lastSavedNote) return;
    setSignContextLoading(true);
    const result = await getNoteSignContext({ patientId, noteId: lastSavedNote.id });
    setSignContextLoading(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    if (result.data.alreadySigned) {
      toast.error("This note is already signed.");
      return;
    }
    setSignContext({
      aiTouched: result.data.aiTouched,
      patientAllergies: result.data.patientAllergies,
    });
    setAllergyAcknowledged(false);
    setAiReviewConfirmed(false);
    setSignPanelOpen(true);
  }

  function cancelSignPanel() {
    setSignPanelOpen(false);
    setSignContext(null);
    setAllergyAcknowledged(false);
    setAiReviewConfirmed(false);
  }

  async function confirmSign() {
    if (!lastSavedNote || !signContext) return;
    if (!allergyAcknowledged) return;
    if (signContext.aiTouched && !aiReviewConfirmed) return;
    setSigning(true);
    const result = await signClinicalNote({
      patientId,
      noteId: lastSavedNote.id,
      allergyAcknowledged,
      aiReviewConfirmed: signContext.aiTouched ? aiReviewConfirmed : undefined,
    });
    setSigning(false);
    if (result.success) {
      toast.success("Clinical note signed");
      setSignedConfirmation({
        signedByName: result.data.signedByName,
        signedAt: result.data.signedAt,
      });
      setSignPanelOpen(false);
      setSignContext(null);
    } else {
      toast.error(result.error);
    }
  }

  function handlePrint() {
    const el = printRef.current;
    if (!el) return;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><title>Clinical Note</title>
      <style>body{font-family:system-ui;padding:24px}h1{font-size:18px}.sig{margin-top:32px;border-top:1px solid #ccc;padding-top:12px;font-size:12px;color:#555}</style>
      </head><body>${el.innerHTML}</body></html>`);
    w.document.close();
    w.print();
  }

  const composedText = soap
    ? `S: ${soap.subjective}\n\nO: ${soap.objective}\n\nA: ${soap.assessment}\n\nP: ${soap.plan}`
    : rawNotes;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-4 w-4 text-dental" />
          Clinical notes
          {appointmentId && (
            <Badge variant="outline" className="text-[10px] font-normal">
              Linked to appointment
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Template</Label>
            <Select
              value={selectedTemplateId}
              onValueChange={(id) => {
                setSelectedTemplateId(id);
                void applyTemplate(id);
              }}
              disabled={disabled || templateLoading}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select template…" />
              </SelectTrigger>
              <SelectContent>
                {templates.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} ({t.type.replace(/_/g, " ")})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {toothNumbers.length > 0 && (
            <div className="space-y-1">
              <Label className="text-xs">Linked teeth</Label>
              <p className="text-sm text-muted-foreground">{toothNumbers.join(", ")}</p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="auto-chart-notes"
            checked={autoFromChart}
            onChange={(e) => onAutoFromChartChange(e.target.checked)}
            disabled={disabled}
            className="rounded border"
          />
          <Label htmlFor="auto-chart-notes" className="text-sm font-normal cursor-pointer">
            Auto-generate SOAP when chart findings change
          </Label>
        </div>

        <textarea
          className="w-full min-h-[80px] rounded-md border p-3 text-sm"
          placeholder="Rough notes or dictation…"
          value={rawNotes}
          onChange={(e) => onRawNotesChange(e.target.value)}
          disabled={disabled}
        />

        <div className="flex flex-wrap gap-2">
          {speechSupported && (
            <Button
              type="button"
              variant={listening ? "destructive" : "outline"}
              size="sm"
              disabled={disabled}
              onClick={listening ? stopListening : startListening}
            >
              {listening ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}
              {listening ? "Stop" : "Dictate"}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={generating || disabled}
            onClick={() => void triggerGenerate({ rawNotes: rawNotes.trim() || undefined, chartSummary })}
          >
            {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Generate SOAP
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={enhancing || disabled}
            onClick={() => void handleEnhance()}
          >
            {enhancing ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="mr-2 h-4 w-4" />
            )}
            AI enhance
          </Button>
        </div>

        {chartSummary && chartSummary !== "No charted findings." && (
          <details className="rounded-md border bg-muted/30 p-3 text-xs">
            <summary className="cursor-pointer font-medium">Auto-fill context (odontogram)</summary>
            <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px]">{chartSummary}</pre>
          </details>
        )}

        {(soap || bodyHtml) && (
          <div className="space-y-3">
            {soap ? (
              <div className="space-y-3 rounded-lg border p-4 text-sm">
                {(["subjective", "objective", "assessment", "plan"] as const).map((key) => (
                  <div key={key}>
                    <p className="font-semibold uppercase text-xs text-muted-foreground">{key}</p>
                    <textarea
                      className="mt-1 w-full rounded border p-2"
                      value={soap[key]}
                      onChange={(e) => onSoapChange({ ...soap, [key]: e.target.value })}
                      rows={3}
                      disabled={disabled}
                    />
                  </div>
                ))}
              </div>
            ) : null}

            <div className="space-y-1">
              <Label className="text-xs">Formatted note</Label>
              <RichTextEditor
                value={bodyHtml}
                onChange={setBodyHtml}
                disabled={disabled}
                placeholder="Rich text clinical note…"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void handleSave()} disabled={saving || !soap}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save note
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={saving || !selectedTemplateId}
                onClick={() => void handleSaveFromTemplateOnly()}
              >
                Save from template
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handlePrint}>
                <Printer className="mr-2 h-4 w-4" />
                Print
              </Button>
            </div>

            {providerName && (
              <p className="text-xs text-muted-foreground">
                Preparing as: <span className="font-medium">{providerName}</span> · not yet
                signed
              </p>
            )}
          </div>
        )}

        {lastSavedNote && (
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4 text-sm">
            {signedConfirmation ? (
              <p className="text-sm">
                <Badge variant="outline" className="mr-2 text-[10px]">
                  Signed
                </Badge>
                {signedConfirmation.signedByName} ·{" "}
                {signedConfirmation.signedAt
                  ? new Date(signedConfirmation.signedAt).toLocaleString()
                  : ""}
              </p>
            ) : signPanelOpen && signContext ? (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    Patient allergies / medications on file
                  </p>
                  <p className="mt-1">
                    {signContext.patientAllergies.length > 0
                      ? signContext.patientAllergies.join(", ")
                      : "No known allergies on file."}
                  </p>
                </div>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 rounded border"
                    checked={allergyAcknowledged}
                    onChange={(e) => setAllergyAcknowledged(e.target.checked)}
                  />
                  <span>
                    I have reviewed the patient&apos;s allergy/medication information above.
                  </span>
                </label>
                {signContext.aiTouched && (
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 rounded border"
                      checked={aiReviewConfirmed}
                      onChange={(e) => setAiReviewConfirmed(e.target.checked)}
                    />
                    <span>
                      I have reviewed this AI-assisted content for clinical accuracy. This note
                      was generated or enhanced with AI and cannot be signed without this
                      confirmation.
                    </span>
                  </label>
                )}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      signing ||
                      !allergyAcknowledged ||
                      (signContext.aiTouched && !aiReviewConfirmed)
                    }
                    onClick={() => void confirmSign()}
                  >
                    {signing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Confirm & sign
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={cancelSignPanel}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-muted-foreground">
                  <Badge variant="destructive" className="mr-2 text-[10px]">
                    Draft
                  </Badge>
                  &ldquo;{lastSavedNote.title}&rdquo; is saved but not yet signed.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={signContextLoading}
                  onClick={() => void openSignPanel()}
                >
                  {signContextLoading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  Review & sign
                </Button>
              </div>
            )}
          </div>
        )}

        <div ref={printRef} className="hidden">
          <h1>Clinical Note</h1>
          <p style={{ color: "#666", fontSize: "12px" }}>
            Patient ID: {patientId}
            {appointmentId ? ` · Appointment: ${appointmentId}` : ""}
          </p>
          <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{composedText}</pre>
          {bodyHtml && <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />}
          <div className="sig">
            Prepared by: {providerName ?? "Provider"} · {new Date().toLocaleString()} (not yet
            signed — sign the saved note from the clinical notes list)
            {toothNumbers.length > 0 && <div>Teeth: {toothNumbers.join(", ")}</div>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
