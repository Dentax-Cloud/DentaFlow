import Link from "next/link";
import { getTenantContext } from "@/lib/tenant/context";
import { SoloTodayBoard } from "@/components/solo/solo-today-board";
import {
  getSoloAttentionDigest,
  getSoloTodayAppointments,
} from "@/app/(dashboard)/features/dashboard/solo-queries";

const ACTIONS = [
  {
    href: "/appointments/book",
    title: "Book Appointment",
    desc: "Schedule a patient visit",
    accent: "from-blue-500 to-cyan-500",
  },
  {
    href: "/patients",
    title: "Patients",
    desc: "Search and open records",
    accent: "from-emerald-500 to-teal-500",
  },
  {
    href: "/clinical",
    title: "Start Visit",
    desc: "Open the clinical workspace",
    accent: "from-violet-500 to-indigo-500",
  },
  {
    href: "/billing",
    title: "Invoice",
    desc: "Generate and collect payment",
    accent: "from-amber-500 to-orange-500",
  },
  {
    href: "/clinical/chair-setup",
    title: "Chair & Tray",
    desc: "Prepare the operatory",
    accent: "from-rose-500 to-pink-500",
  },
  {
    href: "/inventory",
    title: "Inventory",
    desc: "Stock and supplies",
    accent: "from-slate-500 to-slate-700",
  },
  {
    href: "/ai",
    title: "Ask AI",
    desc: "Chat with your clinical & admin assistant",
    accent: "from-fuchsia-500 to-purple-600",
  },
];

export default async function SoloTodayPage() {
  const ctx = await getTenantContext();
  const clinicName = ctx?.tenant.name ?? "Your clinic";

  const [appointments, digest] = await Promise.all([
    getSoloTodayAppointments(),
    getSoloAttentionDigest(),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Good day</p>
          <h2 className="text-3xl font-bold tracking-tight text-foreground">Today at {clinicName}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Your solo clinic command center — everything that needs you today, in one place.</p>
        </div>
      </div>

      <SoloTodayBoard appointments={appointments} digest={digest} />

      <div>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Quick actions</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ACTIONS.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="group rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
            >
              <div className={`mb-4 h-1.5 w-10 rounded-full bg-gradient-to-r ${action.accent}`} />
              <p className="text-lg font-semibold text-foreground">{action.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{action.desc}</p>
              <p className="mt-3 text-sm font-medium text-primary opacity-0 transition group-hover:opacity-100">
                Open →
              </p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
