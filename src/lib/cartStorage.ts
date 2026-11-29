import type { CartItem } from '../types';

const STOREFRONT_CART_KEY = 'modana_cart_v1';

export function loadStoredCart(): CartItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STOREFRONT_CART_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is CartItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'number' &&
        typeof item.name === 'string' &&
        typeof item.price === 'number' &&
        typeof item.qty === 'number' &&
        item.qty > 0
    );
  } catch {
    return [];
  }
}

export function saveStoredCart(items: CartItem[]): void {
  try {
    localStorage.setItem(STOREFRONT_CART_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota/private-mode storage errors
  }
}
