/**
 * F-08 (inventory catalog dedup): the test-data seed orchestrator
 * (run-seed.ts) used to maintain its own separate "TD-*" inventory
 * catalog, created in addition to the real standard tray catalog
 * (seedStandardTrayTemplates) for the same synthetic tenant — guaranteed
 * near-duplicate items (e.g. "Nitrile Gloves (Box)" alongside "Disposable
 * Nitrile Gloves (Box)") every time it ran. Fixed by removing the second
 * catalog and reusing the real one for the low-stock/near-expiry demo
 * showcase instead.
 *
 * run-seed.ts is a heavy, DB-orchestrating dev-only script (not wired
 * into container boot — see its own top-of-file comment), so it isn't
 * practical to unit-test by running it. These are source-level checks
 * instead: that the duplicate catalog is actually gone, and that the SKUs
 * the demo showcase now references are real entries in the one shared
 * catalog (catching a typo/rename before it silently breaks the showcase
 * rather than after).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import { STANDARD_TRAY_INVENTORY } from "@/lib/chair-setup/standard-tray-catalog";

describe("test-data seed — inventory catalog dedup (F-08)", () => {
  it("no longer maintains a second inventory catalog alongside the standard tray catalog", async () => {
    const src = await fs.readFile("src/lib/seed/test-data/run-seed.ts", "utf8");
    expect(src).not.toContain("INVENTORY_TEMPLATES");
  });

  it("still calls the real standard tray catalog seeder", async () => {
    const src = await fs.readFile("src/lib/seed/test-data/run-seed.ts", "utf8");
    expect(src).toContain("seedStandardTrayTemplates(tenantId)");
  });

  it("the low-stock/near-expiry demo-showcase SKUs are real entries in the shared standard tray catalog", async () => {
    const src = await fs.readFile("src/lib/seed/test-data/run-seed.ts", "utf8");
    const skuSet = new Set(STANDARD_TRAY_INVENTORY.map((item) => item.sku));

    const lowStockMatch = src.match(/LOW_STOCK_DEMO_SKUS\s*=\s*\[([^\]]+)\]/);
    const nearExpiryMatch = src.match(/NEAR_EXPIRY_DEMO_SKUS\s*=\s*\[([^\]]+)\]/);
    expect(lowStockMatch).not.toBeNull();
    expect(nearExpiryMatch).not.toBeNull();

    const extractSkus = (listText: string) =>
      Array.from(listText.matchAll(/"([^"]+)"/g)).map((m) => m[1]!);

    const referencedSkus = [
      ...extractSkus(lowStockMatch![1]!),
      ...extractSkus(nearExpiryMatch![1]!),
    ];
    expect(referencedSkus.length).toBeGreaterThan(0);

    for (const sku of referencedSkus) {
      expect(skuSet.has(sku), `demo SKU "${sku}" not found in STANDARD_TRAY_INVENTORY`).toBe(
        true,
      );
    }
  });
});
