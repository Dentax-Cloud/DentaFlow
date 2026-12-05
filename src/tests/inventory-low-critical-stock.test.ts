import { describe, expect, it } from "vitest";
import {
  isCriticalStock,
  isLowStock,
  reorderAt,
  type InventoryListItemLike,
} from "@/lib/inventory/inventory-list-filters";

function item(overrides: Partial<InventoryListItemLike> = {}): InventoryListItemLike {
  return {
    id: "item-1",
    name: "Test item",
    sku: "SKU-1",
    category: null,
    quantity: 0,
    reorderLevel: 0,
    minStockAlert: null,
    ...overrides,
  };
}

describe("isLowStock / isCriticalStock (F-08)", () => {
  it("never flags durable/untracked equipment as low or critical, even at quantity 0", () => {
    // reorderLevel: 0, no minStockAlert override — this is how
    // standard-tray-catalog.ts seeds non-consumable chairside equipment.
    const equipment = item({ reorderLevel: 0, minStockAlert: null, quantity: 0 });
    expect(isLowStock(equipment)).toBe(false);
    expect(isCriticalStock(equipment)).toBe(false);
  });

  it("still flags a genuinely low consumable with a real reorder level", () => {
    const consumable = item({ reorderLevel: 10, quantity: 8 });
    expect(isLowStock(consumable)).toBe(true);
  });

  it("does not flag a consumable with healthy stock above its reorder level", () => {
    const consumable = item({ reorderLevel: 10, quantity: 25 });
    expect(isLowStock(consumable)).toBe(false);
    expect(isCriticalStock(consumable)).toBe(false);
  });

  it("respects an explicit minStockAlert: 0 override as a real threshold, not 'untracked'", () => {
    // reorderLevel is 0 here too, but minStockAlert is explicitly set (not
    // null/undefined) — this is a deliberate "alert only when it hits zero"
    // configuration, distinct from the untracked-equipment case above.
    const explicitZeroAlert = item({ reorderLevel: 0, minStockAlert: 0, quantity: 0 });
    expect(reorderAt(explicitZeroAlert)).toBe(0);
    expect(isLowStock(explicitZeroAlert)).toBe(true);
  });

  it("derives critical from the same reorderAt() helper as low, so a minStockAlert override moves both", () => {
    const withOverride = item({ reorderLevel: 20, minStockAlert: 4, quantity: 2 });
    expect(reorderAt(withOverride)).toBe(4);
    expect(isLowStock(withOverride)).toBe(true);
    expect(isCriticalStock(withOverride)).toBe(true); // 2 <= floor(4/2)=2

    const notYetCritical = item({ reorderLevel: 20, minStockAlert: 4, quantity: 3 });
    expect(isLowStock(notYetCritical)).toBe(true); // 3 <= 4
    expect(isCriticalStock(notYetCritical)).toBe(false); // 3 > floor(4/2)=2
  });

  it("critical is always at or below the low-stock threshold (critical implies low)", () => {
    const critical = item({ reorderLevel: 10, quantity: 4 }); // floor(10/2)=5, 4<=5
    expect(isCriticalStock(critical)).toBe(true);
    expect(isLowStock(critical)).toBe(true);
  });
});
