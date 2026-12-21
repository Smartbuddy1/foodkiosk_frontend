import type { MenuItemDto } from "@food/shared";

type Product = Pick<MenuItemDto, "id" | "name" | "imageUrl">;

// Group for display only. The drawer, payment and kitchen keep the original lines.
export function summarizeCart(lines: readonly { item: Product; quantity: number }[]) {
  const products = new Map<number, { item: Product; quantity: number }>();
  let count = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const { item, quantity } = lines[i];
    count += quantity;
    const existing = products.get(item.id);
    if (existing) existing.quantity += quantity;
    else products.set(item.id, { item, quantity });
  }
  return { count, products: Array.from(products.values()) };
}
