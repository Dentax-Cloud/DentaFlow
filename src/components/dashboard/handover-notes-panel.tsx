"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { MessageSquare, Check } from "lucide-react";
import {
  createHandoverNote,
  acknowledgeHandoverNote,
  type HandoverNoteRow,
} from "@/app/(dashboard)/features/dashboard/handover-notes-actions";

/**
 * Nurse-dashboard redesign, Priority 2 — shared between the Doctor dashboard
 * and the Nurse dashboard so either can leave a note for the other
 * ("Dr Ahmed: patient anxious, administer topical first" / a nurse flagging
 * something back). Self-contained: manages its own optimistic list state
 * around the two server actions, same pattern as ChairPrepClient's
 * checkbox-toggle (features/clinical/chair-prep-actions.ts).
 */
export function HandoverNotesPanel({ initialNotes }: { initialNotes: HandoverNoteRow[] }) {
  const [notes, setNotes] = useState(initialNotes);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const unacknowledged = notes.filter((n) => !n.acknowledgedAt);
  const acknowledged = notes.filter((n) => n.acknowledgedAt);

  function submit() {
    const body = draft.trim();
    if (!body) return;
    startTransition(async () => {
      setError(null);
      const result = await createHandoverNote({ body });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setNotes((prev) => [
        {
          id: `local-${Date.now()}`,
          body,
          createdAt: new Date().toISOString(),
          authorName: null,
          patientName: null,
          acknowledgedAt: null,
        },
        ...prev,
      ]);
      setDraft("");
      setShowForm(false);
    });
  }

  function acknowledge(id: string) {
    startTransition(async () => {
      setError(null);
      const result = await acknowledgeHandoverNote(id);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setNotes((prev) =>
        prev.map((n) => (n.id === id ? { ...n, acknowledgedAt: new Date().toISOString() } : n)),
      );
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-sm font-medium">Handover notes</CardTitle>
          {unacknowledged.length > 0 && (
            <Badge variant="secondary">{unacknowledged.length} new</Badge>
          )}
        </div>
        <Button size="sm" variant="outline" onClick={() => setShowForm((v) => !v)}>
          {showForm ? "Cancel" : "Add note"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {showForm && (
          <div className="space-y-2">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g. Patient anxious, administer topical first. Lab crown arrived."
              maxLength={1000}
              rows={3}
              disabled={pending}
            />
            <Button size="sm" onClick={submit} disabled={pending || !draft.trim()}>
              Post note
            </Button>
          </div>
        )}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        {notes.length === 0 && !showForm ? (
          <p className="text-sm text-muted-foreground">No handover notes today.</p>
        ) : (
          <div className="space-y-2">
            {unacknowledged.map((note) => (
              <div
                key={note.id}
                className="flex items-start justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-sm dark:border-amber-900 dark:bg-amber-950/30"
              >
                <div>
                  <p>{note.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {note.authorName ?? "Team"} · {format(new Date(note.createdAt), "h:mm a")}
                    {note.patientName ? ` · ${note.patientName}` : ""}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => acknowledge(note.id)}
                  aria-label="Acknowledge note"
                >
                  <Check className="h-4 w-4" />
                </Button>
              </div>
            ))}
            {acknowledged.slice(0, 5).map((note) => (
              <div
                key={note.id}
                className="rounded-md border p-2 text-sm text-muted-foreground"
              >
                <p className="line-through decoration-muted-foreground/50">{note.body}</p>
                <p className="mt-1 text-xs">
                  {note.authorName ?? "Team"} · {format(new Date(note.createdAt), "h:mm a")}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
