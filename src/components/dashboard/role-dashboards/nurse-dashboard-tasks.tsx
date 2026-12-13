import Link from "next/link";
import { format } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Armchair,
  FlaskConical,
  PackageX,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import type {
  NurseDashboardTasks as NurseTasks,
  NurseChairStatusRow,
} from "@/app/(dashboard)/features/dashboard/queries";

const CHAIR_STATUS_LABEL: Record<NurseChairStatusRow["status"], string> = {
  INACTIVE: "Inactive",
  NOT_SETUP: "Not set up",
  SETTING_UP: "Setting up",
  READY: "Ready",
  IN_USE: "Patient seated",
  CLOSED: "Closed",
  ALERT: "Low stock",
};

const CHAIR_STATUS_CLASS: Record<NurseChairStatusRow["status"], string> = {
  INACTIVE: "bg-muted text-muted-foreground",
  NOT_SETUP: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300",
  SETTING_UP: "bg-yellow-100 text-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-300",
  READY: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
  IN_USE: "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-300",
  CLOSED: "bg-muted text-muted-foreground",
  ALERT: "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300",
};

/**
 * Item: nurse-dashboard redesign, Priority 1. Turns the three passive stat
 * cards the old nurse dashboard showed into task-oriented cards wired to
 * data this project already has (chair prep from item #46, sterilization
 * from item #63, inventory reorder levels, Patient.allergies) rather than
 * new backend work.
 */
export function NurseDashboardTasks({ tasks }: { tasks: NurseTasks }) {
  const chairPrepUrgent = !tasks.sessionOpen || tasks.notSetupCount > 0;
  const sterilizationUrgent = tasks.sterilization.failedCount > 0;
  const lowStockUrgent = tasks.lowStock.count > 0;

  return (
    <div className="space-y-6">
      {tasks.medicalAlerts.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              <CardTitle className="text-base">Medical alerts — today&apos;s patients</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {tasks.medicalAlerts.map((alert) => (
              <div
                key={alert.patientId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-background/60 p-2 text-sm dark:border-amber-900"
              >
                <div>
                  <span className="font-medium">{alert.patientName}</span>
                  <span className="ml-2 text-muted-foreground">
                    {format(new Date(alert.appointmentTime), "h:mm a")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {alert.allergies.map((a) => (
                    <Badge key={a} variant="destructive" className="text-xs">
                      {a}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className={chairPrepUrgent ? "border-amber-300 dark:border-amber-800" : undefined}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Chair preparation</CardTitle>
            <Armchair className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {!tasks.sessionOpen ? (
              <>
                <div className="text-lg font-semibold">Day not started</div>
                <p className="text-xs text-muted-foreground">
                  Open the day session to set up chair trays.
                </p>
              </>
            ) : tasks.notSetupCount > 0 ? (
              <>
                <div className="text-2xl font-bold text-amber-700 dark:text-amber-400">
                  {tasks.notSetupCount}
                </div>
                <p className="text-xs text-muted-foreground">
                  chair{tasks.notSetupCount === 1 ? "" : "s"} need setup · {tasks.readyCount} ready ·{" "}
                  {tasks.inUseCount} in use
                </p>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-2xl font-bold text-green-700 dark:text-green-400">
                  <CheckCircle2 className="h-5 w-5" /> All set
                </div>
                <p className="text-xs text-muted-foreground">
                  {tasks.readyCount} ready · {tasks.inUseCount} in use
                </p>
              </>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" asChild>
                <Link href="/clinical/chair-setup">
                  {tasks.sessionOpen ? "Chair setup" : "Open day"}
                </Link>
              </Button>
              {tasks.sessionOpen && (
                <Button size="sm" variant="ghost" asChild>
                  <Link href="/clinical/chair-prep">Tray checklist</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className={sterilizationUrgent ? "border-red-300 dark:border-red-800" : undefined}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Sterilization</CardTitle>
            <FlaskConical className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {sterilizationUrgent ? (
              <>
                <div className="text-2xl font-bold text-red-700 dark:text-red-400">
                  {tasks.sterilization.failedCount}
                </div>
                <p className="text-xs text-muted-foreground">
                  failed — quarantined, needs retest
                </p>
              </>
            ) : tasks.sterilization.pendingCount > 0 ? (
              <>
                <div className="text-2xl font-bold">{tasks.sterilization.pendingCount}</div>
                <p className="text-xs text-muted-foreground">
                  awaiting sterilization · {tasks.sterilization.passedTodayCount} passed today
                </p>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-2xl font-bold text-green-700 dark:text-green-400">
                  <CheckCircle2 className="h-5 w-5" /> Clear
                </div>
                <p className="text-xs text-muted-foreground">
                  {tasks.sterilization.passedTodayCount} passed today
                </p>
              </>
            )}
            <Button size="sm" variant="outline" asChild className="mt-3">
              <Link href="/clinical">Open chart</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className={lowStockUrgent ? "border-orange-300 dark:border-orange-800" : undefined}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Inventory alerts</CardTitle>
            <PackageX className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {lowStockUrgent ? (
              <>
                <div className="text-2xl font-bold text-orange-700 dark:text-orange-400">
                  {tasks.lowStock.count}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {tasks.lowStock.topItems.map((i) => i.name).join(", ")}
                </p>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-2xl font-bold text-green-700 dark:text-green-400">
                  <CheckCircle2 className="h-5 w-5" /> OK
                </div>
                <p className="text-xs text-muted-foreground">No items below reorder level</p>
              </>
            )}
            <Button size="sm" variant="outline" asChild className="mt-3">
              <Link href="/inventory">View items</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {tasks.chairs.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Chair status</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {tasks.chairs.map((chair) => {
              // A chair's setup record goes ACTIVE the moment the setup
              // wizard finishes, before the nurse has actually checked the
              // tray — so "Ready" alone doesn't mean the checklist is done.
              // This is the one place that distinction surfaces.
              const trayUnconfirmed = chair.status === "READY" && !chair.trayConfirmed;
              return (
                <div
                  key={chair.chairId}
                  className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <span className="font-medium">{chair.chairName}</span>
                  {trayUnconfirmed ? (
                    <Badge
                      className="bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                      variant="secondary"
                    >
                      Ready — tray unconfirmed
                    </Badge>
                  ) : (
                    <Badge className={CHAIR_STATUS_CLASS[chair.status]} variant="secondary">
                      {CHAIR_STATUS_LABEL[chair.status]}
                    </Badge>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
