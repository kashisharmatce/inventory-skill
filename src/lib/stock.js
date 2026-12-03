// Stock rules used by the Inventory and Tracking screens.

const hasMin = (p) => p.minimumStockLevel !== null && p.minimumStockLevel !== undefined;

/**
 * Low stock: a manually chosen status wins ("low-stock" / "in-stock"); otherwise quantity at or below
 * the configured minimum (never low when no minimum is set).
 */
export const isLowStock = (p) => {
  if (p.status === "low-stock") return true;
  if (p.status === "in-stock") return false;
  return hasMin(p) && Number(p.quantity) <= Number(p.minimumStockLevel);
};

/** Nothing left to issue (this is also what the Tracking page shows as "Out of stock"). */
export const isOutOfStock = (p) => !(Number(p.quantity) > 0);

/** Out-of-Stock at quantity 0, so Inventory and Tracking always agree; In-Stock again as soon as the quantity is above 0. */
export const stockStatus = (p) => (isOutOfStock(p) ? "Out-of-Stock" : isLowStock(p) ? "Low-Stock" : "In-Stock");

/** Only products above their minimum level can be issued (as in the original dropdown). */
export const isIssuable = (p) => !hasMin(p) ? Number(p.quantity) > 0 : Number(p.quantity) > Number(p.minimumStockLevel);
