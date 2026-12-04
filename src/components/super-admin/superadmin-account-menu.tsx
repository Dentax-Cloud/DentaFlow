"use client";

import { LogOut, ShieldCheck } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/auth/client";

/**
 * Account menu for the superadmin console header. Platform superadmins
 * previously had no way to sign out from this screen at all — this adds
 * the standard "avatar → account menu → sign out" pattern used everywhere
 * else in the app (see sidebar.tsx), scoped to the superadmin's own email.
 */
export function SuperadminAccountMenu({ email }: { email: string | null | undefined }) {
  const initial = (email?.trim()?.[0] ?? "A").toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 text-sm text-zinc-300 transition-colors hover:bg-white/10"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500/20 text-xs font-semibold text-sky-300">
            {initial}
          </span>
          <span className="max-w-[160px] truncate">{email ?? "Superadmin"}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 border-white/10 bg-zinc-900 text-zinc-100">
        <DropdownMenuLabel className="font-normal">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
            Signed in as platform superadmin
          </div>
          <p className="mt-1 truncate text-sm font-medium text-zinc-100">{email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-white/10" />
        <DropdownMenuItem
          className="cursor-pointer gap-2 text-red-400 focus:bg-red-500/10 focus:text-red-300"
          onSelect={() => void signOut({ callbackUrl: "/login" })}
        >
          <LogOut className="h-4 w-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
