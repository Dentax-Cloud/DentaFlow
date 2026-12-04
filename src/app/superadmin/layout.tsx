import { redirect } from "next/navigation";
import Link from "next/link";
import { getServerAuthSession } from "@/lib/auth";
import { SuperadminAccountMenu } from "@/components/super-admin/superadmin-account-menu";
import { IdleSessionGuard } from "@/components/super-admin/idle-session-guard";
import { getSetting } from "@/lib/settings/platform-settings";

export default async function SuperadminLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerAuthSession();
  if (!session?.user?.isSuperAdmin) redirect("/login");

  const idleTimeoutSetting = await getSetting("SUPERADMIN_IDLE_TIMEOUT_MINUTES");
  const idleTimeoutMinutes = parseInt(idleTimeoutSetting ?? "20", 10) || 20;

  return (
    <div className="min-h-screen bg-zinc-950 text-white">
      <header className="border-b border-white/10 px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-lg font-semibold">Platform Superadmin</h1>
          <nav className="flex flex-wrap items-center gap-4 text-sm">
            <a href="/superadmin" className="text-zinc-400 hover:text-white">
              Overview
            </a>
            <Link href="/superadmin/tenants" className="text-zinc-400 hover:text-white">
              Tenants
            </Link>
            <Link href="/superadmin/audit-log" className="text-zinc-400 hover:text-white">
              Audit log
            </Link>
            <a href="/superadmin/settings" className="text-zinc-400 hover:text-white">
              Platform Settings
            </a>
            <a href="/dashboard" className="text-sky-400 hover:text-sky-300">
              Back to app
            </a>
            <SuperadminAccountMenu email={session.user.email} />
          </nav>
        </div>
      </header>
      <main className="p-6">{children}</main>
      <IdleSessionGuard timeoutMinutes={idleTimeoutMinutes} />
    </div>
  );
}
