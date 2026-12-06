/**
 * Regression test for a real bug found while investigating a report of a
 * booked appointment not appearing on the /appointments calendar: the server
 * fetches a Monday-start week (startOfWeek(now, { weekStartsOn: 1 }),
 * matching this same file's own isSameWeek(..., { weekStartsOn: 1 }) check),
 * but react-big-calendar's dateFnsLocalizer derives its grid's week-start day
 * purely from calling the given `startOfWeek(date, { locale })` — never from
 * an explicit weekStartsOn (see its firstOfWeek() in
 * react-big-calendar/lib/localizers/date-fns.js). With no locale configured,
 * that silently falls back to date-fns's default (Sunday-start).
 *
 * The practical effect: the calendar grid, anchored at the exact same
 * Monday `date` the server's week starts on, renders a Sunday-start week
 * that begins one day *before* that Monday — so it ends one day before the
 * server's own week does too. The server's last fetched day of the week is
 * fetched correctly but never rendered. In the original report "now" was
 * itself that last day (a Sunday), so the missing day was "today."
 *
 * The fix in src/app/(dashboard)/appointments/appointments-client.tsx pins
 * the localizer's startOfWeek to weekStartsOn: 1, matching the server. This
 * test locks in the underlying date-fns behavior the fix depends on, without
 * needing to render react-big-calendar itself.
 */
import { describe, expect, it } from "vitest";
import { endOfWeek, startOfWeek } from "date-fns";

describe("appointments calendar week-start convention", () => {
  it("before the fix: the grid's Sunday-start week ends one day before the server's Monday-start week does", () => {
    const now = new Date("2026-12-06T12:00:00"); // the Sunday from the bug report
    const serverWeekStart = startOfWeek(now, { weekStartsOn: 1 }); // Mon Nov 30
    const serverWeekEnd = endOfWeek(now, { weekStartsOn: 1 }); // Sun Dec 6 -- "now" itself

    // The client initializes its calendar `date` prop from the server's own
    // weekStart (loadedWeekStart), so react-big-calendar computes the grid
    // as the week *containing that same Monday* -- but under the buggy,
    // unconfigured default, using a Sunday-start convention.
    const buggyGridStart = startOfWeek(serverWeekStart); // Sun Nov 29
    const buggyGridEnd = endOfWeek(serverWeekStart); // Sat Dec 5

    expect(buggyGridStart.getTime()).toBeLessThan(serverWeekStart.getTime());
    expect(buggyGridEnd.getTime()).toBeLessThan(serverWeekEnd.getTime());
    // The server's last fetched day (here, literally "today") is excluded
    // from the rendered grid -- fetched, but never shown.
    expect(buggyGridEnd.toDateString()).not.toBe(serverWeekEnd.toDateString());
  });

  it("after the fix: pinning weekStartsOn: 1 on the localizer makes the grid match the server's week exactly", () => {
    const now = new Date("2026-12-06T12:00:00");
    const serverWeekStart = startOfWeek(now, { weekStartsOn: 1 });
    const serverWeekEnd = endOfWeek(now, { weekStartsOn: 1 });

    const fixedGridStart = startOfWeek(serverWeekStart, { weekStartsOn: 1 });
    const fixedGridEnd = endOfWeek(serverWeekStart, { weekStartsOn: 1 });

    expect(fixedGridStart.getTime()).toBe(serverWeekStart.getTime());
    expect(fixedGridEnd.getTime()).toBe(serverWeekEnd.getTime());
  });
});
