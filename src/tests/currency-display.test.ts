import { describe, expect, it } from "vitest";
import { formatCurrency } from "@/lib/countries";

describe("tenant-aware currency display", () => {
  it("formats UAE amounts with AED symbol", () => {
    const formatted = formatCurrency(1500, "AE");
    expect(formatted).toContain("AED");
    expect(formatted).not.toContain("$");
  });

  it("formats India amounts with rupee symbol", () => {
    const formatted = formatCurrency(2500, "IN");
    expect(formatted).toContain("₹");
    expect(formatted).not.toContain("$");
  });

  it("formats UK amounts with pound sterling, not USD", () => {
    const formatted = formatCurrency(0, "GB");
    expect(formatted).toContain("£");
    expect(formatted).not.toContain("$");
  });
});


describe("no tenant-facing code imports the deprecated USD-defaulting formatter", () => {
  it("only lib/utils.ts (definition) and the annotated platform-billing exception import formatCurrency from @/lib/utils", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const path = await import("node:path");

    const root = path.resolve(__dirname, "..");
    const allowedImporters = new Set([
      path.join(root, "lib", "utils.ts"),
      path.join(root, "app", "superadmin", "page.tsx"),
    ]);

    const offenders: string[] = [];

    function walk(dir: string) {
      for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry === "tests") continue;
        const full = path.join(dir, entry);
        const stat = statSync(full);
        if (stat.isDirectory()) {
          walk(full);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry)) continue;
        if (allowedImporters.has(full)) continue;
        const content = readFileSync(full, "utf-8");
        if (/formatCurrency.*from\s+['"]@\/lib\/utils['"]/.test(content)) {
          offenders.push(full);
        }
      }
    }

    walk(root);

    expect(offenders).toEqual([]);
  });
});
