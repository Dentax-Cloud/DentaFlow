"use client";

import { useEffect, useRef, useState } from "react";
import { signOut } from "@/lib/auth/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const WARNING_SECONDS = 60;
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click"] as const;

/**
 * Idle session timeout for the superadmin console. Superadmin access is
 * platform-wide and security-sensitive, so a logged-in console left open
 * and unattended is a real exposure — this signs the session out after
 * `timeoutMinutes` of inactivity, with a {@link WARNING_SECONDS}-second
 * warning first. Once the warning dialog is showing, only an explicit
 * "Stay signed in" click resets the clock — passive mouse jitter near the
 * screen no longer silently extends an unattended session.
 *
 * `timeoutMinutes` comes from the SUPERADMIN_IDLE_TIMEOUT_MINUTES platform
 * setting (Settings → Security), resolved server-side in the superadmin
 * layout so it can't be tampered with from the client.
 */
export function IdleSessionGuard({ timeoutMinutes }: { timeoutMinutes: number }) {
  const timeoutMs = Math.max(1, timeoutMinutes) * 60_000;
  const lastActivityRef = useRef(Date.now());
  const warnedRef = useRef(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    function onActivity() {
      if (warnedRef.current) return;
      lastActivityRef.current = Date.now();
    }
    for (const evt of ACTIVITY_EVENTS) {
      window.addEventListener(evt, onActivity, { passive: true });
    }
    return () => {
      for (const evt of ACTIVITY_EVENTS) {
        window.removeEventListener(evt, onActivity);
      }
    };
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const remaining = timeoutMs - (Date.now() - lastActivityRef.current);

      if (remaining <= 0) {
        clearInterval(interval);
        void signOut({ callbackUrl: "/login?reason=idle" });
        return;
      }

      if (remaining <= WARNING_SECONDS * 1000) {
        warnedRef.current = true;
        setSecondsLeft(Math.ceil(remaining / 1000));
      } else {
        warnedRef.current = false;
        setSecondsLeft(null);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [timeoutMs]);

  function staySignedIn() {
    lastActivityRef.current = Date.now();
    warnedRef.current = false;
    setSecondsLeft(null);
  }

  return (
    <Dialog open={secondsLeft !== null}>
      <DialogContent
        className="border-white/10 bg-zinc-900 text-zinc-100"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="text-zinc-100">Still there?</DialogTitle>
          <DialogDescription className="text-zinc-400">
            For security, you&apos;ll be signed out of the superadmin console in{" "}
            <span className="font-semibold text-zinc-100">{secondsLeft}s</span> due to
            inactivity.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={staySignedIn}>Stay signed in</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
