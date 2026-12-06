export const runtime = "nodejs";

import { redirect } from "next/navigation";
import Link from "next/link";
import { getServerAuthSession } from "@/lib/auth";
import { getTenantContext } from "@/lib/tenant/context";
import { isSoloClinic } from "@/lib/clinic-type";
import { isFuturisticUiEnabled } from "@/lib/ui-theme/feature-flag";
import {
  getTenantAccentColorId,
  getAccentColorSwatch,
  getAccentCssVars,
} from "@/lib/ui-theme/accent-color";
import { ModeBadge } from "@/components/layout/mode-badge";
import { AccentColorPicker } from "@/components/layout/accent-color-picker";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/solo", label: "Today" },
  { href: "/appointments", label: "Appointments" },
  { href: "/patients", label: "Patients" },
  { href: "/clinical", label: "Clinical" },
  { href: "/billing", label: "Billing" },
  { href: "/inventory", label: "Inventory" },
  { href: "/ai", label: "AI Assistant" },
  { href: "/admin", label: "Practice" },
];

export default async function SoloLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) redirect("/login");

  const ctx = await getTenantContext();
  if (!ctx) redirect("/select-org");

  const clinicType =
    (ctx.tenant as { clinicType?: string | null }).clinicType ??
    (ctx.tenant as { clinicMode?: string | null }).clinicMode;

  if (!isSoloClinic(clinicType)) {
    redirect("/dashboard");
  }

  const futuristicUiEnabled = isFuturisticUiEnabled(ctx.tenant);
  const accentColorId = getTenantAccentColorId(ctx.tenant);
  const accentColorSwatch = getAccentColorSwatch(accentColorId);

  return (
    <div
      className={cn(
        "min-h-screen bg-background text-foreground",
        futuristicUiEnabled && "dark theme-futuristic",
      )}
      style={futuristicUiEnabled ? getAccentCssVars(accentColorId) : undefined}
    >
      <header className="sticky top-0 z-20 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <Link href="/solo" className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
              S
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Solo Doctor</p>
              <h1 className="text-base font-semibold leading-tight text-foreground">{ctx.tenant.name}</h1>
            </div>
          </Link>
          {futuristicUiEnabled && (
            <div className="hidden items-center gap-3 md:flex">
              <ModeBadge
                mode="solo"
                accentColor={accentColorSwatch.color}
                accentColorDim={accentColorSwatch.dim}
              />
              <AccentColorPicker current={accentColorId} />
            </div>
          )}
          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
